/**
 * ClientHub
 * Phase 10.9 - OCR init budgets and first-run loading feedback
 *
 * Guard for the defect where a cold first visit fell back to offline mode on a slow
 * link: the 30 s detector budget also had to carry the ~29.5 MB ORT WASM runtime
 * that ORT fetches lazily inside the first InferenceSession.create, so the phase
 * payload was 34.3 MB and needed ~62 s at the measured ~550 KB/s.
 *
 * Acceptance is structural on purpose: CI cannot reproduce a slow network, so the
 * property asserted is "each phase budget covers its real payload at the documented
 * floor speed", computed from the files on disk.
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

const WORKER_PATH = path.join(PROJECT_ROOT, 'ocr.worker.js');
const JSEP_WASM = path.join(PROJECT_ROOT, 'vendor', 'ort', 'ort-wasm-simd-threaded.jsep.wasm');
const DET_MODEL = path.join(PROJECT_ROOT, 'models', 'det_ppocr_v4.onnx');
const REC_MODEL = path.join(PROJECT_ROOT, 'models', 'rec_ppocr_v4_int8.onnx');

function readConstant(source, name) {
    const match = new RegExp(`${name}\\s*=\\s*(\\d+)`).exec(source);
    expect(match, `${name} must be a numeric constant in ocr.worker.js`).not.toBeNull();
    return Number(match[1]);
}

test.describe('Phase 10.9 - OCR init budgets', () => {

    test('each init budget covers its real phase payload at the documented floor', () => {
        const worker = fs.readFileSync(WORKER_PATH, 'utf8');

        const floor = readConstant(worker, 'INIT_BUDGET_FLOOR_BYTES_PER_SEC');
        const detBudgetMs = readConstant(worker, 'DET_INIT_TIMEOUT_MS');
        const recBudgetMs = readConstant(worker, 'REC_INIT_TIMEOUT_MS');

        // The documented design floor is a slow 2 Mbit/s connection.
        expect(floor).toBe(250000);

        for (const file of [JSEP_WASM, DET_MODEL, REC_MODEL]) {
            expect(fs.existsSync(file), `${path.basename(file)} must exist`).toBe(true);
        }

        // The detector phase carries the ORT runtime plus the detector graph.
        const detPayload = fs.statSync(JSEP_WASM).size + fs.statSync(DET_MODEL).size;
        const recPayload = fs.statSync(REC_MODEL).size;

        const detCapacity = (detBudgetMs / 1000) * floor;
        const recCapacity = (recBudgetMs / 1000) * floor;

        expect(detPayload).toBeGreaterThan(30 * 1024 * 1024); // guards the wasm+model accounting
        expect(detCapacity).toBeGreaterThanOrEqual(detPayload);
        expect(recCapacity).toBeGreaterThanOrEqual(recPayload);

        // The old 30 s / 120 s pair must not come back.
        expect(detBudgetMs).toBeGreaterThanOrEqual(120000);
        expect(recBudgetMs).toBeGreaterThanOrEqual(240000);
    });

    test('the worker reports init phases before READY', async ({ page }) => {
        test.setTimeout(180000);
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });

            const sequence = await page.evaluate(() => new Promise((resolve) => {
                const messages = [];
                const worker = new Worker('./ocr.worker.js');
                const finish = () => resolve(messages);
                const timer = setTimeout(() => {
                    messages.push({ status: 'TIMEOUT' });
                    finish();
                }, 170000);

                worker.onmessage = (event) => {
                    const data = (event && event.data) || {};
                    messages.push({ status: data.status, phase: data.phase, message: data.message });
                    if (data.status === 'READY' || data.status === 'ERROR') {
                        clearTimeout(timer);
                        finish();
                    }
                };
                worker.onerror = (err) => {
                    clearTimeout(timer);
                    messages.push({ status: 'ERROR', message: String((err && err.message) || err) });
                    finish();
                };

                worker.postMessage({ type: 'INIT', payload: {} });
            }));

            const ready = sequence.find((m) => m.status === 'READY');
            expect(ready, 'worker must reach READY').toBeTruthy();
            expect(ready.message).toContain('Models loaded and sessions created successfully');

            const progress = sequence.filter((m) => m.status === 'INIT_PROGRESS');
            expect(progress.length).toBeGreaterThanOrEqual(1);
            expect(progress[0].phase).toBe('detector');
            expect(progress.every((m) => typeof m.message === 'string' && m.message.length > 0)).toBe(true);

            // Progress must arrive before READY, not after it.
            const firstProgressIndex = sequence.findIndex((m) => m.status === 'INIT_PROGRESS');
            const readyIndex = sequence.findIndex((m) => m.status === 'READY');
            expect(firstProgressIndex).toBeGreaterThanOrEqual(0);
            expect(firstProgressIndex).toBeLessThan(readyIndex);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('surfaces the first-run loading hint without touching the status badge', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        try {
            // Replace Worker so the app stays in LOADING and we can drive messages by hand.
            await page.addInitScript(() => {
                class FakeWorker {
                    constructor() { window.__fakeWorker = this; }
                    postMessage() { /* no-op: init never completes */ }
                    terminate() { }
                }
                window.Worker = FakeWorker;
            });

            await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            await page.waitForFunction(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
            });

            await expect(page.locator('#ocr-status')).toHaveText('Status: LOADING');
            await expect(page.locator('#ocr-loading-hint')).toBeHidden();

            await page.evaluate(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                const data = window.Alpine.$data(el);
                data.handleWorkerMessage({
                    data: {
                        status: 'INIT_PROGRESS',
                        phase: 'detector',
                        message: 'Loading OCR engine (first run ~34 MB)'
                    }
                });
            });

            const hint = page.locator('#ocr-loading-hint');
            await expect(hint).toBeVisible();
            await expect(hint).toContainText('first run');
            // The badge must stay on the status word, because three specs compare it exactly.
            await expect(page.locator('#ocr-status')).toHaveText('Status: LOADING');

            await page.evaluate(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                const data = window.Alpine.$data(el);
                data.handleWorkerMessage({
                    data: { status: 'READY', message: 'Models loaded and sessions created successfully' }
                });
            });

            await expect(page.locator('#ocr-status')).toHaveText('Status: READY');
            await expect(hint).toBeHidden();
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('precaches only the ORT variant actually used and bumps the cache', () => {
        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

        expect(sw).toContain('"./vendor/ort/ort-wasm-simd-threaded.jsep.wasm"');
        expect(sw).toContain('"./models/det_ppocr_v4.onnx"');
        expect(sw).toContain('"./models/rec_ppocr_v4_int8.onnx"');

        // The three never-requested variants must not be precached any more.
        expect(sw).not.toContain('"./vendor/ort/ort-wasm-simd-threaded.asyncify.wasm"');
        expect(sw).not.toContain('"./vendor/ort/ort-wasm-simd-threaded.jspi.wasm"');
        expect(sw).not.toContain('"./vendor/ort/ort-wasm-simd-threaded.wasm"');

        // They stay in the repository so an online runtime fetch still works.
        for (const name of ['ort-wasm-simd-threaded.asyncify.wasm', 'ort-wasm-simd-threaded.jspi.wasm', 'ort-wasm-simd-threaded.wasm']) {
            expect(fs.existsSync(path.join(PROJECT_ROOT, 'vendor', 'ort', name)), `${name} must remain on disk`).toBe(true);
        }

        expect(sw).toContain("const CACHE_NAME = 'clienthub-v32-cache';");
        expect(sw).not.toContain('clienthub-v15-cache');
    });

    test('keeps the shell markup clean after the hint element was added', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');

        expect(html).not.toContain('<style');
        const afterClose = html.slice(html.indexOf('</html>') + '</html>'.length).trim();
        expect(afterClose).toBe('');

        expect(html.split('id="ocr-loading-hint"').length - 1).toBe(1);
        expect(html.split('id="ocr-status"').length - 1).toBe(1);

        const scriptSrcs = Array.from(html.matchAll(/<script[^>]+src="([^"]+)"/g), (m) => m[1]);
        for (const src of scriptSrcs) {
            expect(src.startsWith('http')).toBe(false);
            expect(src.startsWith('/')).toBe(false);
        }
    });
});
