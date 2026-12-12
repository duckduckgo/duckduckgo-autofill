# Autofill verification map

This directory is the maintained source for verifying the user-facing behaviour of DuckDuckGo Autofill. Read this index before driving, then use the matching feature file as the recipe. The suites, the helper and the proof standards are described in [../SKILL.md](../SKILL.md).

## Baseline preconditions

- Work from the repository root, on the Node version in `.nvmrc`.
- Run `node .agents/skills/verify-autofill/scripts/verify.mjs doctor` and require that no line starts with `FAIL`. Check that `checkout` and `revision` are the code you mean to verify.
- Set `EVIDENCE` to an evidence directory outside the checkout. The helper creates one and prints it when you pass none.
- The helper picks a free port for every Playwright run, so other checkouts can run at the same time. A second Playwright run in this checkout waits for the first.
- There is no seed data. Every flow spec sets up its own mocked native state, and the form tests read `test-forms/`.

## Driving conventions

- Treat every command as literal. Keep quoted titles and flags unchanged, and write `--project=<name>` with the equals sign.
- Everything after `--` is passed to Playwright or Jest. `-g` (Playwright) and `-t` (Jest) are regular expressions matched against the test title.
- A project stands for a platform's transport and device emulation: `macos`, `ios`, `android`, `windows`, `extension`. A spec runs only in the project named in its filename.
- Prefer the handles the specs already use: `[data-ddg-inputtype="..."]`, the test page's ids, tooltip rows by their text, and native messages by name.
- To prove behaviour that no listed test covers, add a test to the matching suite in its existing pattern, then add it to the feature file. Do not prove it with a one-off script.
- The native apps are out of scope. A flow proven here is proven for the web layer and its messages, not for the native prompt or overlay window.

## Proof and skip reporting

- A flow proof is the run directory of a targeted `flows` run: `run.json` with verdict `PASS`, the trace of each test, and the report's `mock <n> <name> info` attachments, which show every message sent to the native mocks.
- Every flow spec has those attachments except the two `extension` specs, whose messages go to the extension's service worker. Their proof of a message is the passing assertion and the trace.
- A UI proof is the run directory of a `screenshots --against <ref>` run: the report, the renders of `<ref>` it compared with, and the expected, actual and diff images of any change. Report the committed-baseline comparison as a second, separate result.
- A classification proof is the run directory of a `forms` run: `results.json` and the transcript, which ends with the classification statistics.
- Record the feature ID, the project and the command with every run you report.
- A verdict of `NO TESTS RAN` means that the filter matched nothing. Fix the filter. It is not a pass.
- Report an entry point you could not run with the command you tried and the reason. Do not report a platform as verified because another platform passed.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph that describes the user-visible behaviour. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behaviour.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with <harness>` starts with `Preconditions:` and uses labelled bullets that pair each user action with an exact command and an observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands and observable proof.

## Features

- [Fill a saved login](./login-autofill.md) covers the in-page tooltip, the overlay, the mobile prompt, autosubmit and the cases where nothing is offered.
- [Fill a Duck Address](./email-protection.md) covers personal and private addresses on each platform, signup forms and the in-context signup offer.
- [Offer to save a submitted form](./save-prompts.md) covers the save message for signup and login forms, partial forms, poor markup and disabled saving.
- [Tooltip UI](./tooltip-ui.md) covers how every tooltip state looks on each platform in light and dark mode.
- [Form classification](./form-classification.md) covers field types and submit buttons on the saved real-world forms.

## Not yet mapped

These specs in `integration-test/tests/` have no feature file yet. Run them by file path, and add a feature file when you first change the behaviour they cover.

- `credentials-import.macos.spec.js`: the import passwords prompt.
- `credit-card.ios.spec.js`: credit card fields on iOS.
- `bitwarden.macos.spec.js`: Bitwarden as the credentials provider.
- `password-update.macos.spec.js`: password change forms.
- `about-blank.ios.spec.js`: start-up in `about:blank` frames.
- `mutating-form.macos.spec.js`, `shadow-dom.macos.spec.js`: forms that change after load or sit in shadow DOM.
- `messaging.windows.spec.js`, `remote-config.windows.spec.js`: Windows messaging and remote disabling.
