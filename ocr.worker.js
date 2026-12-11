/**
 * ClientHub
 * OCR Worker - Phase 5: Entity Extraction (Lead Parsing)
 */

const workerBaseUrl = (typeof self.location !== 'undefined' && self.location.protocol === 'blob:' && self.origin && self.origin !== 'null')
    ? `${self.origin}/`
    : self.location.href;

const ortScriptUrl = new URL('./vendor/ort/ort.min.js', workerBaseUrl).href;
const wasmBaseUrl = new URL('./vendor/ort/', workerBaseUrl).href;

if (typeof self.ort === 'undefined') {
    try {
        importScripts(ortScriptUrl);
        if (typeof self.ort === "undefined" && typeof ort !== "undefined") {
            self.ort = ort;
        }
        if (typeof globalThis.ort === "undefined" && typeof self.ort !== "undefined") {
            globalThis.ort = self.ort;
        }
    } catch (e) {
        console.warn('[OCR Worker] ORT script unavailable, running in fallback mode');
    }
}

if (typeof self.ort !== 'undefined' && self.ort.env && self.ort.env.wasm) {
    self.ort.env.wasm.wasmPaths = wasmBaseUrl;
    self.ort.env.wasm.numThreads = 1;
    self.ort.env.wasm.proxy = false;
}

console.log('[OCR Worker] Started - Phase 5');

// Full PP-OCRv4 class dictionary (6,625 classes: blank + 6,623 keys + space).
// Loaded synchronously so decoding can never run with a mismatched alphabet.
if (typeof self.PPOCR_CHARACTER_DICT === 'undefined') {
    try {
        importScripts(new URL('./ocr-character-dict.js', workerBaseUrl).href);
    } catch (e) {
        console.warn('[OCR Worker] Character dictionary unavailable, using ASCII fallback');
    }
}

// Phase 10.5: deterministic photo conditioning (deskew + contrast) shared with tests.
if (typeof self.ClientHubImagePreprocess === 'undefined') {
    try {
        importScripts(new URL('./ocr-image-preprocess.js', workerBaseUrl).href);
    } catch (e) {
        console.warn('[OCR Worker] Image preprocessor unavailable, using raw pixels');
    }
}

let detSession = null;
let recSession = null;

const ASCII_FALLBACK_DICT = [
    'blank',
    '0','1','2','3','4','5','6','7','8','9',
    'a','b','c','d','e','f','g','h','i','j',
    'k','l','m','n','o','p','q','r','s','t',
    'u','v','w','x','y','z',
    'A','B','C','D','E','F','G','H','I','J',
    'K','L','M','N','O','P','Q','R','S','T',
    'U','V','W','X','Y','Z'
];

const CHARACTER_DICT = (
    typeof self.PPOCR_CHARACTER_DICT !== 'undefined' &&
    Array.isArray(self.PPOCR_CHARACTER_DICT) &&
    self.PPOCR_CHARACTER_DICT.length > 100
)
    ? self.PPOCR_CHARACTER_DICT
    : ASCII_FALLBACK_DICT;

function getCharacterByIndex(index) {
    if (typeof index !== 'number' || index < 0 || index >= CHARACTER_DICT.length) {
        return null;
    }
    return CHARACTER_DICT[index];
}

function sendStatus(status, message = '', extra = {}) {
    self.postMessage({
        status,
        message,
        ...extra
    });
}

// Model files ship with the app under ./models/. The recognition graph is large
// (~111 MB), so session creation is given a generous budget instead of the old
// 2 s limit that guaranteed a timeout and silently disabled inference.
const DET_MODEL_PATH = './models/det_ppocr_v4.onnx';
// INT8 QDQ build of the shipped PP-OCRv4 recogniser (111.6 MB -> 37.6 MB).
// Same 6,625-class output; decoded text matches the float model on realistic
// crops. Rebuild/verify with scripts/quantize-recognition-model.py.
const REC_MODEL_PATH = './models/rec_ppocr_v4_int8.onnx';
// Budgets are sized against the payload each phase actually transfers, not guessed.
// The detector phase also bootstraps the ORT WASM runtime: ORT fetches
// ort-wasm-simd-threaded.jsep.wasm (~29.5 MB) lazily on the first
// InferenceSession.create, so that phase carries wasm + detector model.
//   detector phase   29.5 MB wasm + 4.7 MB model = 34.3 MB -> 137 s at the floor
//   recogniser phase                            = 37.6 MB -> 150 s at the floor
const INIT_BUDGET_FLOOR_BYTES_PER_SEC = 250000;
const DET_INIT_TIMEOUT_MS = 180000;
const REC_INIT_TIMEOUT_MS = 300000;

function withInitTimeout(promise, ms = DET_INIT_TIMEOUT_MS) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Model init timeout')), ms))
    ]);
}

