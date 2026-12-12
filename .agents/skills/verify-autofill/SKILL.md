---
name: verify-autofill
description: "Prove a change to DuckDuckGo Autofill (@duckduckgo/autofill: the script that classifies form fields, fills them and renders autofill tooltips inside DuckDuckGo's browsers and extension) with this repository's own suites: Playwright flow specs, tooltip screenshot tests and real-world form classification tests. Use after changing anything under src/, debug/, test-forms/ or integration-test/, or when asked to verify, prove or reproduce autofill behaviour."
---

# Verify Autofill

Autofill is a script that DuckDuckGo's apps inject into web pages. A user meets it on a page: an icon in a field, a tooltip, fields that fill, a save prompt that the app raises after a form is submitted. There is no app to launch from this checkout. The closest thing to the product that can be driven here is the built bundle running in a real browser page, with the native app's side of the conversation mocked.

The native apps (macOS, iOS, Android, Windows) are out of scope. They have their own end-to-end flows. Never try to build or launch one from here, and report anything that only a native app can show as unverified.

## Which suite proves what

| Claim | Suite | Helper command | Lives in |
| --- | --- | --- | --- |
| A user flow works: fields are detected, the tooltip opens, fields fill, the right messages reach the native app | Playwright flow specs | `flows` | `integration-test/tests/<feature>.<platform>.spec.js` |
| The tooltip UI looks right | Screenshot tests of the debug UI | `screenshots` | `integration-test/screenshot-tests/`, `debug/ui-debug.js` |
| Fields and submit buttons are classified correctly | Real-world form tests | `forms` | `test-forms/`, `src/Form/input-classifiers.test.js` |

These three suites are the only verification this repository uses. Follow them.

- To prove new behaviour, add to the matching suite in its existing pattern: a spec, a state on the debug UI page, or a test form. Then run it through the helper.
- Do not write one-off Playwright scripts, add another test runner, or treat a page you clicked through by hand as proof.
- If a claim fits none of the three, stop and ask the maintainers before you invent a fourth kind of check.

Read [features/README.md](features/README.md) before driving. It maps each user-facing feature to the specs that prove it.

## Launch

Nothing stays running between runs. Each helper command builds the bundle, and Playwright starts and stops its own web server.

1. Use the Node version in `.nvmrc`: `nvm use`.
2. Install what the doctor reports missing: `npm ci`, then `npx playwright install chromium webkit`.
3. Run a suite (see Drive). The helper runs `npm run build` (`DEBUG_UI=true npm run build` for screenshots) and picks a free port. Playwright then starts its web server (an `http-server` that serves the repository root on that port), waits for it, runs the tests and stops the server.

Ready means the doctor prints no `FAIL` line. There is no data directory, seed data or sign-in.

**Runs in different checkouts can overlap. Runs in one checkout queue.**

- Both Playwright configs read the port from `AUTOFILL_TEST_PORT` and use 3210 without it. `npm run serve` always uses 3210. The helper gives every Playwright run a free port, so several worktrees can be verified at the same time.
- Inside one checkout, a build rewrites `dist/` under any test that is running. A second Playwright run there waits for the first, for up to 15 minutes.
- The Jest suites (`forms`, `unit`) use no port and never wait.
- If you set `AUTOFILL_TEST_PORT` yourself, the helper uses that port. It reuses a server from this checkout and refuses one from another directory.
- If you run Playwright without the helper, set `AUTOFILL_TEST_PORT` to a port of your own. On 3210 Playwright reuses whatever server already answers, and a server from another checkout serves that checkout's test pages and debug UI to your tests.

## Doctor

```sh
node .agents/skills/verify-autofill/scripts/verify.mjs doctor
```

It changes nothing, exits 0 when every line is `ok`, and exits 1 otherwise. Every suite command runs it first and refuses to continue on a `FAIL`.

```text
checkout: /path/to/duckduckgo-autofill
revision: 064b1f407 (0 uncommitted file(s))
ok    node: running 24.22.1, .nvmrc wants 24.22.1
ok    dependencies: node_modules has playwright and jest
ok    lockfile: node_modules is newer than package-lock.json
ok    browsers: chromium, chromium-headless-shell, webkit installed
ok    server: each run serves this checkout on a free port of its own (set AUTOFILL_TEST_PORT to choose one)
```

