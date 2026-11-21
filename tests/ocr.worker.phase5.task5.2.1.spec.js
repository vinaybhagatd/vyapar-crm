/**
 * ClientHub
 * Phase 5 Task 5.2.1
 * Email Validation Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 5 Task 5.2.1 - validateEmail', () => {

    function extractValidateEmail(workerCode) {

        const match = workerCode.match(
            /function validateEmail[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('validateEmail exists', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        expect(workerCode).toContain(
            'function validateEmail'
        );
    });

    test('valid email returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateEmail =
                    new Function(`
                        ${source}
                        return validateEmail;
                    `)();

                return validateEmail(
                    'john.smith@example.com'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('email is normalized correctly', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateEmail =
                    new Function(`
                        ${source}
                        return validateEmail;
                    `)();

                return validateEmail(
                    '  JOHN.SMITH@EXAMPLE.COM  '
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('invalid email returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateEmail =
                    new Function(`
                        ${source}
                        return validateEmail;
                    `)();

                return validateEmail(
                    'not-an-email'
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('missing domain returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateEmail =
                    new Function(`
                        ${source}
                        return validateEmail;
                    `)();

                return validateEmail(
                    'test@'
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('missing local part returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateEmail =
                    new Function(`
                        ${source}
                        return validateEmail;
                    `)();

                return validateEmail(
                    '@example.com'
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
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateEmail =
                    new Function(`
                        ${source}
                        return validateEmail;
                    `)();

                return validateEmail(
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
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateEmail =
                    new Function(`
                        ${source}
                        return validateEmail;
                    `)();

                return validateEmail(
                    undefined
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('non-string input returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateEmail =
                    new Function(`
                        ${source}
                        return validateEmail;
                    `)();

                return validateEmail(
                    12345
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
            extractValidateEmail(workerCode);

        const result = await page.evaluate(
            (source) => {

                try {

                    const validateEmail =
                        new Function(`
                            ${source}
                            return validateEmail;
                        `)();

                    validateEmail(null);
                    validateEmail(undefined);
                    validateEmail({});
                    validateEmail([]);
                    validateEmail(123);

                    return true;

                } catch {

                    return false;
                }

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('does not implement phone validation', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateEmail(workerCode);

        expect(helperSource)
            .not.toContain('validatePhone');
    });

    test('does not implement confidence scoring', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateEmail(workerCode);

        expect(helperSource)
            .not.toContain('confidence');

        expect(helperSource)
            .not.toContain('score');
    });
});