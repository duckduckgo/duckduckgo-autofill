import HTMLTooltip from './HTMLTooltip.js';
import { escapeXML } from '../autofill-utils.js';

/**
 * @typedef {NonNullable<import('../deviceApiCalls/__generated__/validators-ts').AvailableInputTypes['passwordManagerPromo']>} PasswordManagerPromo
 */

/**
 * @param {import('../locales/strings.js').TranslateFn} t
 * @param {PasswordManagerPromo} promo
 * @returns {string}
 */
function passwordManagerPromoRow(t, promo) {
    if (promo.kind === 'install') {
        const name = escapeXML(promo.extensionName);
        const browser = escapeXML(promo.browserName);
        return `
        <button class="tooltip__button tooltip__button--data tooltip__button--password-manager-promo tooltip__button--password-manager-promo--install js-password-manager-promo">
            <span class="tooltip__button__icon js-password-manager-promo-icon"><img src="${escapeXML(promo.iconUri)}" alt="" /></span>
            <span class="tooltip__button__text-container">
                <span class="label label--medium">${t('autofill:passwordManagerPromoInstallHeading', { name })}</span>
                <span class="label label--small">${t('autofill:passwordManagerPromoInstallText', { name, browser })}</span>
            </span>
        </button>`;
    }

    return `
        <button class="tooltip__button tooltip__button--data tooltip__button--password-manager-promo js-password-manager-promo">
            <span class="tooltip__button__text-container">
                <span class="label label--medium">${t('autofill:passwordManagerPromoDiscoverHeading')}</span>
                <span class="label label--small">${t('autofill:passwordManagerPromoDiscoverText')}</span>
            </span>
        </button>`;
}

class CredentialsImportTooltip extends HTMLTooltip {
    /**
     * @param {import("../DeviceInterface/InterfacePrototype.js").default} device
     * @param {PasswordManagerPromo | null | undefined} passwordManagerPromo
     * @param {{ onStarted(): void, onDismissed(): void, onPasswordManagerPromoOpened(): void }} callbacks
     */
    render(device, passwordManagerPromo, callbacks) {
        this.device = device;
        const t = device.t;

        this.shadow.innerHTML = `
${this.options.css}
<div class="wrapper wrapper--data ${this.options.isTopAutofill ? 'top-autofill' : ''}" hidden data-platform="${this.options.platform}" data-theme-variant="${this.options.themeVariant}">
    <div class="tooltip tooltip--data">
        <button class="tooltip__button tooltip__button--data tooltip__button--credentials-import js-promo-wrapper">
            <span class="tooltip__button__text-container">
                <span class="label label--medium">${t('autofill:credentialsImportHeading')}</span>
                <span class="label label--small">${t('autofill:credentialsImportText')}</span>
            </span>
        </button>${passwordManagerPromo ? passwordManagerPromoRow(t, passwordManagerPromo) : ''}
        <hr />
        <button class="tooltip__button tooltip__button--secondary js-dismiss">
            <span class="tooltip__button__text-container">
                <span class="label label--medium">${t('autofill:dontShowAgain')}</span>
            </span>
        </button>
    </div>
</div>
`;
        this.tooltip = this.shadow.querySelector('.tooltip');

        this.buttonWrapper = this.shadow.querySelector('.js-promo-wrapper');
        this.dismissWrapper = this.shadow.querySelector('.js-dismiss');

        this.registerClickableButton(this.buttonWrapper, () => {
            callbacks.onStarted();
        });
        this.registerClickableButton(this.dismissWrapper, () => {
            callbacks.onDismissed();
        });

        const promoButton = this.shadow.querySelector('.js-password-manager-promo');
        if (promoButton) {
            this.registerClickableButton(promoButton, () => {
                callbacks.onPasswordManagerPromoOpened();
            });
            // The extension icon is remote, so show the generic extensions icon if it can't load
            const promoIcon = this.shadow.querySelector('.js-password-manager-promo-icon');
            promoIcon?.querySelector('img')?.addEventListener('error', () => {
                promoIcon.remove();
                promoButton.classList.remove('tooltip__button--password-manager-promo--install');
            });
        }

        this.init();
        return this;
    }
}

export { CredentialsImportTooltip };
