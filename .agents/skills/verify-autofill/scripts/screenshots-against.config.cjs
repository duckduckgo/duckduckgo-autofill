/**
 * The repository's screenshot suite, compared with renders made on this machine instead of the committed baselines.
 *
 * verify.mjs uses it twice for `screenshots --against <ref>`: in a temporary checkout of <ref> to write the renders,
 * then in this checkout to compare with them. The projects, viewport, spec and page object stay those of the
 * checkout's own playwright-screenshots.config.js.
 */
const { join } = require('node:path');

const root = process.env.VERIFY_SCREENSHOTS_ROOT;
const renders = process.env.VERIFY_SCREENSHOTS_RENDERS;
const port = Number(process.env.VERIFY_SCREENSHOTS_PORT);
if (!root || !renders || !port) throw new Error('run this config through verify.mjs screenshots --against <ref>');

const base = require(join(root, 'playwright-screenshots.config.js'));

module.exports = {
    ...base,
    testDir: join(root, 'integration-test/screenshot-tests'),
    snapshotPathTemplate: join(renders, '{projectName}/{testFilePath}/{arg}{ext}'),
    // Two renders of the same page on one machine are identical, so every changed pixel is a change in the UI.
    expect: { ...base.expect, toHaveScreenshot: { ...base.expect?.toHaveScreenshot, maxDiffPixels: 0, threshold: 0 } },
    use: { ...base.use, baseURL: `http://localhost:${port}` },
    // The other revision may predate AUTOFILL_TEST_PORT, so the server is started here, on a port that was free.
    webServer: { command: `npx http-server -c-1 --port ${port} ./`, cwd: root, port, reuseExistingServer: false },
};