Check that `checkout` and `revision` are the code you mean to verify. Each `FAIL` line names its fix.

## Drive

Run every command from the repository root. `$EVIDENCE` is the evidence directory (see Evidence). Everything after `--` goes to Playwright or Jest unchanged.

### Flows

```sh
# One test: the targeted proof for a change
node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=macos integration-test/tests/login-form.macos.spec.js -g "with in-page HTMLTooltip"

# Everything: the regression run
node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --trace retain-on-failure
```

- **Projects** are `macos`, `ios`, `android`, `windows` and `extension`. A project is device emulation plus a mocked native transport around the same bundle. It is not the native app.
- **Write `--project=macos`, with the equals sign.** `--project macos <file>` makes Playwright read the file path as a second project name and fail before any test.
- **The filename picks the project.** A spec runs only in the project named before `.spec.js`, so `login-form.ios.spec.js` never runs under `--project=macos`.
- **`extension` runs headless in the full Chromium build.** It loads the unpacked extension in `integration-test/extension` into a persistent context with `channel: 'chromium'`, because the headless shell that the other projects use cannot load extensions. The fixture removes the browser profile after each test. Add `--headed` after `--` to watch it.
- **Full runs with tracing produce about 130 MB.** Keep the default tracing for targeted proofs and pass `--trace retain-on-failure` for the regression run.

A spec is a user journey in four parts, and new specs follow the same shape:

```js
// integration-test/tests/save-prompts.macos.spec.js
await forwardConsoleMessages(page);                  // page errors reach the transcript
await createWebkitMocks().applyTo(page);             // 1. the native app's replies (MockBuilder)
await defaultMacosScript(page);                      // 2. inject dist/autofill.js for this platform
const login = loginPage(page);                       // 3. a page helper from integration-test/helpers/pages
await login.navigate();
await login.submitLoginForm(credentials);            //    act as the user does
await login.assertWasPromptedToSave(credentials);    // 4. assert the visible state and the message to native
```

- **Mocks** come from `createWebkitMocks()` (macOS and iOS), `createAndroidMocks()` and `createWindowsMocks()` in `integration-test/helpers/`. They share the `MockBuilder` interface in `harness.types.d.ts`: `withCredentials`, `withIdentity`, `withCreditCard`, `withPrivateEmail`, `withPersonalEmail`, `withAvailableInputTypes`, `withFeatureToggles`.
- **Pages** are the HTML files in `integration-test/pages/` and `node_modules/@duckduckgo/privacy-test-pages/autofill/`, listed in `constants.pages` in `integration-test/helpers/mocks.js`.
- **Stable handles** are the classification attribute Autofill writes (`[data-ddg-inputtype="credentials.username"]`, `[data-ddg-inputtype^="credentials.password"]`, `[data-ddg-inputtype="identities.emailAddress"]`), the page's own ids (`#email`, `#password`), and tooltip rows by their text (`button:has-text("<username>")`).
- **Messages to the native app** are the side effects. Read them with `mockedCalls(page, { names: ['storeFormData'] })` from `integration-test/helpers/harness.js`. Names in use include `getAutofillData`, `storeFormData`, `showAutofillParent`, `closeAutofillParent`, `getSelectedCredentials`, `startCredentialsImportFlow` and `sendJSPixel`.
- **Build new specs on `testContext(base)`** from `integration-test/helpers/test-context.js`, as every flow spec does. It attaches each native message of a test to the report as `mock <n> <name> info`, with its parameters and response. The `extension` project is the exception: its messages go to the extension's service worker, and the report has no attachments for them.
- **`testContext` reads the mocks from every open page when a test ends.** A page that never ran the mock setup (`createWebkitMocks().applyTo(page)` and the like) fails the test there with `window.__playwright_autofill.mocks.calls must be defined`.
- **Put selectors and assertions in the page helper**, so the spec reads as a list of user steps. `docs/playwright-tests.md` is the repository's guide.

CI retries a failed test up to seven times, and a local run does not retry. Tests that are known to be unstable carry `@flaky` in their title. When only a `@flaky` test fails, rerun it with `-- --retries=2 -g "<its title>"` and report both runs.

### Screenshots

