# Autofill feature map

Where each user-facing feature is tested, and what to know before you rely on those tests. How the suites work is in [../SKILL.md](../SKILL.md) and the guides it links. To see how a feature is driven, read its spec and page helper: they are the examples.

Specs are in `integration-test/tests/`, named `<feature>.<platform>.spec.js`. Page helpers are in `integration-test/helpers/pages/`.

| Feature | Specs | Page helpers |
| --- | --- | --- |
| Fill a saved login | `login-form.*`, `shadow-dom.macos`, `mutating-form.macos`, `bitwarden.macos` | `loginPage`, `overlayPage`, `shadowDomPage`, `mutatingFormPage` |
| Fill a Duck Address | `email-autofill.*`, `incontext-signup.*` | `emailAutofillPage`, `incontextSignupPage`, `signupPage` |
| Offer to save or update a login | `save-prompts.*`, `password-update.macos` | `loginPage`, `signupPage`, `passwordUpdatePage` |
| Fill a credit card | `credit-card.ios` | `creditCardPage` |
| Import passwords prompt | `credentials-import.macos` | `loginPage`, `signupPage`, `overlayPage` |
| Start-up and platform messaging | `about-blank.ios`, `messaging.windows`, `remote-config.windows` | `aboutBlankPage`, `signupPage`, `loginPage` |
| Tooltip UI | `integration-test/screenshot-tests/debug-ui.screenshots.spec.js` | `debug-ui.page.js`, with the states in `debug/ui-debug.js` |
| Field and submit button classification | `src/Form/input-classifiers.test.js` | the forms in `test-forms/`, listed in `test-forms/index.json` |

When you add a spec or a feature, add it to the table.

## Fill a saved login

- With the overlay enabled, the page only sends `showAutofillParent`. The rows render in a separate page, `overlay.html`. "The overlay opens" and "a row in the overlay fills the form" are separate tests.
- On iOS and Android the prompt is native. The proof ends at the `getAutofillData` message and the filled fields.

## Fill a Duck Address

- In the `extension` project the messages go to the extension's service worker, so the report has no `mock <n> <name> info` attachments for them. The proof is the field value.
- Both tests in `email-autofill.extension.spec.js` are tagged `@flaky`.

## Offer to save or update a login

- The save prompt is native. The proof ends at the `storeFormData` message. Report the prompt's look and timing as unverified.
- "No message" is checked after a wait of half a second (`mockedCalls` with `minCount: 0`). Keep new negative tests on that helper.
- Android sends its payload as a JSON string. Read it through `payloadsOnly()`.
- Password generation and Duck Address fills also send `storeFormData`. Assert on the payload, not only on the count.

## Tooltip UI

- A local run compares with the base revision, and CI compares with the committed baselines. See "Screenshot tests: local and CI differ" in [../SKILL.md](../SKILL.md) before you read a pass or a failure.
- To cover a new state, add an entry to the matching array in `debug/ui-debug.js` (`credentials`, `identities`, `creditCards`, `emails`, `importTooltips`). It then appears in every screenshot.
- Each screenshot holds every state, so one changed row fails all ten tests. The diff image shows which row moved.
- The page counts as ready when `#importTooltips-0` is visible, because the import tooltips are created last. If you reorder the sections, update `waitForTooltipsToRender()`.
- Only the default locale and theme variant are compared. `?locale=` and `?themeVariant=` exist on the debug page. Report them as unverified.
- This proves the web UI in Chromium at 1280 pixels wide, not how a native overlay window sizes or places it.

## Field and submit button classification

- A form passes only when its mismatches equal its `expectedFailures` exactly. Fixing a known failure fails the test until you remove it from `index.json`.
- Remove `data-ddg-inputtype` attributes from pasted markup. They are Autofill's own output and would decide the result.
- The test turns on `unknown_username_categorization` and `password_variant_categorization`. A result here does not describe a platform that ships with them off.
- This proves classification on static markup. A form that builds itself with scripts needs a flow spec such as `mutating-form.macos.spec.js`.
