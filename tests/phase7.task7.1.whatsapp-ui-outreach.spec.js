/**
 * ClientHub
 * Phase 7.1 - CRM WhatsApp Outreach UI & Queue Workflow Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const http = require('http');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript',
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
            resolve({ server, url: 'http://127.0.0.1:' + addr.port });
        });
    });
}

test.describe('Phase 7.1 - WhatsApp Outreach UI & Queue Controls', () => {
    test('updates template preview via presets/tokens, filters queue, and opens single/batch WhatsApp chats', async ({ page }) => {
        const pageErrors = [];
        const consoleErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });

        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(url + '/index.html', { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return Boolean(
                    window.ClientHubWhatsAppLink &&
                    window.ClientHubWhatsAppQueue &&
                    window.ClientHubLeadStore &&
                    window.Alpine &&
                    window.Alpine.$data &&
                    el &&
                    window.Alpine.$data(el)
                );
            });

            await page.evaluate(async () => {
                const el = document.querySelector('#clienthub-lead-panel');
                const data = window.Alpine.$data(el);
                data.defaultCountryCode = '91';

                const existing = await window.ClientHubLeadStore.listLeads();
                for (const item of existing) {
                    if (item && item.ID) {
                        await window.ClientHubLeadStore.deleteLead(item.ID);
                    }
                }

                const seeded = [
                    {
                        ID: 'WA-101',
                        Name: 'Aarav Joshi',
                        Business: 'Joshi Hardware',
                        Phone: '9820111222',
                        Email: 'aarav@joshi.in',
                        City: 'Thane',
                        Niche: 'Hardware',
                        Status: 'NEW',
                        FollowUpDate: '2026-11-25'
                    },
                    {
                        ID: 'WA-102',
                        Name: 'Priya Nair',
                        Business: 'Nair Pharma',
                        Phone: '9820133444',
                        Email: 'priya@nairpharma.in',
                        City: 'Mumbai',
                        Niche: 'Pharmacy',
                        Status: 'NEW',
                        FollowUpDate: '2026-11-25'
                    },
                    {
                        ID: 'WA-103',
                        Name: 'Rohan Kulkarni',
                        Business: 'Kulkarni Textiles',
                        Phone: '9820155666',
                        Email: 'rohan@kulkarnitextiles.in',
                        City: 'Pune',
                        Niche: 'Textiles',
                        Status: 'CONTACTED',
                        FollowUpDate: '2026-11-28'
                    }
                ];

                for (const lead of seeded) {
                    await window.ClientHubLeadStore.saveLead(lead);
                }
                if (typeof data.refreshSavedLeads === 'function') {
                    await data.refreshSavedLeads();
                } else {
                    data.savedLeads = seeded;
                }
            });

            const rowLink = page.locator('[data-whatsapp-lead="WA-101"]');
            await expect(rowLink).toBeVisible();
            const hrefValue = await rowLink.getAttribute('href');
            expect(hrefValue).toContain('https://wa.me/919820111222?text=');

            const presetSelect = page.locator('#whatsapp-preset-select');
            const optionsCount = await presetSelect.locator('option').count();
            if (optionsCount > 1) {
                const secondValue = await presetSelect.locator('option').nth(1).getAttribute('value');
                await presetSelect.selectOption(secondValue);
            }

            const templateInput = page.locator('#whatsapp-message-template');
            await templateInput.fill('Hello {{Name}} from {{Business}}');
            await page.locator('button', { hasText: '{{City}}' }).click();
            await expect(templateInput).toHaveValue(/{{City}}/);

            await page.evaluate(() => {
                window.__openedWhatsAppUrls = [];
                window.open = (urlStr) => {
                    window.__openedWhatsAppUrls.push(String(urlStr));
                    return {};
                };
            });

            await page.locator('#queue-status-filter').selectOption('NEW');
            await expect(page.locator('#queue-eligible-count')).toHaveText('2');

            await page.locator('#open-next-queue-btn').click();

            const openedAfterSingle = await page.evaluate(() => window.__openedWhatsAppUrls.slice());
            expect(openedAfterSingle.length).toBe(1);
            expect(openedAfterSingle[0]).toContain('https://wa.me/9198201');
            expect(openedAfterSingle[0]).toContain('?text=Hello%20');

            await page.locator('#batch-open-queue-btn').click();
            const openedAfterBatch = await page.evaluate(() => window.__openedWhatsAppUrls.slice());
            expect(openedAfterBatch.length).toBeGreaterThanOrEqual(2);
            for (const openedUrl of openedAfterBatch) {
                expect(openedUrl).toContain('https://wa.me/9198201');
                expect(openedUrl).toContain('?text=Hello%20');
            }

            expect(pageErrors).toEqual([]);
            expect(consoleErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});


test.describe('Backup Reminder Banner & WhatsApp Outreach Progress', () => {
    test('shows non-blocking backup reminder when saved leads exist and clears on export or dismiss', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(url + '/index.html', { waitUntil: 'load' });
            await page.waitForFunction(() => Boolean(window.ClientHubLeadStore));
            await page.evaluate(() => {
                localStorage.removeItem('clienthub_last_backup_at');
            });

            await page.fill('#lead-name', 'Priya Nair');
            await page.fill('#lead-phone', '+919820112233');
            await page.click('#save-lead-btn');

            const banner = page.locator('#backup-reminder-banner');
            await expect(banner).toBeVisible();
            await expect(page.locator('#backup-reminder-text')).toContainText('1');

            await page.click('#dismiss-backup-reminder-btn');
            await expect(banner).toBeHidden();
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('updates WhatsApp session progress counter during one-by-one manual outreach', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(url + '/index.html', { waitUntil: 'load' });
            await page.waitForFunction(() => Boolean(window.ClientHubWhatsAppQueue && window.ClientHubLeadStore));
            await page.evaluate(() => {
                window.__openedWhatsAppUrls = [];
                window.open = (urlStr) => {
                    window.__openedWhatsAppUrls.push(String(urlStr));
                    return { closed: false };
                };
            });

            await page.fill('#lead-name', 'Rohan Deshmukh');
            await page.fill('#lead-phone', '+919820445566');
            await page.click('#save-lead-btn');

            const progress = page.locator('#queue-session-progress');
            await expect(progress).toContainText('opened this session');

            const nextBtn = page.locator('#open-next-queue-btn');
            await expect(nextBtn).toBeEnabled({ timeout: 10000 });
            if (await nextBtn.isEnabled()) {
                const beforeText = await progress.textContent();
                const beforeMatch = beforeText && beforeText.match(/(\d+)\s+opened this session/);
                const beforeCount = beforeMatch ? Number(beforeMatch[1]) : 0;

                await nextBtn.click();
                await expect(progress).toContainText((beforeCount + 1) + ' opened this session');
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('clears backup reminder and sets clienthub_last_backup_at on Export JSON or Export CSV', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(url + '/index.html', { waitUntil: 'load' });
            await page.waitForFunction(() => Boolean(window.ClientHubLeadStore));

            await page.evaluate(() => {
                localStorage.removeItem('clienthub_last_backup_at');
            });

            await page.fill('#lead-name', 'Ananya Kulkarni');
            await page.fill('#lead-phone', '+919820778899');
            await page.click('#save-lead-btn');

            const banner = page.locator('#backup-reminder-banner');
            await expect(banner).toBeVisible();

            await page.click('#reminder-export-json-btn');
            await expect(banner).toBeHidden();

            const jsonBackupTs = await page.evaluate(() => Number(localStorage.getItem('clienthub_last_backup_at') || 0));
            expect(jsonBackupTs).toBeGreaterThan(0);

            // Reset timestamp and verify Export CSV also sets clienthub_last_backup_at and hides the banner
            await page.evaluate(() => {
                localStorage.removeItem('clienthub_last_backup_at');
            });
            await page.reload({ waitUntil: 'load' });
            await page.waitForFunction(() => Boolean(window.ClientHubLeadStore));

            await expect(banner).toBeVisible();
            await page.click('#reminder-export-csv-btn');
            await expect(banner).toBeHidden();

            const csvBackupTs = await page.evaluate(() => Number(localStorage.getItem('clienthub_last_backup_at') || 0));
            expect(csvBackupTs).toBeGreaterThan(0);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});


