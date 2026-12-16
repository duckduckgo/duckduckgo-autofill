import { constants } from '../mocks.js';
import { addTopAutofillMouseFocus } from '../utils.js';
import { mockedCalls } from '../harness.js';
import { expect } from '@playwright/test';
import { genericPage } from './genericPage.js';

/**
 * @param {import("@playwright/test").Page} page
 */
export function overlayPage(page) {
    class OverlayPage {
        async navigate() {
            await page.goto(constants.pages.overlay);
        }

        /**
         * @param {string} text
         * @returns {Promise<void>}
         */
        async clickButtonWithText(text) {
            const button = await page.locator(`button:has-text("${text}")`);
            await addTopAutofillMouseFocus(page, button);
            await button.click({ force: true });
        }

        async dismissPasswordManagerPromoRow() {
            const button = page.getByRole('button', { name: 'Dismiss' });
            await addTopAutofillMouseFocus(page, button);
            await button.click({ force: true });
        }

        /**
         * When we're in an overlay, 'closeAutofillParent' should not be called.
         * @params {string} callName
         */
        async doesNotCloseParentAfterCall(callName) {
            const callNameCalls = await mockedCalls(page, { names: [callName] });
            expect(callNameCalls.length).toBeGreaterThanOrEqual(1);
            const closeAutofillParentCalls = await mockedCalls(page, { names: ['closeAutofillParent'], minCount: 0 });
            expect(closeAutofillParentCalls.length).toBe(0);
        }

        async assertCloseAutofillParent() {
            const closeAutofillParentCalls = await mockedCalls(page, { names: ['closeAutofillParent'] });
            expect(closeAutofillParentCalls.length).toBe(1);
        }

        async assertPixelsFired(pixels) {
            await genericPage(page).assertPixelsFired(pixels);
        }

        /**
         * @param {string} text
         * @return {Promise<void>}
         */
        async assertTooltipOpen(text) {
            return genericPage(page).assertTooltipOpen(text);
        }

        /**
         * When we're in an overlay, 'closeAutofillParent' should not be called.
         */
        async assertSelectedDetail() {
            return page.waitForFunction(() => {
                const calls = window.__playwright_autofill.mocks.calls;
                return calls.some((call) => call[0] === 'selectedDetail');
            });
        }

        async assertTextNotPresent(text) {
            const button = await page.locator(`button:has-text("${text}")`);
            await expect(button).toHaveCount(0);
        }

        /**
         * @param {object} expected
         * @param {string} expected.heading
         * @param {string} expected.text
         * @param {string} [expected.iconUri] - the extension icon; when omitted, the row must show the generic icon
         */
        async assertPasswordManagerPromoRow({ heading, text, iconUri }) {
            const row = page.locator(`button:has-text("${heading}")`);
            await expect(row).toBeVisible();
            await expect(row).toContainText(text);
            if (iconUri) {
                await expect(row.locator('img')).toHaveAttribute('src', iconUri);
            } else {
                await expect(row.locator('img')).toHaveCount(0);
            }
        }

        async assertCallHappenedTimes(callName, times) {
            const calls = await mockedCalls(page, { names: [callName], minCount: times });
            expect(calls.length).toBe(times);
        }

        /**
         * @param {import('../../../src/deviceApiCalls/__generated__/validators-ts').ThemeVariant} themeVariant
         */
        async assertThemeVariant(themeVariant) {
            const wrapper = page.locator('.wrapper');
            await expect(wrapper).toHaveAttribute('data-theme-variant', themeVariant);
        }
    }

    return new OverlayPage();
}
