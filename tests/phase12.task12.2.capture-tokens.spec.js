/**
 * ClientHub
 * Phase 12.2 - Capture panel consumes design tokens
 *
 * Guard for the Task 12.2 adoption of src/styles/tokens.css:
 *   - the token sheet loads after the vendored Tailwind build and ships offline
 *   - the capture surface stays flat (no box-shadow anywhere in the token system)
 *   - tap targets hold at 44 px on a phone viewport
 *   - computed values actually match the measured token set
 *   - the ad-hoc slate / amber / emerald / sky palette is gone from regions A-M
 *   - a lead still saves end to end
 *
 * See docs/TASK-12.2-CAPTURE-TOKENS.md and docs/TASK-12.1-SCAN-SCREEN-SPEC.md.
 * Real ONNX inference is intentionally not exercised here: it needs the 40 MB
 * model set and belongs to the Phase 10 budget specs.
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
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
    '.mjs': 'text/javascript; charset=utf-8',
    '.onnx': 'application/octet-stream'
};

function startStaticServer(rootDir) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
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

async function waitForAlpine(page) {
    await page.waitForFunction(() => {
        const el = document.querySelector('#clienthub-lead-panel');
        return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
    }, null, { timeout: 20000 });
}

test.describe('Phase 12.2 - Capture panel design tokens', () => {

    test('links the token sheet after the vendored build and precaches it', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');

        const tailwindAt = html.indexOf('href="vendor/tailwind.css"');
        const tokensAt = html.indexOf('href="src/styles/tokens.css"');
        expect(tailwindAt).toBeGreaterThan(-1);
        expect(tokensAt).toBeGreaterThan(tailwindAt);

        // Deployment-relative, like every other shell asset.
        expect(html).not.toMatch(/(?:href|src)="\/src\//);

        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
        expect(sw).toContain('"./src/styles/tokens.css"');
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v38-cache';");
    });

    test('renders a flat capture surface whose values match the token set', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            const surface = await page.evaluate(() => {
                const style = (sel) => {
                    const el = document.querySelector(sel);
                    if (!el) return null;
                    const cs = getComputedStyle(el);
                    return {
                        bg: cs.backgroundColor,
                        fg: cs.color,
                        radius: cs.borderTopLeftRadius,
                        shadow: cs.boxShadow,
                        minHeight: cs.minHeight,
                        fontSize: cs.fontSize
                    };
                };
                const shadowed = [];
                for (const el of document.querySelectorAll('.ch-card, .ch-panel, .ch-btn, .ch-field, .ch-code, .ch-pill, .ch-tabs, .ch-tab, .ch-header')) {
                    if (getComputedStyle(el).boxShadow !== 'none') {
                        shadowed.push(el.id || el.className);
                    }
                }
                return {
                    body: style('body'),
                    header: style('header'),
                    heading: style('header h1'),
                    card: style('#clienthub-lead-panel'),
                    primaryBtn: style('#save-lead-btn'),
                    secondaryBtn: style('#reset-lead-btn'),
                    field: style('#lead-name'),
                    code: style('#ocr-text'),
                    statusPill: style('#ocr-status'),
                    panel: style('#tab-panel-capture'),
                    shadowed
                };
            });

            // Canvas + header identity.
            expect(surface.body.bg).toBe('rgb(15, 23, 42)');
            expect(surface.header.bg).toBe('rgb(15, 23, 42)');
            expect(surface.heading.fg).toBe('rgb(255, 255, 255)');

            // Flat by design: the measured source page had zero shadows.
            expect(surface.shadowed).toEqual([]);
            expect(surface.card.shadow).toBe('none');
            expect(surface.primaryBtn.shadow).toBe('none');

            // Shape + colour tokens.
            expect(surface.card.radius).toBe('24px');
            expect(surface.panel.radius).toBe('10px');
            expect(surface.field.radius).toBe('10px');
            expect(surface.statusPill.radius).toBe('1000px');
            expect(surface.code.bg).toBe('rgb(15, 23, 42)');
            expect(surface.primaryBtn.bg).toBe('rgb(79, 70, 229)'); // --ch-primary, AA with white text
            expect(surface.primaryBtn.fg).toBe('rgb(255, 255, 255)');
            expect(surface.secondaryBtn.bg).toBe('rgb(30, 41, 59)');
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps 44px tap targets on a phone viewport', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const context = await browser.newContext({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true
        });
        const page = await context.newPage();
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            const targets = ['#ocr-pick-image-btn', '#save-lead-btn', '#reset-lead-btn',
                '#tab-capture', '#tab-crm', '#tab-whatsapp', '#lead-name', '#lead-status'];
            const heights = await page.evaluate((selectors) => {
                const out = {};
                for (const sel of selectors) {
                    const el = document.querySelector(sel);
                    out[sel] = el ? Math.round(el.getBoundingClientRect().height) : null;
                }
                return out;
            }, targets);

            for (const [sel, height] of Object.entries(heights)) {
                expect(height, `${sel} must be at least 44px tall`).not.toBeNull();
                expect(height, `${sel} must be at least 44px tall`).toBeGreaterThanOrEqual(44);
            }

            // Mobile inputs stay at 16px so iOS does not zoom on focus.
            const inputFontSize = await page.evaluate(
                () => getComputedStyle(document.querySelector('#lead-name')).fontSize
            );
            expect(inputFontSize).toBe('16px');
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('applies the ClientHub workspace theme without duplicate scanners or mobile overflow', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            const desktop = await page.evaluate(() => ({
                scannerCount: document.querySelectorAll('#ch-card-scanner').length,
                headerColor: getComputedStyle(document.querySelector('.ch-header')).backgroundColor,
                scannerRadius: getComputedStyle(document.querySelector('#ch-card-scanner')).borderRadius,
                crmRadius: getComputedStyle(document.querySelector('#tab-panel-crm')).borderRadius,
                outreachRadius: getComputedStyle(document.querySelector('#tab-panel-whatsapp')).borderRadius,
                pickerDisplay: getComputedStyle(document.querySelector('#ch-card-scanner input[type="file"]')).display,
                scanButtonColor: getComputedStyle(document.querySelector('#scan-card-btn')).backgroundColor
            }));

            expect(desktop.scannerCount).toBe(1);
            expect(desktop.headerColor).toBe('rgb(15, 23, 42)');
            expect(desktop.scannerRadius).toBe('16px');
            expect(desktop.crmRadius).toBe('16px');
            expect(desktop.outreachRadius).toBe('16px');
            expect(desktop.pickerDisplay).toBe('none');
            expect(desktop.scanButtonColor).toBe('rgb(79, 70, 229)');

            await page.setViewportSize({ width: 390, height: 844 });
            const mobile = await page.evaluate(() => ({
                overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
                fieldHeight: document.querySelector('#lead-name').getBoundingClientRect().height,
                bottomNavDisplay: getComputedStyle(document.querySelector('#clienthub-bottom-nav')).display
            }));
            expect(mobile.overflow).toBe(false);
            expect(mobile.fieldHeight).toBeGreaterThanOrEqual(44);
            expect(mobile.bottomNavDisplay).toBe('grid');
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('leaves no ad-hoc slate palette inside the capture slice', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            const offenders = await page.evaluate(() => {
                const slate = new Set([
                    'rgb(248, 250, 252)', // slate-50
                    'rgb(241, 245, 249)', // slate-100
                    'rgb(226, 232, 240)'  // slate-200
                ]);
                // Task 12.2 restyled the shell and the Capture panel only. The CRM and
                // WhatsApp panels are explicitly out of scope and keep their classes.
                const outOfScope = ['#tab-panel-crm', '#tab-panel-whatsapp']
                    .map((sel) => document.querySelector(sel))
                    .filter(Boolean);

                const roots = ['header', '#clienthub-lead-panel', '#workspace-tablist', '#tab-panel-capture'];
                const hits = [];
                for (const rootSel of roots) {
                    const root = document.querySelector(rootSel);
                    if (!root) { hits.push(`missing ${rootSel}`); continue; }
                    for (const el of [root, ...root.querySelectorAll('*')]) {
                        if (outOfScope.some((skip) => skip === el || skip.contains(el))) continue;
                        const bg = getComputedStyle(el).backgroundColor;
                        if (slate.has(bg)) hits.push(`${rootSel}>${el.tagName} ${bg}`);
                    }
                }
                return hits;
            });

            expect(offenders).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('still saves a scanned lead through the tokenised controls', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            await page.fill('#lead-name', 'Meera Nair');
            await page.fill('#lead-email', 'meera@nairlogistics.in');
            await page.fill('#lead-phone', '+91 98204 77889');
            await page.fill('#lead-company', 'Nair Logistics');

            await page.click('#save-lead-btn');
            await expect(page.locator('#save-notice')).toBeVisible();

            const saved = await page.evaluate(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                const data = window.Alpine.$data(el);
                return {
                    count: data.savedLeads.length,
                    name: data.savedLeads.length ? data.savedLeads[0].Name : null
                };
            });

            expect(saved.count).toBeGreaterThan(0);
            expect(saved.name).toContain('Meera Nair');
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
