/**
 * ClientHub
 * Phase 6.1 - CRM Lead Schema, Normalization & OCR Mapping Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(PROJECT_ROOT, 'crm-lead-schema.js');

test.describe('Phase 6.1 - CRM Lead Schema', () => {

    test('creates a canonical CRM lead record with all 10 required fields and defaults', async ({ page }) => {
        const schemaCode = fs.readFileSync(SCHEMA_PATH, 'utf8');

        const record = await page.evaluate((code) => {
            const fn = new Function('window', `${code}\nreturn window.ClientHubLeadSchema;`);
            const win = {};
            const schema = fn(win);
            return schema.createCrmLeadRecord(
                {
                    Name: '  Ananya   Deshmukh  ',
                    Business: '  Deshmukh Exports  ',
                    Phone: '+91 98201 44556',
                    Email: 'ANANYA@DESHMUKH.IN',
                    City: '  Thane  ',
                    Niche: '  Logistics  ',
                    Notes: 'Met at trade expo',
                    FollowUpDate: '2026-11-26'
                },
                { nowIso: '2026-11-22T14:20:00.000Z' }
            );
        }, schemaCode);

        expect(record).toMatchObject({
            Name: 'Ananya Deshmukh',
            Business: 'Deshmukh Exports',
            Phone: '+919820144556',
            Email: 'ananya@deshmukh.in',
            City: 'Thane',
            Niche: 'Logistics',
            Status: 'NEW',
            Notes: 'Met at trade expo',
            FollowUpDate: '2026-11-26',
            Source: 'MANUAL'
        });
        expect(typeof record.ID).toBe('string');
        expect(record.ID.length).toBeGreaterThan(5);
        expect(record.CreatedAt).toBe('2026-11-22T14:20:00.000Z');
        expect(record.UpdatedAt).toBe('2026-11-22T14:20:00.000Z');
    });

    test('normalizes invalid status values to NEW and maps OCR lead payload into CRM schema', async ({ page }) => {
        const schemaCode = fs.readFileSync(SCHEMA_PATH, 'utf8');

        const mapped = await page.evaluate((code) => {
            const fn = new Function('window', `${code}\nreturn window.ClientHubLeadSchema;`);
            const win = {};
            const schema = fn(win);
            return schema.mapOcrLeadToCrmRecord(
                {
                    name: 'Rohan Kulkarni',
                    company: 'Kulkarni Trade',
                    phone: '+91 98200 55443',
                    email: 'Rohan@KulkarniTrade.in',
                    rawText: 'Rohan Kulkarni\nKulkarni Trade\n+91 98200 55443'
                },
                {
                    validation: { isValid: true, confidence: 94 },
                    extra: {
                        City: 'Mumbai',
                        Niche: 'Wholesale',
                        Status: 'INVALID_STATUS',
                        FollowUpDate: '2026-11-25'
                    }
                },
                { nowIso: '2026-11-22T14:25:00.000Z' }
            );
        }, schemaCode);

        expect(mapped.Name).toBe('Rohan Kulkarni');
        expect(mapped.Business).toBe('Kulkarni Trade');
        expect(mapped.Phone).toBe('+919820055443');
        expect(mapped.Email).toBe('rohan@kulkarnitrade.in');
        expect(mapped.City).toBe('Mumbai');
        expect(mapped.Niche).toBe('Wholesale');
        expect(mapped.Status).toBe('NEW');
        expect(mapped.FollowUpDate).toBe('2026-11-25');
        expect(mapped.Source).toBe('OCR_SCAN');
        expect(mapped.Confidence).toBe(94);
        expect(mapped.Notes).toContain('Rohan Kulkarni');

        const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
        if (fs.existsSync(workerPath)) {
            const workerCode = fs.readFileSync(workerPath, 'utf8');
            expect(workerCode).not.toContain('localStorage');
            expect(workerCode).not.toContain('indexedDB');
            expect(workerCode).not.toContain('fetch(');
        }
    });

});