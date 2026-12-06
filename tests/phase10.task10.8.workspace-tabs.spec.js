/**
 * ClientHub
 * Phase 10.8 - Workspace tabs
 *
 * Guard for the responsive workspace layout: one ARIA tab list (Capture / Leads / WhatsApp)
 * above three tab panels.
 *
 * Visibility rule under test (see docs/TASK-10.8-WORKSPACE-TABS.md):
 *   - compact viewport (max-width: 639px) -> exactly one panel visible at a time
 *   - wide viewport                      -> all panels stay visible, tabs act as a section switcher
 *
 * This spec also re-asserts that the OCR capture contract, the CRM save flow and IndexedDB
 * persistence survive the layout change.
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
            const relPath = decodeURIComponent(urlPath).replace(/^\/+/, '') || 'index.html';
            const filePath = path.join(rootDir, relPath);

            if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not found');
                return;
            }

            const ext = path.extname(filePath).toLowerCase();
            const stat = fs.statSync(filePath);
            res.writeHead(200, {
                'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                'Content-Length': stat.size
            });
            fs.createReadStream(filePath).pipe(res);
        });

        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, url: `http://127.0.0.1:${addr.port}` });
        });
    });
}

async function waitForMount(page) {
    await page.waitForFunction(() => {
        const el = document.querySelector('#clienthub-lead-panel');
        return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
    });
}

const TAB_IDS = ['tab-capture', 'tab-crm', 'tab-whatsapp'];
const PANEL_IDS = ['tab-panel-capture', 'tab-panel-crm', 'tab-panel-whatsapp'];

test.describe('Phase 10.8 - Workspace tabs', () => {

    test('exposes an accessible tab list and keeps every panel visible on desktop', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        const page = await context.newPage();
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForMount(page);

            // 1. ARIA tab pattern is present and wired.
            await expect(page.locator('#workspace-tablist')).toHaveAttribute('role', 'tablist');
            await expect(page.locator('#workspace-tablist [role="tab"]')).toHaveCount(3);

            for (let i = 0; i < TAB_IDS.length; i += 1) {
                const tab = page.locator(`#${TAB_IDS[i]}`);
                await expect(tab).toHaveAttribute('aria-controls', PANEL_IDS[i]);
                const panel = page.locator(`#${PANEL_IDS[i]}`);
                await expect(panel).toHaveAttribute('role', 'tabpanel');
                await expect(panel).toHaveAttribute('aria-labelledby', TAB_IDS[i]);
            }

            // 2. Exactly one tab is selected at a time.
            const selected = await page.evaluate(
                () => Array.from(document.querySelectorAll('#workspace-tablist [role="tab"]'))
                    .filter((el) => el.getAttribute('aria-selected') === 'true').map((el) => el.id)
            );
            expect(selected).toEqual(['tab-capture']);

            // 3. Touch-friendly targets even on desktop (>= 44 px tall).
            const heights = await page.evaluate(
                () => Array.from(document.querySelectorAll('#workspace-tablist [role="tab"]'))
                    .map((el) => Math.round(el.getBoundingClientRect().height))
            );
            for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);

            // 4. Progressive focus: wide viewports keep all three panels visible.
            for (const id of PANEL_IDS) {
                await expect(page.locator(`#${id}`)).toBeVisible();
            }

            // 5. The capture contract is intact and lives inside the capture panel.
            for (const id of ['#clienthub-lead-panel', '#ocr-pick-image-btn', '#ocr-image-input', '#ocr-status']) {
                await expect(page.locator(id)).toHaveCount(1);
            }
            await expect(page.locator('#tab-panel-capture #ocr-pick-image-btn')).toHaveCount(1);
            await expect(page.locator('#tab-panel-capture #ocr-image-input')).toHaveCount(1);

            // 6. Switching tabs on desktop never hides a panel.
            await page.click('#tab-whatsapp');
            for (const id of PANEL_IDS) {
                await expect(page.locator(`#${id}`)).toBeVisible();
            }
            await expect(page.locator('#tab-whatsapp')).toHaveAttribute('aria-selected', 'true');
            await expect(page.locator('#tab-capture')).toHaveAttribute('aria-selected', 'false');
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('focuses a single panel at a time on a phone viewport', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const context = await browser.newContext({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true
        });
        const page = await context.newPage();
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForMount(page);

            // 1. Capture is the compact default; the other two panels are collapsed.
            await expect(page.locator('#tab-panel-capture')).toBeVisible();
            await expect(page.locator('#tab-panel-crm')).toBeHidden();
            await expect(page.locator('#tab-panel-whatsapp')).toBeHidden();

            // 2. Tapping Leads / CRM focuses the CRM panel only.
            await page.click('#tab-crm');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();
            await expect(page.locator('#tab-panel-capture')).toBeHidden();
            await expect(page.locator('#tab-panel-whatsapp')).toBeHidden();
            await expect(page.locator('#saved-leads-list')).toBeVisible();

            // 3. Tapping WhatsApp Outreach focuses the outreach panel only.
            await page.click('#tab-whatsapp');
            await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();
            await expect(page.locator('#tab-panel-crm')).toBeHidden();
            await expect(page.locator('#whatsapp-outreach-queue')).toBeVisible();
            await expect(page.locator('#queue-session-progress')).toBeVisible();

            // 4. aria-selected tracks the focused panel.
            const selected = await page.evaluate(
                () => Array.from(document.querySelectorAll('#workspace-tablist [role="tab"]'))
                    .filter((el) => el.getAttribute('aria-selected') === 'true').map((el) => el.id)
            );
            expect(selected).toEqual(['tab-whatsapp']);

            // 5. Back to Capture.
            await page.click('#tab-capture');
            await expect(page.locator('#tab-panel-capture')).toBeVisible();
            await expect(page.locator('#ocr-pick-image-btn')).toBeVisible();

            // 6. The fixed bottom nav drives the same tab state.
            await page.click('#bottom-nav-leads');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();
            await expect(page.locator('#tab-panel-capture')).toBeHidden();

            // 7. Tabs are thumb-sized and the shell does not scroll sideways.
            const heights = await page.evaluate(
                () => Array.from(document.querySelectorAll('#workspace-tablist [role="tab"]'))
                    .map((el) => Math.round(el.getBoundingClientRect().height))
            );
            for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);

            const hasOverflow = await page.evaluate(
                () => document.documentElement.scrollWidth > window.innerWidth
            );
            expect(hasOverflow).toBe(false);
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps the lead save and IndexedDB persistence flow working across tabs', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const context = await browser.newContext({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true
        });
        const page = await context.newPage();
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForMount(page);

            await page.fill('#lead-name', 'Tabbed Tester');
            await page.fill('#lead-email', 'tabbed@clienthub.test');
            await page.fill('#lead-phone', '+91 98111 22334');
            await page.fill('#lead-company', 'Tabbed Works');
            await page.click('#save-lead-btn');

            // The CRM panel is where the saved row lives; switch to it as a user would.
            await page.click('#tab-crm');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();
            await expect(page.locator('#saved-leads-list')).toContainText('Tabbed Tester');

            // Reload: tabs reset to Capture, IndexedDB still holds the lead.
            await page.reload({ waitUntil: 'load' });
            await waitForMount(page);
            await expect(page.locator('#tab-panel-capture')).toBeVisible();
            await expect(page.locator('#tab-panel-crm')).toBeHidden();

            await page.click('#tab-crm');
            await expect(page.locator('#saved-leads-list')).toContainText('Tabbed Tester');

            // Delete still works from inside the CRM panel.
            const deleteBtn = page.locator('#saved-leads-list button', { hasText: 'Delete' }).first();
            await deleteBtn.click();
            await expect(page.locator('#saved-leads-list')).not.toContainText('Tabbed Tester');
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps the shell markup clean and the offline cache bumped', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');

        // The 7.5.1 hygiene guards must still hold after the layout change.
        expect(html).not.toContain('<style');
        const afterClose = html.slice(html.indexOf('</html>') + '</html>'.length).trim();
        expect(afterClose).toBe('');

        // The tab panels and the capture contract are declared once.
        for (const id of ['workspace-tablist', 'tab-panel-capture', 'tab-panel-crm', 'tab-panel-whatsapp',
            'ocr-pick-image-btn', 'ocr-image-input', 'saved-leads-list']) {
            const occurrences = html.split(`id="${id}"`).length - 1;
            expect(occurrences).toBe(1);
        }

        // No new external runtime: every script source stays deployment-relative.
        const scriptSrcs = Array.from(html.matchAll(/<script[^>]+src="([^"]+)"/g), (m) => m[1]);
        expect(scriptSrcs.length).toBeGreaterThan(0);
        for (const src of scriptSrcs) {
            expect(src.startsWith('http')).toBe(false);
            expect(src.startsWith('/')).toBe(false);
        }

        // index.html is a precached core asset, so its change must ship under a new cache name.
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v15-cache';");
        expect(sw).not.toContain('clienthub-v14-cache');
    });
});
