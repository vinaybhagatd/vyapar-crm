/**
 * ClientHub
 * Phase 5 Spec - Task 5.2.8 "No Lead Storage Implemented" Acceptance Tests
 *
 * Proves the OCR worker and the Task 5.2 validation pipeline are storage-free:
 * no IndexedDB, localStorage, sessionStorage, Cache API, or StorageManager.
 *
 * The runtime check executes the real extracted functions inside a Proxy
 * sandbox so any free-variable lookup of a persistence API is captured.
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

// Exact persistence API identifiers. Free-standing tokens only, so comments
// mentioning storage in prose are not accidentally treated as implementation.
const STORAGE_API_PATTERNS = [
    { name: 'localStorage', pattern: /\blocalStorage\b/ },
    { name: 'sessionStorage', pattern: /\bsessionStorage\b/ },
    { name: 'indexedDB', pattern: /\bindexedDB\b/ },
    { name: 'openDatabase', pattern: /\bopenDatabase\b/ },
    { name: 'IDBDatabase', pattern: /\bIDBDatabase\b/ },
    { name: 'IDBObjectStore', pattern: /\bIDBObjectStore\b/ },
    { name: 'IDBTransaction', pattern: /\bIDBTransaction\b/ },
    { name: 'Cache API', pattern: /\bcaches\s*\./ },
    { name: 'StorageManager', pattern: /\bnavigator\s*\.\s*storage\b/ }
];

const STORAGE_NAMES = [
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'openDatabase',
    'caches',
    'IDBDatabase',
    'IDBObjectStore',
    'IDBTransaction'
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
            buildLeadValidationResult,
            normalizeLead
        };
    `;
}

test.describe('Phase 5 - Task 5.2.8 No Lead Storage Implemented', () => {

    test('worker source contains no persistence API references', async () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');

        const violations = STORAGE_API_PATTERNS
            .filter(({ pattern }) => pattern.test(workerCode))
            .map(({ name }) => name);

        expect(violations).toEqual([]);
    });

    test('validation pipeline never touches storage APIs at runtime', async ({ page }) => {
        const result = await page.evaluate((source) => {
            const storageNames = [
                'localStorage',
                'sessionStorage',
                'indexedDB',
                'openDatabase',
                'caches',
                'IDBDatabase',
                'IDBObjectStore',
                'IDBTransaction'
            ];
            const accessed = [];
            const sandbox = new Proxy({}, {
                has(target, property) {
                    return storageNames.includes(property);
                },
                get(target, property) {
                    if (storageNames.includes(property)) {
                        accessed.push(property);
                        throw new Error(`Storage access attempted: ${String(property)}`);
                    }
                    return target[property];
                },
                set(target, property) {
                    accessed.push(String(property));
                    throw new Error(`Storage write attempted: ${String(property)}`);
                }
            });

            const factory = new Function('sandbox', `
                with (sandbox) {
                    ${source}
                }
            `);

            let pipelineError = null;
            let validation = null;

            try {
                const api = factory(sandbox);

                const normalized = api.normalizeLead({
                    name: ' Meera   Nair ',
                    email: ' MEERA@NAIRLOGISTICS.IN ',
                    phone: ' +91 98204 77889 ',
                    company: ' Nair   Logistics ',
                    rawText: 'Meera Nair'
                });
                validation = api.buildLeadValidationResult(normalized);
            } catch (error) {
                pipelineError = error && error.message ? error.message : String(error);
            }

            return { accessed, pipelineError, validation };
        }, buildEvaluatorSource());

        expect(result.accessed).toEqual([]);
        expect(result.pipelineError).toBeNull();
        expect(result.validation).toEqual({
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

    test('repeated validation stays pure with zero storage accesses', async ({ page }) => {
        const result = await page.evaluate((source) => {
            const storageNames = [
                'localStorage',
                'sessionStorage',
                'indexedDB',
                'openDatabase',
                'caches',
                'IDBDatabase',
                'IDBObjectStore',
                'IDBTransaction'
            ];
            const accessed = [];
            const sandbox = new Proxy({}, {
                has(target, property) {
                    return storageNames.includes(property);
                },
                get(target, property) {
                    if (storageNames.includes(property)) {
                        accessed.push(property);
                        throw new Error(`Storage access attempted: ${String(property)}`);
                    }
                    return target[property];
                },
                set(target, property) {
                    accessed.push(String(property));
                    throw new Error(`Storage write attempted: ${String(property)}`);
                }
            });

            const factory = new Function('sandbox', `
                with (sandbox) {
                    ${source}
                }
            `);
            const api = factory(sandbox);

            const lead = {
                name: 'Rahul Sharma',
                email: 'rahul.sharma@apexglobal.com',
                phone: '+91 98765 43210',
                company: 'Apex Global Solutions Pvt Ltd'
            };

            const scores = [];
            for (let i = 0; i < 100; i += 1) {
                scores.push(api.calculateLeadConfidence(lead));
                api.buildLeadValidationResult(lead);
            }

            return {
                accessed,
                uniqueScores: [...new Set(scores)]
            };
        }, buildEvaluatorSource());

        expect(result.accessed).toEqual([]);
        expect(result.uniqueScores).toEqual([100]);
    });

    test('worker reports through postMessage without persistence side effects', async () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');

        expect(workerCode).toContain('self.postMessage');
        expect(workerCode).toContain("case 'RUN_OCR':");
        expect(workerCode).toContain('buildLeadValidationResult(lead)');

        for (const { name, pattern } of STORAGE_API_PATTERNS) {
            expect(workerCode, `${name} must not appear in ocr.worker.js`).not.toMatch(pattern);
        }
    });

});
