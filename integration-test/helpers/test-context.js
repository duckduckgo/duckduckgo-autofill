import { validPlatform } from './utils.js';
import { join } from 'path';
import { tmpdir } from 'os';
import { mkdtempSync, rmSync } from 'fs';
import { chromium, firefox } from '@playwright/test';
import { addMocksAsAttachments } from './harness.js';

const DATA_DIR_PREFIX = 'ddg-temp-';

/**
 */
export function testContext(test) {
    return test.extend({
        context: async ({ browser, browserName, headless }, use, testInfo) => {
            // use `testInfo.project.name` is something we support.
            const platform = validPlatform(testInfo.project.name);
            let context;
            /** @type {string | undefined} the browser profile of the extension project, removed after the test */
            let dataDir;

            try {
                // first, create the context
                switch (platform) {
                    case 'ios':
                    case 'android':
                    case 'macos':
                    case 'windows': {
                        context = await browser.newContext();
                        break;
                    }
                    case 'extension': {
                        const tmpDirPrefix = join(tmpdir(), DATA_DIR_PREFIX);
                        dataDir = mkdtempSync(tmpDirPrefix);
                        const browserTypes = { chromium, firefox };
                        const launchOptions = {
                            // Extensions need a persistent context. The `chromium` channel is the full Chromium build,
                            // whose headless mode loads them; the default headless shell does not.
                            // https://playwright.dev/docs/chrome-extensions
                            channel: browserName === 'chromium' ? 'chromium' : undefined,
                            // follows the `headless` option, so `--headed` still shows the browser
                            headless,
                            viewport: {
                                width: 1920,
                                height: 1080,
                            },
                            args: [
                                `--disable-extensions-except=${join(process.cwd(), 'integration-test', 'extension')}`,
                                `--load-extension=${join(process.cwd(), 'integration-test', 'extension')}`,
                            ],
                        };
                        context = await browserTypes[browserName].launchPersistentContext(dataDir, launchOptions);

                        // For manifest v3, we need to wait for the service worker. The limit makes an extension that
                        // failed to load an error here, instead of a test timeout that would skip the cleanup below.
                        if (context.serviceWorkers().length === 0) {
                            await context.waitForEvent('serviceworker', { timeout: 15000 });
                        }
                    }
                }

                // actually run the tests
                await use(context);

                // collect attachments (like mock calls) and append as attachments
                // note: skipping the extension for now, since it's testing setup has fallen behind
                if (platform !== 'extension') {
                    for (const page of context.pages()) {
                        await addMocksAsAttachments(page, test, testInfo);
                    }
                }
            } finally {
                await context?.close();
                if (dataDir) rmSync(dataDir, { recursive: true, force: true });
            }
        },
    });
}
