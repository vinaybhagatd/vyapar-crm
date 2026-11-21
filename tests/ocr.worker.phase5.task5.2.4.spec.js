/**
 * ClientHub
 * Phase 5 Task 5.2.4
 * Company Validation Tests
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('Phase 5 Task 5.2.4 - validateCompany', () => {

    function extractValidateCompany(workerCode) {

        const match = workerCode.match(
            /function validateCompany[\s\S]*?\n}/
        );

        expect(match).not.toBeNull();

        return match[0];
    }

    test('validateCompany exists', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        expect(workerCode).toContain(
            'function validateCompany'
        );
    });

    test('valid company returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
                    'Acme Global Innovations'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('company with ampersand returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
                    'Sharma Retail & Logistics'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('company with hyphen returns true', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
                    'Apex-Tech Solutions'
                );

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('generic label Company returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
                    'Company'
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('generic label Business returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
                    'Business'
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('numeric-only value returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
                    '123456789'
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
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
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
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
                    undefined
                );

            },
            helperSource
        );

        expect(result).toBe(false);
    });

    test('non-string value returns false', async ({ page }) => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                const validateCompany =
                    new Function(`
                        ${source}
                        return validateCompany;
                    `)();

                return validateCompany(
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
            extractValidateCompany(workerCode);

        const result = await page.evaluate(
            (source) => {

                try {

                    const validateCompany =
                        new Function(`
                            ${source}
                            return validateCompany;
                        `)();

                    validateCompany(null);
                    validateCompany(undefined);
                    validateCompany({});
                    validateCompany([]);
                    validateCompany(123);

                    return true;

                } catch {

                    return false;
                }

            },
            helperSource
        );

        expect(result).toBe(true);
    });

    test('does not implement confidence scoring', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        expect(helperSource)
            .not.toContain('confidence');

        expect(helperSource)
            .not.toContain('score');
    });

    test('does not implement buildLeadValidationResult', () => {

        const workerCode = fs.readFileSync(
            path.join(process.cwd(), 'ocr.worker.js'),
            'utf8'
        );

        const helperSource =
            extractValidateCompany(workerCode);

        expect(helperSource)
            .not.toContain('buildLeadValidationResult');
    });
});