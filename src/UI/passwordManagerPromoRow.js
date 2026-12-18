import { escapeXML } from '../autofill-utils.js';

/**
 * @typedef {NonNullable<import('../deviceApiCalls/__generated__/validators-ts').AvailableInputTypes['passwordManagerPromo']>} PasswordManagerPromo
 */

/**
 * @param {import('../locales/strings.js').TranslateFn} t
 * @param {PasswordManagerPromo} promo
 * @param {{ separatorAbove?: boolean, dismissible?: boolean }} [options] - separatorAbove puts an hr above the row
 * that is removed with it. dismissible adds a button that removes the row.
 * @returns {string}
 */
export function renderPasswordManagerPromoRow(t, promo, { separatorAbove = false, dismissible = false } = {}) {
    const name = escapeXML(promo.extensionName);
    const isInstall = promo.kind === 'install';
    const dismissButton = dismissible
        ? `
        <button class="password-manager-promo__dismiss js-password-manager-promo-dismiss" aria-label="${t('autofill:passwordManagerPromoDismiss')}"></button>`
        : '';
    const icon = isInstall
        ? `
            <span class="tooltip__button__icon js-password-manager-promo-icon"><img src="${escapeXML(promo.iconUri)}" alt="" /></span>`
        : '';

    // The hr stays outside the row's container: the shared styles hide an hr that is a first child
    const separator = separatorAbove ? '<hr class="js-password-manager-promo-separator" />' : '';

    return `
        ${separator}
        <div class="password-manager-promo${dismissible ? ' password-manager-promo--dismissible' : ''} js-password-manager-promo-container">
        <button class="tooltip__button tooltip__button--data tooltip__button--password-manager-promo${isInstall ? ' tooltip__button--password-manager-promo--install' : ''} js-password-manager-promo">${icon}
            <span class="tooltip__button__text-container">
                <span class="label label--medium">${t('autofill:passwordManagerPromoHeading')}</span>
                <span class="label label--small">${t('autofill:passwordManagerPromoText', { name })}</span>
            </span>
        </button>${dismissButton}
        </div>`;
}

/**
 * Makes the row from {@link renderPasswordManagerPromoRow} clickable, if the tooltip shows it.
 * Dismissing the row removes it from the tooltip, so the rest of the tooltip stays usable.
 * @param {import('./HTMLTooltip.js').default} tooltip
 * @param {{ onOpened(): void, onDismissed?(): void }} callbacks
 */
export function registerPasswordManagerPromoRow(tooltip, callbacks) {
    const container = tooltip.shadow.querySelector('.js-password-manager-promo-container');
    const promoButton = tooltip.shadow.querySelector('.js-password-manager-promo');
    if (!container || !promoButton) return;

    tooltip.registerClickableButton(promoButton, callbacks.onOpened);

    // The extension icon is remote, so show the generic extensions icon if it can't load
    const promoIcon = tooltip.shadow.querySelector('.js-password-manager-promo-icon');
    promoIcon?.querySelector('img')?.addEventListener('error', () => {
        promoIcon.remove();
        promoButton.classList.remove('tooltip__button--password-manager-promo--install');
    });

    const dismissButton = tooltip.shadow.querySelector('.js-password-manager-promo-dismiss');
    if (!dismissButton) return;

    tooltip.registerClickableButton(dismissButton, () => {
        callbacks.onDismissed?.();
        tooltip.clickableButtons.delete(promoButton);
        tooltip.clickableButtons.delete(dismissButton);
        tooltip.unsetActiveButton();
        container.remove();
        tooltip.shadow.querySelector('.js-password-manager-promo-separator')?.remove();
        // The overlay window is sized to the tooltip, so report the smaller size right away.
        // On macOS the tooltip is at least as tall as that window, which would keep it from shrinking
        if (tooltip.tooltip) tooltip.tooltip.style.minHeight = 'auto';
        tooltip.setSize();
        tooltip.checkPosition();
    });
}
