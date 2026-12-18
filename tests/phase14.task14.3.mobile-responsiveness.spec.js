/**
 * ClientHub
 * Phase 14.3 - Mobile responsiveness follow-up
 *
 * Guard for the remaining mobile gaps found in the 320 / 390 / 768 / 1280 audit:
 *   - CRM and WhatsApp controls keep a 44 px touch target on compact / coarse screens
 *   - checkboxes keep a 44 px label row with a visible 20 px box
 *   - the scanner collapses above the workspace tabs outside Capture on phones, while
 *     staying visible on Capture and on desktop (>= 640 px)
 *   - the 320 px scanner dock keeps "Scan Card" on one line without overflowing
 *   - the shell still ships local-only under the bumped offline cache
 *
 * See docs/TASK-14.3-MOBILE-RESPONSIVENESS.md.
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
            const relPath = decodeURIComponent(urlPath).replace(/^\/+/, '') || 'index.html';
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

async function seedMobileData(page) {
    await page.evaluate(async () => {
        const lead = {
            ID: 'lead_mobile_143',
            Name: 'Meera Nair',
            Business: 'Nair Logistics',
            Phone: '+91 98204 77889',
            Email: 'meera@nairlogistics.in',
            City: 'Thane',
            Niche: 'Logistics',
            Status: 'NEW',
            FollowUpDate: '2026-12-18'
        };
        if (window.ClientHubLeadStore && typeof window.ClientHubLeadStore.saveLead === 'function') {
            await window.ClientHubLeadStore.saveLead(lead);
        }
        const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
        if (typeof data.refreshSavedLeads === 'function') {
            await data.refreshSavedLeads();
        }
        if (!Array.isArray(data.savedLeads) || data.savedLeads.length === 0) {
            data.savedLeads = [lead];
        }
        data.googleReviewsConfig.businessName = 'Nair Logistics';
        data.googleReviewsConfig.placeId = 'ChIJTestPlace';
        data.saveGoogleReviewsConfig();
        data.savedLeadsSearchQuery = 'Meera';
        data.queuedContactedIds = ['lead_mobile_143'];
    });
}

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
        const ids = elements.map((el) => el.id).filter(Boolean);
        const texts = elements.map((el) => (el.textContent || '').trim().replace(/\s+/g, ' '));
        return {
            missingScope: false,
            count: elements.length,
            failures,
            checkRows,
            ids,
            texts,
            overflow: document.documentElement.scrollWidth > window.innerWidth
        };
    }, panelSelector);
}

test.describe('Phase 14.3 - Mobile responsiveness follow-up', () => {

    test('ships local touch-target helpers under the bumped offline cache', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const css = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        expect(html).not.toContain('<style');
        const afterClose = html.slice(html.indexOf('</html>') + '</html>'.length).trim();
        expect(afterClose).toBe('');

        // Token sheet stays local and after the vendored Tailwind build.
        const tailwindAt = html.indexOf('href="vendor/tailwind.css"');
        const tokensAt = html.indexOf('href="src/styles/tokens.css"');
        expect(tailwindAt).toBeGreaterThan(-1);
        expect(tokensAt).toBeGreaterThan(tailwindAt);
        expect(html).not.toMatch(/(?:href|src)="(?:https?:)?\/\//);

        // The two Task 14.3 classes are declared at top level and applied to the
        // controls surfaced by the responsive audit.
        expect(css).toMatch(/^\.ch-tap\s*\{/m);
        expect(css).toMatch(/^\.ch-check\s*\{/m);
        expect(css).toContain('min-width: var(--ch-tap-target);');
        expect(css).toContain('min-height: var(--ch-tap-target);');

        for (const id of ['export-csv-btn', 'export-json-btn', 'refresh-leads-btn',
            'open-google-review-link', 'clear-saved-leads-filters-btn', 'open-next-queue-btn',
            'batch-open-queue-btn', 'reset-outreach-session-btn']) {
            const tag = html.match(new RegExp(`id="${id}"[\\s\\S]{0,400}?class="([^"]*)"`));
            expect(tag, `${id} must exist`).not.toBeNull();
            expect(tag[1], `${id} must use .ch-tap`).toContain('ch-tap');
        }
        for (const id of ['queue-due-only-checkbox', 'queue-auto-mark-contacted']) {
            expect(html).toContain(`id="${id}"`);
        }
        expect((html.match(/class="ch-check /g) || []).length).toBe(2);

        // The scanner only collapses on compact viewports outside Capture.
        expect(html).toContain('x-show="!isCompactViewport || activeTab === \'capture\'"');

        // Precached shell assets changed, so the offline cache advances.
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v29-cache';");
        expect(sw).not.toContain('clienthub-v27-cache');
        expect(sw).toContain('"./src/styles/tokens.css"');
    });

    test('hides the scanner outside Capture on phones and keeps it on desktop', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const viewport of [{ width: 320, height: 720 }, { width: 390, height: 844 }]) {
                const context = await browser.newContext({
                    viewport,
                    isMobile: true,
                    hasTouch: true
                });
                const page = await context.newPage();
                const pageErrors = [];
                page.on('pageerror', (err) => pageErrors.push(err.message));
                try {
                    await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                    await waitForAlpine(page);

                    const scanner = page.locator('#ch-card-scanner');
                    await expect(scanner).toBeVisible();
                    const capture = await page.evaluate(() => {
                        const scanner = document.querySelector('#ch-card-scanner');
                        const tabs = document.querySelector('#workspace-tablist');
                        return {
                            scannerHeight: Math.round(scanner.getBoundingClientRect().height),
                            tabsTop: Math.round(tabs.getBoundingClientRect().top + window.scrollY)
                        };
                    });
                    expect(capture.scannerHeight).toBeGreaterThanOrEqual(400);

                    await page.click('#tab-crm');
                    await expect(page.locator('#tab-panel-crm')).toBeVisible();
                    await expect(scanner).toBeHidden();
                    const crmTabsTop = await page.evaluate(
                        () => Math.round(document.querySelector('#workspace-tablist').getBoundingClientRect().top + window.scrollY)
                    );
                    // Hiding the scanner must reclaim the bulk of its vertical block above the tabs.
                    // A 64 px tolerance covers sibling gap collapse / async OCR hint changes.
                    expect(capture.tabsTop - crmTabsTop).toBeGreaterThanOrEqual(capture.scannerHeight - 64);

                    await page.click('#tab-whatsapp');
                    await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();
                    await expect(scanner).toBeHidden();

                    await page.click('#tab-capture');
                    await expect(page.locator('#tab-panel-capture')).toBeVisible();
                    await expect(scanner).toBeVisible();
                    expect(pageErrors).toEqual([]);
                } finally {
                    await context.close();
                }
            }

            const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
            const page = await desktop.newPage();
            try {
                await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                await waitForAlpine(page);
                await expect(page.locator('#ch-card-scanner')).toBeVisible();
                await page.click('#tab-crm');
                await expect(page.locator('#ch-card-scanner')).toBeVisible();
                await page.click('#tab-whatsapp');
                await expect(page.locator('#ch-card-scanner')).toBeVisible();
            } finally {
                await desktop.close();
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('keeps CRM and WhatsApp controls at 44 px on 320 and 390 px phones', async ({ browser }) => {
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
                    await seedMobileData(page);

                    await page.click('#tab-crm');
                    await expect(page.locator('#tab-panel-crm')).toBeVisible();
                    for (const sel of ['#export-csv-btn', '#export-json-btn', '#refresh-leads-btn',
                        '#open-google-review-link', '#clear-saved-leads-filters-btn',
                        '[data-whatsapp-lead]', '[data-google-review-request]', '[data-status-select]']) {
                        await expect(page.locator(sel).first(), `${sel} must be visible at ${viewport.width}px`).toBeVisible();
                    }
                    const editCount = await page.locator('#saved-leads-list button').evaluateAll(
                        (els) => els.filter((el) => el.textContent.trim() === 'Edit').length
                    );
                    expect(editCount).toBeGreaterThanOrEqual(1);

                    const crm = await measurePanelControls(page, '#tab-panel-crm');
                    expect(crm.missingScope).toBe(false);
                    expect(crm.failures, `CRM controls at ${viewport.width}px`).toEqual([]);
                    expect(crm.overflow).toBe(false);
                    expect(crm.count).toBeGreaterThanOrEqual(15);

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

    test('keeps Scan Card on one line inside the 320 px dock without overflow', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const context = await browser.newContext({
            viewport: { width: 320, height: 720 },
            isMobile: true,
            hasTouch: true
        });
        const page = await context.newPage();
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);
            await expect(page.locator('#scan-card-btn')).toBeVisible();

            const dock = await page.evaluate(() => {
                const btn = document.querySelector('#scan-card-btn');
                const range = document.createRange();
                range.selectNodeContents(btn);
                const lineTops = [...range.getClientRects()].map((r) => Math.round(r.top));
                const btnRect = btn.getBoundingClientRect();
                const shutter = document.querySelector('#scan-shutter-btn').getBoundingClientRect();
                const dockEl = document.querySelector('.ch-hs-dock');
                const dockRect = dockEl.getBoundingClientRect();
                const cs = getComputedStyle(btn);
                return {
                    label: btn.textContent.trim(),
                    width: Math.round(btnRect.width),
                    height: Math.round(btnRect.height),
                    lineCount: new Set(lineTops).size,
                    whiteSpace: cs.whiteSpace,
                    shutterWidth: Math.round(shutter.width),
                    shutterHeight: Math.round(shutter.height),
                    dockLeft: Math.round(dockRect.left),
                    dockRight: Math.round(dockRect.right),
                    dockHeight: Math.round(dockRect.height),
                    dockOverflow: dockEl.scrollWidth > dockEl.clientWidth + 1,
                    viewportWidth: window.innerWidth,
                    pageOverflow: document.documentElement.scrollWidth > window.innerWidth
                };
            });

            expect(dock.label).toBe('Scan Card');
            expect(dock.lineCount).toBe(1);
            expect(dock.whiteSpace).toBe('nowrap');
            expect(dock.width).toBeGreaterThanOrEqual(44);
            expect(dock.height).toBeGreaterThanOrEqual(44);
            expect(dock.shutterWidth).toBe(72);
            expect(dock.shutterHeight).toBe(72);
            expect(dock.dockLeft).toBeGreaterThanOrEqual(0);
            expect(dock.dockRight).toBeLessThanOrEqual(dock.viewportWidth);
            expect(dock.dockOverflow).toBe(false);
            expect(dock.pageOverflow).toBe(false);
            expect(pageErrors).toEqual([]);
        } finally {
            await context.close();
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