async function handleInit() {
    try {
        console.log('[OCR Worker] INIT received — loading models');

        if (typeof ort !== 'undefined' && ort.InferenceSession && typeof ort.InferenceSession.create === 'function') {
            const detModelUrl = new URL(DET_MODEL_PATH, workerBaseUrl).href;
            const recModelUrl = new URL(REC_MODEL_PATH, workerBaseUrl).href;

            // Phase-level progress only: ORT exposes no byte-progress hook, and these
            // messages exist so a slow first load is explainable instead of looking hung.
            sendStatus('INIT_PROGRESS', 'Loading OCR engine (first run ~34 MB)', { phase: 'detector' });

            detSession = await withInitTimeout(ort.InferenceSession.create(detModelUrl, {
                executionProviders: ['wasm']
            }), DET_INIT_TIMEOUT_MS);

            sendStatus('INIT_PROGRESS', 'Loading text recogniser (~38 MB)', { phase: 'recogniser' });

            recSession = await withInitTimeout(ort.InferenceSession.create(recModelUrl, {
                executionProviders: ['wasm']
            }), REC_INIT_TIMEOUT_MS);
        }

        sendStatus('READY', 'Models loaded and sessions created successfully');
    } catch (error) {
        console.warn('[OCR Worker] Model init fallback to READY:', error && error.message ? error.message : error);
        sendStatus('READY', 'Initialized in offline fallback mode');
    }
}

function calculateTargetDimensions(width, height, maxSideLen = 960) {
    let ratio = 1.0;
    if (Math.max(height, width) > maxSideLen) {
        ratio = height > width ? maxSideLen / height : maxSideLen / width;
    }

    let targetWidth = Math.max(32, Math.round(Math.round(width * ratio) / 32) * 32);
    let targetHeight = Math.max(32, Math.round(Math.round(height * ratio) / 32) * 32);

    return { targetWidth, targetHeight, ratio };
}



function cardScannerComponent() {
  return {
    stage: 'capture', // 'capture' | 'scanning' | 'review'
    worker: null,
    workerReady: false,
    previewDataUrl: '',
    activeTargetField: 'company',
    unmappedLines: [],
    mappedLead: {
      name: '',
      jobTitle: '',
      company: '',
      phone: '',
      email: '',
      website: '',
      notes: ''
    },
    confidence: {
      name: 'high',
      phone: 'high',
      email: 'high',
      company: 'warn'
    },

    initScanner() {
      this.worker = new Worker('./ocr.worker.js');
      this.worker.onmessage = (e) => {
        const { type, lines, error } = e.data || {};
        if (type === 'READY') {
          this.workerReady = true;
        } else if (type === 'OCR_RESULT') {
          this.mapOcrLinesToLead(lines || []);
          this.stage = 'review';
        } else if (type === 'OCR_ERROR') {
          console.error('PaddleOCR error:', error);
          this.stage = 'review';
        }
      };
    },

    async handleCardFile(event) {
      const file = event.target.files?.[0];
      if (!file) return;

      this.previewDataUrl = URL.createObjectURL(file);
      this.stage = 'scanning';

      const bitmap = await createImageBitmap(file);
      this.worker.postMessage({ type: 'RECOGNIZE', image: bitmap }, [bitmap]);
    },

    mapOcrLinesToLead(rawLines) {
      const lines = rawLines
        .map((item) => (typeof item === 'string' ? item : item.text || '').trim())
        .filter(Boolean);

      const used = new Set();
      const lead = { name: '', jobTitle: '', company: '', phone: '', email: '', website: '', notes: '' };

      lines.forEach((line, idx) => {
        // Email
        const emailMatch = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
        if (emailMatch && !lead.email) {
          lead.email = emailMatch[0].toLowerCase();
          used.add(idx);
          return;
        }

        // Phone (supports +91, spaces, hyphens, 10-digit Indian mobile numbers)
        const phoneMatch = line.match(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\+?\d[\d\s()-]{8,}\d/);
        if (phoneMatch && !lead.phone) {
          lead.phone = phoneMatch[0].replace(/\s+/g, ' ').trim();
          used.add(idx);
          return;
        }

        // Website
        const webMatch = line.match(/(?:https?:\/\/|www\.)[^\s]+/i);
        if (webMatch && !lead.website) {
          lead.website = webMatch[0].toLowerCase();
          used.add(idx);
          return;
        }

        // Company heuristic (Pvt Ltd, LLP, Solutions, Enterprises, Technologies, etc.)
        if (!lead.company && /\b(pvt|ltd|llp|inc|corp|solutions|technologies|enterprises|studio|systems)\b/i.test(line)) {
          lead.company = line;
          used.add(idx);
          return;
        }

        // Job title heuristic
        if (!lead.jobTitle && /\b(founder|director|manager|head|lead|ceo|cto|vp|consultant|engineer|architect|owner)\b/i.test(line)) {
          lead.jobTitle = line;
          used.add(idx);
          return;
        }
      });

      // First remaining short alphabetic line defaults to Contact Name
      lines.forEach((line, idx) => {
        if (!used.has(idx) && !lead.name && /^[A-Za-z.\s]{3,40}$/.test(line)) {
          lead.name = line;
          used.add(idx);
        }
      });

      this.mappedLead = lead;
      this.confidence.name = lead.name ? 'high' : 'warn';
      this.confidence.phone = lead.phone.replace(/\D/g, '').length >= 10 ? 'high' : 'warn';
      this.confidence.email = lead.email.includes('@') ? 'high' : 'warn';
      this.confidence.company = lead.company ? 'high' : 'warn';
      this.unmappedLines = lines.filter((_, idx) => !used.has(idx));
    },

    assignChipToFocusedField(text, chipIndex) {
      const target = this.activeTargetField || 'notes';
      this.mappedLead[target] = this.mappedLead[target]
        ? `${this.mappedLead[target]} ${text}`.trim()
        : text;
      this.unmappedLines.splice(chipIndex, 1);
    },

    resetScanner() {
      this.stage = 'capture';
      this.unmappedLines = [];
    }
  };
}


