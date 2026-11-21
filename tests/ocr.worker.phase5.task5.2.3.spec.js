/**
 * ClientHub
 * Phase 5 Task 5.2.3
 * Name Validation Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 5 Task 5.2.3 - validateName', () => {

    function extractValidateName(workerCode) {

        const match = workerCode.match(
            /function validateName[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('validateName exists', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        expect(workerCode).toContain(
            'function validateName'
        );
    });

    test('full name returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateName =
                    new Function(`
                        ${source}
                        return validateName;
                    `)();

                return validateName(
                    'John Smith'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('single valid name returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateName =
                    new Function(`
                        ${source}
                        return validateName;
                    `)();

                return validateName(
                    'Rahul'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('numeric value returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateName =
                    new Function(`
                        ${source}
                        return validateName;
                    `)();

                return validateName(
                    '123456'
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('generic label Name returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateName =
                    new Function(`
                        ${source}
                        return validateName;
                    `)();

                return validateName(
                    'Name'
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('generic label Company returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateName =
                    new Function(`
                        ${source}
                        return validateName;
                    `)();

                return validateName(
                    'Company'
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('null returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateName =
                    new Function(`
                        ${source}
                        return validateName;
                    `)();

                return validateName(
                    null
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('undefined returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateName =
                    new Function(`
                        ${source}
                        return validateName;
                    `)();

                return validateName(
                    undefined
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('never throws exceptions', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        const result = await page.evaluate(
            (source) => {

                try {

                    const validateName =
                        new Function(`
                            ${source}
                            return validateName;
                        `)();

                    validateName(null);
                    validateName(undefined);
                    validateName({});
                    validateName([]);
                    validateName(123);

                    return true;

                } catch {

                    return false;
                }

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('does not implement validateCompany', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        expect(helperSource)
            .not.toContain('validateCompany');
    });

    test('does not implement confidence scoring', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateName(workerCode);

        expect(helperSource)
            .not.toContain('confidence');

        expect(helperSource)
            .not.toContain('score');
    });
});