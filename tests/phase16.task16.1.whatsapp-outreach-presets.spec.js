/**
 * ClientHub
 * Phase 16.1 - WhatsApp outreach presets, cadence and reply readiness
 *
 * Guards the scenario packs, Day 0 / Day 3 / Day 7 cadence, context tokens
 * with clean optional fallbacks, live Reply-Readiness / compliance controls,
 * local IndexedDB custom presets + outcome tracking, and the bumped offline
 * cache. See docs/TASK-16.1-WHATSAPP-OUTREACH-PRESETS.md.
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const linkApi = require(path.join(PROJECT_ROOT, 'crm-whatsapp-link.js'));
const presetApi = require(path.join(PROJECT_ROOT, 'crm-whatsapp-presets.js'));

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
    '.mjs': 'text/javascript; charset=utf-8'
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

async function waitForAlpine(page) {
    await page.waitForFunction(() => {
        const el = document.querySelector('#clienthub-lead-panel');
        return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
    }, null, { timeout: 20000 });
}

function wordsText(count, prefix) {
    const words = [];
    for (let i = 0; i < count; i += 1) words.push(i === 0 ? (prefix || 'Word') : `w${i}`);
    return words.join(' ');
}

const EVENT_DAY0 = 'Hi {{name}}, great meeting you at {{event}} today! {{hook}} Happy to stay connected—what are you focusing on most at {{company}} right now?';
const EVENT_DAY3 = 'Hi {{name}}, quick thought after {{event}}—{{proof}}. Happy to share a 2-line breakdown if useful for {{company}}?';
const EVENT_DAY7 = 'Hi {{name}}, last note from my side after {{event}}. If timing is off, no stress at all—should I check back next month?';
const FOUNDER_DAY0 = "Hi {{name}}, noticed what you're building at {{company}} ({{hook}}). We built a lightweight offline tool for founder follow-ups on WhatsApp. Open to swapping notes?";
const FOUNDER_DAY3 = "Hi {{name}}, quick example from a fellow founder: {{proof}}. Worth a 5-min look? Just reply YES and I'll send a short demo.";
const MSME_DAY0 = 'Hi {{name}}, nice connecting regarding {{company}}. We help businesses turn visiting cards into instant WhatsApp follow-ups without manual typing. Want to see how it works?';
const MSME_DAY3 = "Hi {{name}}, sharing a quick result—{{proof}}. Reply YES if you'd like me to share how to set this up for {{company}}.";

test.describe('Phase 16.1 - WhatsApp outreach presets', () => {

    test('ships four pack filters, exact built-in copy, 3-touch stages and preset lookup helpers', () => {
        expect(linkApi.WHATSAPP_OUTREACH_PACKS.map((pack) => pack.id)).toEqual(['event', 'founder', 'msme', 'custom']);
        expect(linkApi.WHATSAPP_OUTREACH_PACKS.map((pack) => pack.label)).toEqual([
            'Event & Expo', 'Founder & SaaS', 'MSME & Local Business', 'Custom'
        ]);

        const byId = (id) => linkApi.getWhatsAppPresetById(id);
        expect(byId('event_day0').template).toBe(EVENT_DAY0);
        expect(byId('event_day3').template).toBe(EVENT_DAY3);
        expect(byId('event_day7').template).toBe(EVENT_DAY7);
        expect(byId('founder_day0').template).toBe(FOUNDER_DAY0);
        expect(byId('founder_day3').template).toBe(FOUNDER_DAY3);
        expect(byId('msme_day0').template).toBe(MSME_DAY0);
        expect(byId('msme_day3').template).toBe(MSME_DAY3);
        expect(byId('INTRO_FOLLOW_UP').pack).toBe('custom');

        const eventPack = linkApi.getWhatsAppPresetsByPack('event');
        expect(eventPack.map((preset) => preset.touchStage)).toEqual(['Day 0', 'Day 3', 'Day 7']);
        for (const packId of ['founder', 'msme']) {
            expect(linkApi.getWhatsAppPresetsByPack(packId).map((preset) => preset.touchStage))
                .toEqual(['Day 0', 'Day 3', 'Day 7']);
        }

        // Custom presets resolve through the same lookup helpers.
        const custom = { id: 'custom_test', label: 'My Follow-Up', pack: 'msme', touchStage: 'Day 3', template: 'Custom {{name}}' };
        expect(linkApi.getWhatsAppPresetById('custom_test', [custom]).template).toBe('Custom {{name}}');
        expect(linkApi.getWhatsAppPresetsByPack('msme', [custom]).map((preset) => preset.id)).toContain('custom_test');
        expect(linkApi.getWhatsAppPresetsByPack('custom', [custom]).map((preset) => preset.id)).toContain('custom_test');

        // Legacy / partial custom presets default cleanly on read.
        const legacy = presetApi.buildCustomPreset({ id: 'legacy_16', label: 'Legacy', template: 'Hi {{Name}}' }, { nowIso: '2026-12-19T00:00:00.000Z' });
        expect(legacy.pack).toBe('custom');
        expect(legacy.touchStage).toBe('Day 0');
        expect(legacy.Source).toBe('custom');
    });

    test('interpolates context tokens and collapses unfilled optional tokens cleanly', () => {
        const lead = { Name: 'Meera Nair', Business: 'Nair Logistics', City: 'Thane' };

        const filled = linkApi.formatWhatsAppOutreachMessage(lead, {
            template: EVENT_DAY0,
            event: 'SaaS Rising Bengaluru',
            hook: 'saw your AI invoice demo'
        });
        expect(filled).toContain('great meeting you at SaaS Rising Bengaluru today! saw your AI invoice demo Happy');
        expect(filled).toContain('focusing on most at Nair Logistics right now?');
        expect(filled).not.toMatch(/\{\{|\s{2,}/);

        const emptyOptional = linkApi.formatWhatsAppOutreachMessage(lead, { template: EVENT_DAY0 });
        expect(emptyOptional).toContain('great meeting you today! Happy to stay connected');
        expect(emptyOptional).not.toContain('{{');
        expect(emptyOptional).not.toMatch(/\s{2,}|\(\s*\)|at\s+today|!\s+[A-Z]?.*\s{2,}/);

        const founderEmpty = linkApi.formatWhatsAppOutreachMessage(lead, { template: FOUNDER_DAY0 });
        expect(founderEmpty).toContain('Nair Logistics. We built a lightweight offline tool');
        expect(founderEmpty).not.toContain('()');
        expect(founderEmpty).not.toContain('{{');

        const proofEmpty = linkApi.formatWhatsAppOutreachMessage(lead, { template: FOUNDER_DAY3, proof: '' });
        expect(proofEmpty).toContain('quick example from a fellow founder.');
        expect(proofEmpty).not.toContain('{{');

        const msmeProof = linkApi.formatWhatsAppOutreachMessage(lead, {
            template: MSME_DAY3,
            proof: 'a 6-person agency booked 11 calls last month'
        });
        expect(msmeProof).toContain('a 6-person agency booked 11 calls last month');
        expect(msmeProof).toContain('Nair Logistics');

        const unresolved = linkApi.formatWhatsAppOutreachMessage(lead, {
            template: 'Hi {{name}} {{unknown}} — {{jobTitle}} for {{company}}.'
        });
        expect(unresolved).not.toContain('{{');
        expect(unresolved).not.toMatch(/\s{2,}|\s+[.—-]\s*$/);

        const url = linkApi.buildWhatsAppChatUrl(
            { Name: 'Meera Nair', Business: 'Nair Logistics', Phone: '+91 98204 77889' },
            { defaultCountryCode: '91', template: EVENT_DAY0, event: '', hook: '', proof: '' }
        );
        expect(url).toContain('https://wa.me/919820477889?text=');
        const decoded = decodeURIComponent(url.split('?text=')[1]);
        expect(decoded).not.toContain('{{');
        expect(decoded).not.toMatch(/\s{2,}|at\s+today/);

        // Existing required-token contract still holds byte for byte.
        expect(linkApi.formatWhatsAppOutreachMessage(
            { Name: 'Karan Kulkarni', Business: 'Kulkarni Works', City: 'Thane' },
            { template: 'Hi {{Name}} from {{Business}} ({{City}})' }
        )).toBe('Hi Karan Kulkarni from Kulkarni Works (Thane)');
    });

    test('evaluates Reply-Readiness badges and soft spam hints', () => {
        expect(linkApi.evaluateWhatsAppReplyReadiness('')).toMatchObject({ wordCount: 0, tone: 'success', label: 'Concise', spamHint: '' });
        expect(linkApi.evaluateWhatsAppReplyReadiness(wordsText(50))).toMatchObject({ wordCount: 50, tone: 'success', label: 'Concise' });
        expect(linkApi.evaluateWhatsAppReplyReadiness(wordsText(51))).toMatchObject({ wordCount: 51, tone: 'warning', label: 'Getting long' });
        expect(linkApi.evaluateWhatsAppReplyReadiness(wordsText(80))).toMatchObject({ wordCount: 80, tone: 'warning', label: 'Getting long' });
        expect(linkApi.evaluateWhatsAppReplyReadiness(wordsText(81))).toMatchObject({ wordCount: 81, tone: 'danger', label: 'Shorten for better replies' });

        for (const phrase of ['just checking in', 'just following up', 'bumping this', '10x']) {
            const result = linkApi.evaluateWhatsAppReplyReadiness(`Hi there, ${phrase} about the demo`);
            expect(result.spamMatches).toContain(phrase);
            expect(result.spamHint).toBeTruthy();
        }
        expect(linkApi.evaluateWhatsAppReplyReadiness('Hi Meera, sharing a quick pricing breakdown.').spamHint).toBe('');

        const readiness = presetApi.buildOutcome({ presetId: 'event_day0', leadId: 'lead_1', eventType: 'opened' }, { nowIso: '2026-12-19T00:00:00.000Z' });
        expect(readiness.ID).toBe('event_day0::lead_1');
        expect(readiness.OpenedAt).toBeTruthy();
        expect(presetApi.buildOutcome({ presetId: 'event_day0', leadId: '' })).toBeNull();
    });

    test('switches packs and touch stages, interpolates the saved lead URL, shows readiness, toggles footers and persists the event default', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 1000 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await page.click('#tab-whatsapp');
            await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();

            // Four compact pack filter pills.
            const packButtons = page.locator('#whatsapp-pack-filters button');
            await expect(packButtons).toHaveCount(4);
            await expect(packButtons).toHaveText(['Event & Expo', 'Founder & SaaS', 'MSME & Local Business', 'Custom']);
            await expect(packButtons.first()).toHaveAttribute('aria-pressed', 'true');

            // Event pack is the default 3-touch cadence.
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(EVENT_DAY0);
            await page.selectOption('#whatsapp-touch-stage', 'Day 3');
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(EVENT_DAY3);
            await expect(page.locator('#whatsapp-preset-select')).toHaveValue('event_day3');
            await page.selectOption('#whatsapp-touch-stage', 'Day 7');
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(EVENT_DAY7);
            await expect(page.locator('#whatsapp-preset-select')).toHaveValue('event_day7');

            // Founder and MSME packs switch their cadence and exact copy.
            await packButtons.filter({ hasText: 'Founder & SaaS' }).click();
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(FOUNDER_DAY0);
            await page.selectOption('#whatsapp-touch-stage', 'Day 3');
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(FOUNDER_DAY3);
            await packButtons.filter({ hasText: 'MSME & Local Business' }).click();
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(MSME_DAY0);
            await page.selectOption('#whatsapp-touch-stage', 'Day 3');
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(MSME_DAY3);

            // Custom keeps the legacy preset available.
            await packButtons.filter({ hasText: 'Custom' }).click();
            await expect(page.locator('#whatsapp-preset-select')).toHaveValue('INTRO_FOLLOW_UP');

            // Back to Event Day 0 with context fields and a real saved lead.
            await packButtons.filter({ hasText: 'Event & Expo' }).click();
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(EVENT_DAY0);
            await page.fill('#whatsapp-event-context', 'SaaS Rising Bengaluru');
            await page.fill('#whatsapp-hook-note', 'saw your AI invoice demo');
            await page.fill('#whatsapp-proof-point', 'a 6-person agency booked 11 calls');
            await expect(page.locator('#whatsapp-template-preview')).toContainText('great meeting you at SaaS Rising Bengaluru today! saw your AI invoice demo');
            await expect(page.locator('#whatsapp-template-preview')).not.toContainText('{{');

            await page.fill('#lead-name', 'Meera Nair');
            await page.fill('#lead-phone', '+91 98204 77889');
            await page.click('#save-lead-btn');
            const waLink = page.locator('[data-whatsapp-lead]').first();
            await expect(waLink).toBeVisible();
            await expect.poll(async () => await waLink.getAttribute('href')).toContain('https://wa.me/919820477889?text=');
            const href = await waLink.getAttribute('href');
            const text = decodeURIComponent(href.split('?text=')[1]);
            expect(text).toContain('great meeting you at SaaS Rising Bengaluru today! saw your AI invoice demo');
            expect(text).not.toContain('{{');
            expect(text).not.toMatch(/\s{2,}/);

            // Timing chip is visible beside the live word badge.
            await expect(page.locator('#whatsapp-timing-hint')).toBeVisible();
            await expect(page.locator('#whatsapp-timing-hint')).toContainText('Best B2B windows: within 2 hrs of meeting, or Tue-Thu 10-12 / 2-4 PM.');

            // Word badge: green <= 50, amber 51-80, red > 80.
            await page.fill('#whatsapp-message-template', wordsText(50));
            await expect(page.locator('#whatsapp-word-count')).toHaveText('50 words');
            await expect(page.locator('#whatsapp-word-count')).toHaveClass(/ch-pill--success/);
            await expect(page.locator('#whatsapp-reply-readiness')).toHaveText('Concise');
            await page.fill('#whatsapp-message-template', wordsText(51));
            await expect(page.locator('#whatsapp-word-count')).toHaveText('51 words');
            await expect(page.locator('#whatsapp-word-count')).toHaveClass(/ch-pill--warning/);
            await expect(page.locator('#whatsapp-reply-readiness')).toHaveText('Getting long');
            await page.fill('#whatsapp-message-template', wordsText(81));
            await expect(page.locator('#whatsapp-word-count')).toHaveText('81 words');
            await expect(page.locator('#whatsapp-word-count')).toHaveClass(/ch-pill--danger/);
            await expect(page.locator('#whatsapp-reply-readiness')).toHaveText('Shorten for better replies');

            // Non-blocking spam hint appears only for anti-patterns.
            await page.fill('#whatsapp-message-template', 'Hi Meera, just checking in and bumping this 10x');
            await expect(page.locator('#whatsapp-spam-hint')).toBeVisible();
            await expect(page.locator('#whatsapp-spam-hint')).toContainText('lead with value');
            await page.fill('#whatsapp-message-template', 'Hi {{name}}, sharing a quick pricing breakdown.');
            await expect(page.locator('#whatsapp-spam-hint')).toBeHidden();

            // Footer toggles append and remove exact compliance copy.
            const template = page.locator('#whatsapp-message-template');
            await template.fill('Hi {{name}}');
            await page.click('#whatsapp-reply-cta-toggle');
            await expect(template).toHaveValue('Hi {{name}} Just reply YES if relevant.');
            await expect(page.locator('#whatsapp-reply-cta-toggle')).toHaveAttribute('aria-pressed', 'true');
            await page.click('#whatsapp-optout-toggle');
            await expect(template).toHaveValue("Hi {{name}} Just reply YES if relevant. Not relevant? Reply STOP and I won't follow up.");
            await expect(page.locator('#whatsapp-optout-toggle')).toHaveAttribute('aria-pressed', 'true');
            await page.click('#whatsapp-reply-cta-toggle');
            await expect(template).toHaveValue("Hi {{name}} Not relevant? Reply STOP and I won't follow up.");
            await expect(page.locator('#whatsapp-reply-cta-toggle')).toHaveAttribute('aria-pressed', 'false');

            // Sticky event default survives reload; empty optional tokens still collapse cleanly.
            await page.reload({ waitUntil: 'load' });
            await waitForAlpine(page);
            await page.click('#tab-whatsapp');
            await expect(page.locator('#whatsapp-event-context')).toHaveValue('SaaS Rising Bengaluru');
            await expect(page.locator('#whatsapp-message-template')).toHaveValue(EVENT_DAY0);
            await expect(page.locator('#whatsapp-event-context')).toHaveValue('SaaS Rising Bengaluru');
            await page.fill('#whatsapp-event-context', '');
            await page.fill('#whatsapp-hook-note', '');
            await page.fill('#whatsapp-proof-point', '');
            await expect(page.locator('#whatsapp-template-preview')).not.toContainText('{{');
            const fallbackPreview = await page.locator('#whatsapp-template-preview').textContent();
            expect(fallbackPreview).not.toMatch(/\s{2,}|at\s+today|\(\s*\)/);
            await expect(page.locator('[data-whatsapp-lead]').first()).toBeVisible();
            const fallbackHref = await page.locator('[data-whatsapp-lead]').first().getAttribute('href');
            const fallbackText = decodeURIComponent(fallbackHref.split('?text=')[1]);
            expect(fallbackText).not.toContain('{{');
            expect(fallbackText).not.toMatch(/\s{2,}|at\s+today/);

            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('saves custom presets with pack and touch stage to IndexedDB and reloads them', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 1000 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await page.click('#tab-whatsapp');

            await page.fill('#whatsapp-message-template', 'Hi {{name}}, custom Bengaluru meetup note for {{company}}.');
            await page.fill('#whatsapp-custom-preset-name', 'Bengaluru Meetup Follow-Up');
            await page.selectOption('#whatsapp-custom-preset-pack', 'custom');
            await page.selectOption('#whatsapp-custom-preset-stage', 'Day 7');
            await page.click('#whatsapp-save-custom-preset');
            await expect(page.locator('#whatsapp-preset-notice')).toContainText('Saved "Bengaluru Meetup Follow-Up" to Day 7.');
            await expect(page.locator('#whatsapp-preset-select')).toHaveValue(/^custom_/);

            const stored = await page.evaluate(() => window.ClientHubWhatsAppPresets.listCustomPresets());
            expect(stored).toHaveLength(1);
            expect(stored[0].label).toBe('Bengaluru Meetup Follow-Up');
            expect(stored[0].pack).toBe('custom');
            expect(stored[0].touchStage).toBe('Day 7');
            expect(stored[0].template).toBe('Hi {{name}}, custom Bengaluru meetup note for {{company}}.');

            // Save a second preset into a built-in pack; it surfaces in that pack too.
            await page.fill('#whatsapp-message-template', 'Hi {{name}}, founder-specific follow-up for {{company}}.');
            await page.fill('#whatsapp-custom-preset-name', 'Founder Custom Note');
            await page.selectOption('#whatsapp-custom-preset-pack', 'founder');
            await page.selectOption('#whatsapp-custom-preset-stage', 'Day 3');
            await page.click('#whatsapp-save-custom-preset');
            await expect(page.locator('#whatsapp-preset-notice')).toContainText('Founder Custom Note');
            await expect(page.locator('#whatsapp-preset-select')).toHaveValue(/^custom_/);
            const afterSecond = await page.evaluate(() => window.ClientHubWhatsAppPresets.listCustomPresets());
            expect(afterSecond).toHaveLength(2);
            expect(afterSecond.find((item) => item.label === 'Founder Custom Note').pack).toBe('founder');

            await page.reload({ waitUntil: 'load' });
            await waitForAlpine(page);
            await page.click('#tab-whatsapp');
            await page.locator('#whatsapp-pack-filters button').filter({ hasText: 'Custom' }).click();
            const options = await page.locator('#whatsapp-preset-select option').allTextContents();
            expect(options).toContain('Day 7 · Bengaluru Meetup Follow-Up');
            expect(options).toContain('Day 3 · Founder Custom Note');
            await page.selectOption('#whatsapp-preset-select', { label: 'Day 7 · Bengaluru Meetup Follow-Up' });
            await expect(page.locator('#whatsapp-message-template')).toHaveValue('Hi {{name}}, custom Bengaluru meetup note for {{company}}.');
            await expect(page.locator('#whatsapp-touch-stage')).toHaveValue('Day 7');

            await page.locator('#whatsapp-pack-filters button').filter({ hasText: 'Founder & SaaS' }).click();
            const founderOptions = await page.locator('#whatsapp-preset-select option').allTextContents();
            expect(founderOptions).toContain('Day 3 · Founder Custom Note');

            // Delete the selected custom preset and confirm IndexedDB drops it.
            await page.locator('#whatsapp-pack-filters button').filter({ hasText: 'Custom' }).click();
            await page.selectOption('#whatsapp-preset-select', { label: 'Day 7 · Bengaluru Meetup Follow-Up' });
            await page.click('#whatsapp-delete-custom-preset');
            await expect(page.locator('#whatsapp-preset-notice')).toContainText('Deleted "Bengaluru Meetup Follow-Up"');
            const remaining = await page.evaluate(() => window.ClientHubWhatsAppPresets.listCustomPresets());
            expect(remaining.map((item) => item.label)).toEqual(['Founder Custom Note']);
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('records opened, replied and meeting outcomes per preset and shows the performance readout after reload', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 1000 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await page.evaluate(async () => {
                for (const existing of await window.ClientHubLeadStore.listLeads()) {
                    await window.ClientHubLeadStore.deleteLead(existing.ID);
                }
                const leads = [
                    { ID: 'lead_wa_o1', Name: 'Meera Nair', Business: 'Nair Logistics', Phone: '+91 98204 77889', City: 'Thane', Status: 'NEW' },
                    { ID: 'lead_wa_o2', Name: 'Kabir Rao', Business: 'Rao Textiles', Phone: '+91 98204 77890', City: 'Pune', Status: 'NEW' }
                ];
                for (const lead of leads) await window.ClientHubLeadStore.saveLead(lead);
                await window.ClientHubWhatsAppPresets.clearOutcomes();
                const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                await data.refreshSavedLeads();
                await data.loadWhatsAppPresets();
                window.open = () => ({ closed: false });
            });

            await page.click('#tab-whatsapp');
            await expect(page.locator('#queue-eligible-count')).toHaveText('2');
            await expect(page.locator('#whatsapp-preset-performance-text')).toHaveText('Opened: 0 • Replied: 0 (0%) • Meetings: 0');

            await page.click('#open-next-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('1 opened this session');
            await expect(page.locator('#whatsapp-preset-performance-text')).toHaveText('Opened: 1 • Replied: 0 (0%) • Meetings: 0');
            await expect(page.locator('#whatsapp-contacted-list')).toBeVisible();
            const firstLeadId = await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                return data.queuedContactedIds[0];
            });
            await expect(page.locator(`[data-wa-contacted="${firstLeadId}"]`)).toHaveCount(1);

            await page.click(`[data-wa-replied="${firstLeadId}"]`);
            await expect(page.locator('#whatsapp-preset-performance-text')).toHaveText('Opened: 1 • Replied: 1 (100%) • Meetings: 0');
            await expect(page.locator(`[data-wa-replied="${firstLeadId}"]`)).toContainText('Replied ✓');
            await page.click(`[data-wa-won="${firstLeadId}"]`);
            await expect(page.locator('#whatsapp-preset-performance-text')).toHaveText('Opened: 1 • Replied: 1 (100%) • Meetings: 1');
            await expect(page.locator(`[data-wa-won="${firstLeadId}"]`)).toContainText('Meeting ✓');

            // Add five more opened outcomes, two replied, to reach Opened 6 / Replied 3 / Meetings 1.
            await page.evaluate(async (firstId) => {
                const api = window.ClientHubWhatsAppPresets;
                const presetId = 'event_day0';
                const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                const others = ['lead_wa_o1', 'lead_wa_o2', 'lead_wa_o3', 'lead_wa_o4', 'lead_wa_o5', 'lead_wa_o6']
                    .filter((id) => id !== firstId);
                let index = 0;
                for (const leadId of others) {
                    await api.recordOutcome({ presetId, leadId, eventType: 'opened' });
                    if (index < 2) await api.recordOutcome({ presetId, leadId, eventType: 'replied' });
                    index += 1;
                }
                await data.loadWhatsAppPresets();
                data.selectedWhatsAppPack = 'event';
                data.selectedWhatsAppPreset = presetId;
                data.applyWhatsAppPreset(presetId);
            }, firstLeadId);
            await expect(page.locator('#whatsapp-preset-performance-text')).toHaveText('Opened: 6 • Replied: 3 (50%) • Meetings: 1');

            // Per-preset cards do not mix stats.
            await page.locator('#whatsapp-pack-filters button').filter({ hasText: 'Founder & SaaS' }).click();
            await expect(page.locator('#whatsapp-preset-performance-text')).toHaveText('Opened: 0 • Replied: 0 (0%) • Meetings: 0');
            await page.locator('#whatsapp-pack-filters button').filter({ hasText: 'Event & Expo' }).click();
            await expect(page.locator('#whatsapp-preset-performance-text')).toHaveText('Opened: 6 • Replied: 3 (50%) • Meetings: 1');

            // Reopen the default preset card after reload: IndexedDB outcomes survive.
            await page.reload({ waitUntil: 'load' });
            await waitForAlpine(page);
            await page.click('#tab-whatsapp');
            await expect(page.locator('#whatsapp-preset-select')).toHaveValue('event_day0');
            await expect(page.locator('#whatsapp-preset-performance-text')).toHaveText('Opened: 6 • Replied: 3 (50%) • Meetings: 1');
            const outcomes = await page.evaluate(() => window.ClientHubWhatsAppPresets.listOutcomes());
            expect(outcomes).toHaveLength(6);
            expect(outcomes.filter((item) => item.RepliedAt)).toHaveLength(3);
            expect(outcomes.filter((item) => item.WonAt)).toHaveLength(1);
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps 44 px targets and zero overflow for the new WhatsApp controls at 320 and 390 px', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const viewport of [{ width: 320, height: 720 }, { width: 390, height: 844 }]) {
                const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
                const page = await context.newPage();
                try {
                    await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                    await waitForAlpine(page);
                    await page.evaluate(async () => {
                        await window.ClientHubLeadStore.saveLead({
                            ID: 'lead_wa_m1', Name: 'Meera Nair', Business: 'Nair Logistics',
                            Phone: '+91 98204 77889', City: 'Thane', Status: 'NEW'
                        });
                        await window.ClientHubWhatsAppPresets.recordOutcome({
                            presetId: 'event_day0', leadId: 'lead_wa_m1', leadName: 'Meera Nair', eventType: 'opened'
                        });
                        const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                        await data.refreshSavedLeads();
                        await data.loadWhatsAppPresets();
                        data.queuedContactedIds = ['lead_wa_m1'];
                    });
                    await page.click('#tab-whatsapp');
                    await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();
                    for (const sel of ['#whatsapp-pack-filters', '#whatsapp-touch-stage', '#whatsapp-event-context',
                        '#whatsapp-hook-note', '#whatsapp-proof-point', '#whatsapp-reply-cta-toggle',
                        '#whatsapp-optout-toggle', '#whatsapp-save-custom-preset', '#whatsapp-contacted-list']) {
                        await expect(page.locator(sel), `${sel} must be visible at ${viewport.width}px`).toBeVisible();
                    }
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
                        const oldChips = [...document.querySelectorAll('#tab-panel-whatsapp .ch-tap.font-mono')];
                        return {
                            failures,
                            oldChipCount: oldChips.length,
                            overflow: document.documentElement.scrollWidth > window.innerWidth,
                            checkedRows: document.querySelectorAll('#tab-panel-whatsapp .ch-check').length
                        };
                    });
                    expect(layout.overflow).toBe(false);
                    expect(layout.failures).toEqual([]);
                    expect(layout.oldChipCount).toBe(5);
                    expect(layout.checkedRows).toBe(2);
                } finally {
                    await context.close();
                }
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('ships the new local script and token helpers under clienthub-v35-cache', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const css = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        expect(html).not.toContain('<style');
        expect(html).not.toMatch(/(?:href|src)="(?:https?:)?\/\//);
        expect(html).toContain('<script src="crm-whatsapp-presets.js"></script>');
        expect(html).toContain('<script src="crm-whatsapp-link.js"></script>');

        for (const id of ['whatsapp-pack-filters', 'whatsapp-touch-stage', 'whatsapp-event-context',
            'whatsapp-hook-note', 'whatsapp-proof-point', 'whatsapp-word-count', 'whatsapp-reply-readiness',
            'whatsapp-spam-hint', 'whatsapp-timing-hint', 'whatsapp-reply-cta-toggle', 'whatsapp-optout-toggle',
            'whatsapp-preset-performance-text', 'whatsapp-save-custom-preset', 'whatsapp-contacted-list']) {
            expect(html).toContain(`id="${id}"`);
        }
        expect((html.match(/class="ch-tap ch-action ch-action--chip font-mono"/g) || []).length).toBe(1);
        expect((html.match(/class="ch-tap ch-action ch-action--chip font-mono"/g) || []).length * 5).toBe(5);
        expect(css).toContain('accent-color: var(--ch-accent-ink);');

        for (const cls of ['ch-wa-context', 'ch-wa-readiness', 'ch-wa-timing', 'ch-wa-performance',
            'ch-wa-custom', 'ch-wa-contacted', 'ch-wa-contacted__head', 'ch-wa-contacted-row',
            'ch-wa-contacted-row__actions']) {
            expect(css).toMatch(new RegExp(`^\\.${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[\\{:,]`, 'm'));
        }

        expect(sw).toContain("const CACHE_NAME = 'clienthub-v35-cache';");
        expect(sw).not.toContain('clienthub-v32-cache');
        expect(sw).toContain('"./crm-whatsapp-presets.js"');
        expect(sw).toContain('"./crm-whatsapp-link.js"');
    });
});
