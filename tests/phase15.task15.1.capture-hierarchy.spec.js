/**
 * ClientHub
 * Phase 15.1 - Capture-first mobile hierarchy
 *
 * Guard for the Task 15.1 hierarchy pass on the Capture screen:
 *   - the scanner and its primary Scan Card action are visible in the first
 *     phone viewport at 320 and 390 px, above the fixed bottom nav
 *   - the phone header is a single compact row and compact density trims the
 *     status / review / backup blocks without removing feedback
 *   - scanner, error/save feedback, review summary and backup reminder stay in
 *     reading order outside the tab panels, while desktop keeps its geometry
 *   - the shell ships local-only under the bumped offline cache
 *
 * See docs/TASK-15.1-CAPTURE-HIERARCHY.md.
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

async function waitForAlpine(page) {
    await page.waitForFunction(() => {
        const el = document.querySelector('#clienthub-lead-panel');
        return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
    }, null, { timeout: 20000 });
}

async function seedTwoSavedLeads(page) {
    await page.evaluate(() => {
        const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
        data.savedLeads = [
            {
                ID: 'lead_151_meera',
                Name: 'Meera Nair',
                Business: 'Nair Logistics',
                Phone: '+91 98204 77889',
                Email: 'meera@nairlogistics.in',
                City: 'Thane',
                Niche: 'Logistics',
                Status: 'NEW',
                FollowUpDate: '2026-12-18'
            },
            {
                ID: 'lead_151_rahul',
                Name: 'Rahul Sharma',
                Business: 'Sharma Retail',
                Phone: '+91 98765 43210',
                Email: 'rahul@sharmaretail.in',
                City: 'Pune',
                Niche: 'Retail',
                Status: 'CONTACTED',
                FollowUpDate: '2026-12-17'
            }
        ];
    });
}

test.describe('Phase 15.1 - Capture-first mobile hierarchy', () => {

    test('ships the reordered capture shell under the bumped offline cache', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        expect(html).not.toContain('<style');
        const afterClose = html.slice(html.indexOf('</html>') + '</html>'.length).trim();
        expect(afterClose).toBe('');
        expect(html).not.toMatch(/(?:href|src)="(?:https?:)?\/\//);

        const tailwindAt = html.indexOf('href="vendor/tailwind.css"');
        const tokensAt = html.indexOf('href="src/styles/tokens.css"');
        expect(tailwindAt).toBeGreaterThan(-1);
        expect(tokensAt).toBeGreaterThan(tailwindAt);

        // Reading order: status -> scanner -> save/error feedback -> review -> backup -> tabs.
        const scannerAt = html.indexOf('<section id="ch-card-scanner"');
        const errorAt = html.indexOf('<p id="error-message"');
        const reviewAt = html.indexOf('<div id="review-workflow-summary"');
        const backupAt = html.indexOf('<div id="backup-reminder-banner"');
        const tabsAt = html.indexOf('<div id="workspace-tablist"');
        for (const idx of [scannerAt, errorAt, reviewAt, backupAt, tabsAt]) {
            expect(idx).toBeGreaterThan(-1);
        }
        expect(scannerAt).toBeLessThan(errorAt);
        expect(errorAt).toBeLessThan(reviewAt);
        expect(reviewAt).toBeLessThan(backupAt);
        expect(backupAt).toBeLessThan(tabsAt);

        // Precached shell assets changed, so the offline cache advances.
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v32-cache';");
        expect(sw).not.toContain('clienthub-v28-cache');
        expect(sw).toContain('"./index.html"');
        expect(sw).toContain('"./src/styles/tokens.css"');
    });

    test('keeps the scanner and Scan Card above the fixed nav on a 390 px phone', async ({ browser }) => {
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
            await seedTwoSavedLeads(page);

            await expect(page.locator('#backup-reminder-banner')).toBeVisible();
            await expect(page.locator('#review-workflow-summary')).toBeVisible();
            await expect(page.locator('.ch-header__subtitle')).toBeHidden();

            const m = await page.evaluate(() => {
                const rectOf = (el) => {
                    const r = el.getBoundingClientRect();
                    return {
                        top: Math.round(r.top),
                        bottom: Math.round(r.bottom),
                        left: Math.round(r.left),
                        right: Math.round(r.right),
                        width: Math.round(r.width),
                        height: Math.round(r.height)
                    };
                };
                const box = (sel) => rectOf(document.querySelector(sel));
                const scanBtn = document.querySelector('#scan-card-btn');
                const range = document.createRange();
                range.selectNodeContents(scanBtn);
                const lineTops = [...range.getClientRects()].map((r) => Math.round(r.top));
                const backupButtons = [...document.querySelectorAll('#backup-reminder-banner button')]
                    .map((el) => ({ text: el.textContent.trim(), ...rectOf(el) }));
                const scanner = document.querySelector('#ch-card-scanner');
                const tabPanels = [...document.querySelectorAll('[role="tabpanel"]')];
                const outsidePanels = (sel) => {
                    const el = document.querySelector(sel);
                    return Boolean(el) && !tabPanels.some((panel) => panel === el || panel.contains(el));
                };
                return {
                    header: box('.ch-header'),
                    scanner: box('#ch-card-scanner'),
                    scanBtn: box('#scan-card-btn'),
                    scanBtnLineCount: new Set(lineTops).size,
                    navTop: Math.round(document.querySelector('#clienthub-bottom-nav').getBoundingClientRect().top),
                    backup: box('#backup-reminder-banner'),
                    backupButtons,
                    reviewTop: Math.round(document.querySelector('#review-workflow-summary').getBoundingClientRect().top),
                    scannerTop: Math.round(scanner.getBoundingClientRect().top),
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    outsidePanels: [
                        '#ocr-status', '#ch-card-scanner', '#review-workflow-summary', '#backup-reminder-banner'
                    ].every(outsidePanels),
                    reviewText: document.querySelector('#review-workflow-summary').textContent
                };
            });

            expect(m.overflow).toBe(false);
            expect(m.header.height).toBeLessThanOrEqual(64);
            expect(m.scannerTop).toBeLessThanOrEqual(200);
            expect(m.scanner.height).toBeGreaterThanOrEqual(400);
            expect(m.scannerTop).toBeLessThan(m.reviewTop);
            expect(m.scanBtn.bottom).toBeLessThanOrEqual(m.navTop - 8);
            expect(m.scanBtn.height).toBeGreaterThanOrEqual(44);
            expect(m.scanBtnLineCount).toBe(1);
            expect(m.backupButtons.length).toBe(3);
            for (const btn of m.backupButtons) {
                expect(btn.height, `${btn.text} must keep a 44 px touch target`).toBeGreaterThanOrEqual(44);
            }
            expect(new Set(m.backupButtons.map((b) => b.top)).size).toBe(1);
            expect(m.outsidePanels).toBe(true);
            expect(m.reviewText).toContain('MANUAL_REQUIRED');
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps the scanner and Scan Card above the fixed nav on a 320 px phone', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const context = await browser.newContext({
            viewport: { width: 320, height: 720 },
            isMobile: true,
            hasTouch: true
        });
        const page = await context.newPage();
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await seedTwoSavedLeads(page);

            await expect(page.locator('#backup-reminder-banner')).toBeVisible();
            await expect(page.locator('.ch-header__subtitle')).toBeHidden();

            const m = await page.evaluate(() => {
                const rectOf = (el) => {
                    const r = el.getBoundingClientRect();
                    return {
                        top: Math.round(r.top),
                        bottom: Math.round(r.bottom),
                        left: Math.round(r.left),
                        right: Math.round(r.right),
                        width: Math.round(r.width),
                        height: Math.round(r.height)
                    };
                };
                const box = (sel) => rectOf(document.querySelector(sel));
                const scanBtn = document.querySelector('#scan-card-btn');
                const range = document.createRange();
                range.selectNodeContents(scanBtn);
                const lineTops = [...range.getClientRects()].map((r) => Math.round(r.top));
                const backupButtons = [...document.querySelectorAll('#backup-reminder-banner button')]
                    .map((el) => ({ text: el.textContent.trim(), ...rectOf(el) }));
                const dock = document.querySelector('.ch-hs-dock').getBoundingClientRect();
                const shutter = box('#scan-shutter-btn');
                return {
                    header: box('.ch-header'),
                    scanner: box('#ch-card-scanner'),
                    scanBtn: box('#scan-card-btn'),
                    scanBtnLabel: scanBtn.textContent.trim(),
                    scanBtnWhiteSpace: getComputedStyle(scanBtn).whiteSpace,
                    scanBtnLineCount: new Set(lineTops).size,
                    shutter,
                    dockOverflow: document.querySelector('.ch-hs-dock').scrollWidth >
                        document.querySelector('.ch-hs-dock').clientWidth + 1,
                    dockLeft: Math.round(dock.left),
                    dockRight: Math.round(dock.right),
                    navTop: Math.round(document.querySelector('#clienthub-bottom-nav').getBoundingClientRect().top),
                    backupButtons,
                    overflow: document.documentElement.scrollWidth > window.innerWidth
                };
            });

            expect(m.overflow).toBe(false);
            expect(m.header.height).toBeLessThanOrEqual(64);
            expect(m.scanner.top).toBeLessThanOrEqual(220);
            expect(m.scanner.height).toBeGreaterThanOrEqual(400);
            expect(m.scanBtnLabel).toBe('Scan Card');
            expect(m.scanBtnWhiteSpace).toBe('nowrap');
            expect(m.scanBtnLineCount).toBe(1);
            expect(m.scanBtn.height).toBeGreaterThanOrEqual(44);
            expect(m.scanBtn.bottom).toBeLessThanOrEqual(m.navTop - 8);
            expect(m.shutter.width).toBe(72);
            expect(m.shutter.height).toBe(72);
            expect(m.dockOverflow).toBe(false);
            expect(m.dockLeft).toBeGreaterThanOrEqual(0);
            expect(m.dockRight).toBeLessThanOrEqual(320);
            expect(m.backupButtons.length).toBe(3);
            for (const btn of m.backupButtons) {
                expect(btn.height, `${btn.text} must keep a 44 px touch target`).toBeGreaterThanOrEqual(44);
                expect(btn.left).toBeGreaterThanOrEqual(0);
                expect(btn.right).toBeLessThanOrEqual(320);
            }
            expect(new Set(m.backupButtons.map((b) => b.top)).size).toBe(1);
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps desktop hierarchy, geometry and fine-pointer sizing intact', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await seedTwoSavedLeads(page);

            await expect(page.locator('.ch-header__subtitle')).toBeVisible();
            await expect(page.locator('#backup-reminder-banner')).toBeVisible();

            const m = await page.evaluate(() => {
                const rect = (sel) => {
                    const r = document.querySelector(sel).getBoundingClientRect();
                    return {
                        top: Math.round(r.top + window.scrollY),
                        bottom: Math.round(r.bottom + window.scrollY),
                        width: Math.round(r.width),
                        height: Math.round(r.height)
                    };
                };
                const backupButtons = [...document.querySelectorAll('#backup-reminder-banner button')]
                    .map((el) => Math.round(el.getBoundingClientRect().height));
                return {
                    header: rect('.ch-header'),
                    scanner: rect('#ch-card-scanner'),
                    review: rect('#review-workflow-summary'),
                    backup: rect('#backup-reminder-banner'),
                    tabs: rect('#workspace-tablist'),
                    backupButtons,
                    overflow: document.documentElement.scrollWidth > window.innerWidth
                };
            });

            expect(m.overflow).toBe(false);
            expect(m.header.height).toBeGreaterThanOrEqual(70);
            expect(m.scanner.width).toBe(680);
            expect(m.scanner.height).toBe(560);
            expect(m.scanner.top).toBeLessThan(m.review.top);
            expect(m.review.top).toBeLessThan(m.backup.top);
            expect(m.backup.top).toBeLessThan(m.tabs.top);
            // Desktop fine pointers keep the compact 36 px utility sizing.
            expect(m.backupButtons.every((h) => h === 36)).toBe(true);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
