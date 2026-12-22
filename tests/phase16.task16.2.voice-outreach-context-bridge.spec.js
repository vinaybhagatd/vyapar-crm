/**
 * ClientHub
 * Phase 16.2 - Voice Capture to WhatsApp outreach context bridge
 *
 * Guards the labelled speech parser, capture-to-composer wiring (company, role,
 * sticky event, hook, proof), legacy name/phone parsing, Reset Lead isolation,
 * 44 px compact composer targets and the bumped offline cache.
 * See docs/TASK-16.2-VOICE-OUTREACH-CONTEXT-BRIDGE.md.
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm'
};

function startStaticServer(rootDir) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            const relPath = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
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

async function waitForVoiceAndAlpine(page) {
    await page.waitForFunction(() => {
        const el = document.querySelector('#clienthub-lead-panel');
        return Boolean(window.ClientHubVoice && window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
    }, null, { timeout: 20000 });
}

async function mockVoiceResult(page, transcript) {
    await page.evaluate((text) => {
        window.ClientHubVoice.isSupported = () => true;
        window.ClientHubVoice.start = (opts) => {
            if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('listening');
            const parsed = window.ClientHubVoice.parse(text);
            if (opts && typeof opts.onResult === 'function') opts.onResult(parsed);
            if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('idle');
            return { stop: () => {} };
        };
    }, transcript);
}

const FULL_TRANSCRIPT = 'Meera Nair WhatsApp nine eight two zero four seven seven eight eight nine, '
    + 'company Nair Logistics, role Founder, event SaaS Rising Bengaluru, '
    + 'hook AI invoice automation, proof a six person agency booked eleven calls.';

test.describe('Phase 16.2 - Voice Capture outreach context bridge', () => {

    test('parses labelled outreach context, caps values and preserves legacy name/phone parsing', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForVoiceAndAlpine(page);

            const results = await page.evaluate(() => {
                const parse = window.ClientHubVoice.parse;
                return {
                    full: parse('Meera Nair WhatsApp nine eight two zero four seven seven eight eight nine, company Nair Logistics, role Founder, event SaaS Rising Bengaluru, hook AI invoice automation, proof a six person agency booked eleven calls.'),
                    reordered: parse('Kabir Rao WhatsApp 9820477890 hook AI invoices proof eleven meetings event SaaS Rising role Ops Head company Rao Textiles'),
                    trailingFiller: parse('Meera Nair company Nair Logistics WhatsApp 9820477889'),
                    legacy: parse('Rohan Rohan WhatsApp nine eight two zero four four'),
                    empty: parse(''),
                    capped: parse('Meera Nair WhatsApp 9820477889 company ' + 'A'.repeat(240))
                };
            });

            expect(results.full).toMatchObject({
                name: 'Meera Nair',
                whatsapp: '9820477889',
                company: 'Nair Logistics',
                jobTitle: 'Founder',
                event: 'SaaS Rising Bengaluru',
                hook: 'AI invoice automation',
                proof: 'a six person agency booked eleven calls'
            });
            expect(results.reordered).toMatchObject({
                name: 'Kabir Rao',
                whatsapp: '9820477890',
                company: 'Rao Textiles',
                jobTitle: 'Ops Head',
                event: 'SaaS Rising',
                hook: 'AI invoices',
                proof: 'eleven meetings'
            });
            expect(results.trailingFiller.company).toBe('Nair Logistics');
            expect(results.trailingFiller.name).toBe('Meera Nair');

            expect(results.legacy).toMatchObject({
                name: 'Rohan',
                whatsapp: '982044',
                company: '',
                jobTitle: '',
                event: '',
                hook: '',
                proof: ''
            });
            expect(results.empty).toMatchObject({
                name: '', whatsapp: '', company: '', jobTitle: '', event: '', hook: '', proof: '', rawTranscript: ''
            });
            expect(results.capped.company.length).toBe(160);
            expect(results.capped.company).toBe('A'.repeat(160));
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('applies mocked voice output to lead fields, sticky composer context, preview and saved-lead wa.me URL', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForVoiceAndAlpine(page);

            await mockVoiceResult(page, FULL_TRANSCRIPT);
            await expect(page.locator('#voice-capture-hint')).toBeVisible();
            await expect(page.locator('#voice-capture-hint')).toContainText('role, event, hook or proof');

            await page.click('#voice-capture-btn');

            await expect(page.locator('#voice-capture-status')).toContainText('Captured: Meera Nair | 9820477889 + company, role, event, hook, proof');
            await expect(page.locator('#lead-name')).toHaveValue('Meera Nair');
            await expect(page.locator('#lead-phone')).toHaveValue('9820477889');
            await expect(page.locator('#lead-company')).toHaveValue('Nair Logistics');

            await page.click('#tab-whatsapp');
            await expect(page.locator('#whatsapp-event-context')).toHaveValue('SaaS Rising Bengaluru');
            await expect(page.locator('#whatsapp-job-title')).toHaveValue('Founder');
            await expect(page.locator('#whatsapp-hook-note')).toHaveValue('AI invoice automation');
            await expect(page.locator('#whatsapp-proof-point')).toHaveValue('a six person agency booked eleven calls');
            expect(await page.evaluate(() => localStorage.getItem('clienthub_whatsapp_event_context'))).toBe('SaaS Rising Bengaluru');

            // Default Event & Expo Day 0 template resolves the captured context cleanly.
            await expect(page.locator('#whatsapp-template-preview')).toContainText('great meeting you at SaaS Rising Bengaluru today! AI invoice automation');
            await expect(page.locator('#whatsapp-template-preview')).toContainText('at Nair Logistics right now?');
            await expect(page.locator('#whatsapp-template-preview')).not.toContainText('{{');
            const previewText = await page.locator('#whatsapp-template-preview').textContent();
            expect(previewText).not.toMatch(/\s{2,}/);

            // Role token resolves in the composer preview too.
            await page.fill('#whatsapp-message-template', 'Hi {{name}} from {{company}} — {{jobTitle}} at {{event}}. {{hook}} | {{proof}}');
            await expect(page.locator('#whatsapp-template-preview')).toHaveText(
                'Hi Meera Nair from Nair Logistics — Founder at SaaS Rising Bengaluru. AI invoice automation | a six person agency booked eleven calls'
            );

            // Save the lead and verify the generated wa.me URL carries all spoken context.
            await page.click('#save-lead-btn');
            await expect(page.locator('#save-notice')).toContainText('Saved lead "Meera Nair"');
            await page.click('#tab-crm');
            const waLink = page.locator('[data-whatsapp-lead]').first();
            await expect(waLink).toBeVisible();
            const href = await waLink.getAttribute('href');
            expect(href).toContain('https://wa.me/919820477889?text=');
            const decoded = decodeURIComponent(href.split('?text=')[1]);
            expect(decoded).toBe('Hi Meera Nair from Nair Logistics — Founder at SaaS Rising Bengaluru. AI invoice automation | a six person agency booked eleven calls');
            expect(decoded).not.toContain('{{');
            expect(decoded).not.toMatch(/\s{2,}/);

            // Sticky event default survives reload.
            await page.reload({ waitUntil: 'load' });
            await waitForVoiceAndAlpine(page);
            await page.click('#tab-whatsapp');
            await expect(page.locator('#whatsapp-event-context')).toHaveValue('SaaS Rising Bengaluru');
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('a later voice result without context keeps existing composer context intact', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForVoiceAndAlpine(page);

            await page.click('#tab-whatsapp');
            await page.fill('#whatsapp-event-context', 'Founder Meetup Mumbai');
            await page.fill('#whatsapp-job-title', 'Co-Founder');
            await page.fill('#whatsapp-hook-note', 'saw your pricing page');
            await page.fill('#whatsapp-proof-point', 'fourteen demos in one week');

            await page.click('#tab-capture');
            await mockVoiceResult(page, 'Rohan Deshmukh WhatsApp nine eight two zero four four five five six six');
            await page.click('#voice-capture-btn');

            await expect(page.locator('#voice-capture-status')).toHaveText('Captured: Rohan Deshmukh | 9820445566');
            await expect(page.locator('#lead-name')).toHaveValue('Rohan Deshmukh');
            await expect(page.locator('#lead-phone')).toHaveValue('9820445566');

            await page.click('#tab-whatsapp');
            await expect(page.locator('#whatsapp-event-context')).toHaveValue('Founder Meetup Mumbai');
            await expect(page.locator('#whatsapp-job-title')).toHaveValue('Co-Founder');
            await expect(page.locator('#whatsapp-hook-note')).toHaveValue('saw your pricing page');
            await expect(page.locator('#whatsapp-proof-point')).toHaveValue('fourteen demos in one week');
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps 44 px targets, zero overflow and composer context across Reset Lead at 320 and 390 px', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const viewport of [{ width: 320, height: 720 }, { width: 390, height: 844 }]) {
                const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
                const page = await context.newPage();
                try {
                    await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                    await waitForVoiceAndAlpine(page);

                    await page.fill('#lead-name', 'Meera Nair');
                    await page.fill('#lead-phone', '9820477889');
                    await page.fill('#lead-company', 'Nair Logistics');
                    await page.evaluate(() => {
                        const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                        data.whatsappEventContext = 'SaaS Rising Bengaluru';
                        data.rememberWhatsAppEventContext();
                    });
                    await page.click('#reset-lead-btn');
                    await expect(page.locator('#lead-name')).toHaveValue('');
                    await expect(page.locator('#lead-phone')).toHaveValue('');
                    await expect(page.locator('#lead-company')).toHaveValue('');

                    await page.click('#tab-whatsapp');
                    await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();
                    await expect(page.locator('#whatsapp-event-context')).toHaveValue('SaaS Rising Bengaluru');
                    await expect(page.locator('#whatsapp-job-title')).toBeVisible();

                    const layout = await page.evaluate(() => {
                        const scope = document.querySelector('#tab-panel-whatsapp');
                        const failures = [];
                        const controls = [...scope.querySelectorAll('button, a, input, select, textarea')]
                            .filter((el) => !el.classList.contains('sr-only'))
                            .filter((el) => !(el.matches('input[type="checkbox"]') && el.closest('label.ch-check')));
                        for (const el of controls) {
                            const cs = getComputedStyle(el);
                            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                            const r = el.getBoundingClientRect();
                            if (r.width === 0 || r.height === 0) continue;
                            if (r.width < 44 || r.height < 44) {
                                failures.push(`${el.id || el.getAttribute('data-wa-replied') || el.getAttribute('data-wa-won') || el.textContent.trim().slice(0, 20)}:${Math.round(r.width)}x${Math.round(r.height)}`);
                            }
                        }
                        return {
                            failures,
                            overflow: document.documentElement.scrollWidth > window.innerWidth,
                            jobTitleHeight: document.querySelector('#whatsapp-job-title').getBoundingClientRect().height,
                            chips: scope.querySelectorAll('.ch-tap.font-mono').length,
                            checks: scope.querySelectorAll('.ch-check').length
                        };
                    });
                    expect(layout.overflow).toBe(false);
                    expect(layout.failures).toEqual([]);
                    expect(layout.jobTitleHeight).toBeGreaterThanOrEqual(44);
                    expect(layout.chips).toBe(5);
                    expect(layout.checks).toBe(2);
                } finally {
                    await context.close();
                }
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('ships the parser, job title field and bumped offline cache', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const voice = fs.readFileSync(path.join(PROJECT_ROOT, 'voice-capture.js'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        expect(html).not.toContain('<style');
        expect(html).not.toMatch(/(?:href|src)="(?:https?:)?\/\//);
        expect(html).toContain('id="whatsapp-job-title"');
        expect(html).toContain('id="voice-capture-hint"');
        expect(html).toContain("from './voice-capture.js'");
        expect(html).toContain('whatsappJobTitle:');
        expect(html).toContain('this.whatsappJobTitle = parsed.jobTitle');
        expect((html.match(/class="ch-tap ch-action ch-action--chip font-mono"/g) || []).length).toBe(1);
        expect((html.match(/class="ch-check /g) || []).length).toBe(2);

        expect(voice).toContain('export function parseVoiceOutreachContext');
        expect(voice).toContain('export function parseVoiceLeadTranscript');
        expect(voice).toContain('const CONTEXT_VALUE_MAX_LENGTH = 160;');
        expect(voice).toContain('jobTitle: context.jobTitle');

        expect(sw).toContain("const CACHE_NAME = 'clienthub-v36-cache';");
        expect(sw).not.toContain('clienthub-v33-cache');
        expect(sw).toContain('"./voice-capture.js"');
        expect(sw).toContain('"./crm-whatsapp-presets.js"');
    });
});
