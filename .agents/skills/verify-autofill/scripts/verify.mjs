#!/usr/bin/env node
/**
 * Runs this repository's own test suites and keeps the proof outside the checkout.
 *
 *   node .agents/skills/verify-autofill/scripts/verify.mjs doctor
 *   node .agents/skills/verify-autofill/scripts/verify.mjs <flows|screenshots|forms|unit> [--evidence <dir>] [-- <runner args>]
 *   node .agents/skills/verify-autofill/scripts/verify.mjs screenshots --against <git ref> [--evidence <dir>] [-- <runner args>]
 *   node .agents/skills/verify-autofill/scripts/verify.mjs cleanup --evidence <dir>
 *
 * The suites, their configs and their specs belong to the repository. This script adds only what a
 * proof needs: a preflight, a fresh build, output routed to an evidence directory, and teardown.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    cpSync,
    createWriteStream,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    realpathSync,
    rmSync,
    statSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../..'));
/** Both Playwright configs read the web server's port from this variable. */
const PORT_ENV = 'AUTOFILL_TEST_PORT';
/** One Playwright run at a time per checkout: a build rewrites dist/ under the tests of any other run. */
const LOCK = join(tmpdir(), `verify-autofill-${createHash('sha1').update(ROOT).digest('hex').slice(0, 12)}.lock`);
const LOCK_WAIT_MS = 15 * 60 * 1000;
const BASELINES = 'integration-test/screenshot-tests/__screenshots__';
const AGAINST_CONFIG = join(dirname(fileURLToPath(import.meta.url)), 'screenshots-against.config.cjs');
const EXIT = { usage: 2, vacuous: 3 };

/** What each suite runs. `runner` is a binary in node_modules/.bin. */
const SUITES = {
    flows: { runner: 'playwright', args: ['test'], buildEnv: {}, trace: true },
    screenshots: { runner: 'playwright', args: ['test', '--config', 'playwright-screenshots.config.js'], buildEnv: { DEBUG_UI: 'true' } },
    forms: { runner: 'jest', args: ['src/Form/input-classifiers.test.js'] },
    unit: { runner: 'jest', args: [] },
};

const capture = (cmd, args) => {
    const result = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
    return result.error ? null : result.stdout.trim();
};
const lines = (text) => (text ? text.split('\n').filter(Boolean) : []);
const dirtyFiles = () => lines(capture('git', ['status', '--porcelain']));

const sleep = (ms) => new Promise((_resolve) => setTimeout(_resolve, ms));

/** @returns {Promise<boolean>} whether something accepts connections on `port` */
function isListening(port) {
    return new Promise((_resolve) => {
        const socket = connect({ port, host: '127.0.0.1' });
        socket.once('connect', () => {
            socket.destroy();
            _resolve(true);
        });
        socket.once('error', () => _resolve(false));
    });
}

/** @returns {Promise<number>} a port nothing listens on, so that runs in several checkouts never share a server */
function freePort() {
    return new Promise((_resolve, reject) => {
        const probe = createServer();
        probe.once('error', reject);
        probe.listen(0, () => {
            const { port } = /** @type {import('node:net').AddressInfo} */ (probe.address());
            probe.close(() => _resolve(port));
        });
    });
}

