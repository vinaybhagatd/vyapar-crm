/**
 * ClientHub
 * Phase 5 Task 5.2.2
 * Phone Validation Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 5 Task 5.2.2 - validatePhone', () => {

    function extractValidatePhone(workerCode) {

        const match = workerCode.match(
            /function validatePhone[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('validatePhone exists', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        expect(workerCode).toContain(
            'function validatePhone'
        );
    });

    test('valid international phone returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validatePhone =
                    new Function(`
                        ${source}
                        return validatePhone;
                    `)();

                return validatePhone(
                    '+91 98765 43210'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('formatted phone returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validatePhone =
                    new Function(`
                        ${source}
                        return validatePhone;
                    `)();

                return validatePhone(
                    '(555) 123-4567'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('10 digit number returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validatePhone =
                    new Function(`
                        ${source}
                        return validatePhone;
                    `)();

                return validatePhone(
                    '9876543210'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('less than 10 digits returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validatePhone =
                    new Function(`
                        ${source}
                        return validatePhone;
                    `)();

                return validatePhone(
                    '12345'
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('more than 15 digits returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validatePhone =
                    new Function(`
                        ${source}
                        return validatePhone;
                    `)();

                return validatePhone(
                    '1234567890123456'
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
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validatePhone =
                    new Function(`
                        ${source}
                        return validatePhone;
                    `)();

                return validatePhone(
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
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validatePhone =
                    new Function(`
                        ${source}
                        return validatePhone;
                    `)();

                return validatePhone(
                    undefined
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('non-string returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validatePhone =
                    new Function(`
                        ${source}
                        return validatePhone;
                    `)();

                return validatePhone(
                    9876543210
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('function never throws', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        const result = await page.evaluate(
            (source) => {

                try {

                    const validatePhone =
                        new Function(`
                            ${source}
                            return validatePhone;
                        `)();

                    validatePhone(null);
                    validatePhone(undefined);
                    validatePhone({});
                    validatePhone([]);
                    validatePhone(123);

                    return true;

                } catch {

                    return false;
                }

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('does not implement validateName', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        expect(helperSource)
            .not.toContain('validateName');
    });

    test('does not implement confidence scoring', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidatePhone(workerCode);

        expect(helperSource)
            .not.toContain('confidence');

        expect(helperSource)
            .not.toContain('score');
    });
});