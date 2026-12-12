/// <reference path="./integration-test/screenshot-tests/playwright.d.ts" />
const { devices } = require('@playwright/test');

/**
 * The port of the local web server. Pass different AUTOFILL_TEST_PORT to run parallel tests for several checkouts (e.g. git worktrees).
 */
const port = Number(process.env.AUTOFILL_TEST_PORT) || 3210;

/**
 * Outside CI, `npm run test:screenshots` compares with baselines taken on this machine from the base revision,
 * not with the committed ones. It sets these two variables. See scripts/test-screenshots.mjs.
 */
const localBaselines = process.env.SCREENSHOT_BASELINES; // the directory of those baselines
const serveFrom = process.env.SCREENSHOT_SERVE_FROM; // the checkout of the base revision, while its baselines are taken

/**
 * Playwright configuration for screenshot tests.
 * Uses a desktop viewport for all platforms since debug-ui is a test harness.
 *
 * @see https://playwright.dev/docs/test-configuration
 * @type {import('@playwright/test').PlaywrightTestConfig}
 */
const config = {
    testDir: './integration-test/screenshot-tests',
    /* Maximum time one test can run for. */
    timeout: 60 * 1000,
    expect: {
        /**
         * Maximum time expect() should wait for the condition to be met.
         */
        timeout: 10000,
        toHaveScreenshot: localBaselines
            ? /* Same machine, same rendering: every changed pixel counts */
              { maxDiffPixels: 0, threshold: 0 }
            : /* Allow some pixel differences for font rendering variations */
              { maxDiffPixels: 20 },
    },
    fullyParallel: true,
    /* Fail the build on CI if you accidentally left test.only in the source code. */
    forbidOnly: !!process.env.CI,
    /* Retry on CI only */
    retries: process.env.CI ? 2 : 0,
    /* Run tests in parallel */
    workers: process.env.CI ? 2 : 4,
    /* Reporter to use. See https://playwright.dev/docs/test-reporters */
    reporter: process.env.CI ? 'github' : [['html', { open: 'never' }]],
    /* Shared settings for all the projects below. */
    use: {
        /* Base URL to use in actions like `await page.goto('/')`. */
        baseURL: `http://localhost:${port}`,
        /* Collect trace when retrying the failed test. */
        trace: 'on-first-retry',
        /* Viewport width for consistent rendering */
        viewport: { width: 1280, height: 800 },
    },
    /* Let Playwright start/stop the server for us */
    webServer: {
        port,
        reuseExistingServer: true,
        // the same server as `npm run serve`, on the chosen port
        command: `npm run build && npx http-server -c-1 --port ${port} ./`,
        // builds the debug UI too. Set here, not in the command, so that it also works in Windows cmd
        env: { DEBUG_UI: 'true' },
        ignoreHTTPSErrors: true,
        cwd: serveFrom,
    },
    /* Configure snapshot paths per-platform */
    snapshotPathTemplate: `${localBaselines || '{testDir}/__screenshots__'}/{projectName}/{testFilePath}/{arg}{ext}`,

    /* Configure projects for each platform - all use Desktop Chrome for consistent rendering */
    projects: [
        {
            name: 'ios',
            use: {
                ...devices['Desktop Chrome'],
                platform: 'ios',
            },
        },
        {
            name: 'android',
            use: {
                ...devices['Desktop Chrome'],
                platform: 'android',
            },
        },
        {
            name: 'extension',
            use: {
                ...devices['Desktop Chrome'],
                platform: 'extension',
            },
        },
        {
            name: 'macos',
            use: {
                ...devices['Desktop Chrome'],
                platform: 'macos',
            },
        },
        {
            name: 'windows',
            use: {
                ...devices['Desktop Chrome'],
                platform: 'windows',
            },
        },
    ],
};

module.exports = config;