/** The port the caller asked for with AUTOFILL_TEST_PORT, or null when each run should pick a free one. */
function requestedPort() {
    const value = process.env[PORT_ENV];
    if (!value) return null;
    const port = Number(value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${PORT_ENV} is not a port: ${value}`);
    return port;
}

/**
 * Who owns `port`. Playwright reuses any server it finds there, so a server started from
 * another checkout would silently serve that checkout's pages and debug UI to these tests.
 */
async function portOwner(port) {
    if (!(await isListening(port))) return { state: 'free', port };
    const pid = capture('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp'])?.match(/^p(\d+)$/m)?.[1];
    const cwd = pid && capture('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn'])?.match(/^n(.+)$/m)?.[1];
    if (!cwd) return { state: 'unknown', port, pid };
    const pgid = capture('ps', ['-o', 'pgid=', '-p', pid]);
    return { state: realpathSync(cwd) === ROOT ? 'this-checkout' : 'foreign', port, pid, cwd, pgid };
}

/**
 * Read-only preflight. `ok` is false when a run would not be worth trusting.
 * @param {boolean} [needsServer] - false for the Jest suites, which never touch the test port
 */
async function doctor(needsServer = true) {
    const checks = [];
    const check = (ok, name, detail) => checks.push({ ok, name, detail });

    const wanted = readFileSync(join(ROOT, '.nvmrc'), 'utf8').trim();
    const [have, need] = [process.versions.node, wanted].map((version) => version.split('.').map(Number));
    const newEnough = have[0] === need[0] && (have[1] > need[1] || (have[1] === need[1] && have[2] >= need[2]));
    check(newEnough, 'node', `running ${process.versions.node}, .nvmrc wants ${wanted}${newEnough ? '' : ' (run: nvm use)'}`);

    const installed = ['playwright', 'jest'].every((bin) => existsSync(join(ROOT, 'node_modules/.bin', bin)));
    check(installed, 'dependencies', installed ? 'node_modules has playwright and jest' : 'missing (run: npm ci)');
    if (installed) {
        const fresh = statSync(join(ROOT, 'node_modules/.package-lock.json')).mtimeMs >= statSync(join(ROOT, 'package-lock.json')).mtimeMs;
        check(
            fresh,
            'lockfile',
            fresh ? 'node_modules is newer than package-lock.json' : 'package-lock.json changed after install (run: npm ci)',
        );

        // The extension project runs in the full Chromium build, every other Chromium project in the headless shell.
        const { registry } = createRequire(join(ROOT, 'package.json'))('playwright-core/lib/server');
        const wanted = ['chromium', 'chromium-headless-shell', 'webkit'];
        const missing = wanted.filter((name) => !existsSync(registry.findExecutable(name)?.executablePath() ?? ''));
        check(
            missing.length === 0,
            'browsers',
            missing.length
                ? `missing ${missing.join(', ')} (run: npx playwright install chromium webkit)`
                : `${wanted.join(', ')} installed`,
        );
    }

    // Without a requested port, every Playwright run serves this checkout on a free port of its own.
    const asked = requestedPort();
    const port = asked ? await portOwner(asked) : { state: 'free', port: null };
    const portDetail = {
        free: asked
            ? `port ${asked} (${PORT_ENV}) is free; Playwright will build and serve this checkout`
            : `each run serves this checkout on a free port of its own (set ${PORT_ENV} to choose one)`,
        'this-checkout': `port ${asked} (${PORT_ENV}) is served from this checkout by pid ${port.pid}; it will be reused`,
        foreign: `port ${asked} (${PORT_ENV}) is served from ${port.cwd} by pid ${port.pid}; unset ${PORT_ENV} or pick another port`,
        unknown: `port ${asked} (${PORT_ENV}) is in use and its owner cannot be identified (pid ${port.pid ?? 'unknown'})`,
    }[port.state];
    check(!needsServer || port.state === 'free' || port.state === 'this-checkout', 'server', portDetail);
    const holder = lockHolder();
    if (holder && holder !== process.pid)
        check(true, 'checkout', `a Playwright run is in progress here (pid ${holder}); the next one waits for it`);

    console.log(`checkout: ${ROOT}`);
    console.log(`revision: ${capture('git', ['rev-parse', '--short', 'HEAD'])} (${dirtyFiles().length} uncommitted file(s))`);
    for (const { ok, name, detail } of checks) console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`);
    return { ok: checks.every(({ ok }) => ok), port };
}

/** Evidence stays outside the checkout. Each run gets its own numbered directory, so reruns keep earlier attempts. */
function allocateRunDir(evidence, suite) {
    const base = evidence ? resolve(evidence) : mkdtempSync(join(tmpdir(), 'verify-autofill-'));
    mkdirSync(base, { recursive: true });
    if ((realpathSync(base) + sep).startsWith(ROOT + sep)) throw new Error(`evidence directory must be outside the checkout: ${base}`);
    for (let attempt = 1; ; attempt++) {
        const dir = join(base, `${suite}-${String(attempt).padStart(3, '0')}`);
        try {
            mkdirSync(dir);
            return dir;
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
        }
    }
}

