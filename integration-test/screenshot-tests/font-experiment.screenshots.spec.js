/**
 * THROWAWAY EXPERIMENT, NOT FOR MERGING.
 *
 * Renders the debug UI with three fonts and saves the screenshots, so that renders from CI and from another machine
 * can be compared:
 *  - system:  what the tooltips use today (`system-ui`)
 *  - arial:   a font that is installed with the OS
 *  - webfont: a font file from node_modules, so the same bytes on every machine
 *
 * The section labels (`<code>`) keep the browser's default monospace font in every variant.
 */
import { test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DebugUIPage } from './debug-ui.page.js';

const WEBFONT_URL = '/node_modules/@duckduckgo/privacy-test-pages/features/fonts/ProximaNova-Reg-webfont.woff2';
const VARIANTS = {
    system: null,
    arial: 'Arial',
    webfont: 'ExperimentWebFont',
};

test.describe('Font experiment', () => {
    for (const [variant, fontFamily] of Object.entries(VARIANTS)) {
        test(`render with ${variant} font`, async ({ page }, testInfo) => {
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
            await debugUI.lightMode();
            await debugUI.openPage();

            if (fontFamily) {
                await page.evaluate(
                    async ({ fontFamily, webfontUrl }) => {
                        const pageStyle = document.createElement('style');
                        pageStyle.textContent = `
                            @font-face { font-family: 'ExperimentWebFont'; src: url('${webfontUrl}') format('woff2'); }
                            body { font-family: '${fontFamily}' !important; }`;
                        document.head.append(pageStyle);
                        for (const root of /** @type {any} */ (window).__shadowRoots) {
                            const style = document.createElement('style');
                            style.textContent = `.wrapper, .wrapper * { font-family: '${fontFamily}' !important; }`;
                            root.append(style);
                        }
                        await document.fonts.load(`14px '${fontFamily}'`);
                        await document.fonts.load(`bold 14px '${fontFamily}'`);
                    },
                    { fontFamily, webfontUrl: WEBFONT_URL },
                );
            }
            await page.evaluate(() => document.fonts.ready);

            const outputDir = join(testInfo.project.outputDir, 'font-experiment');
            mkdirSync(outputDir, { recursive: true });
            const name = `${testInfo.project.name}-${variant}`;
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
