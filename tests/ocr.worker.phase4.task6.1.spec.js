/**
 * ClientHub
 * Phase 4 Task 4.6.1
 * charactersToText Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 4 Task 4.6.1 - charactersToText', () => {

    function extractCharactersToText(workerCode) {

        const match = workerCode.match(
            /function charactersToText[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('charactersToText exists', () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        expect(workerCode).toContain(
            'function charactersToText'
        );
    });

    test('converts character array into string', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            extractCharactersToText(workerCode);

        const result = await page.evaluate(
            (source) => {

                const charactersToText =
                    new Function(`
                        ${source}
                        return charactersToText;
                    `)();

                return charactersToText(
                    ['J', 'o', 'h', 'n']
                );

            },
            helperSource
        );

        expect(result).toBe('John');
    });

    test('handles empty array safely', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            extractCharactersToText(workerCode);

        const result = await page.evaluate(
            (source) => {

                const charactersToText =
                    new Function(`
                        ${source}
                        return charactersToText;
                    `)();

                return charactersToText([]);

            },
            helperSource
        );

        expect(result).toBe('');
    });

    test('handles null safely', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            extractCharactersToText(workerCode);

        const result = await page.evaluate(
            (source) => {

                const charactersToText =
                    new Function(`
                        ${source}
                        return charactersToText;
                    `)();

                return charactersToText(null);

            },
            helperSource
        );

        expect(result).toBe('');
    });

    test('handles undefined safely', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            extractCharactersToText(workerCode);

        const result = await page.evaluate(
            (source) => {

                const charactersToText =
                    new Function(`
                        ${source}
                        return charactersToText;
                    `)();

                return charactersToText(undefined);

            },
            helperSource
        );

        expect(result).toBe('');
    });

    test('never throws exceptions', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            extractCharactersToText(workerCode);

        const result = await page.evaluate(
            (source) => {

                try {

                    const charactersToText =
                        new Function(`
                            ${source}
                            return charactersToText;
                        `)();

                    charactersToText(null);
                    charactersToText(undefined);
                    charactersToText({});
                    charactersToText(123);

                    return true;

                } catch {

                    return false;
                }

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('does not create OCR output object', () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            extractCharactersToText(workerCode);

        expect(helperSource)
            .not.toContain('boxes');

        expect(helperSource)
            .not.toContain('status');

        expect(helperSource)
            .not.toContain('COMPLETE');
    });

    test('does not perform lead extraction', () => {

        const workerCode = fs.readFileSync(
            path.join(
                process.cwd(),
                'ocr.worker.js'
            ),
            'utf8'
        );

        const helperSource =
            extractCharactersToText(workerCode);

        expect(helperSource)
            .not.toContain('email');

        expect(helperSource)
            .not.toContain('phone');

        expect(helperSource)
            .not.toContain('company');

        expect(helperSource)
            .not.toContain('lead');
    });
});