/**
 * ClientHub v2 mobile-first redesign smoke tests.
 * Verifies the full local-only flow without a backend.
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
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.wasm': 'application/wasm',
    '.onnx': 'application/octet-stream'
};

function startStaticServer(rootDir) {
    const normalizedRoot = path.resolve(rootDir);
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            let relPath;
            try {
                relPath = decodeURIComponent(urlPath).replace(/^\/+/, '') || 'index.html';
            } catch (_err) {
                res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Bad request');
                return;
            }
            const filePath = path.resolve(normalizedRoot, relPath);
            const insideRoot = filePath === normalizedRoot || filePath.startsWith(normalizedRoot + path.sep);
            if (!insideRoot || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not found');
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            const stat = fs.statSync(filePath);
            res.writeHead(200, {
                'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                'Content-Length': stat.size,
                'Cache-Control': 'no-store'
            });
            fs.createReadStream(filePath).pipe(res);
        });
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            resolve({ server, url: `http://127.0.0.1:${address.port}` });
        });
    });
}

function todayKey(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() + Number(offsetDays || 0));
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function seedLead(overrides) {
    return Object.assign({
        id: `lead_${Math.random().toString(36).slice(2, 9)}`,
        name: '',
        role: '',
        company: '',
        phones: [{ number: '9876500001', type: 'whatsapp' }],
        email: '',
        website: '',
        gstin: '',
        address: '',
        city: '',
        industry: '',
        temp: 'Warm',
        note: '',
        status: 'Pending',
        nextFollowUp: null,
        createdAt: new Date().toISOString(),
        lastContacted: null
    }, overrides);
}

async function openApp(browser, options = {}) {
    const local = await startStaticServer(PROJECT_ROOT);
    const viewport = options.viewport || { width: 390, height: 844 };
    const context = await browser.newContext({
        viewport,
        isMobile: viewport.width <= 480,
        hasTouch: viewport.width <= 480
    });
    if (options.state) {
        await context.addInitScript((state) => {
            try {
                localStorage.setItem('clienthub_v2_state', JSON.stringify(state));
            } catch (_err) { /* ignore */ }
        }, options.state);
    }
    if (options.beforeLoad) {
        await context.addInitScript(options.beforeLoad, options.beforeLoadArg);
    }
    const page = await context.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    const nativeDialogs = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('dialog', async (dialog) => {
        nativeDialogs.push(dialog.type());
        await dialog.dismiss().catch(() => {});
    });
    await page.goto(`${local.url}/index.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => {
        const app = document.querySelector('#v2-app');
        if (!window.Alpine || typeof window.Alpine.$data !== 'function' || !app) return false;
        const data = window.Alpine.$data(app);
        return Boolean(data && typeof data.setTab === 'function');
    }, null, { timeout: 20000 });
    await page.waitForTimeout(100);

    return {
        page,
        async readState() {
            return page.evaluate(() => {
                const raw = localStorage.getItem('clienthub_v2_state');
                return raw ? JSON.parse(raw) : null;
            });
        },
        async close() {
            await context.close();
            await new Promise((resolve) => local.server.close(resolve));
        },
        assertClean() {
            expect(pageErrors, 'page errors').toEqual([]);
            expect(consoleErrors, 'console errors').toEqual([]);
            expect(nativeDialogs, 'native alert/confirm/prompt dialogs').toEqual([]);
        }
    };
}

async function pasteAndParse(page, frontText, backText) {
    await page.click('#bottom-nav-scan');
    await expect(page.locator('#v2-scan-view')).toBeVisible();
    if (!(await page.locator('#raw-paste-box').isVisible())) {
        await page.click('#raw-paste-toggle');
    }
    await page.fill('#raw-front-text', frontText);
    await page.fill('#raw-back-text', backText || '');
    await page.click('#raw-parse-btn');
    await expect(page.locator('#v2-review-view')).toBeVisible();
}

async function createCardBuffer(page, width, height) {
    const cardWidth = width || 700;
    const cardHeight = height || 400;
    const dataUrl = await page.evaluate(({ w, h }) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 30px Arial';
        ctx.fillText('Asha Rao', 30, 80);
        return canvas.toDataURL('image/png');
    }, { w: cardWidth, h: cardHeight });
    return Buffer.from(dataUrl.split(',')[1], 'base64');
}

function fakeOcrWorkerInit() {
    window.__ocrMode = 'success';
    window.__workerMessages = [];
    window.__workerUrl = '';
    window.__workerInstances = 0;
    window.Worker = class FakeWorker {
        constructor(url) {
            window.__workerInstances += 1;
            window.__workerUrl = url;
            this.onmessage = null;
            this.onerror = null;
            setTimeout(() => {
                if (typeof this.onmessage === 'function') {
                    this.onmessage({ data: { status: 'READY', message: 'Fake OCR ready' } });
                }
            }, 10);
        }
        postMessage(message) {
            window.__workerMessages.push(message);
            if (message && message.type === 'RUN_OCR') {
                const imageData = message.payload && message.payload.imageData;
                if (imageData) {
                    window.__workerImageSize = { width: imageData.width, height: imageData.height };
                }
                const mode = window.__ocrMode || 'success';
                const delay = mode === 'slow' ? 350 : 15;
                setTimeout(() => {
                    if (typeof this.onmessage !== 'function') return;
                    if (mode === 'fail') {
                        this.onmessage({ data: { status: 'ERROR', message: 'OCR failed on test card' } });
                        return;
                    }
                    const result = window.__ocrResult && typeof window.__ocrResult === 'object'
                        ? window.__ocrResult
                        : {
                            text: [
                                'Asha Rao',
                                'Founder',
                                'Asha Retail',
                                'WA: 9876543210',
                                'asha@asharetail.in'
                            ].join('\n'),
                            boxes: [],
                            lead: { rawText: '' }
                        };
                    this.onmessage({
                        data: Object.assign({ status: 'COMPLETE', message: 'OCR completed' }, result)
                    });
                }, delay);
            }
        }
        terminate() { }
    };
}

function fakeOcrWorkerInitAware(options) {
    const opts = options || {};
    window.__ocrMode = 'success';
    window.__workerMessages = [];
    window.__workerInstances = 0;
    window.__initCount = 0;
    window.__readyCount = 0;
    window.__firstInitDelayMs = Number(opts.firstInitDelayMs || 20);
    window.__laterInitDelayMs = Number(opts.laterInitDelayMs || 20);
    window.__failInitCount = Number(opts.failInitCount || 0);
    window.__failNextRunNotInitialized = false;
    window.Worker = class FakeWorker {
        constructor(url) {
            window.__workerInstances += 1;
            window.__workerUrl = url;
            this.onmessage = null;
            this.onerror = null;
            this.initialized = false;
        }
        postMessage(message) {
            window.__workerMessages.push(message);
            const type = message && message.type;
            if (type === 'INIT') {
                window.__initCount += 1;
                const attempt = window.__initCount;
                const delay = attempt === 1 ? window.__firstInitDelayMs : window.__laterInitDelayMs;
                setTimeout(() => {
                    if (typeof this.onmessage !== 'function') return;
                    if (window.__failInitCount > 0) {
                        window.__failInitCount -= 1;
                        this.initialized = false;
                        this.onmessage({
                            data: {
                                status: 'ERROR',
                                code: 'INIT_FAILED',
                                message: 'OCR models failed to initialize: Failed to fetch ./models/det_ppocr_v4.onnx (missing worker/model asset in the offline cache)'
                            }
                        });
                        return;
                    }
                    this.initialized = true;
                    window.__readyCount += 1;
                    this.onmessage({
                        data: {
                            status: 'READY',
                            message: 'Models loaded and sessions created successfully',
                            isInitialized: true
                        }
                    });
                }, delay);
            }
            if (type === 'RUN_OCR') {
                const imageData = message.payload && message.payload.imageData;
                if (imageData) {
                    window.__workerImageSize = { width: imageData.width, height: imageData.height };
                }
                setTimeout(() => {
                    if (typeof this.onmessage !== 'function') return;
                    if (!this.initialized || window.__failNextRunNotInitialized) {
                        window.__failNextRunNotInitialized = false;
                        this.initialized = false;
                        this.onmessage({
                            data: {
                                status: 'ERROR',
                                code: 'NOT_INITIALIZED',
                                message: 'Models not initialized. Run INIT first.'
                            }
                        });
                        return;
                    }
                    const result = window.__ocrResult && typeof window.__ocrResult === 'object'
                        ? window.__ocrResult
                        : {
                            text: [
                                'Asha Rao',
                                'Founder',
                                'Asha Retail',
                                'WA: 9876543210',
                                'asha@asharetail.in'
                            ].join('\n'),
                            boxes: [],
                            lead: { rawText: '' }
                        };
                    this.onmessage({
                        data: Object.assign({ status: 'COMPLETE', message: 'OCR completed' }, result)
                    });
                }, 15);
            }
        }
        terminate() {
            this.initialized = false;
        }
    };
}

const SAMPLE_FRONT = [
    'Mehta Hardware & Tools Pvt Ltd',
    'Rajesh Mehta',
    'Managing Director',
    'WA: +91 98204 11223',
    'Tel: 022 2856 4490',
    'rajesh@mehtahardware.in',
    'GSTIN 27AABCM1234F1Z5'
].join('\n');
const SAMPLE_BACK = 'Branch: 4th Floor, MIDC, Pune 411018';

function wordsText(count, prefix) {
    const words = [];
    for (let i = 0; i < count; i += 1) words.push(i === 0 ? (prefix || 'Word') : `w${i}`);
    return words.join(' ');
}

test.describe('ClientHub v2 redesign', () => {
    test('renders the 54px top bar, 3-tab bottom nav, and scan controls', async ({ browser }) => {
        const app = await openApp(browser);
        try {
            const { page } = app;
            const topbarHeight = await page.locator('#v2-topbar').evaluate((el) => el.getBoundingClientRect().height);
            expect(topbarHeight).toBe(54);
            await expect(page.locator('.v2-brand__name')).toHaveText('ClientHub');
            await expect(page.locator('#v2-device-pill')).toContainText('On-Device');
            await expect(page.locator('#v2-device-pill')).toContainText('Offline Ready · 0 leads local');
            await expect(page.locator('#v2-backup-dot')).toBeVisible();

            await expect(page.locator('#clienthub-bottom-nav button')).toHaveCount(3);
            await expect(page.locator('#bottom-nav-leads')).toHaveAttribute('aria-current', 'page');

            await page.click('#bottom-nav-scan');
            await expect(page.locator('#v2-scan-view')).toBeVisible();
            await expect(page.locator('#scan-upload-card-btn')).toContainText('Upload card');
            await expect(page.locator('#scan-upload-card-btn')).toHaveAttribute('type', 'button');
            await expect(page.locator('form')).toHaveCount(0);
            await expect(page.locator('#scan-viewfinder')).not.toContainText('Gallery');
            await expect(page.locator('#scan-side-front')).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('#scan-side-back')).toBeVisible();
            await expect(page.locator('#scan-torch-btn')).toContainText('Torch');
            await expect(page.locator('#scan-shutter-btn')).toContainText('SCAN');

            const guideRatio = await page.locator('.v2-card-guide').evaluate((el) => {
                const r = el.getBoundingClientRect();
                return r.width / r.height;
            });
            expect(guideRatio).toBeGreaterThan(1.7);
            expect(guideRatio).toBeLessThan(1.8);

            await expect(page.locator('#raw-paste-toggle')).toContainText('Paste raw visiting card text');
            await page.click('#raw-paste-toggle');
            await expect(page.locator('#raw-paste-box')).toBeVisible();
            await expect(page.locator('#raw-front-text')).toBeVisible();
            await expect(page.locator('#raw-back-text')).toBeVisible();
            await expect(page.locator('#raw-parse-btn')).toBeVisible();

            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('wires Upload card through image capture into the existing OCR worker protocol', async ({ browser }) => {
        const app = await openApp(browser, {
            beforeLoad: () => {
                window.__workerMessages = [];
                window.__workerUrl = '';
                window.Worker = class FakeWorker {
                    constructor(url) {
                        window.__workerUrl = url;
                        this.onmessage = null;
                        this.onerror = null;
                        setTimeout(() => {
                            if (typeof this.onmessage === 'function') {
                                this.onmessage({ data: { status: 'READY', message: 'Fake OCR ready' } });
                            }
                        }, 10);
                    }
                    postMessage(message) {
                        window.__workerMessages.push(message);
                        if (message && message.type === 'RUN_OCR') {
                            setTimeout(() => {
                                if (typeof this.onmessage === 'function') {
                                    this.onmessage({
                                        data: {
                                            status: 'COMPLETE',
                                            message: 'OCR completed',
                                            text: [
                                                'Asha Rao',
                                                'Founder',
                                                'Asha Retail',
                                                'WA: 9876543210',
                                                'asha@asharetail.in'
                                            ].join('\n'),
                                            boxes: [],
                                            lead: { rawText: '' }
                                        }
                                    });
                                }
                            }, 10);
                        }
                    }
                    terminate() { }
                };
            }
        });
        try {
            const { page } = app;
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const appEl = document.querySelector('#v2-app');
                const data = window.Alpine.$data(appEl);
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });

            const dataUrl = await page.evaluate(() => {
                const canvas = document.createElement('canvas');
                canvas.width = 700;
                canvas.height = 400;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, 700, 400);
                ctx.fillStyle = '#000000';
                ctx.font = 'bold 30px Arial';
                ctx.fillText('Asha Rao', 30, 80);
                return canvas.toDataURL('image/png');
            });
            const buffer = Buffer.from(dataUrl.split(',')[1], 'base64');
            await page.setInputFiles('#scan-upload-input', {
                name: 'visiting-card.png',
                mimeType: 'image/png',
                buffer
            });

            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            await expect(page.locator('#scan-error')).toBeHidden();
            const workerInfo = await page.evaluate(() => ({
                url: window.__workerUrl,
                messages: window.__workerMessages.map((message) => ({
                    type: message.type,
                    hasImageData: Boolean(message.payload && message.payload.imageData &&
                        message.payload.imageData.width > 0 && message.payload.imageData.height > 0)
                }))
            }));
            expect(workerInfo.url).toBe('./ocr.worker.js');
            expect(workerInfo.messages[0].type).toBe('INIT');
            expect(workerInfo.messages).toContainEqual({ type: 'RUN_OCR', hasImageData: true });

            await page.click('#scan-continue-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-name')).toHaveValue('Asha Rao');
            await expect(page.locator('#review-company')).toHaveValue('Asha Retail');
            await expect(page.locator('#review-phone-0')).toHaveValue('9876543210');
            await expect(page.locator('#review-email')).toHaveValue('asha@asharetail.in');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('uses the worker OCR lead for identity fields and keeps card details out of Address', async ({ browser }) => {
        const app = await openApp(browser, { beforeLoad: fakeOcrWorkerInit });
        try {
            const { page } = app;
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const appEl = document.querySelector('#v2-app');
                const data = window.Alpine.$data(appEl);
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });

            const ocrText = [
                'BALSANKAR P.B.',
                'Director-Sales & Marketing',
                'Ph: +919809450603',
                'THE MUNNAR OUEEN RESORT & SPA',
                'Chithirapuram P.O., Munnar, Idukki (Dist), Kerala 685565',
                'bookings@themunnarqueen.in',
                'www.munnarqueen.in',
                'ADIVISION OF RJM HOSPITALITY'
            ].join('\n');
            await page.evaluate((text) => {
                window.__ocrResult = {
                    text,
                    boxes: [],
                    lead: {
                        name: 'BALSANKAR P.B.',
                        email: 'bookings@themunnarqueen.in',
                        phone: '+919809450603',
                        company: 'Themunnarqueen',
                        rawText: text
                    }
                };
            }, ocrText);

            // Large uploads are downscaled to a maximum side of 1400px before OCR.
            const buffer = await createCardBuffer(page, 1600, 1000);
            await page.setInputFiles('#scan-upload-input', {
                name: 'visiting-card.png',
                mimeType: 'image/png',
                buffer
            });
            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            const imageSize = await page.evaluate(() => window.__workerImageSize);
            expect(imageSize).toEqual({ width: 1400, height: 875 });

            await page.click('#scan-continue-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-name')).toHaveValue('BALSANKAR P.B.');
            await expect(page.locator('#review-role')).toHaveValue('Director-Sales & Marketing');
            await expect(page.locator('#review-company')).toHaveValue('Themunnarqueen');
            await expect(page.locator('#review-email')).toHaveValue('bookings@themunnarqueen.in');
            await expect(page.locator('#review-phone-0')).toHaveValue('9809450603');

            await page.click('#review-more-toggle');
            await expect(page.locator('#review-address')).toHaveValue('Chithirapuram P.O., Munnar, Idukki (Dist), Kerala 685565');
            await page.locator('#review-snippets').scrollIntoViewIfNeeded();
            await expect(page.locator('#review-snippets')).toContainText('ADIVISION OF RJM HOSPITALITY');
            await expect(page.locator('#review-snippets')).toContainText('THE MUNNAR OUEEN RESORT & SPA');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('treats pipe separators as spacing instead of phone digit 1 during OCR upload', async ({ browser }) => {
        const app = await openApp(browser, { beforeLoad: fakeOcrWorkerInit });
        try {
            const { page } = app;
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });

            const ocrText = [
                'Asha Rao',
                'Founder',
                'Asha Retail',
                'WA: 98765|43210',
                'asha@asharetail.in'
            ].join('\n');
            await page.evaluate((text) => {
                window.__ocrResult = {
                    text,
                    boxes: [],
                    lead: {
                        name: 'Asha Rao',
                        email: 'asha@asharetail.in',
                        phone: '98765|43210',
                        company: 'Asha Retail',
                        rawText: text
                    }
                };
            }, ocrText);

            const buffer = await createCardBuffer(page, 800, 460);
            await page.setInputFiles('#scan-upload-input', {
                name: 'pipe-card.png',
                mimeType: 'image/png',
                buffer
            });
            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            await page.click('#scan-continue-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-phone-0')).toHaveValue('9876543210');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('repairs a trailing pipe OCR read as digit 1 on the Luxurious Trips card', async ({ browser }) => {
        const app = await openApp(browser, { beforeLoad: fakeOcrWorkerInit });
        try {
            const { page } = app;
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });

            const ocrText = [
                'Sales Team',
                'Luxurious TripS DMC',
                '+91-94038 92313（Hotline）',
                '+91-96501861821+918700695618',
                'enquiry@luxurioustrips.com'
            ].join('\n');
            await page.evaluate((text) => {
                window.__ocrResult = {
                    text,
                    boxes: [],
                    lead: {
                        name: '',
                        email: 'enquiry@luxurioustrips.com',
                        phone: '+91-94038 92313',
                        company: 'Luxurious TripS DMC',
                        rawText: text
                    }
                };
            }, ocrText);

            const buffer = await createCardBuffer(page, 800, 460);
            await page.setInputFiles('#scan-upload-input', {
                name: 'luxurious-trips-card.png',
                mimeType: 'image/png',
                buffer
            });
            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            await page.click('#scan-continue-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-phone-0')).toHaveValue('9403892313');
            await expect(page.locator('#review-phone-1')).toHaveValue('9650186182');
            await expect(page.locator('#review-phone-2')).toHaveValue('8700695618');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('shows uploaded card scanning instead of camera and resets between non-duplicate cards', async ({ browser }) => {
        const app = await openApp(browser, { beforeLoad: fakeOcrWorkerInit });
        try {
            const { page } = app;
            await page.evaluate(() => {
                if (!navigator.mediaDevices) {
                    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {} });
                }
                navigator.mediaDevices.getUserMedia = async () => new MediaStream();
            });

            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === true && data.cameraActive === true;
            }, null, { timeout: 5000 });
            await page.evaluate(() => { window.__ocrMode = 'slow'; });

            const firstText = [
                'Asha Rao',
                'Founder',
                'Asha Retail',
                'WA: +91 98765 43210',
                'asha@asharetail.in'
            ].join('\n');
            await page.evaluate(({ text, lead }) => {
                window.__ocrResult = { text, boxes: [], lead };
            }, {
                text: firstText,
                lead: {
                    name: 'Asha Rao',
                    email: 'asha@asharetail.in',
                    phone: '+919876543210',
                    company: 'Asha Retail',
                    rawText: firstText
                }
            });

            const [chooser] = await Promise.all([
                page.waitForEvent('filechooser'),
                page.click('#scan-upload-card-btn')
            ]);
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.cameraActive === false;
            }, null, { timeout: 5000 });
            const firstBuffer = await createCardBuffer(page, 700, 400);
            await chooser.setFiles({ name: 'first-card.png', mimeType: 'image/png', buffer: firstBuffer });

            await expect(page.locator('#scan-upload-preview')).toBeVisible();
            await expect(page.locator('.v2-scanline')).toBeVisible();
            await expect(page.locator('.v2-progress-pill')).toBeVisible();
            const previewState = await page.evaluate(() => {
                const img = document.querySelector('#scan-upload-preview');
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return {
                    src: img ? (img.getAttribute('src') || '') : '',
                    cameraActive: data.cameraActive,
                    scanStage: data.scanStage
                };
            });
            expect(previewState.src.startsWith('data:image/jpeg')).toBeTruthy();
            expect(previewState.cameraActive).toBe(false);
            expect(previewState.scanStage).toBe('scanning');

            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            await page.click('#scan-continue-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-name')).toHaveValue('Asha Rao');
            await expect(page.locator('#review-role')).toHaveValue('Founder');
            await expect(page.locator('#review-company')).toHaveValue('Asha Retail');
            await expect(page.locator('#review-email')).toHaveValue('asha@asharetail.in');
            await expect(page.locator('#review-phone-0')).toHaveValue('9876543210');
            await expect(page.locator('#review-preview-dock')).toHaveCount(0);
            await expect(page.locator('#v2-review-view img')).toHaveCount(0);
            await page.click('#review-save-btn');
            await expect(page.locator('#v2-leads-view')).toBeVisible();
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(1);

            const afterSave = await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return {
                    side: data.scanSide,
                    frontText: data.frontText,
                    backText: data.backText,
                    frontPreview: data.frontPreview,
                    backPreview: data.backPreview,
                    frontOcrLead: data.frontOcrLead,
                    backOcrLead: data.backOcrLead
                };
            });
            expect(afterSave).toEqual({
                side: 'front',
                frontText: '',
                backText: '',
                frontPreview: '',
                backPreview: '',
                frontOcrLead: null,
                backOcrLead: null
            });

            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.currentView === 'scan' && data.cameraActive === true;
            }, null, { timeout: 5000 });
            await page.evaluate(() => { window.__ocrMode = 'slow'; });

            const secondText = [
                'Vikram Shah',
                'Proprietor',
                'Shah Wholesale',
                'WA: +91 98111 22334',
                'vikram@shahwholesale.in',
                'Shop 7, MG Road, Surat 395003'
            ].join('\n');
            await page.evaluate(({ text, lead }) => {
                window.__ocrResult = { text, boxes: [], lead };
            }, {
                text: secondText,
                lead: {
                    name: 'Vikram Shah',
                    email: 'vikram@shahwholesale.in',
                    phone: '+919811122334',
                    company: 'Shah Wholesale',
                    rawText: secondText
                }
            });

            const secondBuffer = await createCardBuffer(page, 700, 400);
            await page.setInputFiles('#scan-upload-input', {
                name: 'second-card.png',
                mimeType: 'image/png',
                buffer: secondBuffer
            });
            await expect(page.locator('#scan-upload-preview')).toBeVisible();
            const secondCameraActive = await page.evaluate(() =>
                window.Alpine.$data(document.querySelector('#v2-app')).cameraActive);
            expect(secondCameraActive).toBe(false);

            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            await page.click('#scan-continue-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#duplicate-banner')).toBeHidden();
            await expect(page.locator('#review-name')).toHaveValue('Vikram Shah');
            await expect(page.locator('#review-role')).toHaveValue('Proprietor');
            await expect(page.locator('#review-company')).toHaveValue('Shah Wholesale');
            await expect(page.locator('#review-email')).toHaveValue('vikram@shahwholesale.in');
            await expect(page.locator('#review-phone-0')).toHaveValue('9811122334');
            await expect(page.locator('#ocr-text')).toContainText('Vikram Shah');
            await expect(page.locator('#ocr-text')).not.toContainText('Asha Rao');
            await expect(page.locator('#v2-review-view img')).toHaveCount(0);

            await page.click('#review-save-btn');
            await expect(page.locator('#v2-leads-view')).toBeVisible();
            const saved = await app.readState();
            expect(saved.leads).toHaveLength(2);
            expect(saved.leads.map((lead) => lead.name).sort()).toEqual(['Asha Rao', 'Vikram Shah']);
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('restores the V38 scanning stage overlay, helper pill, engine badge, and review thumb badge', async ({ browser }) => {
        const app = await openApp(browser, { beforeLoad: fakeOcrWorkerInit });
        try {
            const { page } = app;
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const appEl = document.querySelector('#v2-app');
                const data = window.Alpine.$data(appEl);
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });
            await expect(page.locator('#scan-engine-badge')).toHaveText('OCR Engine Ready');
            await expect(page.locator('.v2-card-guide__label')).toHaveText('Position the business card inside the frame');
            await expect(page.locator('.v2-scanline')).toBeHidden();
            await expect(page.locator('.v2-progress-pill')).toBeHidden();

            await page.evaluate(() => { window.__ocrMode = 'slow'; });
            const buffer = await createCardBuffer(page);
            await page.setInputFiles('#scan-upload-input', {
                name: 'visiting-card.png',
                mimeType: 'image/png',
                buffer
            });

            await expect(page.locator('#scan-viewfinder')).toHaveAttribute('aria-busy', 'true');
            await expect(page.locator('.v2-scanline')).toBeVisible();
            await expect(page.locator('.v2-progress-pill')).toBeVisible();
            await expect(page.locator('.v2-progress-pill')).toContainText('Extracting contact details...');
            await expect(page.locator('#scan-upload-card-btn')).toBeDisabled();

            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            await expect(page.locator('#scan-viewfinder')).toHaveAttribute('aria-busy', 'false');
            await expect(page.locator('.v2-scanline')).toBeHidden();
            await expect(page.locator('.v2-progress-pill')).toBeHidden();
            await expect(page.locator('.v2-card-guide__label')).toHaveText('Card ready for scanning');
            await expect(page.locator('#scan-error')).toBeHidden();
            await expect(page.locator('#scan-continue-btn')).toBeVisible();

            await page.click('#scan-continue-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-ocr-badge')).toHaveText('OCR Extracted');
            await expect(page.locator('#ocr-text')).toContainText('Asha Rao');
            await expect(page.locator('#review-name-status')).toHaveText('High confidence');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('shows the V38 OCR error alert with Retry OCR / Choose another photo and retries the scan', async ({ browser }) => {
        const app = await openApp(browser, { beforeLoad: fakeOcrWorkerInit });
        try {
            const { page } = app;
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const appEl = document.querySelector('#v2-app');
                const data = window.Alpine.$data(appEl);
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });
            await page.evaluate(() => { window.__ocrMode = 'fail'; });
            const buffer = await createCardBuffer(page);
            await page.setInputFiles('#scan-upload-input', {
                name: 'visiting-card.png',
                mimeType: 'image/png',
                buffer
            });

            await expect(page.locator('#scan-error')).toBeVisible();
            await expect(page.locator('#scan-error')).toContainText('OCR failed on test card');
            await expect(page.locator('#scan-retry-ocr-btn')).toContainText('Retry OCR');
            await expect(page.locator('#scan-choose-photo-btn')).toContainText('Choose another photo');
            await expect(page.locator('#scan-viewfinder')).toHaveAttribute('aria-busy', 'false');
            await expect(page.locator('.v2-scanline')).toBeHidden();

            await page.evaluate(() => { window.__ocrMode = 'success'; });
            await page.click('#scan-retry-ocr-btn');
            await expect(page.locator('#scan-continue-btn')).toBeVisible();
            await expect(page.locator('#scan-error')).toBeHidden();
            const messages = await page.evaluate(() => window.__workerMessages.map((message) => message.type));
            expect(messages.filter((type) => type === 'RUN_OCR')).toHaveLength(2);
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('downscales large uploads to 1400px, releases temporary resources, and reuses one OCR worker', async ({ browser }) => {
        const app = await openApp(browser, { beforeLoad: fakeOcrWorkerInit });
        try {
            const { page } = app;
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });

            const largeBuffer = await createCardBuffer(page, 3200, 1800);
            await page.evaluate(() => {
                window.__objectUrls = { created: [], revoked: [] };
                const originalCreate = URL.createObjectURL.bind(URL);
                const originalRevoke = URL.revokeObjectURL.bind(URL);
                URL.createObjectURL = (blob) => {
                    const url = originalCreate(blob);
                    window.__objectUrls.created.push(url);
                    return url;
                };
                URL.revokeObjectURL = (url) => {
                    window.__objectUrls.revoked.push(url);
                    return originalRevoke(url);
                };
                window.__trackedCanvases = [];
                const originalCreateElement = document.createElement.bind(document);
                document.createElement = function (tag, options) {
                    const element = originalCreateElement(tag, options);
                    if (String(tag).toLowerCase() === 'canvas') window.__trackedCanvases.push(element);
                    return element;
                };
            });

            await page.setInputFiles('#scan-upload-input', {
                name: 'large-card.png',
                mimeType: 'image/png',
                buffer: largeBuffer
            });
            await expect(page.locator('#scan-continue-btn')).toBeVisible();

            const resizeState = await page.evaluate(async () => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                const previewDims = await new Promise((resolve, reject) => {
                    const img = new Image();
                    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
                    img.onerror = () => reject(new Error('preview failed to load'));
                    img.src = data.frontPreview;
                });
                return {
                    workerImageSize: window.__workerImageSize,
                    previewDims,
                    created: window.__objectUrls.created.slice(),
                    revoked: window.__objectUrls.revoked.slice(),
                    canvasStates: window.__trackedCanvases.map((canvas) => ({
                        width: canvas.width,
                        height: canvas.height
                    })),
                    workerInstances: window.__workerInstances,
                    previewPrefix: String(data.frontPreview || '').slice(0, 24)
                };
            });
            expect(resizeState.workerImageSize).toEqual({ width: 1400, height: 788 });
            expect(resizeState.previewDims).toEqual({ width: 1400, height: 788 });
            expect(resizeState.previewPrefix.startsWith('data:image/jpeg')).toBeTruthy();
            expect(resizeState.created.length).toBeGreaterThan(0);
            expect(resizeState.revoked).toEqual(resizeState.created);
            expect(resizeState.canvasStates.length).toBeGreaterThan(0);
            expect(resizeState.canvasStates.every((state) => state.width === 0 && state.height === 0)).toBeTruthy();
            expect(resizeState.workerInstances).toBe(1);

            const secondBuffer = await createCardBuffer(page, 900, 500);
            await page.setInputFiles('#scan-upload-input', {
                name: 'second-card.png',
                mimeType: 'image/png',
                buffer: secondBuffer
            });
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.scanBusy === false && data.backText !== '';
            }, null, { timeout: 5000 });
            const workerInstances = await page.evaluate(() => window.__workerInstances);
            expect(workerInstances).toBe(1);
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('fresh-load first upload waits for INIT, shows initializing progress, and OCRs successfully', async ({ browser }) => {
        const app = await openApp(browser, {
            beforeLoad: fakeOcrWorkerInitAware,
            beforeLoadArg: { firstInitDelayMs: 400, laterInitDelayMs: 400 }
        });
        try {
            const { page } = app;
            const buffer = await createCardBuffer(page, 800, 460);
            await page.click('#bottom-nav-scan');
            await expect(page.locator('#scan-engine-badge')).toHaveText('Loading OCR...');
            await page.setInputFiles('#scan-upload-input', {
                name: 'fresh-card.png',
                mimeType: 'image/png',
                buffer
            });

            await expect(page.locator('#scan-viewfinder')).toHaveAttribute('aria-busy', 'true');
            await expect(page.locator('.v2-progress-pill')).toContainText('Initializing OCR models...');
            await expect(page.locator('#scan-continue-btn')).toBeVisible();

            const workerState = await page.evaluate(() => ({
                types: window.__workerMessages.map((message) => message.type),
                instances: window.__workerInstances,
                initCount: window.__initCount,
                readyCount: window.__readyCount
            }));
            expect(workerState.instances).toBe(1);
            expect(workerState.initCount).toBe(1);
            expect(workerState.readyCount).toBe(1);
            expect(workerState.types).toEqual(['INIT', 'RUN_OCR']);
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('simulated worker reset re-initializes before upload and self-heals a not-initialized OCR response once', async ({ browser }) => {
        const app = await openApp(browser, {
            beforeLoad: fakeOcrWorkerInitAware,
            beforeLoadArg: { firstInitDelayMs: 20, laterInitDelayMs: 350 }
        });
        try {
            const { page } = app;
            const firstBuffer = await createCardBuffer(page, 800, 460);
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });

            await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                data.disposeOcrWorker();
            });
            await page.setInputFiles('#scan-upload-input', {
                name: 'after-reset.png',
                mimeType: 'image/png',
                buffer: firstBuffer
            });
            await expect(page.locator('.v2-progress-pill')).toContainText('Initializing OCR models...');
            await expect(page.locator('#scan-continue-btn')).toBeVisible();

            await page.evaluate(() => { window.__failNextRunNotInitialized = true; });
            const secondBuffer = await createCardBuffer(page, 900, 500);
            await page.setInputFiles('#scan-upload-input', {
                name: 'not-initialized-card.png',
                mimeType: 'image/png',
                buffer: secondBuffer
            });
            await expect(page.locator('.v2-progress-pill')).toContainText('Initializing OCR models...');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#scan-error')).toBeHidden();

            const workerState = await page.evaluate(() => ({
                types: window.__workerMessages.map((message) => message.type),
                instances: window.__workerInstances,
                initCount: window.__initCount
            }));
            expect(workerState.types).toEqual(['INIT', 'INIT', 'RUN_OCR', 'RUN_OCR', 'INIT', 'RUN_OCR']);
            expect(workerState.instances).toBe(2);
            expect(workerState.initCount).toBe(3);
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('releases the OCR worker on tab leave, review handoff, and reset, then restores it on demand', async ({ browser }) => {
        const app = await openApp(browser, { beforeLoad: fakeOcrWorkerInitAware });
        try {
            const { page } = app;
            const buffer = await createCardBuffer(page, 800, 460);
            const readOcrState = () => page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return {
                    workerReady: data.workerReady,
                    hasWorker: Boolean(data._worker),
                    ocrStatus: data.ocrStatus,
                    scanBusy: data.scanBusy,
                    scanSide: data.scanSide,
                    currentView: data.currentView,
                    instances: window.__workerInstances
                };
            });

            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === true;
            }, null, { timeout: 5000 });
            expect(await readOcrState()).toMatchObject({
                workerReady: true,
                hasWorker: true,
                ocrStatus: 'READY',
                instances: 1
            });

            await page.click('#bottom-nav-leads');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === false && !data._worker;
            }, null, { timeout: 5000 });
            expect(await readOcrState()).toMatchObject({
                workerReady: false,
                hasWorker: false,
                ocrStatus: 'IDLE',
                instances: 1
            });

            await page.click('#bottom-nav-scan');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === true && window.__workerInstances === 2;
            }, null, { timeout: 5000 });

            await page.setInputFiles('#scan-upload-input', {
                name: 'lifecycle-front.png',
                mimeType: 'image/png',
                buffer
            });
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.scanBusy === false && data.scanSide === 'back' && data.frontText !== '';
            }, null, { timeout: 5000 });
            expect(await readOcrState()).toMatchObject({
                workerReady: true,
                hasWorker: true,
                instances: 2
            });

            await page.setInputFiles('#scan-upload-input', {
                name: 'lifecycle-back.png',
                mimeType: 'image/png',
                buffer
            });
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.currentView === 'review' && data.workerReady === false && !data._worker;
            }, null, { timeout: 5000 });
            expect(await readOcrState()).toMatchObject({
                workerReady: false,
                hasWorker: false,
                currentView: 'review',
                instances: 2
            });

            await page.locator('#v2-review-view').getByRole('button', { name: /Back to scan/i }).click();
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.currentView === 'scan' && data.workerReady === true && window.__workerInstances === 3;
            }, null, { timeout: 5000 });

            await page.evaluate(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                data.resetScan();
            });
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === false && !data._worker;
            }, null, { timeout: 5000 });
            expect(await readOcrState()).toMatchObject({
                workerReady: false,
                hasWorker: false,
                ocrStatus: 'IDLE',
                instances: 3
            });

            await page.setInputFiles('#scan-upload-input', {
                name: 'lifecycle-after-reset.png',
                mimeType: 'image/png',
                buffer
            });
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.scanBusy === false && data.scanSide === 'back' && data.frontText !== '';
            }, null, { timeout: 5000 });
            expect(await readOcrState()).toMatchObject({
                workerReady: true,
                hasWorker: true,
                instances: 4
            });
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('surfaces INIT errors cleanly without unhandled rejections and retries initialization', async ({ browser }) => {
        const app = await openApp(browser, {
            beforeLoad: fakeOcrWorkerInitAware,
            beforeLoadArg: { firstInitDelayMs: 20, laterInitDelayMs: 20, failInitCount: 1 }
        });
        try {
            const { page } = app;
            await page.click('#bottom-nav-scan');
            await expect(page.locator('#scan-error')).toBeVisible();
            await expect(page.locator('#scan-error')).toContainText('OCR models failed to initialize');
            await expect(page.locator('#scan-engine-badge')).toHaveText('OCR unavailable');
            await expect(page.locator('#scan-retry-ocr-btn')).toBeVisible();
            app.assertClean();

            await page.click('#scan-retry-ocr-btn');
            await page.waitForFunction(() => {
                const data = window.Alpine.$data(document.querySelector('#v2-app'));
                return data && data.workerReady === true && data.workerFailed === false;
            }, null, { timeout: 5000 });
            await expect(page.locator('#scan-engine-badge')).toHaveText('OCR Engine Ready');
            await expect(page.locator('#scan-error')).toBeHidden();
            const state = await page.evaluate(() => ({
                initCount: window.__initCount,
                instances: window.__workerInstances
            }));
            expect(state.initCount).toBe(2);
            expect(state.instances).toBe(2);
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('restores V38 review confidence dots, clear buttons, snippets, workflow summary, and raw OCR text', async ({ browser }) => {
        const app = await openApp(browser);
        try {
            const { page } = app;
            await pasteAndParse(page, SAMPLE_FRONT, SAMPLE_BACK);

            await expect(page.locator('#review-ocr-badge')).toHaveText('OCR Extracted');
            await expect(page.locator('#ocr-text')).toContainText('Rajesh Mehta');
            await expect(page.locator('#ocr-text')).toContainText('GSTIN 27AABCM1234F1Z5');
            await expect(page.locator('#review-workflow-summary')).toBeVisible();
            await expect(page.locator('#confidence')).toHaveText('100');
            await expect(page.locator('#manual-review-flag')).toHaveText('Auto-Ready');
            await expect(page.locator('#review-workflow-summary')).toContainText('AUTO_READY');

            await expect(page.locator('#review-name-status')).toHaveText('High confidence');
            await expect(page.locator('#review-role-status')).toHaveText('High confidence');
            await expect(page.locator('#review-company-status')).toHaveText('High confidence');
            await expect(page.locator('#review-email-status')).toHaveText('High confidence');
            await expect(page.locator('#review-phone-status')).toHaveText('High confidence');

            const snippets = page.locator('#review-snippet-list .v2-snippet');
            await expect(snippets).toHaveCount(2);
            await expect(page.locator('#review-snippets')).toContainText('GSTIN 27AABCM1234F1Z5');
            await expect(page.locator('#review-snippets')).toContainText('Branch: 4th Floor, MIDC, Pune 411018');
            await expect(page.locator('#review-snippets')).toContainText('Tap a snippet to add it to Full Name');

            await page.focus('#review-role');
            await expect(page.locator('#review-snippets')).toContainText('Tap a snippet to add it to Job Title');
            await snippets.first().locator('.v2-snippet__chip').click();
            await expect(page.locator('#review-role')).toHaveValue('Managing Director GSTIN 27AABCM1234F1Z5');
            await expect(snippets).toHaveCount(1);

            await snippets.first().locator('.v2-snippet__select').selectOption('company');
            await expect(page.locator('#review-company')).toHaveValue('Mehta Hardware & Tools Pvt Ltd Branch: 4th Floor, MIDC, Pune 411018');
            await expect(page.locator('#review-snippets')).toBeHidden();

            await page.click('#review-role-clear');
            await expect(page.locator('#review-role')).toHaveValue('');
            await expect(page.locator('#review-role-status')).toHaveText('Missing');
            await page.click('#review-email-clear');
            await expect(page.locator('#review-email')).toHaveValue('');
            await expect(page.locator('#review-email-status')).toHaveText('Missing');
            await expect(page.locator('#confidence')).toHaveText('75');
            await expect(page.locator('#manual-review-flag')).toHaveText('Manual Review Flagged');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('saves V38 captured fields: City, Niche, Status, Follow-Up Date, and Notes', async ({ browser }) => {
        const app = await openApp(browser);
        try {
            const { page } = app;
            await pasteAndParse(page, SAMPLE_FRONT, SAMPLE_BACK);
            await expect(page.locator('#review-status')).toHaveValue('NEW');
            await expect(page.locator('#review-city')).toHaveValue('Pune');
            await page.fill('#review-niche', 'Hardware');
            await page.selectOption('#review-status', 'QUALIFIED');
            await page.fill('#review-followup-date', '2026-12-30');
            await page.fill('#review-note', 'Captured at expo');
            await page.click('#review-save-btn');

            await expect(page.locator('#v2-leads-view')).toBeVisible();
            const state = await app.readState();
            expect(state.leads).toHaveLength(1);
            expect(state.leads[0]).toMatchObject({
                name: 'Rajesh Mehta',
                city: 'Pune',
                niche: 'Hardware',
                industry: 'Hardware',
                status: 'Contacted',
                nextFollowUp: '2026-12-30',
                note: 'Captured at expo'
            });
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('parses pasted card text, flags review fields, saves, and handles duplicates', async ({ browser }) => {
        const app = await openApp(browser);
        try {
            const { page } = app;
            await pasteAndParse(page, SAMPLE_FRONT, SAMPLE_BACK);

            await expect(page.locator('#review-name')).toHaveValue('Rajesh Mehta');
            await expect(page.locator('#review-role')).toHaveValue('Managing Director');
            await expect(page.locator('#review-company')).toHaveValue('Mehta Hardware & Tools Pvt Ltd');
            await expect(page.locator('#review-phone-0')).toHaveValue('9820411223');
            await expect(page.locator('#review-phone-1')).toHaveValue('022-28564490');
            await expect(page.locator('#review-email')).toHaveValue('rajesh@mehtahardware.in');
            await expect(page.locator('#review-gstin')).toHaveValue('27AABCM1234F1Z5');
            await expect(page.locator('#review-city')).toHaveValue('Pune');
            await expect(page.locator('#review-address')).toHaveValue(/Pune 411018/);
            await expect(page.locator('#name-confidence-hint')).toBeHidden();
            await expect(page.locator('#phone-confidence-hint')).toBeHidden();

            const rows = page.locator('#review-phone-list .v2-phone-row');
            await expect(rows).toHaveCount(2);
            await expect(rows.nth(0).locator('.v2-phone-type[data-type="whatsapp"]')).toHaveClass(/is-active/);
            await expect(rows.nth(1).locator('.v2-phone-type[data-type="office"]')).toHaveClass(/is-active/);

            // Switching primary WhatsApp type keeps only one primary WhatsApp.
            await rows.nth(1).locator('.v2-phone-type[data-type="whatsapp"]').click();
            await expect(rows.nth(1).locator('.v2-phone-type[data-type="whatsapp"]')).toHaveClass(/is-active/);
            await expect(rows.nth(0).locator('.v2-phone-type[data-type="whatsapp"]')).not.toHaveClass(/is-active/);
            await rows.nth(0).locator('.v2-phone-type[data-type="whatsapp"]').click();
            await expect(rows.nth(0).locator('.v2-phone-type[data-type="whatsapp"]')).toHaveClass(/is-active/);
            await expect(rows.nth(1).locator('.v2-phone-type[data-type="whatsapp"]')).not.toHaveClass(/is-active/);

            await page.click('#review-industry-chips button:has-text("Retail")');
            await page.click('#review-temp-pills button:has-text("Hot")');
            await page.fill('#review-note', 'Wants WhatsApp catalogue');
            await page.click('#review-save-btn');

            await expect(page.locator('#v2-leads-view')).toBeVisible();
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(1);
            await expect(page.locator('#leads-list')).toContainText('Rajesh Mehta');
            await expect(page.locator('#v2-device-pill')).toContainText('1 leads local');

            let state = await app.readState();
            expect(state.leads).toHaveLength(1);
            expect(state.leads[0]).toMatchObject({
                name: 'Rajesh Mehta',
                role: 'Managing Director',
                company: 'Mehta Hardware & Tools Pvt Ltd',
                industry: 'Retail',
                temp: 'Hot',
                note: 'Wants WhatsApp catalogue',
                city: 'Pune'
            });
            expect(state.leads[0].phones[0]).toMatchObject({ number: '9820411223', type: 'whatsapp' });

            // Re-scan same card: duplicate banner appears with Merge & Update / Save as New.
            await pasteAndParse(page, SAMPLE_FRONT, SAMPLE_BACK);
            await expect(page.locator('#duplicate-banner')).toBeVisible();
            await expect(page.locator('#duplicate-banner')).toContainText('Rajesh Mehta');
            await expect(page.locator('#merge-duplicate-btn')).toContainText('Merge & Update');
            await expect(page.locator('#save-as-new-btn')).toContainText('Save as New');
            await page.click('#save-as-new-btn');
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(2);
            state = await app.readState();
            expect(state.leads).toHaveLength(2);

            // Third scan merges into the existing lead instead of adding another.
            await pasteAndParse(page, SAMPLE_FRONT, SAMPLE_BACK);
            await page.fill('#review-note', 'Asked for demo on Friday');
            await expect(page.locator('#duplicate-banner')).toBeVisible();
            await page.click('#merge-duplicate-btn');
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(2);
            state = await app.readState();
            expect(state.leads).toHaveLength(2);
            expect(state.leads.some((lead) => lead.note.includes('Asked for demo on Friday'))).toBeTruthy();

            // Missing name/phone warnings on an empty manual review.
            await page.click('#bottom-nav-scan');
            await page.click('#raw-paste-toggle');
            await page.fill('#raw-front-text', '12345');
            await page.fill('#raw-back-text', '');
            await page.click('#raw-parse-btn');
            await expect(page.locator('#name-confidence-hint')).toBeVisible();
            await expect(page.locator('#phone-confidence-hint')).toBeVisible();
            await expect(page.locator('#review-name')).toHaveClass(/is-warning/);
            await expect(page.locator('#review-phone-0')).toHaveClass(/is-warning/);
            await expect(page.locator('#review-name-status')).toHaveText('Missing');
            await expect(page.locator('#review-phone-status')).toHaveText('Missing');
            await expect(page.locator('#manual-review-flag')).toHaveText('Manual Review Flagged');

            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('supports leads search, chips, detail drawer, and in-page delete confirmation', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_asha', name: 'Asha Rao', company: 'Asha Retail', city: 'Mumbai',
                    industry: 'Retail', temp: 'Hot', phones: [{ number: '9876500001', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_vikram', name: 'Vikram Shah', company: 'Shah Wholesale', city: 'Surat',
                    industry: 'Wholesale', temp: 'Warm', status: 'Contacted',
                    phones: [{ number: '9876500002', type: 'whatsapp' }], nextFollowUp: todayKey(3)
                }),
                seedLead({
                    id: 'lead_neha', name: 'Neha Pharma', company: 'Neha Diagnostics', city: 'Pune',
                    industry: 'Pharma', temp: 'Cold', status: 'Pending',
                    phones: [{ number: '9876500003', type: 'whatsapp' }], nextFollowUp: todayKey(-1)
                }),
                seedLead({
                    id: 'lead_kiran', name: 'Kiran Services', company: 'Kiran Services', city: 'Thane',
                    industry: 'Services', temp: 'Warm', status: 'Pending',
                    phones: [{ number: '9876500004', type: 'whatsapp' }], nextFollowUp: todayKey(0)
                }),
                seedLead({
                    id: 'lead_done', name: 'Old Lead', company: 'Done Co', status: 'Done',
                    phones: [{ number: '9876500005', type: 'whatsapp' }], nextFollowUp: todayKey(-2)
                })
            ]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(5);
            await expect(page.locator('#followups-badge')).toBeVisible();
            await expect(page.locator('#followups-badge')).toHaveText('2');

            await page.click('#lead-filter-chips button:has-text("🔥 Hot")');
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(1);
            await expect(page.locator('#leads-list')).toContainText('Asha Rao');
            await page.click('#lead-filter-chips button:has-text("Retail")');
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(1);
            await page.click('#lead-filter-chips button:has-text("Pharma")');
            await expect(page.locator('#leads-list')).toContainText('Neha Pharma');
            await page.click('#lead-filter-chips button:has-text("All")');
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(5);

            await page.fill('#leads-search', 'Vikram');
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(1);
            await expect(page.locator('#leads-list')).toContainText('Vikram Shah');
            await page.fill('#leads-search', '');
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(5);

            await page.locator('.v2-lead-row[data-lead-id="lead_asha"]').click();
            await expect(page.locator('#lead-detail-drawer')).toBeVisible();
            await expect(page.locator('#lead-detail-drawer')).toContainText('Asha Rao');
            await expect(page.locator('#lead-detail-drawer')).toContainText('Asha Retail');

            await page.click('#lead-detail-delete-btn');
            await expect(page.locator('#delete-confirm-modal')).toBeVisible();
            await expect(page.locator('#delete-confirm-modal')).toContainText('Asha Rao');
            await page.locator('#delete-confirm-modal button:has-text("Cancel")').click();
            await expect(page.locator('#delete-confirm-modal')).toBeHidden();
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(5);

            await page.click('#lead-detail-delete-btn');
            await page.click('#confirm-delete-btn');
            await expect(page.locator('#delete-confirm-modal')).toBeHidden();
            await expect(page.locator('#lead-detail-drawer')).toBeHidden();
            await expect(page.locator('#leads-list .v2-lead-row')).toHaveCount(4);
            const persisted = await app.readState();
            expect(persisted.leads.some((lead) => lead.id === 'lead_asha')).toBeFalsy();

            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('groups follow-ups, toggles upcoming/completed, and syncs shared templates', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({ id: 'lead_overdue', name: 'Overdue One', nextFollowUp: todayKey(-1), status: 'Pending' }),
                seedLead({ id: 'lead_today', name: 'Today One', nextFollowUp: todayKey(0), status: 'Contacted' }),
                seedLead({ id: 'lead_upcoming', name: 'Upcoming One', nextFollowUp: todayKey(4), status: 'Pending' }),
                seedLead({ id: 'lead_done', name: 'Completed One', nextFollowUp: todayKey(-3), status: 'Done' })
            ]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await expect(page.locator('#followups-badge')).toHaveText('2');
            await page.click('#bottom-nav-followups');
            await expect(page.locator('#v2-followups-view')).toBeVisible();

            await expect(page.locator('#followups-overdue .v2-followup-row')).toHaveCount(1);
            await expect(page.locator('#followups-overdue')).toContainText('Overdue One');
            await expect(page.locator('#followups-today .v2-followup-row')).toHaveCount(1);
            await expect(page.locator('#followups-today')).toContainText('Today One');
            await expect(page.locator('#followups-upcoming')).toBeHidden();
            await page.click('#followups-upcoming-toggle');
            await expect(page.locator('#followups-upcoming')).toBeVisible();
            await expect(page.locator('#followups-upcoming')).toContainText('Upcoming One');
            await expect(page.locator('#followups-upcoming')).toContainText('Completed One');

            const stepPills = page.locator('#template-step-pills .v2-step-pill');
            await expect(stepPills).toHaveCount(13);
            await expect(page.locator('#template-step-pills')).toContainText('Day 0 — Intro Pitch');
            await expect(page.locator('#template-step-pills')).toContainText('Day 2 — Value Follow-Up');
            await expect(page.locator('#template-step-pills')).toContainText('Day 5 — Send Brochure');
            await expect(page.locator('#template-step-pills')).toContainText('Day 10 — Loyalty Offer');
            await expect(page.locator('#template-step-pills')).toContainText('Trade Exhibition Exhibitors — Opener');
            await expect(page.locator('#template-step-pills')).toContainText('Real Estate Brokers — Opener');

            await page.locator('#template-step-pills .v2-step-pill', { hasText: 'Trade Exhibition Exhibitors — Opener' }).click();
            const selectedCardText = page.locator('#templates-list .v2-template-card__text');
            await expect(selectedCardText).toContainText('Hi [Name], saw you exhibited at [Expo Name].');
            await expect(selectedCardText).not.toContainText('{FirstName}');

            // Multi-line bullet templates preserve line breaks in the rendered card.
            await page.locator('#template-step-pills .v2-step-pill', { hasText: 'Trade Exhibition Exhibitors — Follow-up Questions' }).click();
            const followupText = await selectedCardText.evaluate((el) => ({
                text: el.textContent,
                whiteSpace: getComputedStyle(el).whiteSpace,
                innerText: el.innerText
            }));
            expect(followupText.whiteSpace).toBe('pre-wrap');
            expect(followupText.text.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(4);
            expect(followupText.innerText.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(4);

            await expect(page.locator('#template-add-btn')).toHaveText('+ Add / Edit');

            await page.click('#template-add-btn');
            await expect(page.locator('#template-add-btn')).toHaveText('Done');
            await expect(page.locator('#templates-list')).toContainText('no pitch');
            await expect(page.locator('#templates-list')).toContainText('Would it be okay');
            await expect(page.locator('#templates-list')).toContainText('No pressure either way');
            await expect(page.locator('#templates-list')).toContainText('Post-Demo ₹999 Pilot Pitch');
            await page.click('#template-add-preset-btn');
            await expect(page.locator('#template-editor-sheet')).toBeVisible();
            await page.fill('#template-label-input', 'Day 7 — Case Study');
            await page.fill('#template-step-input', '7');
            await page.fill('#template-text-input', 'Hi {FirstName}, here is a case study for {Company}. {NoteContext}');
            await page.locator('#template-editor-sheet .v2-token-chip:has-text("{Company}")').click();
            await page.click('#template-save-btn');
            await expect(page.locator('#template-editor-sheet')).toBeHidden();
            await expect(page.locator('#template-step-pills .v2-step-pill')).toHaveCount(14);
            await expect(page.locator('#template-step-pills')).toContainText('Day 7 — Case Study');

            let saved = await app.readState();
            expect(saved.templates).toHaveLength(14);
            const added = saved.templates.find((tpl) => tpl.label === 'Day 7 — Case Study');
            expect(added).toBeTruthy();
            expect(added.text).toContain('{FirstName}');
            expect(added.text).toContain('{Company}');

            // Edit the new template from the Follow-Ups manager.
            const addedCard = page.locator(`#templates-list [data-template-id="${added.id}"]`);
            await addedCard.locator('button:has-text("Edit")').click();
            await expect(page.locator('#template-editor-sheet')).toBeVisible();
            await page.fill('#template-label-input', 'Day 7 — Case Study Updated');
            await page.click('#template-save-btn');
            await expect(page.locator('#template-step-pills')).toContainText('Day 7 — Case Study Updated');
            saved = await app.readState();
            expect(saved.templates.find((tpl) => tpl.id === added.id).label).toBe('Day 7 — Case Study Updated');

            // Shared manager appears inside the 1-Tap WhatsApp sheet too.
            await page.click('#bottom-nav-leads');
            await page.locator('.v2-lead-row[data-lead-id="lead_overdue"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await expect(page.locator('#wa-step-pills')).toContainText('Day 7 — Case Study Updated');
            await page.click('#wa-manage-btn');
            await expect(page.locator('#wa-manage-panel')).toBeVisible();
            await expect(page.locator('#wa-manage-panel')).toContainText('Day 7 — Case Study Updated');
            await page.click('#wa-manage-panel button:has-text("+ Add Preset")');
            await expect(page.locator('#template-editor-sheet')).toBeVisible();
            await page.fill('#template-label-input', 'Day 14 — Referral');
            await page.fill('#template-step-input', '14');
            await page.fill('#template-text-input', 'Hi {FirstName}, referral note for {Company}.');
            await page.click('#template-save-btn');
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await expect(page.locator('#wa-step-pills')).toContainText('Day 14 — Referral');

            saved = await app.readState();
            expect(saved.templates).toHaveLength(15);
            expect(saved.templates.find((tpl) => tpl.label === 'Day 14 — Referral')).toBeTruthy();

            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('prevents deleting the last template in both manager views', async ({ browser }) => {
        const state = {
            leads: [seedLead({ id: 'lead_wa', name: 'Solo Lead' })],
            templates: [{ id: 'tpl_only', step: 0, label: 'Only Template', text: 'Hi {FirstName}' }]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.click('#bottom-nav-followups');
            await page.click('#template-add-btn');
            const deleteBtn = page.locator('#templates-list [data-template-id="tpl_only"] button:has-text("Delete")');
            await deleteBtn.click();
            await expect(page.locator('#v2-toast')).toContainText('Keep at least one template.');
            await expect(page.locator('#templates-list [data-template-id="tpl_only"]')).toHaveCount(1);
            let persisted = await app.readState();
            expect(persisted.templates).toHaveLength(1);

            await page.click('#bottom-nav-leads');
            await page.locator('.v2-lead-row[data-lead-id="lead_wa"] .v2-row-btn--wa').click();
            await page.click('#wa-manage-btn');
            await page.locator('#wa-manage-panel button:has-text("Delete")').click();
            await expect(page.locator('#v2-toast')).toContainText('Keep at least one template.');
            persisted = await app.readState();
            expect(persisted.templates).toHaveLength(1);

            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('1-Tap WhatsApp sheet interpolates, copies with fallback, opens wa.me, and stamps follow-up', async ({ browser }) => {
        const state = {
            leads: [seedLead({
                id: 'lead_wa',
                name: 'Rajesh Mehta',
                company: 'Mehta Hardware',
                note: 'Asked for catalogue',
                phones: [{ number: '9820411223', type: 'whatsapp' }],
                status: 'Pending'
            })]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.locator('.v2-lead-row[data-lead-id="lead_wa"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            const messageBox = page.locator('#wa-message-box');
            await expect(messageBox).toHaveValue(/Hi Rajesh/);
            await expect(messageBox).toHaveValue(/Mehta Hardware/);
            await expect(messageBox).toHaveValue(/Asked for catalogue/);

            await page.locator('#wa-step-pills button:has-text("Day 2 — Value Follow-Up")').click();
            await expect(messageBox).toHaveValue(/Hi Rajesh/);
            await messageBox.fill('Custom hello Rajesh');

            // Force clipboard rejection to exercise the execCommand fallback.
            await page.evaluate(() => {
                window.__copied = '';
                Object.defineProperty(navigator, 'clipboard', {
                    configurable: true,
                    value: { writeText: () => Promise.reject(new Error('clipboard denied')) }
                });
                document.execCommand = (command) => {
                    if (command === 'copy') {
                        const helper = Array.from(document.querySelectorAll('textarea'))
                            .find((el) => el.style.position === 'fixed');
                        window.__copied = helper ? helper.value : '';
                        return true;
                    }
                    return false;
                };
            });
            await page.click('#wa-copy-btn');
            await expect(page.locator('#v2-toast')).toContainText('Message copied.');
            expect(await page.evaluate(() => window.__copied)).toBe('Custom hello Rajesh');

            await page.evaluate(() => {
                window.__opened = [];
                window.open = (url) => {
                    window.__opened.push(url);
                    return null;
                };
            });
            await page.click('#wa-open-btn');
            await expect(page.locator('#wa-stamp-panel')).toBeVisible();
            const opened = await page.evaluate(() => window.__opened);
            expect(opened).toHaveLength(1);
            expect(opened[0].startsWith('https://wa.me/919820411223?text=')).toBeTruthy();
            expect(decodeURIComponent(opened[0].split('?text=')[1])).toBe('Custom hello Rajesh');

            let persisted = await app.readState();
            expect(persisted.leads[0].status).toBe('Contacted');
            await page.click('[data-wa-stamp="3days"]');
            await expect(page.locator('#wa-sheet')).toBeHidden();
            persisted = await app.readState();
            expect(persisted.leads[0].nextFollowUp).toBe(todayKey(3));
            expect(persisted.leads[0].status).toBe('Contacted');

            // Mark Done closes the follow-up.
            await page.locator('.v2-lead-row[data-lead-id="lead_wa"] .v2-row-btn--wa').click();
            await page.evaluate(() => { window.open = () => null; });
            await page.click('#wa-open-btn');
            await page.click('[data-wa-stamp="done"]');
            persisted = await app.readState();
            expect(persisted.leads[0].status).toBe('Done');

            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('audience discovery templates keep placeholders, bullets, and line breaks when copied', async ({ browser }) => {
        const state = {
            leads: [seedLead({
                id: 'lead_discovery',
                name: 'Rajesh Mehta',
                company: 'Mehta Hardware',
                phones: [{ number: '9820411223', type: 'whatsapp' }],
                status: 'Pending'
            })]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.locator('.v2-lead-row[data-lead-id="lead_discovery"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await page.evaluate(() => {
                window.__copied = '';
                Object.defineProperty(navigator, 'clipboard', {
                    configurable: true,
                    value: {
                        writeText: (text) => {
                            window.__copied = text;
                            return Promise.resolve();
                        }
                    }
                });
            });

            const messageBox = page.locator('#wa-message-box');
            await page.locator('#wa-step-pills .v2-step-pill', { hasText: 'Trade Exhibition Exhibitors — Follow-up Questions' }).click();
            const followup = await messageBox.inputValue();
            expect(followup.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(4);
            await page.click('#wa-copy-btn');
            await expect(page.locator('#v2-toast')).toContainText('Message copied.');
            expect(await page.evaluate(() => window.__copied)).toBe(followup);

            await page.locator('#wa-step-pills .v2-step-pill', { hasText: 'Trade Exhibition Exhibitors — Opener' }).click();
            const opener = await messageBox.inputValue();
            expect(opener).toBe('Hi [Name], saw you exhibited at [Expo Name]. Quick question — after the show, how many visitor cards did your team end up with, and are they all followed up yet?');
            await page.click('#wa-copy-btn');
            expect(await page.evaluate(() => window.__copied)).toBe(opener);

            await page.locator('#wa-step-pills .v2-step-pill', { hasText: 'Real Estate Brokers — Opener' }).click();
            const brokerOpener = await messageBox.inputValue();
            expect(brokerOpener).toContain('Hi [Name], quick question from a fellow [City/Area] networking circle');
            expect(brokerOpener).not.toContain('{FirstName}');
            await page.click('#wa-copy-btn');
            expect(await page.evaluate(() => window.__copied)).toBe(brokerOpener);

            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('settings shows storage stats, exports JSON/CSV, and restores with merge or replace', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({ id: 'lead_1', name: 'Existing One', phones: [{ number: '9876500011', type: 'whatsapp' }] }),
                seedLead({ id: 'lead_2', name: 'Existing Two', phones: [{ number: '9876500012', type: 'whatsapp' }] })
            ],
            templates: [{ id: 'tpl_custom', step: 1, label: 'Custom Template', text: 'Hi {FirstName}' }]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.click('#v2-settings-btn');
            await expect(page.locator('#settings-sheet')).toBeVisible();
            await expect(page.locator('#settings-sheet')).toContainText('0 Bytes Uploaded');
            await expect(page.locator('#settings-lead-count')).toHaveText('2');
            await expect(page.locator('#settings-storage-kb')).toHaveText(/KB$/);
            await expect(page.locator('#settings-last-backup')).toHaveText('Never');
            await page.waitForFunction(() => {
                const el = document.querySelector('#pwa-health-status');
                return el && /Service Worker|not registered|unsupported/.test(el.textContent || '');
            }, null, { timeout: 15000 });
            await expect(page.locator('#pwa-health-status')).not.toContainText('failed');

            const jsonDownloadPromise = page.waitForEvent('download');
            await page.click('#backup-json-btn');
            const jsonDownload = await jsonDownloadPromise;
            expect(jsonDownload.suggestedFilename()).toMatch(/^clienthub-backup-\d{4}-\d{2}-\d{2}\.json$/);
            const jsonPath = await jsonDownload.path();
            const backup = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
            expect(backup.schema).toBe(2);
            expect(backup.leads).toHaveLength(2);
            expect(backup.templates).toHaveLength(1);
            expect(backup.newLeadsSinceBackup).toBe(0);
            await expect(page.locator('#v2-backup-dot')).toBeHidden();

            const csvDownloadPromise = page.waitForEvent('download');
            await page.click('#export-csv-btn');
            const csvDownload = await csvDownloadPromise;
            expect(csvDownload.suggestedFilename()).toMatch(/^clienthub-leads-\d{4}-\d{2}-\d{2}\.csv$/);
            const csvText = fs.readFileSync(await csvDownload.path(), 'utf8');
            expect(csvText).toContain('Name,Role,Company');
            expect(csvText).toContain('Existing One');
            expect(csvText).toContain('Existing Two');

            const restorePayload = {
                app: 'ClientHub',
                schema: 2,
                exportedAt: new Date().toISOString(),
                leads: [
                    seedLead({ id: 'lead_dup', name: 'Existing One Copy', phones: [{ number: '9876500011', type: 'whatsapp' }] }),
                    seedLead({ id: 'lead_new1', name: 'New One', phones: [{ number: '9876500021', type: 'whatsapp' }] }),
                    seedLead({ id: 'lead_new2', name: 'New Two', phones: [{ number: '9876500022', type: 'whatsapp' }] })
                ],
                templates: [{ id: 'tpl_restored', step: 3, label: 'Restored Template', text: 'Hi {FirstName}' }]
            };
            await page.setInputFiles('#restore-input', {
                name: 'clienthub-restore.json',
                mimeType: 'application/json',
                buffer: Buffer.from(JSON.stringify(restorePayload))
            });
            await expect(page.locator('#restore-preview')).toBeVisible();
            await expect(page.locator('#restore-preview')).toContainText('3 lead(s) in file');
            await expect(page.locator('#restore-preview')).toContainText('2 new');
            await expect(page.locator('#restore-preview')).toContainText('1 duplicate(s)');
            await expect(page.locator('#restore-preview')).toContainText('1 template(s)');
            await page.click('#restore-merge-btn');
            await expect(page.locator('#restore-preview')).toBeHidden();
            await expect(page.locator('#settings-lead-count')).toHaveText('4');
            let persisted = await app.readState();
            expect(persisted.leads).toHaveLength(4);
            expect(persisted.leads.some((lead) => lead.name === 'Existing One Copy')).toBeFalsy();
            expect(persisted.templates.map((tpl) => tpl.label)).toEqual(['Custom Template', 'Restored Template']);

            await page.setInputFiles('#restore-input', {
                name: 'clienthub-restore.json',
                mimeType: 'application/json',
                buffer: Buffer.from(JSON.stringify(restorePayload))
            });
            await expect(page.locator('#restore-preview')).toContainText('3 lead(s) in file');
            await expect(page.locator('#restore-preview')).toContainText('0 new');
            await expect(page.locator('#restore-preview')).toContainText('3 duplicate(s)');
            await page.click('#restore-replace-btn');
            await expect(page.locator('#restore-preview')).toBeHidden();
            await expect(page.locator('#settings-lead-count')).toHaveText('3');
            persisted = await app.readState();
            expect(persisted.leads).toHaveLength(3);
            expect(persisted.templates.map((tpl) => tpl.label)).toEqual(['Restored Template']);

            await page.click('#settings-close-btn');
            await expect(page.locator('#settings-sheet')).toBeHidden();
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('exposes the dedicated voice parser and reports unsupported browsers', async ({ browser }) => {
        const app = await openApp(browser);
        try {
            const { page } = app;
            await page.waitForFunction(
                () => Boolean(window.ClientHubVoice && typeof window.ClientHubVoice.parse === 'function'),
                null,
                { timeout: 20000 }
            );

            const parsed = await page.evaluate(() => {
                const parse = window.ClientHubVoice.parse;
                return {
                    full: parse('Meera Nair WhatsApp nine eight two zero four seven seven eight eight nine, '
                        + 'company Nair Logistics, role Founder, event SaaS Rising Bengaluru, '
                        + 'hook AI invoice automation, proof a six person agency booked eleven calls.'),
                    legacy: parse('Rohan Rohan WhatsApp nine eight two zero four four five five six six'),
                    empty: parse('')
                };
            });
            expect(parsed.full).toMatchObject({
                name: 'Meera Nair',
                whatsapp: '9820477889',
                company: 'Nair Logistics',
                jobTitle: 'Founder',
                event: 'SaaS Rising Bengaluru',
                hook: 'AI invoice automation',
                proof: 'a six person agency booked eleven calls'
            });
            expect(parsed.legacy).toMatchObject({ name: 'Rohan', whatsapp: '9820445566' });
            expect(parsed.empty).toMatchObject({
                name: '', whatsapp: '', company: '', jobTitle: '', event: '', hook: '', proof: '', rawTranscript: ''
            });

            await page.click('#bottom-nav-scan');
            await expect(page.locator('#voice-capture-panel')).toBeVisible();
            await expect(page.locator('#voice-capture-hint')).toContainText('role, event, hook or proof');
            await page.evaluate(() => {
                window.SpeechRecognition = undefined;
                window.webkitSpeechRecognition = undefined;
            });
            await page.click('#voice-capture-btn');
            await expect(page.locator('#voice-capture-status')).toContainText('not supported');
            await expect(page.locator('#voice-capture-btn')).toHaveAttribute('aria-pressed', 'false');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('captures spoken lead details and outreach context via dedicated Voice Capture', async ({ browser }) => {
        const app = await openApp(browser);
        try {
            const { page } = app;
            await page.waitForFunction(
                () => Boolean(window.ClientHubVoice && typeof window.ClientHubVoice.parse === 'function'),
                null,
                { timeout: 20000 }
            );
            await page.evaluate(() => {
                window.__voiceStopped = false;
                window.ClientHubVoice.isSupported = () => true;
                window.ClientHubVoice.start = (opts) => {
                    window.__voiceOpts = opts;
                    if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('listening');
                    return {
                        stop: () => {
                            window.__voiceStopped = true;
                            if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('idle');
                        }
                    };
                };
            });

            await page.click('#bottom-nav-scan');
            await expect(page.locator('#voice-capture-panel')).toBeVisible();
            await page.click('#voice-capture-btn');
            await expect(page.locator('#voice-capture-btn')).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('#voice-capture-btn')).toContainText('Stop Voice Capture');
            await expect(page.locator('#voice-capture-status')).toContainText('Listening');

            await page.evaluate(() => {
                window.__voiceOpts.onInterim('Meera Nair WhatsApp nine eight two zero');
            });
            await expect(page.locator('#voice-capture-status')).toHaveText('Heard: "Meera Nair WhatsApp nine eight two zero"');

            await page.evaluate(() => {
                const transcript = 'Meera Nair WhatsApp nine eight two zero four seven seven eight eight nine, '
                    + 'company Nair Logistics, role Founder, event SaaS Rising Bengaluru, '
                    + 'hook AI invoice automation, proof a six person agency booked eleven calls.';
                window.__voiceOpts.onResult(window.ClientHubVoice.parse(transcript));
            });
            await expect(page.locator('#voice-capture-status'))
                .toContainText('Captured: Meera Nair | 9820477889 + company, role, event, hook, proof');
            await expect(page.locator('#v2-scan-view')).toBeVisible();

            await page.click('#voice-capture-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-name')).toHaveValue('Meera Nair');
            await expect(page.locator('#review-role')).toHaveValue('Founder');
            await expect(page.locator('#review-company')).toHaveValue('Nair Logistics');
            await expect(page.locator('#review-phone-0')).toHaveValue('9820477889');
            const note = page.locator('#review-note');
            await expect(note).toHaveValue(/Event: SaaS Rising Bengaluru/);
            await expect(note).toHaveValue(/Hook: AI invoice automation/);
            await expect(note).toHaveValue(/Proof: a six person agency booked eleven calls/);
            await expect(page.locator('#review-mic-btn')).toBeVisible();
            expect(await page.evaluate(() => window.__voiceStopped)).toBe(true);

            await page.click('#review-save-btn');
            await expect(page.locator('#v2-leads-view')).toBeVisible();
            const state = await app.readState();
            expect(state.leads).toHaveLength(1);
            expect(state.leads[0]).toMatchObject({
                name: 'Meera Nair',
                role: 'Founder',
                company: 'Nair Logistics'
            });
            expect(state.leads[0].phones[0]).toMatchObject({ number: '9820477889', type: 'whatsapp' });
            expect(state.leads[0].note).toContain('Event: SaaS Rising Bengaluru');
            expect(state.leads[0].note).toContain('Hook: AI invoice automation');
            expect(state.leads[0].note).toContain('Proof: a six person agency booked eleven calls');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('applies voice capture automatically when recognition ends', async ({ browser }) => {
        const app = await openApp(browser);
        try {
            const { page } = app;
            await page.waitForFunction(
                () => Boolean(window.ClientHubVoice && typeof window.ClientHubVoice.parse === 'function'),
                null,
                { timeout: 20000 }
            );
            await page.evaluate(() => {
                window.ClientHubVoice.isSupported = () => true;
                window.ClientHubVoice.start = (opts) => {
                    if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('listening');
                    const parsed = window.ClientHubVoice.parse(
                        'Rohan Deshmukh WhatsApp nine eight two zero four four five five six six, company Deshmukh Traders'
                    );
                    if (opts && typeof opts.onResult === 'function') opts.onResult(parsed);
                    if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('idle');
                    return { stop: () => {} };
                };
            });

            await page.click('#bottom-nav-scan');
            await page.click('#voice-capture-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#review-name')).toHaveValue('Rohan Deshmukh');
            await expect(page.locator('#review-company')).toHaveValue('Deshmukh Traders');
            await expect(page.locator('#review-phone-0')).toHaveValue('9820445566');
            await expect(page.locator('#v2-toast')).toContainText('Voice details captured');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('restores scenario outreach packs, cadence, context tokens, readiness, compliance toggles and sticky context', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_meera',
                    name: 'Meera Nair',
                    role: 'Founder',
                    company: 'Nair Logistics',
                    status: 'Pending',
                    phones: [{ number: '9820477889', type: 'whatsapp' }],
                    note: 'Met at expo\nEvent: SaaS Rising Bengaluru\nHook: AI invoice demo\nProof: a 6-person agency booked 11 calls'
                }),
                seedLead({
                    id: 'lead_sticky',
                    name: 'Sticky Lead',
                    company: 'Sticky Co',
                    phones: [{ number: '9876500012', type: 'whatsapp' }]
                })
            ]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.locator('.v2-lead-row[data-lead-id="lead_meera"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();

            const packs = page.locator('#wa-pack-pills .v2-step-pill');
            await expect(packs).toHaveText(['Event & Expo', 'Founder & SaaS', 'MSME & Local Business', 'Custom']);
            await expect(page.locator('#wa-event-context')).toHaveValue('SaaS Rising Bengaluru');
            await expect(page.locator('#wa-hook-note')).toHaveValue('AI invoice demo');
            await expect(page.locator('#wa-proof-point')).toHaveValue('a 6-person agency booked 11 calls');

            // Opening the sheet still uses the first shared template.
            const messageBox = page.locator('#wa-message-box');
            await expect(messageBox).toHaveValue(/Hi Meera/);

            // Event pack Day 0 / Day 3 / Day 7 cadence with context interpolation.
            await page.locator('#wa-pack-pills .v2-step-pill', { hasText: 'Event & Expo' }).click();
            await expect(messageBox).toHaveValue("Hi Meera, great meeting you at SaaS Rising Bengaluru today! (AI invoice demo) Would it be useful if I sent a quick summary of our chat so the leads you collected for Nair Logistics don't go cold?");
            await expect(page.locator('#wa-active-preset')).toContainText('Loaded: Event & Expo - Day 0 Same-Day Handshake');
            await expect(page.locator('#wa-stage-pills .v2-step-pill')).toHaveText(['Day 0', 'Day 3', 'Day 7']);
            await page.locator('#wa-stage-pills .v2-step-pill', { hasText: 'Day 3' }).click();
            await expect(messageBox).toHaveValue('Hi Meera, quick follow-up after SaaS Rising Bengaluru. One idea for Nair Logistics: note the next step for each expo contact while the conversation is still fresh. Quick example from a fellow founder: a 6-person agency booked 11 calls. Worth a 2-line breakdown?');
            await page.locator('#wa-stage-pills .v2-step-pill', { hasText: 'Day 7' }).click();
            await expect(messageBox).toHaveValue('Hi Meera, last note from my side after SaaS Rising Bengaluru. If follow-ups are not a priority for Nair Logistics right now, no stress at all—should I check back next month?');

            // Founder pack.
            await page.locator('#wa-pack-pills .v2-step-pill', { hasText: 'Founder & SaaS' }).click();
            await expect(messageBox).toHaveValue("Hi Meera, great connecting about Nair Logistics (AI invoice demo). I had one quick thought on turning networking introductions into real conversations instead of forgotten contacts. Would you be open to swapping notes?");
            await page.locator('#wa-stage-pills .v2-step-pill', { hasText: 'Day 3' }).click();
            await expect(messageBox).toHaveValue("Hi Meera, quick follow-up for Nair Logistics. Quick example from a fellow founder: a 6-person agency booked 11 calls. Would a simple checklist for turning introductions into discovery conversations be useful?");

            // MSME pack + clearing context re-renders and cleans optional tokens.
            await page.locator('#wa-pack-pills .v2-step-pill', { hasText: 'MSME & Local Business' }).click();
            await page.locator('#wa-stage-pills .v2-step-pill', { hasText: 'Day 3' }).click();
            await page.fill('#wa-event-context', '');
            await page.fill('#wa-hook-note', '');
            await page.fill('#wa-proof-point', '');
            await expect(messageBox).toHaveValue("Hi Meera, sharing a quick result. If you'd like, I can send a simple follow-up checklist so Nair Logistics keeps buyer enquiries and quotations moving. Just reply YES if useful.");
            const cleaned = await messageBox.inputValue();
            expect(cleaned).not.toContain('{{');
            expect(cleaned).not.toMatch(/\s{2,}|\(\s*\)/);

            // Custom pack keeps its built-in Day 0 template.
            await page.locator('#wa-pack-pills .v2-step-pill', { hasText: 'Custom' }).click();
            await expect(page.locator('#wa-stage-pills .v2-step-pill')).toHaveText(['Day 0']);
            await expect(messageBox).toHaveValue("Hi Meera, following up about Nair Logistics. I wanted to make sure your enquiry doesn't get lost in a busy week. Would it be useful if I sent a short summary of the next steps?");

            // Reply readiness badge tones and non-blocking spam hint.
            await messageBox.fill(wordsText(50));
            await expect(page.locator('#wa-word-count')).toHaveText('50 words');
            await expect(page.locator('#wa-word-count')).toHaveClass(/v2-wa-pill--success/);
            await expect(page.locator('#wa-readiness-label')).toHaveText('Concise');
            await messageBox.fill(wordsText(51));
            await expect(page.locator('#wa-word-count')).toHaveText('51 words');
            await expect(page.locator('#wa-word-count')).toHaveClass(/v2-wa-pill--warning/);
            await expect(page.locator('#wa-readiness-label')).toHaveText('Getting long');
            await messageBox.fill(wordsText(81));
            await expect(page.locator('#wa-word-count')).toHaveText('81 words');
            await expect(page.locator('#wa-word-count')).toHaveClass(/v2-wa-pill--danger/);
            await expect(page.locator('#wa-readiness-label')).toHaveText('Shorten for better replies');
            await messageBox.fill('Hi Meera, just checking in and bumping this 10x');
            await expect(page.locator('#wa-spam-hint')).toBeVisible();
            await expect(page.locator('#wa-spam-hint')).toContainText('lead with value');
            await messageBox.fill('Hi Meera, sharing a quick pricing breakdown.');
            await expect(page.locator('#wa-spam-hint')).toBeHidden();
            await expect(page.locator('#wa-timing-hint')).toContainText('Best B2B windows: within 2 hrs of meeting, or Tue-Thu 10-12 / 2-4 PM.');

            // Compliance footer toggles append and remove exact copy.
            await messageBox.fill('Hi {{name}}');
            await page.click('#wa-cta-toggle');
            await expect(messageBox).toHaveValue('Hi {{name}} Just reply YES if relevant.');
            await expect(page.locator('#wa-cta-toggle')).toHaveAttribute('aria-pressed', 'true');
            await page.click('#wa-optout-toggle');
            await expect(messageBox).toHaveValue("Hi {{name}} Just reply YES if relevant. Not relevant? Reply STOP and I won't follow up.");
            await expect(page.locator('#wa-optout-toggle')).toHaveAttribute('aria-pressed', 'true');
            await page.click('#wa-cta-toggle');
            await expect(messageBox).toHaveValue("Hi {{name}} Not relevant? Reply STOP and I won't follow up.");
            await expect(page.locator('#wa-cta-toggle')).toHaveAttribute('aria-pressed', 'false');

            // Save the active scenario preset into shared templates.
            await page.locator('#wa-pack-pills .v2-step-pill', { hasText: 'Event & Expo' }).click();
            await page.locator('#wa-stage-pills .v2-step-pill', { hasText: 'Day 3' }).click();
            await expect(page.locator('#wa-save-template-btn')).toBeVisible();
            await page.click('#wa-save-template-btn');
            await expect(page.locator('#template-editor-sheet')).toBeVisible();
            await expect(page.locator('#template-label-input')).toHaveValue('Event & Expo - Day 3 Value Follow-Up');
            await expect(page.locator('#template-text-input')).toHaveValue(/\{\{name\}\}.*\{\{event\}\}.*\{\{proof\}\}/);
            await page.click('#template-save-btn');
            await expect(page.locator('#template-editor-sheet')).toBeHidden();
            await expect(page.locator('#wa-step-pills')).toContainText('Event & Expo - Day 3 Value Follow-Up');
            const saved = await app.readState();
            expect(saved.templates).toHaveLength(14);
            const savedOutreach = saved.templates.find((tpl) => tpl.label === 'Event & Expo - Day 3 Value Follow-Up');
            expect(savedOutreach.step).toBe(3);
            expect(savedOutreach.text).toContain('{{proof}}');

            // Sticky event context persists across reload for a lead without note context.
            await page.click('#wa-close-btn');
            await expect(page.locator('#wa-sheet')).toBeHidden();
            await page.locator('.v2-lead-row[data-lead-id="lead_sticky"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await page.fill('#wa-event-context', 'Founder Meetup Mumbai');
            await page.reload({ waitUntil: 'load' });
            await page.waitForFunction(() => {
                const appEl = document.querySelector('#v2-app');
                if (!window.Alpine || typeof window.Alpine.$data !== 'function' || !appEl) return false;
                const data = window.Alpine.$data(appEl);
                return Boolean(data && typeof data.setTab === 'function');
            }, null, { timeout: 20000 });
            await page.waitForTimeout(100);
            await page.locator('.v2-lead-row[data-lead-id="lead_sticky"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await expect(page.locator('#wa-event-context')).toHaveValue('Founder Meetup Mumbai');
            await expect(page.locator('#wa-message-box')).toHaveValue(/Hi Sticky/);

            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('duplicates an existing template', async ({ browser }) => {
        const state = {
            leads: [],
            templates: [{ id: 'tpl_1', step: 0, label: 'Day 0 — Intro', text: 'Hi {FirstName}' }]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.click('#bottom-nav-followups');
            await page.click('#template-add-btn');
            await page.waitForFunction(() => window.Alpine.$data(document.querySelector('#v2-app')).followTemplatesManageOpen === true);

            const firstTpl = page.locator('.v2-template-card').first();
            const originalLabel = await firstTpl.locator('.v2-template-card__label').textContent();
            await firstTpl.locator('button:has-text("Edit")').click();

            await expect(page.locator('#template-editor-sheet')).toBeVisible();
            await page.click('button:has-text("Duplicate")');

            await expect(page.locator('#template-editor-sheet')).toBeVisible();
            await expect(page.locator('#template-label-input')).toHaveValue(`Copy of ${originalLabel.trim()}`);
            await page.click('#template-save-btn');

            await expect(page.locator('#template-step-pills')).toContainText(`Copy of ${originalLabel.trim()}`);
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('saves custom presets with pack and touch stage, records outcomes, and displays preset performance readout', async ({ browser }) => {
        test.setTimeout(60000);
        const state = {
            leads: [seedLead({
                id: 'lead_outcome_test',
                name: 'Test Lead',
                phones: [{ number: '9820400000', type: 'whatsapp' }]
            })]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.locator('.v2-lead-row[data-lead-id="lead_outcome_test"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await page.fill('#wa-message-box', 'Hi {FirstName}, custom preset note.');
            await page.fill('#whatsapp-custom-preset-name', 'My Custom Preset');
            await page.selectOption('#whatsapp-custom-preset-pack', 'event');
            await page.selectOption('#whatsapp-custom-preset-stage', 'Day 3');
            await page.click('#whatsapp-save-custom-preset');
            await expect(page.locator('#whatsapp-preset-notice')).toContainText('Saved "My Custom Preset"');
            await expect(page.locator('#wa-active-preset')).toContainText('Day 3 My Custom Preset');
            await expect(page.locator('#wa-preset-select')).toContainText('Day 3 - My Custom Preset');

            const savedPreset = await page.evaluate(async () => {
                const items = await window.ClientHubWhatsAppPresets.listCustomPresets();
                return items[0] || null;
            });
            expect(savedPreset).toMatchObject({
                label: 'My Custom Preset',
                pack: 'event',
                touchStage: 'Day 3',
                template: 'Hi {FirstName}, custom preset note.'
            });

            // Queue opening records an opened outcome against the last selected preset.
            await page.click('#wa-close-btn');
            await expect(page.locator('#wa-sheet')).toBeHidden();
            await page.click('#open-outreach-queue-btn');
            await expect(page.locator('#queue-sheet')).toBeVisible();
            await page.evaluate(() => {
                window.__outcomeOpened = [];
                window.open = (url) => {
                    window.__outcomeOpened.push(url);
                    return null;
                };
            });
            await page.click('#open-next-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('1 opened this session');
            const leadId = 'lead_outcome_test';
            await expect(page.locator('[data-wa-replied="' + leadId + '"]')).toBeVisible();
            await page.click('[data-wa-replied="' + leadId + '"]');
            await expect(page.locator('#v2-toast')).toContainText('Outcome recorded: replied');

            await page.click('#queue-close-btn');
            await expect(page.locator('#queue-sheet')).toBeHidden();
            await page.locator('.v2-lead-row[data-lead-id="' + leadId + '"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await page.selectOption('#wa-preset-select', savedPreset.id);
            await expect(page.locator('#wa-active-preset')).toContainText('Day 3 My Custom Preset');
            await expect(page.locator('#whatsapp-preset-performance-text'))
                .toHaveText('Opened: 1 \u2022 Replied: 1 (100%) \u2022 Meetings: 0');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('voice capture prefills WhatsApp outreach context fields', async ({ browser }) => {
        test.setTimeout(60000);
        const state = {
            leads: [seedLead({
                id: 'lead_voice_context',
                name: 'Context Lead',
                phones: [{ number: '9820400000', type: 'whatsapp' }]
            })]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.waitForFunction(
                () => Boolean(window.ClientHubVoice && typeof window.ClientHubVoice.parse === 'function'),
                null,
                { timeout: 20000 }
            );
            await page.evaluate(() => {
                window.ClientHubVoice.isSupported = () => true;
                window.ClientHubVoice.start = (opts) => {
                    if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('listening');
                    const parsed = window.ClientHubVoice.parse(
                        'Meera Nair WhatsApp nine eight two zero four seven seven eight eight nine, '
                        + 'company Nair Logistics, role Founder, event TechExpo, '
                        + 'hook interested in API, proof 10x growth.'
                    );
                    if (opts && typeof opts.onResult === 'function') opts.onResult(parsed);
                    if (opts && typeof opts.onStateChange === 'function') opts.onStateChange('idle');
                    return { stop: () => {} };
                };
            });
            await page.click('#bottom-nav-scan');
            await expect(page.locator('#voice-capture-panel')).toBeVisible();
            await page.click('#voice-capture-btn');
            await expect(page.locator('#v2-review-view')).toBeVisible();
            await expect(page.locator('#v2-toast')).toContainText('Voice details captured');

            await page.click('#bottom-nav-leads');
            await expect(page.locator('#v2-leads-view')).toBeVisible();
            await page.locator('.v2-lead-row[data-lead-id="lead_voice_context"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await expect(page.locator('#wa-event-context')).toHaveValue('TechExpo');
            await expect(page.locator('#wa-hook-note')).toHaveValue('interested in API');
            await expect(page.locator('#wa-proof-point')).toHaveValue('10x growth');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('WhatsApp button triggers email fallback when phone is invalid', async ({ browser }) => {
        test.setTimeout(60000);
        const state = {
            leads: [seedLead({
                id: 'lead_email_test',
                name: 'Email User',
                company: 'Example Co',
                phones: [{ number: '123', type: 'whatsapp' }], // Invalid
                email: 'test@example.com'
            })]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            const fallbackUrl = await page.evaluate(() => window.ClientHubWhatsAppLink.buildEmailFallbackUrl(
                { Name: 'Email User', Email: 'test@example.com', Business: 'Example Co' },
                { template: 'Hi {{Name}} from {{Company}}' }
            ));
            expect(fallbackUrl.startsWith('mailto:test@example.com?subject=')).toBeTruthy();
            expect(decodeURIComponent(fallbackUrl)).toContain('Hi Email User from Example Co');

            await page.locator('.v2-lead-row[data-lead-id="lead_email_test"] .v2-row-btn--wa').click();
            await expect(page.locator('#wa-sheet')).toBeVisible();
            await page.evaluate(() => {
                window.open = (url) => { window.__openedUrl = url; return null; };
            });
            await page.click('#wa-open-btn');
            await expect(page.locator('#v2-toast')).toContainText('email fallback triggered');
            await expect(page.locator('#wa-sheet')).toBeHidden();
            const persisted = await app.readState();
            expect(persisted.leads.find((lead) => lead.id === 'lead_email_test').status).toBe('Contacted');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('outreach queue filters leads, previews template, opens next, auto-marks and resets', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_q1',
                    name: 'Asha Rao',
                    company: 'Rao Textiles',
                    city: 'Pune',
                    industry: 'Retail',
                    note: 'Met at expo',
                    status: 'Pending',
                    nextFollowUp: todayKey(0),
                    phones: [{ number: '9820400001', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_q2',
                    name: 'Vikram Shah',
                    company: 'Shah Foods',
                    city: 'Mumbai',
                    industry: 'Food',
                    status: 'Pending',
                    nextFollowUp: todayKey(2),
                    phones: [{ number: '9820400002', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_q3',
                    name: 'No Phone Lead',
                    company: 'Ghost Co',
                    status: 'Pending',
                    nextFollowUp: todayKey(-1),
                    phones: [{ number: '123', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_q4',
                    name: 'Done Lead',
                    company: 'Done Co',
                    status: 'Done',
                    nextFollowUp: todayKey(-2),
                    phones: [{ number: '9820400003', type: 'whatsapp' }]
                })
            ],
            templates: [
                { id: 'tpl_queue_a', step: 0, label: 'Queue Hello', text: 'Hi {FirstName}, quick note for {Company}.' },
                { id: 'tpl_queue_b', step: 2, label: 'Queue Follow-up', text: 'Hi {FirstName}, follow-up for {Company} at {City}.' }
            ]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await expect(page.locator('#open-outreach-queue-btn')).toBeVisible();
            await expect(page.locator('#leads-queue-ready')).toHaveText('3');

            await page.click('#open-outreach-queue-btn');
            await expect(page.locator('#queue-sheet')).toBeVisible();
            await expect(page.locator('#queue-eligible-count')).toHaveText('3');
            await expect(page.locator('#queue-ineligible-note')).toContainText('1 missing valid phone');
            await expect(page.locator('#queue-next-lead')).toContainText('Next: Asha Rao');
            await expect(page.locator('#queue-session-progress')).toContainText('0 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('3 left');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('role', 'progressbar');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '0');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '0 of 3 opened');

            const trackBox = await page.locator('#outreach-progress').boundingBox();
            expect(trackBox.height).toBeGreaterThanOrEqual(5.5);
            expect(trackBox.height).toBeLessThanOrEqual(6.5);
            const trackStyle = await page.locator('#outreach-progress').evaluate((el) => {
                const style = getComputedStyle(el);
                return { bg: style.backgroundColor, shadow: style.boxShadow };
            });
            expect(trackStyle.bg).not.toBe('rgba(0, 0, 0, 0)');
            expect(trackStyle.shadow).toBe('none');

            await expect(page.locator('#queue-message-preview')).toHaveText('Next message: Hi Asha, quick note for Rao Textiles.');
            await page.selectOption('#queue-template-select', 'tpl_queue_b');
            await expect(page.locator('#queue-message-preview')).toHaveText('Next message: Hi Asha, follow-up for Rao Textiles at Pune.');

            // Filters update the queue without mutating saved leads.
            await page.selectOption('#queue-status-filter', 'NEW');
            await expect(page.locator('#queue-eligible-count')).toHaveText('2');
            await expect(page.locator('#queue-ineligible-note')).toContainText('1 missing valid phone');
            await page.check('#queue-due-only-checkbox');
            await expect(page.locator('#queue-eligible-count')).toHaveText('1');
            await expect(page.locator('#queue-next-lead')).toContainText('Next: Asha Rao');
            await page.uncheck('#queue-due-only-checkbox');
            await page.fill('#queue-search-input', 'shah');
            await expect(page.locator('#queue-eligible-count')).toHaveText('1');
            await expect(page.locator('#queue-ineligible-note')).toBeHidden();
            await expect(page.locator('#queue-next-lead')).toContainText('Next: Vikram Shah');
            await expect(page.locator('#queue-message-preview')).toHaveText('Next message: Hi Vikram, follow-up for Shah Foods at Mumbai.');
            await page.fill('#queue-search-input', '');
            await page.selectOption('#queue-status-filter', 'ALL');
            await expect(page.locator('#queue-eligible-count')).toHaveText('3');

            await page.evaluate(() => {
                window.__queueOpened = [];
                window.open = (url) => {
                    window.__queueOpened.push(url);
                    return null;
                };
            });
            await page.click('#open-next-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('1 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('2 left');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '33');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '1 of 3 opened');
            await expect(page.locator('#queue-next-lead')).toContainText('Next: Vikram Shah');
            await expect(page.locator('[data-queue-contacted="lead_q1"]')).toBeVisible();
            await expect(page.locator('#reset-outreach-session-btn')).toBeVisible();
            await expect(page.locator('#queue-notice')).toContainText('Opened WhatsApp chat for Asha Rao');

            const opened = await page.evaluate(() => window.__queueOpened);
            expect(opened).toHaveLength(1);
            expect(opened[0].startsWith('https://wa.me/919820400001?text=')).toBeTruthy();
            expect(decodeURIComponent(opened[0].split('?text=')[1])).toBe('Hi Asha, follow-up for Rao Textiles at Pune.');
            let persisted = await app.readState();
            expect(persisted.leads.find((lead) => lead.id === 'lead_q1').status).toBe('Contacted');
            expect(persisted.leads.find((lead) => lead.id === 'lead_q2').status).toBe('Pending');

            await page.click('#reset-outreach-session-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('0 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('3 left');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '0');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '0 of 3 opened');
            await expect(page.locator('#queue-contacted-list')).toBeHidden();
            await expect(page.locator('#reset-outreach-session-btn')).toBeHidden();

            await page.click('#queue-close-btn');
            await expect(page.locator('#queue-sheet')).toBeHidden();
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('outreach queue reports 50% progress after one of two leads and auto-marks Contacted', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_half_a',
                    name: 'Anita Desai',
                    company: 'Desai Studio',
                    status: 'Pending',
                    phones: [{ number: '9820400011', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_half_b',
                    name: 'Bharat Jain',
                    company: 'Jain Traders',
                    status: 'Pending',
                    phones: [{ number: '9820400012', type: 'whatsapp' }]
                })
            ],
            templates: [{ id: 'tpl_half', step: 0, label: 'Half Test', text: 'Hi {FirstName} from {Company}' }]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.click('#open-outreach-queue-btn');
            await expect(page.locator('#queue-sheet')).toBeVisible();
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '0');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '0 of 2 opened');

            await page.evaluate(() => {
                window.__halfOpened = [];
                window.open = (url) => {
                    window.__halfOpened.push(url);
                    return null;
                };
            });
            await page.click('#open-next-queue-btn');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '50');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '1 of 2 opened');
            await expect(page.locator('#queue-session-progress')).toContainText('1 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('1 left');
            await expect.poll(async () => {
                return page.evaluate(() => {
                    const track = document.querySelector('#outreach-progress').getBoundingClientRect();
                    const fill = document.querySelector('.v2-progress__fill').getBoundingClientRect();
                    return track.width > 0 ? fill.width / track.width : 0;
                });
            }).toBeGreaterThan(0.45);
            const halfRatio = await page.evaluate(() => {
                const track = document.querySelector('#outreach-progress').getBoundingClientRect();
                const fill = document.querySelector('.v2-progress__fill').getBoundingClientRect();
                return fill.width / track.width;
            });
            expect(halfRatio).toBeLessThan(0.55);

            let persisted = await app.readState();
            expect(persisted.leads.find((lead) => lead.id === 'lead_half_a').status).toBe('Contacted');
            expect(persisted.leads.find((lead) => lead.id === 'lead_half_b').status).toBe('Pending');

            await page.click('#open-next-queue-btn');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '100');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '2 of 2 opened');
            await expect(page.locator('#queue-session-progress')).toContainText('2 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('0 left');
            await expect(page.locator('#open-next-queue-btn')).toBeDisabled();
            await expect(page.locator('#batch-open-queue-btn')).toBeDisabled();
            persisted = await app.readState();
            expect(persisted.leads.find((lead) => lead.id === 'lead_half_a').status).toBe('Contacted');
            expect(persisted.leads.find((lead) => lead.id === 'lead_half_b').status).toBe('Contacted');
            expect(await page.evaluate(() => window.__halfOpened)).toHaveLength(2);

            await page.click('#reset-outreach-session-btn');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '0');
            await expect(page.locator('#queue-session-progress')).toContainText('0 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('2 left');
            await expect(page.locator('#open-next-queue-btn')).toBeEnabled();
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('outreach queue batch open caps at 5, keeps Pending when auto-mark is off, and resets', async ({ browser }) => {
        const leads = [];
        for (let i = 1; i <= 8; i += 1) {
            leads.push(seedLead({
                id: `lead_batch_${i}`,
                name: `Batch Lead ${i}`,
                company: `Batch Co ${i}`,
                status: 'Pending',
                phones: [{ number: `98204001${String(i).padStart(2, '0')}`, type: 'whatsapp' }]
            }));
        }
        const state = {
            leads,
            templates: [{ id: 'tpl_batch', step: 0, label: 'Batch Test', text: 'Hi {FirstName} at {Company}' }]
        };
        const app = await openApp(browser, { state });
        try {
            const { page } = app;
            await page.click('#open-outreach-queue-btn');
            await expect(page.locator('#queue-sheet')).toBeVisible();
            await expect(page.locator('#batch-open-queue-btn')).toHaveText('Batch Open (5)');
            await page.uncheck('#queue-auto-mark-contacted');

            await page.evaluate(() => {
                window.__batchOpened = [];
                window.open = (url) => {
                    window.__batchOpened.push(url);
                    return null;
                };
            });

            await page.click('#batch-open-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('5 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('3 left');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '63');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '5 of 8 opened');
            await expect(page.locator('#batch-open-queue-btn')).toHaveText('Batch Open (3)');
            await expect(page.locator('#queue-contacted-list .v2-queue-contacted__row')).toHaveCount(5);
            expect(await page.evaluate(() => window.__batchOpened)).toHaveLength(5);
            let persisted = await app.readState();
            expect(persisted.leads.every((lead) => lead.status === 'Pending')).toBe(true);

            await page.click('#batch-open-queue-btn');
            await expect(page.locator('#queue-session-progress')).toContainText('8 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('0 left');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '100');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '8 of 8 opened');
            await expect(page.locator('#batch-open-queue-btn')).toBeDisabled();
            await expect(page.locator('#open-next-queue-btn')).toBeDisabled();
            await expect(page.locator('#queue-contacted-list .v2-queue-contacted__row')).toHaveCount(8);
            const opened = await page.evaluate(() => window.__batchOpened);
            expect(opened).toHaveLength(8);
            expect(new Set(opened).size).toBe(8);
            persisted = await app.readState();
            expect(persisted.leads.every((lead) => lead.status === 'Pending')).toBe(true);

            await page.click('#reset-outreach-session-btn');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuenow', '0');
            await expect(page.locator('#outreach-progress')).toHaveAttribute('aria-valuetext', '0 of 8 opened');
            await expect(page.locator('#queue-session-progress')).toContainText('0 opened this session');
            await expect(page.locator('#queue-session-progress')).toContainText('8 left');
            await expect(page.locator('#batch-open-queue-btn')).toBeEnabled();
            await expect(page.locator('#open-next-queue-btn')).toBeEnabled();
            await expect(page.locator('#queue-contacted-list')).toBeHidden();
            persisted = await app.readState();
            expect(persisted.leads.every((lead) => lead.status === 'Pending')).toBe(true);
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('outreach queue contacted rows show review request affordance and requested status', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_qrev_a', name: 'Asha Queue', company: 'Rao Textiles',
                    status: 'Pending', phones: [{ number: '9820400051', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_qrev_b', name: 'Vikram Queue', company: 'Shah Foods',
                    status: 'Pending', phones: [{ number: '9820400052', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_qrev_c', name: 'Meera Requested', company: 'Nair Studio',
                    status: 'Pending', phones: [{ number: '9820400053', type: 'whatsapp' }],
                    reviewRequestStatus: 'REQUESTED',
                    reviewRequestAt: '2026-12-20T10:00:00.000Z',
                    reviewRequestUrl: 'https://search.google.com/local/writereview?placeid=ChIJQueueOld'
                })
            ],
            templates: [{ id: 'tpl_qrev', step: 0, label: 'Queue Review', text: 'Hi {FirstName}, quick note for {Company}.' }]
        };

        const withoutConfig = await openApp(browser, { state });
        try {
            const { page } = withoutConfig;
            await page.click('#open-outreach-queue-btn');
            await expect(page.locator('#queue-sheet')).toBeVisible();
            await page.fill('#queue-search-input', 'Asha Queue');
            await page.click('#open-next-queue-btn');
            const row = page.locator('[data-queue-contacted="lead_qrev_a"]');
            await expect(row).toBeVisible();
            await expect(row.locator('[data-google-review-request]')).toBeHidden();
            await expect(row.locator('[data-google-review-status]')).toBeHidden();
            withoutConfig.assertClean();
        } finally {
            await withoutConfig.close();
        }

        const googleSeed = {
            config: { businessName: 'Nair Logistics', placeId: 'ChIJQueuePlace', googleMapsUrl: '' }
        };
        const app = await openApp(browser, {
            state,
            beforeLoad: (seed) => {
                localStorage.setItem('clienthub_google_reviews_config', JSON.stringify(seed.config));
            },
            beforeLoadArg: googleSeed
        });
        try {
            const { page } = app;
            await page.click('#open-outreach-queue-btn');
            await expect(page.locator('#queue-sheet')).toBeVisible();
            await expect(page.locator('#clienthub-bottom-nav button')).toHaveCount(3);
            await page.evaluate(() => {
                window.__queueReviewOpened = [];
                window.open = (url) => {
                    window.__queueReviewOpened.push(url);
                    return null;
                };
            });

            await page.fill('#queue-search-input', 'Asha Queue');
            await page.click('#open-next-queue-btn');
            await page.fill('#queue-search-input', 'Vikram Queue');
            await page.click('#open-next-queue-btn');
            await page.fill('#queue-search-input', 'Meera Requested');
            await page.click('#open-next-queue-btn');

            const rowA = page.locator('[data-queue-contacted="lead_qrev_a"]');
            const rowB = page.locator('[data-queue-contacted="lead_qrev_b"]');
            const rowC = page.locator('[data-queue-contacted="lead_qrev_c"]');
            await expect(rowA).toBeVisible();
            await expect(rowB).toBeVisible();
            await expect(rowC).toBeVisible();
            await expect(rowA.locator('.v2-wa-pill')).toHaveText('Opened');
            await expect(rowA.locator('[data-google-review-request]')).toBeVisible();
            await expect(rowA.locator('[data-google-review-request]')).toHaveText('Request review');
            await expect(rowA.locator('[data-google-review-status]')).toBeHidden();
            await expect(rowB.locator('[data-google-review-request]')).toBeVisible();
            await expect(rowB.locator('[data-google-review-status]')).toBeHidden();
            await expect(rowC.locator('[data-google-review-status]')).toBeVisible();
            await expect(rowC.locator('[data-google-review-status]')).toHaveText('Review requested');
            await expect(rowC.locator('[data-google-review-request]')).toBeHidden();

            await page.evaluate(() => { window.__queueReviewOpened = []; });
            await rowA.locator('[data-google-review-request]').click();
            await expect(page.locator('#v2-toast')).toContainText('Review request opened for Asha Queue.');
            await expect(page.locator('#queue-sheet')).toBeVisible();
            await expect(rowA.locator('[data-google-review-status]')).toBeVisible();
            await expect(rowA.locator('[data-google-review-status]')).toHaveText('Review requested');
            await expect(rowA.locator('[data-google-review-request]')).toBeHidden();
            await expect(rowB.locator('[data-google-review-request]')).toBeVisible();
            await expect(rowB.locator('[data-google-review-status]')).toBeHidden();
            let opened = await page.evaluate(() => window.__queueReviewOpened);
            expect(opened).toHaveLength(1);
            expect(opened[0].startsWith('https://wa.me/919820400051?text=')).toBeTruthy();
            expect(decodeURIComponent(opened[0].split('?text=')[1]))
                .toContain('https://search.google.com/local/writereview?placeid=ChIJQueuePlace');
            let persisted = await app.readState();
            let requested = persisted.leads.find((lead) => lead.id === 'lead_qrev_a');
            expect(requested.reviewRequestStatus).toBe('REQUESTED');
            expect(requested.reviewRequestUrl).toBe('https://search.google.com/local/writereview?placeid=ChIJQueuePlace');
            expect(new Date(requested.reviewRequestAt).toString()).not.toBe('Invalid Date');

            await rowB.locator('[data-google-review-request]').click();
            await expect(page.locator('#v2-toast')).toContainText('Review request opened for Vikram Queue.');
            await expect(page.locator('#queue-sheet')).toBeVisible();
            await expect(rowB.locator('[data-google-review-status]')).toBeVisible();
            await expect(rowB.locator('[data-google-review-request]')).toBeHidden();
            opened = await page.evaluate(() => window.__queueReviewOpened);
            expect(opened).toHaveLength(2);
            expect(opened[1].startsWith('https://wa.me/919820400052?text=')).toBeTruthy();
            persisted = await app.readState();
            requested = persisted.leads.find((lead) => lead.id === 'lead_qrev_b');
            expect(requested.reviewRequestStatus).toBe('REQUESTED');
            expect(requested.reviewRequestUrl).toBe('https://search.google.com/local/writereview?placeid=ChIJQueuePlace');

            await page.click('#reset-outreach-session-btn');
            await expect(page.locator('#queue-contacted-list')).toBeHidden();
            persisted = await app.readState();
            expect(persisted.leads.find((lead) => lead.id === 'lead_qrev_a').reviewRequestStatus).toBe('REQUESTED');
            expect(persisted.leads.find((lead) => lead.id === 'lead_qrev_b').reviewRequestStatus).toBe('REQUESTED');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('outreach queue contacted-row review pills stay inside rows at 320, 390 and 1280 px viewports', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_qrev_layout_a',
                    name: 'Queue Customer With A Very Long Business Name',
                    company: 'Long Queue Company Name That Should Truncate Cleanly',
                    status: 'Pending', phones: [{ number: '9820400061', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_qrev_layout_b',
                    name: 'Requested Queue Customer With A Long Name',
                    company: 'Requested Queue Long Company Name',
                    status: 'Pending', phones: [{ number: '9820400062', type: 'whatsapp' }],
                    reviewRequestStatus: 'REQUESTED',
                    reviewRequestAt: '2026-12-20T10:00:00.000Z',
                    reviewRequestUrl: 'https://search.google.com/local/writereview?placeid=ChIJQueueLayout'
                })
            ],
            templates: [{ id: 'tpl_qrev_layout', step: 0, label: 'Queue Layout', text: 'Hi {FirstName} at {Company}' }]
        };
        const googleSeed = {
            config: { businessName: 'Nair Logistics', placeId: 'ChIJQueueLayout', googleMapsUrl: '' }
        };
        for (const viewport of [{ width: 320, height: 720 }, { width: 390, height: 844 }, { width: 1280, height: 900 }]) {
            const app = await openApp(browser, {
                viewport,
                state,
                beforeLoad: (seed) => {
                    localStorage.setItem('clienthub_google_reviews_config', JSON.stringify(seed.config));
                },
                beforeLoadArg: googleSeed
            });
            try {
                const { page } = app;
                await page.click('#open-outreach-queue-btn');
                await expect(page.locator('#queue-sheet')).toBeVisible();
                await page.fill('#queue-search-input', 'Queue Customer With A Very Long');
                await page.click('#open-next-queue-btn');
                await page.fill('#queue-search-input', 'Requested Queue Customer');
                await page.click('#open-next-queue-btn');
                await expect(page.locator('[data-queue-contacted="lead_qrev_layout_a"] [data-google-review-request]')).toBeVisible();
                await expect(page.locator('[data-queue-contacted="lead_qrev_layout_b"] [data-google-review-status]')).toBeVisible();

                const audit = await page.evaluate(() => {
                    const vw = window.innerWidth;
                    const sheet = document.querySelector('#queue-sheet');
                    const isVisible = (el) => {
                        if (!el || !el.isConnected) return false;
                        const style = getComputedStyle(el);
                        const r = el.getBoundingClientRect();
                        return style.display !== 'none' && style.visibility !== 'hidden' &&
                            Number(style.opacity) !== 0 && r.width > 0.5 && r.height > 0.5;
                    };
                    const controls = Array.from(sheet.querySelectorAll('button, a[href], input, select, textarea, [role="button"]'))
                        .filter(isVisible);
                    const describe = (el) => el.id || (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 32) || el.tagName.toLowerCase();
                    const insideHorizontalScroller = (el) => {
                        let node = el.parentElement;
                        while (node && node !== document.documentElement) {
                            const style = getComputedStyle(node);
                            if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) return true;
                            node = node.parentElement;
                        }
                        return false;
                    };
                    const clipped = controls.filter((el) => {
                        if (insideHorizontalScroller(el)) return false;
                        const r = el.getBoundingClientRect();
                        return r.left < -1 || r.right > vw + 1;
                    }).map(describe);
                    const overlaps = [];
                    for (let i = 0; i < controls.length; i += 1) {
                        for (let j = i + 1; j < controls.length; j += 1) {
                            const a = controls[i];
                            const b = controls[j];
                            if (a.contains(b) || b.contains(a)) continue;
                            const ra = a.getBoundingClientRect();
                            const rb = b.getBoundingClientRect();
                            const width = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
                            const height = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
                            if (width > 2 && height > 2) overlaps.push({ a: describe(a), b: describe(b) });
                        }
                    }
                    const pills = Array.from(sheet.querySelectorAll('#queue-contacted-list [data-google-review-request], #queue-contacted-list [data-google-review-status]'))
                        .filter(isVisible);
                    const pillsOutsideRows = pills.filter((el) => {
                        const row = el.closest('.v2-queue-contacted__row');
                        if (!row) return true;
                        const rr = row.getBoundingClientRect();
                        const pr = el.getBoundingClientRect();
                        return pr.left < rr.left - 1 || pr.right > rr.right + 1;
                    }).map(describe);
                    const sheetRect = sheet.getBoundingClientRect();
                    return {
                        vw,
                        scrollWidth: document.documentElement.scrollWidth,
                        sheetLeft: sheetRect.left,
                        sheetRight: sheetRect.right,
                        clipped,
                        overlaps,
                        pillsOutsideRows,
                        visiblePills: pills.length
                    };
                });
                expect(audit.scrollWidth, `queue @${viewport.width}`).toBeLessThanOrEqual(audit.vw + 1);
                expect(audit.sheetLeft, `sheet left @${viewport.width}`).toBeGreaterThanOrEqual(-1);
                expect(audit.sheetRight, `sheet right @${viewport.width}`).toBeLessThanOrEqual(audit.vw + 1);
                expect(audit.clipped, `clipped @${viewport.width}`).toEqual([]);
                expect(audit.overlaps, `overlaps @${viewport.width}`).toEqual([]);
                expect(audit.pillsOutsideRows, `pills outside rows @${viewport.width}`).toEqual([]);
                expect(audit.visiblePills, `visible pills @${viewport.width}`).toBe(2);
                app.assertClean();
            } finally {
                await app.close();
            }
        }
    });

    test('google reviews settings row opens layered sheet, saves setup, adds reviews and updates statuses', async ({ browser }) => {
        const app = await openApp(browser);
        try {
            const { page } = app;
            await expect(page.locator('#clienthub-bottom-nav button')).toHaveCount(3);
            await page.click('#v2-settings-btn');
            await expect(page.locator('#settings-sheet')).toBeVisible();
            const entry = page.locator('#open-google-reviews-btn');
            await expect(entry).toBeVisible();
            await expect(entry).toContainText('Google Reviews');
            await expect(page.locator('#google-reviews-entry-sub')).toHaveText('Set up a review link');

            await entry.click();
            await expect(page.locator('#google-reviews-sheet')).toBeVisible();
            await expect(page.locator('#settings-sheet')).toBeVisible();
            await expect(page.locator('#google-reviews-tab-setup')).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('#google-reviews-tab-reviews')).toHaveAttribute('aria-pressed', 'false');
            await expect(page.locator('#google-reviews-setup-view')).toBeVisible();
            await expect(page.locator('#google-reviews-reviews-view')).toBeHidden();
            await expect(page.locator('#open-google-review-link')).toBeHidden();
            await expect(page.locator('#google-review-average')).toHaveText('0.0');
            await expect(page.locator('#google-review-count')).toHaveText('0');

            await page.fill('#google-business-name', 'Nair Logistics');
            await page.fill('#google-place-id', 'ChIJT153Place');
            await page.click('#save-google-reviews-config');
            await expect(page.locator('#google-reviews-config-status')).toHaveText('Google Reviews setup saved.');
            const savedConfig = await page.evaluate(() => JSON.parse(localStorage.getItem('clienthub_google_reviews_config') || '{}'));
            expect(savedConfig).toMatchObject({ businessName: 'Nair Logistics', placeId: 'ChIJT153Place' });
            await expect(page.locator('#open-google-review-link')).toBeVisible();
            await expect(page.locator('#open-google-review-link')).toHaveAttribute('href', 'https://search.google.com/local/writereview?placeid=ChIJT153Place');
            await expect(page.locator('#open-google-review-link')).toHaveAttribute('target', '_blank');

            await page.click('#google-reviews-tab-reviews');
            await expect(page.locator('#google-reviews-tab-reviews')).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('#google-reviews-reviews-view')).toBeVisible();
            await expect(page.locator('#google-reviews-list')).toContainText('No reviews tracked yet');
            await expect(page.locator('#google-review-add-form')).toBeHidden();
            await page.click('#google-review-add-toggle');
            await expect(page.locator('#google-review-add-form')).toBeVisible();
            await page.selectOption('#google-review-rating', '5');
            await page.fill('#google-review-author', 'Asha Kapoor');
            await page.fill('#google-review-text', 'Excellent follow-up and clear pricing.');
            await page.click('#add-google-review');
            await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(1);
            const firstRow = page.locator('#google-reviews-list [data-google-review-id]').first();
            await expect(firstRow).toContainText('Asha Kapoor');
            await expect(firstRow).toContainText('5/5');
            await expect(firstRow).toContainText('Excellent follow-up and clear pricing.');
            await expect(page.locator('#google-review-average')).toHaveText('5.0');
            await expect(page.locator('#google-review-count')).toHaveText('1');
            await expect(page.locator('#google-review-pending')).toHaveText('1');
            await expect(page.locator('#google-review-negative')).toHaveText('0');
            await expect(page.locator('#google-review-add-form')).toBeHidden();
            await expect(page.locator('#google-reviews-notice')).toHaveText('Review added locally.');
            await expect(page.locator('#google-review-author')).toHaveValue('');
            await expect(page.locator('#google-review-text')).toHaveValue('');
            let storedReviews = await page.evaluate(() => JSON.parse(localStorage.getItem('clienthub_google_reviews') || '[]'));
            expect(storedReviews).toHaveLength(1);
            expect(storedReviews[0]).toMatchObject({ Author: 'Asha Kapoor', Rating: 5, Status: 'PENDING' });
            const firstId = storedReviews[0].ID;
            expect(firstId).toBeTruthy();

            await page.click('#google-review-add-toggle');
            await page.selectOption('#google-review-rating', '2');
            await page.fill('#google-review-author', 'Ravi Menon');
            await page.fill('#google-review-text', 'Response was slow.');
            await page.click('#add-google-review');
            const rows = page.locator('#google-reviews-list [data-google-review-id]');
            await expect(rows).toHaveCount(2);
            await expect(rows.first()).toContainText('Ravi Menon');
            await expect(rows.first()).toContainText('2/5');
            await expect(page.locator('#google-review-average')).toHaveText('3.5');
            await expect(page.locator('#google-review-pending')).toHaveText('2');
            await expect(page.locator('#google-review-negative')).toHaveText('1');
            storedReviews = await page.evaluate(() => JSON.parse(localStorage.getItem('clienthub_google_reviews') || '[]'));
            expect(new Set(storedReviews.map((review) => review.ID)).size).toBe(2);
            const secondId = storedReviews.find((review) => review.ID !== firstId).ID;

            await page.locator(`[data-google-review-status="${firstId}"]`).selectOption('RESPONDED');
            await expect(page.locator('#google-review-pending')).toHaveText('1');
            await expect(page.locator('#google-reviews-notice')).toHaveText('Review marked responded.');
            storedReviews = await page.evaluate(() => JSON.parse(localStorage.getItem('clienthub_google_reviews') || '[]'));
            expect(storedReviews.find((review) => review.ID === firstId).Status).toBe('RESPONDED');
            expect(storedReviews.find((review) => review.ID === secondId).Status).toBe('PENDING');

            await page.locator(`[data-google-review-status="${firstId}"]`).selectOption('RESOLVED');
            await expect(page.locator('#google-reviews-notice')).toHaveText('Review marked resolved.');
            storedReviews = await page.evaluate(() => JSON.parse(localStorage.getItem('clienthub_google_reviews') || '[]'));
            expect(storedReviews.find((review) => review.ID === firstId).Status).toBe('RESOLVED');

            await page.click('#google-reviews-close-btn');
            await expect(page.locator('#google-reviews-sheet')).toBeHidden();
            await expect(page.locator('#settings-sheet')).toBeVisible();
            await expect(page.locator('#google-reviews-entry-sub')).toHaveText('3.5 avg \u00b7 1 pending');
            await page.click('#open-google-reviews-btn');
            await expect(page.locator('#google-reviews-sheet')).toBeVisible();
            await expect(page.locator('#google-reviews-tab-reviews')).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator(`[data-google-review-status="${firstId}"]`)).toHaveValue('RESOLVED');
            await expect(page.locator(`[data-google-review-status="${secondId}"]`)).toHaveValue('PENDING');

            await page.click('#google-reviews-close-btn');
            await expect(page.locator('#google-reviews-sheet')).toBeHidden();
            await page.click('#settings-close-btn');
            await expect(page.locator('#settings-sheet')).toBeHidden();
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('google reviews loads stored config and reviews with helper summary and newest-first list', async ({ browser }) => {
        const googleSeed = {
            config: { businessName: 'Nair Logistics', placeId: 'ChIJStoredPlace', googleMapsUrl: '' },
            reviews: [
                { ID: 'review_a', Author: 'Asha Kapoor', Rating: 5, Text: 'Great', Status: 'PENDING', CreatedAt: '2026-12-20T10:00:00.000Z' },
                { ID: 'review_b', Author: 'Ravi Menon', Rating: 2, Text: 'Slow', Status: 'RESPONDED', CreatedAt: '2026-12-21T10:00:00.000Z' },
                { ID: 'review_c', Author: 'Meera Nair', Rating: 1, Text: 'Poor', Status: 'PENDING', CreatedAt: '2026-12-22T10:00:00.000Z' }
            ]
        };
        const app = await openApp(browser, {
            beforeLoad: (seed) => {
                localStorage.setItem('clienthub_google_reviews_config', JSON.stringify(seed.config));
                localStorage.setItem('clienthub_google_reviews', JSON.stringify(seed.reviews));
            },
            beforeLoadArg: googleSeed
        });
        try {
            const { page } = app;
            expect(await page.evaluate(() => Boolean(window.ClientHubGoogleReviews))).toBe(true);
            await page.click('#v2-settings-btn');
            await expect(page.locator('#google-reviews-entry-sub')).toHaveText('2.7 avg \u00b7 2 pending');
            await page.click('#open-google-reviews-btn');
            await expect(page.locator('#google-reviews-sheet')).toBeVisible();
            await expect(page.locator('#google-reviews-tab-reviews')).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('#google-review-average')).toHaveText('2.7');
            await expect(page.locator('#google-review-count')).toHaveText('3');
            await expect(page.locator('#google-review-pending')).toHaveText('2');
            await expect(page.locator('#google-review-negative')).toHaveText('2');
            await expect(page.locator('#open-google-review-link')).toHaveAttribute('href', 'https://search.google.com/local/writereview?placeid=ChIJStoredPlace');
            const rowIds = await page.locator('#google-reviews-list [data-google-review-id]')
                .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-google-review-id')));
            expect(rowIds).toEqual(['review_c', 'review_b', 'review_a']);
            await expect(page.locator('[data-google-review-id="review_c"]')).toContainText('Meera Nair');
            await expect(page.locator('[data-google-review-status="review_b"]')).toHaveValue('RESPONDED');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('lead details requests Google reviews only when configured and tracks request metadata', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_review_phone', name: 'Asha Rao', company: 'Asha Retail',
                    phones: [{ number: '9876500011', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_review_nophone', name: 'No Phone Lead', company: 'Ghost Co', phones: []
                })
            ]
        };
        const withoutConfig = await openApp(browser, { state });
        try {
            const { page } = withoutConfig;
            await page.locator('.v2-lead-row[data-lead-id="lead_review_phone"]').click();
            await expect(page.locator('#lead-detail-drawer')).toBeVisible();
            await expect(page.locator('#lead-detail-review-btn')).toBeHidden();
            withoutConfig.assertClean();
        } finally {
            await withoutConfig.close();
        }

        const googleSeed = {
            config: { businessName: 'Nair Logistics', placeId: 'ChIJReviewPlace', googleMapsUrl: '' }
        };
        const app = await openApp(browser, {
            state,
            beforeLoad: (seed) => {
                localStorage.setItem('clienthub_google_reviews_config', JSON.stringify(seed.config));
            },
            beforeLoadArg: googleSeed
        });
        try {
            const { page } = app;
            await page.locator('.v2-lead-row[data-lead-id="lead_review_phone"]').click();
            await expect(page.locator('#lead-detail-drawer')).toBeVisible();
            await expect(page.locator('#lead-detail-review-btn')).toBeVisible();
            await expect(page.locator('#lead-detail-review-btn')).toHaveText('Request Google Review');
            await page.evaluate(() => {
                window.__reviewOpened = [];
                window.open = (url) => {
                    window.__reviewOpened.push(url);
                    return null;
                };
            });
            await page.click('#lead-detail-review-btn');
            await expect(page.locator('#v2-toast')).toContainText('Review request opened for Asha Rao.');
            let opened = await page.evaluate(() => window.__reviewOpened);
            expect(opened).toHaveLength(1);
            expect(opened[0].startsWith('https://wa.me/919876500011?text=')).toBeTruthy();
            const message = decodeURIComponent(opened[0].split('?text=')[1]);
            expect(message).toContain('Hi Asha Rao,');
            expect(message).toContain('Thank you for choosing Asha Retail.');
            expect(message).toContain('https://search.google.com/local/writereview?placeid=ChIJReviewPlace');
            let persisted = await app.readState();
            let requested = persisted.leads.find((lead) => lead.id === 'lead_review_phone');
            expect(requested.reviewRequestStatus).toBe('REQUESTED');
            expect(requested.reviewRequestUrl).toBe('https://search.google.com/local/writereview?placeid=ChIJReviewPlace');
            expect(new Date(requested.reviewRequestAt).toString()).not.toBe('Invalid Date');

            await page.locator('#lead-detail-drawer [aria-label="Close lead details"]').click();
            await expect(page.locator('#lead-detail-drawer')).toBeHidden();
            await page.locator('.v2-lead-row[data-lead-id="lead_review_nophone"]').click();
            await expect(page.locator('#lead-detail-review-btn')).toBeVisible();
            await page.click('#lead-detail-review-btn');
            await expect(page.locator('#v2-toast')).toContainText('Review request opened for No Phone Lead.');
            opened = await page.evaluate(() => window.__reviewOpened);
            expect(opened).toHaveLength(2);
            expect(opened[1]).toBe('https://search.google.com/local/writereview?placeid=ChIJReviewPlace');
            persisted = await app.readState();
            requested = persisted.leads.find((lead) => lead.id === 'lead_review_nophone');
            expect(requested.reviewRequestStatus).toBe('REQUESTED');
            expect(requested.reviewRequestUrl).toBe('https://search.google.com/local/writereview?placeid=ChIJReviewPlace');
            app.assertClean();
        } finally {
            await app.close();
        }
    });

    test('follow-up rows show compact review request affordance and requested status', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_pill_overdue', name: 'Overdue One', company: 'Overdue Co',
                    nextFollowUp: todayKey(-1), status: 'Pending',
                    phones: [{ number: '9876500021', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_pill_today', name: 'Today One', company: 'Today Co',
                    nextFollowUp: todayKey(0), status: 'Contacted', phones: []
                }),
                seedLead({
                    id: 'lead_pill_upcoming', name: 'Upcoming One', company: 'Upcoming Co',
                    nextFollowUp: todayKey(3), status: 'Pending',
                    phones: [{ number: '9876500023', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_pill_done', name: 'Done One', company: 'Done Co',
                    nextFollowUp: todayKey(-2), status: 'Done',
                    reviewRequestStatus: 'REQUESTED',
                    reviewRequestAt: '2026-12-20T10:00:00.000Z',
                    reviewRequestUrl: 'https://search.google.com/local/writereview?placeid=ChIJOld'
                })
            ]
        };

        const withoutConfig = await openApp(browser, { state });
        try {
            const { page } = withoutConfig;
            await page.click('#bottom-nav-followups');
            await page.click('#followups-upcoming-toggle');
            await expect(page.locator('#clienthub-bottom-nav button')).toHaveCount(3);
            await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_overdue"]')).toBeHidden();
            await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_today"]')).toBeHidden();
            await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_upcoming"]')).toBeHidden();
            await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_done"]')).toBeHidden();
            await expect(page.locator('[data-google-review-status][data-lead-id="lead_pill_done"]')).toBeVisible();
            await expect(page.locator('[data-google-review-status][data-lead-id="lead_pill_done"]')).toHaveText('Review requested');
            withoutConfig.assertClean();
        } finally {
            await withoutConfig.close();
        }

        const googleSeed = {
            config: { businessName: 'Nair Logistics', placeId: 'ChIJFollowPlace', googleMapsUrl: '' }
        };
        let persistedAfterRequests = null;
        const app = await openApp(browser, {
            state,
            beforeLoad: (seed) => {
                localStorage.setItem('clienthub_google_reviews_config', JSON.stringify(seed.config));
            },
            beforeLoadArg: googleSeed
        });
        try {
            const { page } = app;
            await page.click('#bottom-nav-followups');
            await page.click('#followups-upcoming-toggle');

            for (const leadId of ['lead_pill_overdue', 'lead_pill_today', 'lead_pill_upcoming', 'lead_pill_done']) {
                const button = page.locator(`[data-google-review-request][data-lead-id="${leadId}"]`);
                const status = page.locator(`[data-google-review-status][data-lead-id="${leadId}"]`);
                if (leadId === 'lead_pill_done') {
                    await expect(button).toBeHidden();
                    await expect(status).toBeVisible();
                    await expect(status).toHaveText('Review requested');
                } else {
                    await expect(button).toBeVisible();
                    await expect(button).toHaveText('Request review');
                    await expect(status).toBeHidden();
                }
            }

            await page.evaluate(() => {
                window.__reviewOpened = [];
                window.open = (url) => {
                    window.__reviewOpened.push(url);
                    return null;
                };
            });

            await page.locator('[data-google-review-request][data-lead-id="lead_pill_overdue"]').click();
            await expect(page.locator('#v2-toast')).toContainText('Review request opened for Overdue One.');
            await expect(page.locator('#wa-sheet')).toBeHidden();
            await expect(page.locator('#lead-detail-drawer')).toBeHidden();
            await expect(page.locator('[data-google-review-status][data-lead-id="lead_pill_overdue"]')).toBeVisible();
            await expect(page.locator('[data-google-review-status][data-lead-id="lead_pill_overdue"]')).toHaveText('Review requested');
            await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_overdue"]')).toBeHidden();
            let opened = await page.evaluate(() => window.__reviewOpened);
            expect(opened).toHaveLength(1);
            expect(opened[0].startsWith('https://wa.me/919876500021?text=')).toBeTruthy();
            let persisted = await app.readState();
            let requested = persisted.leads.find((lead) => lead.id === 'lead_pill_overdue');
            expect(requested.reviewRequestStatus).toBe('REQUESTED');
            expect(requested.reviewRequestUrl).toBe('https://search.google.com/local/writereview?placeid=ChIJFollowPlace');
            expect(new Date(requested.reviewRequestAt).toString()).not.toBe('Invalid Date');

            await page.locator('[data-google-review-request][data-lead-id="lead_pill_today"]').click();
            await expect(page.locator('#v2-toast')).toContainText('Review request opened for Today One.');
            await expect(page.locator('#wa-sheet')).toBeHidden();
            await expect(page.locator('[data-google-review-status][data-lead-id="lead_pill_today"]')).toBeVisible();
            await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_today"]')).toBeHidden();
            opened = await page.evaluate(() => window.__reviewOpened);
            expect(opened).toHaveLength(2);
            expect(opened[1]).toBe('https://search.google.com/local/writereview?placeid=ChIJFollowPlace');
            persisted = await app.readState();
            requested = persisted.leads.find((lead) => lead.id === 'lead_pill_today');
            expect(requested.reviewRequestStatus).toBe('REQUESTED');
            expect(requested.reviewRequestUrl).toBe('https://search.google.com/local/writereview?placeid=ChIJFollowPlace');
            persistedAfterRequests = persisted;
            app.assertClean();
        } finally {
            await app.close();
        }

        const reloaded = await openApp(browser, {
            state: persistedAfterRequests,
            beforeLoad: (seed) => {
                localStorage.setItem('clienthub_google_reviews_config', JSON.stringify(seed.config));
            },
            beforeLoadArg: googleSeed
        });
        try {
            const { page } = reloaded;
            await page.click('#bottom-nav-followups');
            await page.click('#followups-upcoming-toggle');
            await expect(page.locator('[data-google-review-status][data-lead-id="lead_pill_overdue"]')).toBeVisible();
            await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_overdue"]')).toBeHidden();
            await expect(page.locator('[data-google-review-status][data-lead-id="lead_pill_today"]')).toBeVisible();
            await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_today"]')).toBeHidden();
            reloaded.assertClean();
        } finally {
            await reloaded.close();
        }
    });

    test('follow-up review pills stay inside rows at 320, 390 and 1280 px viewports', async ({ browser }) => {
        const state = {
            leads: [
                seedLead({
                    id: 'lead_pill_layout_overdue',
                    name: 'Overdue Customer With A Very Long Business Name',
                    company: 'Long Company Name That Should Truncate Cleanly',
                    nextFollowUp: todayKey(-1), status: 'Pending',
                    phones: [{ number: '9876500031', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_pill_layout_today',
                    name: 'Today Customer With A Very Long Business Name',
                    company: 'Another Long Company Name That Should Truncate',
                    nextFollowUp: todayKey(0), status: 'Contacted',
                    phones: [{ number: '9876500032', type: 'whatsapp' }]
                }),
                seedLead({
                    id: 'lead_pill_layout_upcoming',
                    name: 'Upcoming Customer With A Very Long Business Name',
                    company: 'Upcoming Long Company Name',
                    nextFollowUp: todayKey(3), status: 'Pending',
                    phones: [{ number: '9876500033', type: 'whatsapp' }],
                    reviewRequestStatus: 'REQUESTED',
                    reviewRequestAt: '2026-12-20T10:00:00.000Z',
                    reviewRequestUrl: 'https://search.google.com/local/writereview?placeid=ChIJLayoutFollow'
                }),
                seedLead({
                    id: 'lead_pill_layout_done',
                    name: 'Completed Customer With A Very Long Business Name',
                    company: 'Completed Long Company Name',
                    nextFollowUp: todayKey(-2), status: 'Done',
                    phones: [{ number: '9876500034', type: 'whatsapp' }]
                })
            ]
        };
        const googleSeed = {
            config: { businessName: 'Nair Logistics', placeId: 'ChIJLayoutFollow', googleMapsUrl: '' }
        };
        for (const viewport of [{ width: 320, height: 720 }, { width: 390, height: 844 }, { width: 1280, height: 900 }]) {
            const app = await openApp(browser, {
                viewport,
                state,
                beforeLoad: (seed) => {
                    localStorage.setItem('clienthub_google_reviews_config', JSON.stringify(seed.config));
                },
                beforeLoadArg: googleSeed
            });
            try {
                const { page } = app;
                await page.click('#bottom-nav-followups');
                await page.click('#followups-upcoming-toggle');
                await expect(page.locator('#clienthub-bottom-nav button')).toHaveCount(3);
                await expect(page.locator('[data-google-review-request][data-lead-id="lead_pill_layout_overdue"]')).toBeVisible();
                await expect(page.locator('[data-google-review-status][data-lead-id="lead_pill_layout_upcoming"]')).toBeVisible();
                const audit = await page.evaluate(() => {
                    const vw = window.innerWidth;
                    const root = document.querySelector('#v2-followups-view');
                    const isVisible = (el) => {
                        if (!el || !el.isConnected) return false;
                        const style = getComputedStyle(el);
                        const r = el.getBoundingClientRect();
                        return style.display !== 'none' && style.visibility !== 'hidden' &&
                            Number(style.opacity) !== 0 && r.width > 0.5 && r.height > 0.5;
                    };
                    const controls = Array.from(root.querySelectorAll('button, a[href], input, select, textarea, [role="button"]'))
                        .filter(isVisible);
                    const describe = (el) => el.id || (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 32) || el.tagName.toLowerCase();
                    const insideHorizontalScroller = (el) => {
                        let node = el.parentElement;
                        while (node && node !== document.documentElement) {
                            const style = getComputedStyle(node);
                            if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) return true;
                            node = node.parentElement;
                        }
                        return false;
                    };
                    const clipped = controls.filter((el) => {
                        if (insideHorizontalScroller(el)) return false;
                        const r = el.getBoundingClientRect();
                        return r.left < -1 || r.right > vw + 1;
                    }).map(describe);
                    const overlaps = [];
                    for (let i = 0; i < controls.length; i += 1) {
                        for (let j = i + 1; j < controls.length; j += 1) {
                            const a = controls[i];
                            const b = controls[j];
                            if (a.contains(b) || b.contains(a)) continue;
                            const ra = a.getBoundingClientRect();
                            const rb = b.getBoundingClientRect();
                            const width = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
                            const height = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
                            if (width > 2 && height > 2) overlaps.push({ a: describe(a), b: describe(b) });
                        }
                    }
                    const pills = Array.from(root.querySelectorAll('[data-google-review-request], [data-google-review-status]'))
                        .filter(isVisible);
                    const pillsOutsideRows = pills.filter((el) => {
                        const row = el.closest('.v2-followup-row');
                        if (!row) return true;
                        const rr = row.getBoundingClientRect();
                        const pr = el.getBoundingClientRect();
                        return pr.left < rr.left - 1 || pr.right > rr.right + 1;
                    }).map(describe);
                    return {
                        vw,
                        scrollWidth: document.documentElement.scrollWidth,
                        clipped,
                        overlaps,
                        pillsOutsideRows,
                        visiblePills: pills.length
                    };
                });
                expect(audit.scrollWidth, `followups @${viewport.width}`).toBeLessThanOrEqual(audit.vw + 1);
                expect(audit.clipped, `clipped @${viewport.width}`).toEqual([]);
                expect(audit.overlaps, `overlaps @${viewport.width}`).toEqual([]);
                expect(audit.pillsOutsideRows, `pills outside rows @${viewport.width}`).toEqual([]);
                expect(audit.visiblePills, `visible pills @${viewport.width}`).toBe(4);
                app.assertClean();
            } finally {
                await app.close();
            }
        }
    });

    test('google reviews settings and sheet stay within 320, 390 and 1280 px viewports', async ({ browser }) => {
        const state = {
            leads: [seedLead({ id: 'lead_layout', name: 'Layout Lead' })]
        };
        const googleSeed = {
            config: { businessName: 'Nair Logistics', placeId: 'ChIJLayoutPlace', googleMapsUrl: '' },
            reviews: [{
                ID: 'review_layout_a',
                Author: 'Asha Kapoor With A Long Reviewer Name',
                Rating: 5,
                Text: 'A long review text to ensure wrapping does not push controls outside a narrow viewport.',
                Status: 'PENDING',
                CreatedAt: '2026-12-22T10:00:00.000Z'
            }]
        };
        for (const viewport of [{ width: 320, height: 720 }, { width: 390, height: 844 }, { width: 1280, height: 900 }]) {
            const app = await openApp(browser, {
                viewport,
                state,
                beforeLoad: (seed) => {
                    localStorage.setItem('clienthub_google_reviews_config', JSON.stringify(seed.config));
                    localStorage.setItem('clienthub_google_reviews', JSON.stringify(seed.reviews));
                },
                beforeLoadArg: googleSeed
            });
            try {
                const { page } = app;
                await page.click('#v2-settings-btn');
                await expect(page.locator('#open-google-reviews-btn')).toBeVisible();
                let audit = await page.evaluate(() => {
                    const vw = window.innerWidth;
                    const root = document.querySelector('#settings-sheet');
                    const clipped = Array.from(root.querySelectorAll('button, input, select, textarea, a')).filter((el) => {
                        const style = getComputedStyle(el);
                        const r = el.getBoundingClientRect();
                        return style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0;
                    }).filter((el) => {
                        const r = el.getBoundingClientRect();
                        return r.left < -1 || r.right > vw + 1;
                    }).map((el) => el.id || (el.textContent || '').trim().slice(0, 24));
                    return { vw, scrollWidth: document.documentElement.scrollWidth, clipped };
                });
                expect(audit.scrollWidth, `settings @${viewport.width}`).toBeLessThanOrEqual(audit.vw + 1);
                expect(audit.clipped, `settings clipped @${viewport.width}`).toEqual([]);

                await page.click('#open-google-reviews-btn');
                await expect(page.locator('#google-reviews-sheet')).toBeVisible();
                await page.click('#google-review-add-toggle');
                await expect(page.locator('#google-review-add-form')).toBeVisible();
                audit = await page.evaluate(() => {
                    const vw = window.innerWidth;
                    const sheet = document.querySelector('#google-reviews-sheet');
                    const clipped = Array.from(sheet.querySelectorAll('button, input, select, textarea, a')).filter((el) => {
                        const style = getComputedStyle(el);
                        const r = el.getBoundingClientRect();
                        return style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0;
                    }).filter((el) => {
                        const r = el.getBoundingClientRect();
                        return r.left < -1 || r.right > vw + 1;
                    }).map((el) => el.id || (el.textContent || '').trim().slice(0, 24));
                    const sheetRect = sheet.getBoundingClientRect();
                    return {
                        vw,
                        scrollWidth: document.documentElement.scrollWidth,
                        sheetLeft: sheetRect.left,
                        sheetRight: sheetRect.right,
                        clipped
                    };
                });
                expect(audit.scrollWidth, `reviews @${viewport.width}`).toBeLessThanOrEqual(audit.vw + 1);
                expect(audit.sheetLeft, `sheet left @${viewport.width}`).toBeGreaterThanOrEqual(-1);
                expect(audit.sheetRight, `sheet right @${viewport.width}`).toBeLessThanOrEqual(audit.vw + 1);
                expect(audit.clipped, `reviews clipped @${viewport.width}`).toEqual([]);
                app.assertClean();
            } finally {
                await app.close();
            }
        }
    });

    test('source contains no native alert/confirm/prompt calls and no inline styles', async ({ browser }) => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
        const uiJs = fs.readFileSync(path.join(PROJECT_ROOT, 'clienthub-v2-ui.js'), 'utf8');
        const coreJs = fs.readFileSync(path.join(PROJECT_ROOT, 'clienthub-v2-core.js'), 'utf8');
        const swJs = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
        const workerJs = fs.readFileSync(path.join(PROJECT_ROOT, 'ocr.worker.js'), 'utf8');
        for (const [name, source] of [['index.html', html], ['clienthub-v2-ui.js', uiJs], ['clienthub-v2-core.js', coreJs]]) {
            expect(source, `${name} must not call native alert()`).not.toMatch(/\b(?:window\.)?alert\s*\(/);
            expect(source, `${name} must not call native confirm()`).not.toMatch(/\b(?:window\.)?confirm\s*\(/);
            expect(source, `${name} must not call native prompt()`).not.toMatch(/\b(?:window\.)?prompt\s*\(/);
        }
        expect(html).not.toMatch(/<style[\s>]/i);
        expect(html).not.toMatch(/\sstyle\s*=\s*["']/i);
        expect(uiJs).toContain("register('./sw.js', { scope: './' })");
        expect(uiJs).toContain("addEventListener('controllerchange'");
        expect(uiJs).toContain('_swRefreshing');
        expect(uiJs).toContain('MAX_SCAN_IMAGE_SIDE = 1400');
        expect(uiJs).toContain('URL.revokeObjectURL');
        expect(uiJs).toContain('canvas.width = 0');
        expect(uiJs).toContain('disposeOcrWorker');
        expect(uiJs).toContain('ensureOcrInitialized');
        expect(uiJs).toContain('_initPromise');
        expect(uiJs).toContain('Initializing OCR models...');
        expect(workerJs).toContain("code: 'INIT_FAILED'");
        expect(workerJs).toContain('isInitialized: true');
        expect(workerJs).toContain("./vendor/ort/ort.wasm.min.js");
        expect(workerJs).not.toContain("./vendor/ort/ort.min.js");
        expect(fs.existsSync(path.join(PROJECT_ROOT, 'vendor', 'ort', 'ort.wasm.min.js'))).toBe(true);
        expect(coreJs).toContain("replace(/[lI]/g, '1')");
        expect(coreJs).not.toContain('[lI|]');
        expect(coreJs).toContain('repairTrailingPipeDigit');
        expect(html).toContain('crm-whatsapp-queue.js');
        expect(html).toContain('google-reviews.js');
        expect(html).toContain('clienthub-v2-core.js');
        expect(html).toContain('clienthub-v2-ui.js');
        expect(html).toContain('id="queue-sheet"');
        expect(html).toContain('id="google-reviews-sheet"');
        expect(swJs).toContain("const CACHE_NAME = 'clienthub-v57-cache';");
        expect(swJs).toContain('./crm-whatsapp-queue.js');
        expect(swJs).toContain('./google-reviews.js');
        expect(swJs).toContain('"./vendor/ort/ort.wasm.min.js"');
        expect(swJs).toContain('"./vendor/ort/ort-wasm-simd-threaded.mjs"');
        expect(swJs).toContain('"./vendor/ort/ort-wasm-simd-threaded.wasm"');
        expect(swJs).not.toContain('./vendor/ort/ort.min.js');
        expect(swJs).not.toContain('jsep');
    });
});
