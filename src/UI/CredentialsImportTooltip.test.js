import { DeviceApi } from '../../packages/device-api/index.js';
import { createGlobalConfig } from '../config.js';
import { AndroidTransport } from '../deviceApiCalls/transports/android.transport.js';
import { AndroidInterface } from '../DeviceInterface/AndroidInterface.js';
import { Settings } from '../Settings.js';
import { HTMLTooltipUIController } from './controllers/HTMLTooltipUIController.js';

function createDevice() {
    const deviceApi = new DeviceApi(new AndroidTransport(createGlobalConfig()));
    const settings = Settings.default(createGlobalConfig(), deviceApi);
    return new AndroidInterface(createGlobalConfig(), deviceApi, settings);
}

/**
 * @param {AndroidInterface} device
 * @param {TopContextData['passwordManagerPromo']} passwordManagerPromo
 */
function showImportPrompt(device, passwordManagerPromo) {
    const controller = new HTMLTooltipUIController({ device, tooltipKind: 'modern' }, { testMode: true });
    const getPosition = () => ({ x: 0, y: 0, height: 0, width: 0, top: 0, left: 0, bottom: 0, right: 0 });
    const tooltip = controller.createTooltip(getPosition, {
        inputType: 'credentials.username',
        credentialsImport: true,
        passwordManagerPromo,
    });
    return { controller, tooltip };
}

/**
 * @param {import('./HTMLTooltip.js').HTMLTooltip} tooltip
 */
function rowLabels(tooltip) {
    return [...tooltip.shadow.querySelectorAll('.tooltip__button')].map((button) =>
        [...button.querySelectorAll('.label')].map((label) => label.textContent),
    );
}

describe('CredentialsImportTooltip', () => {
    const originalResizeObserver = global.ResizeObserver;
    const originalMutationObserver = global.MutationObserver;
    const originalIntersectionObserver = window.IntersectionObserver;

    beforeEach(() => {
        // @ts-ignore
        global.ResizeObserver = class {
            observe() {}
            disconnect() {}
        };
        // @ts-ignore
        global.MutationObserver = class {
            observe() {}
            disconnect() {}
        };
        // Report every observed element as visible, so a click on a tooltip button runs its handler
        // @ts-ignore
        window.IntersectionObserver = class {
            constructor(callback) {
                this.callback = callback;
            }
            observe(el) {
                this.callback([{ target: el, isIntersecting: true, isVisible: true }]);
            }
            disconnect() {}
        };
    });

    afterEach(() => {
        global.ResizeObserver = originalResizeObserver;
        global.MutationObserver = originalMutationObserver;
        window.IntersectionObserver = originalIntersectionObserver;
        document.body.innerHTML = '';
    });

    it('shows only the import row when there is no password manager promo', () => {
        const { tooltip, controller } = showImportPrompt(createDevice(), undefined);

        expect(rowLabels(tooltip)).toEqual([
            ['Import passwords to DuckDuckGo', 'Quickly and securely transfer your passwords from another browser or password manager.'],
            ["Don't Show Again"],
        ]);
        controller.destroy();
    });

    it('shows the discover row under the import row', () => {
        const { tooltip, controller } = showImportPrompt(createDevice(), { kind: 'discover' });

        expect(rowLabels(tooltip)).toEqual([
            ['Import passwords to DuckDuckGo', 'Quickly and securely transfer your passwords from another browser or password manager.'],
            ['Add a Password Manager Extension', 'Use 1Password, Bitwarden, and more in DuckDuckGo'],
            ["Don't Show Again"],
        ]);
        expect(tooltip.shadow.querySelector('img')).toBeNull();
        controller.destroy();
    });

    it('shows the install row with the extension name and icon', () => {
        const { tooltip, controller } = showImportPrompt(createDevice(), {
            kind: 'install',
            extensionName: '<b>1Password</b>',
            iconUri: 'https://example.com/icon.png?a=1&b="2"',
        });

        expect(rowLabels(tooltip)[1]).toEqual(['Add the <b>1Password</b> Extension', 'You use <b>1Password</b> in Chrome']);
        expect(tooltip.shadow.querySelector('b')).toBeNull();
        expect(tooltip.shadow.querySelector('img')?.getAttribute('src')).toBe('https://example.com/icon.png?a=1&b="2"');
        controller.destroy();
    });

    it('falls back to the generic extensions icon when the install icon fails to load', () => {
        const { tooltip, controller } = showImportPrompt(createDevice(), {
            kind: 'install',
            extensionName: '1Password',
            iconUri: 'https://example.com/missing.png',
        });

        tooltip.shadow.querySelector('img')?.dispatchEvent(new Event('error'));

        expect(tooltip.shadow.querySelector('img')).toBeNull();
        expect(rowLabels(tooltip)[1]).toEqual(['Add the 1Password Extension', 'You use 1Password in Chrome']);
        controller.destroy();
    });

    it('asks native to open the promo, then closes the prompt, when the promo row is clicked', () => {
        const device = createDevice();
        const { tooltip, controller } = showImportPrompt(device, { kind: 'discover' });
        const notify = jest.spyOn(device.deviceApi, 'notify').mockImplementation(async () => {});

        const row = tooltip.shadow.querySelectorAll('.tooltip__button')[1];
        row.dispatchEvent(new MouseEvent('mouseenter'));
        row.classList.add('currentFocus');
        tooltip.dispatchClick();

        expect(notify.mock.calls.map(([call]) => call.method)).toEqual(['openPasswordManagerPromo', 'closeAutofillParent']);
        controller.destroy();
    });
});
