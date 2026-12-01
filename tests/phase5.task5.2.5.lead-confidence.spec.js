/**
 * ClientHub
 * Phase 5 Spec - Task 5.2.5 Deterministic Lead Confidence Scoring Tests
 *
 * These tests execute the real validators and calculateLeadConfidence()
 * implementation extracted from ocr.worker.js. No mocked scoring logic.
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
    'calculateLeadConfidence'
];

/**
 * Extract a top-level function source block by balanced braces.
 */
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
            calculateLeadConfidence
        };
    `;
}

test.describe('Phase 5 - Task 5.2.5 Deterministic Lead Confidence Scoring', () => {

    test('returns 100 when name, email, phone, and company are all valid', async ({ page }) => {
        const result = await page.evaluate((source) => {
            const api = new Function(source)();

            const lead = {
                name: 'Rahul Sharma',
                email: 'rahul.sharma@apexglobal.com',
                phone: '+91 98765 43210',
                company: 'Apex Global Solutions Pvt Ltd'
            };

            return {
                name: api.validateName(lead.name),
                email: api.validateEmail(lead.email),
                phone: api.validatePhone(lead.phone),
                company: api.validateCompany(lead.company),
                score: api.calculateLeadConfidence(lead)
            };
        }, buildEvaluatorSource());

        expect(result.name).toBe(true);
        expect(result.email).toBe(true);
        expect(result.phone).toBe(true);
        expect(result.company).toBe(true);
        expect(result.score).toBe(100);
    });

    test('awards 25 points per valid field (25 / 50 / 75 / 100)', async ({ page }) => {
        const evaluatorSource = buildEvaluatorSource();

        const scores = await page.evaluate((source) => {
            const { calculateLeadConfidence } = new Function(source)();

            return {
                onlyName: calculateLeadConfidence({
                    name: 'Priya Nair',
                    email: '',
                    phone: '',
                    company: ''
                }),
                nameAndEmail: calculateLeadConfidence({
                    name: 'Priya Nair',
                    email: 'priya@novatech.io',
                    phone: '',
                    company: ''
                }),
                nameEmailPhone: calculateLeadConfidence({
                    name: 'Priya Nair',
                    email: 'priya@novatech.io',
                    phone: '4155550198',
                    company: ''
                }),
                allFour: calculateLeadConfidence({
                    name: 'Priya Nair',
                    email: 'priya@novatech.io',
                    phone: '4155550198',
                    company: 'NovaTech Labs'
                })
            };
        }, evaluatorSource);

        expect(scores.onlyName).toBe(25);
        expect(scores.nameAndEmail).toBe(50);
        expect(scores.nameEmailPhone).toBe(75);
        expect(scores.allFour).toBe(100);
    });

    test('scores 25 for each field independently', async ({ page }) => {
        const evaluatorSource = buildEvaluatorSource();

        const scores = await page.evaluate((source) => {
            const { calculateLeadConfidence } = new Function(source)();

            return {
                nameOnly: calculateLeadConfidence({ name: 'Meera Nair' }),
                emailOnly: calculateLeadConfidence({ email: 'meera@nairlogistics.in' }),
                phoneOnly: calculateLeadConfidence({ phone: '+91 98204 77889' }),
                companyOnly: calculateLeadConfidence({ company: 'Nair Logistics' })
            };
        }, evaluatorSource);

        expect(scores.nameOnly).toBe(25);
        expect(scores.emailOnly).toBe(25);
        expect(scores.phoneOnly).toBe(25);
        expect(scores.companyOnly).toBe(25);
    });

    test('returns 0 when every field is empty or invalid', async ({ page }) => {
        const evaluatorSource = buildEvaluatorSource();

        const scores = await page.evaluate((source) => {
            const { calculateLeadConfidence } = new Function(source)();

            return {
                emptyObject: calculateLeadConfidence({}),
                emptyStrings: calculateLeadConfidence({
                    name: '',
                    email: '',
                    phone: '',
                    company: ''
                }),
                invalidValues: calculateLeadConfidence({
                    name: 'A',
                    email: 'not-an-email',
                    phone: '123',
                    company: 'Company'
                })
            };
        }, evaluatorSource);

        expect(scores.emptyObject).toBe(0);
        expect(scores.emptyStrings).toBe(0);
        expect(scores.invalidValues).toBe(0);
    });

    test('safely returns 0 for null, undefined, primitives, and arrays', async ({ page }) => {
        const evaluatorSource = buildEvaluatorSource();

        const results = await page.evaluate((source) => {
            const { calculateLeadConfidence } = new Function(source)();

            return {
                nullLead: calculateLeadConfidence(null),
                undefinedLead: calculateLeadConfidence(undefined),
                stringLead: calculateLeadConfidence('invalid'),
                numberLead: calculateLeadConfidence(42),
                booleanLead: calculateLeadConfidence(true),
                arrayLead: calculateLeadConfidence([]),
                arrayWithValues: calculateLeadConfidence(['Rahul Sharma'])
            };
        }, evaluatorSource);

        expect(results.nullLead).toBe(0);
        expect(results.undefinedLead).toBe(0);
        expect(results.stringLead).toBe(0);
        expect(results.numberLead).toBe(0);
        expect(results.booleanLead).toBe(0);
        expect(results.arrayLead).toBe(0);
        expect(results.arrayWithValues).toBe(0);
    });

    test('always returns a bounded multiple of 25', async ({ page }) => {
        const evaluatorSource = buildEvaluatorSource();

        const scores = await page.evaluate((source) => {
            const { calculateLeadConfidence } = new Function(source)();

            const leads = [
                {},
                null,
                { name: 'Rahul Sharma' },
                { name: 'Rahul Sharma', email: 'rahul@apex.com' },
                { name: 'Rahul Sharma', email: 'rahul@apex.com', phone: '9876543210' },
                { name: 'Rahul Sharma', email: 'rahul@apex.com', phone: '9876543210', company: 'Apex' }
            ];

            return leads.map((lead) => calculateLeadConfidence(lead));
        }, evaluatorSource);

        for (const score of scores) {
            expect(Number.isInteger(score)).toBe(true);
            expect(score).toBeGreaterThanOrEqual(0);
            expect(score).toBeLessThanOrEqual(100);
            expect(score % 25).toBe(0);
        }
    });

    test('ocr.worker.js keeps confidence scoring pure and worker-safe', async () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');

        expect(workerCode).toContain('function calculateLeadConfidence(lead)');
        expect(workerCode).not.toContain('localStorage');
        expect(workerCode).not.toContain('indexedDB');
        expect(workerCode).not.toContain('fetch(');
    });

});
