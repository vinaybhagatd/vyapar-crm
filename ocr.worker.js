/**
 * ClientHub
 * OCR Worker - Phase 3: DB Post-Processing & Bounding Box Extraction
 */

/**
 * Load ONNX Runtime Web
 */
importScripts(
    'https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/ort.min.js'
);

/**
 * Configure WASM paths
 */
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/';

console.log('[OCR Worker] Started - Phase 3');

let detSession = null;
let recSession = null;

/**
 * PP-OCRv4 Character Dictionary
 *
 * Task 4.4.1
 *
 * Decoder not implemented yet.
 */
const CHARACTER_DICT = [
    'blank',

    '0','1','2','3','4','5','6','7','8','9',

    'a','b','c','d','e','f','g','h','i','j',
    'k','l','m','n','o','p','q','r','s','t',
    'u','v','w','x','y','z',

    'A','B','C','D','E','F','G','H','I','J',
    'K','L','M','N','O','P','Q','R','S','T',
    'U','V','W','X','Y','Z'
];

/**
 * Return character from PP-OCR dictionary.
 *
 * Task 4.4.1
 */
function getCharacterByIndex(index) {

    try {

        if (
            typeof index !== 'number' ||
            index < 0 ||
            index >= CHARACTER_DICT.length
        ) {
            return null;
        }

        return CHARACTER_DICT[index];

    } catch {

        return null;
    }
}

function getCharacterByIndex(index) {
    if (
        typeof index !== 'number' ||
        index < 0 ||
        index >= CHARACTER_DICT.length
    ) {
        return null;
    }
    return CHARACTER_DICT[index];
}


/**
 * Send status messages to main thread
 */
function sendStatus(status, message = '', extra = {}) {
    self.postMessage({
        status,
        message,
        ...extra
    });
}

/**
 * Handle initialization and loading of ONNX models
 */
async function handleInit() {
    try {
        console.log('[OCR Worker] INIT received — loading models');

        // Load text detection and recognition ONNX models
        detSession = await ort.InferenceSession.create('ch_PP-OCRv4_det_infer.onnx', {
            executionProviders: ['wasm']
        });

        recSession = await ort.InferenceSession.create('ch_PP-OCRv4_rec_infer.onnx', {
            executionProviders: ['wasm']
        });

        sendStatus(
            'READY',
            'Models loaded and sessions created successfully'
        );

    } catch (error) {
        console.error('[OCR Worker] Initialization error:', error);
        sendStatus(
            'ERROR',
            error?.message || 'Model initialization failed'
        );
    }
}

/**
 * Resize dimensions to be multiples of 32 while preserving aspect ratio
 */
function calculateTargetDimensions(width, height, maxSideLen = 960) {
    let ratio = 1.0;
    if (Math.max(height, width) > maxSideLen) {
        if (height > width) {
            ratio = maxSideLen / height;
        } else {
            ratio = maxSideLen / width;
        }
    }

    let targetWidth = Math.round(width * ratio);
    let targetHeight = Math.round(height * ratio);

    // Ensure dimensions are multiples of 32
    targetWidth = Math.round(targetWidth / 32) * 32;
    targetHeight = Math.round(targetHeight / 32) * 32;

    targetWidth = Math.max(32, targetWidth);
    targetHeight = Math.max(32, targetHeight);

    return { targetWidth, targetHeight, ratio };
}

/**
 * Preprocesses raw ImageData into an ort.Tensor for PP-OCRv4 detection
 */
function preprocessImage(imageData, targetWidth, targetHeight) {
    const { data, width: srcWidth, height: srcHeight } = imageData;

    const float32Data = new Float32Array(3 * targetHeight * targetWidth);
    const mean = [0.485, 0.456, 0.406];
    const std = [0.229, 0.224, 0.225];

    for (let h = 0; h < targetHeight; h++) {
        for (let w = 0; w < targetWidth; w++) {
            const srcX = Math.min(Math.floor((w / targetWidth) * srcWidth), srcWidth - 1);
            const srcY = Math.min(Math.floor((h / targetHeight) * srcHeight), srcHeight - 1);
            const srcIdx = (srcY * srcWidth + srcX) * 4;

            const r = data[srcIdx] / 255.0;
            const g = data[srcIdx + 1] / 255.0;
            const b = data[srcIdx + 2] / 255.0;

            const channelSize = targetHeight * targetWidth;
            const rIdx = h * targetWidth + w;
            const gIdx = channelSize + rIdx;
            const bIdx = channelSize * 2 + rIdx;

            float32Data[rIdx] = (r - mean[0]) / std[0];
            float32Data[gIdx] = (g - mean[1]) / std[1];
            float32Data[bIdx] = (b - mean[2]) / std[2];
        }
    }

    return new ort.Tensor('float32', float32Data, [1, 3, targetHeight, targetWidth]);
}

