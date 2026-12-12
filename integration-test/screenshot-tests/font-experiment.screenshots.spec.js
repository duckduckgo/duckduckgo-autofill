/**
 * THROWAWAY EXPERIMENT, NOT FOR MERGING.
 *
 * Renders the debug UI with different fonts and saves the screenshots, so that renders from CI and from another machine
 * can be compared:
 *  - system:  what the page uses today (`system-ui` in the tooltips, the default monospace font in the section labels)
 *  - arial:   all text in a font that is installed with the OS
 *  - webfont: all text in a font file from node_modules, so the same bytes on every machine
 */
import { test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DebugUIPage } from './debug-ui.page.js';

const WEBFONT_URL = '/node_modules/@duckduckgo/privacy-test-pages/features/fonts/ProximaNova-Reg-webfont.woff2';
// `smoothing: true` also gives the page text the antialiasing setting that the tooltips already have.
const VARIANTS = {
    system: null,
    arial: { fontFamily: 'Arial', smoothing: true },
    'arial-default-smoothing': { fontFamily: 'Arial', smoothing: false },
    webfont: { fontFamily: 'ExperimentWebFont', smoothing: true },
};
const MODES = ['light', 'dark'];

test.describe('Font experiment', () => {
    for (const mode of MODES)
        for (const [variant, font] of Object.entries(VARIANTS)) {
            test(`render with ${variant} font in ${mode} mode`, async ({ page }, testInfo) => {
                // The tooltips live in closed shadow roots. Remember each root, so a style can be added to it.
                await page.addInitScript(() => {
                    const attachShadow = Element.prototype.attachShadow;
                    /** @type {any} */ (window).__shadowRoots = [];
                    Element.prototype.attachShadow = function (init) {
                        const root = attachShadow.call(this, init);
                        /** @type {any} */ (window).__shadowRoots.push(root);
                        return root;
                    };
                });

                const debugUI = DebugUIPage.create(page, testInfo);
                await debugUI.reducedMotion();
                await (mode === 'dark' ? debugUI.darkMode() : debugUI.lightMode());
                await debugUI.openPage();

                if (font) {
                    await page.evaluate(
                        async ({ fontFamily, smoothing, webfontUrl }) => {
                            const pageStyle = document.createElement('style');
                            pageStyle.textContent = `
                            @font-face { font-family: 'ExperimentWebFont'; src: url('${webfontUrl}') format('woff2'); }
                            body, body * { font-family: '${fontFamily}' !important; ${smoothing ? '-webkit-font-smoothing: antialiased !important;' : ''} }`;
                            document.head.append(pageStyle);
                            for (const root of /** @type {any} */ (window).__shadowRoots) {
                                const style = document.createElement('style');
                                style.textContent = `.wrapper, .wrapper * { font-family: '${fontFamily}' !important; }`;
                                root.append(style);
                            }
                            await document.fonts.load(`14px '${fontFamily}'`);
                            await document.fonts.load(`bold 14px '${fontFamily}'`);
                        },
                        { ...font, webfontUrl: WEBFONT_URL },
                    );
                }
                await page.evaluate(() => document.fonts.ready);

                const outputDir = join(testInfo.project.outputDir, 'font-experiment');
                mkdirSync(outputDir, { recursive: true });
                const name = `${testInfo.project.name}-${mode}-${variant}`;
                await page.screenshot({ path: join(outputDir, `${name}.png`), fullPage: true, animations: 'disabled' });

                // Which font files the browser really used for the heading and for a section label.
                const cdp = await page.context().newCDPSession(page);
                await cdp.send('DOM.enable');
                await cdp.send('CSS.enable');
                const { root } = await cdp.send('DOM.getDocument');
                const usedFonts = {};
                for (const selector of ['h1', 'code']) {
                    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
                    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
                    usedFonts[selector] = fonts.map((font) => `${font.familyName} (${font.postScriptName})`);
                }
                const shadowRoots = await page.evaluate(() => /** @type {any} */ (window).__shadowRoots.length);
                writeFileSync(join(outputDir, `${name}.json`), JSON.stringify({ usedFonts, shadowRoots }, null, 2));
            });
        }
});