/** Whether `pid` was started, directly or not, by one of `ancestors`. */
function descendsFrom(pid, ancestors) {
    for (let current = String(pid), depth = 0; current && current !== '1' && depth < 10; depth++) {
        if (ancestors.includes(Number(current))) return true;
        current = capture('ps', ['-o', 'ppid=', '-p', current]);
    }
    return false;
}

/** The pid of the helper that is running a Playwright suite in this checkout, or null. A lock whose owner died is stale. */
function lockHolder() {
    const pid = existsSync(join(LOCK, 'pid')) ? readFileSync(join(LOCK, 'pid'), 'utf8').trim() : null;
    return pid && capture('ps', ['-o', 'command=', '-p', pid])?.includes('verify.mjs') ? Number(pid) : null;
}

/** Waits for the other Playwright run in this checkout, if any, then takes the lock. */
async function lockCheckout() {
    const deadline = Date.now() + LOCK_WAIT_MS;
    for (let announced = false; ; ) {
        try {
            mkdirSync(LOCK);
            writeFileSync(join(LOCK, 'pid'), String(process.pid));
            return true;
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
        }
        const holder = lockHolder();
        if (!holder) {
            // Not yet written or left by a run that was killed. Give a starting run a moment, then take it over.
            await sleep(500);
            if (!lockHolder()) rmSync(LOCK, { recursive: true, force: true });
            continue;
        }
        if (Date.now() > deadline) return false;
        if (!announced) console.log(`waiting for the Playwright run already in this checkout (pid ${holder})...`);
        announced = true;
        await sleep(1000);
    }
}

const unlockCheckout = () => {
    if (lockHolder() === process.pid) rmSync(LOCK, { recursive: true, force: true });
};

/** Stops a web server a run started, and only that one: the process must still be the listener on its port, in its directory. */
async function stopServer(server) {
    if (!server) return false;
    // Runs recorded before the port became configurable used 3210 and served this checkout.
    const listener = await portOwner(server.port ?? 3210);
    const sameDirectory = server.cwd ? listener.cwd === server.cwd : listener.state === 'this-checkout';
    if (listener.pid !== server.pid || !sameDirectory) return false;
    killGroup(Number(listener.pgid));
    return true;
}

const killGroup = (pgid) => {
    try {
        process.kill(-pgid, 'SIGTERM');
    } catch {
        // the group has already exited
    }
};

/**
 * Runs a command in its own process group, with stdout and stderr appended to a transcript.
 * When it exits, anything it left behind in that group (the web server, browsers) is stopped.
 * @returns {Promise<number>} exit code
 */
function runLogged(cmd, args, { cwd = ROOT, env, log, onStart }) {
    return new Promise((_resolve) => {
        const out = createWriteStream(log, { flags: 'a' });
        out.write(`${cwd === ROOT ? '' : `(in ${cwd}) `}$ ${[cmd, ...args].join(' ')}\n`);
        const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
        onStart?.(child.pid);
        child.stdout.pipe(out, { end: false });
        child.stderr.pipe(out, { end: false });
        const forward = (signal) => process.kill(-child.pid, signal);
        process.on('SIGINT', forward).on('SIGTERM', forward);
        child.on('error', (error) => out.write(`${error}\n`));
        child.on('exit', () => killGroup(child.pid));
        child.on('close', (code, signal) => {
            process.off('SIGINT', forward).off('SIGTERM', forward);
            out.end(() => _resolve(code ?? (signal === 'SIGINT' ? 130 : 143)));
        });
    });
}

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);

function playwrightResults(report) {
    if (!report) return null;
    const failures = [];
    const walk = (suite) => {
        for (const spec of suite.specs ?? []) {
            for (const test of spec.tests) {
                if (test.status === 'unexpected') failures.push(`[${test.projectName}] ${spec.file}:${spec.line} ${spec.title}`);
            }
        }
        (suite.suites ?? []).forEach(walk);
    };
    report.suites.forEach(walk);
    const { expected, unexpected, flaky, skipped } = report.stats;
    return { passed: expected, failed: unexpected, flaky, skipped, failures };
}

