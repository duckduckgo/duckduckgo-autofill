# Form classification

Autofill decides what each field on a page is (a username, a password, a card number) and which button submits the form. A user sees the result as the right icon and the right suggestions on the right field. This feature covers that decision on saved copies of real forms.

## Sub-features

- `classify-fields` infers each field's type, and its variant where one is scored.
- `classify-submit` detects the form's submit buttons.
- `classify-expected` accounts for known misclassifications, so that both regressions and improvements fail the test.
- `classify-stats` prints the share of misclassified fields for each field type.

## How to get to it (user POV)

- Open a page with a login, signup, checkout or address form. Each file in `test-forms/` is the saved markup of such a form.
- Fields carry the expected answer in `data-manual-scoring="<type>"` or `"<type>.<variant>"`, and submit buttons in `data-manual-submit`.

## Driving it with Jest

Preconditions:

- The doctor prints no `FAIL` line for `node`, `dependencies` or `lockfile`. The port and the browsers do not matter.
- The form is a file in `test-forms/` and has an entry in `test-forms/index.json`.

- **All forms.** Run `node .agents/skills/verify-autofill/scripts/verify.mjs forms --evidence "$EVIDENCE"`. One test runs for each entry in `index.json`, named `Test <file> fields should NOT contain failures` or `Test <file> fields should contain <n> known failure(s): [...]`. The verdict is `PASS` with no failed test.
- **One form.** Run `node .agents/skills/verify-autofill/scripts/verify.mjs forms --evidence "$EVIDENCE" -- -t 'amazon_login.html'`. The summary reports one passed test and the rest skipped.
- **A new form.** Save the markup as `test-forms/<site>_<formtype>.html`, score its fields and submit button, add `{ "html": "<file>" }` to `index.json`, and run the one-form command with the new file name. `docs/real-world-html-tests.md` gives the steps.
- **Read a failure.** Open `transcript.log` in the run directory. For each mismatched field it prints `file`, `manualType`, `inferredType`, `manualVariant`, `inferredVariant`, `id`, `name` and the field's HTML.
- **Proof.** Read `run.json` for the counts and the end of `transcript.log` for `Input classification statistics` and `Submit button statistics`. Compare them with a run on the base commit when you claim an improvement.

## Gotchas

- `-t` is a regular expression matched against the whole test name. `-t 'login.html'` runs every login form. A pattern that matches nothing gives `NO TESTS RAN`.
- A form passes only when its mismatches equal `expectedFailures` exactly, in document order. Fixing a known failure fails the test until you remove it from `index.json`. Order is ignored only for entries marked `generated`.
- Submit buttons are counted separately through `expectedSubmitFalsePositives` and `expectedSubmitFalseNegatives`.
- Remove `data-ddg-inputtype` attributes from pasted markup. They are Autofill's own output and would decide the result.
- The tests run in jsdom, where every element has zero size. The test gives submit button candidates a size of 150 by 50. Override it in the markup with `data-mock-offsetWidth` and `data-mock-offsetHeight` when size decides the outcome.
- The test turns on `unknown_username_categorization` and `password_variant_categorization`. A result here does not describe a platform that ships with them off.
- The same file also runs credit card label and expiry date unit tests, so the total is higher than the number of forms.
- This proves classification on static markup. A form that builds itself with scripts needs a flow spec such as `mutating-form.macos.spec.js`.
