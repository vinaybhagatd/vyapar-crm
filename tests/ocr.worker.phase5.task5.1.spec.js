/**
 * ClientHub
 * Phase 5 Spec - Task 5.1 Deterministic Lead Entity Extraction Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

test.describe('Phase 5 - Task 5.1 Deterministic Lead Entity Extraction', () => {

    function loadLeadExtractors(workerCode) {
        const match = workerCode.match(/const EMAIL_REGEX =[\s\S]*?function extractLeadFromText[\s\S]*?\n\}/);
        if (!match) {
            throw new Error('Could not locate lead extraction functions in ocr.worker.js');
        }
        return match[0];
    }

    test('extractLeadFromText parses complete business card text accurately', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const extractorsSrc = loadLeadExtractors(workerCode);

        const lead = await page.evaluate((src) => {
            const fn = new Function(`
                ${src}
                return { extractLeadFromText };
            `);
            const { extractLeadFromText } = fn();

            const sampleCard = [
                'Rahul Sharma',
                'Senior Sales Manager',
                'Apex Global Solutions Pvt Ltd',
                '+91 98765 43210',
                'Rahul.Sharma@ApexGlobal.com'
            ].join('\n');

            return extractLeadFromText(sampleCard);
        }, extractorsSrc);

        expect(lead).toEqual({
            name: 'Rahul Sharma',
            email: 'rahul.sharma@apexglobal.com',
            phone: '+91 98765 43210',
            company: 'Apex Global Solutions Pvt Ltd',
            rawText: 'Rahul Sharma\nSenior Sales Manager\nApex Global Solutions Pvt Ltd\n+91 98765 43210\nRahul.Sharma@ApexGlobal.com'
        });
    });

    test('extractLeadFromText supports labeled fields and derives company from corporate email domain', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const extractorsSrc = loadLeadExtractors(workerCode);

        const lead = await page.evaluate((src) => {
            const fn = new Function(`
                ${src}
                return { extractLeadFromText };
            `);
            const { extractLeadFromText } = fn();

            const labeledText = [
                'Name: Priya Nair',
                'Email: priya@novatech-systems.io',
                'Phone: (415) 555-0198'
            ].join('\n');

            return extractLeadFromText(labeledText);
        }, extractorsSrc);

        expect(lead.name).toBe('Priya Nair');
        expect(lead.email).toBe('priya@novatech-systems.io');
        expect(lead.phone).toBe('(415) 555-0198');
        expect(lead.company).toBe('Novatech Systems');
    });

    test('extractLeadFromText does not derive company from generic consumer email domains', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const extractorsSrc = loadLeadExtractors(workerCode);

        const lead = await page.evaluate((src) => {
            const fn = new Function(`
                ${src}
                return { extractLeadFromText };
            `);
            const { extractLeadFromText } = fn();

            return extractLeadFromText('Ananya Verma\nananya.verma@gmail.com\n9820112233');
        }, extractorsSrc);

        expect(lead.name).toBe('Ananya Verma');
        expect(lead.email).toBe('ananya.verma@gmail.com');
        expect(lead.phone).toBe('9820112233');
        expect(lead.company).toBe('');
    });

    test('extractLeadFromText safely handles null, undefined, non-string, and empty inputs', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const extractorsSrc = loadLeadExtractors(workerCode);

        const results = await page.evaluate((src) => {
            const fn = new Function(`
                ${src}
                return { extractLeadFromText };
            `);
            const { extractLeadFromText } = fn();

            return [
                extractLeadFromText(''),
                extractLeadFromText('   \n  '),
                extractLeadFromText(null),
                extractLeadFromText(undefined),
                extractLeadFromText(12345)
            ];
        }, extractorsSrc);

        const expectedEmpty = {
            name: '',
            email: '',
            phone: '',
            company: '',
            rawText: ''
        };

        for (const res of results) {
            expect(res).toEqual(expectedEmpty);
        }
    });

    test('Worker COMPLETE response attaches lead object while preserving boxes, text, and ocrResult', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');

        expect(workerCode).toContain('const lead = extractLeadFromText(ocrResult.text);');
        expect(workerCode).toMatch(/sendStatus\(\s*'COMPLETE'[\s\S]*?boxes:\s*ocrResult\.boxes[\s\S]*?text:\s*ocrResult\.text[\s\S]*?ocrResult[\s\S]*?lead/);

        expect(workerCode).not.toContain('localStorage');
        expect(workerCode).not.toContain('indexedDB');
        expect(workerCode).not.toContain('fetch(');
    });

});