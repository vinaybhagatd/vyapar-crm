/**
 * ClientHub
 * Phase 5 Spec - Task 5.2.9 "No UI Logic Implemented" Acceptance Tests
 *
 * Proves the OCR worker owns no DOM or UI responsibilities:
 * no document/window access, no querying, rendering, event wiring, or
 * user-facing dialogs. Output is delivered exclusively through postMessage.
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

const DOM_API_PATTERNS = [
    { name: 'document', pattern: /\bdocument\b/ },
    { name: 'window', pattern: /\bwindow\b/ },
    { name: 'querySelector', pattern: /\bquerySelector(All)?\b/ },
    { name: 'getElementById', pattern: /\bgetElementById\b/ },
    { name: 'getElementsByClassName', pattern: /\bgetElementsByClassName\b/ },
    { name: 'getElementsByTagName', pattern: /\bgetElementsByTagName\b/ },
    { name: 'createElement', pattern: /\bcreateElement\b/ },
    { name: 'createTextNode', pattern: /\bcreateTextNode\b/ },
    { name: 'innerHTML', pattern: /\binnerHTML\b/ },
    { name: 'outerHTML', pattern: /\bouterHTML\b/ },
    { name: 'textContent', pattern: /\btextContent\b/ },
    { name: 'innerText', pattern: /\binnerText\b/ },
    { name: 'appendChild', pattern: /\bappendChild\b/ },
    { name: 'removeChild', pattern: /\bremoveChild\b/ },
    { name: 'insertBefore', pattern: /\binsertBefore\b/ },
    { name: 'classList', pattern: /\bclassList\b/ },
    { name: 'getBoundingClientRect', pattern: /\bgetBoundingClientRect\b/ },
    { name: 'getComputedStyle', pattern: /\bgetComputedStyle\b/ },
    { name: 'HTMLElement', pattern: /\bHTMLElement\b/ },
    { name: 'customElements', pattern: /\bcustomElements\b/ },
    { name: 'alert', pattern: /\balert\s*\(/ },
    { name: 'confirm', pattern: /\bconfirm\s*\(/ },
    { name: 'prompt', pattern: /\bprompt\s*\(/ },
    { name: 'requestAnimationFrame', pattern: /\brequestAnimationFrame\b/ }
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

test.describe('Phase 5 - Task 5.2.9 No UI Logic Implemented', () => {

    test('worker source contains no DOM or UI API references', async () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');

        const violations = DOM_API_PATTERNS
            .filter(({ pattern }) => pattern.test(workerCode))
            .map(({ name }) => name);

        expect(violations).toEqual([]);
    });

    test('validation pipeline runs with DOM globals trapped', async ({ page }) => {
        const result = await page.evaluate((source) => {
            const domNames = [
                'document',
                'window',
                'HTMLElement',
                'customElements',
                'getComputedStyle',
                'requestAnimationFrame',
                'alert',
                'confirm',
                'prompt'
            ];
            const accessed = [];
            const sandbox = new Proxy({}, {
                has(target, property) {
                    return domNames.includes(property);
                },
                get(target, property) {
                    if (domNames.includes(property)) {
                        accessed.push(property);
                        throw new Error(`DOM access attempted: ${String(property)}`);
                    }
                    return target[property];
                },
                set(target, property) {
                    accessed.push(String(property));
                    throw new Error(`DOM write attempted: ${String(property)}`);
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
                    name: ' Aarav   Shah ',
                    email: ' AARAV@SHAHVENTURES.IN ',
                    phone: ' +91 90000 11111 ',
                    company: ' Shah   Ventures ',
                    rawText: 'Aarav Shah'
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

    test('worker output and lifecycle stay inside the worker messaging API', async () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');

        expect(workerCode).toContain('self.postMessage');
        expect(workerCode).toContain('self.onmessage');

        // Only the messaging API may be used for lifecycle; no DOM event wiring.
        expect(workerCode).not.toMatch(/\bdocument\s*\.\s*addEventListener\b/);
        expect(workerCode).not.toMatch(/\bwindow\s*\.\s*addEventListener\b/);
        expect(workerCode).not.toMatch(/\bself\s*\.\s*document\b/);

        // Worker imports are limited to ORT, the character dictionary and the
        // Phase 10.5 image-conditioning helpers.
        const importCalls = workerCode.match(/importScripts\s*\(/g) || [];
        expect(importCalls.length).toBe(3);
        expect(workerCode).toContain('ortScriptUrl');
        expect(workerCode).toContain('./ocr-character-dict.js');
        expect(workerCode).toContain('./ocr-image-preprocess.js');
    });

    test('no presentation or styling logic is embedded in the worker', async () => {
        const workerCode = fs.readFileSync(WORKER_PATH, 'utf8');

        expect(workerCode).not.toMatch(/\.style\b/);
        expect(workerCode).not.toMatch(/\bclassName\b/);
        expect(workerCode).not.toMatch(/\btemplate\b/);
        expect(workerCode).not.toMatch(/\bcomponent\b/i);
        expect(workerCode).not.toMatch(/<[a-z][^>]*>/i);
    });

});
