/**
 * ClientHub
 * Phase 4 Task 4.1
 * Text Region Cropping Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 4 Task 4.1 - Text Region Cropping', () => {

    function loadCropFunction(workerCode) {
        const match = workerCode.match(
            /function cropTextRegion[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('cropTextRegion function exists', async () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        expect(workerCode).toContain(
            'function cropTextRegion'
        );
    });

    test('cropTextRegion returns valid cropped image', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const cropSource = loadCropFunction(workerCode);

        const result = await page.evaluate((source) => {

            const cropTextRegion =
                new Function(`
                    ${source}
                    return cropTextRegion;
                `)();

            const width = 100;
            const height = 100;

            const imageData = {
                width,
                height,
                data: new Uint8ClampedArray(
                    width * height * 4
                ).fill(255)
            };

            const box = {
                points: [
                    [20, 20],
                    [60, 20],
                    [60, 50],
                    [20, 50]
                ]
            };

            const cropped =
                cropTextRegion(
                    imageData,
                    box
                );

            return {
                width: cropped.width,
                height: cropped.height,
                pixelCount: cropped.data.length
            };

        }, cropSource);

        expect(result.width).toBeGreaterThan(0);
        expect(result.height).toBeGreaterThan(0);
        expect(result.pixelCount).toBeGreaterThan(0);
    });

    test('crop remains inside image bounds', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const cropSource = loadCropFunction(workerCode);

        const result = await page.evaluate((source) => {

            const cropTextRegion =
                new Function(`
                    ${source}
                    return cropTextRegion;
                `)();

            const imageData = {
                width: 200,
                height: 100,
                data: new Uint8ClampedArray(
                    200 * 100 * 4
                )
            };

            const box = {
                points: [
                    [-20, -20],
                    [250, -20],
                    [250, 120],
                    [-20, 120]
                ]
            };

            const cropped =
                cropTextRegion(
                    imageData,
                    box
                );

            return {
                width: cropped.width,
                height: cropped.height
            };

        }, cropSource);

        expect(result.width).toBeGreaterThan(0);
        expect(result.height).toBeGreaterThan(0);

        expect(result.width)
            .toBeLessThanOrEqual(200);

        expect(result.height)
            .toBeLessThanOrEqual(100);
    });

    test('cropTextRegion is recognition-free', async () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const cropSource = loadCropFunction(workerCode);

        expect(cropSource)
            .not.toContain('recSession');

        expect(cropSource)
            .not.toContain('ctcGreedyDecode');

        expect(cropSource)
            .not.toContain('CHARACTER_DICT');

        expect(cropSource)
            .not.toContain('preprocessForRecognition');

        expect(cropSource)
            .not.toContain('session.run');
    });
});