```sh
node .agents/skills/verify-autofill/scripts/verify.mjs screenshots --against HEAD --evidence "$EVIDENCE"
node .agents/skills/verify-autofill/scripts/verify.mjs screenshots --against "$(git merge-base HEAD origin/main)" --evidence "$EVIDENCE"
node .agents/skills/verify-autofill/scripts/verify.mjs screenshots --evidence "$EVIDENCE"
node .agents/skills/verify-autofill/scripts/verify.mjs screenshots --evidence "$EVIDENCE" -- --project=windows -g "light-mode"
```

Each project opens `/debug/index.html?platform=<project>` on the run's web server and takes a full-page screenshot in light and dark mode. The page renders every tooltip state listed in the data arrays of `debug/ui-debug.js` (`credentials`, `identities`, `creditCards`, `emails`, `importTooltips`). The same spec, `integration-test/screenshot-tests/debug-ui.screenshots.spec.js`, runs in two comparisons:

- **`--against <ref>` answers "did this change alter the UI?" on any machine.** The helper checks out `<ref>` in a temporary worktree, renders its ten screenshots on this machine, removes the worktree, and compares the working tree with those renders. Two renders on one machine are identical, so the comparison is exact: one changed pixel fails. Use `HEAD` to judge uncommitted work and the merge base to judge a branch. It takes about ten seconds, or longer when `package-lock.json` differs and the worktree needs `npm ci`.
- **Without `--against`, the run compares with the committed baselines** in `integration-test/screenshot-tests/__screenshots__/<project>/`, as CI does. Those were rendered on GitHub's `macos-15` runner. The tooltips use `font-family: system-ui`, so their text is drawn with the host's own system font, and another macOS version draws it slightly differently. The config tolerates 20 differing pixels at Playwright's default colour threshold. A failure here on another host can be drift, and a pass can hide a small colour change. See [features/tooltip-ui.md](features/tooltip-ui.md) for the measurements.
- **Prove a UI claim with `--against`.** A pass proves that nothing changed. After an intended change the run fails, and that is the result to report: the expected, actual and diff images show exactly what moved.
- **Run the committed comparison as well and report it separately.** When `--against` passes on the base revision and the committed comparison fails, the failure is host drift or a stale baseline, not your change.
- **To cover a new UI state, add an entry to the matching array in `debug/ui-debug.js`.** It then appears in all ten screenshots.
- **Do not run `npm run test:screenshots:update` to make a failure pass.** A baseline rendered on this host can fail on the CI host. After an intended UI change, the new committed baselines come from the `Update Screenshots on a PR` workflow (`.github/workflows/screenshot-tests-update.yml`).

### Forms

```sh
node .agents/skills/verify-autofill/scripts/verify.mjs forms --evidence "$EVIDENCE"
node .agents/skills/verify-autofill/scripts/verify.mjs forms --evidence "$EVIDENCE" -- -t 'amazon_login.html'
```

One Jest test runs for each entry in `test-forms/index.json`. It loads the saved HTML, runs the scanner, and compares each field's inferred type with its `data-manual-scoring` attribute and each detected submit button with `data-manual-submit`. The transcript ends with classification statistics for each field type.

- **A form passes when its mismatches equal its `expectedFailures`** in `index.json`, in order. An improvement therefore fails until you remove the entry it fixed.
- **Add a form** by following `docs/real-world-html-tests.md`, or with `npm run debug-form`, which is an interactive tool for people.
- **Never add to `expectedFailures`, `expectedSubmitFalsePositives` or `expectedSubmitFalseNegatives` to hide a regression.** If accepting a new failure is the decision, name the form and the field in your report.

`verify.mjs unit` runs the whole Jest suite the same way. Use it when you changed code under `src/` outside the classifier.

### Static gates

`npm run lint`, `npm run tsc` and `npm run test:clean-tree` are CI gates. They are not proof of behaviour, but a PR fails without them. `test:clean-tree` fails when `npm run build` changes a tracked file, so commit `dist/` and `__generated__/` changes with the source change. The helper lists them as `changedByBuild`.

## Evidence

Pass the evidence directory with `--evidence <dir>` or the `VERIFY_EVIDENCE_DIR` environment variable. It must be outside the checkout. Without one, the helper creates `verify-autofill-XXXXXX` in the system temp directory and prints its path. Report that path.

