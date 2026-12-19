/**
 * ClientHub
 * Phase 15.3 - Saved-lead and Google Reviews hierarchy refinement
 *
 * Guard for the Task 15.3 hierarchy pass on the CRM panel:
 *   - saved-lead rows use .ch-lead-row head / meta / action groups with a
 *     balanced compact 2 x 2 action grid and a right-aligned desktop action line
 *   - row status selects use 32 px desktop rhythm and 44 px compact targets
 *   - Google Reviews setup + 2 x 2 summary share a desktop band, stack on phones,
 *     and the add-review form pairs rating + reviewer from 360 px up
 *   - review rows share one top line (author / rating + status) with full-width
 *     review text below on compact, and a right-side status rail on desktop
 *   - copy, IDs, Alpine bindings and existing flows stay intact under the bumped
 *     offline cache
 *
 * See docs/TASK-15.3-LEAD-REVIEW-HIERARCHY.md.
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

async function seedHierarchy(page) {
    await page.waitForTimeout(200);
    await page.evaluate(async () => {
        const leads = [
            {
                ID: 'lead_t153_a',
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
                ID: 'lead_t153_b',
                Name: 'Kabir Rao',
                Business: 'Rao Textiles',
                Phone: '+91 98204 77890',
                Email: 'kabir@raotextiles.in',
                City: 'Pune',
                Niche: 'Textiles',
                Status: 'CONTACTED',
                FollowUpDate: '2026-12-19'
            },
            {
                ID: 'lead_t153_c',
                Name: 'Isha Kulkarni',
                Business: 'Kulkarni Dental',
                Phone: '+91 98204 77891',
                Email: 'isha@kulkarnidental.in',
                City: 'Mumbai',
                Niche: 'Healthcare',
                Status: 'QUALIFIED',
                FollowUpDate: '2026-12-20'
            }
        ];
        for (const lead of leads) {
            await window.ClientHubLeadStore.saveLead(lead);
        }
        const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
        if (typeof data.refreshSavedLeads === 'function') {
            await data.refreshSavedLeads();
        }
        if (!Array.isArray(data.savedLeads) || data.savedLeads.length < 3) {
            data.savedLeads = leads;
        }
        data.googleReviewsConfig.businessName = 'Nair Logistics';
        data.googleReviewsConfig.placeId = 'ChIJT153Place';
        data.saveGoogleReviewsConfig();
        data.googleReviews = [
            { ID: 'review_t153_1', Author: 'Asha Kapoor', Rating: 5, Text: 'Excellent follow-up and clear pricing.', Status: 'PENDING' },
            { ID: 'review_t153_2', Author: 'Dev Patel', Rating: 3, Text: 'Delivery slipped a day but the team kept me updated.', Status: 'PENDING' },
            { ID: 'review_t153_3', Author: 'Rina Shah', Rating: 1, Text: 'Billing mismatch on the second invoice.', Status: 'RESPONDED' }
        ];
        if (typeof data.refreshGoogleReviewSummary === 'function') {
            data.refreshGoogleReviewSummary();
        }
        window.ClientHubGoogleReviews.saveReviews(data.googleReviews);
    });
    await expect(page.locator('#saved-leads-list [data-lead-id]')).toHaveCount(3);
    await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(3);
}

const LEGACY_CLASS_PATTERN = /^(?:(?:hover|focus|focus-visible|focus-within|active|disabled|file|sm|md|lg|xl):)*(?:bg|text|border|divide|ring|from|via|to)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d+)?(?:\/\d+)?$/;

test.describe('Phase 15.3 - Saved-lead and Google Reviews hierarchy refinement', () => {

    test('ships hierarchy helpers under the bumped offline cache without changing copy or IDs', () => {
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

        // Saved-lead row hierarchy.
        expect(panelMarkup).toContain('class="ch-lead-row p-3"');
        expect(panelMarkup).toContain('class="ch-lead-row__head"');
        expect(panelMarkup).toContain('class="ch-lead-row__meta text-xs ch-text-muted"');
        expect(panelMarkup).toContain('class="ch-lead-row__actions"');
        expect((panelMarkup.match(/\bch-row-status\b/g) || []).length).toBe(2);
        expect(panelMarkup).toContain('class="ch-row-status text-[11px] font-semibold cursor-pointer"');
        expect(panelMarkup).toContain('class="ch-review-row__status ch-row-status text-[11px] font-semibold"');

        // Google Reviews block hierarchy.
        expect(panelMarkup).toContain('class="ch-google-top"');
        expect(panelMarkup).toContain('class="ch-google-setup space-y-2"');
        expect(panelMarkup).toContain('id="google-review-summary" class="grid grid-cols-2 gap-2"');
        expect(panelMarkup).toContain('class="ch-google-review-form grid grid-cols-1 sm:grid-cols-[150px_150px_1fr_auto] gap-2 items-end"');
        expect(panelMarkup).toContain('class="ch-google-review-form__wide"');
        expect(panelMarkup).toContain('class="ch-google-review-form__wide ch-btn ch-btn--secondary"');
        expect(panelMarkup).toContain('class="ch-review-row p-3"');
        expect(panelMarkup).toContain('class="ch-review-row__head"');
        expect(panelMarkup).toContain('class="ch-review-row__text text-xs ch-text-muted"');

        // Existing ids, data hooks and Alpine bindings are preserved.
        for (const id of ['saved-leads-list', 'saved-leads-filters', 'crm-summary-counters',
            'import-json-input', 'google-reviews-panel', 'google-review-summary',
            'google-reviews-list', 'google-business-name', 'google-place-id', 'google-review-rating',
            'google-review-author', 'google-review-text', 'add-google-review',
            'save-google-reviews-config', 'open-google-review-link']) {
            expect(panelMarkup).toContain(`id="${id}"`);
        }
        for (const binding of [':data-lead-id="item.ID"', ':data-status-select="item.ID"',
            ':data-google-review-id="review.ID"', ':data-whatsapp-lead="item.ID"',
            ':data-google-review-request="item.ID"', 'updateSavedLeadStatus(item, $event.target.value)',
            'updateGoogleReviewStatus(review, $event.target.value)',
            'loadSavedLead(item)', 'removeSavedLead(item.ID)', 'addGoogleReview()']) {
            expect(panelMarkup).toContain(binding);
        }
        expect(panelMarkup).toContain('class="ch-tap ch-action ch-action--success"');
        expect(panelMarkup).toContain('class="ch-tap ch-action ch-action--warning"');
        expect(panelMarkup).toContain('class="ch-tap ch-action ch-action--danger"');

        // Every new ch-* helper is declared at column 0 for the 12.4 class scan.
        for (const cls of ['ch-row-status', 'ch-lead-row', 'ch-lead-row__head',
            'ch-lead-row__meta', 'ch-lead-row__actions', 'ch-google-top', 'ch-google-setup',
            'ch-google-review-form', 'ch-google-review-form__wide', 'ch-review-row',
            'ch-review-row__head', 'ch-review-row__text', 'ch-review-row__status']) {
            expect(css).toMatch(new RegExp(`^\\.${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[\\{:]`, 'm'));
        }
        expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
        expect(css).toContain('grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);');
        expect(css).toContain('@media (min-width: 360px) and (max-width: 639px)');

        // Precached shell assets changed, so the offline cache advances.
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v33-cache';");
        expect(sw).not.toContain('clienthub-v30-cache');
        expect(sw).toContain('"./src/styles/tokens.css"');
        expect(sw).toContain('"./index.html"');
    });

    test('desktop 1280 lays out lead actions on one rail, setup + summary in one band, and review status in a right rail', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        try {
            await page.setViewportSize({ width: 1280, height: 1000 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await seedHierarchy(page);
            await page.click('#tab-crm');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();

            const layout = await page.evaluate(() => {
                const rect = (el) => {
                    if (!el) return null;
                    const r = el.getBoundingClientRect();
                    return {
                        x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                        right: Math.round(r.right), bottom: Math.round(r.bottom)
                    };
                };
                const style = (el) => getComputedStyle(el);
                const rows = [...document.querySelectorAll('#saved-leads-list [data-lead-id]')].map((row) => {
                    const head = row.querySelector('.ch-lead-row__head');
                    const meta = row.querySelector('.ch-lead-row__meta');
                    const actions = row.querySelector('.ch-lead-row__actions');
                    const status = row.querySelector('.ch-row-status');
                    return {
                        row: rect(row),
                        display: style(row).display,
                        head: rect(head),
                        meta: rect(meta),
                        actions: rect(actions),
                        actionsDisplay: style(actions).display,
                        actionRects: [...actions.querySelectorAll('.ch-action')].map(rect),
                        status: rect(status),
                        statusRadius: style(status).borderTopLeftRadius
                    };
                });
                const setup = document.querySelector('.ch-google-setup');
                const summary = document.querySelector('#google-review-summary');
                const summaryTiles = [...summary.querySelectorAll('.ch-stat')].map(rect);
                const form = document.querySelector('.ch-google-review-form');
                const rating = rect(document.querySelector('#google-review-rating'));
                const author = rect(document.querySelector('#google-review-author'));
                const text = rect(document.querySelector('#google-review-text'));
                const add = rect(document.querySelector('#add-google-review'));
                const reviewRows = [...document.querySelectorAll('#google-reviews-list [data-google-review-id]')].map((row) => {
                    const head = row.querySelector('.ch-review-row__head');
                    const body = row.querySelector('.ch-review-row__text');
                    const status = row.querySelector('.ch-review-row__status');
                    return {
                        row: rect(row),
                        head: rect(head),
                        text: rect(body),
                        status: rect(status),
                        statusRadius: style(status).borderTopLeftRadius,
                        display: style(row).display
                    };
                });
                return {
                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                    rows,
                    setup: rect(setup),
                    summary: rect(summary),
                    summaryTiles,
                    summaryCols: style(summary).gridTemplateColumns,
                    form: rect(form),
                    rating, author, text, add,
                    formWideColumns: [
                        style(document.querySelector('#google-review-text').parentElement).gridColumnStart,
                        style(document.querySelector('#add-google-review')).gridColumnStart
                    ],
                    reviewRows,
                    googlePanel: rect(document.querySelector('#google-reviews-panel')),
                    savedList: rect(document.querySelector('#saved-leads-list')),
                    shadows: [...document.querySelectorAll('#tab-panel-crm *')].filter((el) => style(el).boxShadow !== 'none').length
                };
            });

            expect(layout.overflow).toBe(false);
            expect(layout.shadows).toBe(0);
            expect(layout.rows).toHaveLength(3);
            for (const row of layout.rows) {
                expect(row.display).toBe('grid');
                expect(row.row.h).toBeLessThanOrEqual(80);
                expect(row.status.h).toBe(32);
                expect(row.statusRadius).toBe('8px');
                expect(row.actionRects).toHaveLength(4);
                const ys = row.actionRects.map((a) => a.y);
                expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(1);
                for (const action of row.actionRects) expect(action.h).toBe(32);
                expect(row.actions.x).toBeGreaterThanOrEqual(row.head.right - 4);
                expect(row.actionRects[3].right).toBeLessThanOrEqual(row.row.right - 10);
            }
            expect(layout.savedList.h).toBeLessThanOrEqual(3 * 80 + 8);

            // Setup and summary share one band; summary is a 2 x 2 grid.
            expect(layout.summary.x).toBeGreaterThanOrEqual(layout.setup.x + layout.setup.w + 10);
            expect(Math.abs(layout.summary.y - layout.setup.y)).toBeLessThanOrEqual(2);
            expect(layout.summary.w).toBeLessThan(layout.setup.w);
            expect(layout.summaryTiles).toHaveLength(4);
            expect(Math.abs(layout.summaryTiles[0].y - layout.summaryTiles[1].y)).toBeLessThanOrEqual(1);
            expect(layout.summaryTiles[2].y).toBeGreaterThan(layout.summaryTiles[0].y);
            expect(layout.summaryTiles[2].h).toBe(56);

            // Add-review controls stay on one desktop row with auto grid columns.
            expect(layout.add.bottom).toBe(Math.max(layout.rating.bottom, layout.author.bottom, layout.text.bottom));
            expect(layout.text.w).toBeGreaterThan(layout.rating.w);
            expect(layout.formWideColumns).toEqual(['auto', 'auto']);
            expect(layout.add.h).toBe(36);

            // Review rows: status spans the right rail, text stays in the left column.
            expect(layout.reviewRows).toHaveLength(3);
            for (const row of layout.reviewRows) {
                expect(row.display).toBe('grid');
                expect(row.row.h).toBeLessThanOrEqual(64);
                expect(row.status.h).toBe(32);
                expect(row.statusRadius).toBe('8px');
                expect(row.status.x).toBeGreaterThanOrEqual(row.text.x + row.text.w + 10);
                expect(row.status.right).toBeLessThanOrEqual(row.row.right - 10);
                expect(row.text.y).toBeGreaterThanOrEqual(row.head.y + row.head.h);
                expect(row.text.x).toBe(row.head.x);
            }

            // Google panel is denser than the 549 px pre-refinement desktop block.
            expect(layout.googlePanel.h).toBeLessThan(549);
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('compact 390 and 320 stack cleanly: 2 x 2 lead actions, paired form fields from 360 px, full-width review text', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 720 }]) {
                const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
                const page = await context.newPage();
                try {
                    await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                    await waitForAlpine(page);
                    await seedHierarchy(page);
                    await page.click('#tab-crm');
                    await expect(page.locator('#tab-panel-crm')).toBeVisible();

                    const layout = await page.evaluate(() => {
                        const rect = (el) => {
                            if (!el) return null;
                            const r = el.getBoundingClientRect();
                            return {
                                x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                                right: Math.round(r.right), bottom: Math.round(r.bottom)
                            };
                        };
                        const style = (el) => getComputedStyle(el);
                        const rows = [...document.querySelectorAll('#saved-leads-list [data-lead-id]')].map((row) => {
                            const head = row.querySelector('.ch-lead-row__head');
                            const actions = row.querySelector('.ch-lead-row__actions');
                            const status = row.querySelector('.ch-row-status');
                            return {
                                row: rect(row),
                                head: rect(head),
                                status: rect(status),
                                actions: rect(actions),
                                actionsDisplay: style(actions).display,
                                actionsCols: style(actions).gridTemplateColumns,
                                actionsBorder: style(actions).borderTopWidth,
                                actionRects: [...actions.querySelectorAll('.ch-action')].map(rect),
                                headJustify: style(head).justifyContent
                            };
                        });
                        const setup = document.querySelector('.ch-google-setup');
                        const summary = document.querySelector('#google-review-summary');
                        const form = document.querySelector('.ch-google-review-form');
                        const rating = rect(document.querySelector('#google-review-rating'));
                        const author = rect(document.querySelector('#google-review-author'));
                        const text = rect(document.querySelector('#google-review-text'));
                        const add = rect(document.querySelector('#add-google-review'));
                        const reviewRows = [...document.querySelectorAll('#google-reviews-list [data-google-review-id]')].map((row) => {
                            const head = row.querySelector('.ch-review-row__head');
                            const body = row.querySelector('.ch-review-row__text');
                            const status = row.querySelector('.ch-review-row__status');
                            return {
                                row: rect(row),
                                head: rect(head),
                                text: rect(body),
                                status: rect(status)
                            };
                        });
                        const controls = [...document.querySelectorAll('#tab-panel-crm button, #tab-panel-crm a, #tab-panel-crm input, #tab-panel-crm select')]
                            .filter((el) => {
                                const cs = style(el);
                                const r = el.getBoundingClientRect();
                                return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 &&
                                    !el.classList.contains('sr-only');
                            });
                        const failures = [];
                        for (const el of controls) {
                            const r = el.getBoundingClientRect();
                            if (r.width < 44 || r.height < 44) {
                                failures.push(`${el.id || el.tagName}:${Math.round(r.width)}x${Math.round(r.height)}`);
                            }
                        }
                        return {
                            overflow: document.documentElement.scrollWidth > window.innerWidth,
                            rows,
                            setup: rect(setup),
                            summary: rect(summary),
                            summaryTiles: [...summary.querySelectorAll('.ch-stat')].map(rect),
                            form: rect(form),
                            rating, author, text, add,
                            reviewRows,
                            controlFailures: failures
                        };
                    });

                    expect(layout.overflow, `${viewport.width}px overflow`).toBe(false);
                    expect(layout.controlFailures, `${viewport.width}px control targets`).toEqual([]);

                    // 2 x 2 lead action grid: WhatsApp + Request Review / Edit + Delete.
                    for (const row of layout.rows) {
                        expect(row.actionsDisplay).toBe('grid');
                        expect(row.actionsCols.split(' ')).toHaveLength(2);
                        expect(row.actionsBorder).toBe('1px');
                        expect(row.headJustify).toBe('space-between');
                        expect(row.status.h).toBe(44);
                        expect(row.status.right).toBeGreaterThanOrEqual(row.row.right - 16);
                        expect(row.actionRects).toHaveLength(4);
                        const [wa, request, edit, del] = row.actionRects;
                        const cell = (row.actions.w - 8) / 2;
                        for (const action of row.actionRects) {
                            expect(action.h).toBe(44);
                            expect(Math.abs(action.w - cell)).toBeLessThanOrEqual(1);
                        }
                        expect(Math.abs(wa.y - request.y)).toBeLessThanOrEqual(1);
                        expect(Math.abs(edit.y - del.y)).toBeLessThanOrEqual(1);
                        expect(del.y).toBeGreaterThan(wa.y + 40);
                        expect(Math.abs(wa.x - edit.x)).toBeLessThanOrEqual(1);
                        expect(Math.abs(request.x - del.x)).toBeLessThanOrEqual(1);
                        expect(Math.abs(wa.w - request.w)).toBeLessThanOrEqual(1);
                        expect(Math.abs(edit.w - del.w)).toBeLessThanOrEqual(1);
                    }

                    // Setup stacks above the 2 x 2 summary.
                    expect(layout.summary.y).toBeGreaterThanOrEqual(layout.setup.bottom - 1);
                    expect(layout.summary.x).toBe(layout.setup.x);
                    expect(layout.summaryTiles).toHaveLength(4);
                    expect(Math.abs(layout.summaryTiles[0].y - layout.summaryTiles[1].y)).toBeLessThanOrEqual(1);
                    expect(layout.summaryTiles[2].y).toBeGreaterThan(layout.summaryTiles[0].y);

                    // Form: rating + reviewer share a row from 360 px, stack at 320 px;
                    // text + Add Review always span the full form width.
                    if (viewport.width >= 360) {
                        expect(Math.abs(layout.rating.y - layout.author.y)).toBeLessThanOrEqual(1);
                        expect(layout.rating.right).toBeLessThan(layout.author.x);
                        expect(layout.rating.w).toBeGreaterThanOrEqual(115);
                        expect(layout.author.w).toBeGreaterThanOrEqual(125);
                    } else {
                        expect(layout.author.y).toBeGreaterThanOrEqual(layout.rating.bottom - 1);
                        expect(Math.abs(layout.rating.x - layout.author.x)).toBeLessThanOrEqual(1);
                    }
                    expect(Math.abs(layout.text.w - layout.form.w)).toBeLessThanOrEqual(1);
                    expect(Math.abs(layout.add.w - layout.form.w)).toBeLessThanOrEqual(1);
                    expect(layout.text.y).toBeGreaterThanOrEqual(Math.max(layout.rating.bottom, layout.author.bottom));
                    expect(layout.add.y).toBeGreaterThanOrEqual(layout.text.bottom - 1);
                    expect(layout.add.h).toBe(44);

                    // Review rows: status beside author/rating on row 1, full-width text below.
                    for (const row of layout.reviewRows) {
                        expect(row.status.y).toBeLessThan(row.text.y);
                        expect(row.status.h).toBe(44);
                        expect(row.status.right).toBeLessThanOrEqual(row.row.right - 10);
                        expect(row.text.y).toBeGreaterThanOrEqual(row.status.y + row.status.h - 2);
                        expect(Math.abs(row.text.w - (row.row.w - 26))).toBeLessThanOrEqual(2);
                        expect(row.text.x).toBeGreaterThanOrEqual(row.row.x + 12);
                        expect(row.text.x).toBeLessThanOrEqual(row.row.x + 13);
                        expect(row.row.h).toBeLessThanOrEqual(96);
                    }
                } finally {
                    await context.close();
                }
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps saved-lead status / edit / delete and review status / add flows working', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        try {
            await page.setViewportSize({ width: 1280, height: 1000 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await seedHierarchy(page);
            await page.click('#tab-crm');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();

            // Saved-lead status select still writes back to Alpine + storage.
            await page.selectOption('#row-status-lead_t153_a', 'QUALIFIED');
            await expect(page.locator('#row-status-lead_t153_a')).toHaveValue('QUALIFIED');
            const storedStatus = await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                const lead = data.savedLeads.find((item) => item.ID === 'lead_t153_a');
                return lead ? lead.Status : null;
            });
            expect(storedStatus).toBe('QUALIFIED');

            // Edit still loads the lead into the capture form.
            await page.locator('[data-lead-id="lead_t153_a"] button', { hasText: 'Edit' }).click();
            await expect(page.locator('#lead-name')).toHaveValue('Meera Nair');

            // Delete still removes the row.
            await page.click('[data-delete-lead="lead_t153_c"]');
            await expect(page.locator('[data-lead-id="lead_t153_c"]')).toHaveCount(0);
            await expect(page.locator('#saved-leads-list [data-lead-id]')).toHaveCount(2);

            // Review status select updates summary + localStorage.
            const pendingBefore = await page.locator('#google-review-pending').textContent();
            expect(pendingBefore.trim()).toBe('2');
            await page.selectOption('[data-google-review-id="review_t153_1"] select', 'RESOLVED');
            await expect(page.locator('#google-review-pending')).toHaveText('1');
            const storedReviews = await page.evaluate(() => JSON.parse(localStorage.getItem('clienthub_google_reviews') || '[]'));
            expect(storedReviews.find((item) => item.ID === 'review_t153_1').Status).toBe('RESOLVED');

            // Add Review still prepends a review and refreshes average / count / pending.
            await page.fill('#google-review-author', 'Test Customer');
            await page.fill('#google-review-text', 'Excellent service');
            await page.selectOption('#google-review-rating', '4');
            await page.click('#add-google-review');
            await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(4);
            await expect(page.locator('#google-review-count')).toHaveText('4');
            await expect(page.locator('#google-review-average')).toHaveText('3.3');
            await expect(page.locator('#google-review-pending')).toHaveText('2');
            await expect(page.locator('#add-google-review')).toHaveText('Add Review');
            await expect(page.locator('#google-reviews-list')).toContainText('Test Customer');
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
