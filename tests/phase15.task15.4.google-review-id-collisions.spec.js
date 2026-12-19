/**
 * ClientHub
 * Phase 15.4 - Google review ID collision fix
 *
 * Guard for the Task 15.4 fix:
 *   - generated review IDs include millisecond timestamp, monotonic sequence and
 *     random entropy, so rapid same-second additions / imports never collide
 *   - explicit IDs and stored legacy IDs stay untouched across load / save
 *   - rapid UI review creation renders distinct Alpine-keyed rows with zero page
 *     errors and status updates touch only the selected review
 *   - the precached helper ships under the bumped offline cache
 *
 * See docs/TASK-15.4-GOOGLE-REVIEW-ID-COLLISIONS.md.
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const googleReviews = require('../google-reviews.js');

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

async function waitForReviewApp(page) {
    await page.waitForFunction(() => {
        const el = document.querySelector('#clienthub-lead-panel');
        return Boolean(window.ClientHubGoogleReviews && window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
    }, null, { timeout: 20000 });
}

const GENERATED_ID_PATTERN = /^review_\d{17}_[0-9a-z]+_[0-9a-z]{6}$/;

test.describe('Phase 15.4 - Google review ID collision fix', () => {

    test('normalizeReview generates distinct IDs for the same timestamp and preserves explicit IDs', () => {
        const fixedNow = '2026-12-19T10:00:00.000Z';
        const ids = new Set();

        for (let i = 0; i < 200; i += 1) {
            const review = googleReviews.normalizeReview(
                { Author: `Reviewer ${i}`, Rating: (i % 5) + 1 },
                { nowIso: fixedNow }
            );
            expect(review.ID).toMatch(GENERATED_ID_PATTERN);
            expect(review.ID.startsWith('review_20261219100000000_')).toBe(true);
            expect(review.CreatedAt).toBe(fixedNow);
            expect(review.UpdatedAt).toBe(fixedNow);
            ids.add(review.ID);
        }
        expect(ids.size).toBe(200);

        // Milliseconds still occupy the timestamp segment.
        const nearSecond = googleReviews.normalizeReview(
            { Author: 'Near second', Rating: 4 },
            { nowIso: '2026-12-19T10:00:00.999Z' }
        );
        expect(nearSecond.ID).toMatch(/^review_20261219100000999_[0-9a-z]+_[0-9a-z]{6}$/);

        // Explicit uppercase / lowercase IDs win over generation.
        expect(googleReviews.normalizeReview(
            { ID: 'legacy_review_42', Author: 'Legacy' },
            { nowIso: fixedNow }
        ).ID).toBe('legacy_review_42');
        expect(googleReviews.normalizeReview(
            { id: '  custom  id  ', Author: 'Custom' },
            { nowIso: fixedNow }
        ).ID).toBe('custom id');
    });

    test('parseReviewImport and saveReviews / loadReviews keep generated, explicit and legacy IDs stable', () => {
        const memory = new Map();
        const storage = {
            getItem: (key) => (memory.has(key) ? memory.get(key) : null),
            setItem: (key, value) => { memory.set(key, String(value)); }
        };

        const parsed = googleReviews.parseReviewImport(JSON.stringify([
            { Author: 'Import One', Rating: 5 },
            { Author: 'Import Two', Rating: 4 },
            { ID: 'explicit_import', Author: 'Import Three', Rating: 3 },
            { ID: 'review_20260101000000', Author: 'Legacy Import', Rating: 2 }
        ]));
        expect(parsed).toHaveLength(4);
        const ids = parsed.map((review) => review.ID);
        expect(new Set(ids).size).toBe(4);
        expect(ids[0]).toMatch(GENERATED_ID_PATTERN);
        expect(ids[1]).toMatch(GENERATED_ID_PATTERN);
        expect(ids[2]).toBe('explicit_import');
        expect(ids[3]).toBe('review_20260101000000');

        const saved = googleReviews.saveReviews(parsed, storage);
        expect(saved.map((review) => review.ID)).toEqual(ids);

        const loaded = googleReviews.loadReviews(storage);
        expect(loaded.map((review) => review.ID)).toEqual(ids);

        const next = googleReviews.normalizeReview({ Author: 'After reload', Rating: 5 });
        expect(ids).not.toContain(next.ID);
        const savedAgain = googleReviews.saveReviews([next].concat(loaded), storage);
        expect(savedAgain.map((review) => review.ID)).toEqual([next.ID].concat(ids));
        expect(googleReviews.loadReviews(storage).map((review) => review.ID)).toEqual([next.ID].concat(ids));

        // Legacy records already in storage keep their original IDs on load.
        memory.set(googleReviews.REVIEWS_KEY, JSON.stringify([
            {
                ID: 'review_20250101010203',
                Author: 'Legacy Stored',
                Rating: 5,
                Status: 'PENDING',
                CreatedAt: '2025-01-01T01:02:03.000Z'
            }
        ]));
        expect(googleReviews.loadReviews(storage).map((review) => review.ID)).toEqual(['review_20250101010203']);
    });

    test('rapid UI review creation in the same second renders distinct rows with zero page errors', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        try {
            await page.setViewportSize({ width: 1280, height: 1000 });
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await waitForReviewApp(page);
            await page.waitForTimeout(250);
            await page.click('#tab-crm');
            await expect(page.locator('#tab-panel-crm')).toBeVisible();

            // Five reviews created synchronously, all in the same second/ms window.
            await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                for (let i = 0; i < 5; i += 1) {
                    data.googleReviewDraft.author = `Rapid ${i}`;
                    data.googleReviewDraft.text = `Same second review ${i}`;
                    data.googleReviewDraft.rating = (i % 5) + 1;
                    data.addGoogleReview();
                }
            });
            await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(5);
            await expect(page.locator('#google-review-count')).toHaveText('5');
            await expect(page.locator('#google-review-average')).toHaveText('3');
            await expect(page.locator('#google-review-pending')).toHaveText('5');
            await expect(page.locator('#google-review-negative')).toHaveText('2');

            const readRows = async () => page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#clienthub-lead-panel'));
                const rows = [...document.querySelectorAll('#google-reviews-list [data-google-review-id]')].map((row) => ({
                    id: row.getAttribute('data-google-review-id'),
                    status: row.querySelector('select').value,
                    text: row.textContent.replace(/\s+/g, ' ').trim()
                }));
                const stored = JSON.parse(localStorage.getItem('clienthub_google_reviews') || '[]');
                return {
                    stateIds: data.googleReviews.map((review) => review.ID),
                    rows,
                    storedIds: stored.map((review) => review.ID),
                    storedStatuses: stored.map((review) => ({ id: review.ID, status: review.Status }))
                };
            });

            const first = await readRows();
            expect(first.rows).toHaveLength(5);
            const rapidIds = first.rows.map((row) => row.id);
            for (const id of rapidIds) expect(id).toMatch(GENERATED_ID_PATTERN);
            expect(new Set(rapidIds).size).toBe(5);
            expect(new Set(first.stateIds).size).toBe(5);
            expect(first.storedIds).toEqual(rapidIds);
            for (let i = 0; i < 5; i += 1) {
                expect(first.rows.some((row) => row.text.includes(`Rapid ${i}`))).toBe(true);
            }

            // Updating one row's status only touches the review with that ID.
            const firstId = rapidIds[0];
            await page.locator('#google-reviews-list [data-google-review-id]').first().locator('select').selectOption('RESOLVED');
            await expect(page.locator('#google-review-pending')).toHaveText('4');
            const afterStatus = await readRows();
            expect(afterStatus.rows.map((row) => row.status)).toEqual(['RESOLVED', 'PENDING', 'PENDING', 'PENDING', 'PENDING']);
            expect(afterStatus.storedStatuses.find((item) => item.id === firstId).status).toBe('RESOLVED');
            expect(afterStatus.storedStatuses.filter((item) => item.status === 'PENDING')).toHaveLength(4);

            // Normal UI form add still works after the rapid batch.
            await page.fill('#google-review-author', 'Clicked Customer');
            await page.fill('#google-review-text', 'Added through the form');
            await page.selectOption('#google-review-rating', '3');
            await page.click('#add-google-review');
            await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(6);
            await expect(page.locator('#google-review-count')).toHaveText('6');
            await expect(page.locator('#google-review-average')).toHaveText('3');
            await expect(page.locator('#google-review-pending')).toHaveText('5');

            const afterClick = await readRows();
            const allIds = afterClick.rows.map((row) => row.id);
            expect(allIds).toHaveLength(6);
            expect(new Set(allIds).size).toBe(6);
            for (const id of allIds) expect(id).toMatch(GENERATED_ID_PATTERN);
            expect(afterClick.rows.some((row) => row.text.includes('Clicked Customer'))).toBe(true);
            expect(afterClick.storedIds).toEqual(allIds);

            // Reload keeps every generated ID and status stable.
            await page.reload({ waitUntil: 'load' });
            await waitForReviewApp(page);
            await page.waitForTimeout(200);
            await page.click('#tab-crm');
            await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(6);
            const afterReload = await readRows();
            expect(afterReload.rows.map((row) => row.id)).toEqual(allIds);
            expect(afterReload.rows.map((row) => row.status)).toEqual(beforeReloadStatus(afterClick.rows));
            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('ships the bumped offline cache and keeps the helper precached', () => {
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
        const source = fs.readFileSync(path.join(PROJECT_ROOT, 'google-reviews.js'), 'utf8');
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');

        expect(sw).toContain("const CACHE_NAME = 'clienthub-v32-cache';");
        expect(sw).not.toContain('clienthub-v31-cache');
        expect(sw).toContain('"./google-reviews.js"');
        expect(source).toContain('function buildReviewId(nowIso)');
        expect(source).toContain('reviewIdSequence += 1;');
        expect(source).toContain('ID: cleanText(src.ID || src.id) || buildReviewId(nowIso)');
        expect(source).not.toContain("slice(0, 14)");
        expect(html).not.toContain('<style');
        expect(html).not.toMatch(/(?:href|src)="(?:https?:)?\/\//);
    });
});

function beforeReloadStatus(rows) {
    return rows.map((row) => row.status);
}