function jestResults(report) {
    if (!report) return null;
    const failures = report.testResults.flatMap((file) => {
        const failed = file.assertionResults.filter(({ status }) => status === 'failed').map(({ fullName }) => fullName);
        return failed.length || file.status !== 'failed'
            ? failed
            : [`${relative(ROOT, file.name)} did not run: ${file.message.split('\n')[0]}`];
    });
    return { passed: report.numPassedTests, failed: report.numFailedTests, flaky: 0, skipped: report.numPendingTests, failures };
}

/**
 * Renders the screenshots of another revision on this machine, in a temporary worktree, so that the working tree can be
 * compared with them exactly. The committed baselines come from CI's macOS image and differ from any other host by
 * font rendering alone.
 * @returns {Promise<number>} exit code
 */
async function renderRevision(sha, { worktree, env, extraArgs, log, onStart, output }) {
    const inWorktree = (cmd, args, more = {}) => runLogged(cmd, args, { cwd: worktree, env: { ...env, ...more }, log, onStart });
    let exitCode = await runLogged('git', ['worktree', 'add', '--detach', worktree, sha], { log, onStart });
    if (exitCode !== 0) return exitCode;
    // The same lockfile means the same dependencies, so this checkout's install serves both.
    const lockfile = (root) => readFileSync(join(root, 'package-lock.json'), 'utf8');
    if (lockfile(worktree) === lockfile(ROOT)) symlinkSync(join(ROOT, 'node_modules'), join(worktree, 'node_modules'));
    else exitCode = await inWorktree('npm', ['ci', '--no-audit', '--no-fund']);
    exitCode ||= await inWorktree('npm', ['run', 'build'], { DEBUG_UI: 'true' });
    const args = ['test', '--config', AGAINST_CONFIG, '--update-snapshots', '--reporter=list', '--output', output, ...extraArgs];
    exitCode ||= await inWorktree(join(worktree, 'node_modules/.bin/playwright'), args, { VERIFY_SCREENSHOTS_ROOT: worktree });
    return exitCode;
}

async function runSuite(name, evidence, extraArgs, against) {
    if (SUITES[name].runner !== 'playwright') return runSuiteNow(name, evidence, extraArgs);
    if (!(await lockCheckout())) {
        console.log(`Not running: another Playwright run held this checkout for ${LOCK_WAIT_MS / 60000} minutes.`);
        return EXIT.usage;
    }
    try {
        return await runSuiteNow(name, evidence, extraArgs, against);
    } finally {
        unlockCheckout();
    }
}

