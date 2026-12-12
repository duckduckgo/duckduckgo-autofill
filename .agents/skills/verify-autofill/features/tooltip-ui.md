# Tooltip UI

The tooltip is what a user sees under a focused field or inside the native overlay: rows for saved logins, identities, credit cards and Duck Addresses, and the import passwords prompt. This feature covers how each of those states looks on every platform, in light and dark mode.

## Sub-features

- `ui-credentials` renders the saved login rows.
- `ui-identities` renders identity rows.
- `ui-credit-cards` renders credit card rows.
- `ui-emails` renders the Email Protection rows.
- `ui-import` renders the import passwords prompt.
- `ui-platform` applies each platform's styling to all of the above.
- `ui-dark-mode` applies the dark colour scheme to all of the above.

## How to get to it (user POV)

- Focus a field that Autofill can fill. The tooltip opens under it or in the native overlay.
- From this checkout, run `npm run debug-ui`. It opens the debug page, which renders every state at once: `http://localhost:3210/debug/index.html?platform=<macos|ios|android|windows|extension>`.

## Driving it with Playwright

Preconditions:

- The doctor prints no `FAIL` line.
- The state you want to prove is an entry in one of the arrays `credentials`, `identities`, `creditCards`, `creditCardsMore`, `emails` or `importTooltips` in `debug/ui-debug.js`.

- **Uncommitted work, all platforms.** Open the debug page for each platform in light and dark mode and compare with the last commit. Run `node .agents/skills/verify-autofill/scripts/verify.mjs screenshots --against HEAD --evidence "$EVIDENCE"`. Ten tests run, two for each of the five projects. The summary says `compared with renders of HEAD`, and one changed pixel fails a test.
- **A whole branch.** Run `node .agents/skills/verify-autofill/scripts/verify.mjs screenshots --against "$(git merge-base HEAD origin/main)" --evidence "$EVIDENCE"`. The same ten tests compare with the revision the branch started from.
- **The committed baselines.** Run `node .agents/skills/verify-autofill/scripts/verify.mjs screenshots --evidence "$EVIDENCE"`. Each test compares with `integration-test/screenshot-tests/__screenshots__/<project>/debug-ui.screenshots.spec.js/<light-mode|dark-mode>.png`, with the config's tolerance. This is the comparison CI runs.
- **One platform.** Add `-- --project=windows -g "light-mode"` to any of the commands above. One test runs.
- **A new state.** Add an entry to the matching array in `debug/ui-debug.js`, then run the first command. The comparisons fail, and each diff image shows the new tooltip.
- **Proof of no change.** Read `run.json` of an `--against` run: verdict `PASS`, and `against` names the revision. `baselines/` holds the renders it matched.
- **Proof of a change.** Read `test-results/<test>/` in the run directory. It holds `<mode>-expected.png`, `<mode>-actual.png` and `<mode>-diff.png` for each failed comparison, and the transcript gives the number of differing pixels.

## Gotchas

- The committed baselines come from GitHub's `macos-15` runner, and the tooltip text is drawn with the host's system font (`font-family: system-ui`). On macOS 27.2 an unchanged checkout of `main` (`064b1f407`) differs from every baseline by at least 4,600 pixels when compared exactly. At the config's tolerance eight screenshots have no differing pixel, and `windows` fails on every run: 35 pixels in `light-mode` and 23 in `dark-mode` against the 20 allowed. The counts change whenever the baselines are regenerated.
- The committed comparison also misses small colour changes. In one measurement, changing `--t-text-secondary` from an opacity of 0.72 to 0.66 altered 8,844 pixels in the `ios`, `android` and `extension` light screenshots and passed. `--against HEAD` failed exactly those three tests.
- Do not raise `maxDiffPixels` to absorb drift. In the same measurement, one changed character in one row moved 55 to 97 pixels at the config's threshold, so a limit of 100 would let it through.
- `--against` does not check the committed baselines. After an intended change they are stale until the `Update Screenshots on a PR` workflow rewrites them on the CI host. Never update them locally to get a pass: a baseline rendered on another host can fail in CI.
- `--against` renders the other revision with its own spec, page object and `debug/ui-debug.js`. A screenshot that exists only in the working tree has nothing to compare with and fails as a missing snapshot.
- The page is ready when `#importTooltips-0` is visible. `DebugUIPage.waitForTooltipsToRender()` waits for it, because the import tooltips are created last. If you reorder the sections in `debug/ui-debug.js`, update that wait.
- Each entry reserves room for its tooltip with `marginBottom` or `verticalSpacing`. Check the actual image of a new entry for overlap with the next one.
- The screenshots cover the default locale and theme variant only. `?locale=` and `?themeVariant=` exist on the debug page and are not compared, so report them as unverified.
- Each screenshot holds every state. One changed row fails all ten tests, and the diff image is the only way to see which row moved.
- This proves the web UI in Chromium at 1280 pixels wide. It does not prove how a native overlay window sizes or places it.
