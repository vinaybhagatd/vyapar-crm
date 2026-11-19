/**
 * ClientHub
 * Phase 4 Task 4.3
 * Recognition Inference Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 4 Task 4.3 - Recognition Inference', () => {

    function loadRecognitionHelper(workerCode) {

        const match = workerCode.match(
            /async function runRecognitionInference[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('runRecognitionInference function exists', async () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        expect(workerCode).toContain(
            'async function runRecognitionInference'
        );
    });

    test('throws when recSession is not initialized', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            loadRecognitionHelper(workerCode);

        const result = await page.evaluate(async (source) => {

            const runRecognitionInference =
                new Function(`
                    let recSession = null;

                    ${source}

                    return runRecognitionInference;
                `)();

            try {

                await runRecognitionInference({});

                return {
                    passed: false
                };

            } catch (error) {

                return {
                    passed: true,
                    message: error.message
                };
            }

        }, helperSource);

        expect(result.passed).toBe(true);

        expect(result.message)
            .toContain('Recognition model');
    });

    test('creates inference feeds correctly', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            loadRecognitionHelper(workerCode);

        const result = await page.evaluate(async (source) => {

            let capturedFeeds = null;

            const mockOutput = {
                data: new Float32Array([0.1, 0.8, 0.1]),
                dims: [1, 1, 3]
            };

            const recSession = {
                inputNames: ['images'],
                outputNames: ['output'],

                run: async (feeds) => {

                    capturedFeeds = feeds;

                    return {
                        output: mockOutput
                    };
                }
            };

            const runRecognitionInference =
                new Function(
                    'recSession',
                    `
                    ${source}
                    return runRecognitionInference;
                    `
                )(recSession);

            const recognitionTensor = {
                shape: [1, 3, 48, 320]
            };

            await runRecognitionInference(
                recognitionTensor
            );

            return {
                feedKeys:
                    Object.keys(capturedFeeds)
            };

        }, helperSource);

        expect(result.feedKeys)
            .toContain('images');
    });

    test('returns logits and dims', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            loadRecognitionHelper(workerCode);

        const result = await page.evaluate(async (source) => {

            const mockOutput = {
                data: new Float32Array([
                    0.1,
                    0.2,
                    0.9,
                    0.3
                ]),
                dims: [1, 2, 2]
            };

            const recSession = {
                inputNames: ['images'],
                outputNames: ['output'],

                run: async () => {
                    return {
                        output: mockOutput
                    };
                }
            };

            const runRecognitionInference =
                new Function(
                    'recSession',
                    `
                    ${source}
                    return runRecognitionInference;
                    `
                )(recSession);

            return await runRecognitionInference(
                {}
            );

        }, helperSource);

        expect(
            Array.from(result.dims)
        ).toEqual(
            [1, 2, 2]
        );

        expect(result.logits)
            .toBeDefined();
    });

    test('returns non-empty logits', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            loadRecognitionHelper(workerCode);

        const result = await page.evaluate(async (source) => {

            const mockOutput = {
                data: new Float32Array(
                    100
                ).fill(0.5),

                dims: [1, 25, 4]
            };

            const recSession = {
                inputNames: ['images'],
                outputNames: ['output'],

                run: async () => {
                    return {
                        output: mockOutput
                    };
                }
            };

            const runRecognitionInference =
                new Function(
                    'recSession',
                    `
                    ${source}
                    return runRecognitionInference;
                    `
                )(recSession);

            const result =
                await runRecognitionInference(
                    {}
                );

            return {
                logitsLength:
                    result.logits.length
            };

        }, helperSource);

        expect(result.logitsLength)
            .toBeGreaterThan(0);
    });

    test('does not contain character dictionary', async () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            loadRecognitionHelper(workerCode);

        expect(helperSource)
            .not.toContain(
                'CHARACTER_DICT'
            );
    });

    test('does not contain CTC decoder', async () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            loadRecognitionHelper(workerCode);

        expect(helperSource)
            .not.toContain(
                'ctcGreedyDecode'
            );
    });

    test('does not return text output', async () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            loadRecognitionHelper(workerCode);

        expect(helperSource)
            .not.toContain('decodedText');

        expect(helperSource)
            .not.toContain('recognizedText');

        expect(helperSource)
            .not.toContain('text:');
    });
});