---
name: verify-autofill
description: "Prove a change to DuckDuckGo Autofill (@duckduckgo/autofill: the script that classifies form fields, fills them and renders autofill tooltips inside DuckDuckGo's browsers and extension) with this repository's own test suites: Playwright flow specs, tooltip screenshot tests and real-world form classification tests. Use after changing anything under src/, debug/, test-forms/ or integration-test/, or when asked to verify, prove or reproduce autofill behaviour."
---

# Verify Autofill

Autofill is a script that DuckDuckGo's apps inject into web pages. There is no app to launch from this checkout. The repository's test suites are the verification harness: they run the built bundle in a real browser page, with the native app's side mocked.

This skill says which suite proves what, and lists the rules and traps that the suites and their docs don't spell out.

The native apps (macOS, iOS, Android, Windows) can't be built from this checkout. When a claim needs one (the native prompt, what the app does with a message, a change to the app's side too), go to the [ddg-workflow](https://github.com/duckduckgo/ddg-workflow) meta repo and follow its `skills/verify-autofill-in-apps/SKILL.md`. When this checkout is ddg-workflow's `autofill` submodule, `git rev-parse --show-superproject-working-tree` prints the meta repo's path. Otherwise look for a ddg-workflow checkout next to this one. Without one, report those claims as unverified.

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
- **Mock only the native app.** The `MockBuilder` mocks stand in for a real boundary. Don't mock modules under `src/` in a flow spec, and don't reach a state through `page.evaluate` that a user reaches by clicking and typing.
- **"Nothing happened" needs a sign of life.** A test for "no prompt" also passes when the script never started. Pair it with something that did happen, as `assertAnyMockCallOccurred()` in `loginPage` does.
- **Say what you did not run.** A flow that passed on one platform is not verified on another.

## Traps

- **Use your own port when another checkout may be running tests.** On the default port 3210, Playwright reuses any server that already answers and skips the build. That server may serve another checkout's files. `AUTOFILL_TEST_PORT=<free port> npm run test:integration` builds and serves this checkout. `npm run test:screenshots` picks a free port by itself.
- **Write `--project=macos`, with the equals sign.** With a space, Playwright reads the next file path as a second project name and fails before any test.
- **The filename picks the platform.** `login-form.ios.spec.js` runs only in the `ios` project. The projects are `macos`, `ios`, `android`, `windows` and `extension`. Each one is device emulation plus a mocked native transport, not the native app.
- **CI retries a failed flow test up to seven times. A local run does not retry.** Unstable tests carry `@flaky` in their title. When only a `@flaky` test fails, rerun it with `--retries=2` and report both runs.
- **A Jest filter that matches nothing passes.** `-t 'no-such-form'` exits 0 with every test skipped. Read the counts.

## Screenshot tests: local and CI differ

The tooltips use the system font, so a screenshot only matches a baseline taken on the same machine. `npm run test:screenshots` therefore compares with different baselines depending on where it runs:

| Where | Compares your working tree with | A pass means |
| --- | --- | --- |
| Your machine | The base revision (where the branch left the remote's `main`), rendered on this machine first. Any changed pixel fails. | Your changes did not alter the UI |
| CI | The committed baselines in `integration-test/screenshot-tests/__screenshots__/`, which CI rendered | The UI matches the committed baselines |

- **A local pass does not check the committed baselines.** It only says that nothing changed since the base revision.
- **After an intended UI change, the local run fails. That is the result to report**, with the diff images from `test-results/`. Check that they show the change you meant and nothing else.
- **Don't update the baselines on your own.** Not locally: `npm run test:screenshots:update` on your machine writes baselines that fail on CI. And not on CI, unless the person asks you to: accepting a visual change is their decision.
- **Alert the person instead.** Whenever a local screenshot run failed because of your change, say this in your report, in plain words:
    - The `screenshot-tests` check on the PR will fail, because CI's baselines still show the old UI.
    - They need to review the diff images. Give the paths in `test-results/` and say what changed in each.
    - If the change is what they want, they can ask you to update the baselines on CI.
- **When the person asks you to update the baselines**, run the `Update Screenshots on a PR` workflow on their PR: `gh workflow run screenshot-tests-update.yml -f pr_number=<number>`. It commits the new baselines to the PR as `Update screenshots via workflow`. The run shows as failed even when it worked, so check that the commit appeared, then pull it.
- **`-- --base=HEAD`** compares with the last commit, to see only uncommitted changes. Every other argument goes to Playwright.

The logic is in `scripts/test-screenshots.mjs`. The full explanation is in `docs/playwright-tests.md` under "Screenshot tests".

## Evidence

Playwright writes its report to `playwright-report/` and traces, screenshots and diff images to `test-results/`. Both are ignored by git and overwritten by the next run. To keep a run, send them to a directory outside the checkout (`$EVIDENCE` below):

```sh
PLAYWRIGHT_HTML_OUTPUT_DIR="$EVIDENCE/report" npm run test:integration -- --output "$EVIDENCE/test-results" --trace on --project=macos integration-test/tests/login-form.macos.spec.js
```

Report the exact command, the revision and the pass and fail counts with it.
