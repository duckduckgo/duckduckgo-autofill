# Offer to save a submitted form

When a user submits a login or signup form, Autofill sends what they entered to the native app, which then raises its save or update prompt. From this checkout the user-visible result is the `storeFormData` message.

## Sub-features

- `save-signup` reports the username and password of a submitted signup form.
- `save-login` reports a submitted login form with username and password, password only, or username only.
- `save-disabled` sends nothing when saving credentials is switched off.
- `save-poor-form` reports a form that is submitted with Enter or with a button outside the form (iOS, Android).
- `save-partial-off` sends nothing for a username-only form when partial saves are off (Windows).
- `save-address` sends nothing for an address form that also has inputs Autofill does not handle (macOS).

## How to get to it (user POV)

- Fill a form and click its submit button.
- Fill a form and press Enter while an input has focus.
- Fill a form and click a button that sits outside the form element.

## Driving it with Playwright

Preconditions:

- The doctor prints no `FAIL` line.
- The pages are `integration-test/pages/login.html` (forms `#login`, `#login-2` for username only, `#login-3` for password only) and `integration-test/pages/signup.html` (button `Sign up`).
- The user types `dax@wearejh.com` and `123456` unless the spec says otherwise.

- **Login form on macOS.** Type both values into `#login` and click its submit button. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=macos integration-test/tests/save-prompts.macos.spec.js -g "Prompting to save from a login form"`. The first `storeFormData` message carries the typed `credentials` and `trigger` `formSubmission`, for each of the three field combinations.
- **Signup form.** Type an email and a password and click `Sign up`. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- -g "Prompting to save from a signup form"`. It runs on macOS, iOS, Android and Windows, and each sends `storeFormData` with the typed values.
- **iOS and Android.** Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=ios integration-test/tests/save-prompts.ios.spec.js` and `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=android integration-test/tests/save-prompts.android.spec.js`. Each covers the signup form, the three login combinations, the poor form and disabled saving.
- **Poor form.** Press Enter in an input, or click the button outside the form. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- -g "poor login form"`. `storeFormData` is sent for Enter and for a matching outside button, and is not sent when the outside button does not match the form type.
- **Saving off.** Submit the login form with `credentials_saving` false, and on Windows a username-only form with partial saves off. Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- -g "not prompt to save|not be prompted to save"`. It runs four tests on iOS, Android and Windows, and none sends a `storeFormData` message.
- **Windows.** Run `node .agents/skills/verify-autofill/scripts/verify.mjs flows --evidence "$EVIDENCE" -- --project=windows integration-test/tests/save-prompts.windows.spec.js`. The payload sits under `Data.credentials` in the Windows message.
- **Proof.** Open `html/index.html` in the run directory and read the `mock <n> storeFormData info` attachment of each test. It shows the exact payload.

## Gotchas

- The save prompt is native. The proof ends at the message, so report the prompt's look and timing as unverified.
- "No message" is checked after a wait of half a second (`mockedCalls` with `minCount: 0`). A message that arrives later is missed, so keep new negative tests on the same helper and do not shorten the wait.
- Android sends its payload as a JSON string. Read it through `payloadsOnly()`, as the page helpers do.
- Password generation and Duck Address fills also send `storeFormData`. In a spec that mixes them, assert on the payload and not only on the count.
- Changed-password forms are covered by `password-update.macos.spec.js`, which is not mapped here yet.
