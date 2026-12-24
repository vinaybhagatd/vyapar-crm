/**
 * ClientHub
 * MR-1.3 - Workspace tablist keyboard accessibility
 *
 * Regression guard for A11Y-01: the workspace tabs use a roving tabindex and
 * arrow-key navigation that moves keyboard focus with the selected tab while
 * keeping aria-selected, compact panel visibility and the bottom nav in sync.
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
    '.onnx': 'application/octet-stream'
};

function startStaticServer(rootDir) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
            const filePath = path.join(rootDir, relPath);

            if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404);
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

async function state(page) {
    return page.evaluate(() => {
        const tabIds = ['tab-capture', 'tab-crm', 'tab-whatsapp'];
        const panelIds = ['tab-panel-capture', 'tab-panel-crm', 'tab-panel-whatsapp'];
        const tabs = tabIds.map((id) => {
            const el = document.getElementById(id);
            return {
                id,
                selected: el.getAttribute('aria-selected'),
                tabIndexValue: el.tabIndex,
                tabIndexAttr: el.getAttribute('tabindex')
            };
        });
        const panels = Object.fromEntries(panelIds.map((id) => {
            const el = document.getElementById(id);
            const cs = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            return [id, cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0.5 && rect.height > 0.5];
        }));
        const active = document.activeElement;
        return {
            activeElementId: active ? active.id : '',
            tabs,
            panels,
            bottomCurrent: Array.from(document.querySelectorAll('#clienthub-bottom-nav [aria-current="page"]'))
                .map((el) => el.id)
        };
    });
}

const PROFILES = [
    {
        name: 'phone 390x844',
        context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
        compact: true
    },
    {
        name: 'desktop boundary 640x900',
        context: { viewport: { width: 640, height: 900 } },
        compact: false
    }
];

test.describe('MR-1.3 - Workspace tablist keyboard navigation', () => {
    for (const profile of PROFILES) {
        test(`roves focus and selection with arrow, Home and End keys on ${profile.name}`, async ({ browser }) => {
            const { server, url } = await startStaticServer(PROJECT_ROOT);
            const context = await browser.newContext(profile.context);
            const page = await context.newPage();
            const pageErrors = [];
            page.on('pageerror', (err) => pageErrors.push(err.message));
            try {
                await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                await waitForAlpine(page);

                const initial = await state(page);
                expect(initial.tabs.map((tab) => tab.id)).toEqual(['tab-capture', 'tab-crm', 'tab-whatsapp']);
                expect(initial.tabs.map((tab) => tab.tabIndexValue)).toEqual([0, -1, -1]);
                expect(initial.tabs.map((tab) => tab.tabIndexAttr)).toEqual(['0', '-1', '-1']);
                expect(initial.tabs.filter((tab) => tab.selected === 'true').map((tab) => tab.id))
                    .toEqual(['tab-capture']);
                expect(initial.bottomCurrent).toEqual(['bottom-nav-capture']);
                if (profile.compact) {
                    expect(initial.panels).toEqual({
                        'tab-panel-capture': true,
                        'tab-panel-crm': false,
                        'tab-panel-whatsapp': false
                    });
                } else {
                    expect(initial.panels).toEqual({
                        'tab-panel-capture': true,
                        'tab-panel-crm': true,
                        'tab-panel-whatsapp': true
                    });
                }

                // Only the active tab is in the Tab sequence; Tab moves into the panel content.
                await page.focus('#tab-capture');
                await page.keyboard.press('Tab');
                const afterTab = await page.evaluate(() => ({
                    activeElementId: document.activeElement ? document.activeElement.id : '',
                    inCapturePanel: Boolean(document.activeElement && document.activeElement.closest('#tab-panel-capture'))
                }));
                expect(['tab-capture', 'tab-crm', 'tab-whatsapp']).not.toContain(afterTab.activeElementId);
                expect(afterTab.inCapturePanel).toBe(true);

                // ArrowRight: capture -> crm; focus moves with selection.
                await page.focus('#tab-capture');
                await page.keyboard.press('ArrowRight');
                await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('tab-crm');
                let current = await state(page);
                expect(current.tabs.map((tab) => tab.selected)).toEqual(['false', 'true', 'false']);
                expect(current.tabs.map((tab) => tab.tabIndexValue)).toEqual([-1, 0, -1]);
                expect(current.bottomCurrent).toEqual(['bottom-nav-leads']);
                if (profile.compact) {
                    expect(current.panels).toEqual({
                        'tab-panel-capture': false,
                        'tab-panel-crm': true,
                        'tab-panel-whatsapp': false
                    });
                }

                // Repeated ArrowRight: crm -> whatsapp; focus follows.
                await page.keyboard.press('ArrowRight');
                await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('tab-whatsapp');
                current = await state(page);
                expect(current.tabs.map((tab) => tab.selected)).toEqual(['false', 'false', 'true']);
                expect(current.tabs.map((tab) => tab.tabIndexValue)).toEqual([-1, -1, 0]);
                expect(current.bottomCurrent).toEqual(['bottom-nav-whatsapp']);
                if (profile.compact) {
                    expect(current.panels).toEqual({
                        'tab-panel-capture': false,
                        'tab-panel-crm': false,
                        'tab-panel-whatsapp': true
                    });
                }

                // ArrowRight wraps whatsapp -> capture.
                await page.keyboard.press('ArrowRight');
                await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('tab-capture');
                current = await state(page);
                expect(current.tabs.map((tab) => tab.selected)).toEqual(['true', 'false', 'false']);
                expect(current.tabs.map((tab) => tab.tabIndexValue)).toEqual([0, -1, -1]);
                expect(current.bottomCurrent).toEqual(['bottom-nav-capture']);

                // ArrowLeft wraps capture -> whatsapp.
                await page.keyboard.press('ArrowLeft');
                await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('tab-whatsapp');
                current = await state(page);
                expect(current.tabs.map((tab) => tab.selected)).toEqual(['false', 'false', 'true']);
                expect(current.bottomCurrent).toEqual(['bottom-nav-whatsapp']);

                // Home and End move focus to the first and last tabs.
                await page.keyboard.press('Home');
                await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('tab-capture');
                current = await state(page);
                expect(current.tabs.map((tab) => tab.selected)).toEqual(['true', 'false', 'false']);
                expect(current.bottomCurrent).toEqual(['bottom-nav-capture']);

                await page.keyboard.press('End');
                await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('tab-whatsapp');
                current = await state(page);
                expect(current.tabs.map((tab) => tab.selected)).toEqual(['false', 'false', 'true']);
                expect(current.bottomCurrent).toEqual(['bottom-nav-whatsapp']);

                // The keyboard-focused tab still exposes its visible focus ring.
                const focusedStyle = await page.evaluate(() => {
                    const el = document.getElementById('tab-whatsapp');
                    const cs = getComputedStyle(el);
                    return {
                        focusVisible: el.matches(':focus-visible'),
                        outlineStyle: cs.outlineStyle,
                        outlineWidth: cs.outlineWidth
                    };
                });
                expect(focusedStyle).toEqual({ focusVisible: true, outlineStyle: 'solid', outlineWidth: '2px' });

                // Clicking another tab keeps the roving tabindex in sync.
                await page.click('#tab-crm');
                current = await state(page);
                expect(current.tabs.map((tab) => tab.selected)).toEqual(['false', 'true', 'false']);
                expect(current.tabs.map((tab) => tab.tabIndexValue)).toEqual([-1, 0, -1]);

                expect(pageErrors).toEqual([]);
            } finally {
                await context.close();
                await new Promise((resolve) => server.close(resolve));
            }
        });
    }
});
