/**
 * ClientHub
 * Phase 10.5 - OCR Accuracy Breadth
 *
 * Guards the deterministic conditioning that runs before detection:
 *   - skew estimate + bilinear deskew for photographed / rotated cards
 *   - percentile contrast lift for under-exposed photos
 *   - non-Latin dictionary and CTC decoding (CJK)
 *
 * Straight, well-lit cards must remain byte-for-byte untouched, which is why
 * the unit tests assert both the "changed" and the "unchanged" paths.
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const WORKER_PATH = path.join(PROJECT_ROOT, 'ocr.worker.js');
const PREPROCESS_PATH = path.join(PROJECT_ROOT, 'ocr-image-preprocess.js');
const DICT_PATH = path.join(PROJECT_ROOT, 'ocr-character-dict.js');
const PREPROCESS = require('../ocr-image-preprocess.js');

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

            const stat = fs.statSync(filePath);
            res.writeHead(200, {
                'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
                'Content-Length': stat.size
            });
            fs.createReadStream(filePath).pipe(res);
        });

        server.listen(0, '127.0.0.1', () => {
            resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
        });
    });
}

function buildCard({ width = 600, height = 300 } = {}) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
    }

    const rect = (x0, y0, x1, y1, value) => {
        for (let y = Math.max(0, y0); y < Math.min(height, y1); y += 1) {
            for (let x = Math.max(0, x0); x < Math.min(width, x1); x += 1) {
                const idx = (y * width + x) * 4;
                data[idx] = value;
                data[idx + 1] = value;
                data[idx + 2] = value;
            }
        }
    };

    // Six text-like rows of varying length.
    rect(40, 60, 520, 72, 0);
    rect(40, 90, 420, 100, 0);
    rect(40, 130, 470, 142, 0);
    rect(40, 160, 300, 168, 0);
    rect(40, 200, 520, 212, 0);
    rect(40, 230, 380, 238, 0);

    return { data, width, height };
}

function applyShadow(image, strength) {
    const { data, width, height } = image;
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const factor = 1 - (strength * (((x / width) * 0.4) + ((y / height) * 0.6)));
            const idx = (y * width + x) * 4;
            for (let channel = 0; channel < 3; channel += 1) {
                data[idx + channel] = Math.max(0, Math.min(255, data[idx + channel] * factor));
            }
        }
    }
    return image;
}

function extractFunctionSource(source, name) {
    const start = source.indexOf(`function ${name}(`);
    if (start === -1) throw new Error(`Could not locate function ${name}`);

    let depth = 0;
    for (let i = source.indexOf('{', start); i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        else if (source[i] === '}') {
            depth -= 1;
            if (depth === 0) return source.slice(start, i + 1);
        }
    }
    throw new Error(`Unbalanced braces while extracting function ${name}`);
}

test.describe('Phase 10.5 - OCR Accuracy Breadth', () => {

    test('skew estimation and bilinear rotation recover synthetic card angles', () => {
        for (const angle of [0, 4, -6, 9, 12]) {
            const card = buildCard();
            const rotated = angle === 0 ? card : PREPROCESS.rotateImageData(card, angle);
            const estimate = PREPROCESS.estimateSkewAngle(rotated);

            expect(Math.abs(estimate - angle)).toBeLessThanOrEqual(1);
            if (angle === 0) expect(estimate).toBe(0);
        }

        const rotated = PREPROCESS.rotateImageData(buildCard(), 8);
        const skew = PREPROCESS.estimateSkewAngle(rotated);
        expect(Math.abs(skew - 8)).toBeLessThanOrEqual(1);

        const corrected = PREPROCESS.rotateImageData(rotated, -skew);
        expect(PREPROCESS.estimateSkewAngle(corrected)).toBe(0);
    });

    test('illumination normalization lifts under-exposed photos only', () => {
        const lowContrast = buildCard({ width: 200, height: 100 });
        for (let i = 0; i < lowContrast.data.length; i += 4) {
            for (let channel = 0; channel < 3; channel += 1) {
                lowContrast.data[i + channel] = Math.round(110 + (lowContrast.data[i + channel] * 0.3));
            }
        }

        const lifted = PREPROCESS.normalizeIllumination(lowContrast);
        expect(lifted.changed).toBe(true);

        let min = 255;
        let max = 0;
        for (let i = 0; i < lifted.imageData.data.length; i += 4) {
            min = Math.min(min, lifted.imageData.data[i]);
            max = Math.max(max, lifted.imageData.data[i]);
        }
        expect(min).toBeLessThanOrEqual(5);
        expect(max).toBeGreaterThanOrEqual(250);

        const cleanInput = buildCard();
        const clean = PREPROCESS.normalizeIllumination(cleanInput);
        expect(clean.changed).toBe(false);
        expect(clean.imageData).toBe(cleanInput);
    });

    test('conditioning combines shadow, rotation and contrast for photo-like input', () => {
        const card = buildCard();
        const shadowed = applyShadow(card, 0.55);
        const rotated = PREPROCESS.rotateImageData(shadowed, 6);

        const preprocessed = PREPROCESS.preprocessImageData(rotated);
        expect(preprocessed.rotationApplied).toBe(true);
        expect(Math.abs(preprocessed.skewAngle - 6)).toBeLessThanOrEqual(1.5);
        expect(preprocessed.imageData.width).toBe(rotated.width);
        expect(preprocessed.imageData.height).toBe(rotated.height);

        const straight = PREPROCESS.preprocessImageData(buildCard());
        expect(straight.rotationApplied).toBe(false);
        expect(straight.contrastNormalized).toBe(false);
        expect(straight.skewAngle).toBe(0);
    });

    test('CJK dictionary classes survive CTC decoding', () => {
        const code = fs.readFileSync(DICT_PATH, 'utf8');
        const scope = {};
        new Function('self', code)(scope);
        const dict = scope.PPOCR_CHARACTER_DICT;

        const joined = dict.join('');
        expect(/[\u4e00-\u9fff]/.test(joined)).toBe(true);

        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');
        const factory = new Function('CHARACTER_DICT', `
            ${extractFunctionSource(workerCode, 'getCharacterByIndex')}
            ${extractFunctionSource(workerCode, 'ctcGreedyDecode')}
            ${extractFunctionSource(workerCode, 'charactersToText')}
            return { ctcGreedyDecode, charactersToText };
        `);
        const decoder = factory(dict);

        const toIndices = (text) => Array.from(text).map((character) => {
            const index = dict.indexOf(character);
            expect(index).toBeGreaterThan(0);
            return index;
        });

        expect(decoder.charactersToText(decoder.ctcGreedyDecode(toIndices('王小明')))).toBe('王小明');
        expect(decoder.charactersToText(decoder.ctcGreedyDecode(toIndices('上海贸易有限公司')))).toBe('上海贸易有限公司');
    });

    test('preprocessor is wired into the worker, offline cache and DOM-free contract', () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');
        expect(workerCode).toContain('./ocr-image-preprocess.js');
        expect(workerCode).toContain('preprocessImageData');
        expect(workerCode).toContain('preprocessing');

        const swCode = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
        expect(swCode).toContain('./ocr-image-preprocess.js');

        const moduleCode = fs.readFileSync(PREPROCESS_PATH, 'utf8');
        for (const forbidden of ['document', 'window', 'localStorage', 'indexedDB', 'fetch(', 'XMLHttpRequest']) {
            expect(moduleCode).not.toContain(forbidden);
        }
    });

    test('rotated, shadowed and CJK cards are recognised end to end', async ({ page }) => {
        test.setTimeout(240000);
        const { server, url } = await startStaticServer(PROJECT_ROOT);

        try {
            // A JSON document gives the test page the server origin without
            // booting index.html (and its own OCR worker), keeping the gate's
            // CPU/model-download budget to this spec's single worker.
            await page.goto(`${url}/manifest.json`, { waitUntil: 'load' });

            const results = await page.evaluate(async () => {
                const drawRotated = (ctx, canvas) => {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.save();
                    ctx.translate(canvas.width / 2, canvas.height / 2);
                    ctx.rotate((8 * Math.PI) / 180);
                    ctx.fillStyle = '#000000';
                    ctx.font = 'bold 44px Arial';
                    ctx.fillText('Rahul Sharma', -400, -110);
                    ctx.font = '32px Arial';
                    ctx.fillText('Sharma Retail & Logistics', -400, -40);
                    ctx.fillText('+91 98765 43210', -400, 30);
                    ctx.fillText('rahul@sharmatraders.in', -400, 100);
                    ctx.restore();
                };

                const drawPhoto = (ctx, canvas) => {
                    ctx.fillStyle = '#f4f1ea';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
                    gradient.addColorStop(0, 'rgba(0,0,0,0.05)');
                    gradient.addColorStop(1, 'rgba(0,0,0,0.45)');
                    ctx.fillStyle = gradient;
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.fillStyle = '#1a1a1a';
                    ctx.font = 'bold 44px Arial';
                    ctx.fillText('Rahul Sharma', 40, 100);
                    ctx.font = '32px Arial';
                    ctx.fillText('Sharma Retail & Logistics', 40, 170);
                    ctx.fillText('+91 98765 43210', 40, 240);
                    ctx.fillText('rahul@sharmatraders.in', 40, 310);

                    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    // Deterministic pseudo-noise keeps the spec reproducible.
                    for (let i = 0; i < image.data.length; i += 4) {
                        const seed = Math.sin((i + 1) * 12.9898) * 43758.5453;
                        const noise = ((seed - Math.floor(seed)) - 0.5) * 24;
                        image.data[i] = Math.max(0, Math.min(255, image.data[i] + noise));
                        image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + noise));
                        image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + noise));
                    }
                    ctx.putImageData(image, 0, 0);
                };

                const drawCjk = (ctx, canvas) => {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.fillStyle = '#000000';
                    ctx.font = 'bold 48px "Microsoft YaHei", "SimHei", Arial';
                    ctx.fillText('王小明', 40, 110);
                    ctx.font = '36px "Microsoft YaHei", "SimHei", Arial';
                    ctx.fillText('上海贸易有限公司', 40, 190);
                    ctx.fillText('+86 138 0013 8000', 40, 270);
                    ctx.fillText('wang@shanghaitrade.cn', 40, 350);
                };

                const canvas = document.createElement('canvas');
                canvas.width = 900;
                canvas.height = 420;
                const ctx = canvas.getContext('2d');
                const drawCard = (draw) => {
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                    draw(ctx, canvas);
                    return ctx.getImageData(0, 0, canvas.width, canvas.height);
                };

                const worker = new Worker('./ocr.worker.js');
                let pending = null;

                const outcome = (data) => ({
                    status: data.status,
                    message: data.message,
                    text: data.text,
                    lead: data.lead,
                    validation: data.validation,
                    preprocessing: data.preprocessing,
                    boxes: (data.boxes || []).length,
                    error: data.status === 'ERROR' ? data.message : undefined
                });

                const init = new Promise((resolve) => {
                    const timer = setTimeout(() => resolve({ status: 'TIMEOUT' }), 120000);
                    worker.onmessage = (event) => {
                        const data = event.data || {};
                        if (data.status === 'READY' || data.status === 'ERROR') {
                            clearTimeout(timer);
                            resolve(outcome(data));
                            return;
                        }
                        if (pending && (data.status === 'COMPLETE' || data.status === 'ERROR')) {
                            const resolveRun = pending;
                            pending = null;
                            resolveRun(outcome(data));
                        }
                    };
                    worker.onerror = (error) => {
                        clearTimeout(timer);
                        resolve({ status: 'ERROR', error: String(error && error.message) });
                    };
                });

                worker.postMessage({ type: 'INIT', payload: {} });
                const ready = await init;

                const scan = (draw) => new Promise((resolve) => {
                    pending = resolve;
                    worker.postMessage({ type: 'RUN_OCR', payload: { imageData: drawCard(draw) } });
                });

                const rotated = await scan(drawRotated);
                const photo = await scan(drawPhoto);
                const cjk = await scan(drawCjk);

                worker.terminate();
                return { ready, rotated, photo, cjk };
            });

            expect(results.ready.status).toBe('READY');
            expect(results.ready.message).toContain('Models loaded');

            expect(results.rotated.error).toBeUndefined();
            expect(results.rotated.preprocessing.rotationApplied).toBe(true);
            expect(Math.abs(results.rotated.preprocessing.skewAngle - 8)).toBeLessThanOrEqual(2);
            expect(results.rotated.lead.name).toBe('Rahul Sharma');
            expect(results.rotated.lead.email).toBe('rahul@sharmatraders.in');
            expect(results.rotated.lead.phone.replace(/\D/g, '')).toBe('919876543210');
            expect(results.rotated.lead.company).toBe('Sharma Retail & Logistics');
            expect(results.rotated.validation.confidence).toBe(100);

            expect(results.photo.error).toBeUndefined();
            expect(results.photo.preprocessing.contrastNormalized).toBe(true);
            expect(results.photo.preprocessing.rotationApplied).toBe(false);
            expect(results.photo.text).toContain('Rahul Sharma');
            expect(results.photo.text).toContain('rahul@sharmatraders.in');
            expect(results.photo.lead.name).toBe('Rahul Sharma');
            expect(results.photo.lead.company).toBe('Sharma Retail & Logistics');

            expect(results.cjk.error).toBeUndefined();
            expect(results.cjk.text).toContain('王小明');
            expect(results.cjk.text).toContain('上海贸易有限公司');
            expect(results.cjk.lead.rawText).toContain('王小明');
            expect(results.cjk.lead.email).toBe('wang@shanghaitrade.cn');
            expect(results.cjk.lead.phone.replace(/\D/g, '')).toBe('8613800138000');
        } finally {
            server.close();
        }
    });

});
