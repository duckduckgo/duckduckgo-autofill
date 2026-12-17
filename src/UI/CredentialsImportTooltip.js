import HTMLTooltip from './HTMLTooltip.js';
import { registerPasswordManagerPromoRow, renderPasswordManagerPromoRow } from './passwordManagerPromoRow.js';

class CredentialsImportTooltip extends HTMLTooltip {
    /**
     * @param {import("../DeviceInterface/InterfacePrototype.js").default} device
     * @param {import('./passwordManagerPromoRow.js').PasswordManagerPromo | null | undefined} passwordManagerPromo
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
        </button>${passwordManagerPromo ? renderPasswordManagerPromoRow(t, passwordManagerPromo) : ''}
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

        registerPasswordManagerPromoRow(this, {
            onOpened: () => callbacks.onPasswordManagerPromoOpened(),
        });

        this.init();
        return this;
    }
}

export { CredentialsImportTooltip };