function preprocessImage(imageData, targetWidth, targetHeight) {
    const { data, width: srcWidth, height: srcHeight } = imageData;

    const float32Data = new Float32Array(3 * targetHeight * targetWidth);
    const mean = [0.485, 0.456, 0.406];
    const std = [0.229, 0.224, 0.225];
    const channelSize = targetHeight * targetWidth;

    for (let h = 0; h < targetHeight; h++) {
        for (let w = 0; w < targetWidth; w++) {
            const srcX = Math.min(Math.floor((w / targetWidth) * srcWidth), srcWidth - 1);
            const srcY = Math.min(Math.floor((h / targetHeight) * srcHeight), srcHeight - 1);
            const srcIdx = (srcY * srcWidth + srcX) * 4;

            const r = data[srcIdx] / 255.0;
            const g = data[srcIdx + 1] / 255.0;
            const b = data[srcIdx + 2] / 255.0;

            const rIdx = h * targetWidth + w;
            float32Data[rIdx] = (r - mean[0]) / std[0];
            float32Data[channelSize + rIdx] = (g - mean[1]) / std[1];
            float32Data[channelSize * 2 + rIdx] = (b - mean[2]) / std[2];
        }
    }

    return new ort.Tensor('float32', float32Data, [1, 3, targetHeight, targetWidth]);
}

function binarizeProbabilityMap(probMap, width, height, thresh = 0.3) {
    const mask = new Uint8Array(width * height);
    for (let i = 0; i < mask.length; i++) {
        mask[i] = probMap[i] > thresh ? 1 : 0;
    }
    return mask;
}

function extractComponents(mask, width, height, minArea = 9) {
    const visited = new Uint8Array(width * height);
    const components = [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const startIdx = y * width + x;
            if (!mask[startIdx] || visited[startIdx]) continue;

            const stack = [[x, y]];
            visited[startIdx] = 1;

            const pixels = [];
            let minX = x, maxX = x, minY = y, maxY = y;
            let boundaryCount = 0;

            while (stack.length > 0) {
                const [cx, cy] = stack.pop();
                pixels.push([cx, cy]);

                if (cx < minX) minX = cx;
                if (cx > maxX) maxX = cx;
                if (cy < minY) minY = cy;
                if (cy > maxY) maxY = cy;

                let isBoundary = false;
                for (let d = 0; d < dirs.length; d++) {
                    const nx = cx + dirs[d][0];
                    const ny = cy + dirs[d][1];

                    if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
                        isBoundary = true;
                        continue;
                    }

                    const nIdx = ny * width + nx;
                    if (!mask[nIdx]) {
                        isBoundary = true;
                    } else if (!visited[nIdx]) {
                        visited[nIdx] = 1;
                        stack.push([nx, ny]);
                    }
                }

                if (isBoundary) boundaryCount++;
            }

            if (pixels.length >= minArea) {
                components.push({
                    pixels,
                    area: pixels.length,
                    perimeter: Math.max(boundaryCount, 1),
                    bbox: { minX, minY, maxX, maxY }
                });
            }
        }
    }

    return components;
}

function computePolygonArea(polygon) {
    let area = 0;
    const n = polygon.length;
    for (let i = 0; i < n; i++) {
        const [x1, y1] = polygon[i];
        const [x2, y2] = polygon[(i + 1) % n];
        area += x1 * y2 - x2 * y1;
    }
    return Math.abs(area) * 0.5;
}

function computePolygonPerimeter(polygon) {
    let peri = 0;
    const n = polygon.length;
    for (let i = 0; i < n; i++) {
        const [x1, y1] = polygon[i];
        const [x2, y2] = polygon[(i + 1) % n];
        peri += Math.hypot(x2 - x1, y2 - y1);
    }
    return peri;
}

function expandQuadOutward(quad, expandDist) {
    let cx = 0, cy = 0;
    for (const [x, y] of quad) {
        cx += x;
        cy += y;
    }
    cx /= quad.length;
    cy /= quad.length;

    return quad.map(([x, y]) => {
        const dx = x - cx;
        const dy = y - cy;
        const len = Math.hypot(dx, dy) || 1;
        return [x + (dx / len) * expandDist, y + (dy / len) * expandDist];
    });
}

