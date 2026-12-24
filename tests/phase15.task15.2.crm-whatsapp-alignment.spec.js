/**
 * ClientHub
 * Phase 15.2 - CRM / WhatsApp design-system alignment
 *
 * Guard for the Task 15.2 token migration of the CRM and WhatsApp panels:
 *   - no legacy slate / amber / emerald / rose / white palette classes remain
 *   - Google Reviews, saved leads, counters and WhatsApp panels render flat
 *     token surfaces, semantic ink and neutral stat/list/action tiles
 *   - import, filter, delete, Google Reviews add and WhatsApp queue / token
 *     flows still work with every DOM id intact
 *   - 320 / 390 px controls keep 44 px targets and zero horizontal overflow
 *   - desktop fine-pointer .ch-btn actions stay 36 px
 *   - the shell ships local-only under the bumped offline cache
 *
 * See docs/TASK-15.2-CRM-WHATSAPP-ALIGNMENT.md.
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
            const relPath = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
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

async function seedCrmAndWhatsApp(page) {
    await page.evaluate(async () => {
        const leads = [
            {
                ID: 'lead_t152_a',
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
                ID: 'lead_t152_b',
                Name: 'Kabir Rao',
                Business: 'Rao Textiles',
                Phone: '+91 98204 77890',
                Email: 'kabir@raotextiles.in',
                City: 'Pune',
                Niche: 'Textiles',
                Status: 'CONTACTED',
                FollowUpDate: '2026-12-19'
            }
        ];
        for (const lead of leads) {
            await window.ClientHubLeadStore.saveLead(lead);
        }
        const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
        if (typeof data.refreshSavedLeads === 'function') {
            await data.refreshSavedLeads();
        }
        if (!Array.isArray(data.savedLeads) || data.savedLeads.length < 2) {
            data.savedLeads = leads;
        }
        data.googleReviewsConfig.businessName = 'Nair Logistics';
        data.googleReviewsConfig.placeId = 'ChIJT152Place';
        data.saveGoogleReviewsConfig();
        data.googleReviewDraft.author = 'Asha Kapoor';
        data.googleReviewDraft.text = 'Excellent follow-up and clear pricing.';
        data.googleReviewDraft.rating = 5;
        data.addGoogleReview();
        data.savedLeadsSearchQuery = 'Meera';
        data.queuedContactedIds = ['lead_t152_a'];
    });
    await expect(page.locator('#saved-leads-list')).toContainText('Meera Nair');
    await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(1);
}

const LEGACY_PALETTE_RGB = new Set([
    // Legacy light-theme surfaces/ink that the restored dark palette no longer uses.
    // Authorized DR-1 dark slate, amber and indigo tokens are intentionally not
    // treated as legacy values here (see docs/CLIENTHUB-DARK-THEME-RESTORATION.md).
    'rgb(248, 250, 252)', 'rgb(226, 232, 240)',
    // amber-50 .. amber-200, amber-700 .. amber-950
    'rgb(255, 251, 235)', 'rgb(254, 243, 199)', 'rgb(253, 230, 138)',
    'rgb(217, 119, 6)', 'rgb(180, 83, 9)', 'rgb(146, 64, 14)', 'rgb(69, 26, 3)',
    // emerald-50 .. emerald-900
    'rgb(236, 253, 245)', 'rgb(209, 250, 229)', 'rgb(167, 243, 208)', 'rgb(110, 231, 183)',
    'rgb(16, 185, 129)', 'rgb(5, 150, 105)', 'rgb(4, 120, 87)', 'rgb(6, 95, 70)', 'rgb(6, 78, 59)',
    // rose-50 .. rose-900
    'rgb(255, 241, 242)', 'rgb(255, 228, 230)', 'rgb(254, 205, 211)', 'rgb(253, 164, 175)',
    'rgb(251, 113, 133)', 'rgb(244, 63, 94)', 'rgb(225, 29, 72)', 'rgb(190, 18, 60)', 'rgb(159, 18, 57)'
]);

const LEGACY_CLASS_PATTERN = /^(?:(?:hover|focus|focus-visible|focus-within|active|disabled|file|sm|md|lg|xl):)*(?:bg|text|border|divide|ring|from|via|to)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d+)?(?:\/\d+)?$/;

async function measurePanelControls(page, panelSelector) {
    return page.evaluate((scopeSel) => {
        const scope = document.querySelector(scopeSel);
        if (!scope) return { missingScope: true };
        const isVisible = (el) => {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        };
        const labelFor = (el) => {
            if (el.id) {
                const explicit = document.querySelector(`label[for="${el.id}"]`);
                if (explicit) return explicit;
            }
            return el.closest('label');
        };
        const describe = (el) => {
            const r = el.getBoundingClientRect();
            return {
                tag: el.tagName.toLowerCase(),
                id: el.id || '',
                type: el.type || '',
                text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 32),
                width: Math.round(r.width),
                height: Math.round(r.height)
            };
        };
        const elements = [...scope.querySelectorAll('button, a, input, select, textarea')]
            .filter((el) => isVisible(el) && !el.classList.contains('sr-only'));
        const failures = [];
        const checkRows = [];
        for (const el of elements) {
            const box = describe(el);
            if (el.tagName === 'INPUT' && el.type === 'checkbox') {
                const label = labelFor(el);
                const labelRect = label ? label.getBoundingClientRect() : null;
                const row = {
                    id: el.id,
                    inputWidth: box.width,
                    inputHeight: box.height,
                    labelWidth: labelRect ? Math.round(labelRect.width) : 0,
                    labelHeight: labelRect ? Math.round(labelRect.height) : 0
                };
                checkRows.push(row);
                if (box.width < 18 || box.height < 18 || !labelRect ||
                    row.labelWidth < 44 || row.labelHeight < 44) {
                    failures.push(Object.assign({ reason: 'checkbox-row-too-small' }, box, row));
                }
                continue;
            }
            if (box.width < 44 || box.height < 44) {
                failures.push(Object.assign({ reason: 'target-too-small' }, box));
            }
        }
        return {
            missingScope: false,
            count: elements.length,
            failures,
            checkRows,
            overflow: document.documentElement.scrollWidth > window.innerWidth
        };
    }, panelSelector);
}

test.describe('Phase 15.2 - CRM / WhatsApp design-system alignment', () => {

    test('ships token-only CRM and WhatsApp markup under the bumped offline cache', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const css = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        expect(html).not.toContain('<style');
        const afterClose = html.slice(html.indexOf('</html>') + '</html>'.length).trim();
        expect(afterClose).toBe('');
        expect(html).not.toMatch(/(?:href|src)="(?:https?:)?\/\//);

        const tailwindAt = html.indexOf('href="vendor/tailwind.css"');
        const tokensAt = html.indexOf('href="src/styles/tokens.css"');
        expect(tailwindAt).toBeGreaterThan(-1);
        expect(tokensAt).toBeGreaterThan(tailwindAt);

        const crmStart = html.indexOf('id="tab-panel-crm"');
        const mainEnd = html.indexOf('</main>', crmStart);
        expect(crmStart).toBeGreaterThan(-1);
        expect(mainEnd).toBeGreaterThan(crmStart);
        const panelMarkup = html.slice(crmStart, mainEnd);

        const legacyClassHits = [];
        for (const attr of panelMarkup.matchAll(/class="([^"]*)"/g)) {
            for (const cls of attr[1].split(/\s+/)) {
                if (cls && LEGACY_CLASS_PATTERN.test(cls)) legacyClassHits.push(cls);
            }
        }
        expect([...new Set(legacyClassHits)]).toEqual([]);

        // Token components are applied to the migrated panels.
        expect(panelMarkup).toContain('id="tab-panel-crm"');
        expect(panelMarkup).toContain('space-y-3');
        expect(panelMarkup).toContain('id="google-reviews-panel" class="ch-panel space-y-3"');
        expect(panelMarkup).toContain('id="google-reviews-list" class="ch-list"');
        expect(panelMarkup).toContain('id="saved-leads-list" class="ch-list"');
        expect(panelMarkup).toContain('id="crm-summary-counters"');
        expect((panelMarkup.match(/class="ch-stat(?: |")/g) || []).length).toBe(8);
        expect(panelMarkup).toContain('class="ch-tap ch-btn ch-btn--accent"');
        expect(panelMarkup).toContain('class="ch-tap ch-btn-whatsapp disabled:opacity-40 cursor-pointer"');
        expect(panelMarkup).toContain('class="ch-tap ch-action ch-action--chip font-mono"');
        expect(panelMarkup).toContain('class="ch-tap ch-action ch-action--success"');
        expect(panelMarkup).toContain('class="ch-tap ch-action ch-action--warning"');
        expect(panelMarkup).toContain('class="ch-tap ch-action ch-action--danger"');
        expect(panelMarkup).toContain('class="ch-file"');
        expect((panelMarkup.match(/class="ch-check /g) || []).length).toBe(2);
        expect(panelMarkup).toContain('class="ch-pill ch-pill--success"');

        for (const id of ['export-csv-btn', 'export-json-btn', 'refresh-leads-btn',
            'open-google-review-link', 'clear-saved-leads-filters-btn', 'open-next-queue-btn',
            'batch-open-queue-btn', 'reset-outreach-session-btn']) {
            const tag = html.match(new RegExp(`id="${id}"[\\s\\S]{0,400}?class="([^"]*)"`));
            expect(tag, `${id} must exist`).not.toBeNull();
            expect(tag[1], `${id} must use .ch-tap`).toContain('ch-tap');
        }

        // New token helpers are declared at column 0 so the 12.4 scan resolves them.
        for (const cls of ['ch-text-muted', 'ch-text-warning', 'ch-list', 'ch-stat--warning',
            'ch-stat--danger', 'ch-stat--success', 'ch-stat--action', 'ch-stat__detail',
            'ch-action', 'ch-action--success', 'ch-action--warning', 'ch-action--danger',
            'ch-action--ghost', 'ch-action--chip', 'ch-file']) {
            expect(css).toMatch(new RegExp(`^\\.${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[\\{:]`, 'm'));
        }
        expect(css).toContain('accent-color: var(--ch-accent-ink);');
        expect(css).toContain('background: var(--ch-surface-subtle);');

        // Precached shell assets changed, so the offline cache advances.
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v38-cache';");
        expect(sw).not.toContain('clienthub-v29-cache');
        expect(sw).toContain('"./src/styles/tokens.css"');
        expect(sw).toContain('"./index.html"');
    });

    test('keeps import, Google Reviews, saved-lead actions and WhatsApp queue flows working', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        try {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            await page.click('#tab-crm');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();

            const importPayload = [
                {
                    Name: 'Imported CRM Lead',
                    Business: 'Import Works',
                    Phone: '+91 90000 11111',
                    Email: 'import@clienthub.test',
                    City: 'Thane',
                    Niche: 'Retail',
                    Status: 'NEW',
                    FollowUpDate: '2026-12-18'
                },
                {
                    Name: 'Queue Lead',
                    Business: 'Queue Works',
                    Phone: '+91 90000 22222',
                    Email: 'queue@clienthub.test',
                    City: 'Pune',
                    Niche: 'Services',
                    Status: 'NEW',
                    FollowUpDate: '2026-12-18'
                }
            ];
            await page.locator('#import-json-input').setInputFiles({
                name: 'backup.json',
                mimeType: 'application/json',
                buffer: Buffer.from(JSON.stringify(importPayload), 'utf8')
            });
            await expect(page.locator('#saved-leads-list')).toContainText('Imported CRM Lead');
            await expect(page.locator('#saved-leads-list')).toContainText('Queue Lead');

            // Google Reviews config + add review + computed summary stay wired.
            await page.fill('#google-business-name', 'Alignment Dental');
            await page.fill('#google-place-id', 'ChIJAlignPlace');
            await page.click('#save-google-reviews-config');
            await expect(page.locator('#open-google-review-link'))
                .toHaveAttribute('href', /writereview.*placeid=.*ChIJAlignPlace/i);
            await page.fill('#google-review-author', 'Test Customer');
            await page.fill('#google-review-text', 'Excellent service');
            await page.selectOption('#google-review-rating', '5');
            await page.click('#add-google-review');
            await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(1);
            await expect(page.locator('#google-review-average')).toHaveText('5');
            await expect(page.locator('#google-review-count')).toHaveText('1');
            await expect(page.locator('#google-review-pending')).toHaveText('1');

            // Saved-lead filters + delete keep their Alpine wiring.
            await page.fill('#saved-leads-search-input', 'Imported');
            await expect(page.locator('#clear-saved-leads-filters-btn')).toBeVisible();
            await expect(page.locator('#saved-leads-filtered-count')).toHaveText('1');
            await expect(page.locator('#saved-leads-list')).not.toContainText('Queue Lead');
            await page.click('#clear-saved-leads-filters-btn');
            await expect(page.locator('#saved-leads-search-input')).toHaveValue('');
            await expect(page.locator('#saved-leads-list')).toContainText('Queue Lead');

            const importedRow = page.locator('#saved-leads-list > div').filter({ hasText: 'Imported CRM Lead' });
            await importedRow.locator('button', { hasText: 'Delete' }).click();
            await expect(page.locator('#saved-leads-list')).not.toContainText('Imported CRM Lead');
            await expect(page.locator('#saved-leads-list')).toContainText('Queue Lead');

            // WhatsApp preset, token insert, queue progress and reset keep working.
            await page.click('#tab-whatsapp');
            await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();
            await expect(page.locator('#tab-panel-whatsapp .ch-tap.font-mono')).toHaveCount(5);
            await page.fill('#whatsapp-message-template', '');
            await page.locator('#tab-panel-whatsapp .ch-tap.font-mono')
                .filter({ hasText: '{{Name}}' }).click();
            await expect(page.locator('#whatsapp-message-template')).toHaveValue('{{Name}}');

            await page.evaluate(() => { window.open = () => ({ closed: false }); });
            await expect(page.locator('#queue-eligible-count')).toHaveText('1');
            await page.click('#open-next-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('1 opened this session');
            await page.click('#reset-outreach-session-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('0 opened this session');
            await expect(page.locator('#queue-eligible-count')).toHaveText('1');

            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('renders flat neutral token surfaces with semantic accents on desktop', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await seedCrmAndWhatsApp(page);

            await page.click('#tab-crm');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();
            const crm = await page.evaluate((legacyList) => {
                const cs = (el) => getComputedStyle(el);
                const box = (el) => {
                    const c = cs(el);
                    return {
                        bg: c.backgroundColor,
                        color: c.color,
                        border: c.borderTopColor,
                        radius: c.borderTopLeftRadius,
                        shadow: c.boxShadow,
                        height: Math.round(el.getBoundingClientRect().height),
                        fontSize: c.fontSize
                    };
                };
                const bySelector = (sel) => {
                    const el = document.querySelector(sel);
                    return el ? box(el) : null;
                };
                const legacy = new Set(legacyList);
                const legacyValues = [];
                for (const el of document.querySelectorAll('#tab-panel-crm, #tab-panel-crm *')) {
                    const c = cs(el);
                    for (const prop of ['backgroundColor', 'color', 'borderTopColor',
                        'borderBottomColor', 'borderLeftColor', 'borderRightColor']) {
                        const value = c[prop];
                        const m = value.match(/^rgba?\((\d+), (\d+), (\d+)/);
                        if (m && legacy.has(`rgb(${m[1]}, ${m[2]}, ${m[3]})`)) {
                            legacyValues.push(`${el.id || el.tagName}:${prop}:${value}`);
                        }
                    }
                }
                return {
                    googlePanel: bySelector('#google-reviews-panel'),
                    googleHeading: box(document.querySelector('#google-reviews-panel h3')),
                    openReview: bySelector('#open-google-review-link'),
                    saveConfig: bySelector('#save-google-reviews-config'),
                    addReview: bySelector('#add-google-review'),
                    googleTiles: [...document.querySelectorAll('#google-review-summary .ch-stat')].map((el) => ({
                        ...box(el),
                        labelColor: cs(el.querySelector('.ch-stat__label')).color,
                        valueColor: cs(el.querySelector('.ch-stat__value')).color
                    })),
                    reviewList: bySelector('#google-reviews-list'),
                    importPanel: bySelector('#tab-panel-crm > .ch-panel'),
                    filters: bySelector('#saved-leads-filters'),
                    filterInput: bySelector('#saved-leads-search-input'),
                    savedList: bySelector('#saved-leads-list'),
                    savedRowActions: {
                        whatsapp: bySelector('[data-whatsapp-lead]'),
                        request: bySelector('[data-google-review-request]'),
                        edit: bySelector('#saved-leads-list button.ch-action:not(.ch-action--danger)'),
                        del: bySelector('[data-delete-lead]')
                    },
                    counters: [...document.querySelectorAll('#crm-summary-counters > *')].map((el) => ({
                        ...box(el),
                        labelColor: cs(el.querySelector('.ch-stat__label')).color,
                        valueColor: cs(el.querySelector('.ch-stat__value')).color
                    })),
                    counterValueSize: cs(document.querySelector('#counter-due-today')).fontSize,
                    legacyValues
                };
            }, [...LEGACY_PALETTE_RGB]);

            // Neutral Google Reviews panel + accent-tint CTA, not amber fills.
            expect(crm.googlePanel.bg).toBe('rgba(255, 255, 255, 0.05)');
            expect(crm.googlePanel.border).toBe('rgb(71, 85, 105)');
            expect(crm.googlePanel.radius).toBe('10px');
            expect(crm.googlePanel.shadow).toBe('none');
            expect(crm.googleHeading.color).toBe('rgb(241, 245, 249)');
            expect(crm.googleHeading.fontSize).toBe('16px');
            expect(crm.openReview.bg).toBe('rgba(99, 102, 241, 0.14)');
            expect(crm.openReview.color).toBe('rgb(165, 180, 252)');
            expect(crm.openReview.radius).toBe('1000px');
            expect(crm.openReview.height).toBe(36);
            expect(crm.openReview.shadow).toBe('none');

            // Desktop fine-pointer .ch-btn actions stay 36 px.
            expect(crm.saveConfig.height).toBe(36);
            expect(crm.saveConfig.bg).toBe('rgb(79, 70, 229)');
            expect(crm.saveConfig.radius).toBe('1000px');
            expect(crm.saveConfig.shadow).toBe('none');
            expect(crm.addReview.height).toBe(36);
            expect(crm.addReview.bg).toBe('rgb(30, 41, 59)');
            expect(crm.addReview.border).toBe('rgb(100, 116, 139)');

            // Google summary tiles are neutral stats with semantic labels only.
            expect(crm.googleTiles).toHaveLength(4);
            for (const tile of crm.googleTiles) {
                expect(tile.bg).toBe('rgba(255, 255, 255, 0.05)');
                expect(tile.radius).toBe('10px');
                expect(tile.shadow).toBe('none');
                expect(tile.valueColor).toBe('rgb(241, 245, 249)');
            }
            expect(crm.googleTiles.map((tile) => tile.labelColor)).toEqual([
                'rgb(203, 213, 225)', 'rgb(203, 213, 225)', 'rgb(252, 211, 77)', 'rgb(252, 165, 165)'
            ]);
            expect(crm.googleTiles[2].border).toBe('rgba(245, 158, 11, 0.42)');
            expect(crm.googleTiles[3].border).toBe('rgba(248, 113, 113, 0.42)');
            expect(crm.reviewList.bg).toBe('rgb(30, 41, 59)');
            expect(crm.reviewList.border).toBe('rgb(71, 85, 105)');
            expect(crm.reviewList.radius).toBe('14px');

            // Neutral import / filter / list surfaces.
            expect(crm.importPanel.bg).toBe('rgba(255, 255, 255, 0.05)');
            expect(crm.importPanel.radius).toBe('10px');
            expect(crm.filters.bg).toBe('rgba(255, 255, 255, 0.05)');
            expect(crm.filters.radius).toBe('10px');
            expect(crm.filterInput.border).toBe('rgb(100, 116, 139)');
            expect(crm.filterInput.radius).toBe('10px');
            expect(crm.savedList.bg).toBe('rgb(30, 41, 59)');
            expect(crm.savedList.border).toBe('rgb(71, 85, 105)');
            expect(crm.savedList.radius).toBe('14px');

            // Row actions: neutral white resting surface with semantic ink only.
            expect(crm.savedRowActions.whatsapp.bg).toBe('rgb(30, 41, 59)');
            expect(crm.savedRowActions.whatsapp.color).toBe('rgb(134, 239, 172)');
            expect(crm.savedRowActions.whatsapp.border).toBe('rgba(34, 197, 94, 0.42)');
            expect(crm.savedRowActions.whatsapp.radius).toBe('8px');
            expect(crm.savedRowActions.whatsapp.height).toBe(32);
            expect(crm.savedRowActions.request.color).toBe('rgb(252, 211, 77)');
            expect(crm.savedRowActions.request.border).toBe('rgba(245, 158, 11, 0.42)');
            expect(crm.savedRowActions.edit.color).toBe('rgb(203, 213, 225)');
            expect(crm.savedRowActions.del.color).toBe('rgb(252, 165, 165)');
            expect(crm.savedRowActions.del.border).toBe('rgba(248, 113, 113, 0.42)');
            for (const action of Object.values(crm.savedRowActions)) {
                expect(action.shadow).toBe('none');
            }

            // CRM counters: neutral stat tiles, semantic label/border ink.
            expect(crm.counters).toHaveLength(4);
            for (const tile of crm.counters) {
                expect(tile.bg).toBe('rgba(255, 255, 255, 0.05)');
                expect(tile.radius).toBe('10px');
                expect(tile.shadow).toBe('none');
                expect(tile.valueColor).toBe('rgb(241, 245, 249)');
                expect(tile.height).toBeGreaterThanOrEqual(76);
            }
            expect(crm.counters.map((tile) => tile.labelColor)).toEqual([
                'rgb(252, 211, 77)', 'rgb(252, 165, 165)', 'rgb(203, 213, 225)', 'rgb(134, 239, 172)'
            ]);
            expect(crm.counters.map((tile) => tile.border)).toEqual([
                'rgba(245, 158, 11, 0.42)', 'rgba(248, 113, 113, 0.42)', 'rgb(71, 85, 105)', 'rgba(34, 197, 94, 0.42)'
            ]);
            expect(crm.counterValueSize).toBe('17px');
            expect(crm.legacyValues).toEqual([]);

            await page.click('#tab-whatsapp');
            await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();
            const whatsapp = await page.evaluate((legacyList) => {
                const cs = (el) => getComputedStyle(el);
                const box = (el) => {
                    const c = cs(el);
                    return {
                        bg: c.backgroundColor,
                        color: c.color,
                        border: c.borderTopColor,
                        radius: c.borderTopLeftRadius,
                        shadow: c.boxShadow,
                        height: Math.round(el.getBoundingClientRect().height),
                        fontFamily: c.fontFamily
                    };
                };
                const bySelector = (sel) => box(document.querySelector(sel));
                const legacy = new Set(legacyList);
                const legacyValues = [];
                for (const el of document.querySelectorAll('#tab-panel-whatsapp, #tab-panel-whatsapp *')) {
                    const c = cs(el);
                    for (const prop of ['backgroundColor', 'color', 'borderTopColor',
                        'borderBottomColor', 'borderLeftColor', 'borderRightColor']) {
                        const value = c[prop];
                        const m = value.match(/^rgba?\((\d+), (\d+), (\d+)/);
                        if (m && legacy.has(`rgb(${m[1]}, ${m[2]}, ${m[3]})`)) {
                            legacyValues.push(`${el.id || el.tagName}:${prop}:${value}`);
                        }
                    }
                }
                const chips = [...document.querySelectorAll('#tab-panel-whatsapp .ch-tap.font-mono')];
                return {
                    presetPanel: box(document.querySelector('#tab-panel-whatsapp > .ch-panel')),
                    queue: bySelector('#whatsapp-outreach-queue'),
                    session: bySelector('#queue-session-progress'),
                    openNext: bySelector('#open-next-queue-btn'),
                    batchOpen: bySelector('#batch-open-queue-btn'),
                    reset: bySelector('#reset-outreach-session-btn'),
                    chips: chips.map((el) => box(el)),
                    chipClasses: chips.map((el) => el.className),
                    legacyValues
                };
            }, [...LEGACY_PALETTE_RGB]);

            expect(whatsapp.presetPanel.bg).toBe('rgba(255, 255, 255, 0.05)');
            expect(whatsapp.presetPanel.radius).toBe('10px');
            expect(whatsapp.presetPanel.border).toBe('rgb(71, 85, 105)');
            expect(whatsapp.presetPanel.shadow).toBe('none');
            expect(whatsapp.queue.bg).toBe('rgba(255, 255, 255, 0.05)');
            expect(whatsapp.queue.radius).toBe('10px');
            expect(whatsapp.queue.shadow).toBe('none');
            expect(whatsapp.session.bg).toBe('rgba(22, 163, 74, 0.16)');
            expect(whatsapp.session.color).toBe('rgb(134, 239, 172)');
            expect(whatsapp.session.border).toBe('rgba(34, 197, 94, 0.42)');
            expect(whatsapp.session.radius).toBe('1000px');
            expect(whatsapp.openNext.bg).toBe('rgb(21, 128, 61)');
            expect(whatsapp.openNext.color).toBe('rgb(255, 255, 255)');
            expect(whatsapp.openNext.radius).toBe('1000px');
            expect(whatsapp.openNext.height).toBe(44);
            expect(whatsapp.openNext.shadow).toBe('none');
            expect(whatsapp.batchOpen.bg).toBe('rgb(30, 41, 59)');
            expect(whatsapp.batchOpen.color).toBe('rgb(134, 239, 172)');
            expect(whatsapp.batchOpen.border).toBe('rgba(34, 197, 94, 0.42)');
            expect(whatsapp.batchOpen.radius).toBe('8px');
            expect(whatsapp.batchOpen.height).toBe(32);
            expect(whatsapp.batchOpen.shadow).toBe('none');
            expect(whatsapp.reset.bg).toBe('rgba(0, 0, 0, 0)');
            expect(whatsapp.reset.color).toBe('rgb(203, 213, 225)');
            expect(whatsapp.reset.height).toBe(32);
            expect(whatsapp.chips).toHaveLength(5);
            for (let i = 0; i < whatsapp.chips.length; i += 1) {
                expect(whatsapp.chipClasses[i]).toContain('ch-tap');
                expect(whatsapp.chipClasses[i]).toContain('font-mono');
                expect(whatsapp.chips[i].bg).toBe('rgb(30, 41, 59)');
                expect(whatsapp.chips[i].radius).toBe('6px');
                expect(whatsapp.chips[i].height).toBe(24);
                expect(whatsapp.chips[i].shadow).toBe('none');
                expect(whatsapp.chips[i].fontFamily.toLowerCase()).toContain('mono');
            }
            expect(whatsapp.legacyValues).toEqual([]);

            // Flat by design across both panels.
            const shadows = await page.evaluate(() => {
                const hits = [];
                for (const el of document.querySelectorAll('#tab-panel-crm *, #tab-panel-whatsapp *')) {
                    if (getComputedStyle(el).boxShadow !== 'none') {
                        hits.push(el.id || el.className || el.tagName);
                    }
                }
                return hits;
            });
            expect(shadows).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps 44 px controls, checkbox rows and zero overflow at 320 and 390 px', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const viewport of [{ width: 320, height: 720 }, { width: 390, height: 844 }]) {
                const context = await browser.newContext({
                    viewport,
                    isMobile: true,
                    hasTouch: true
                });
                const page = await context.newPage();
                try {
                    await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                    await waitForAlpine(page);
                    await seedCrmAndWhatsApp(page);

                    await page.click('#tab-crm');
                    await expect(page.locator('#tab-panel-crm')).toBeVisible();
                    for (const sel of ['#export-csv-btn', '#export-json-btn', '#refresh-leads-btn',
                        '#open-google-review-link', '#clear-saved-leads-filters-btn',
                        '#save-google-reviews-config', '#add-google-review',
                        '[data-whatsapp-lead]', '[data-google-review-request]', '[data-status-select]']) {
                        await expect(page.locator(sel).first(), `${sel} must be visible at ${viewport.width}px`).toBeVisible();
                    }
                    const crm = await measurePanelControls(page, '#tab-panel-crm');
                    expect(crm.missingScope).toBe(false);
                    expect(crm.failures, `CRM controls at ${viewport.width}px`).toEqual([]);
                    expect(crm.overflow).toBe(false);
                    expect(crm.count).toBeGreaterThanOrEqual(20);

                    await page.click('#tab-whatsapp');
                    await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();
                    for (const sel of ['#whatsapp-preset-select', '#whatsapp-message-template',
                        '#open-next-queue-btn', '#batch-open-queue-btn', '#reset-outreach-session-btn',
                        '#queue-due-only-checkbox', '#queue-auto-mark-contacted']) {
                        await expect(page.locator(sel), `${sel} must be visible at ${viewport.width}px`).toBeVisible();
                    }
                    await expect(page.locator('#tab-panel-whatsapp .ch-tap.font-mono')).toHaveCount(5);

                    const whatsapp = await measurePanelControls(page, '#tab-panel-whatsapp');
                    expect(whatsapp.missingScope).toBe(false);
                    expect(whatsapp.failures, `WhatsApp controls at ${viewport.width}px`).toEqual([]);
                    expect(whatsapp.overflow).toBe(false);
                    expect(whatsapp.checkRows).toHaveLength(2);
                    for (const row of whatsapp.checkRows) {
                        expect(row.inputWidth).toBeGreaterThanOrEqual(18);
                        expect(row.inputHeight).toBeGreaterThanOrEqual(18);
                        expect(row.labelWidth).toBeGreaterThanOrEqual(44);
                        expect(row.labelHeight).toBeGreaterThanOrEqual(44);
                    }
                } finally {
                    await context.close();
                }
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps compact .ch-btn actions 44 px on a fine-pointer narrow window', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const context = await browser.newContext({
            viewport: { width: 390, height: 844 },
            isMobile: false,
            hasTouch: false
        });
        const page = await context.newPage();
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await seedCrmAndWhatsApp(page);
            await page.click('#tab-crm');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();
            const sizes = await page.evaluate(() => {
                const pick = (sel) => {
                    const el = document.querySelector(sel);
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    return { width: Math.round(r.width), height: Math.round(r.height) };
                };
                return {
                    openReview: pick('#open-google-review-link'),
                    saveConfig: pick('#save-google-reviews-config'),
                    addReview: pick('#add-google-review'),
                    overflow: document.documentElement.scrollWidth > window.innerWidth
                };
            });
            expect(sizes.openReview.height).toBeGreaterThanOrEqual(44);
            expect(sizes.saveConfig.height).toBeGreaterThanOrEqual(44);
            expect(sizes.addReview.height).toBeGreaterThanOrEqual(44);
            expect(sizes.overflow).toBe(false);
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
