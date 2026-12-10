/**
 * ClientHub
 * Visiting-card corpus harness (Phase 13.1)
 *
 * One place that owns the ground-truth labels, the scoring rules and the
 * Playwright plumbing needed to push a real card photograph through the real
 * OCR worker. Specs that measure scanning quality use this; specs that test
 * internals do not.
 *
 * Scoring is deliberately generous about presentation and strict about data:
 * a phone number may be printed in any format, but the digits must match the
 * label; an email must match one of the addresses actually printed on the card;
 * a name passes when every significant token of the label appears.
 */

'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const CORPUS_DIR = path.join(PROJECT_ROOT, 'tests', 'corpus');
const LABELS_PATH = path.join(CORPUS_DIR, 'labels.json');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
    '.mjs': 'text/javascript; charset=utf-8',
    '.onnx': 'application/octet-stream'
};

const FIELD_NAMES = ['name', 'phone', 'email', 'company'];

/* ── Corpus ──────────────────────────────────────────────────────────────── */

function loadCorpus(labelsPath = LABELS_PATH) {
    const raw = JSON.parse(fs.readFileSync(labelsPath, 'utf8'));
    const cards = Array.isArray(raw.cards) ? raw.cards : [];
    return {
        meta: raw.meta || {},
        gate: raw.gate || {},
        cards: cards.map((card) => Object.assign({}, card, {
            path: card && card.file ? path.join(PROJECT_ROOT, 'tests', card.file) : ''
        }))
    };
}

/* ── Matching rules ──────────────────────────────────────────────────────── */

const STOPWORDS = new Set([
    'the', 'and', 'of', 'for', 'pvt', 'ltd', 'llp', 'inc', 'llc', 'co', 'company',
    'team', 'hotel', 'hotels', 'resort', 'spa', 'dmc', 'tours', 'travels'
]);

