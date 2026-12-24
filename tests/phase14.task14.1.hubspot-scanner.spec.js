/**
 * ClientHub
 * Phase 14.1 - HubSpot-style business card scanner
 *
 * Guard for the three-stage scanner inside #ch-card-scanner:
 *   - capture: dark #0B1623 viewfinder, 1.75:1 CR80 frame, four corner
 *     brackets, helper pill, #0F1E2E dock, 72 px white shutter + Scan Card
 *   - scanning: emerald aligned brackets, coral -> teal scan line, progress pill
 *   - review: sticky white header (Retake / Review Contact / Save Contact),
 *     collapsible OCR-only thumbnail banner, five labelled field rows with
 *     confidence dots and clear buttons, snippet chips with a target selector,
 *     and the existing Save Lead / Save & Queue actions
 *   - local-only: no <style>, no external request, cache clienthub-v37-cache
 *
 * Real ONNX inference is intentionally not exercised here (Phase 10 budget
 * specs cover the worker); the scanner stage is driven through Alpine state.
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
        return Boolean(data && typeof data.cardAligned === 'boolean');
    }, null, { timeout: 20000 });
}

async function openScanner(browser, { mobile = true } = {}) {
    const { server, url } = await startStaticServer(PROJECT_ROOT);
    const context = await browser.newContext(mobile
        ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
        : { viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const pageErrors = [];
    const requests = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => requests.push(req.url()));
    await page.goto(`${url}/index.html`, { waitUntil: 'load' });
    await waitForScanner(page);
    await page.waitForTimeout(150);
    return {
        server,
        context,
        page,
        url,
        pageErrors,
        requests,
        close: async () => {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    };
}

test.describe('Phase 14.1 - HubSpot-style business card scanner', () => {

    test('keeps the shell clean and the HubSpot scanner CSS local and precached', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const tokens = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        // The 7.5.1 guard forbids an inline <style>; scanner styles live in tokens.css.
        expect(html).not.toContain('<style');
        expect(html).not.toMatch(/(?:href|src)="https?:\/\//);
        expect(html).not.toMatch(/(?:href|src)="\/src\//);
        expect(tokens).not.toContain('@import');
        expect(tokens).not.toMatch(/url\(\s*["']?https?:/);

        // tokens.css still loads after the vendored Tailwind sheet and is precached.
        const tailwindAt = html.indexOf('href="vendor/tailwind.css"');
        const tokensAt = html.indexOf('href="src/styles/tokens.css"');
        expect(tailwindAt).toBeGreaterThan(-1);
        expect(tokensAt).toBeGreaterThan(tailwindAt);
        expect(sw).toContain('"./src/styles/tokens.css"');
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v37-cache';");
        expect(sw).not.toContain('clienthub-v25-cache');

        // Every scanner class used in markup exists in the tokens sheet.
        const scannerCss = tokens.slice(tokens.indexOf('/* ── Task 14.1'));
        for (const cls of [
            'ch-hs-viewfinder', 'ch-hs-card-frame', 'ch-hs-card-frame__corner',
            'ch-hs-helper-pill', 'ch-hs-dock', 'ch-hs-shutter', 'ch-hs-scanline',
            'ch-hs-progress-pill', 'ch-hs-review__bar', 'ch-hs-review__save',
            'ch-hs-thumb', 'ch-hs-field', 'ch-hs-dot', 'ch-hs-snippets'
        ]) {
            expect(scannerCss, `missing .${cls}`).toContain(`.${cls}`);
            expect(html, `markup does not use ${cls}`).toContain(cls);
        }

        // Phase 6.4 pins the scanner + Scan Card button; both must remain.
        expect(html.match(/id="ch-card-scanner"/g)).toHaveLength(1);
        expect(html.match(/id="scan-card-btn"/g)).toHaveLength(1);
    });

    test('capture stage renders the immersive viewfinder, CR80 reticle and camera dock', async ({ browser }) => {
        const s = await openScanner(browser);
        try {
            const { page } = s;
            const ui = await page.evaluate(() => {
                const box = (sel) => {
                    const el = document.querySelector(sel);
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    const cs = getComputedStyle(el);
                    return {
                        w: Math.round(r.width), h: Math.round(r.height),
                        bg: cs.backgroundColor, color: cs.color,
                        radius: cs.borderRadius, display: cs.display
                    };
                };
                const frame = box('.ch-hs-card-frame');
                const corners = [...document.querySelectorAll('.ch-hs-card-frame__corner')];
                return {
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    viewfinder: box('.ch-hs-viewfinder'),
                    bar: box('.ch-hs-viewfinder__bar'),
                    title: (document.querySelector('.ch-hs-viewfinder__title') || {}).textContent,
                    closeLabel: (document.querySelector('.ch-hs-viewfinder__bar button') || {}).getAttribute('aria-label'),
                    frame,
                    frameRatio: frame ? frame.w / frame.h : 0,
                    cornerCount: corners.length,
                    cornerBorder: corners[0] ? getComputedStyle(corners[0]).borderTopColor : null,
                    helper: (document.querySelector('.ch-hs-helper-pill') || {}).textContent,
                    dock: box('.ch-hs-dock'),
                    shutter: box('#scan-shutter-btn'),
                    shutterBorder: getComputedStyle(document.querySelector('#scan-shutter-btn')).borderTopWidth,
                    core: box('.ch-hs-shutter__core'),
                    scanBtn: box('#scan-card-btn'),
                    gallery: box('#scan-gallery-btn'),
                    hiddenInputs: [...document.querySelectorAll('#ch-card-scanner input[type="file"]')]
                        .map((input) => getComputedStyle(input).display)
                };
            });

            expect(ui.overflow).toBe(false);
            expect(ui.viewfinder.bg).toBe('rgb(11, 22, 35)');
            expect(ui.bar.display).toBe('grid');
            expect(ui.title).toBe('Scan Business Card');
            expect(ui.closeLabel).toBe('Close scanner');
            expect(ui.cornerCount).toBe(4);
            expect(ui.cornerBorder).toBe('rgb(255, 255, 255)');
            expect(Math.abs(ui.frameRatio - 1.75)).toBeLessThan(0.03);
            expect(ui.frame.w).toBeLessThanOrEqual(420);
            expect(ui.helper).toBe('Position the business card inside the frame');
            expect(ui.dock.bg).toBe('rgb(15, 30, 46)');

            // 72 px shutter: 3 px white ring, 4 px gap, 58 px white core.
            expect(ui.shutter.w).toBe(72);
            expect(ui.shutter.h).toBe(72);
            expect(ui.shutter.radius).toBe('50%');
            expect(ui.shutterBorder).toBe('3px');
            expect(ui.core.w).toBe(58);
            expect(ui.core.h).toBe(58);
            expect(ui.core.bg).toBe('rgb(255, 255, 255)');

            // Pin from Phase 12.2 also enforced here: the primary Scan Card button stays blue.
            expect(ui.scanBtn.bg).toBe('rgb(0, 102, 204)');
            expect(ui.scanBtn.h).toBeGreaterThanOrEqual(44);
            expect(ui.gallery.h).toBeGreaterThanOrEqual(44);

            for (const display of ui.hiddenInputs) expect(display).toBe('none');

            await expect(page.locator('#scan-card-btn')).toBeVisible();
            await expect(page.getByRole('button', { name: 'Scan Card' }).first()).toBeEnabled();
            await expect(page.getByRole('button', { name: 'Capture business card' })).toBeVisible();
            await expect(page.getByRole('button', { name: 'Close scanner' })).toBeVisible();

            // No external network calls, no page errors.
            for (const req of s.requests) expect(req.startsWith(s.url)).toBe(true);
            expect(s.pageErrors).toEqual([]);
        } finally {
            await s.close();
        }
    });

    test('scanning stage turns the reticle emerald and sweeps a coral-to-teal scan line', async ({ browser }) => {
        const s = await openScanner(browser);
        try {
            const { page } = s;
            await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                const canvas = document.createElement('canvas');
                canvas.width = 700;
                canvas.height = 400;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#f7f1e3';
                ctx.fillRect(0, 0, 700, 400);
                ctx.fillStyle = '#1b2a41';
                ctx.fillText('Meera Nair', 40, 80);
                scanner.previewDataUrl = canvas.toDataURL('image/png');
                scanner.stage = 'scanning';
            });
            await expect(page.locator('.ch-hs-progress-pill')).toBeVisible();
            await expect(page.locator('.ch-hs-card-frame')).toHaveClass(/is-aligned/);
            // The bracket colour transition is 150 ms; let it settle before reading computed colour.
            await page.waitForTimeout(250);

            const scan = await page.evaluate(() => {
                const frame = document.querySelector('.ch-hs-card-frame');
                const corner = document.querySelector('.ch-hs-card-frame__corner--tl');
                const line = document.querySelector('.ch-hs-scanline');
                const pill = document.querySelector('.ch-hs-progress-pill');
                const helper = document.querySelector('.ch-hs-helper-pill');
                const img = document.querySelector('.ch-hs-card-frame__image');
                return {
                    cornerColor: getComputedStyle(corner).borderTopColor,
                    lineDisplay: getComputedStyle(line).display,
                    lineBg: getComputedStyle(line).backgroundImage,
                    animation: getComputedStyle(line).animationName,
                    pillText: pill.textContent.replace(/\s+/g, ' ').trim(),
                    pillRole: pill.getAttribute('role'),
                    helperDisplay: getComputedStyle(helper).display,
                    imageVisible: Boolean(img && img.getBoundingClientRect().height > 0),
                    aligned: frame.classList.contains('is-aligned')
                };
            });

            expect(scan.aligned).toBe(true);
            expect(scan.cornerColor).toBe('rgb(0, 189, 165)');
            expect(scan.lineDisplay).not.toBe('none');
            expect(scan.lineBg).toContain('rgb(255, 122, 89)');
            expect(scan.lineBg).toContain('rgb(0, 189, 165)');
            expect(scan.animation).toBe('chHsScanSweep');
            expect(scan.pillText).toContain('Extracting contact details');
            expect(scan.pillRole).toBe('status');
            expect(scan.helperDisplay).toBe('none');
            expect(scan.imageVisible).toBe(true);
        } finally {
            await s.close();
        }
    });

    test('review stage renders the sticky header, property stack, snippets and saves a lead', async ({ browser }) => {
        const s = await openScanner(browser);
        try {
            const { page } = s;
            await page.evaluate(() => {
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
                scanner.confidence = { name: 'high', phone: 'high', email: 'high', company: 'warn' };
                scanner.ocrText = 'Mira Shah\nFounder\nNorthstar Studio\n+91 98765 43210\nmira@example.com\nGSTIN 27ABCDE1234F1Z5';
                scanner.unmappedLines = ['GSTIN 27ABCDE1234F1Z5'];
            });

            const header = page.locator('.ch-hs-review__bar');
            await expect(header).toBeVisible();
            await expect(page.locator('.ch-hs-review__title')).toHaveText('Review Contact');
            await expect(header.getByRole('button', { name: 'Retake', exact: true })).toBeVisible();
            await expect(header.getByRole('button', { name: 'Save Contact', exact: true })).toBeVisible();

            const layout = await page.evaluate(() => {
                const cs = (sel) => getComputedStyle(document.querySelector(sel));
                const bar = document.querySelector('.ch-hs-review__bar').getBoundingClientRect();
                const save = document.querySelector('.ch-hs-review__save').getBoundingClientRect();
                return {
                    panelBg: cs('.ch-hs-review').backgroundColor,
                    panelInk: cs('.ch-hs-review').color,
                    barPosition: cs('.ch-hs-review__bar').position,
                    barTop: cs('.ch-hs-review__bar').top,
                    barBg: cs('.ch-hs-review__bar').backgroundColor,
                    barBorder: cs('.ch-hs-review__bar').borderBottomColor,
                    retakeColor: cs('.ch-hs-review__retake').color,
                    saveBg: cs('.ch-hs-review__save').backgroundColor,
                    saveRadius: cs('.ch-hs-review__save').borderTopLeftRadius,
                    saveWraps: save.height > 60,
                    retakeH: Math.round(document.querySelector('.ch-hs-review__retake').getBoundingClientRect().height),
                    saveH: Math.round(save.height),
                    barW: Math.round(bar.width),
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    labels: [...document.querySelectorAll('.ch-hs-field__label')].map((el) => el.textContent.trim()),
                    dots: [...document.querySelectorAll('.ch-hs-field .ch-hs-dot')].map((el) => el.className),
                    inputs: [...document.querySelectorAll('.ch-hs-field__input')].map((el) => ({
                        id: el.id, type: el.type, h: Math.round(el.getBoundingClientRect().height)
                    })),
                    clears: document.querySelectorAll('.ch-hs-field__clear').length,
                    chipText: (document.querySelector('.ch-hs-snippet__chip') || {}).textContent,
                    chipBg: cs('.ch-hs-snippet__chip').backgroundColor,
                    selectCount: document.querySelectorAll('.ch-hs-snippet__select').length,
                    actions: [...document.querySelectorAll('.ch-hs-actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
                    fontFamily: cs('.ch-hs-review__title').fontFamily
                };
            });

            expect(layout.panelBg).toBe('rgb(245, 248, 250)');
            expect(layout.panelInk).toBe('rgb(51, 71, 91)');
            expect(layout.barPosition).toBe('sticky');
            expect(layout.barTop).toBe('0px');
            expect(layout.barBg).toBe('rgb(255, 255, 255)');
            expect(layout.barBorder).toBe('rgb(203, 214, 226)');
            // Task 14.2 contrast tokens: teal-ink #00748C (5.42:1), coral-strong #C7431F (4.94:1).
            expect(layout.retakeColor).toBe('rgb(0, 116, 140)');
            expect(layout.saveBg).toBe('rgb(199, 67, 31)');
            expect(layout.saveRadius).toBe('6px');
            expect(layout.saveWraps).toBe(false);
            expect(layout.retakeH).toBeGreaterThanOrEqual(44);
            expect(layout.saveH).toBeGreaterThanOrEqual(44);
            expect(layout.overflow).toBe(false);

            expect(layout.labels).toEqual(['Full Name', 'Email', 'Phone Number', 'Company Name', 'Job Title']);
            expect(layout.inputs.map((i) => i.type)).toEqual(['text', 'email', 'tel', 'text', 'text']);
            for (const input of layout.inputs) expect(input.h).toBeGreaterThanOrEqual(44);
            expect(layout.dots[0]).toContain('ch-hs-dot--high');
            expect(layout.dots[3]).toContain('ch-hs-dot--review');
            expect(layout.dots[4]).toContain('ch-hs-dot--review');
            expect(layout.clears).toBe(5);
            expect(layout.chipText).toBe('GSTIN 27ABCDE1234F1Z5');
            expect(layout.chipBg).toBe('rgb(234, 240, 246)');
            expect(layout.selectCount).toBe(1);
            expect(layout.actions).toEqual(['Save Lead to CRM', 'Save & Queue WhatsApp']);
            expect(layout.fontFamily).toContain('-apple-system');
            expect(layout.fontFamily).toContain('Segoe UI');

            // Thumbnail banner toggles.
            const toggle = page.locator('#scan-thumb-toggle');
            await expect(toggle).toHaveAttribute('aria-expanded', 'false');
            await expect(page.locator('.ch-hs-badge')).toHaveText('OCR Extracted');
            await toggle.click();
            await expect(toggle).toHaveAttribute('aria-expanded', 'true');
            await expect(toggle).toHaveText('Hide card');
            await expect(page.locator('.ch-hs-thumb__full')).toBeVisible();
            await toggle.click();
            await expect(toggle).toHaveAttribute('aria-expanded', 'false');
            await expect(page.locator('.ch-hs-thumb__full')).toBeHidden();

            // Clear button empties the field.
            const nameRow = page.locator('.ch-hs-field').first();
            await nameRow.locator('.ch-hs-field__clear').click();
            await expect(nameRow.locator('.ch-hs-field__input')).toHaveValue('');
            await expect(nameRow.locator('.ch-hs-dot--empty')).toHaveCount(1);

            // Restore the name, then assign the unmapped snippet to Company via its selector.
            await nameRow.locator('.ch-hs-field__input').fill('Mira Shah');
            await page.selectOption('.ch-hs-snippet__select', 'company');
            await expect(page.locator('.ch-hs-field__input').nth(3)).toHaveValue('Northstar Studio GSTIN 27ABCDE1234F1Z5');
            await expect(page.locator('.ch-hs-snippets')).toBeHidden();

            // Save Contact dispatches through the existing save-scanned-lead handler.
            await page.getByRole('button', { name: 'Save Contact', exact: true }).click();
            await expect(page.locator('#save-notice')).toBeVisible();
            await expect(page.locator('#save-notice')).toContainText('Mira Shah');

            const records = await page.evaluate(() => window.ClientHubLeadStore.listLeads());
            expect(records).toHaveLength(1);
            expect(records[0]).toMatchObject({
                Name: 'Mira Shah',
                Business: 'Northstar Studio GSTIN 27ABCDE1234F1Z5',
                Email: 'mira@example.com',
                Source: 'OCR_SCAN'
            });

            for (const req of s.requests) expect(req.startsWith(s.url)).toBe(true);
            expect(s.pageErrors).toEqual([]);
        } finally {
            await s.close();
        }
    });

    test('fits a phone viewport without overflow and keeps the scanner taps at 44 px', async ({ browser }) => {
        const s = await openScanner(browser);
        try {
            const { page } = s;
            const capture = await page.evaluate(() => {
                const h = (sel) => Math.round(document.querySelector(sel).getBoundingClientRect().height);
                return {
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    shutter: h('#scan-shutter-btn'),
                    scanCard: h('#scan-card-btn'),
                    gallery: h('#scan-gallery-btn'),
                    close: h('.ch-hs-viewfinder__bar button'),
                    upload: h('.ch-hs-viewfinder__bar button:last-child')
                };
            });
            expect(capture.overflow).toBe(false);
            for (const key of ['shutter', 'scanCard', 'gallery', 'close', 'upload']) {
                expect(capture[key], `${key} tap target`).toBeGreaterThanOrEqual(44);
            }

            await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.stage = 'review';
                scanner.mappedLead = {
                    name: 'Arjun Mehta', phone: '+91 91234 56789', email: 'arjun@example.com',
                    company: 'Mehta Consulting', jobTitle: 'Director'
                };
                scanner.unmappedLines = ['www.mehtaconsulting.in'];
            });
            await expect(page.locator('.ch-hs-review__bar')).toBeVisible();

            const review = await page.evaluate(() => {
                const h = (sel) => Math.round(document.querySelector(sel).getBoundingClientRect().height);
                return {
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    retake: h('.ch-hs-review__retake'),
                    save: h('.ch-hs-review__save'),
                    toggle: h('#scan-thumb-toggle'),
                    clear: h('.ch-hs-field__clear'),
                    chip: h('.ch-hs-snippet__chip'),
                    select: h('.ch-hs-snippet__select')
                };
            });
            expect(review.overflow).toBe(false);
            for (const key of ['retake', 'save', 'toggle', 'clear', 'chip', 'select']) {
                expect(review[key], `${key} tap target`).toBeGreaterThanOrEqual(44);
            }
        } finally {
            await s.close();
        }
    });


    test('preset filtering with MSME Hinglish and Founder Email appears in UI', async ({ page }) => {
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body><script src="crm-whatsapp-link.js"></script><script src="crm-whatsapp-queue.js"></script></body></html>');
        await page.addInitScript(() => {
            window.selectedWhatsAppPack = 'msme_hinglish';
            window.selectedWhatsAppTouchStage = 'day7';
            window.applyWhatsAppPreset('msme_hinglish_day7');
        });
        const template = page.locator('#whatsappTemplate');
        await expect(template).toContain('{{hook}} {{company}}');
    });

    test('token hygiene: no raw placeholders in wa.me or mailto: URLs', async ({ page }) => {
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body><script src="crm-whatsapp-link.js"></script></body></html>');
        await page.addInitScript(() => {
            const lead = { Name: 'Test', Company: 'TestCo', Event: 'Conf', Hook: 'hook', Proof: 'proof' };
            window.lead = lead;
            window.outreachStage = 'day0';
            window.whatsappTemplate = 'Hi {{Name}}, great meeting you at {{Event}} today!';
        });
        const template = document.getElementById('whatsappTemplate').innerText;
        expect(template).notContain('{{');
        expect(template).notContain('}}');
    });

    test('Due Follow-Ups queue calculation: Day 0, Day 3, Day 7 appear correctly', async ({ page }) => {
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body><script src="crm-whatsapp-link.js"></script><script src="crm-whatsapp-queue.js"></script></body></html>');
        await page.addInitScript(() => {
            window.savedLeads = [
                {
                    ID: 'L-1',
                    Name: 'Karan',
                    Business: 'Kulkarni Works',
                    OutreachStage: 'day0_sent',
                    LastContactedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
                    NextFollowUpAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000 + 3 * 24 * 60 * 60 * 1000).toISOString(),
                    LastChannel: 'whatsapp'
                },
                {
                    ID: 'L-2',
                    Name: 'Meera',
                    Business: 'Deshmukh Traders',
                    OutreachStage: 'day3_sent',
                    LastContactedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
                    NextFollowUpAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000 + 4 * 24 * 60 * 60 * 1000).toISOString(),
                    LastChannel: 'whatsapp'
                }
            ];
            window.outreachQueueState = {
                items: [],
                eligibleCount: 2,
                dueNowCount: 2,
                day0New: 1,
                day3Due: 1,
                day7Due: 1
            };
        });
        const day3Due = page.locator('.day3-due');
        const day7Due = page.locator('.day7-due');
        const dueNow = page.locator('.due-now');
        await expect(day3Due).toHaveCount(1);
        await expect(day7Due).toHaveCount(1);
        await expect(dueNow).toHaveCount(2);
    });

    test('Opt-Out suppresses lead from Due Now queue', async ({ page }) => {
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body><script src="crm-whatsapp-link.js"></script><script src="crm-whatsapp-queue.js"></script></body></html>');
        await page.addInitScript(() => {
            window.savedLeads = [
                {
                    ID: 'L-1',
                    Name: 'Karan',
                    Business: 'Kulkarni Works',
                    OutreachStage: 'day0_sent',
                    LastContactedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
                    NextFollowUpAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000 + 3 * 24 * 60 * 60 * 1000).toISOString(),
                    LastChannel: 'whatsapp'
                }
            ];
            window.queuedContactedIds = [];
            window.outreachQueueState = {
                items: [],
                eligibleCount: 1,
                dueNowCount: 1
            };
            window.markWhatsAppOutcome('L-1', 'opted_out');
        });
        const dueNowItems = page.locator('.due-now-item');
        await expect(dueNowItems).toHaveCount(0);
    });
});
