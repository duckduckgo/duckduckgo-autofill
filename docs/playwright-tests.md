# Playwright testing for Autofill

You'll find a growing number of tests within `integration-test/tests` - these tests
are intended to be scripted as a user would interact with our application.

## Intention

The integration tests in this project serve 2 primary purposes

**1) They help during development**

Because you can script common flows that you'd normally test manually anyway, you end up being efficient with your time as you'll need to open native applications far fewer times during the day

**2) They act as automated QA within our workflows / release cycles**

These tests encode the most common/important user flows into executable scripts, this is a massive
help when running locally, but becomes even more so when running on every Pull Request.

They are **not** a replacement for manual testing - instead they fill the gap between unit tests
and manual tests.

### Test files

These live within `integration-test/tests`

- the files are named with the following format `<feature>.<platform>.spec.js`
- this format matches the configuration inside `playwright.config.js`

### Mocking

Cross-platform mocking is achieved via implementations of `MockBuilder`. This is done
to offer an API that reads well and can be replicated for each platform. For example, mocking
the user flow of having a private+personal email address on both webkit + android would look
like the following:

```javascript
// webkit mocks
await createWebkitMocks()
    .withPrivateEmail("x")
    .withPersonalEmail("y")
    .applyTo(page)

// android mocks
await createAndroidMocks()
    .withPrivateEmail("x")
    .withPersonalEmail("y")
    .applyTo(page)
```

All future mocks should uphold this constraint of conforming to the `MockBuilder` interface. You can see
the first two implementations of mocking in `integration-test/helpers/mocks.js`

### Testing a different build

`createAutofillScript()` loads `dist/autofill.js` by default. To test another build target, such as the iOS build
that waits in `about:blank` frames, pass its path to `.bundle()`:

```javascript
await createAutofillScript()
    .replaceAll(iosContentScopeReplacements())
    .platform('ios')
    .bundle('./dist/autofill.ios.js')
    .applyTo(page)
```

Unless a server is already running on port 3210, Playwright runs `npm run build` before the tests (see `webServer` in
`playwright.config.js`). So edit files in `src/`, not `dist/` - changes to `dist/` get overwritten.

The port is 3210 by default. Playwright reuses the server if one is already running (e.g. git worktrees, for example).
To run tests of several checkouts at the same time, pass the port to each test run:

```shell
AUTOFILL_TEST_PORT=3220 npm run test:integration
```

`npm run serve` always uses port 3210.

### Page Helpers

Create wrappers/helpers for known test pages so that duplicated is reduced across test files. Inside
`integration-test/helpers/pages` you'll see there are already wrappers around many test
pages and their intention is to hide implementation details (like selectors etc) away from the actual
test files.

In this example, the creator of the test file does not need to know how to navigate to the correct
page, nor the specific details of what `clickIntoInput` does - it's about readability of tests. These
methods should be named in a styles that matches what the application does, or what you expect it to do.

```js
const emailPage = emailAutofillPage(page)
await emailPage.navigate()
await emailPage.clickIntoInput()
```

Assertions can live in page helpers too. For example, `integration-test/tests/about-blank.ios.spec.js` doesn't import
`expect` at all - every step and assertion is a named method on `aboutBlankPage`, so the spec reads as a list of steps:

```js
const frames = aboutBlankPage(page)
await frames.openWithAutofillInEveryFrame()
await frames.addFrameWithoutSrc('frame')
await frames.assertAutofillDormant('frame')

await frames.writeFormWithDocumentWrite('frame')
await frames.assertAutofillStarted('frame')
```

## How to run locally

```shell
npm run test:integration
```

## Running only flaky tests

```shell
npm run test:integration -- --grep '@flaky' 
```

## Running everything BUT flaky tests

```shell
npm run test:integration -- --grep-invert '@flaky' 
```

## Screenshot tests

`integration-test/screenshot-tests` takes a screenshot of the [debug UI](./ui-debug.md) for each platform, in light
and dark mode.

```shell
npm run test:screenshots
```

The tooltips use the system font, so a screenshot only matches a baseline that was taken on the same machine. That is
why the command works differently on your machine and on CI:

- **Locally**, it first takes the baselines on your machine, from the revision where your branch left the remote's
  `main`. Then it compares your working tree with them. A pass means your changes did not alter the UI. A failure
  shows what they altered: look at the diff images in `test-results/`, or run `npx playwright show-report`.
- **On CI**, it compares with the committed baselines in `integration-test/screenshot-tests/__screenshots__`.

```shell
# compare with the last commit instead, to see only uncommitted changes
npm run test:screenshots -- --base=HEAD
# every other argument goes to Playwright
npm run test:screenshots -- --project=macos
```

A local run uses a free port of its own, so `AUTOFILL_TEST_PORT` is not needed.

### When you change the UI on purpose

1. The local run fails. That is the expected result: check that the diff images show the change you meant.
2. Push. The `screenshot-tests` check on your PR fails, because the committed baselines are now outdated.
3. Run the `Update Screenshots on a PR` workflow with your PR number, from the Actions tab or with
   `gh workflow run screenshot-tests-update.yml -f pr_number=<number>`. It commits the new baselines to your PR.

Don't update the committed baselines from your machine (`npm run test:screenshots:update`): they would not match on CI.

### Why it works this way

We tried a simpler setup, with one set of baselines for everyone and all text in a fixed font (Arial). CI and a Mac
then match almost exactly, but Windows and Linux machines still don't: they have a different Arial or none, and draw
text differently. Comparing with a baseline from the same machine works everywhere.

---

# Workflows

## Add a new test

- Either add a new file in `integration-test/tests`, or just copy/paste an existing one for the
platform that you are targeting.
- Decide on what you need to mock: what data does this test require? (use existing examples as a guide)
- Write your script: use the page helpers if they exist, or create your own. Always aim for the test scripts to read as a user would interact with the application. When you have logic that makes that difficult, abstract it away! This is what separates integration tests from unit tests.

## Debug a failing CI test run

When a test has failed in Github Actions, you can download the artifact produced and use the [Trace Viewer](https://playwright.dev/docs/trace-viewer) to debug any problems.

## Debug a failing test

Because tests run in parallel (for speed), failures can be tricky to isolate, follow these steps:

1) First, set `workers: 1` in `playwright.config.js` - this will cause the tests to run sequentially, making it immediately obvious which file had the problem
2) Once you've discovered the file with the flaxy/broken test, isolate further by using `.only` if needed, eg:

    ```javascript
    test.only("autofill email", () => {
        // snip
    })
    ```

3) now you can re-run this single test in isolation
4) if you want to click around the page, and open devtools etc add a `await page.pause()` at a place in the test script where you'd like it to pause and run the `test:integration:showui` command.

   ```javascript
   await emailPage.navigate();
   await page.pause() // <-- add this
   // other steps won't execute now
   ```
