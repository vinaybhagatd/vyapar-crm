/**
 * ClientHub
 * Phase 10.1 - OCR Model Wiring, Character Dictionary & Live Worker Dispatch
 *
 * Regression guard for the defect where the worker requested
 * ./vendor/ort/ch_PP-OCRv4_*_infer.onnx (absent), timed out after 2 s and silently
 * ran in fallback mode, and where index.html dispatched on msg.type while the
 * worker emits msg.status.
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

test.describe('Phase 10.1 - OCR Model Wiring & Live Worker Dispatch', () => {

    test('character dictionary matches the recognition model class count', async () => {
        const dictPath = path.join(PROJECT_ROOT, 'ocr-character-dict.js');
        expect(fs.existsSync(dictPath)).toBe(true);

        const code = fs.readFileSync(dictPath, 'utf8');
        const scope = {};
        new Function('self', code)(scope);
        const dict = scope.PPOCR_CHARACTER_DICT;

        // rec_ppocr_v4.onnx declares 6625 output classes: blank + 6623 keys + space.
        expect(Array.isArray(dict)).toBe(true);
        expect(dict.length).toBe(6625);
        expect(dict[0]).toBe('blank');
        expect(dict[dict.length - 1]).toBe(' ');

        // Task 10.4 ships the INT8 QDQ build (37.6 MB) instead of the 111.6 MB
        // float model. The quantised model keeps the same 6625-class output.
        const int8Path = path.join(PROJECT_ROOT, 'models/rec_ppocr_v4_int8.onnx');
        const floatPath = path.join(PROJECT_ROOT, 'models/rec_ppocr_v4.onnx');
        expect(fs.existsSync(int8Path)).toBe(true);

        const int8Bytes = fs.statSync(int8Path).size;
        expect(int8Bytes).toBeGreaterThan(1024 * 1024);
        expect(int8Bytes).toBeLessThan(50 * 1024 * 1024);
        if (fs.existsSync(floatPath)) {
            expect(int8Bytes).toBeLessThan(fs.statSync(floatPath).size);
        }

        const workerCode = fs.readFileSync(path.join(PROJECT_ROOT, 'ocr.worker.js'), 'utf8');
        expect(workerCode).toContain('./models/det_ppocr_v4.onnx');
        expect(workerCode).toContain('./models/rec_ppocr_v4_int8.onnx');
        expect(workerCode).not.toMatch(/REC_MODEL_PATH\s*=\s*'\.\/models\/rec_ppocr_v4\.onnx'/);
        expect(workerCode).not.toContain('vendor/ort/ch_PP-OCRv4');
    });

    test('capture controls exist and flat worker messages are applied live', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });

            await expect(page.locator('#ocr-image-input')).toHaveCount(1);
            await expect(page.locator('#ocr-pick-image-btn')).toHaveCount(1);

            await page.waitForFunction(() => {
                const el = document.querySelector('#clienthub-lead-panel');
                return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
            }, { timeout: 10000 });

            const applied = await page.evaluate(() => {
                const scope = window.Alpine.$data(document.getElementById('clienthub-lead-panel'));
                scope.handleWorkerMessage({
                    data: {
                        status: 'COMPLETE',
                        message: 'OCR completed with 1 bounding box(es) extracted',
                        text: 'Amit Rao\n+91 90000 11111',
                        boxes: [{ score: 0.99 }],
                        lead: {
                            name: 'Amit Rao',
                            email: '',
                            phone: '+91 90000 11111',
                            company: '',
                            rawText: 'Amit Rao\n+91 90000 11111'
                        },
                        validation: {
                            isValid: true,
                            confidence: 50,
                            fields: { name: true, email: false, phone: true, company: false }
                        }
                    }
                });
                return {
                    ocrStatus: scope.ocrStatus,
                    ocrText: scope.ocrText,
                    name: scope.lead.name,
                    phone: scope.lead.phone,
                    confidence: scope.validation.confidence,
                    boxCount: scope.boxes.length
                };
            });

            expect(applied.ocrStatus).toBe('COMPLETE');
            expect(applied.name).toBe('Amit Rao');
            expect(applied.phone).toBe('+91 90000 11111');
            expect(applied.confidence).toBe(50);
            expect(applied.boxCount).toBe(1);
            expect(applied.ocrText).toContain('Amit Rao');
        } finally {
            server.close();
        }
    });

    test('worker INIT loads the shipped ONNX models instead of falling back', async ({ page }) => {
        test.setTimeout(180000);
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });

            const ready = await page.evaluate(() => new Promise((resolve) => {
                const worker = new Worker('./ocr.worker.js');
                const timer = setTimeout(() => resolve({ timedOut: true }), 120000);

                worker.onmessage = (event) => {
                    const data = event.data || {};
                    if (data.status === 'READY' || data.status === 'ERROR') {
                        clearTimeout(timer);
                        worker.terminate();
                        resolve({ status: data.status, message: data.message });
                    }
                };
                worker.onerror = (err) => {
                    clearTimeout(timer);
                    resolve({ status: 'ERROR', message: String(err && err.message) });
                };
                worker.postMessage({ type: 'INIT', payload: {} });
            }));

            expect(ready.timedOut).toBeFalsy();
            expect(ready.status).toBe('READY');
            expect(ready.message).toContain('Models loaded');
            expect(ready.message).not.toContain('fallback');
        } finally {
            server.close();
        }
    });

    test('scanned card flows from the file input through the worker into the lead form', async ({ page }) => {
        test.setTimeout(240000);
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            await page.goto(`${url}/index.html`, { waitUntil: 'load' });

            await page.waitForFunction(
                () => (document.querySelector('#ocr-status') || {}).textContent === 'Status: READY',
                { timeout: 120000 }
            );

            await page.evaluate(async () => {
                const canvas = document.createElement('canvas');
                canvas.width = 900;
                canvas.height = 320;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.fillStyle = '#000000';
                ctx.font = 'bold 44px Arial';
                ctx.fillText('Rahul Sharma', 40, 80);
                ctx.font = '32px Arial';
                ctx.fillText('Sharma Retail & Logistics', 40, 140);
                ctx.fillText('+91 98765 43210', 40, 200);
                ctx.fillText('rahul@sharmatraders.in', 40, 260);

                const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
                const transfer = new DataTransfer();
                transfer.items.add(new File([blob], 'card.png', { type: 'image/png' }));

                const input = document.getElementById('ocr-image-input');
                input.files = transfer.files;
                input.dispatchEvent(new Event('change', { bubbles: true }));
            });

            await page.waitForFunction(
                () => (document.querySelector('#ocr-status') || {}).textContent === 'Status: COMPLETE',
                { timeout: 180000 }
            );

            expect(await page.locator('#lead-name').inputValue()).toBe('Rahul Sharma');
            expect(await page.locator('#lead-email').inputValue()).toBe('rahul@sharmatraders.in');
            expect((await page.locator('#lead-phone').inputValue()).replace(/\D/g, '')).toBe('919876543210');
            expect(await page.locator('#lead-company').inputValue()).toBe('Sharma Retail & Logistics');
            expect(await page.locator('#confidence').textContent()).toBe('100');
            expect(await page.locator('#is-valid').textContent()).toBe('Lead Ready');
        } finally {
            server.close();
        }
    });
});
