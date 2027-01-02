/**
 * ClientHub - Simulated iPhone WebKit regression
 *
 * Reproduces the iOS Safari upload flow with Playwright WebKit and an iPhone 13
 * device profile: mount the PWA, initialize the real OCR worker, simulate the
 * file-picker visibility round-trip, upload a photographed card, continue to
 * Review, and ensure the page never reloads or crashes while using only the
 * plain WASM ONNX Runtime bundle.
 *
 * Skips cleanly on machines where the Playwright WebKit browser is not
 * installed, so the default Chromium test run remains portable.
 */
const { test, expect } = require('@playwright/test');
const path = require('path');
const { webkit, devices } = require('playwright');

const { PROJECT_ROOT, startStaticServer } = require('./support/ocr-corpus');

test.describe('Simulated iPhone WebKit OCR upload', () => {
    test('completes a real card scan on iPhone 13 without reload, crash, or JSEP runtime', async () => {
        test.setTimeout(180000);

        let browser = null;
        try {
            browser = await webkit.launch({ headless: true });
        } catch (err) {
            browser = null;
        }
        test.skip(!browser, 'Playwright WebKit is not installed in this environment.');
        if (!browser) return;

        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const context = await browser.newContext({ ...devices['iPhone 13'] });
        const page = await context.newPage();
        const requests = [];
        const pageErrors = [];
        let crashCount = 0;
        let mainFrameNavigations = 0;

        page.on('request', (request) => requests.push(request.url()));
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('crash', () => { crashCount += 1; });
        page.on('framenavigated', (frame) => {
            if (frame === page.mainFrame()) mainFrameNavigations += 1;
        });

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load', timeout: 60000 });
            await page.waitForFunction(() => {
                const el = document.querySelector('#v2-app');
                return Boolean(window.Alpine && el && window.Alpine.$data && window.Alpine.$data(el));
            }, null, { timeout: 30000 });
            await page.evaluate(async () => {
                await navigator.serviceWorker.ready;
                return true;
            });

            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const el = document.querySelector('#v2-app');
                const data = window.Alpine && window.Alpine.$data ? window.Alpine.$data(el) : null;
                return Boolean(data && (data.workerReady === true || data.workerFailed === true));
            }, null, { timeout: 180000 });

            const initState = await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return {
                    workerReady: data.workerReady,
                    workerFailed: data.workerFailed,
                    ocrError: data.ocrError
                };
            });
            expect(initState).toEqual({
                workerReady: true,
                workerFailed: false,
                ocrError: ''
            });

            // Opening the native photo picker backgrounds Safari and returning
            // fires visibilitychange; the app releases and re-initializes OCR.
            await page.evaluate(() => {
                Object.defineProperty(document, 'visibilityState', {
                    configurable: true,
                    get: () => 'hidden'
                });
                document.dispatchEvent(new Event('visibilitychange'));
            });
            await page.waitForTimeout(200);
            await page.evaluate(() => {
                Object.defineProperty(document, 'visibilityState', {
                    configurable: true,
                    get: () => 'visible'
                });
                document.dispatchEvent(new Event('visibilitychange'));
            });

            const cardPath = path.join(PROJECT_ROOT, 'tests', 'Visiting-Card-2.jpg');
            await page.setInputFiles('#scan-upload-input', cardPath);
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return Boolean(data && data.scanBusy === false && (data.frontText || data.ocrError));
            }, null, { timeout: 180000 });

            const scanState = await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return {
                    frontText: data.frontText,
                    ocrError: data.ocrError,
                    scanStage: data.scanStage
                };
            });
            expect(scanState.ocrError).toBe('');
            expect(scanState.frontText).toContain('9403892313');
            expect(scanState.frontText).toContain('9650186182');
            expect(scanState.frontText).toContain('8700695618');

            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            await page.click('#scan-continue-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-phone-0')).toHaveValue('9403892313');
            await expect(page.locator('#review-phone-1')).toHaveValue('9650186182');
            await expect(page.locator('#review-phone-2')).toHaveValue('8700695618');

            const reviewState = await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return {
                    currentView: data.currentView,
                    workerReady: data.workerReady,
                    hasWorker: Boolean(data._worker)
                };
            });
            expect(reviewState).toEqual({
                currentView: 'review',
                workerReady: false,
                hasWorker: false
            });

            expect(mainFrameNavigations, 'page must not reload or loop').toBe(1);
            expect(crashCount, 'WebKit page crashes').toBe(0);
            expect(pageErrors, 'page errors').toEqual([]);

            const jsepRequests = requests.filter((requestUrl) => /ort-wasm-simd-threaded\.jsep|\/vendor\/ort\/ort\.min\.js(?:$|\?)/.test(requestUrl));
            expect(jsepRequests, 'JSEP runtime must not be requested').toEqual([]);
            expect(requests.some((requestUrl) => /\/vendor\/ort\/ort\.wasm\.min\.js(?:$|\?)/.test(requestUrl))).toBe(true);
            expect(requests.some((requestUrl) => /\/vendor\/ort\/ort-wasm-simd-threaded\.wasm(?:$|\?)/.test(requestUrl))).toBe(true);
        } finally {
            await context.close().catch(() => {});
            await browser.close().catch(() => {});
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
