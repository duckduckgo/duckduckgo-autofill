# Fill a saved login

A user with a saved login focuses a login form and gets the username and password filled. The saved login is offered in an in-page tooltip, in an overlay that the native app owns, or in a native prompt, depending on the platform.

## Sub-features

- `login-inline-tooltip` lists the saved login in a tooltip under the field and fills both fields when it is chosen (macOS).
- `login-overlay-open` asks the native app to open its overlay when the field is clicked or focused (macOS, Windows).
- `login-overlay-select` fills from a row chosen inside the overlay page.
- `login-native-prompt` asks the native app for a login on page load or on tap, and fills its reply (iOS, Android).
- `login-autosubmit` submits the form after a fill on iOS and Android, and does not on macOS.
- `login-unavailable` offers nothing when there is no saved login or when credentials autofill is switched off.
- `login-shadow-dom` fills fields that sit inside open shadow roots.

## How to get to it (user POV)

- Click the username or password field of a login form.
- Focus the field with the keyboard.
- Click the field's label.
- Load a page whose login form is in view (iOS and Android prompt without a tap).
- Tap a login field (iOS, Android).
- Choose a row in the overlay that the native app opened (macOS, Windows).

## Driving it with Playwright

Preconditions:

- The doctor prints no `FAIL` line.
- The spec's mocks hold one saved login: username `shane-123@duck.com`, password `123456`.
- The page is `integration-test/pages/login.html`, with fields `#email` and `#password` in the form `#login`.

- **Inline tooltip.** Click `#email`, then the tooltip row that shows the username. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=macos integration-test/tests/login-form.macos.spec.js -g "with in-page HTMLTooltip"`. `#email` holds `shane-123@duck.com` and `#password` holds `123456`.
- **Overlay opens.** Click `#email`, or focus it, with the overlay enabled. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=macos integration-test/tests/login-form.macos.spec.js -g "with overlay"`. Exactly one `showAutofillParent` message reaches the native mocks, with `wasFromClick` true for the click and false for the focus.
- **Overlay selection.** Choose the row with the username on `integration-test/pages/overlay.html`. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=macos integration-test/tests/login-form.macos.spec.js -g "selecting an item inside an overlay"`. A `pmHandlerGetAutofillCredentials` message is sent and no `closeAutofillParent` follows it.
- **Windows.** Click `#email` and choose the saved login. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=windows integration-test/tests/login-form.windows.spec.js`. Both fields hold the saved values, and the `when executing in the top frame` tests select a row in the overlay page.
- **Prompt on load.** Open the login page on a phone. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=ios integration-test/tests/login-form.ios.spec.js -g "autoprompt"`, and the same with `--project=android integration-test/tests/login-form.android.spec.js`. A `getAutofillData` message with `inputType` `credentials.username` is sent, and both fields hold the saved values.
- **Autosubmit.** Open the modal login form and tap the username field. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- -g "the form should be submitted after autofill"` for iOS and Android. The page shows the heading `Submitted!`. Run the same command with `-g "autofill should not submit the form automatically"` for macOS. The fields are filled and the form is not submitted.
- **Nothing to offer.** Click the username field with no saved login, then with credentials autofill off. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- -g "dont have saved credentials"` and the same command with `-g "inputType_credentials. is false"`. No `getAutofillData` message is sent, and on macOS the fields carry no icon.
- **Shadow DOM.** Click the username field of a form built from shadow roots. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=macos integration-test/tests/login-form.macos.spec.js -g "shadow roots"`. Both fields hold the saved values.
- **Proof.** Open `html/index.html` in the run directory. Each test lists its steps, and `test-results/<test>/trace.zip` holds the page before and after each action. Every test also carries the attachments `mock <n> <name> info`, one for each native message.

## Gotchas

- With the overlay enabled, the page only sends `showAutofillParent`. The rows render in a separate page, `overlay.html`, that runs with `isTopFrame` set. `login-overlay-open` and `login-overlay-select` are separate proofs.
- `by clicking a label` and `I should be able to use my saved credentials by clicking` are tagged `@flaky`. Rerun a failure with `--retries=2` before you report it.
- "Not prompted" also passes when the script never started. The specs pair it with a check that did happen, such as the key icon or `assertAnyMockCallOccurred()`. Keep that pairing in new tests.
- The mobile projects emulate a phone's viewport and user agent. The prompt itself belongs to the native app, so the proof ends at the `getAutofillData` message and the filled fields.
- `-g "with overlay"` matches three tests. Read the counts in the summary before you report which sub-feature passed.
