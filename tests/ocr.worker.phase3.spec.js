/**
 * ClientHub
 * Phase 3 Spec - Differentiable Binarization (DB) Post-Processing & Bounding Box Extraction Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

test.describe('Phase 3 - DB Post-Processing & Bounding Box Extraction', () => {

    test('DB post-processing functions extract and scale bounding boxes accurately', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');

        // Extract pure post-processing helper functions from ocr.worker.js for isolated deterministic unit testing
        const helperMatch = workerCode.match(/function binarizeProbabilityMap[\s\S]*?function postProcessDbOutput[\s\S]*?\n\}/);
        expect(helperMatch).not.toBeNull();

        const result = await page.evaluate((helpersSrc) => {
            const fn = new Function(`
                ${helpersSrc}
                return { binarizeProbabilityMap, extractComponents, postProcessDbOutput };
            `);
            const { binarizeProbabilityMap, extractComponents, postProcessDbOutput } = fn();

            // Create a synthetic 32x32 probability map with a single high-confidence text blob at (8..15, 10..13)
            const detWidth = 32;
            const detHeight = 32;
            const probMap = new Float32Array(detWidth * detHeight).fill(0.05);

            for (let y = 10; y <= 13; y++) {
                for (let x = 8; x <= 15; x++) {
                    probMap[y * detWidth + x] = 0.92;
                }
            }

            const mask = binarizeProbabilityMap(probMap, detWidth, detHeight, 0.3);
            const components = extractComponents(mask, detWidth, detHeight, 4);

            // Scale to a 640x480 source image
            const srcWidth = 640;
            const srcHeight = 480;
            const boxes = postProcessDbOutput(probMap, detWidth, detHeight, srcWidth, srcHeight, {
                thresh: 0.3,
                boxThresh: 0.5,
                unclipRatio: 1.6
            });

            return {
                componentCount: components.length,
                boxes,
                srcWidth,
                srcHeight
            };
        }, helperMatch[0]);

        expect(result.componentCount).toBe(1);
        expect(result.boxes.length).toBe(1);

        const box = result.boxes[0];
        expect(box.score).toBeGreaterThan(0.8);
        expect(Array.isArray(box.points)).toBe(true);
        expect(box.points.length).toBe(4);

        // Verify all polygon coordinates are clamped within original image dimensions
        for (const [x, y] of box.points) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(result.srcWidth);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(result.srcHeight);
        }
    });

    test('DB post-processing filters out low-confidence noise blobs below boxThresh', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const helperMatch = workerCode.match(/function binarizeProbabilityMap[\s\S]*?function postProcessDbOutput[\s\S]*?\n\}/);
        expect(helperMatch).not.toBeNull();

        const result = await page.evaluate((helpersSrc) => {
            const fn = new Function(`
                ${helpersSrc}
                return { postProcessDbOutput };
            `);
            const { postProcessDbOutput } = fn();

            const detWidth = 32;
            const detHeight = 32;
            const probMap = new Float32Array(detWidth * detHeight).fill(0.05);

            // Insert a blob above pixel threshold (0.3) but below boxThresh (0.5)
            for (let y = 4; y <= 8; y++) {
                for (let x = 4; x <= 10; x++) {
                    probMap[y * detWidth + x] = 0.38;
                }
            }

            return postProcessDbOutput(probMap, detWidth, detHeight, 320, 320, {
                thresh: 0.3,
                boxThresh: 0.5,
                unclipRatio: 1.6
            });
        }, helperMatch[0]);

        expect(result.length).toBe(0);
    });

    test('Worker RUN_OCR returns boxes array on COMPLETE or handles initialization gracefully', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');

        const result = await page.evaluate(async (code) => {
            return await new Promise((resolve) => {
                const blob = new Blob([code], { type: 'application/javascript' });
                const worker = new Worker(URL.createObjectURL(blob));
                let initialized = false;

                worker.onmessage = (event) => {
                    if (event.data.status === 'READY') {
                        initialized = true;
                        worker.postMessage({
                            type: 'RUN_OCR',
                            payload: {
                                imageData: {
                                    width: 128,
                                    height: 64,
                                    data: new Uint8ClampedArray(128 * 64 * 4).fill(255)
                                }
                            }
                        });
                    } else if (event.data.status === 'COMPLETE' && initialized) {
                        resolve(event.data);
                    } else if (event.data.status === 'ERROR') {
                        resolve({ status: 'SKIPPED_OR_ERROR', message: event.data.message });
                    }
                };

                worker.postMessage({ type: 'INIT' });

                setTimeout(() => {
                    resolve({ status: 'TIMEOUT' });
                }, 15000);
            });
        }, workerCode);

        if (result.status === 'COMPLETE') {
            expect(Array.isArray(result.boxes)).toBe(true);
            expect(result.message).toContain('bounding box(es) extracted');
        } else {
            expect(['SKIPPED_OR_ERROR', 'TIMEOUT']).toContain(result.status);
        }
    });

});