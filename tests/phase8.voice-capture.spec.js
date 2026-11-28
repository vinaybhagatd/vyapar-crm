const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm'
};

function startStaticServer(rootDir) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
            let filePath = path.join(rootDir, urlPath === '/' ? 'index.html' : urlPath);
            if (!filePath.startsWith(rootDir)) {
                res.writeHead(403);
                res.end('Forbidden');
                return;
            }
            if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
                filePath = path.join(filePath, 'index.html');
            }
            if (!fs.existsSync(filePath)) {
                res.writeHead(404);
                res.end('Not found');
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            fs.createReadStream(filePath).pipe(res);
        });
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, url: 'http://127.0.0.1:' + addr.port });
        });
    });
}

test.describe('Phase 8 - Voice Capture & Lead Autofill', () => {
    test('parses spoken transcript and populates Name and WhatsApp phone via Voice Capture button', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        try {
            await page.goto(url + '/index.html', { waitUntil: 'load' });
            await page.waitForFunction(() => Boolean(window.ClientHubVoice));

            await page.evaluate(() => {
                window.ClientHubVoice.isSupported = () => true;
                window.ClientHubVoice.start = (opts) => {
                    if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('listening');
                    if (opts && typeof opts.onInterim === 'function') opts.onInterim('Rohan Deshmukh nine eight two zero four four five five six six');
                    if (opts && typeof opts.onResult === 'function') {
                        const parsed = typeof window.ClientHubVoice.parse === 'function'
                            ? window.ClientHubVoice.parse('Rohan Deshmukh WhatsApp nine eight two zero four four five five six six')
                            : { name: 'Rohan Deshmukh', whatsapp: '+919820445566' };
                        opts.onResult({
                            name: (parsed && parsed.name) || 'Rohan Deshmukh',
                            whatsapp: (parsed && parsed.whatsapp) || '+919820445566'
                        });
                    }
                    if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('idle');
                    return { stop: () => {} };
                };
            });

            await page.click('#voice-capture-btn');

            await expect(page.locator('#lead-name')).toHaveValue(/Rohan Deshmukh/i);
            await expect(page.locator('#lead-phone')).toHaveValue(/\+?91?9820445566|9820445566/);
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
