/**
 * ClientHub
 * Phase 5 Spec - Task 5.2.5 Deterministic Lead Confidence Scoring Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

test.describe('Phase 5 - Task 5.2.5 Deterministic Lead Confidence Scoring', () => {

    function loadConfidenceHelpers(workerCode) {
        const match = workerCode.match(/function calculateLeadConfidence[\s\S]*?\n\}/);
        if (!match) {
            throw new Error('Could not locate calculateLeadConfidence in ocr.worker.js');
        }
        return match[0];
    }

    test('calculateLeadConfidence returns 100 when name, email, phone, and company are all valid', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const confidenceSrc = loadConfidenceHelpers(workerCode);

        const score = await page.evaluate((src) => {
            const validateName = (v) => typeof v === 'string' && v.trim().length >= 2;
            const validateEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
            const validatePhone = (v) => typeof v === 'string' && v.replace(/\D/g, '').length >= 7;
            const validateCompany = (v) => typeof v === 'string' && v.trim().length >= 2;

            const fn = new Function(
                'validateName',
                'validateEmail',
                'validatePhone',
                'validateCompany',
                `
                ${src}
                return calculateLeadConfidence;
                `
            );
            const calculateLeadConfidence = fn(
                validateName,
                validateEmail,
                validatePhone,
                validateCompany
            );

            return calculateLeadConfidence({
                name: 'Rahul Sharma',
                email: 'rahul.sharma@apexglobal.com',
                phone: '+91 98765 43210',
                company: 'Apex Global Solutions Pvt Ltd'
            });
        }, confidenceSrc);

        expect(score).toBe(100);
    });

    test('calculateLeadConfidence awards 25 points per valid field deterministically', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const confidenceSrc = loadConfidenceHelpers(workerCode);

        const scores = await page.evaluate((src) => {
            const validateName = (v) => typeof v === 'string' && v.trim().length >= 2;
            const validateEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
            const validatePhone = (v) => typeof v === 'string' && v.replace(/\D/g, '').length >= 7;
            const validateCompany = (v) => typeof v === 'string' && v.trim().length >= 2;

            const fn = new Function(
                'validateName',
                'validateEmail',
                'validatePhone',
                'validateCompany',
                `
                ${src}
                return calculateLeadConfidence;
                `
            );
            const calculateLeadConfidence = fn(
                validateName,
                validateEmail,
                validatePhone,
                validateCompany
            );

            return {
                onlyName: calculateLeadConfidence({ name: 'Priya Nair', email: '', phone: '', company: '' }),
                nameAndEmail: calculateLeadConfidence({ name: 'Priya Nair', email: 'priya@novatech.io', phone: '', company: '' }),
                threeFields: calculateLeadConfidence({ name: 'Priya Nair', email: 'priya@novatech.io', phone: '4155550198', company: '' }),
                invalidFields: calculateLeadConfidence({ name: 'A', email: 'not-an-email', phone: '123', company: 'X' })
            };
        }, confidenceSrc);

        expect(scores.onlyName).toBe(25);
        expect(scores.nameAndEmail).toBe(50);
        expect(scores.threeFields).toBe(75);
        expect(scores.invalidFields).toBe(0);
    });

    test('calculateLeadConfidence safely returns 0 on null, undefined, non-object, or throwing validators', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const confidenceSrc = loadConfidenceHelpers(workerCode);

        const results = await page.evaluate((src) => {
            const strictValidator = (v) => typeof v === 'string' && v.trim().length > 0;
            const throwingValidator = () => {
                throw new Error('Validator boom');
            };

            const makeRunner = (vName, vEmail, vPhone, vCompany) => {
                const fn = new Function(
                    'validateName',
                    'validateEmail',
                    'validatePhone',
                    'validateCompany',
                    `
                    ${src}
                    return calculateLeadConfidence;
                    `
                );
                return fn(vName, vEmail, vPhone, vCompany);
            };

            const standardCalc = makeRunner(strictValidator, strictValidator, strictValidator, strictValidator);
            const errorCalc = makeRunner(throwingValidator, strictValidator, strictValidator, strictValidator);

            return {
                nullLead: standardCalc(null),
                undefinedLead: standardCalc(undefined),
                primitiveLead: standardCalc('invalid'),
                arrayLead: standardCalc([]),
                threwScore: errorCalc({ name: 'Test' })
            };
        }, confidenceSrc);

        expect(results.nullLead).toBe(0);
        expect(results.undefinedLead).toBe(0);
        expect(results.primitiveLead).toBe(0);
        expect(results.arrayLead).toBe(0);
        expect(results.threwScore).toBe(0);
    });

    test('ocr.worker.js contains calculateLeadConfidence and stays pure without CRM or network side effects', async () => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');

        expect(workerCode).toContain('function calculateLeadConfidence(lead)');
        expect(workerCode).toContain('validateName(');
        expect(workerCode).toContain('validateEmail(');
        expect(workerCode).toContain('validatePhone(');
        expect(workerCode).toContain('validateCompany(');
        expect(workerCode).not.toContain('localStorage');
        expect(workerCode).not.toContain('indexedDB');
        expect(workerCode).not.toContain('fetch(');
    });

});