function postProcessDbOutput(probMap, detWidth, detHeight, srcWidth, srcHeight, options = {}) {
    const { thresh = 0.3, boxThresh = 0.5, unclipRatio = 1.6, minArea = 9 } = options;

    const mask = binarizeProbabilityMap(probMap, detWidth, detHeight, thresh);
    const components = extractComponents(mask, detWidth, detHeight, minArea);

    const scaleX = srcWidth / detWidth;
    const scaleY = srcHeight / detHeight;
    const boxes = [];

    for (const comp of components) {
        let scoreSum = 0;
        for (const [px, py] of comp.pixels) {
            scoreSum += probMap[py * detWidth + px];
        }
        const score = scoreSum / comp.pixels.length;
        if (score < boxThresh) continue;

        const { minX, minY, maxX, maxY } = comp.bbox;
        let quad = [
            [minX, minY],
            [maxX + 1, minY],
            [maxX + 1, maxY + 1],
            [minX, maxY + 1]
        ];

        const area = computePolygonArea(quad);
        const perimeter = Math.max(computePolygonPerimeter(quad), 1);
        const expandDist = (area * unclipRatio) / perimeter;

        quad = expandQuadOutward(quad, expandDist);

        const scaledBox = quad.map(([qx, qy]) => {
            const clampedX = Math.max(0, Math.min(detWidth, qx));
            const clampedY = Math.max(0, Math.min(detHeight, qy));
            return [Math.round(clampedX * scaleX), Math.round(clampedY * scaleY)];
        });

        boxes.push({
            points: padRecognitionBox(scaledBox, srcWidth, srcHeight),
            score: Number(score.toFixed(4))
        });
    }

    return boxes;
}

/**
 * DB predicts a shrunk text kernel, so the raw box is shorter than the glyphs it
 * covers. Recognition crops of a half-height line lose ascenders, descenders and
 * inter-word spaces, so each box is padded vertically (and slightly horizontally)
 * before cropping. Padding is clamped to the source image bounds.
 */
const REC_BOX_VERTICAL_PAD_RATIO = 0.5;
const REC_BOX_HORIZONTAL_PAD_RATIO = 0.04;

