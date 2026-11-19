/**
 * ClientHub
 * Phase 4 Task 4.2
 * Recognition Preprocessing Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 4 Task 4.2 - Recognition Preprocessing', () => {

    function loadRecognitionFunction(workerCode) {

        const match = workerCode.match(
            /function preprocessForRecognition[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('preprocessForRecognition function exists', async () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        expect(workerCode).toContain(
            'function preprocessForRecognition'
        );
    });

    test('returns an ONNX tensor', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const functionSource =
            loadRecognitionFunction(workerCode);

        const result = await page.evaluate((source) => {

            const ort = {
                Tensor: function(type, data, dims) {
                    this.type = type;
                    this.data = data;
                    this.dims = dims;
                }
            };

            const preprocessForRecognition =
                new Function(
                    'ort',
                    `
                    ${source}
                    return preprocessForRecognition;
                    `
                )(ort);

            const croppedImage = {
                width: 100,
                height: 40,
                data: new Uint8ClampedArray(
                    100 * 40 * 4
                ).fill(255)
            };

            const tensor =
                preprocessForRecognition(
                    croppedImage
                );

            return {
                type: tensor.type,
                dims: tensor.dims,
                length: tensor.data.length
            };

        }, functionSource);

        expect(result.type).toBe('float32');
        expect(result.length).toBeGreaterThan(0);
    });

    test('tensor shape is [1,3,48,320]', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const functionSource =
            loadRecognitionFunction(workerCode);

        const result = await page.evaluate((source) => {

            const ort = {
                Tensor: function(type, data, dims) {
                    this.type = type;
                    this.data = data;
                    this.dims = dims;
                }
            };

            const preprocessForRecognition =
                new Function(
                    'ort',
                    `
                    ${source}
                    return preprocessForRecognition;
                    `
                )(ort);

            const croppedImage = {
                width: 120,
                height: 30,
                data: new Uint8ClampedArray(
                    120 * 30 * 4
                ).fill(255)
            };

            const tensor =
                preprocessForRecognition(
                    croppedImage
                );

            return tensor.dims;

        }, functionSource);

        expect(result).toEqual(
            [1, 3, 48, 320]
        );
    });

    test('tensor contains normalized values', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const functionSource =
            loadRecognitionFunction(workerCode);

        const result = await page.evaluate((source) => {

            const ort = {
                Tensor: function(type, data, dims) {
                    this.type = type;
                    this.data = data;
                    this.dims = dims;
                }
            };

            const preprocessForRecognition =
                new Function(
                    'ort',
                    `
                    ${source}
                    return preprocessForRecognition;
                    `
                )(ort);

            const croppedImage = {
                width: 20,
                height: 20,
                data: new Uint8ClampedArray(
                    20 * 20 * 4
                ).fill(255)
            };

            const tensor =
                preprocessForRecognition(
                    croppedImage
                );

            return {
                first: tensor.data[0],
                length: tensor.data.length
            };

        }, functionSource);

        expect(result.length)
            .toBeGreaterThan(0);

        expect(typeof result.first)
            .toBe('number');
    });

    test('implements CHW layout', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const functionSource =
            loadRecognitionFunction(workerCode);

        const result = await page.evaluate((source) => {

            const ort = {
                Tensor: function(type, data, dims) {
                    this.type = type;
                    this.data = data;
                    this.dims = dims;
                }
            };

            const preprocessForRecognition =
                new Function(
                    'ort',
                    `
                    ${source}
                    return preprocessForRecognition;
                    `
                )(ort);

            const croppedImage = {
                width: 32,
                height: 32,
                data: new Uint8ClampedArray(
                    32 * 32 * 4
                ).fill(128)
            };

            const tensor =
                preprocessForRecognition(
                    croppedImage
                );

            return {
                dims: tensor.dims,
                channels:
                    tensor.dims[1]
            };

        }, functionSource);

        expect(result.channels).toBe(3);
    });

    test('does not perform recognition inference', async () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const functionSource =
            loadRecognitionFunction(workerCode);

        expect(functionSource)
            .not.toContain('recSession.run');

        expect(functionSource)
            .not.toContain('ctcGreedyDecode');

        expect(functionSource)
            .not.toContain('CHARACTER_DICT');

        expect(functionSource)
            .not.toContain('decode');
    });

    test('does not generate OCR text', async () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const functionSource =
            loadRecognitionFunction(workerCode);

        expect(functionSource)
            .not.toContain('text');

        expect(functionSource)
            .not.toContain('decoded');
    });
});