Every run writes a new numbered directory, so a rerun never overwrites an earlier attempt:

```text
<evidence>/<suite>-001/
  run.json         verdict, counts, exact command, revision, port, uncommitted files, files the build changed
  transcript.log   build output and runner output
  results.json     Playwright or Jest results as JSON
  html/index.html  Playwright report: steps, traces, and each test's native messages (all projects except extension)
  test-results/    one trace.zip for each test (flows); expected, actual and diff images (failed screenshots)
  baselines/       the images the screenshots were compared with: the committed baselines, or the renders of <ref> with --against
  base-test-results/  Playwright output of the render of <ref> (--against only)
  owned.json       what the run started, for cleanup
```

The helper prints a verdict and exits with the runner's exit code, with 2 when it refused to run, and with 3 for `NO TESTS RAN`. A filter that matches nothing is a failure, not a pass. Open a trace with `npx playwright show-trace <trace.zip>`.

What counts as proof here:

- **The user path.** A spec acts through clicks, typing, focus, key presses and form submission on a served page that runs the built bundle. Do not set field values or call Autofill internals through `page.evaluate` to reach the state you are proving.
- **The action and the result.** Targeted flow runs keep a trace for every test, which holds each action with the page before and after it. A final assertion alone does not show what the user did.
- **The side effect and the visible state.** Assert the message that reaches the native app, by name and payload, together with what the page shows: field values, icons, tooltip rows.
- **Mocks only at the native boundary.** The `MockBuilder` mocks stand in for the native app, which is a real boundary in production. Do not mock modules under `src/` in a flow spec.
- **Negative claims need a sign of life.** "No prompt" also passes when the script never started. Pair it with something that did happen, as `assertAnyMockCallOccurred()` in `loginPage` does.
- **The right build.** Specs read `dist/autofill.js` from disk, and the helper rebuilds it before each Playwright run. Edit `src/`, never `dist/`.
- **A failure is a result.** Report it with its evidence directory. Do not change an assertion, a baseline or an expected-failure list so that it passes, unless that change is the point of the work.

Name every suite, project and entry point you did not run. Do not report a flow as verified on one platform because it passed on another.

## Cleanup

A run cleans up after itself, including when a test fails:

- Playwright stops the web server it started. If that server is still listening when the run ends, the helper stops it.
- The helper stops anything left in the process groups it started and removes its scratch directory `/tmp/vaf-*`, which holds the temporary worktree of `--against` and any `extension` browser profile that a killed run left behind.
- It never stops a server that was already running, and it never removes the evidence directory.

After a run that was killed (a timeout, a closed terminal), finish its teardown and check the port:

```sh
node .agents/skills/verify-autofill/scripts/verify.mjs cleanup --evidence "$EVIDENCE"
node .agents/skills/verify-autofill/scripts/verify.mjs doctor
```

`cleanup` acts only on runs recorded in that evidence directory: it stops their servers, removes their temporary worktree and scratch directory, and leaves the evidence. Never use `pkill`, `killall` or "whatever is on that port". If the doctor reports a server from another directory, it belongs to someone else.

## Helpers

`.agents/skills/verify-autofill/scripts/verify.mjs` is the only helper to run. It needs Node and the repository's own dependencies. `screenshots-against.config.cjs` next to it is the Playwright config that `--against` uses: the repository's screenshot config with the renders of `<ref>` as baselines and no tolerance. Do not run it directly.

| Command | Does |
| --- | --- |
| `doctor` | Read-only preflight: Node version, dependencies, browsers, the owner of a requested port, a run in progress |
| `flows [--evidence <dir>] [-- <playwright args>]` | Build, then `playwright test` with tracing |
| `screenshots [--evidence <dir>] [-- <playwright args>]` | Debug UI build, then `playwright test --config playwright-screenshots.config.js` against the committed baselines |
| `screenshots --against <ref> [--evidence <dir>] [-- <playwright args>]` | Render `<ref>` on this machine in a temporary worktree, then compare the working tree with it exactly |
| `forms [--evidence <dir>] [-- <jest args>]` | `jest src/Form/input-classifiers.test.js` |
| `unit [--evidence <dir>] [-- <jest args>]` | `jest` |
| `cleanup --evidence <dir>` | Finish the teardown of killed runs recorded in that directory |
