/**
 * ClientHub
 * Phase 12.3 - Quick-action bar must not float over the form
 *
 * Guard for Task 12.3: region N (`.ch-actionbar`) is sticky, so it is only shown
 * where the workspace mounts one tab panel at a time (< 640px, i.e. the app's
 * `isCompactViewport`). Above that every panel is stacked and visible, so the bar
 * would simply cover the form.
 *
 * See docs/TASK-12.3-QUICK-ACTIONS.md.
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

test.describe('Phase 12.3 - Quick-action bar overlay', () => {

    test('declares the hide rule at the same breakpoint as the workspace', () => {
        const css = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
        const hideRule = /@media\s*\(min-width:\s*640px\)\s*\{\s*\.ch-actionbar\s*\{\s*display:\s*none;?\s*\}\s*\}/;

        expect(css).toMatch(hideRule);

        // The breakpoint must mirror isCompactViewport, which is max-width: 639px.
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        expect(html).toContain("window.matchMedia('(max-width: 639px)')");
    });

    test('is hidden wherever every tab panel is already visible', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const widths = [1440, 1024, 700, 640];
        try {
            for (const width of widths) {
                const context = await browser.newContext({ viewport: { width, height: 900 } });
                const page = await context.newPage();
                await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                await waitForAlpine(page);

                const state = await page.evaluate(() => {
                    const bar = document.querySelector('#clienthub-quick-actions');
                    const crM = document.querySelector('#tab-panel-crm');
                    return {
                        display: bar ? getComputedStyle(bar).display : null,
                        boxHeight: bar ? Math.round(bar.getBoundingClientRect().height) : null,
                        crmVisible: crM ? getComputedStyle(crM).display !== 'none' : null
                    };
                });

                expect(state.display, `bar must be hidden at ${width}px`).toBe('none');
                expect(state.boxHeight, `hidden bar must not occupy space at ${width}px`).toBe(0);
                expect(state.crmVisible, `all panels are stacked at ${width}px`).toBe(true);

                await context.close();
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('stays available and sticky on a phone viewport', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const widths = [639, 390];
        try {
            for (const width of widths) {
                const context = await browser.newContext({
                    viewport: { width, height: 844 },
                    isMobile: width < 500,
                    hasTouch: width < 500
                });
                const page = await context.newPage();
                await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                await waitForAlpine(page);

                const state = await page.evaluate(() => {
                    const bar = document.querySelector('#clienthub-quick-actions');
                    const cs = getComputedStyle(bar);
                    const heights = {};
                    for (const id of ['quick-capture', 'quick-crm', 'quick-whatsapp']) {
                        const el = document.getElementById(id);
                        heights[id] = el ? Math.round(el.getBoundingClientRect().height) : null;
                    }
                    return {
                        display: cs.display,
                        position: cs.position,
                        heights,
                        buttons: bar.querySelectorAll('button').length,
                        lastChild: document.querySelector('#clienthub-lead-panel').lastElementChild.id
                    };
                });

                expect(state.display, `bar must render at ${width}px`).toBe('flex');
                expect(state.position, `bar must float at ${width}px`).toBe('sticky');
                for (const [id, height] of Object.entries(state.heights)) {
                    expect(height, `${id} must be at least 44px tall at ${width}px`).not.toBeNull();
                    expect(height, `${id} must be at least 44px tall at ${width}px`).toBeGreaterThanOrEqual(44);
                }
                expect(state.lastChild).toBe('clienthub-quick-actions');
                // Navigation only: the duplicated Export CSV was removed from the bar in
                // Task 12.3 so the three tab shortcuts share a single row on a phone.
                expect(state.buttons, `bar must hold exactly the three shortcuts at ${width}px`).toBe(3);

                await context.close();
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('switches the workspace between panels from the bar', async ({ browser }) => {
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

            const visible = async (sel) => page.evaluate(
                (s) => getComputedStyle(document.querySelector(s)).display !== 'none', sel
            );

            expect(await visible('#tab-panel-capture')).toBe(true);
            expect(await visible('#tab-panel-crm')).toBe(false);

            await page.click('#quick-crm');
            await expect.poll(() => page.evaluate(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return window.Alpine.$data(el).activeTab;
            })).toBe('crm');
            expect(await visible('#tab-panel-crm')).toBe(true);
            expect(await visible('#tab-panel-capture')).toBe(false);

            await page.click('#quick-whatsapp');
            await expect.poll(() => page.evaluate(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return window.Alpine.$data(el).activeTab;
            })).toBe('whatsapp');

            await page.click('#quick-capture');
            await expect.poll(() => page.evaluate(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return window.Alpine.$data(el).activeTab;
            })).toBe('capture');
            expect(await visible('#tab-panel-capture')).toBe(true);

            // The active shortcut is styled as the primary action, the rest stay secondary.
            const classes = await page.evaluate(() => ({
                capture: document.getElementById('quick-capture').className,
                crm: document.getElementById('quick-crm').className
            }));
            expect(classes.capture).toContain('ch-btn--primary');
            expect(classes.crm).toContain('ch-btn--secondary');
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('never covers the form on desktop and rests below the last field on a phone', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            // Desktop: nothing in the document may float over the content.
            const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
            const widePage = await desktop.newPage();
            await widePage.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(widePage);

            const floating = await widePage.evaluate(() => {
                const hits = [];
                for (const el of document.querySelectorAll('body *')) {
                    const cs = getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                    if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
                    const box = el.getBoundingClientRect();
                    if (box.height === 0 && box.width === 0) continue;
                    hits.push(`${el.tagName}${el.id ? '#' + el.id : '.' + el.className}`);
                }
                return hits;
            });
            expect(floating).toEqual([]);

            const hitTest = await widePage.evaluate(async () => {
                window.scrollTo(0, document.querySelector('#ocr-text').getBoundingClientRect().top + window.scrollY - 300);
                await new Promise((r) => setTimeout(r, 150));
                const results = {};
                for (const sel of ['#ocr-text', '#save-lead-btn']) {
                    const el = document.querySelector(sel);
                    const b = el.getBoundingClientRect();
                    const top = document.elementFromPoint(Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2));
                    results[sel] = top ? (top.id || top.tagName) : null;
                }
                return results;
            });
            expect(hitTest['#ocr-text']).toBe('ocr-text');
            expect(hitTest['#save-lead-btn']).toBe('save-lead-btn');
            await desktop.close();

            // Phone: at rest the bar sits below the OCR preview, not on top of it.
            const phone = await browser.newContext({
                viewport: { width: 390, height: 844 },
                isMobile: true,
                hasTouch: true
            });
            const smallPage = await phone.newPage();
            await smallPage.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(smallPage);

            const rest = await smallPage.evaluate(async () => {
                window.scrollTo(0, document.documentElement.scrollHeight);
                await new Promise((r) => setTimeout(r, 200));
                const bar = document.querySelector('#clienthub-quick-actions').getBoundingClientRect();
                const code = document.querySelector('#ocr-text').getBoundingClientRect();
                const panel = document.querySelector('#clienthub-lead-panel').getBoundingClientRect();
                return {
                    barTop: Math.round(bar.top),
                    barBottom: Math.round(bar.bottom),
                    codeBottom: Math.round(code.bottom),
                    panelBottom: Math.round(panel.bottom),
                    viewport: window.innerHeight
                };
            });
            expect(rest.codeBottom).toBeLessThanOrEqual(rest.barTop);
            expect(rest.barBottom).toBeLessThanOrEqual(rest.panelBottom + 1);
            expect(rest.barTop).toBeGreaterThanOrEqual(0);
            await phone.close();
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('never overflows a narrow phone horizontally', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const width of [320, 360, 390]) {
                const context = await browser.newContext({
                    viewport: { width, height: 844 },
                    isMobile: true,
                    hasTouch: true
                });
                const page = await context.newPage();
                await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                await waitForAlpine(page);

                const state = await page.evaluate(() => {
                    const bar = document.querySelector('#clienthub-quick-actions');
                    const box = bar.getBoundingClientRect();
                    const buttons = [...bar.querySelectorAll('button')].map((el) => {
                        const b = el.getBoundingClientRect();
                        return {
                            id: el.id,
                            insideBar: b.left >= box.left - 0.5 && b.right <= box.right + 0.5,
                            clipped: el.scrollWidth > el.clientWidth
                        };
                    });
                    return {
                        docWidth: document.documentElement.scrollWidth,
                        viewportWidth: document.documentElement.clientWidth,
                        barOverflow: bar.scrollWidth - bar.clientWidth,
                        barHeight: Math.round(box.height),
                        buttons
                    };
                });

                expect(state.docWidth, `page must not scroll sideways at ${width}px`).toBe(state.viewportWidth);
                expect(state.barOverflow, `bar content must fit at ${width}px`).toBeLessThanOrEqual(0);
                expect(state.barHeight, `bar must stay a single row at ${width}px`).toBeLessThanOrEqual(64);
                for (const button of state.buttons) {
                    expect(button.insideBar, `${button.id} must stay inside the bar at ${width}px`).toBe(true);
                    expect(button.clipped, `${button.id} must not clip its label at ${width}px`).toBe(false);
                }

                await context.close();
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps ids unique and the capture flow working', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            const duplicateIds = await page.evaluate(() => {
                const seen = new Map();
                const dupes = [];
                for (const el of document.querySelectorAll('[id]')) {
                    seen.set(el.id, (seen.get(el.id) || 0) + 1);
                    if (seen.get(el.id) === 2) dupes.push(el.id);
                }
                return dupes;
            });
            expect(duplicateIds).toEqual([]);

            // Export CSV is no longer duplicated in the quick bar, so both original
            // entry points must still exist.
            await expect(page.locator('#export-csv-btn')).toHaveCount(1);
            await expect(page.locator('#reminder-export-csv-btn')).toHaveCount(1);
            await expect(page.locator('#quick-export-csv')).toHaveCount(0);

            await page.fill('#lead-name', 'Aarav Iyer');
            await page.fill('#lead-email', 'aarav@iyertextiles.in');
            await page.click('#save-lead-btn');
            await expect(page.locator('#save-notice')).toBeVisible();
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
