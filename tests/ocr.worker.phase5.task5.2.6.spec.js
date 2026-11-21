/**
 * ClientHub
 * Phase 5 Spec - Task 5.2.6 Deterministic Lead Validation Result Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

test.describe('Phase 5 - Task 5.2.6 Deterministic Lead Validation Result', () => {

    function loadValidationBuilder(workerCode) {
        const match = workerCode.match(/function buildLeadValidationResult[\s\S]*?\n\}/);
        if (!match) {
            throw new Error('Could not locate buildLeadValidationResult in ocr.worker.js');
        }
        return match[0];
    }

    test('buildLeadValidationResult returns valid full result when all lead fields are valid', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const builderSrc = loadValidationBuilder(workerCode);

        const result = await page.evaluate((src) => {
            const validateName = (v) => typeof v === 'string' && v.trim().length >= 2;
            const validateEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
            const validatePhone = (v) => typeof v === 'string' && v.replace(/\D/g, '').length >= 7;
            const validateCompany = (v) => typeof v === 'string' && v.trim().length >= 2;
            const calculateLeadConfidence = (lead) => {
                let score = 0;
                if (validateName(lead.name)) score += 25;
                if (validateEmail(lead.email)) score += 25;
                if (validatePhone(lead.phone)) score += 25;
                if (validateCompany(lead.company)) score += 25;
                return score;
            };

            const fn = new Function(
                'validateName',
                'validateEmail',
                'validatePhone',
                'validateCompany',
                'calculateLeadConfidence',
                `
                ${src}
                return buildLeadValidationResult;
                `
            );
            const buildLeadValidationResult = fn(
                validateName,
                validateEmail,
                validatePhone,
                validateCompany,
                calculateLeadConfidence
            );

            return buildLeadValidationResult({
                name: 'Rahul Sharma',
                email: 'rahul.sharma@apexglobal.com',
                phone: '+91 98765 43210',
                company: 'Apex Global Solutions Pvt Ltd'
            });
        }, builderSrc);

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

    test('buildLeadValidationResult evaluates partial and invalid fields accurately', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const builderSrc = loadValidationBuilder(workerCode);

        const results = await page.evaluate((src) => {
            const validateName = (v) => typeof v === 'string' && v.trim().length >= 2;
            const validateEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
            const validatePhone = (v) => typeof v === 'string' && v.replace(/\D/g, '').length >= 7;
            const validateCompany = (v) => typeof v === 'string' && v.trim().length >= 2;
            const calculateLeadConfidence = (lead) => {
                let score = 0;
                if (validateName(lead.name)) score += 25;
                if (validateEmail(lead.email)) score += 25;
                if (validatePhone(lead.phone)) score += 25;
                if (validateCompany(lead.company)) score += 25;
                return score;
            };

            const fn = new Function(
                'validateName',
                'validateEmail',
                'validatePhone',
                'validateCompany',
                'calculateLeadConfidence',
                `
                ${src}
                return buildLeadValidationResult;
                `
            );
            const buildLeadValidationResult = fn(
                validateName,
                validateEmail,
                validatePhone,
                validateCompany,
                calculateLeadConfidence
            );

            return {
                partial: buildLeadValidationResult({
                    name: 'Priya Nair',
                    email: 'priya@novatech.io',
                    phone: '',
                    company: ''
                }),
                allInvalid: buildLeadValidationResult({
                    name: 'A',
                    email: 'bad-email',
                    phone: '123',
                    company: 'X'
                })
            };
        }, builderSrc);

        expect(results.partial).toEqual({
            isValid: true,
            confidence: 50,
            fields: {
                name: true,
                email: true,
                phone: false,
                company: false
            }
        });

        expect(results.allInvalid).toEqual({
            isValid: false,
            confidence: 0,
            fields: {
                name: false,
                email: false,
                phone: false,
                company: false
            }
        });
    });

    test('buildLeadValidationResult handles null, undefined, non-object, array, and throwing helpers safely', async ({ page }) => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');
        const builderSrc = loadValidationBuilder(workerCode);

        const results = await page.evaluate((src) => {
            const okVal = () => false;
            const okConf = () => 0;
            const throwingVal = () => {
                throw new Error('Validation error');
            };

            const makeBuilder = (vName, vEmail, vPhone, vCompany, confFn) => {
                const fn = new Function(
                    'validateName',
                    'validateEmail',
                    'validatePhone',
                    'validateCompany',
                    'calculateLeadConfidence',
                    `
                    ${src}
                    return buildLeadValidationResult;
                    `
                );
                return fn(vName, vEmail, vPhone, vCompany, confFn);
            };

            const normalBuilder = makeBuilder(okVal, okVal, okVal, okVal, okConf);
            const errorBuilder = makeBuilder(throwingVal, okVal, okVal, okVal, okConf);

            const emptyExpected = {
                isValid: false,
                confidence: 0,
                fields: {
                    name: false,
                    email: false,
                    phone: false,
                    company: false
                }
            };

            return {
                nullRes: normalBuilder(null),
                undefRes: normalBuilder(undefined),
                strRes: normalBuilder('not-an-object'),
                arrRes: normalBuilder([]),
                errRes: errorBuilder({ name: 'Test' }),
                emptyExpected
            };
        }, builderSrc);

        expect(results.nullRes).toEqual(results.emptyExpected);
        expect(results.undefRes).toEqual(results.emptyExpected);
        expect(results.strRes).toEqual(results.emptyExpected);
        expect(results.arrRes).toEqual(results.emptyExpected);
        expect(results.errRes).toEqual(results.emptyExpected);
    });

    test('ocr.worker.js contains buildLeadValidationResult without CRM or network calls', async () => {
        const workerCode = fs.readFileSync(path.join(process.cwd(), 'ocr.worker.js'), 'utf8');

        expect(workerCode).toContain('function buildLeadValidationResult(lead)');
        expect(workerCode).toContain('calculateLeadConfidence(lead)');
        expect(workerCode).not.toContain('localStorage');
        expect(workerCode).not.toContain('indexedDB');
        expect(workerCode).not.toContain('fetch(');
    });

});