async function runSuiteNow(name, evidence, extraArgs, against) {
    const suite = SUITES[name];
    const base = against ? capture('git', ['rev-parse', '--verify', '--quiet', `${against}^{commit}`]) : null;
    if (against && !base) return usage(`--against: not a revision of this repository: ${against}`);
    const preflight = await doctor(suite.runner === 'playwright');
    if (!preflight.ok) {
        console.log('\nNot running: fix the failed checks above first.');
        return EXIT.usage;
    }
    const runDir = allocateRunDir(evidence, name);
    const log = join(runDir, 'transcript.log');
    const results = join(runDir, 'results.json');
    const owned = join(runDir, 'owned.json');
    const record = { suite: name, checkout: ROOT, startedAt: new Date().toISOString(), node: process.versions.node };
    record.revision = capture('git', ['rev-parse', 'HEAD']);
    record.uncommitted = dirtyFiles();

    const isPlaywright = suite.runner === 'playwright';
    // A comparison with another revision serves two checkouts in turn, so it always takes a free port of its own.
    const port = isPlaywright ? ((against ? null : preflight.port.port) ?? (await freePort())) : null;
    if (port) record.port = port;
    if (against) record.against = { ref: against, revision: base, comparison: 'exact, with renders of that revision made on this machine' };
    // The extension fixture removes its browser profiles, but not when a run is killed. A short private temp directory lets cleanup remove exactly those.
    const scratch = isPlaywright ? mkdtempSync(join(existsSync('/tmp') ? '/tmp' : tmpdir(), 'vaf-')) : null;
    // What this run started, written as it happens so `cleanup` can finish the teardown of a run that was killed.
    const mine = { pgids: [], servers: [], scratch, worktree: against ? join(scratch, 'base') : null, cleaned: false };
    const save = () => writeFileSync(owned, JSON.stringify(mine));
    const onStart = (pgid) => {
        mine.pgids.push(pgid);
        save();
    };
    // Playwright starts each web server in a process group of its own. Record the ones this run starts.
    const watch = setInterval(async () => {
        const listener = await portOwner(port);
        if (!listener.cwd || mine.servers.some(({ pid }) => pid === listener.pid) || !descendsFrom(listener.pid, mine.pgids)) return;
        mine.servers.push({ pid: listener.pid, port, cwd: listener.cwd });
        save();
    }, 250);
    if (!isPlaywright || (!against && preflight.port.state !== 'free')) clearInterval(watch);
    const removeWorktree = () => existsSync(mine.worktree ?? '') && capture('git', ['worktree', 'remove', '--force', mine.worktree]);
    const playwrightEnv = {
        PLAYWRIGHT_HTML_OPEN: 'never',
        PWTEST_CACHE_DIR: join(tmpdir(), `playwright-transform-cache-${process.geteuid?.() ?? ''}`),
        TMPDIR: scratch,
        [PORT_ENV]: String(port),
        VERIFY_SCREENSHOTS_ROOT: ROOT,
        VERIFY_SCREENSHOTS_RENDERS: join(runDir, 'baselines'),
        VERIFY_SCREENSHOTS_PORT: String(port),
    };

    let exitCode = 0;
    try {
        if (against) {
            const output = join(runDir, 'base-test-results');
            exitCode = await renderRevision(base, { worktree: mine.worktree, env: playwrightEnv, extraArgs, log, onStart, output });
            removeWorktree();
        }
        if (isPlaywright && exitCode === 0) {
            // Playwright builds only when it starts the server itself, and the extension project loads a copy made by the build.
            exitCode = await runLogged('npm', ['run', 'build'], { env: suite.buildEnv, log, onStart });
            record.changedByBuild = dirtyFiles().filter((line) => !record.uncommitted.includes(line));
        }
        if (exitCode === 0) {
            const args = isPlaywright
                ? [
                      ...(against ? ['test', '--config', AGAINST_CONFIG] : suite.args),
                      '--reporter=list,html,json',
                      '--output',
                      join(runDir, 'test-results'),
                  ]
                : [...suite.args, '--json', '--outputFile', results];
            if (suite.trace && !extraArgs.some((arg) => arg.startsWith('--trace'))) args.push('--trace', 'on');
            const env = isPlaywright
                ? { ...playwrightEnv, PLAYWRIGHT_HTML_OUTPUT_DIR: join(runDir, 'html'), PLAYWRIGHT_JSON_OUTPUT_FILE: results }
                : {};
            record.command = [suite.runner, ...args, ...extraArgs];
            exitCode = await runLogged(join(ROOT, 'node_modules/.bin', suite.runner), [...args, ...extraArgs], { env, log, onStart });
        } else {
            record.command = against && !record.changedByBuild ? ['render', against] : ['npm', 'run', 'build'];
        }
    } finally {
        clearInterval(watch);
        for (const server of mine.servers) await stopServer(server);
        removeWorktree();
        if (scratch) rmSync(scratch, { recursive: true, force: true });
        mine.cleaned = true;
        save();
    }
    if (name === 'screenshots' && !against) cpSync(join(ROOT, BASELINES), join(runDir, 'baselines'), { recursive: true });

    const counts = isPlaywright ? playwrightResults(readJson(results)) : jestResults(readJson(results));
    // A filter that matches nothing must not read as a pass.
    const vacuous = exitCode === 0 && !(counts?.passed > 0);
    Object.assign(record, { exitCode, counts, verdict: exitCode !== 0 ? 'FAIL' : vacuous ? 'NO TESTS RAN' : 'PASS' });
    if (port) record.serverAfter = (await portOwner(port)).state;
    record.finishedAt = new Date().toISOString();
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(record, null, 2));

    console.log(`\n${name}: ${record.verdict} (runner exit ${exitCode})`);
    if (counts) console.log(`  passed ${counts.passed}, failed ${counts.failed}, flaky ${counts.flaky}, skipped ${counts.skipped}`);
    for (const failure of counts?.failures.slice(0, 20) ?? []) console.log(`  failed: ${failure}`);
    // No results file means the runner stopped before any test: show why.
    if (!counts)
        lines(readFileSync(log, 'utf8'))
            .slice(-6)
            .forEach((line) => console.log(`  | ${line.slice(0, 200)}`));
    if (against) {
        console.log(`  compared with renders of ${against} (${base.slice(0, 9)}) made on this machine; every changed pixel is a failure`);
        console.log(`  the committed baselines were not checked`);
    }
    console.log(`  evidence:   ${runDir}`);
    console.log(`  transcript: ${log}`);
    if (isPlaywright) console.log(`  report:     ${join(runDir, 'html/index.html')}`);
    if (record.changedByBuild?.length) {
        console.log(`  the build changed tracked files; commit them with the source change (CI runs test:clean-tree):`);
        record.changedByBuild.forEach((line) => console.log(`    ${line}`));
    }
    return vacuous ? EXIT.vacuous : exitCode;
}

