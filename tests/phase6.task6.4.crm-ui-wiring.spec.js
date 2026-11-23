/**
 * ClientHub
 * Phase 6.4 - CRM Lead Save, List & Delete UI Wiring Tests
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

test.describe('Phase 6.4 - CRM Lead Save, List & Delete Wiring', () => {

    test('saves, lists across reload, and deletes a CRM lead in index.html', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
page.on('pageerror', (err) => console.error('PAGEERROR:', err.message));
page.on('console', (msg) => {
    if (msg.type() === 'error') {
        console.error('CONSOLE ERROR:', msg.text());
    }
});
            await page.waitForFunction(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
            });

            await page.fill('#lead-name', 'Karan Kulkarni');
            await page.fill('#lead-email', 'karan@kulkarniworks.in');
            await page.fill('#lead-phone', '+91 98201 33445');
            await page.fill('#lead-company', 'Kulkarni Works');
            await page.fill('#lead-city', 'Thane');
            await page.fill('#lead-niche', 'Industrial');
            await page.selectOption('#lead-status', 'NEW');
            await page.click('#save-lead-btn');

            await expect(page.locator('#saved-leads-list')).toContainText('Karan Kulkarni');

            await page.reload({ waitUntil: 'load' });
            await page.waitForFunction(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
            });
            await expect(page.locator('#saved-leads-list')).toContainText('Karan Kulkarni');

            const deleteBtn = page.locator('#saved-leads-list button', { hasText: 'Delete' }).first();
            await deleteBtn.click();
            await expect(page.locator('#saved-leads-list')).not.toContainText('Karan Kulkarni');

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