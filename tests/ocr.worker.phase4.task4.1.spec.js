/**
 * ClientHub
 * Phase 4
 * Task 4.4.1
 * Character Dictionary Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 4 Task 4.4.1 - Character Dictionary', () => {

    function extractDictionary(workerCode) {

        const match = workerCode.match(
            /const CHARACTER_DICT[\s\S]*?];/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    function extractLookupHelper(workerCode) {

        const match = workerCode.match(
            /function getCharacterByIndex[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('CHARACTER_DICT exists', () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        expect(workerCode).toContain(
            'const CHARACTER_DICT'
        );
    });

    test('CHARACTER_DICT contains entries', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const dictionarySource =
            extractDictionary(workerCode);

        const result = await page.evaluate((source) => {

            const CHARACTER_DICT =
                new Function(`
                    ${source}
                    return CHARACTER_DICT;
                `)();

            return {
                length: CHARACTER_DICT.length
            };

        }, dictionarySource);

        expect(result.length)
            .toBeGreaterThan(0);
    });

    test('getCharacterByIndex exists', () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        expect(workerCode).toContain(
            'function getCharacterByIndex'
        );
    });

    test('valid index returns character', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const dictionarySource =
            extractDictionary(workerCode);

        const helperSource =
            extractLookupHelper(workerCode);

const result = await page.evaluate(
    ({ dictionary, helper }) => {

        const getCharacterByIndex =
            new Function(`
                ${dictionary}
                ${helper}
                return getCharacterByIndex;
            `)();

        return getCharacterByIndex(1);

    },
    {
        dictionary: dictionarySource,
        helper: helperSource
    }
);
        expect(typeof result)
            .toBe('string');
    });

    test('invalid index returns null', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const dictionarySource =
            extractDictionary(workerCode);

        const helperSource =
            extractLookupHelper(workerCode);

        const result = await page.evaluate(
    ({ dictionary, helper }) => {

        const getCharacterByIndex =
            new Function(`
                ${dictionary}
                ${helper}
                return getCharacterByIndex;
            `)();

        return getCharacterByIndex(999999);

    },
    {
        dictionary: dictionarySource,
        helper: helperSource
    }
);
        expect(result).toBeNull();
    });

    test('lookup helper never throws', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const dictionarySource =
            extractDictionary(workerCode);

        const helperSource =
            extractLookupHelper(workerCode);

        const result = await page.evaluate(
    ({ dictionary, helper }) => {

        try {

            const getCharacterByIndex =
                new Function(`
                    ${dictionary}
                    ${helper}
                    return getCharacterByIndex;
                `)();

            getCharacterByIndex(-1);
            getCharacterByIndex(null);
            getCharacterByIndex(undefined);

            return true;

        } catch {

            return false;
        }

    },
    {
        dictionary: dictionarySource,
        helper: helperSource
    }
);

        expect(result).toBe(true);
    });

    test('Task 4.4.1 does not implement decoder', () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        expect(workerCode)
            .not.toContain('ctcGreedyDecode');
    });

    test('Task 4.4.1 does not generate OCR text', () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        expect(workerCode)
            .not.toContain('decodedText');

        expect(workerCode)
            .not.toContain('recognizedText');
    });
});