/** Finishes the teardown of runs that were killed: stops what they started and removes their scratch. */
async function cleanup(evidence) {
    const base = resolve(evidence);
    let recovered = 0;
    for (const entry of existsSync(base) ? readdirSync(base) : []) {
        const file = join(base, entry, 'owned.json');
        const owned = readJson(file);
        if (!owned || owned.cleaned) continue;
        // A recorded group is still ours only while its leader is a runner from this checkout.
        owned.pgids.filter((pgid) => capture('ps', ['-o', 'command=', '-p', String(pgid)])?.includes(ROOT)).forEach(killGroup);
        for (const server of owned.servers ?? [owned.server]) {
            if (await stopServer(server)) console.log(`stopped the web server left by ${entry} (pid ${server.pid})`);
        }
        if (owned.worktree?.includes(`${sep}vaf-`) && existsSync(owned.worktree)) {
            capture('git', ['worktree', 'remove', '--force', owned.worktree]);
            console.log(`removed the temporary worktree left by ${entry}`);
        }
        if (owned.scratch?.includes(`${sep}vaf-`)) rmSync(owned.scratch, { recursive: true, force: true });
        writeFileSync(file, JSON.stringify({ ...owned, cleaned: true }));
        recovered += 1;
    }
    console.log(`cleanup: ${recovered} interrupted run(s) recovered; evidence in ${base} was left in place`);
    return 0;
}

async function main() {
    const [command, ...argv] = process.argv.slice(2);
    // Everything after `--` goes to the runner untouched; before it, only `--evidence <dir>` and `--against <ref>` are ours.
    const split = argv.indexOf('--');
    const ours = split === -1 ? argv : argv.slice(0, split);
    const extraArgs = [];
    let evidence = process.env.VERIFY_EVIDENCE_DIR || undefined;
    let against;
    while (ours.length) {
        const arg = ours.shift();
        if (arg !== '--evidence' && arg !== '--against') extraArgs.push(arg);
        else if (!ours.length) return usage(`${arg} needs a value`);
        else if (arg === '--evidence') evidence = ours.shift();
        else against = ours.shift();
    }
    if (against && command !== 'screenshots') return usage('--against works with screenshots only');
    if (split !== -1) extraArgs.push(...argv.slice(split + 1));
    if (command === 'doctor') return (await doctor()).ok ? 0 : 1;
    if (command === 'cleanup') return evidence ? cleanup(evidence) : usage('cleanup needs --evidence <dir>');
    if (command in SUITES) return runSuite(command, evidence, extraArgs, against);
    return usage(`unknown command: ${command ?? '(none)'}`);
}

function usage(problem) {
    console.error(`${problem}\n`);
    console.error('usage: verify.mjs doctor');
    console.error(`       verify.mjs <${Object.keys(SUITES).join('|')}> [--evidence <dir>] [-- <runner args>]`);
    console.error('       verify.mjs screenshots --against <git ref> [--evidence <dir>] [-- <runner args>]');
    console.error('       verify.mjs cleanup --evidence <dir>');
    return EXIT.usage;
}

process.exitCode = await main();
