/**
 * ClientHub
 * Phase 12.6 - The outreach progress meter is real
 *
 * Guard for Task 12.6: the bar beside the WhatsApp queue counter used to be a
 * 0px transparent div with aria-hidden="true". It must now render a 6px track
 * with a semantic success fill, report the same number to assistive technology
 * that it paints, and move with the queue as leads are opened or the session is
 * reset.
 *
 * See docs/TASK-12.6-OUTREACH-PROGRESS.md.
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

async function barState(page) {
    return page.evaluate(() => {
        const track = document.querySelector('#outreach-progress');
        const fill = track.querySelector('.ch-progress__fill');
        const tb = track.getBoundingClientRect();
        const fb = fill.getBoundingClientRect();
        const tcs = getComputedStyle(track);
        const fcs = getComputedStyle(fill);
        return {
            track: {
                width: tb.width,
                height: tb.height,
                radius: tcs.borderTopLeftRadius,
                bg: tcs.backgroundColor,
                shadow: tcs.boxShadow,
                overflow: tcs.overflow,
                display: tcs.display,
                visible: tb.width > 0 && tb.height > 0
            },
            fill: {
                width: fb.width,
                height: fb.height,
                bg: fcs.backgroundColor,
                image: fcs.backgroundImage,
                radius: fcs.borderTopLeftRadius,
                transition: fcs.transitionProperty
            },
            role: track.getAttribute('role'),
            label: track.getAttribute('aria-label'),
            now: track.getAttribute('aria-valuenow'),
            min: track.getAttribute('aria-valuemin'),
            max: track.getAttribute('aria-valuemax'),
            text: track.getAttribute('aria-valuetext'),
            hidden: track.getAttribute('aria-hidden')
        };
    });
}

async function saveLead(page, name, phone) {
    await page.fill('#lead-name', name);
    await page.fill('#lead-phone', phone);
    await page.click('#save-lead-btn');
}

// The fill animates width over --ch-duration (120 ms). Measure only once the
// width has stopped changing, so the assertion is about geometry, not timing.
async function settledBarState(page) {
    let previous = await barState(page);
    for (let attempt = 0; attempt < 24; attempt += 1) {
        await page.waitForTimeout(50);
        const current = await barState(page);
        if (
            Math.abs(current.fill.width - previous.fill.width) < 0.5 &&
            current.now === previous.now
        ) {
            return current;
        }
        previous = current;
    }
    throw new Error(`progress fill did not settle: ${previous.fill.width}px at ${previous.now}%`);
}

test.describe('Phase 12.6 - Outreach progress meter', () => {

    test('is a real progressbar built from the token component', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const css = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        // Markup: component classes, no decorative aria-hidden, real ARIA meter.
        expect(html).toContain('id="outreach-progress" class="ch-progress"');
        expect(html).toContain('class="ch-progress__fill"');
        expect(html).not.toMatch(/id="outreach-progress"[^>]*aria-hidden/);
        expect(html).toMatch(/id="outreach-progress"[\s\S]{0,400}role="progressbar"/);
        expect(html).toContain(':aria-valuenow="getOutreachProgressPercent()"');
        expect(html).toContain('aria-valuemin="0"');
        expect(html).toContain('aria-valuemax="100"');
        expect(html).toContain('aria-valuetext');

        // The old bare track must be gone.
        expect(html).not.toContain('<div class="w-full rounded-full" aria-hidden="true">');

        // Component contract.
        expect(css).toContain('--ch-progress-height: 6px;');
        expect(css).toContain('--ch-progress-track: rgba(255, 255, 255, 0.12);');
        expect(css).toMatch(/\.ch-progress\s*\{[^}]*height:\s*var\(--ch-progress-height\)/);
        expect(css).toMatch(/\.ch-progress\s*\{[^}]*overflow:\s*hidden/);
        expect(css).toMatch(/\.ch-progress__fill\s*\{[^}]*background-color:\s*var\(--ch-success-fg\)/);
        expect(css).toMatch(/prefers-reduced-motion[\s\S]{0,120}\.ch-progress__fill/);

        // The changed token sheet must reach offline clients.
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v38-cache';");
        expect(sw).not.toContain('clienthub-v19-cache');
        expect(sw).toContain('"./src/styles/tokens.css"');
    });

    test('drops leads already opened this session from the queue', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await page.waitForFunction(() => Boolean(window.ClientHubWhatsAppQueue));

            const result = await page.evaluate(() => {
                const leads = [
                    { ID: 'A', Name: 'Alpha', Phone: '+919820445566', Status: 'NEW' },
                    { ID: 'B', Name: 'Beta', Phone: '+919820445567', Status: 'NEW' }
                ];
                const fresh = window.ClientHubWhatsAppQueue.buildOutreachQueueItems(leads, { status: 'ALL' });
                const after = window.ClientHubWhatsAppQueue.buildOutreachQueueItems(leads, {
                    status: 'ALL',
                    excludeIds: ['A']
                });
                return {
                    freshIds: fresh.items.map((item) => item.id),
                    freshEligible: fresh.eligibleCount,
                    afterIds: after.items.map((item) => item.id),
                    afterEligible: after.eligibleCount,
                    afterMatched: after.totalMatched
                };
            });

            expect(result.freshIds).toEqual(['A', 'B']);
            expect(result.freshEligible).toBe(2);
            expect(result.afterIds).toEqual(['B']);
            expect(result.afterEligible).toBe(1);
            expect(result.afterMatched).toBe(1);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('renders a visible empty meter at 0 % on phone and desktop', async ({ browser }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            for (const viewport of [{ width: 390, height: 844, mobile: true }, { width: 1280, height: 900, mobile: false }]) {
                const context = await browser.newContext({
                    viewport: { width: viewport.width, height: viewport.height },
                    isMobile: viewport.mobile,
                    hasTouch: viewport.mobile
                });
                const page = await context.newPage();
                await page.goto(`${url}/index.html`, { waitUntil: 'load' });
                await waitForAlpine(page);

                if (viewport.mobile) {
                    await page.click('#bottom-nav-whatsapp');
                    await expect(page.locator('#tab-panel-whatsapp')).toBeVisible();
                }

                const state = await barState(page);
                const expectedTrackBg = 'rgba(255, 255, 255, 0.12)';

                expect(state.role).toBe('progressbar');
                expect(state.label).toBe('Outreach queue progress');
                expect(state.min).toBe('0');
                expect(state.max).toBe('100');
                expect(state.hidden).toBeNull();
                expect(state.now, `empty queue must report 0 at ${viewport.width}px`).toBe('0');
                expect(state.text).toBe('0 of 0 opened');

                expect(state.track.visible, `track must be visible at ${viewport.width}px`).toBe(true);
                expect(state.track.height).toBe(6);
                expect(state.track.width).toBeGreaterThan(200);
                expect(state.track.radius).toBe('1000px');
                expect(state.track.bg).toBe(expectedTrackBg);
                expect(state.track.shadow).toBe('none');
                expect(state.track.overflow).toBe('hidden');

                expect(state.fill.width).toBe(0);
                expect(state.fill.height).toBe(6);
                expect(state.fill.transition).toBe('width');

                await context.close();
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('fills to 50 % for one opened of two and agrees with the counter', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            await page.evaluate(() => {
                window.__openedWhatsAppUrls = [];
                window.open = (urlStr) => {
                    window.__openedWhatsAppUrls.push(String(urlStr));
                    return { closed: false };
                };
            });

            // A second save in the same session would update the first lead
            // (activeLeadId is retained by design); a reload is what a user does
            // between unrelated leads, and it keeps IndexedDB persistence in play.
            await saveLead(page, 'Rohan Deshmukh', '+919820445566');
            await expect(page.locator('#queue-eligible-count')).toHaveText('1', { timeout: 10000 });

            await page.reload({ waitUntil: 'load' });
            await waitForAlpine(page);
            await page.evaluate(() => { window.open = () => ({ closed: false }); });

            await saveLead(page, 'Priya Nambiar', '+919820445567');
            await expect(page.locator('#queue-eligible-count')).toHaveText('2', { timeout: 10000 });

            await page.click('#open-next-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('1 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('1 left');

            await expect.poll(async () => (await barState(page)).now).toBe('50');
            const state = await settledBarState(page);
            expect(state.text).toBe('1 of 2 opened');
            expect(state.fill.width).toBeCloseTo(state.track.width / 2, 0);
            expect(state.fill.bg).toBe('rgb(134, 239, 172)'); // --ch-success-fg (dark theme)
            expect(state.fill.image).toBe('none');

            // The header names the next lead; the item shape is lowercase, so a
            // stale `.Name` lookup would leave a dangling "Next: " (fixed here).
            await expect(page.locator('#queue-next-lead')).toHaveText(/· Next: (Rohan Deshmukh|Priya Nambiar)$/);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('completes at 100 % and reset returns the meter to 0 %', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForAlpine(page);

            await page.evaluate(() => {
                window.open = () => ({ closed: false });
            });

            // A second save in the same session would update the first lead
            // (activeLeadId is retained by design); a reload is what a user does
            // between unrelated leads, and it keeps IndexedDB persistence in play.
            await saveLead(page, 'Rohan Deshmukh', '+919820445566');
            await expect(page.locator('#queue-eligible-count')).toHaveText('1', { timeout: 10000 });

            await page.reload({ waitUntil: 'load' });
            await waitForAlpine(page);
            await page.evaluate(() => { window.open = () => ({ closed: false }); });

            await saveLead(page, 'Priya Nambiar', '+919820445567');
            await expect(page.locator('#queue-eligible-count')).toHaveText('2', { timeout: 10000 });

            await page.click('#open-next-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('1 opened this session');
            await page.click('#open-next-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('2 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('0 left');

            await expect.poll(async () => (await barState(page)).now).toBe('100');
            const full = await settledBarState(page);
            expect(full.text).toBe('2 of 2 opened');
            expect(full.fill.width).toBeCloseTo(full.track.width, 0);
            expect(full.fill.height).toBe(6);

            // Reset is visible after opening and restores an empty, ready queue.
            const reset = page.locator('#reset-outreach-session-btn');
            await expect(reset).toBeVisible();
            await reset.click();

            await expect.poll(async () => (await barState(page)).now).toBe('0');
            const resetState = await settledBarState(page);
            expect(resetState.fill.width).toBe(0);
            expect(resetState.text).toBe('0 of 2 opened');
            await expect(page.locator('#queue-session-progress')).toContainText('0 opened this session');
            await expect(page.locator('#queue-eligible-count')).toHaveText('2');
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