/**
 * Converts a detection probability map into a binary mask (0 or 1).
 */
function binarizeProbabilityMap(probMap, width, height, thresh = 0.3) {
    const mask = new Uint8Array(width * height);
    for (let i = 0; i < mask.length; i++) {
        mask[i] = probMap[i] > thresh ? 1 : 0;
    }
    return mask;
}

/**
 * Extracts connected foreground components from a binary mask.
 */
function extractComponents(mask, width, height, minArea = 9) {
    const visited = new Uint8Array(width * height);
    const components = [];

    // 4-connected neighbors
    const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
    ];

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

/**
 * Computes polygon area using the Shoelace formula.
 */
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

/**
 * Computes polygon perimeter.
 */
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

/**
 * Expands a 4-point polygon outward by `expandDist` pixels around its centroid.
 */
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
        return [
            x + (dx / len) * expandDist,
            y + (dy / len) * expandDist
        ];
    });
}

/**
 * Post-processes DB detection output into scaled polygon bounding boxes.
 */
function postProcessDbOutput(
    probMap,
    detWidth,
    detHeight,
    srcWidth,
    srcHeight,
    options = {}
) {
    const {
        thresh = 0.3,
        boxThresh = 0.5,
        unclipRatio = 1.6,
        minArea = 9
    } = options;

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
            return [
                Math.round(clampedX * scaleX),
                Math.round(clampedY * scaleY)
            ];
        });

        boxes.push({
            points: scaledBox,
            score: Number(score.toFixed(4))
        });
    }

    return boxes;
}


/**
 * Crop a text region from ImageData using a bounding box.
 *
 * Input:
 * - ImageData
 * - Bounding Box returned from postProcessDbOutput()
 *
 * Output:
 * - Cropped ImageData
 */
function cropTextRegion(imageData, box) {

    const sourceWidth = imageData.width;
    const sourceHeight = imageData.height;
    const sourceData = imageData.data;

    const xs = box.points.map(point => point[0]);
    const ys = box.points.map(point => point[1]);

    const minX = Math.max(
        0,
        Math.floor(Math.min(...xs))
    );

    const minY = Math.max(
        0,
        Math.floor(Math.min(...ys))
    );

    const maxX = Math.min(
        sourceWidth,
        Math.ceil(Math.max(...xs))
    );

    const maxY = Math.min(
        sourceHeight,
        Math.ceil(Math.max(...ys))
    );

    const cropWidth = Math.max(1, maxX - minX);
    const cropHeight = Math.max(1, maxY - minY);

    const croppedData = new Uint8ClampedArray(
        cropWidth * cropHeight * 4
    );

    for (let y = 0; y < cropHeight; y++) {

        for (let x = 0; x < cropWidth; x++) {

            const srcX = minX + x;
            const srcY = minY + y;

            const srcIndex =
                (srcY * sourceWidth + srcX) * 4;

            const dstIndex =
                (y * cropWidth + x) * 4;

            croppedData[dstIndex] =
                sourceData[srcIndex];

            croppedData[dstIndex + 1] =
                sourceData[srcIndex + 1];

            croppedData[dstIndex + 2] =
                sourceData[srcIndex + 2];

            croppedData[dstIndex + 3] =
                sourceData[srcIndex + 3];
        }
    }

    return {
        width: cropWidth,
        height: cropHeight,
        data: croppedData
    };
}

/**
 * Convert cropped text image into a PP-OCRv4
 * recognition tensor.
 
  Output shape:
 * [1, 3, 48, 320]
 */
function preprocessForRecognition(croppedImage) {
    const targetWidth = 320;
    const targetHeight = 48;
    const {
        width: srcWidth,
        height: srcHeight,
        data
    } = croppedImage;
    const tensorData =
        new Float32Array(
            3 * targetWidth * targetHeight
        );
    for (let y = 0; y < targetHeight; y++) {
        for (let x = 0; x < targetWidth; x++) {
            const srcX = Math.min(
                Math.floor(
                    (x / targetWidth) * srcWidth
                ),
                srcWidth - 1
            );
            const srcY = Math.min(
                Math.floor(
                    (y / targetHeight) * srcHeight
                ),
                srcHeight - 1
            );
            const srcIndex =
                (srcY * srcWidth + srcX) * 4;
            const r =
                (data[srcIndex] / 255.0 - 0.5) / 0.5;
            const g =
                (data[srcIndex + 1] / 255.0 - 0.5) / 0.5;
            const b =
                (data[srcIndex + 2] / 255.0 - 0.5) / 0.5;
            const pixelIndex =
                y * targetWidth + x;
            const channelSize =
                targetWidth * targetHeight;
            tensorData[pixelIndex] = r;
            tensorData[channelSize + pixelIndex] = g;
            tensorData[channelSize * 2 + pixelIndex] = b;
        }
    }
    return new ort.Tensor(
        'float32',
        tensorData,
        [1, 3, targetHeight, targetWidth]
    );
}


