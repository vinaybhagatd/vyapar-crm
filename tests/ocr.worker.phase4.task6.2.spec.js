/**
 * ClientHub
 * Phase 4 Task 4.6.2
 * OCR Result Object Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 4 Task 4.6.2 - OCR Result Object', () => {

    function extractBuildOcrResult(workerCode) {

        const match = workerCode.match(
            /function buildOcrResult[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('buildOcrResult exists', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        expect(workerCode).toContain(
            'function buildOcrResult'
        );
    });

    test('returns an object', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        const result = await page.evaluate((source) => {

            const buildOcrResult =
                new Function(`
                    ${source}
                    return buildOcrResult;
                `)();

            return buildOcrResult([], '');

        }, helperSource);

        expect(typeof result).toBe('object');
        expect(result).not.toBeNull();
    });

    test('preserves valid boxes', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        const result = await page.evaluate((source) => {

            const buildOcrResult =
                new Function(`
                    ${source}
                    return buildOcrResult;
                `)();

            const boxes = [
                {
                    points: [
                        [0, 0],
                        [1, 0],
                        [1, 1],
                        [0, 1]
                    ]
                }
            ];

            return buildOcrResult(
                boxes,
                'John Smith'
            );

        }, helperSource);

        expect(Array.isArray(result.boxes))
            .toBe(true);

        expect(result.boxes.length)
            .toBe(1);
    });

    test('preserves valid text', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        const result = await page.evaluate((source) => {

            const buildOcrResult =
                new Function(`
                    ${source}
                    return buildOcrResult;
                `)();

            return buildOcrResult(
                [],
                'John Smith'
            );

        }, helperSource);

        expect(result.text)
            .toBe('John Smith');
    });

    test('invalid boxes become empty array', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        const result = await page.evaluate((source) => {

            const buildOcrResult =
                new Function(`
                    ${source}
                    return buildOcrResult;
                `)();

            return buildOcrResult(
                null,
                'John'
            );

        }, helperSource);

        expect(Array.isArray(result.boxes))
            .toBe(true);

        expect(result.boxes.length)
            .toBe(0);
    });

    test('invalid text becomes empty string', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        const result = await page.evaluate((source) => {

            const buildOcrResult =
                new Function(`
                    ${source}
                    return buildOcrResult;
                `)();

            return buildOcrResult(
                [],
                null
            );

        }, helperSource);

        expect(result.text)
            .toBe('');
    });

    test('never throws exceptions', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        const result = await page.evaluate((source) => {

            try {

                const buildOcrResult =
                    new Function(`
                        ${source}
                        return buildOcrResult;
                    `)();

                buildOcrResult(null, null);
                buildOcrResult(undefined, undefined);
                buildOcrResult({}, {});
                buildOcrResult(123, 456);

                return true;

            } catch {

                return false;
            }

        }, helperSource);

        expect(result).toBe(true);
    });

    test('does not modify COMPLETE response', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        expect(helperSource)
            .not.toContain('COMPLETE');

        expect(helperSource)
            .not.toContain('READY');

        expect(helperSource)
            .not.toContain('ERROR');

        expect(helperSource)
            .not.toContain('sendStatus');
    });

    test('does not perform lead extraction', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        expect(helperSource)
            .not.toContain('email');

        expect(helperSource)
            .not.toContain('phone');

        expect(helperSource)
            .not.toContain('company');

        expect(helperSource)
            .not.toContain('lead');

        expect(helperSource)
            .not.toContain('customer');
    });

    test('contains both boxes and text properties', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractBuildOcrResult(workerCode);

        const result = await page.evaluate((source) => {

            const buildOcrResult =
                new Function(`
                    ${source}
                    return buildOcrResult;
                `)();

            return buildOcrResult(
                [],
                'Sample'
            );

        }, helperSource);

        expect(result)
            .toHaveProperty('boxes');

        expect(result)
            .toHaveProperty('text');
    });
});