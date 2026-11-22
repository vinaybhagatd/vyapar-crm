/**
 * ClientHub
 * Phase 6.3b - Deduplication Merge & Feedback Wiring in index.html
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
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.css': 'text/css; charset=utf-8',
    '.wasm': 'application/wasm'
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
            const addr = server.address();
            resolve({ server, url: `http://127.0.0.1:${addr.port}` });
        });
    });
}

test.describe('Phase 6.3b - Deduplication UI Save Flow', () => {

    test('merges duplicate lead on re-save and shows match reason feedback without extra row', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
            });

            await page.fill('#lead-name', 'Meera Nair');
            await page.fill('#lead-email', 'meera@nairlogistics.in');
            await page.fill('#lead-phone', '+91 98204 77889');
            await page.fill('#lead-company', 'Nair Logistics');
            await page.click('#save-lead-btn');
            await expect(page.locator('#saved-leads-count')).toHaveText('1');

            await page.click('#reset-lead-btn');
            await page.fill('#lead-name', 'Meera Nair');
            await page.fill('#lead-email', 'meera@nairlogistics.in');
            await page.fill('#lead-city', 'Thane');
            await page.fill('#lead-notes', 'Follow-up confirmed');
            await page.click('#save-lead-btn');

            await expect(page.locator('#saved-leads-count')).toHaveText('1');
            await expect(page.locator('#dedup-match-feedback')).toContainText('EMAIL');

            const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
            if (fs.existsSync(workerPath)) {
                const workerCode = fs.readFileSync(workerPath, 'utf8');
                expect(workerCode).not.toContain('localStorage');
                expect(workerCode).not.toContain('indexedDB');
                expect(workerCode).not.toContain('fetch(');
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

});