function normalizeText(value) {
    return String(value || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function digitsOnly(value) {
    return String(value || '').replace(/\D+/g, '');
}

function significantTokens(value) {
    return normalizeText(value)
        .split(' ')
        .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

function matchesName(extracted, expected) {
    const wanted = significantTokens(expected);
    if (wanted.length === 0) return true;
    const haystack = ` ${normalizeText(extracted)} `;
    return wanted.every((token) => haystack.includes(token));
}

function matchesPhone(extracted, expectedList) {
    const got = digitsOnly(extracted);
    if (got.length < 7) return false;
    return (Array.isArray(expectedList) ? expectedList : [expectedList])
        .map(digitsOnly)
        .filter((expected) => expected.length >= 7)
        .some((expected) => got.includes(expected) || expected.includes(got));
}

function normalizeEmail(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9@._+-]/g, '')
        .replace(/[.,;:]+$/, '');
}

function matchesEmail(extracted, expectedList) {
    const got = normalizeEmail(extracted);
    if (!got) return false;
    return (Array.isArray(expectedList) ? expectedList : [expectedList])
        .map(normalizeEmail)
        .some((expected) => expected && expected === got);
}

function matchesCompany(extracted, expected) {
    const wanted = significantTokens(expected);
    if (wanted.length === 0) return true;
    const haystack = ` ${normalizeText(extracted)} `;
    const hits = wanted.filter((token) => haystack.includes(token)).length;
    return hits >= Math.ceil(wanted.length / 2);
}

/**
 * Compare one OCR lead against one labelled card.
 * `required` names the fields that must pass for the card to count as scanned.
 */
function evaluateCard(lead, card) {
    const extracted = {
        name: (lead && (lead.name || lead.Name)) || '',
        phone: (lead && (lead.phone || lead.Phone)) || '',
        email: (lead && (lead.email || lead.Email)) || '',
        company: (lead && (lead.company || lead.Company)) || ''
    };
    const fields = card && card.fields ? card.fields : {};

    const checks = {
        name: fields.name ? matchesName(extracted.name, fields.name) : null,
        phone: matchesPhone(extracted.phone, fields.phones || []),
        email: Array.isArray(fields.emails) && fields.emails.length > 0
            ? matchesEmail(extracted.email, fields.emails)
            : null,
        company: fields.company ? matchesCompany(extracted.company, fields.company) : null
    };

    const required = Array.isArray(card && card.required) ? card.required : ['phone'];
    const failed = required.filter((field) => !checks[field]);

    return {
        checks,
        required,
        failed,
        passed: failed.length === 0
    };
}

function summarise(results) {
    const list = Array.isArray(results) ? results : [];
    const cards = list.length;
    const passed = list.filter((entry) => entry && entry.evaluation && entry.evaluation.passed).length;
    const perField = {};
    for (const field of FIELD_NAMES) {
        const scored = list.filter((entry) => entry.evaluation && entry.evaluation.checks[field] !== null);
        const hits = scored.filter((entry) => entry.evaluation.checks[field]).length;
        perField[field] = {
            scored: scored.length,
            hit: hits,
            rate: scored.length === 0 ? null : hits / scored.length
        };
    }
    return {
        cards,
        passed,
        cardPassRate: cards === 0 ? 0 : passed / cards,
        perField
    };
}

/* ── Static server + page-side OCR ───────────────────────────────────────── */

function startStaticServer(rootDir = PROJECT_ROOT) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
            const filePath = path.join(rootDir, decodeURIComponent(relPath));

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

/**
 * Boot one worker on a neutral JSON page (no second worker from index.html)
 * and expose promise-based INIT / RUN_OCR calls in the page.
 */
async function startOcrSession(page, url, initTimeoutMs = 180000) {
    await page.goto(`${url}/manifest.json`, { waitUntil: 'load' });

    await page.evaluate(() => {
        const worker = new Worker('./ocr.worker.js');
        let pending = null;

        const settle = (fn, value) => {
            const slot = pending;
            pending = null;
            if (slot) fn(value);
        };

        worker.onmessage = (event) => {
            const data = event.data || {};
            if (!pending) return;
            if (data.status === 'READY') {
                settle(pending.resolve, data);
                return;
            }
            if (data.status === 'ERROR') {
                settle(pending.reject, new Error(data.message || 'OCR worker error'));
                return;
            }
            if (data.status === 'COMPLETE') {
                settle(pending.resolve, data);
            }
        };

        worker.onerror = (event) => {
            settle(pending && pending.reject, new Error((event && event.message) || 'OCR worker failed'));
        };

        window.__ocrCall = (message) => new Promise((resolve, reject) => {
            if (pending) {
                reject(new Error('OCR worker call already pending'));
                return;
            }
            pending = { resolve, reject };
            worker.postMessage(message);
        });

        window.__ocrInit = () => window.__ocrCall({ type: 'INIT', payload: {} });

        // Same conditioning path as index.html: decode, downscale to 1280 px,
        // read pixels, hand the ImageData to the worker.
        window.__ocrCardUrl = async (imageUrl, maxSide = 1280) => {
            const response = await fetch(imageUrl);
            if (!response.ok) throw new Error(`Image fetch failed: ${response.status} ${imageUrl}`);
            const bitmap = await createImageBitmap(await response.blob());
            const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
            const width = Math.max(1, Math.round(bitmap.width * scale));
            const height = Math.max(1, Math.round(bitmap.height * scale));

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(bitmap, 0, 0, width, height);
            if (typeof bitmap.close === 'function') bitmap.close();

            const imageData = ctx.getImageData(0, 0, width, height);
            return window.__ocrCall({ type: 'RUN_OCR', payload: { imageData } });
        };
    });

    const started = Date.now();
    await page.evaluate(() => window.__ocrInit());
    const initMs = Date.now() - started;

    return {
        initMs,
        async recognise(card) {
            const rel = `tests/${card.file}`.split('/').map(encodeURIComponent).join('/');
            const startedAt = Date.now();
            const data = await page.evaluate((imageUrl) => window.__ocrCardUrl(imageUrl), `${url}/${rel}`);
            return {
                card,
                status: data.status,
                lead: data.lead || {},
                text: data.text || '',
                preprocessing: data.preprocessing || null,
                boxCount: Array.isArray(data.boxes) ? data.boxes.length : 0,
                ms: Date.now() - startedAt,
                evaluation: evaluateCard(data.lead || {}, card)
            };
        }
    };
}

module.exports = {
    PROJECT_ROOT,
    CORPUS_DIR,
    LABELS_PATH,
    FIELD_NAMES,
    loadCorpus,
    evaluateCard,
    summarise,
    matchesName,
    matchesPhone,
    matchesEmail,
    matchesCompany,
    normalizeText,
    normalizeEmail,
    digitsOnly,
    significantTokens,
    startStaticServer,
    startOcrSession
};
