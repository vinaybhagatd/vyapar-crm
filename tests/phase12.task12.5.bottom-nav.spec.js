/**
 * ClientHub
 * Phase 12.5 - One fixed bottom navigation
 *
 * Guard for Task 12.5: the quick-action bar is retired and the bottom nav is the
 * only navigation surface on compact viewports. It must be fixed and thumb-sized
 * from 320px, hidden where every panel is already stacked (>= 640px), and keep its
 * active state projected from Alpine's `activeTab` rather than owning a copy of it.
 *
 * See docs/TASK-12.5-BOTTOM-NAV.md.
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

const NAV_ITEMS = {
    capture: '#bottom-nav-capture',
    leads: '#bottom-nav-leads',
    whatsapp: '#bottom-nav-whatsapp',
    voice: '#bottom-nav-voice'
};

async function navState(page) {
    return page.evaluate(() => {
        const nav = document.querySelector('#clienthub-bottom-nav');
        const cs = getComputedStyle(nav);
        const box = nav.getBoundingClientRect();
        const items = [...nav.querySelectorAll('.ch-bottomnav__item')].map((el) => {
            const b = el.getBoundingClientRect();
            const label = el.querySelector('.ch-bottomnav__label');
            return {
                id: el.id,
                tag: el.tagName,
                left: Math.round(b.left),
                right: Math.round(b.right),
                top: Math.round(b.top),
                bottom: Math.round(b.bottom),
                height: Math.round(b.height),
                clipped: label ? label.scrollWidth > label.clientWidth + 1 : false,
                labelWidth: label ? Math.round(label.getBoundingClientRect().width) : null,
                labelText: label ? Math.round(label.scrollWidth) : null,
                current: el.getAttribute('aria-current')
            };
        });
        return {
            display: cs.display,
            position: cs.position,
            zIndex: cs.zIndex,
            boxShadow: cs.boxShadow,
            rect: [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)],
            viewport: { width: window.innerWidth, height: window.innerHeight },
            docWidth: document.documentElement.scrollWidth,
            bodyPadBottom: getComputedStyle(document.body).paddingBottom,
            items
        };
    });
}

test.describe('Phase 12.5 - Fixed bottom navigation', () => {

    test('retires the quick-action bar and ships one navigation surface', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const css = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        // The 12.3 bar and its component are gone, markup and CSS alike.
        expect(html).not.toContain('clienthub-quick-actions');
        expect(html).not.toContain('quick-capture');
        expect(html).not.toContain('quick-crm');
        expect(html).not.toContain('quick-whatsapp');
        expect(css).not.toContain('.ch-actionbar');

        // Exactly one nav, four items, stable ids.
        expect((html.match(/<nav\b/g) || []).length).toBe(1);
        expect(html).toMatch(/<nav id="clienthub-bottom-nav" class="ch-bottomnav"/);
        for (const id of Object.values(NAV_ITEMS).map((sel) => sel.slice(1))) {
            expect((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, `${id} must be unique`).toBe(1);
        }
        expect((html.match(/data-ch-nav-tab="/g) || []).length).toBe(3);

        // The component and its footprint token are part of the token contract.
        expect(css).toContain('.ch-bottomnav {');
        expect(css).toContain('.ch-bottomnav__item {');
        expect(css).toContain('--ch-bottomnav-space');
        expect(css).toMatch(/@media\s*\(min-width:\s*640px\)\s*\{\s*\.ch-bottomnav\s*\{\s*display:\s*none;/);
        expect(css).toMatch(/@media\s*\(max-width:\s*639px\)\s*\{\s*\.ch-page\s*\{\s*padding-bottom:\s*var\(--ch-bottomnav-space\)/);

        // The changed shell must reach offline clients.
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v19-cache';");
        expect(sw).not.toContain('clienthub-v18-cache');
        expect(sw).toContain('"./src/styles/tokens.css"');
        expect(sw).toContain('"./vendor/tailwind.css"');
    });

    test('is a fixed, full-width, single-row bar on a phone', async ({ browser }) => {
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
            const state = await navState(page);

            expect(state.position).toBe('fixed');
            expect(state.display).toBe('grid');
            expect(Number(state.zIndex)).toBeGreaterThanOrEqual(20);
            expect(state.boxShadow).toBe('none'); // flat design rule

            // Full width, anchored to the bottom edge of the viewport.
            expect(state.rect[0]).toBe(0);
            expect(state.rect[2]).toBe(state.viewport.width);
            expect(state.rect[1] + state.rect[3]).toBe(state.viewport.height);

            // One row of four equal targets.
            expect(state.items).toHaveLength(4);
            expect(new Set(state.items.map((item) => item.top)).size).toBe(1);
            expect(new Set(state.items.map((item) => item.bottom)).size).toBe(1);
            for (const item of state.items) {
                expect(item.height, `${item.id} must be a 44px target`).toBeGreaterThanOrEqual(44);
                expect(item.left).toBeGreaterThanOrEqual(state.rect[0]);
                expect(item.right).toBeLessThanOrEqual(state.rect[0] + state.rect[2]);
                expect(item.clipped, `${item.id} must not clip its label`).toBe(false);
            }

            // The page reserves the bar's height, so the shell never hides content.
            expect(Number.parseFloat(state.bodyPadBottom)).toBe(state.rect[3]);
            expect(state.docWidth).toBe(state.viewport.width);

            // Exactly one tab is current; the Voice action never is.
            expect(state.items.filter((item) => item.current === 'page').map((item) => item.id))
                .toEqual(['bottom-nav-capture']);
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('holds four 44px targets without overflow down to 320px', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const width of [320, 360, 390, 639]) {
                const context = await browser.newContext({
                    viewport: { width, height: 844 },
                    isMobile: true,
                    hasTouch: true
                });
                const page = await context.newPage();
                await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                await waitForAlpine(page);
                const state = await navState(page);

                expect(state.docWidth, `page must not scroll sideways at ${width}px`).toBe(state.viewport.width);
                expect(state.rect[3], `bar must stay a single row at ${width}px`).toBeLessThanOrEqual(72);
                expect(state.items).toHaveLength(4);
                for (const item of state.items) {
                    expect(item.height, `${item.id} must be 44px at ${width}px`).toBeGreaterThanOrEqual(44);
                    expect(item.clipped, `${item.id} must not clip at ${width}px`).toBe(false);
                    expect(item.right, `${item.id} must stay inside the viewport at ${width}px`)
                        .toBeLessThanOrEqual(width + 0.5);
                }

                await context.close();
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('is hidden and leaves nothing floating on desktop', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const width of [640, 768, 1024, 1440]) {
                const context = await browser.newContext({ viewport: { width, height: 900 } });
                const page = await context.newPage();
                await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                await waitForAlpine(page);

                const state = await page.evaluate(() => {
                    const nav = document.querySelector('#clienthub-bottom-nav');
                    const floating = [];
                    for (const el of document.querySelectorAll('body *')) {
                        const cs = getComputedStyle(el);
                        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                        if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
                        const box = el.getBoundingClientRect();
                        if (box.height === 0 && box.width === 0) continue;
                        floating.push(`${el.tagName}${el.id ? '#' + el.id : '.' + el.className}`);
                    }
                    return {
                        display: getComputedStyle(nav).display,
                        height: Math.round(nav.getBoundingClientRect().height),
                        bodyPadBottom: getComputedStyle(document.body).paddingBottom,
                        panelCrmVisible: getComputedStyle(document.querySelector('#tab-panel-crm')).display !== 'none',
                        floating
                    };
                });

                expect(state.display, `nav must be hidden at ${width}px`).toBe('none');
                expect(state.height, `hidden nav must not occupy space at ${width}px`).toBe(0);
                expect(state.bodyPadBottom, `no reservation is needed at ${width}px`).toBe('0px');
                expect(state.panelCrmVisible, `all panels are stacked at ${width}px`).toBe(true);
                expect(state.floating, `nothing may float over the content at ${width}px`).toEqual([]);

                await context.close();
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('switches panels and keeps exactly one current tab', async ({ browser }) => {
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

            const activeTab = () => page.evaluate(
                () => window.Alpine.$data(document.querySelector('#clienthub-lead-panel')).activeTab
            );
            const currentIds = () => page.evaluate(
                () => [...document.querySelectorAll('#clienthub-bottom-nav [aria-current="page"]')].map((el) => el.id)
            );
            const visible = (sel) => page.evaluate(
                (s) => getComputedStyle(document.querySelector(s)).display !== 'none', sel
            );

            expect(await visible('#tab-panel-capture')).toBe(true);
            expect(await visible('#tab-panel-crm')).toBe(false);

            await page.click(NAV_ITEMS.leads);
            await expect.poll(activeTab).toBe('crm');
            expect(await visible('#tab-panel-crm')).toBe(true);
            expect(await visible('#tab-panel-capture')).toBe(false);
            expect(await currentIds()).toEqual(['bottom-nav-leads']);

            await page.click(NAV_ITEMS.whatsapp);
            await expect.poll(activeTab).toBe('whatsapp');
            expect(await visible('#tab-panel-whatsapp')).toBe(true);
            expect(await currentIds()).toEqual(['bottom-nav-whatsapp']);

            await page.click(NAV_ITEMS.capture);
            await expect.poll(activeTab).toBe('capture');
            expect(await visible('#tab-panel-capture')).toBe(true);
            expect(await currentIds()).toEqual(['bottom-nav-capture']);
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('follows a tab chosen in the workspace tab list', async ({ browser }) => {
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

            // No nav click here: the tab list owns the state, the nav only mirrors it.
            await page.click('#tab-crm');
            await expect.poll(() => page.evaluate(
                () => [...document.querySelectorAll('#clienthub-bottom-nav [aria-current="page"]')].map((el) => el.id)
            )).toEqual(['bottom-nav-leads']);

            await page.click('#tab-whatsapp');
            await expect.poll(() => page.evaluate(
                () => [...document.querySelectorAll('#clienthub-bottom-nav [aria-current="page"]')].map((el) => el.id)
            )).toEqual(['bottom-nav-whatsapp']);
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('forwards the Voice action to the capture control', async ({ browser }) => {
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

            // Intercept the forwarded click: the real recorder needs a microphone.
            const clicks = await page.evaluate(() => {
                window.__voiceClicks = 0;
                const target = document.getElementById('voice-capture-btn');
                target.addEventListener('click', (evt) => {
                    window.__voiceClicks += 1;
                    evt.preventDefault();
                    evt.stopImmediatePropagation();
                }, true);
                return document.querySelectorAll('#bottom-nav-voice').length;
            });
            expect(clicks).toBe(1);

            await page.click(NAV_ITEMS.voice);
            expect(await page.evaluate(() => window.__voiceClicks)).toBe(1);

            // The action must not steal the current-tab state.
            expect(await page.evaluate(
                () => [...document.querySelectorAll('#clienthub-bottom-nav [aria-current="page"]')].map((el) => el.id)
            )).toEqual(['bottom-nav-capture']);
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('lets the last control scroll clear of the bar', async ({ browser }) => {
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

            const rest = await page.evaluate(async () => {
                window.scrollTo(0, document.documentElement.scrollHeight);
                await new Promise((r) => setTimeout(r, 250));
                const bar = document.querySelector('#clienthub-bottom-nav').getBoundingClientRect();
                const card = document.querySelector('#clienthub-lead-panel').getBoundingClientRect();
                return {
                    barTop: Math.round(bar.top),
                    cardBottom: Math.round(card.bottom),
                    reserved: Math.round(Number.parseFloat(getComputedStyle(document.body).paddingBottom))
                };
            });

            expect(rest.reserved).toBe(Math.round(844 - rest.barTop));
            expect(rest.cardBottom, 'the card must not slide under the bar').toBeLessThanOrEqual(rest.barTop + 1);

            // A control near the bottom must be tappable, not covered by the bar.
            await page.evaluate(() => {
                const el = document.querySelector('#save-lead-btn');
                el.scrollIntoView({ block: 'center' });
            });
            await page.waitForTimeout(200);

            const hit = await page.evaluate(() => {
                const el = document.querySelector('#save-lead-btn');
                const box = el.getBoundingClientRect();
                const top = document.elementFromPoint(
                    Math.round(box.left + box.width / 2),
                    Math.round(box.top + box.height / 2)
                );
                return { contained: Boolean(top && (top === el || el.contains(top))), topId: top ? top.id : null };
            });
            expect(hit.contained, `save control was covered by ${hit.topId}`).toBe(true);
        } finally {
            await context.close();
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

            // Both original export entry points survive the bar retirement.
            await expect(page.locator('#export-csv-btn')).toHaveCount(1);
            await expect(page.locator('#reminder-export-csv-btn')).toHaveCount(1);

            await page.fill('#lead-name', 'Aarav Iyer');
            await page.fill('#lead-email', 'aarav@iyertextiles.in');
            await page.click('#save-lead-btn');
            await expect(page.locator('#save-notice')).toBeVisible();
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
