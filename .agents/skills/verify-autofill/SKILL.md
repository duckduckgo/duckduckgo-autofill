---
name: verify-autofill
description: "Prove a change to DuckDuckGo Autofill (@duckduckgo/autofill: the script that classifies form fields, fills them and renders autofill tooltips inside DuckDuckGo's browsers and extension) with this repository's own test suites: Playwright flow specs, tooltip screenshot tests and real-world form classification tests. Use after changing anything under src/, debug/, test-forms/ or integration-test/, or when asked to verify, prove or reproduce autofill behaviour."
---

# Verify Autofill

Autofill is a script that DuckDuckGo's apps inject into web pages. There is no app to launch from this checkout. The repository's test suites are the verification harness: they run the built bundle in a real browser page, with the native app's side mocked.

This skill adds no harness of its own. It says which suite proves what, and lists the rules and traps that the suites and their docs don't spell out.

The native apps (macOS, iOS, Android, Windows) are out of scope. They have their own end-to-end flows. Don't try to build or launch one from here, and report anything that only a native app can show as unverified.

## Which suite proves what

| Claim | Suite | Command | Guide |
| --- | --- | --- | --- |
| A user flow works: fields are detected, the tooltip opens, fields fill, the right messages reach the native app | Playwright flow specs in `integration-test/tests/` | `npm run test:integration` | `docs/playwright-tests.md` |
| The tooltip UI looks right | Screenshots of the debug UI in `integration-test/screenshot-tests/` | `npm run test:screenshots` | `docs/playwright-tests.md` (Screenshot tests), `docs/ui-debug.md` |
| Fields and submit buttons are classified correctly | Real-world forms in `test-forms/` | `npx jest src/Form/input-classifiers.test.js` | `docs/real-world-html-tests.md` |

Read the guide of the suite before you use it. [features/README.md](features/README.md) says which specs and page helpers cover each feature.

`npm run test:unit`, `npm run lint`, `npm run tsc` and `npm run test:clean-tree` are CI gates. Run them before you report, but they are not proof of behaviour. `test:clean-tree` fails when a build changes a tracked file, so commit `dist/` together with the source change.

## Rules

- **Stay inside the three suites.** To prove new behaviour, add to the matching suite in its existing pattern: a spec, an entry on the debug UI page, or a test form. Don't write one-off Playwright scripts, and don't treat a page you clicked through by hand as proof. If a claim fits none of the three, ask the maintainers.
- **A failure is a result.** Report it. Don't change an assertion, a screenshot baseline or an `expectedFailures` list to get a pass, unless that change is the point of the work.
- **Don't update screenshot baselines locally.** `npm run test:screenshots:update` on your machine writes baselines that fail on CI. After an intended UI change, the `Update Screenshots on a PR` workflow commits them.
- **Mock only the native app.** The `MockBuilder` mocks stand in for a real boundary. Don't mock modules under `src/` in a flow spec, and don't reach a state through `page.evaluate` that a user reaches by clicking and typing.
- **"Nothing happened" needs a sign of life.** A test for "no prompt" also passes when the script never started. Pair it with something that did happen, as `assertAnyMockCallOccurred()` in `loginPage` does.
- **Say what you did not run.** A flow that passed on one platform is not verified on another.

## Traps

- **Use your own port when another checkout may be running tests.** On the default port 3210, Playwright reuses any server that already answers and skips the build. That server may serve another checkout's files. `AUTOFILL_TEST_PORT=<free port> npm run test:integration` builds and serves this checkout. `npm run test:screenshots` picks a free port by itself.
- **Write `--project=macos`, with the equals sign.** With a space, Playwright reads the next file path as a second project name and fails before any test.
- **The filename picks the platform.** `login-form.ios.spec.js` runs only in the `ios` project. The projects are `macos`, `ios`, `android`, `windows` and `extension`. Each one is device emulation plus a mocked native transport, not the native app.
- **CI retries a failed flow test up to seven times. A local run does not retry.** Unstable tests carry `@flaky` in their title. When only a `@flaky` test fails, rerun it with `--retries=2` and report both runs.
- **A Jest filter that matches nothing passes.** `-t 'no-such-form'` exits 0 with every test skipped. Read the counts.
- **A locally passing screenshot run says "no change from the base revision".** It does not check the committed baselines. After an intended UI change the local run fails, and that failure with its diff images is the result to report.

## Evidence

Playwright writes its report to `playwright-report/` and traces, screenshots and diff images to `test-results/`. Both are ignored by git and overwritten by the next run. To keep a run, send them elsewhere:

```sh
PLAYWRIGHT_HTML_OUTPUT_DIR="$EVIDENCE/report" npm run test:integration -- --output "$EVIDENCE/test-results" --trace on --project=macos integration-test/tests/login-form.macos.spec.js
```

Report the exact command, the revision and the pass and fail counts with it.
