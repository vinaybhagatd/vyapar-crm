/**
 * ClientHub
 * Phase 16.3 - Landing page Razorpay Pro payment
 *
 * Guards the one-time Pro pricing section, Razorpay hosted Payment Link
 * configuration, placeholder behavior, configured checkout navigation and
 * secret hygiene. See docs/TASK-16.3-LANDING-RAZORPAY-PAYMENT.md.
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const LANDING_PATH = path.join(PROJECT_ROOT, 'landing.html');
const EXTERNAL_ASSET_RE = /^https:\/\/(?:cdn\.tailwindcss\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

function readLanding() {
    return fs.readFileSync(LANDING_PATH, 'utf8');
}

function withPaymentLink(html, paymentLink) {
    return html.replace(/paymentLink:\s*'[^']*'/, `paymentLink: '${paymentLink}'`);
}

async function blockExternalAssets(page) {
    await page.route(EXTERNAL_ASSET_RE, (route) => route.abort());
}

test.describe('Phase 16.3 - Landing Razorpay Pro payment', () => {

    test('ships a one-time Pro pricing section and a safe Razorpay configuration', () => {
        const html = readLanding();

        expect(html).toContain('id="pricing"');
        expect(html).toContain('id="razorpay-pay-btn"');
        expect(html).toContain('id="razorpay-pay-label"');
        expect(html).toContain('id="razorpay-payment-status"');
        expect(html).toContain('id="pro-price"');
        expect(html).toContain('data-price-inr="1499"');
        expect(html).toContain('Pay with Razorpay');
        expect(html).toContain('Secured by Razorpay');
        expect(html).toContain("gateway: 'razorpay'");
        expect(html).toContain("planName: 'ClientHub Pro'");
        expect(html).toContain('priceInr: 1499');
        expect(html).toContain("paymentLink: 'https://razorpay.me/@clienthub'");
        expect(html).toContain('window.ClientHubPayment');

        // Hosted Payment Link only: no Razorpay secret or key material in the page.
        expect(html).not.toMatch(/key_secret|keySecret|RAZORPAY_KEY_SECRET/i);
        expect(html).not.toMatch(/\brzp_(?:live|test)_[A-Za-z0-9]+/);

        // Existing landing content stays intact.
        expect(html).toContain('id="features"');
        expect(html).toContain('https://clienthub-crm.netlify.app/');
        expect(html).toContain('Podcast-1-Turn_Business_Cards_Into_Instant_Deals.m4a');
    });

    test('empty Payment Link reveals an accessible setup message instead of navigating', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        await blockExternalAssets(page);

        const html = withPaymentLink(readLanding(), '');
        await page.setContent(html, { waitUntil: 'load' });

        await expect(page.locator('#pricing')).toBeVisible();
        await expect(page.locator('#pro-price')).toHaveText('&#8357;1,499');
        await expect(page.locator('#razorpay-pay-label')).toHaveText('Pay with Razorpay');
        await expect(page.locator('#razorpay-payment-status')).toBeHidden();

        const config = await page.evaluate(() => window.ClientHubPayment);
        expect(config).toEqual({
            gateway: 'razorpay',
            planName: 'ClientHub Pro',
            priceInr: 1499,
            paymentLink: '',
            isConfigured: false
        });
        expect(await page.evaluate(() => Object.isFrozen(window.ClientHubPayment))).toBe(true);

        await page.click('#razorpay-pay-btn');
        await expect(page.locator('#razorpay-payment-status')).toBeVisible();
        await expect(page.locator('#razorpay-payment-status')).toContainText('not configured yet');
        await expect(page.locator('#razorpay-payment-status')).toHaveAttribute('role', 'status');
        expect(page.url()).not.toContain('rzp.io');
        expect(pageErrors).toEqual([]);
    });

    test('configured HTTPS Payment Link opens the hosted Razorpay checkout', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        await blockExternalAssets(page);
        await page.route('https://rzp.io/l/clienthub-pro-test', (route) => route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: '<!DOCTYPE html><title>Razorpay Checkout</title><p>Hosted checkout</p>'
        }));

        const html = withPaymentLink(readLanding(), 'https://rzp.io/l/clienthub-pro-test');
        await page.setContent(html, { waitUntil: 'load' });

        await expect(page.locator('#razorpay-pay-btn')).toHaveAttribute('href', 'https://rzp.io/l/clienthub-pro-test');
        await expect(page.locator('#razorpay-payment-status')).toBeHidden();

        const config = await page.evaluate(() => window.ClientHubPayment);
        expect(config).toEqual({
            gateway: 'razorpay',
            planName: 'ClientHub Pro',
            priceInr: 1499,
            paymentLink: 'https://rzp.io/l/clienthub-pro-test',
            isConfigured: true
        });

        await Promise.all([
            page.waitForURL('https://rzp.io/l/clienthub-pro-test'),
            page.click('#razorpay-pay-btn')
        ]);
        await expect(page).toHaveTitle('Razorpay Checkout');
        expect(pageErrors).toEqual([]);
    });
});
