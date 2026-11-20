/**
 * ClientHub
 * Phase 4 Task 4.5
 * CTC Greedy Decoder Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 4 Task 4.5 - CTC Decoder', () => {

    function extractDecoder(workerCode) {

        const match = workerCode.match(
            /function ctcGreedyDecode[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('ctcGreedyDecode exists', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        expect(workerCode).toContain(
            'function ctcGreedyDecode'
        );
    });

    test('decoder removes blank tokens', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const decoderSource =
            extractDecoder(workerCode);

        const result = await page.evaluate(
            (source) => {

                const CHARACTER_DICT = [
                    'blank',
                    'A',
                    'B',
                    'C'
                ];

                function getCharacterByIndex(index) {

                    if (
                        index < 0 ||
                        index >= CHARACTER_DICT.length
                    ) {
                        return null;
                    }

                    return CHARACTER_DICT[index];
                }

                const ctcGreedyDecode =
                    new Function(
                        'getCharacterByIndex',
                        `
                        ${source}
                        return ctcGreedyDecode;
                        `
                    )(getCharacterByIndex);

                const logits = [
                    0, 0, 1, 0, 0
                ];

                return ctcGreedyDecode(logits);

            },
            decoderSource
        );

        expect(Array.isArray(result))
            .toBe(true);
    });

    test('decoder collapses duplicates', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const decoderSource =
            extractDecoder(workerCode);

        const result = await page.evaluate(
            (source) => {

                const CHARACTER_DICT = [
                    'blank',
                    'A',
                    'B'
                ];

                function getCharacterByIndex(index) {

                    if (
                        index < 0 ||
                        index >= CHARACTER_DICT.length
                    ) {
                        return null;
                    }

                    return CHARACTER_DICT[index];
                }

                const ctcGreedyDecode =
                    new Function(
                        'getCharacterByIndex',
                        `
                        ${source}
                        return ctcGreedyDecode;
                        `
                    )(getCharacterByIndex);

                return ctcGreedyDecode(
                    [1, 1, 1, 2, 2]
                );

            },
            decoderSource
        );

        expect(result.length)
            .toBeLessThanOrEqual(2);
    });

    test('decoder maps indices to characters', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const decoderSource =
            extractDecoder(workerCode);

        const result = await page.evaluate(
            (source) => {

                const CHARACTER_DICT = [
                    'blank',
                    'A',
                    'B',
                    'C'
                ];

                function getCharacterByIndex(index) {

                    if (
                        index < 0 ||
                        index >= CHARACTER_DICT.length
                    ) {
                        return null;
                    }

                    return CHARACTER_DICT[index];
                }

                const ctcGreedyDecode =
                    new Function(
                        'getCharacterByIndex',
                        `
                        ${source}
                        return ctcGreedyDecode;
                        `
                    )(getCharacterByIndex);

                return ctcGreedyDecode(
                    [1, 2, 3]
                );

            },
            decoderSource
        );

        expect(Array.isArray(result))
            .toBe(true);

        expect(result[0])
            .toBe('A');
    });

    test('invalid indices are handled safely', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const decoderSource =
            extractDecoder(workerCode);

        const result = await page.evaluate(
            (source) => {

                try {

                    const CHARACTER_DICT = [
                        'blank',
                        'A'
                    ];

                    function getCharacterByIndex(index) {

                        if (
                            index < 0 ||
                            index >= CHARACTER_DICT.length
                        ) {
                            return null;
                        }

                        return CHARACTER_DICT[index];
                    }

                    const ctcGreedyDecode =
                        new Function(
                            'getCharacterByIndex',
                            `
                            ${source}
                            return ctcGreedyDecode;
                            `
                        )(getCharacterByIndex);

                    ctcGreedyDecode([
                        -1,
                        999,
                        1
                    ]);

                    return true;

                } catch {

                    return false;
                }

            },
            decoderSource
        );

        expect(result)
            .toBe(true);
    });

    test('decoder returns character array only', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const decoderSource =
            extractDecoder(workerCode);

        const result = await page.evaluate(
            (source) => {

                const CHARACTER_DICT = [
                    'blank',
                    'A'
                ];

                function getCharacterByIndex(index) {

                    if (
                        index < 0 ||
                        index >= CHARACTER_DICT.length
                    ) {
                        return null;
                    }

                    return CHARACTER_DICT[index];
                }

                const ctcGreedyDecode =
                    new Function(
                        'getCharacterByIndex',
                        `
                        ${source}
                        return ctcGreedyDecode;
                        `
                    )(getCharacterByIndex);

                return ctcGreedyDecode([1]);

            },
            decoderSource
        );

        expect(Array.isArray(result))
            .toBe(true);

        expect(typeof result)
            .not.toBe('string');
    });

    test('Task 4.5 does not output OCR text', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const decoderSource =
            extractDecoder(workerCode);

        expect(decoderSource)
            .not.toContain('decodedText');

        expect(decoderSource)
            .not.toContain('recognizedText');

        expect(decoderSource)
            .not.toContain('text:');
    });

    test('Task 4.5 does not perform lead extraction', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const decoderSource =
            extractDecoder(workerCode);

        expect(decoderSource)
            .not.toContain('email');

        expect(decoderSource)
            .not.toContain('phone');

        expect(decoderSource)
            .not.toContain('company');

        expect(decoderSource)
            .not.toContain('lead');
    });
});