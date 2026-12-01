/**
 * ClientHub
 * Phase 5 Spec - Task 5.2.6 Deterministic Lead Validation Result Tests
 *
 * Executes the real validator/scorer/builder implementation extracted from
 * ocr.worker.js. No mocked validation pipeline.
 *
 * Note: The worker contract is { isValid, confidence, fields } because it is
 * consumed directly by index.html and ocr-review-workflow.js. The generic
 * sketch in docs/TASK-05.2 (section 5.2.6) predates that integration.
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const WORKER_PATH = path.join(__dirname, '..', 'ocr.worker.js');
const REQUIRED_FUNCTIONS = [
    'validateEmail',
    'validatePhone',
    'validateName',
    'validateCompany',
    'calculateLeadConfidence',
    'buildLeadValidationResult'
];

function extractFunctionSource(workerCode, name) {
    const start = workerCode.indexOf(`function ${name}(`);
    if (start === -1) {
        throw new Error(`Could not locate function ${name} in ocr.worker.js`);
    }

    let depth = 0;
    for (let i = workerCode.indexOf('{', start); i < workerCode.length; i += 1) {
        if (workerCode[i] === '{') {
            depth += 1;
        } else if (workerCode[i] === '}') {
            depth -= 1;
            if (depth === 0) {
                return workerCode.slice(start, i + 1);
            }
        }
    }

    throw new Error(`Unbalanced braces while extracting function ${name}`);
}

function buildEvaluatorSource() {
    const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');
    const functions = REQUIRED_FUNCTIONS
        .map((name) => extractFunctionSource(workerCode, name))
        .join('\n\n');

    return `
        ${functions}

        return {
            validateEmail,
            validatePhone,
            validateName,
            validateCompany,
            calculateLeadConfidence,
            buildLeadValidationResult
        };
    `;
}

const EMPTY_RESULT = {
    isValid: false,
    confidence: 0,
    fields: {
        name: false,
        email: false,
        phone: false,
        company: false
    }
};

test.describe('Phase 5 - Task 5.2.6 Deterministic Lead Validation Result', () => {

    test('builds a fully valid result for a complete lead', async ({ page }) => {
        const result = await page.evaluate((source) => {
            const { buildLeadValidationResult } = new Function(source)();

            return buildLeadValidationResult({
                name: 'Rahul Sharma',
                email: 'rahul.sharma@apexglobal.com',
                phone: '+91 98765 43210',
                company: 'Apex Global Solutions Pvt Ltd'
            });
        }, buildEvaluatorSource());

        expect(result).toEqual({
            isValid: true,
            confidence: 100,
            fields: {
                name: true,
                email: true,
                phone: true,
                company: true
            }
        });
    });

    test('reports partial fields with the matching confidence score', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const { buildLeadValidationResult } = new Function(source)();

            return {
                nameAndEmail: buildLeadValidationResult({
                    name: 'Priya Nair',
                    email: 'priya@novatech.io',
                    phone: '',
                    company: ''
                }),
                emailOnly: buildLeadValidationResult({
                    name: '',
                    email: 'priya@novatech.io',
                    phone: '',
                    company: ''
                }),
                nameOnly: buildLeadValidationResult({
                    name: 'Priya Nair',
                    email: '',
                    phone: '',
                    company: ''
                })
            };
        }, buildEvaluatorSource());

        expect(results.nameAndEmail).toEqual({
            isValid: true,
            confidence: 50,
            fields: {
                name: true,
                email: true,
                phone: false,
                company: false
            }
        });
        expect(results.emailOnly.confidence).toBe(25);
        expect(results.emailOnly.isValid).toBe(true);
        expect(results.emailOnly.fields).toEqual({
            name: false,
            email: true,
            phone: false,
            company: false
        });
        expect(results.nameOnly.confidence).toBe(25);
    });

    test('returns the empty result when every field is invalid', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const { buildLeadValidationResult } = new Function(source)();

            return {
                emptyLead: buildLeadValidationResult({}),
                emptyStrings: buildLeadValidationResult({
                    name: '',
                    email: '',
                    phone: '',
                    company: ''
                }),
                invalidValues: buildLeadValidationResult({
                    name: 'A',
                    email: 'not-an-email',
                    phone: '123',
                    company: 'Company'
                }),
                wrongTypes: buildLeadValidationResult({
                    name: {},
                    email: [],
                    phone: 42,
                    company: null
                })
            };
        }, buildEvaluatorSource());

        expect(results.emptyLead).toEqual(EMPTY_RESULT);
        expect(results.emptyStrings).toEqual(EMPTY_RESULT);
        expect(results.invalidValues).toEqual(EMPTY_RESULT);
        expect(results.wrongTypes).toEqual(EMPTY_RESULT);
    });

    test('safely returns the empty result for null, undefined, primitives, and arrays', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const { buildLeadValidationResult } = new Function(source)();

            return {
                nullLead: buildLeadValidationResult(null),
                undefinedLead: buildLeadValidationResult(undefined),
                stringLead: buildLeadValidationResult('invalid'),
                numberLead: buildLeadValidationResult(7),
                arrayLead: buildLeadValidationResult([]),
                arrayWithValues: buildLeadValidationResult(['Rahul Sharma'])
            };
        }, buildEvaluatorSource());

        expect(results.nullLead).toEqual(EMPTY_RESULT);
        expect(results.undefinedLead).toEqual(EMPTY_RESULT);
        expect(results.stringLead).toEqual(EMPTY_RESULT);
        expect(results.numberLead).toEqual(EMPTY_RESULT);
        expect(results.arrayLead).toEqual(EMPTY_RESULT);
        expect(results.arrayWithValues).toEqual(EMPTY_RESULT);
    });

    test('is deterministic and consistent with calculateLeadConfidence', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const { buildLeadValidationResult, calculateLeadConfidence } = new Function(source)();
            const lead = {
                name: 'Meera Nair',
                email: 'meera@nairlogistics.in',
                phone: '+91 98204 77889',
                company: 'Nair Logistics'
            };

            const first = buildLeadValidationResult(lead);
            const second = buildLeadValidationResult(lead);

            return {
                first,
                second,
                confidence: calculateLeadConfidence(lead)
            };
        }, buildEvaluatorSource());

        expect(results.first).toEqual(results.second);
        expect(results.first.confidence).toBe(results.confidence);
        expect(results.first.fields).toEqual({
            name: true,
            email: true,
            phone: true,
            company: true
        });
    });

    test('clamps non-finite or out-of-range confidence values safely', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const builderSource = source;
            const makeBuilder = (confidenceValue) => {
                const validate = (value) => typeof value === 'string' && value.trim().length > 0;
                const stubCalculate = () => confidenceValue;

                const factory = new Function(
                    'validateName',
                    'validateEmail',
                    'validatePhone',
                    'validateCompany',
                    'calculateLeadConfidence',
                    `
                    ${builderSource}
                    return buildLeadValidationResult;
                    `
                );

                return factory(validate, validate, validate, validate, stubCalculate);
            };

            const lead = { name: 'Test Lead' };

            return {
                overMax: makeBuilder(150)(lead),
                negative: makeBuilder(-20)(lead),
                notANumber: makeBuilder(Number.NaN)(lead),
                infinite: makeBuilder(Number.POSITIVE_INFINITY)(lead),
                partialScore: makeBuilder(37.5)(lead)
            };
        }, extractFunctionSource(fs.readFileSync(WORKER_PATH, 'utf8'), 'buildLeadValidationResult'));

        expect(results.overMax.confidence).toBe(100);
        expect(results.negative.confidence).toBe(0);
        expect(results.notANumber.confidence).toBe(0);
        expect(results.infinite.confidence).toBe(0);
        expect(results.partialScore.confidence).toBe(37.5);

        expect(results.overMax.isValid).toBe(true);
        expect(results.negative.isValid).toBe(false);
        expect(results.notANumber.isValid).toBe(false);
        expect(results.infinite.isValid).toBe(false);
    });

});
