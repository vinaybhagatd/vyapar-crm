/**
 * ClientHub
 * Phase 5 Spec - Task 5.2.7 / Phase 5.3 Lead Normalization & Worker/UI Payload Integration Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

test.describe('Phase 5 - Task 5.2.7 Lead Normalization & Worker/UI Payload Integration', () => {

    function loadNormalizeLead(workerCode) {
        const match = workerCode.match(/function normalizeLead[\s\S]*?\n\}/);
        if (!match) {
            throw new Error('Could not locate normalizeLead in ocr.worker.js');
        }
        return match[0];
    }

    test('normalizeLead trims, collapses whitespace, lowercases email, and preserves rawText', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const normSrc = loadNormalizeLead(workerCode);

        const normalized = await page.evaluate((src) => {
            const fn = new Function(`${src}\nreturn normalizeLead;`);
            const normalizeLead = fn();

            return normalizeLead({
                name: '  Rahul   Sharma  ',
                email: '  Rahul.Sharma@ApexGlobal.COM ',
                phone: '  +91   98765   43210  ',
                company: '  Apex   Global   Solutions  ',
                rawText: 'Rahul   Sharma\nRahul.Sharma@ApexGlobal.COM'
            });
        }, normSrc);

        expect(normalized).toEqual({
            name: 'Rahul Sharma',
            email: 'rahul.sharma@apexglobal.com',
            phone: '+91 98765 43210',
            company: 'Apex Global Solutions',
            rawText: 'Rahul   Sharma\nRahul.Sharma@ApexGlobal.COM'
        });
    });

    test('normalizeLead safely returns empty fields for null, undefined, primitives, and arrays', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const normSrc = loadNormalizeLead(workerCode);

        const results = await page.evaluate((src) => {
            const fn = new Function(`${src}\nreturn normalizeLead;`);
            const normalizeLead = fn();

            return [
                normalizeLead(null),
                normalizeLead(undefined),
                normalizeLead('invalid'),
                normalizeLead(42),
                normalizeLead([])
            ];
        }, normSrc);

        const emptyLead = {
            name: '',
            email: '',
            phone: '',
            company: '',
            rawText: ''
        };

        for (const item of results) {
            expect(item).toEqual(emptyLead);
        }
    });

    test('ocr.worker.js integrates normalizeLead and validation in COMPLETE payload without side effects', async () => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');

        expect(workerCode).toContain('function normalizeLead(lead)');
        expect(workerCode).toContain('const lead = normalizeLead(extractLeadFromText(ocrResult.text));');
        expect(workerCode).toContain('const validation = buildLeadValidationResult(lead);');
        expect(workerCode).toMatch(/sendStatus\(\s*'COMPLETE'[\s\S]*?boxes:\s*ocrResult\.boxes[\s\S]*?text:\s*ocrResult\.text[\s\S]*?ocrResult[\s\S]*?lead[\s\S]*?validation/);

        expect(workerCode).not.toContain('localStorage');
        expect(workerCode).not.toContain('indexedDB');
        expect(workerCode).not.toContain('fetch(');
    });

});