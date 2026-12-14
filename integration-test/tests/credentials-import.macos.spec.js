import { createAutofillScript, forwardConsoleMessages, mockedCalls } from '../helpers/harness.js';
import { createWebkitMocks, macosContentScopeReplacements } from '../helpers/mocks.webkit.js';
import { createAvailableInputTypes } from '../helpers/utils.js';
import { expect, test as base } from '@playwright/test';
import { loginPage } from '../helpers/pages/loginPage.js';
import { overlayPage } from '../helpers/pages/overlayPage.js';
import { signupPage } from '../helpers/pages/signupPage.js';
import { loginWithIdentityPage } from '../helpers/pages/loginWithIdentityPage.js';

/**
 *  Tests for credentials import promotion prompt on macos
 */
const test = base.extend({});

test.describe('Import credentials prompt', () => {
    test('when credentialsImport is true, input is identities.firstName, credentials import prompt is not shown', async ({ page }) => {
        // enable in-terminal exceptions
        await forwardConsoleMessages(page);

        await createWebkitMocks()
            .withAvailableInputTypes(
                createAvailableInputTypes({
                    credentialsImport: true,
                }),
            )
            .applyTo(page);

        // Load the autofill.js script with replacements
        await createAutofillScript().replaceAll(macosContentScopeReplacements()).platform('macos').applyTo(page);

        const login = loginWithIdentityPage(page);
        await login.navigate();
        await login.clickIntoFirstNameInput();
        await login.credentialsImportPromptIsNotShown();
        await login.clickIntoUsernameInput();
        await login.credentialsImportPromptIsShown();
    });

    test('when availableInputTypes is set for credentials import, credentials import prompt is shown', async ({ page }) => {
        // enable in-terminal exceptions
        await forwardConsoleMessages(page);

        await createWebkitMocks()
            .withAvailableInputTypes(
                createAvailableInputTypes({
                    credentials: {
                        username: false,
                        password: false,
                    },
                    credentialsImport: true,
                }),
            )
            .applyTo(page);

        // Load the autofill.js script with replacements
        await createAutofillScript().replaceAll(macosContentScopeReplacements()).platform('macos').applyTo(page);

        const login = loginPage(page);
        await login.navigate();
        await login.clickIntoPasswordInput();
        await login.assertTooltipOpen('Import passwords to DuckDuckGo');
        await login.assertPixelsFired([{ pixelName: 'autofill_import_credentials_prompt_shown' }]);
    });

    test('when credentialsImport in availableInputTypes is false, credentials import prompt is not shown', async ({ page }) => {
        // enable in-terminal exceptions
        await forwardConsoleMessages(page);

        await createWebkitMocks()
            .withAvailableInputTypes(
                createAvailableInputTypes({
                    credentialsImport: false,
                }),
            )
            .applyTo(page);

        // Load the autofill.js script with replacements
        await createAutofillScript().replaceAll(macosContentScopeReplacements()).platform('macos').applyTo(page);

        const login = loginPage(page);
        await login.navigate();
        await login.clickIntoPasswordInput();
        await login.assertTooltipNotOpen('Import passwords to DuckDuckGo');
    });

    test('when credentialsImport in availableInputTypes is true, and the form is of type signup credentials import prompt is not shown', async ({
        page,
    }) => {
        // enable in-terminal exceptions
        await forwardConsoleMessages(page);

        await createWebkitMocks()
            .withAvailableInputTypes(
                createAvailableInputTypes({
                    credentialsImport: false,
                    email: true,
                }),
            )
            .applyTo(page);

        // Load the autofill.js script with replacements
        await createAutofillScript().replaceAll(macosContentScopeReplacements()).platform('macos').applyTo(page);

        const signup = signupPage(page);
        await signup.navigate();
        await signup.clickIntoEmailField();
        await signup.assertTooltipNotOpen('Import passwords to DuckDuckGo');
    });

    test.describe('in overlay', async () => {
        /**
         * @param {import('@playwright/test').Page} page
         * @param {TopContextData['passwordManagerPromo']} [passwordManagerPromo] - the password manager promo row to show, if any
         */
        async function openImportPrompt(page, passwordManagerPromo) {
            await forwardConsoleMessages(page);
            await createWebkitMocks()
                .withAvailableInputTypes(
                    createAvailableInputTypes({
                        credentials: {
                            username: false,
                            password: false,
                        },
                        credentialsImport: true,
                    }),
                )
                .withCredentialsImport?.('credentials.username', passwordManagerPromo)
                .applyTo(page);

            // Pretend we're running in a top-frame scenario
            await createAutofillScript()
                .replaceAll(macosContentScopeReplacements())
                .replace('isTopFrame', true)
                .replace('supportsTopFrame', true)
                .platform('macos')
                .applyTo(page);

            const overlay = overlayPage(page);
            await overlay.navigate();
            return overlay;
        }

        test('when credentials import prompt is clicked, native API call is made', async ({ page }) => {
            const overlay = await openImportPrompt(page);
            await overlay.clickButtonWithText('Import passwords to DuckDuckGo');

            const webkitCalls = await mockedCalls(page, { names: ['startCredentialsImportFlow'], minCount: 1 });
            await expect(webkitCalls.length).toBeGreaterThanOrEqual(1);
            await overlay.assertCloseAutofillParent();
        });

        test('when dismiss prompt is clicked, native API call is made', async ({ page }) => {
            const overlay = await openImportPrompt(page);
            await overlay.clickButtonWithText("Don't Show Again");

            const webkitCalls = await mockedCalls(page, { names: ['credentialsImportFlowPermanentlyDismissed'], minCount: 1 });
            await expect(webkitCalls.length).toBeGreaterThanOrEqual(1);
            await overlay.assertCloseAutofillParent();
        });

        test.describe('password manager promo row', () => {
            test('when there is no promo, the promo row is not shown', async ({ page }) => {
                const overlay = await openImportPrompt(page);

                await overlay.assertTooltipOpen('Import passwords to DuckDuckGo');
                await overlay.assertTextNotPresent('Add a Password Manager Extension');
            });

            test('when the promo is discover, the discover row is shown', async ({ page }) => {
                const overlay = await openImportPrompt(page, { kind: 'discover' });
                await overlay.assertPasswordManagerPromoRow({
                    heading: 'Add a Password Manager Extension',
                    text: 'Use 1Password, Bitwarden, and more in DuckDuckGo',
                });
            });

            test('when the promo is install, the row shows the extension name, browser name and icon', async ({ page }) => {
                const iconUri = 'https://example.com/icon.png';
                // Serve a blank image, so the icon loads instead of falling back to the generic one
                await page.route(iconUri, (route) =>
                    route.fulfill({
                        contentType: 'image/svg+xml',
                        body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"></svg>',
                    }),
                );
                const overlay = await openImportPrompt(page, {
                    kind: 'install',
                    extensionName: '<b>1Password</b>',
                    iconUri,
                    browserName: '<i>Microsoft Edge</i>',
                });

                // The names are escaped, so the tags show up as text instead of being rendered as markup
                await overlay.assertPasswordManagerPromoRow({
                    heading: 'Add the <b>1Password</b> Extension',
                    text: 'You use <b>1Password</b> in <i>Microsoft Edge</i>',
                    iconUri,
                });
            });

            test('when the install icon fails to load, the generic icon is shown', async ({ page }) => {
                const iconUri = 'https://example.com/missing.png';
                await page.route(iconUri, (route) => route.fulfill({ status: 404 }));
                const overlay = await openImportPrompt(page, {
                    kind: 'install',
                    extensionName: '1Password',
                    iconUri,
                    browserName: 'Google Chrome',
                });

                await overlay.assertPasswordManagerPromoRow({
                    heading: 'Add the 1Password Extension',
                    text: 'You use 1Password in Google Chrome',
                });
            });

            test('when the promo row is clicked, native API call is made', async ({ page }) => {
                const overlay = await openImportPrompt(page, { kind: 'discover' });
                await overlay.clickButtonWithText('Add a Password Manager Extension');

                await overlay.assertCallHappenedTimes('openPasswordManagerPromo', 1);
                await overlay.assertCloseAutofillParent();
                const importCalls = await mockedCalls(page, { names: ['startCredentialsImportFlow'], minCount: 0 });
                expect(importCalls).toHaveLength(0);
            });
        });
    });
});
