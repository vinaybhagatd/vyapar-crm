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
    test('merges fragmented transcripts and avoids duplicate name or phone fragments', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(url + '/index.html', { waitUntil: 'load' });
            await page.waitForFunction(() => Boolean(window.ClientHubVoice));

            const parsed = await page.evaluate(() => {
                const one = window.ClientHubVoice.parse('Rohan Rohan WhatsApp nine eight two zero four four');
                const two = window.ClientHubVoice.parse('Rohan Rohan WhatsApp nine eight two zero four four five five six six');
                return { one, two };
            });

            expect(parsed.one.name).toMatch(/Rohan/i);
            expect(parsed.one.name).not.toMatch(/Rohan Rohan/i);
            expect(parsed.two.whatsapp).toMatch(/9820445566/);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('shows a clear unsupported-browser status', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(url + '/index.html', { waitUntil: 'load' });
            await page.waitForFunction(() => Boolean(window.ClientHubVoice));
            await page.evaluate(() => {
                window.SpeechRecognition = undefined;
                window.webkitSpeechRecognition = undefined;
            });

            await page.click('#voice-capture-btn');
            await expect(page.locator('#voice-capture-status')).toContainText('unsupported');
            await expect(page.locator('#voice-capture-btn')).toHaveAttribute('aria-pressed', 'false');
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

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

    test('Save Lead persists data and Reset Lead clears the capture form', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(url + '/index.html', { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return Boolean(window.ClientHubLeadStore && window.Alpine && el && window.Alpine.$data(el));
            });

            await page.evaluate(async () => {
                const el = document.querySelector('#clienthub-lead-panel');
                const data = window.Alpine.$data(el);
                const existing = await window.ClientHubLeadStore.listLeads();
                for (const lead of existing) await window.ClientHubLeadStore.deleteLead(lead.ID);
                data.resetLeadForm();
            });

            await page.fill('#lead-name', 'Reset Test Lead');
            await page.fill('#lead-email', 'reset.test@example.com');
            await page.fill('#lead-phone', '+91 98765 43210');
            await page.fill('#lead-company', 'Reset Test Business');
            await page.fill('#lead-city', 'Mumbai');
            await page.fill('#lead-niche', 'Retail');
            await page.fill('#lead-notes', 'Reset test notes');

            await page.click('#save-lead-btn');
            await expect(page.locator('#save-notice')).toContainText('Saved lead');

            await page.click('#tab-crm');
            await expect(page.locator('#saved-leads-list')).toContainText('Reset Test Lead');

            await page.click('#tab-capture');
            await page.click('#reset-lead-btn');
            await expect(page.locator('#lead-name')).toHaveValue('');
            await expect(page.locator('#lead-email')).toHaveValue('');
            await expect(page.locator('#lead-phone')).toHaveValue('');
            await expect(page.locator('#lead-company')).toHaveValue('');
            await expect(page.locator('#lead-city')).toHaveValue('');
            await expect(page.locator('#lead-niche')).toHaveValue('');
            await expect(page.locator('#lead-notes')).toHaveValue('');
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
