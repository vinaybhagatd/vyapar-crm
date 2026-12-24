/**
 * ClientHub
 * Phase 14.2 - HubSpot-style scanner UI refinement
 *
 * Guards the UI review fixes on top of Task 14.1:
 *   - clipped stage vignette instead of the 9999 px frame shadow
 *   - AA text contrast + 3:1 status dots + visible confidence labels
 *   - 320 px header fit, stacked phone actions, painted 28 px clear disc
 *   - error alert and capture-stage failure/retry behavior, no-text badge
 *   - snippet target helper/aria/highlight, scanning dock lock
 *   - desktop capture max 680 px, review max 960 px two-column at >= 960 px
 *
 * Real ONNX inference is not exercised; scanner state is driven via Alpine.
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.wasm': 'application/wasm',
    '.mjs': 'text/javascript; charset=utf-8',
    '.onnx': 'application/octet-stream'
};

function startStaticServer(rootDir) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            const relPath = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
            const filePath = path.join(rootDir, relPath);

            if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not found');
                return;
            }

            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            fs.createReadStream(filePath).pipe(res);
        });

        server.listen(0, '127.0.0.1', () => {
            resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
        });
    });
}

async function waitForScanner(page) {
    await page.waitForFunction(() => {
        const scanner = document.querySelector('#ch-card-scanner');
        const data = window.Alpine && window.Alpine.$data && scanner && window.Alpine.$data(scanner);
        return Boolean(data && typeof data.cardAligned === 'boolean' && typeof data.fieldStatus === 'function');
    }, null, { timeout: 20000 });
}

async function openScanner(browser, { mobile = true, viewport = null } = {}) {
    const { server, url } = await startStaticServer(PROJECT_ROOT);
    const size = viewport || (mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 });
    const context = await browser.newContext(mobile
        ? { viewport: size, isMobile: true, hasTouch: true }
        : { viewport: size });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.goto(`${url}/index.html`, { waitUntil: 'load' });
    await waitForScanner(page);
    await page.waitForTimeout(150);
    return {
        server,
        context,
        page,
        url,
        pageErrors,
        close: async () => {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    };
}

function parseRgb(css) {
    const match = String(css).match(/rgba?\(([^)]+)\)/);
    if (!match) throw new Error(`Not an rgb colour: ${css}`);
    const parts = match[1].split(',').map((v) => parseFloat(v.trim()));
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
}

function blendOver(color, backdrop) {
    const fg = parseRgb(color);
    const bg = parseRgb(backdrop);
    return {
        r: fg.r * fg.a + bg.r * (1 - fg.a),
        g: fg.g * fg.a + bg.g * (1 - fg.a),
        b: fg.b * fg.a + bg.b * (1 - fg.a),
        a: 1
    };
}

function luminance(rgb) {
    const channel = (value) => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

function contrastRatio(a, b) {
    const l1 = luminance(a);
    const l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const CARD = { r: 30, g: 41, b: 59, a: 1 }; // #1e293b dark card surface

async function seedReview(page, { emptyText = false } = {}) {
    await page.evaluate((empty) => {
        const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
        const canvas = document.createElement('canvas');
        canvas.width = 700;
        canvas.height = 400;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#f7f1e3';
        ctx.fillRect(0, 0, 700, 400);
        scanner.previewDataUrl = canvas.toDataURL('image/png');
        scanner.stage = 'review';
        scanner.mappedLead = {
            name: 'Mira Shah',
            phone: '+91 98765 43210',
            email: 'mira@example.com',
            company: 'Northstar Studio',
            jobTitle: 'Founder'
        };
        scanner.confidence = {
            name: 'high', phone: 'high', email: 'high', company: 'warn', jobTitle: 'high'
        };
        scanner.ocrText = empty
            ? ''
            : 'Mira Shah\nFounder\nNorthstar Studio\n+91 98765 43210\nmira@example.com\nGSTIN 27ABCDE1234F1Z5';
        scanner.unmappedLines = ['GSTIN 27ABCDE1234F1Z5'];
    }, emptyText);
}

test.describe('Phase 14.2 - HubSpot scanner UI refinement', () => {

    test('ships local refinement CSS under the bumped cache and declares new classes', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const tokens = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        expect(html).not.toContain('<style');
        expect(html).not.toMatch(/(?:href|src)="https?:\/\//);
        expect(tokens).not.toContain('@import');
        expect(tokens).not.toMatch(/url\(\s*["']?https?:/);
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v38-cache';");
        expect(sw).not.toContain('clienthub-v26-cache');
        expect(sw).toContain('"./src/styles/tokens.css"');

        const scannerCss = tokens.slice(tokens.indexOf('/*'));
        expect(scannerCss).not.toContain('0 0 0 9999px');
        for (const cls of [
            'ch-hs-review__layout', 'ch-hs-review__media', 'ch-hs-review__details',
            'ch-hs-confidence', 'ch-hs-field__status', 'ch-hs-error',
            'ch-hs-error__text', 'ch-hs-error__actions', 'ch-hs-error__btn',
            'ch-hs-snippets__hint', 'ch-hs-badge--empty', 'ch-hs-engine-badge--error'
        ]) {
            expect(tokens, `missing .${cls}`).toContain(`.${cls}`);
        }
        for (const cls of [
            'ch-hs-review__layout', 'ch-hs-review__media', 'ch-hs-review__details',
            'ch-hs-confidence', 'ch-hs-field__status', 'ch-hs-error',
            'ch-hs-error__text', 'ch-hs-error__actions', 'ch-hs-error__btn',
            'ch-hs-snippets__hint'
        ]) {
            expect(html, `markup does not use ${cls}`).toContain(cls);
        }
    });

    test('paints the capture vignette in a clipped stage layer below the controls', async ({ browser }) => {
        const s = await openScanner(browser);
        try {
            const { page } = s;
            const stack = await page.evaluate(() => {
                const style = (sel) => getComputedStyle(document.querySelector(sel));
                const stage = document.querySelector('.ch-hs-viewfinder__stage');
                const before = getComputedStyle(stage, '::before');
                return {
                    overflowX: document.documentElement.scrollWidth > window.innerWidth,
                    frameShadow: style('.ch-hs-card-frame').boxShadow,
                    frameZ: style('.ch-hs-card-frame').zIndex,
                    frameBg: style('.ch-hs-card-frame').backgroundColor,
                    stageOverflow: style('.ch-hs-viewfinder__stage').overflow,
                    stagePosition: style('.ch-hs-viewfinder__stage').position,
                    stageIsolation: style('.ch-hs-viewfinder__stage').isolation,
                    beforeContent: before.content,
                    beforeBg: before.backgroundColor,
                    beforeZ: before.zIndex,
                    beforePointer: before.pointerEvents,
                    helperZ: style('.ch-hs-helper-pill').zIndex,
                    badgeZ: style('.ch-hs-engine-badge').zIndex,
                    dockPosition: style('.ch-hs-dock').position,
                    dockZ: style('.ch-hs-dock').zIndex,
                    barZ: style('.ch-hs-viewfinder__bar').zIndex,
                    shutterCoreBg: style('.ch-hs-shutter__core').backgroundColor,
                    scanBg: style('#scan-card-btn').backgroundColor
                };
            });

            expect(stack.overflowX).toBe(false);
            expect(stack.frameShadow).toBe('none');
            expect(stack.frameZ).toBe('1');
            expect(stack.frameBg).toBe('rgb(11, 22, 35)');
            expect(stack.stageOverflow).toBe('hidden');
            expect(stack.stagePosition).toBe('relative');
            expect(stack.stageIsolation).toBe('isolate');
            expect(stack.beforeContent).not.toBe('none');
            expect(stack.beforeBg).toBe('rgba(11, 22, 35, 0.62)');
            expect(stack.beforeZ).toBe('0');
            expect(stack.beforePointer).toBe('none');
            expect(Number(stack.helperZ)).toBeGreaterThan(Number(stack.frameZ));
            expect(Number(stack.badgeZ)).toBeGreaterThan(Number(stack.frameZ));
            expect(stack.dockPosition).toBe('relative');
            expect(Number(stack.dockZ)).toBeGreaterThan(0);
            expect(Number(stack.barZ)).toBeGreaterThan(0);
            expect(stack.shutterCoreBg).toBe('rgb(255, 255, 255)');
            expect(stack.scanBg).toBe('rgb(79, 70, 229)');
        } finally {
            await s.close();
        }
    });

    test('meets AA contrast, shows confidence labels and handles no-text review', async ({ browser }) => {
        const s = await openScanner(browser);
        try {
            const { page } = s;
            await seedReview(page);
            await expect(page.locator('.ch-hs-review__bar')).toBeVisible();

            const palette = await page.evaluate(() => {
                const cs = (sel) => getComputedStyle(document.querySelector(sel));
                const statuses = [...document.querySelectorAll('.ch-hs-field__status')];
                const dots = [...document.querySelectorAll('.ch-hs-field .ch-hs-dot')];
                return {
                    saveColor: cs('.ch-hs-review__save').color,
                    saveBg: cs('.ch-hs-review__save').backgroundColor,
                    retakeColor: cs('.ch-hs-review__retake').color,
                    toggleColor: cs('.ch-hs-thumb__toggle').color,
                    badgeColor: cs('.ch-hs-badge').color,
                    badgeBg: cs('.ch-hs-badge').backgroundColor,
                    statusTexts: statuses.map((el) => el.textContent.trim()),
                    statusColors: statuses.map((el) => getComputedStyle(el).color),
                    dotColors: dots.map((el) => getComputedStyle(el).backgroundColor)
                };
            });

            const saveBg = parseRgb(palette.saveBg);
            expect(palette.saveBg).toBe('rgb(79, 70, 229)');
            expect(contrastRatio(parseRgb(palette.saveColor), saveBg)).toBeGreaterThanOrEqual(4.5);

            expect(palette.retakeColor).toBe('rgb(165, 180, 252)');
            expect(contrastRatio(parseRgb(palette.retakeColor), CARD)).toBeGreaterThanOrEqual(4.5);
            expect(palette.toggleColor).toBe('rgb(165, 180, 252)');
            expect(contrastRatio(parseRgb(palette.toggleColor), CARD)).toBeGreaterThanOrEqual(4.5);

            expect(palette.badgeColor).toBe('rgb(134, 239, 172)');
            expect(contrastRatio(parseRgb(palette.badgeColor), blendOver(palette.badgeBg, 'rgb(30, 41, 59)')))
                .toBeGreaterThanOrEqual(4.5);

            expect(palette.statusTexts).toEqual([
                'High confidence', 'High confidence', 'High confidence', 'Needs review', 'High confidence'
            ]);
            for (const color of palette.statusColors) {
                expect(contrastRatio(parseRgb(color), CARD)).toBeGreaterThanOrEqual(4.5);
            }
            expect(palette.dotColors).toEqual([
                'rgb(134, 239, 172)', 'rgb(134, 239, 172)', 'rgb(134, 239, 172)', 'rgb(252, 211, 77)', 'rgb(134, 239, 172)'
            ]);
            for (const color of palette.dotColors) {
                expect(contrastRatio(parseRgb(color), CARD)).toBeGreaterThanOrEqual(3);
            }

            // Clearing a field flips both dot and text to the empty/missing state.
            const nameRow = page.locator('.ch-hs-field').first();
            await nameRow.locator('.ch-hs-field__clear').click();
            await expect(nameRow.locator('.ch-hs-field__status')).toHaveText('Missing');
            const emptyState = await nameRow.evaluate((row) => ({
                status: getComputedStyle(row.querySelector('.ch-hs-field__status')).color,
                dot: getComputedStyle(row.querySelector('.ch-hs-dot')).backgroundColor
            }));
            expect(emptyState.status).toBe('rgb(203, 213, 225)');
            expect(emptyState.dot).toBe('rgb(148, 163, 184)');
            expect(contrastRatio(parseRgb(emptyState.status), CARD)).toBeGreaterThanOrEqual(4.5);
            expect(contrastRatio(parseRgb(emptyState.dot), CARD)).toBeGreaterThanOrEqual(3);

            // OCR parsing records job-title confidence instead of leaving it permanently at review.
            const parsedConfidence = await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner._applyOcrResponse({
                    text: 'Mira Shah\nFounder\nNorthstar Studio\n+91 98765 43210\nmira@example.com'
                });
                return { jobTitle: scanner.mappedLead.jobTitle, confidence: scanner.confidence.jobTitle };
            });
            expect(parsedConfidence.jobTitle).toBe('Founder');
            expect(parsedConfidence.confidence).toBe('high');

            // Empty OCR text changes the thumbnail badge instead of claiming extraction.
            await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.ocrText = '';
            });
            await expect(page.locator('.ch-hs-badge')).toHaveText('No text detected');
            await expect(page.locator('.ch-hs-badge')).toHaveClass(/ch-hs-badge--empty/);
            await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.ocrText = 'Mira Shah';
            });
            await expect(page.locator('.ch-hs-badge')).toHaveText('OCR Extracted');
        } finally {
            await s.close();
        }
    });

    test('fits the 320 px review header, thumb banner and full-width stacked actions', async ({ browser }) => {
        const s = await openScanner(browser, { mobile: true, viewport: { width: 320, height: 720 } });
        try {
            const { page } = s;
            await seedReview(page);
            await expect(page.locator('.ch-hs-review__bar')).toBeVisible();

            const layout = await page.evaluate(() => {
                const rect = (sel) => {
                    const r = document.querySelector(sel).getBoundingClientRect();
                    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
                };
                const bar = rect('.ch-hs-review__bar');
                const retake = rect('.ch-hs-review__retake');
                const titleEl = document.querySelector('.ch-hs-review__title');
                const titleRect = titleEl.getBoundingClientRect();
                const save = rect('.ch-hs-review__save');
                const thumb = rect('.ch-hs-thumb');
                const actions = rect('.ch-hs-actions');
                const buttons = [...document.querySelectorAll('.ch-hs-actions button')].map((b) => {
                    const r = b.getBoundingClientRect();
                    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
                });
                const clearStyle = getComputedStyle(document.querySelector('.ch-hs-field__clear'));
                return {
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    bar, retake, save,
                    title: { left: titleRect.left, right: titleRect.right, width: titleRect.width },
                    titleClipped: titleEl.scrollWidth > titleEl.clientWidth + 1,
                    thumbHeight: Math.round(thumb.height),
                    hintDisplay: getComputedStyle(document.querySelector('.ch-hs-thumb__hint')).display,
                    actions, buttons,
                    clearWidth: Math.round(document.querySelector('.ch-hs-field__clear').getBoundingClientRect().width),
                    clearHeight: Math.round(document.querySelector('.ch-hs-field__clear').getBoundingClientRect().height),
                    clearPadding: clearStyle.padding,
                    clearClip: clearStyle.backgroundClip
                };
            });

            expect(layout.overflow).toBe(false);
            expect(layout.titleClipped).toBe(false);
            expect(layout.retake.right).toBeLessThanOrEqual(layout.title.left + 0.5);
            expect(layout.title.right).toBeLessThanOrEqual(layout.save.left + 0.5);
            expect(layout.retake.left).toBeGreaterThanOrEqual(layout.bar.left);
            expect(layout.save.right).toBeLessThanOrEqual(layout.bar.right + 0.5);
            expect(layout.hintDisplay).toBe('none');
            expect(layout.thumbHeight).toBeLessThanOrEqual(72);

            expect(layout.actions.width).toBeGreaterThan(200);
            expect(layout.buttons).toHaveLength(2);
            for (const button of layout.buttons) {
                expect(Math.abs(button.width - layout.actions.width)).toBeLessThanOrEqual(1);
            }
            expect(layout.buttons[1].top).toBeGreaterThanOrEqual(layout.buttons[0].bottom + 7);

            expect(layout.clearWidth).toBe(44);
            expect(layout.clearHeight).toBe(44);
            expect(layout.clearPadding).toBe('8px');
            expect(layout.clearClip).toBe('content-box');
        } finally {
            await s.close();
        }
    });

    test('renders failure alerts, stays in capture and retries the OCR worker', async ({ browser }) => {
        const s = await openScanner(browser);
        try {
            const { page } = s;
            const failure = await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner._failWorker(new Error('OCR worker offline'));
                return {
                    stage: scanner.stage,
                    workerFailed: scanner.workerFailed,
                    workerReady: scanner.workerReady,
                    error: scanner.error
                };
            });
            expect(failure.stage).toBe('capture');
            expect(failure.workerFailed).toBe(true);
            expect(failure.workerReady).toBe(false);
            expect(failure.error).toBe('OCR worker offline');

            const alert = page.locator('.ch-hs-error');
            await expect(alert).toBeVisible();
            await expect(alert).toHaveAttribute('role', 'alert');
            await expect(alert.locator('.ch-hs-error__text')).toHaveText('OCR worker offline');
            await expect(page.locator('.ch-hs-engine-badge')).toHaveText('OCR unavailable');
            await expect(page.locator('.ch-hs-engine-badge')).toHaveClass(/ch-hs-engine-badge--error/);
            await expect(page.getByRole('button', { name: 'Retry OCR' })).toBeVisible();

            const retry = await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                let initCalls = 0;
                const realInit = scanner.initScanner;
                scanner.initScanner = function stubInit() {
                    initCalls += 1;
                    return Promise.resolve();
                };
                scanner.retryWorker();
                scanner.initScanner = realInit;
                return { initCalls, error: scanner.error, workerFailed: scanner.workerFailed, workerReady: scanner.workerReady };
            });
            expect(retry).toEqual({ initCalls: 1, error: '', workerFailed: false, workerReady: false });
            await expect(alert).toBeHidden();

            // A failed scan returns to capture with the alert instead of an empty review screen.
            await page.evaluate(async () => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.workerFailed = false;
                const rejected = Promise.reject(new Error('OCR unavailable'));
                rejected.catch(() => {});
                scanner._readyPromise = rejected;
                const file = new File(['card'], 'card.png', { type: 'image/png' });
                await scanner.handleCardFile({ target: { files: [file], value: 'card.png' } });
            });
            await expect(page.locator('.ch-hs-viewfinder')).toBeVisible();
            await expect(page.locator('.ch-hs-review')).toBeHidden();
            await expect(alert).toBeVisible();
            await expect(alert.locator('.ch-hs-error__text')).toHaveText('OCR unavailable');
            const stageAfterFailure = await page.evaluate(() => ({
                stage: window.Alpine.$data(document.querySelector('#ch-card-scanner')).stage,
                overflow: document.documentElement.scrollWidth > window.innerWidth
            }));
            expect(stageAfterFailure).toEqual({ stage: 'capture', overflow: false });
            expect(s.pageErrors).toEqual([]);
        } finally {
            await s.close();
        }
    });

    test('labels snippets with the active target row and locks the dock while scanning', async ({ browser }) => {
        const s = await openScanner(browser);
        try {
            const { page } = s;
            await seedReview(page);
            await page.locator('#scan-field-email').focus();
            await expect(page.locator('.ch-hs-snippets__hint')).toHaveText('Tap a snippet to add it to Email');
            const snippet = await page.evaluate(() => {
                const emailRow = document.querySelectorAll('.ch-hs-field')[1];
                const nameRow = document.querySelectorAll('.ch-hs-field')[0];
                const chip = document.querySelector('.ch-hs-snippet__chip');
                const select = document.querySelector('.ch-hs-snippet__select');
                return {
                    chipLabel: chip.getAttribute('aria-label'),
                    selectLabel: select.getAttribute('aria-label'),
                    emailTarget: emailRow.classList.contains('is-target'),
                    nameTarget: nameRow.classList.contains('is-target'),
                    emailBg: getComputedStyle(emailRow).backgroundColor,
                    emailShadow: getComputedStyle(emailRow).boxShadow
                };
            });
            expect(snippet.chipLabel).toBe('Add GSTIN 27ABCDE1234F1Z5 to Email');
            expect(snippet.selectLabel).toBe('Assign GSTIN 27ABCDE1234F1Z5 to a field');
            expect(snippet.emailTarget).toBe(true);
            expect(snippet.nameTarget).toBe(false);
            expect(snippet.emailShadow).toContain('rgb(99, 102, 241)');
            // The row tint fades in over 120 ms; poll the computed colour instead of racing the transition.
            await expect(page.locator('.ch-hs-field').nth(1)).toHaveCSS('background-color', 'rgb(49, 46, 129)');

            await page.locator('.ch-hs-snippet__chip').click();
            await expect(page.locator('#scan-field-email')).toHaveValue('mira@example.com GSTIN 27ABCDE1234F1Z5');
            await expect(page.locator('.ch-hs-snippets')).toBeHidden();

            await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.stage = 'scanning';
            });
            await expect(page.locator('.ch-hs-progress-pill')).toBeVisible();
            const scanning = await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                const inputs = [...document.querySelectorAll('#ch-card-scanner input[type="file"]')];
                const clicks = { scan: 0, gallery: 0 };
                const original = inputs.map((input) => input.click);
                inputs[0].click = () => { clicks.scan += 1; };
                inputs[1].click = () => { clicks.gallery += 1; };
                scanner.openCamera();
                scanner.openGallery();
                inputs.forEach((input, i) => { input.click = original[i]; });
                const opacityOf = (sel) => getComputedStyle(document.querySelector(sel)).opacity;
                return {
                    busy: document.querySelector('.ch-hs-viewfinder').getAttribute('aria-busy'),
                    disabled: [
                        '#scan-gallery-btn', '#scan-shutter-btn', '#scan-card-btn',
                        '.ch-hs-viewfinder__bar button:last-child'
                    ].map((sel) => document.querySelector(sel).disabled),
                    clicks,
                    scanOpacity: opacityOf('#scan-card-btn'),
                    shutterOpacity: opacityOf('#scan-shutter-btn')
                };
            });
            expect(scanning.busy).toBe('true');
            expect(scanning.disabled).toEqual([true, true, true, true]);
            expect(scanning.clicks).toEqual({ scan: 0, gallery: 0 });
            expect(Number(scanning.scanOpacity)).toBeLessThan(1);
            expect(Number(scanning.shutterOpacity)).toBeLessThan(1);

            await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.stage = 'capture';
            });
            const restored = await page.evaluate(() => ({
                busy: document.querySelector('.ch-hs-viewfinder').getAttribute('aria-busy'),
                disabled: [
                    '#scan-gallery-btn', '#scan-shutter-btn', '#scan-card-btn',
                    '.ch-hs-viewfinder__bar button:last-child'
                ].map((sel) => document.querySelector(sel).disabled)
            }));
            expect(restored).toEqual({ busy: 'false', disabled: [false, false, false, false] });
        } finally {
            await s.close();
        }
    });

    test('centers desktop capture at 680 px and uses a two-column review at 960 px', async ({ browser }) => {
        const s = await openScanner(browser, { mobile: false });
        try {
            const { page } = s;
            const capture = await page.evaluate(() => {
                const scanner = document.querySelector('#ch-card-scanner');
                const parent = scanner.parentElement;
                const rect = scanner.getBoundingClientRect();
                const parentRect = parent.getBoundingClientRect();
                const viewfinder = document.querySelector('.ch-hs-viewfinder').getBoundingClientRect();
                const dock = document.querySelector('.ch-hs-dock').getBoundingClientRect();
                const upload = document.querySelector('#scan-gallery-btn').getBoundingClientRect();
                const scan = document.querySelector('#scan-card-btn').getBoundingClientRect();
                return {
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    scannerWidth: Math.round(rect.width),
                    viewfinderWidth: Math.round(viewfinder.width),
                    dockWidth: Math.round(dock.width),
                    centerDelta: Math.abs((rect.left + rect.right) / 2 - (parentRect.left + parentRect.right) / 2),
                    uploadLeft: Math.round(upload.left - rect.left),
                    scanRight: Math.round(rect.right - scan.right)
                };
            });
            expect(capture.overflow).toBe(false);
            expect(capture.scannerWidth).toBeLessThanOrEqual(680);
            expect(capture.scannerWidth).toBeGreaterThanOrEqual(620);
            expect(capture.viewfinderWidth).toBeLessThanOrEqual(680);
            expect(capture.dockWidth).toBeLessThanOrEqual(680);
            expect(capture.centerDelta).toBeLessThanOrEqual(2);
            expect(capture.uploadLeft).toBeGreaterThanOrEqual(8);
            expect(capture.scanRight).toBeGreaterThanOrEqual(8);

            await seedReview(page);
            await expect(page.locator('.ch-hs-review__bar')).toBeVisible();
            const review = await page.evaluate(() => {
                const scanner = document.querySelector('#ch-card-scanner');
                const rect = scanner.getBoundingClientRect();
                const layout = document.querySelector('.ch-hs-review__layout');
                const layoutStyle = getComputedStyle(layout);
                const media = document.querySelector('.ch-hs-review__media').getBoundingClientRect();
                const details = document.querySelector('.ch-hs-review__details').getBoundingClientRect();
                const mediaBox = media;
                const detailsBox = details;
                const formCard = document.querySelector('.ch-hs-form-card').getBoundingClientRect();
                const buttons = [...document.querySelectorAll('.ch-hs-actions button')].map((b) => {
                    const r = b.getBoundingClientRect();
                    return { left: r.left, right: r.right, top: r.top, width: r.width };
                });
                return {
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    stageClass: scanner.classList.contains('is-review-stage'),
                    scannerWidth: Math.round(rect.width),
                    layoutDisplay: layoutStyle.display,
                    columns: layoutStyle.gridTemplateColumns,
                    mediaRight: Math.round(mediaBox.right),
                    detailsLeft: Math.round(detailsBox.left),
                    mediaWidth: Math.round(mediaBox.width),
                    formWidth: Math.round(formCard.width),
                    buttons
                };
            });
            expect(review.overflow).toBe(false);
            expect(review.stageClass).toBe(true);
            expect(review.scannerWidth).toBeLessThanOrEqual(960);
            expect(review.scannerWidth).toBeGreaterThanOrEqual(820);
            expect(review.layoutDisplay).toBe('grid');
            expect(review.mediaRight).toBeLessThanOrEqual(review.detailsLeft);
            expect(review.mediaWidth).toBeLessThanOrEqual(320);
            expect(review.mediaWidth).toBeGreaterThanOrEqual(260);
            expect(review.formWidth).toBeGreaterThan(360);
            expect(review.formWidth).toBeLessThanOrEqual(650);
            expect(review.buttons).toHaveLength(2);
            expect(review.buttons[1].left).toBeGreaterThan(review.buttons[0].right);
            expect(Math.abs(review.buttons[0].top - review.buttons[1].top)).toBeLessThanOrEqual(1);
            expect(s.pageErrors).toEqual([]);
        } finally {
            await s.close();
        }
    });
});
