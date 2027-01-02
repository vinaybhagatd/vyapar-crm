/**
 * ClientHub
 * Phase 5 Spec - Task 5.2.7 Deterministic Lead Normalization & COMPLETE Payload
 *
 * Executes the real normalizeLead() plus the validation pipeline extracted
 * from ocr.worker.js. Also asserts the worker's COMPLETE contract.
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
    'buildLeadValidationResult',
    'normalizeLead'
];

const EMPTY_LEAD = {
    name: '',
    email: '',
    phone: '',
    company: '',
    rawText: ''
};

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
            buildLeadValidationResult,
            normalizeLead
        };
    `;
}

test.describe('Phase 5 - Task 5.2.7 Deterministic Lead Normalization', () => {

    test('trims and collapses whitespace in text fields while preserving rawText', async ({ page }) => {
        const result = await page.evaluate((source) => {
            const { normalizeLead } = new Function(source)();

            return normalizeLead({
                name: '  Meera    Nair  ',
                email: '  Meera@NairLogistics.IN  ',
                phone: ' +91   98204   77889 ',
                company: '  Nair   Logistics  ',
                rawText: '  Raw OCR text\nwith   spacing  '
            });
        }, buildEvaluatorSource());

        expect(result).toEqual({
            name: 'Meera Nair',
            email: 'meera@nairlogistics.in',
            phone: '+91 98204 77889',
            company: 'Nair Logistics',
            rawText: '  Raw OCR text\nwith   spacing  '
        });
    });

    test('returns the canonical empty lead for invalid or missing input', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const { normalizeLead } = new Function(source)();

            return {
                nullLead: normalizeLead(null),
                undefinedLead: normalizeLead(undefined),
                stringLead: normalizeLead('Meera Nair'),
                numberLead: normalizeLead(42),
                arrayLead: normalizeLead([]),
                arrayWithValues: normalizeLead(['Meera Nair']),
                emptyObject: normalizeLead({})
            };
        }, buildEvaluatorSource());

        expect(results.nullLead).toEqual(EMPTY_LEAD);
        expect(results.undefinedLead).toEqual(EMPTY_LEAD);
        expect(results.stringLead).toEqual(EMPTY_LEAD);
        expect(results.numberLead).toEqual(EMPTY_LEAD);
        expect(results.arrayLead).toEqual(EMPTY_LEAD);
        expect(results.arrayWithValues).toEqual(EMPTY_LEAD);
        expect(results.emptyObject).toEqual(EMPTY_LEAD);
    });

    test('coerces non-string field values to empty strings', async ({ page }) => {
        const result = await page.evaluate((source) => {
            const { normalizeLead } = new Function(source)();

            return normalizeLead({
                name: 12345,
                email: { address: 'meera@nairlogistics.in' },
                phone: ['+91 98204 77889'],
                company: null,
                rawText: 99
            });
        }, buildEvaluatorSource());

        expect(result).toEqual(EMPTY_LEAD);
    });

    test('does not throw on hostile getters and never mutates the input', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const { normalizeLead } = new Function(source)();

            const hostileLead = {};
            Object.defineProperty(hostileLead, 'name', {
                get() {
                    throw new Error('Hostile getter');
                },
                enumerable: true
            });

            const input = {
                name: '  Meera Nair ',
                email: ' MEERA@nairlogistics.in ',
                phone: ' 98204 77889 ',
                company: ' Nair Logistics ',
                rawText: 'raw'
            };
            const normalized = normalizeLead(input);

            return {
                hostile: normalizeLead(hostileLead),
                normalized,
                inputAfter: {
                    name: input.name,
                    email: input.email,
                    phone: input.phone,
                    company: input.company,
                    rawText: input.rawText
                },
                inputKeys: Object.keys(input)
            };
        }, buildEvaluatorSource());

        expect(results.hostile).toEqual(EMPTY_LEAD);
        expect(results.normalized).toEqual({
            name: 'Meera Nair',
            email: 'meera@nairlogistics.in',
            phone: '98204 77889',
            company: 'Nair Logistics',
            rawText: 'raw'
        });
        expect(results.inputAfter).toEqual({
            name: '  Meera Nair ',
            email: ' MEERA@nairlogistics.in ',
            phone: ' 98204 77889 ',
            company: ' Nair Logistics ',
            rawText: 'raw'
        });
        expect(results.inputKeys).toEqual(['name', 'email', 'phone', 'company', 'rawText']);
    });

    test('produces exactly the five-field lead shape deterministically', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const { normalizeLead } = new Function(source)();
            const lead = {
                name: ' Meera Nair ',
                email: 'meera@nairlogistics.in',
                phone: '+91 98204 77889',
                company: 'Nair Logistics',
                rawText: 'Meera Nair',
                id: 'should-be-dropped',
                status: 'NEW'
            };

            return {
                first: normalizeLead(lead),
                second: normalizeLead(lead)
            };
        }, buildEvaluatorSource());

        expect(Object.keys(results.first)).toEqual(['name', 'email', 'phone', 'company', 'rawText']);
        expect(results.first).not.toHaveProperty('id');
        expect(results.first).not.toHaveProperty('status');
        expect(results.first).toEqual(results.second);
    });

    test('normalized leads feed the validation pipeline without losing valid fields', async ({ page }) => {
        const results = await page.evaluate((source) => {
            const { normalizeLead, buildLeadValidationResult } = new Function(source)();

            const normalized = normalizeLead({
                name: '  Meera    Nair ',
                email: '  MEERA@NAIRLOGISTICS.IN ',
                phone: ' +91  98204  77889 ',
                company: ' Nair   Logistics ',
                rawText: 'Meera Nair\nmeera@nairlogistics.in\n+91 98204 77889\nNair Logistics'
            });

            return {
                normalized,
                validation: buildLeadValidationResult(normalized)
            };
        }, buildEvaluatorSource());

        expect(results.validation).toEqual({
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

    test('worker phone extraction treats pipe separators as spacing, not digit 1', () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');
        const regexMatch = workerCode.match(/const PHONE_CANDIDATE_REGEX = ([^;]+);/);
        expect(regexMatch).toBeTruthy();
        const phoneRegex = new Function(`return ${regexMatch[1]};`)();
        const extractPhone = new Function(
            'PHONE_CANDIDATE_REGEX',
            `${extractFunctionSource(workerCode, 'extractPhone')}; return extractPhone;`
        )(phoneRegex);

        expect(extractPhone('WA: 98765|43210')).toBe('98765 43210');
        expect(extractPhone('WA: +91 98204|11223')).toBe('+91 98204 11223');
        expect(extractPhone('WA: 98204 | 11223')).toBe('98204 11223');
        expect(extractPhone('|9820411223|')).toBe('9820411223');

        // OCR may emit the pipe as digit 1 instead of a pipe glyph.
        expect(extractPhone('+91-96501861821')).toBe('+91-9650186182');
        expect(extractPhone('WA: 96501861821')).toBe('9650186182');
        expect(extractPhone('+91-96501861821+918700695618')).toBe('+91-9650186182');
        expect(extractPhone('+91 9650186182')).toBe('+91 9650186182');
    });

    test('worker COMPLETE payloads always carry a normalized lead and validation result', async () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');

        const normalizationCalls = workerCode.match(/normalizeLead\(\s*extractLeadFromText\(/g) || [];
        expect(normalizationCalls.length).toBe(2);

        expect(workerCode).toContain('const lead = normalizeLead(extractLeadFromText(placeholderText));');
        expect(workerCode).toContain('const lead = normalizeLead(extractLeadFromText(ocrResult.text));');
        expect(workerCode).toContain('const validation = buildLeadValidationResult(lead);');

        const completePayloads = workerCode.match(/sendStatus\(\s*'COMPLETE'[\s\S]*?\);/g) || [];
        expect(completePayloads.length).toBe(2);
        for (const payload of completePayloads) {
            expect(payload).toContain('lead,');
            expect(payload).toContain('validation');
        }
    });

});
