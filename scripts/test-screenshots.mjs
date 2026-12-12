/**
 * `npm run test:screenshots`
 *
 * The tooltips use the system font, so a screenshot only matches a baseline that was taken on the same machine.
 *
 * - On CI: compare with the committed baselines. CI took them.
 * - Anywhere else: first take the baselines here, from the base revision, then compare with those.
 *   Both are rendered on this machine, so any changed pixel is a real change and fails the test.
 *
 * The base revision is where your branch left `main` (the remote's, as of your last fetch). To pick another one:
 *
 *     npm run test:screenshots -- --base=HEAD
 *
 * Every other argument goes to Playwright:
 *
 *     npm run test:screenshots -- --project=macos
 */
import { spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'fs';
import { createServer } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { cwd } from './utils.mjs';

const ROOT = join(cwd(import.meta.url), '..');
const BASE_FLAG = '--base=';
const playwrightArgs = process.argv.slice(2).filter((arg) => !arg.startsWith(BASE_FLAG));
const requestedBase = process.argv.find((arg) => arg.startsWith(BASE_FLAG))?.slice(BASE_FLAG.length);

/** Runs the screenshot tests and returns Playwright's exit code. `quiet` shows the output only if the run fails. */
function playwright(args, env = {}, quiet = false) {
    const cli = join(ROOT, 'node_modules/@playwright/test/cli.js');
    const result = spawnSync(process.execPath, [cli, 'test', '--config', 'playwright-screenshots.config.js', ...args], {
        cwd: ROOT,
        stdio: quiet ? 'pipe' : 'inherit',
        encoding: 'utf8',
        env: { ...process.env, ...env },
    });
    if (quiet && result.status !== 0) console.error(result.stdout + result.stderr);
    return result.status ?? 1;
}

if (process.env.CI) {
    process.exit(playwright(playwrightArgs));
}

const git = (...args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
const lockfile = (dir) => readFileSync(join(dir, 'package-lock.json'), 'utf8');
const freePort = () =>
    new Promise((resolve) => {
        const server = createServer().listen(0, () => {
            const { port } = /** @type {import('net').AddressInfo} */ (server.address());
            server.close(() => resolve(port));
        });
    });

// The remote's `main`, because a local `main` is often behind the one a branch was rebased on.
const baseRef = requestedBase || git('rev-parse', '--abbrev-ref', 'main@{upstream}').stdout.trim() || 'main';
const base = git('merge-base', 'HEAD', baseRef).stdout.trim();
if (!base) {
    console.error(`Cannot find the revision where HEAD left "${baseRef}". Pass one with ${BASE_FLAG}<revision>.`);
    process.exit(1);
}

// Everything temporary lives in one directory, which is removed when this script exits.
const tmp = mkdtempSync(join(tmpdir(), 'autofill-screenshots-'));
const baseCheckout = join(tmp, 'base');
process.on('exit', () => {
    git('worktree', 'remove', '--force', baseCheckout);
    rmSync(tmp, { recursive: true, force: true });
});
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));

// A free port, so that this never reuses a server that is already running and serving something else.
const env = { AUTOFILL_TEST_PORT: String(await freePort()), SCREENSHOT_BASELINES: join(tmp, 'baselines') };

console.log(`\n1/2 Taking the baselines from ${base.slice(0, 9)} (${baseRef})`);
if (git('worktree', 'add', '--detach', baseCheckout, base).status !== 0) {
    console.error(`Could not check out ${base}.`);
    process.exit(1);
}
// The base revision is built with its own dependencies: the ones installed here if the lockfile is the same.
if (lockfile(baseCheckout) === lockfile(ROOT)) {
    symlinkSync(join(ROOT, 'node_modules'), join(baseCheckout, 'node_modules'), 'junction');
} else if (spawnSync('npm ci', { cwd: baseCheckout, stdio: 'inherit', shell: true }).status !== 0) {
    process.exit(1);
}
// Same tests, but the pages are served from the base checkout and the screenshots are saved as the baselines.
const baselinesTaken = playwright([...playwrightArgs, '--update-snapshots'], { ...env, SCREENSHOT_SERVE_FROM: baseCheckout }, true);
if (baselinesTaken !== 0) {
    console.error(`\nCould not take the baselines from ${base.slice(0, 9)}.`);
    process.exit(baselinesTaken);
}

console.log(`2/2 Comparing your working tree with them\n`);
const exitCode = playwright(playwrightArgs, env);
if (exitCode === 0) {
    console.log(`\nNo UI change compared with ${base.slice(0, 9)} (${baseRef}).`);
} else {
    console.log(`
The UI differs from ${base.slice(0, 9)} (${baseRef}). See the diff images in test-results/, or run: npx playwright show-report
If the change is intended, this failure is the expected result. Don't update the baselines on your machine.
On the PR, the screenshot-tests check will fail until a person has reviewed the diffs and run the
"Update Screenshots on a PR" workflow, which commits the new baselines.
More in docs/playwright-tests.md, "Screenshot tests".`);
}
process.exit(exitCode);
