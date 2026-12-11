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

    test('Business Card Scanner exposes a Scan Card button', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const scanner = document.querySelector('#ch-card-scanner');
                return Boolean(window.Alpine && window.Alpine.$data && scanner && window.Alpine.$data(scanner));
            });

            await expect(page.locator('#scan-card-btn')).toBeVisible();
            await expect(page.getByRole('button', { name: 'Scan Card' }).first()).toBeEnabled();
            await expect(page.locator('#ch-card-scanner')).toHaveCount(1);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('Camera / Choose Image clears the previous card and missing fields stay empty', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const panel = document.querySelector('#clienthub-lead-panel');
                return Boolean(window.Alpine && window.Alpine.$data && panel && window.Alpine.$data(panel));
            });

            await page.fill('#lead-name', 'Old Contact');
            await page.fill('#lead-email', 'old@example.com');
            await page.fill('#lead-phone', '+91 90000 00001');
            await page.fill('#lead-company', 'Old Company');

            await page.click('#ocr-pick-image-btn');

            await expect(page.locator('#lead-name')).toHaveValue('');
            await expect(page.locator('#lead-email')).toHaveValue('');
            await expect(page.locator('#lead-phone')).toHaveValue('');
            await expect(page.locator('#lead-company')).toHaveValue('');
            await expect(page.locator('#ocr-status')).toContainText('IDLE');

            await page.evaluate(() => {
                const app = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                window.applyWorkerCompletePayload(app, {
                    text: 'New Contact\nNew Company\n+91 90000 00002',
                    lead: {
                        name: 'New Contact',
                        email: '',
                        phone: '+91 90000 00002',
                        company: 'New Company',
                        rawText: 'New Contact\nNew Company\n+91 90000 00002'
                    },
                    validation: {
                        isValid: false,
                        confidence: 0,
                        fields: { name: true, email: false, phone: true, company: true }
                    }
                });
            });

            await expect(page.locator('#lead-name')).toHaveValue('New Contact');
            await expect(page.locator('#lead-email')).toHaveValue('');
            await expect(page.locator('#lead-phone')).toHaveValue('+91 90000 00002');
            await expect(page.locator('#lead-company')).toHaveValue('New Company');
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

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

    test('saves a scanned lead through the scanner button without overwriting an active edit', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const panel = document.querySelector('#clienthub-lead-panel');
                const scanner = document.querySelector('#ch-card-scanner');
                return Boolean(window.Alpine && window.Alpine.$data && panel && scanner &&
                    window.Alpine.$data(panel) && window.Alpine.$data(scanner));
            });

            await page.evaluate(() => {
                const app = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                app.activeLeadId = 'lead_existing_record';
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.stage = 'review';
                scanner.mappedLead = {
                    name: 'Mira Shah',
                    phone: '+91 98765 43210',
                    email: 'mira@example.com',
                    company: 'Northstar Studio',
                    jobTitle: 'Founder'
                };
                scanner.ocrText = 'Mira Shah\nFounder\nNorthstar Studio\n+91 98765 43210\nmira@example.com';
            });

            await page.locator('#ch-card-scanner').getByRole('button', { name: 'Save Lead to CRM' }).click();
            await expect(page.locator('#save-notice')).toContainText('Mira Shah');

            const records = await page.evaluate(() => window.ClientHubLeadStore.listLeads());
            expect(records).toHaveLength(1);
            expect(records[0]).toMatchObject({
                Name: 'Mira Shah',
                Business: 'Northstar Studio',
                Phone: '+919876543210',
                Email: 'mira@example.com',
                Source: 'OCR_SCAN'
            });
            expect(records[0].Notes).toContain('Mira Shah');
            expect(records[0].ID).not.toBe('lead_existing_record');
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('saves and queues a scanned lead in WhatsApp Outreach', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const panel = document.querySelector('#clienthub-lead-panel');
                const scanner = document.querySelector('#ch-card-scanner');
                return Boolean(window.Alpine && window.Alpine.$data && panel && scanner &&
                    window.Alpine.$data(panel) && window.Alpine.$data(scanner));
            });

            await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.stage = 'review';
                scanner.mappedLead = {
                    name: 'Arjun Mehta',
                    phone: '+91 91234 56789',
                    email: 'arjun@example.com',
                    company: 'Mehta Consulting',
                    jobTitle: 'Director'
                };
                scanner.ocrText = 'Arjun Mehta\nDirector\nMehta Consulting\n+91 91234 56789\narjun@example.com';
            });

            await page.locator('#ch-card-scanner').getByRole('button', { name: 'Save & Queue WhatsApp' }).click();
            await expect(page.locator('#tab-whatsapp')).toHaveAttribute('aria-selected', 'true');
            await expect(page.locator('#queue-eligible-count')).toHaveText('1');
            await expect(page.locator('#save-notice')).toContainText('added it to the WhatsApp outreach queue');

            const appState = await page.evaluate(() => {
                const app = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                return {
                    leads: app.savedLeads,
                    queue: app.outreachQueueState.items
                };
            });
            expect(appState.leads).toHaveLength(1);
            expect(appState.queue).toHaveLength(1);
            expect(appState.queue[0]).toMatchObject({ name: 'Arjun Mehta', eligible: true });
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('saves a scanned lead without a phone and explains why it is not WhatsApp-eligible', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const panel = document.querySelector('#clienthub-lead-panel');
                const scanner = document.querySelector('#ch-card-scanner');
                return Boolean(window.Alpine && window.Alpine.$data && panel && scanner &&
                    window.Alpine.$data(panel) && window.Alpine.$data(scanner));
            });

            await page.evaluate(() => {
                const scanner = window.Alpine.$data(document.querySelector('#ch-card-scanner'));
                scanner.stage = 'review';
                scanner.mappedLead = {
                    name: 'Leena Rao',
                    phone: '',
                    email: 'leena@example.com',
                    company: 'Rao Design',
                    jobTitle: 'Owner'
                };
                scanner.ocrText = 'Leena Rao\nOwner\nRao Design\nleena@example.com';
            });

            await page.locator('#ch-card-scanner').getByRole('button', { name: 'Save & Queue WhatsApp' }).click();
            await expect(page.locator('#tab-whatsapp')).toHaveAttribute('aria-selected', 'true');
            await expect(page.locator('#queue-eligible-count')).toHaveText('0');
            await expect(page.locator('#save-notice')).toContainText('a valid phone number is required');

            const records = await page.evaluate(() => window.ClientHubLeadStore.listLeads());
            expect(records).toHaveLength(1);
            expect(records[0]).toMatchObject({ Name: 'Leena Rao', Phone: '' });
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

});