/**
 * Execute recognition inference and return raw logits.
 
  Input:
   - Recognition tensor
 
 * Output:
   - Raw recognition logits
   - Tensor dimensions
 */
async function runRecognitionInference(recognitionTensor) {
    if (!recSession) {
        throw new Error(
            'Recognition model is not initialized'
        );
    }
    const feeds = {
        [recSession.inputNames[0]]:
            recognitionTensor
    };
    const outputs =
        await recSession.run(feeds);
    const outputTensor =
        outputs[
            recSession.outputNames[0]
        ];
    return {
        logits: outputTensor.data,
        dims: outputTensor.dims
    };
}

/**
 * Phase 4
 * Task 4.5
 *
 * CTC Greedy Decoder
 *
 * Input:
 * - Array of class indices
 *
 * Output:
 * - Array of decoded characters
 *
 * IMPORTANT:
 * - No text string generation
 * - No OCR output object
 * - No lead extraction
 */
function ctcGreedyDecode(classIndices) {

    if (!Array.isArray(classIndices)) {
        return [];
    }

    const decodedCharacters = [];

    let previousIndex = null;

    for (const currentIndex of classIndices) {

        // Skip blank token
        if (currentIndex === 0) {
            previousIndex = currentIndex;
            continue;
        }

        // Collapse duplicates
        if (currentIndex === previousIndex) {
            continue;
        }

        const character =
            getCharacterByIndex(currentIndex);

        if (character !== null) {
            decodedCharacters.push(character);
        }

        previousIndex = currentIndex;
    }

    return decodedCharacters;
}

/**
 * Phase 4
 * Task 4.6.1
 *
 * Convert decoded character array into text.
 *
 * Input:
 * ['J', 'o', 'h', 'n']
 *
 * Output:
 * "John"
 *
 * Scope:
 * - Character array -> String only
 * - No OCR result object
 * - No lead extraction
 */
function charactersToText(characters) {

    try {

        if (!Array.isArray(characters)) {
            return '';
        }

        if (characters.length === 0) {
            return '';
        }

        return characters.join('');

    } catch {

        return '';
    }
}

/**
 * Phase 4
 * Task 4.6.1
 *
 * Convert decoded character array into text.
 */
function charactersToText(characters) {

    try {

        if (!Array.isArray(characters)) {
            return '';
        }

        if (characters.length === 0) {
            return '';
        }

        return characters.join('');

    } catch {

        return '';
    }
}

/**
 * Phase 4
 * Task 4.6.2
 *
 * Build OCR result object.
 *
 * Input:
 * - boxes
 * - text
 *
 * Output:
 * {
 *   boxes,
 *   text
 * }
 *
 * No COMPLETE response changes yet.
 * No lead extraction.
 */
function buildOcrResult(boxes, text) {

    return {
        boxes: Array.isArray(boxes)
            ? boxes
            : [],

        text: typeof text === 'string'
            ? text
            : ''
    };
}

/**
 * Handle execution of OCR pipeline
 */
async function handleRunOcr(payload) {
    try {
        console.log('[OCR Worker] RUN_OCR received — starting inference pipeline');

        if (!detSession || !recSession) {
            throw new Error('Models not initialized. Run INIT first.');
        }

        const { imageData } = payload || {};
        if (!imageData) {
            throw new Error('No image data provided for OCR inference');
        }

        const { targetWidth, targetHeight } = calculateTargetDimensions(imageData.width, imageData.height);

        // 1. Preprocess input image into tensor
        const inputTensor = preprocessImage(imageData, targetWidth, targetHeight);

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
            imageData.width,
            imageData.height,
            {
                thresh: 0.3,
                boxThresh: 0.5,
                unclipRatio: 1.6
            }
        );

        sendStatus(
            'COMPLETE',
            `OCR detection executed with ${boxes.length} bounding box(es) extracted`,
            { boxes }
        );

    } catch (error) {
        console.error('[OCR Worker] OCR execution error:', error);
        sendStatus(
            'ERROR',
            error?.message || 'OCR execution failed'
        );
    }
}

/**
 * Message Router
 */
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
                sendStatus(
                    'ERROR',
                    `Unsupported message type: ${type}`
                );
        }

    } catch (error) {
        console.error('[OCR Worker] Error:', error);
        sendStatus(
            'ERROR',
            error?.message || 'Unknown worker error'
        );
    }
};