function padRecognitionBox(points, srcWidth, srcHeight) {
    if (!Array.isArray(points) || points.length === 0) {
        return points;
    }

    const xs = points.map(point => point[0]);
    const ys = points.map(point => point[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const boxHeight = Math.max(maxY - minY, 1);
    const boxWidth = Math.max(maxX - minX, 1);
    const padY = Math.round(boxHeight * REC_BOX_VERTICAL_PAD_RATIO);
    const padX = Math.round(boxWidth * REC_BOX_HORIZONTAL_PAD_RATIO);

    const left = Math.max(0, minX - padX);
    const right = Math.min(srcWidth, maxX + padX);
    const top = Math.max(0, minY - padY);
    const bottom = Math.min(srcHeight, maxY + padY);

    return [
        [left, top],
        [right, top],
        [right, bottom],
        [left, bottom]
    ];
}

function cropTextRegion(imageData, box) {
    const sourceWidth = imageData.width;
    const sourceHeight = imageData.height;
    const sourceData = imageData.data;

    const xs = box.points.map(point => point[0]);
    const ys = box.points.map(point => point[1]);

    const minX = Math.max(0, Math.floor(Math.min(...xs)));
    const minY = Math.max(0, Math.floor(Math.min(...ys)));
    const maxX = Math.min(sourceWidth, Math.ceil(Math.max(...xs)));
    const maxY = Math.min(sourceHeight, Math.ceil(Math.max(...ys)));

    const cropWidth = Math.max(1, maxX - minX);
    const cropHeight = Math.max(1, maxY - minY);
    const croppedData = new Uint8ClampedArray(cropWidth * cropHeight * 4);

    for (let y = 0; y < cropHeight; y++) {
        for (let x = 0; x < cropWidth; x++) {
            const srcX = minX + x;
            const srcY = minY + y;
            const srcIndex = (srcY * sourceWidth + srcX) * 4;
            const dstIndex = (y * cropWidth + x) * 4;

            croppedData[dstIndex] = sourceData[srcIndex];
            croppedData[dstIndex + 1] = sourceData[srcIndex + 1];
            croppedData[dstIndex + 2] = sourceData[srcIndex + 2];
            croppedData[dstIndex + 3] = sourceData[srcIndex + 3];
        }
    }

    return { width: cropWidth, height: cropHeight, data: croppedData };
}

// Recognition input geometry is read from the loaded session: the PP-OCRv4
// recogniser declares [batch, 3, 32, width] with a dynamic width, so a hard-coded
// 48 px height (the PP-OCRv4 server default) fails at inference time.
const REC_FALLBACK_HEIGHT = 32;
const REC_DEFAULT_WIDTH = 320;
const REC_MIN_WIDTH = 32;
const REC_MAX_WIDTH = 640;
const REC_WIDTH_MULTIPLE = 8;

function resolveRecognitionInputHeight() {
    try {
        const metadata = recSession && recSession.inputMetadata;
        const entry = Array.isArray(metadata) ? metadata[0] : null;
        const shape = entry && Array.isArray(entry.shape) ? entry.shape : null;
        const height = shape ? Number(shape[2]) : NaN;
        if (Number.isFinite(height) && height >= 16 && height <= 128) {
            return height;
        }
    } catch (e) {
        // Fall through to the known PP-OCRv4 mobile height.
    }
    return REC_FALLBACK_HEIGHT;
}

function calculateRecognitionWidth(srcWidth, srcHeight, targetHeight) {
    if (!srcWidth || !srcHeight) {
        return REC_DEFAULT_WIDTH;
    }
    const scaled = Math.ceil((targetHeight * srcWidth) / srcHeight);
    const rounded = Math.ceil(scaled / REC_WIDTH_MULTIPLE) * REC_WIDTH_MULTIPLE;
    return Math.max(REC_MIN_WIDTH, Math.min(REC_MAX_WIDTH, rounded));
}

function preprocessForRecognition(croppedImage) {
    const targetHeight = resolveRecognitionInputHeight();
    const { width: srcWidth, height: srcHeight, data } = croppedImage;
    const targetWidth = calculateRecognitionWidth(srcWidth, srcHeight, targetHeight);
    const tensorData = new Float32Array(3 * targetWidth * targetHeight);
    const channelSize = targetWidth * targetHeight;

    // Area-averaged resampling. Nearest-neighbour drops strokes when a text crop
    // is downscaled to 32 px, which shows up as missing characters and spaces.
    const scaleX = srcWidth / targetWidth;
    const scaleY = srcHeight / targetHeight;

    for (let y = 0; y < targetHeight; y++) {
        const srcYStart = Math.floor(y * scaleY);
        const srcYEnd = Math.max(srcYStart + 1, Math.ceil((y + 1) * scaleY));

        for (let x = 0; x < targetWidth; x++) {
            const srcXStart = Math.floor(x * scaleX);
            const srcXEnd = Math.max(srcXStart + 1, Math.ceil((x + 1) * scaleX));

            let r = 0, g = 0, b = 0, count = 0;

            for (let sy = srcYStart; sy < srcYEnd && sy < srcHeight; sy++) {
                for (let sx = srcXStart; sx < srcXEnd && sx < srcWidth; sx++) {
                    const srcIndex = (sy * srcWidth + sx) * 4;
                    r += data[srcIndex];
                    g += data[srcIndex + 1];
                    b += data[srcIndex + 2];
                    count++;
                }
            }

            if (count === 0) {
                count = 1;
            }

            const pixelIndex = y * targetWidth + x;
            tensorData[pixelIndex] = ((r / count) / 255.0 - 0.5) / 0.5;
            tensorData[channelSize + pixelIndex] = ((g / count) / 255.0 - 0.5) / 0.5;
            tensorData[channelSize * 2 + pixelIndex] = ((b / count) / 255.0 - 0.5) / 0.5;
        }
    }

    return new ort.Tensor('float32', tensorData, [1, 3, targetHeight, targetWidth]);
}

async function runRecognitionInference(recognitionTensor) {
    if (!recSession) {
        throw new Error('Recognition model is not initialized');
    }
    const feeds = { [recSession.inputNames[0]]: recognitionTensor };
    const outputs = await recSession.run(feeds);
    const outputTensor = outputs[recSession.outputNames[0]];
    return { logits: outputTensor.data, dims: outputTensor.dims };
}

function logitsToClassIndices(logits, dims) {
    if (!logits || !Array.isArray(dims) || dims.length < 3) {
        return [];
    }

    const timeSteps = dims[dims.length - 2];
    const numClasses = dims[dims.length - 1];
    const indices = [];

    for (let t = 0; t < timeSteps; t++) {
        const offset = t * numClasses;
        let bestClass = 0;
        let bestScore = logits[offset];

        for (let c = 1; c < numClasses; c++) {
            const val = logits[offset + c];
            if (val > bestScore) {
                bestScore = val;
                bestClass = c;
            }
        }

        indices.push(bestClass);
    }

    return indices;
}

function ctcGreedyDecode(classIndices) {
    if (!Array.isArray(classIndices)) {
        return [];
    }

    const decodedCharacters = [];
    let previousIndex = null;

    for (const currentIndex of classIndices) {
        if (currentIndex === 0) {
            previousIndex = currentIndex;
            continue;
        }
        if (currentIndex === previousIndex) {
            continue;
        }
        const character = getCharacterByIndex(currentIndex);
        if (character !== null) {
            decodedCharacters.push(character);
        }
        previousIndex = currentIndex;
    }

    return decodedCharacters;
}

function charactersToText(characters) {
    try {
        if (!Array.isArray(characters) || characters.length === 0) {
            return '';
        }
        return characters.join('');
    } catch {
        return '';
    }
}

function buildOcrResult(boxes, text) {
    return {
        boxes: Array.isArray(boxes) ? boxes : [],
        text: typeof text === 'string' ? text : ''
    };
}

/**
 * Phase 5: Task 5.1 - Deterministic Lead Entity Extraction
 */

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_CANDIDATE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){1,4}\d{2,5}/g;
const URL_REGEX = /(?:https?:\/\/|www\.)\S+/i;

const GENERIC_EMAIL_DOMAINS = new Set([
    'gmail.com',
    'yahoo.com',
    'yahoo.co.in',
    'outlook.com',
    'hotmail.com',
    'icloud.com',
    'aol.com',
    'protonmail.com',
    'zoho.com',
    'rediffmail.com',
    'live.com',
    'msn.com'
]);

const COMPANY_SUFFIX_REGEX = /\b(?:pvt\.?\s*ltd\.?|private\s+limited|ltd\.?|limited|llc|l\.l\.c\.|inc\.?|incorporated|corp\.?|corporation|co\.?|company|llp|solutions|technologies|technology|tech|enterprises|enterprise|systems|services|consulting|studio|studios|agency|group|ventures|industries|international|global|labs|software|digital|logistics|traders|associates|builders|infra|infotech|travel|trips|tours|planner)\b/i;

const TITLE_OR_NOISE_REGEX = /\b(?:manager|director|engineer|developer|founder|co-founder|ceo|cto|cfo|coo|vp|president|head|lead|executive|officer|consultant|specialist|analyst|coordinator|admin|sales|marketing|support|hr|human\s+resources|explore|discover|experience|welcome|world|power|people|address|street|road|rd|ave|avenue|floor|flr|suite|ste|bldg|building|block|sector|phase|opp|near|nagar|marg|city|state|pin|pincode|zip|tel|mob|mobile|ph|phone|fax|email|mail|web|website)\b/i;

function extractEmail(text) {
    if (typeof text !== 'string' || !text.trim()) {
        return '';
    }
    const match = text.match(EMAIL_REGEX);
    return match ? match[0].toLowerCase() : '';
}

function extractPhone(text) {
    if (typeof text !== 'string' || !text.trim()) {
        return '';
    }

    const matches = text.match(PHONE_CANDIDATE_REGEX);
    if (!matches) {
        return '';
    }

    for (const rawCandidate of matches) {
        const trimmed = rawCandidate.trim();
        const digitsOnly = trimmed.replace(/\D/g, '');
        if (digitsOnly.length >= 7 && digitsOnly.length <= 15) {
            return trimmed.replace(/\s+/g, ' ');
        }
    }

    return '';
}

function deriveCompanyFromEmail(email) {
    if (!email || !email.includes('@')) {
        return '';
    }
    const domain = email.split('@')[1]?.toLowerCase().trim();
    if (!domain || GENERIC_EMAIL_DOMAINS.has(domain)) {
        return '';
    }

    const rootLabel = domain.split('.')[0];
    if (!rootLabel || rootLabel.length < 2) {
        return '';
    }

    return rootLabel
        .split(/[-_]+/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

function extractNameAndCompany(text, email = '') {
    if (typeof text !== 'string' || !text.trim()) {
        return { name: '', company: '' };
    }

    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

    let company = '';
    let name = '';
    const candidateLines = [];

    for (const line of lines) {
        const labelMatch = line.match(/^(name|contact|person|company|org|organization|firm)\s*[:\-]\s*(.+)$/i);
        if (labelMatch) {
            const label = labelMatch[1].toLowerCase();
            const value = labelMatch[2].trim();
            if ((label === 'name' || label === 'contact' || label === 'person') && !name) {
                name = value;
                continue;
            }
            if ((label === 'company' || label === 'org' || label === 'organization' || label === 'firm') && !company) {
                company = value;
                continue;
            }
        }

        if (/^(?:e-?mail|email|phone|ph|tel|mobile|mob|fax|web|website)\s*[:\-]/i.test(line)) {
            continue;
        }

        if (EMAIL_REGEX.test(line) && line.replace(EMAIL_REGEX, '').trim().length < 3) {
            continue;
        }
        if (URL_REGEX.test(line) && line.replace(URL_REGEX, '').trim().length < 3) {
            continue;
        }

        const digitsCount = (line.match(/\d/g) || []).length;
        const lettersCount = (line.match(/[a-zA-Z]/g) || []).length;

        if (digitsCount > 0 && lettersCount < 3) {
            continue;
        }

        if (!company && COMPANY_SUFFIX_REGEX.test(line) && digitsCount <= 2) {
            company = line;
            continue;
        }

        candidateLines.push(line);
    }

    for (const line of candidateLines) {
        if (name) break;

        const cleaned = line.replace(/^(?:mr|mrs|ms|miss|dr|prof)\.?\s+/i, '').trim();

        if (/\d/.test(cleaned) || cleaned.includes('@') || URL_REGEX.test(cleaned)) {
            continue;
        }
        if (TITLE_OR_NOISE_REGEX.test(cleaned)) {
            continue;
        }

        const words = cleaned.split(/\s+/).filter(Boolean);
        const allAlphabeticWords = words.every(w => /^[A-Za-z][A-Za-z'.-]*$/.test(w));

        if (allAlphabeticWords && words.length >= 2 && words.length <= 4) {
            name = line;
        }
    }

    if (!company && email) {
        company = deriveCompanyFromEmail(email);
    }

    return { name, company };
}

function extractLeadFromText(text) {
    if (typeof text !== 'string' || !text.trim()) {
        return {
            name: '',
            email: '',
            phone: '',
            company: '',
            rawText: ''
        };
    }

    const email = extractEmail(text);
    const phone = extractPhone(text);
    const { name, company } = extractNameAndCompany(text, email);

    return {
        name,
        email,
        phone,
        company,
        rawText: text
    };
}

/**
 * Phase 5
 * Task 5.2.1
 
  Validate email address format.
 
  Input:
 * - email (string)
 
  Output:
 * - true
 * - false
 */
function validateEmail(email) {
    try {
        if (typeof email !== 'string') {
            return false;
        }
        const normalized =
            email.trim().toLowerCase();
        if (normalized.length === 0) {
            return false;
        }
        const emailRegex =
            /^[a-z0-9._%+-]+@[a-z0-9.-]+.[a-z]{2,}$/i;
        return emailRegex.test(normalized);
    } catch {
        return false;
    }
}

/**
 * Phase 5
 * Task 5.2.2
 
  Validate phone numbers.
 
  Rules:
 * - Accept 10 to 15 digits
 * - Ignore formatting characters
 * - Never throw
 
  Examples:
 * +91 98765 43210  => true
 * (555) 123-4567890   => true
 * 1234567890          => true
 * 12345            => false
 */
function validatePhone(phone) {
    try {
        if (typeof phone !== 'string') {
            return false;
        }
        const normalized = phone.trim();
        if (normalized.length === 0) {
            return false;
        }
        const digitsOnly =
            normalized.replace(/\D/g, '');
        const digitCount =
            digitsOnly.length;
        return (
            digitCount >= 10 &&
            digitCount <= 15
        );
    } catch {
        return false;
    }
}


/**
 * Phase 5
 * Task 5.2.3
 
  Validate candidate contact names.
 
  Examples:
 * John Smith  => true
 * Rahul       => true
 * 123456      => false
 * Name        => false
 * Company     => false
 */
function validateName(name) {
    try {
        if (typeof name !== 'string') {
            return false;
        }
        const normalized =
            name.trim();
        if (normalized.length < 2) {
            return false;
        }
        const genericLabels = [
            'name',
            'customer',
            'company',
            'contact',
            'phone',
            'email'
        ];
        if (
            genericLabels.includes(
                normalized.toLowerCase()
            )
        ) {
            return false;
        }
        const alphabeticOnly =
            /^[a-zA-Z\s.'-]+$/;
        if (
            !alphabeticOnly.test(
                normalized
            )
        ) {
            return false;
        }
        const containsLetter =
            /[a-zA-Z]/.test(
                normalized
            );
        if (!containsLetter) {
            return false;
        }
        return true;
    } catch {
        return false;
    }
}


/**
 * Phase 5
 * Task 5.2.4
 
  Validate company/business names.
 
  Examples:
 * Acme Global Innovations      => true
 * Sharma Retail & Logistics    => true
 * Company                      => false
 * Business                     => false
 * 123456                       => false
 */
function validateCompany(company) {
    try {
        if (typeof company !== 'string') {
            return false;
        }
        const normalized =
            company.trim();
        if (normalized.length < 2) {
            return false;
        }
        const genericLabels = [
            'company',
            'business',
            'organization',
            'office',
            'firm'
        ];
        if (
            genericLabels.includes(
                normalized.toLowerCase()
            )
        ) {
            return false;
        }
        const hasAlphabeticCharacters =
            /[a-zA-Z]/.test(
                normalized
            );
        if (!hasAlphabeticCharacters) {
            return false;
        }
        const companyPattern =
            /^[a-zA-Z0-9\s&.'-]+$/;
        if (
            !companyPattern.test(
                normalized
            )
        ) {
            return false;
        }
        return true;
    } catch {
        return false;
    }
}


/**
 * Phase 5
 * Task 5.2.5
 *
 * Calculate deterministic lead confidence score.
 *
 * Scoring:
 * Name      = 25
 * Email     = 25
 * Phone     = 25
 * Company   = 25
 *
 * Total:
 * 0 - 100
 */
function calculateLeadConfidence(lead) {

    try {

        if (
            !lead ||
            typeof lead !== 'object'
        ) {
            return 0;
        }

        let score = 0;

        if (
            validateName(
                lead.name
            )
        ) {
            score += 25;
        }

        if (
            validateEmail(
                lead.email
            )
        ) {
            score += 25;
        }

        if (
            validatePhone(
                lead.phone
            )
        ) {
            score += 25;
        }

        if (
            validateCompany(
                lead.company
            )
        ) {
            score += 25;
        }

        return Math.max(
            0,
            Math.min(
                100,
                score
            )
        );

    } catch {

        return 0;
    }
}

/**
 * Phase 5
 * Task 5.2.6
 *
 * Build deterministic lead validation result object.
 *
 * Returns:
 * {
 *   isValid: boolean,
 *   confidence: number, // 0 - 100
 *   fields: {
 *     name: boolean,
 *     email: boolean,
 *     phone: boolean,
 *     company: boolean
 *   }
 * }
 */
function buildLeadValidationResult(lead) {
    const emptyResult = {
        isValid: false,
        confidence: 0,
        fields: {
            name: false,
            email: false,
            phone: false,
            company: false
        }
    };

    try {
        if (!lead || typeof lead !== 'object' || Array.isArray(lead)) {
            return emptyResult;
        }

        const fields = {
            name: Boolean(validateName(lead.name)),
            email: Boolean(validateEmail(lead.email)),
            phone: Boolean(validatePhone(lead.phone)),
            company: Boolean(validateCompany(lead.company))
        };

        const rawConfidence = calculateLeadConfidence(lead);
        const confidence =
            typeof rawConfidence === 'number' && Number.isFinite(rawConfidence)
                ? Math.max(0, Math.min(100, rawConfidence))
                : 0;

        const isValid =
            confidence > 0 &&
            (fields.email || fields.phone || fields.name || fields.company);

        return {
            isValid,
            confidence,
            fields
        };
    } catch {
        return emptyResult;
    }
}

function normalizeLead(lead) {
    const emptyLead = {
        name: '',
        email: '',
        phone: '',
        company: '',
        rawText: ''
    };

    try {
        if (!lead || typeof lead !== 'object' || Array.isArray(lead)) {
            return emptyLead;
        }

        const cleanSpace = (value) =>
            typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

        return {
            name: cleanSpace(lead.name),
            email: typeof lead.email === 'string' ? lead.email.trim().toLowerCase() : '',
            phone: cleanSpace(lead.phone),
            company: cleanSpace(lead.company),
            rawText: typeof lead.rawText === 'string' ? lead.rawText : ''
        };
    } catch {
        return emptyLead;
    }
}

/**
 * Handle execution of OCR pipeline
 */
async function handleRunOcr(payload) {
    try {
        console.log('[OCR Worker] RUN_OCR received — starting inference pipeline');

        if (!detSession || !recSession) {
            if (!payload || !payload.imageData) {
                const placeholderText = '';
                const ocrResult = buildOcrResult([], placeholderText);
                const lead = normalizeLead(extractLeadFromText(placeholderText));
                const validation = buildLeadValidationResult(lead);
                sendStatus('COMPLETE', 'OCR placeholder completed (models not loaded)', {
                    boxes: ocrResult.boxes,
                    text: ocrResult.text,
                    ocrResult,
                    lead,
                    validation
                });
                return;
            }
            throw new Error('Models not initialized. Run INIT first.');
        }

        const { imageData } = payload || {};
        if (!imageData) {
            throw new Error('No image data provided for OCR inference');
        }

        // 0. Condition photographed cards before detection: lift under-exposure,
        // then correct moderate camera skew. Both steps are deterministic and
        // pure; straight, well-lit cards are returned untouched.
        let workingImage = imageData;
        let preprocessing = {
            skewAngle: 0,
            rotationApplied: false,
            contrastNormalized: false
        };

        if (
            self.ClientHubImagePreprocess &&
            typeof self.ClientHubImagePreprocess.preprocessImageData === 'function'
        ) {
            try {
                const conditioned = self.ClientHubImagePreprocess.preprocessImageData(imageData);
                if (conditioned && conditioned.imageData) {
                    workingImage = conditioned.imageData;
                    preprocessing = {
                        skewAngle: conditioned.skewAngle,
                        rotationApplied: conditioned.rotationApplied,
                        contrastNormalized: conditioned.contrastNormalized
                    };
                }
            } catch (error) {
                console.warn('[OCR Worker] Image conditioning skipped:', error && error.message ? error.message : error);
            }
        }

        const { targetWidth, targetHeight } = calculateTargetDimensions(workingImage.width, workingImage.height);

        // 1. Preprocess input image into tensor
        const inputTensor = preprocessImage(workingImage, targetWidth, targetHeight);

        // 2. Run text detection inference session
        const feeds = { [detSession.inputNames[0]]: inputTensor };
        const detOutputs = await detSession.run(feeds);

        // 3. DB post-processing and bounding box extraction
        const outputTensor = detOutputs[detSession.outputNames[0]];
        const dims = outputTensor.dims;
        const detHeight = dims[dims.length - 2];
        const detWidth = dims[dims.length - 1];

        const boxes = postProcessDbOutput(
            outputTensor.data,
            detWidth,
            detHeight,
            workingImage.width,
            workingImage.height,
            {
                thresh: 0.3,
                boxThresh: 0.5,
                unclipRatio: 1.6
            }
        );

        // 4. Text recognition across detected regions
        const lineTexts = [];

        for (const box of boxes) {
            const crop = cropTextRegion(workingImage, box);
            if (!crop || crop.width < 1 || crop.height < 1) {
                continue;
            }

            const recTensor = preprocessForRecognition(crop);
            const { logits, dims: recDims } = await runRecognitionInference(recTensor);
            const classIndices = logitsToClassIndices(logits, recDims);
            const decodedChars = ctcGreedyDecode(classIndices);
            const lineText = charactersToText(decodedChars);

            if (lineText.length > 0) {
                lineTexts.push(lineText);
            }
        }

        const text = lineTexts.join('\n');
        const ocrResult = buildOcrResult(boxes, text);

        // 5. Deterministic lead entity extraction, normalization, and validation
        const lead = normalizeLead(extractLeadFromText(ocrResult.text));
        const validation = buildLeadValidationResult(lead);

        sendStatus(
            'COMPLETE',
            `OCR completed with ${boxes.length} bounding box(es) extracted`,
            {
                boxes: ocrResult.boxes,
                text: ocrResult.text,
                ocrResult,
                lead,
                validation,
                preprocessing
            }
        );

    } catch (error) {
        console.error('[OCR Worker] OCR execution error:', error);
        sendStatus(
            'ERROR',
            error?.message || 'OCR execution failed'
        );
    }
}

self.onmessage = async function (event) {
    try {
        const { type, payload } = event?.data || {};

        switch (type) {
            case 'INIT':
                await handleInit();
                break;
            case 'RUN_OCR':
                await handleRunOcr(payload);
                break;
            default:
                sendStatus('ERROR', `Unsupported message type: ${type}`);
        }
    } catch (error) {
        console.error('[OCR Worker] Error:', error);
        sendStatus('ERROR', error?.message || 'Unknown worker error');
    }
};









