/**
 * ClientHub
 * Phase 6.5 - Offline CRM Lead CSV & JSON Export Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(PROJECT_ROOT, 'crm-lead-schema.js');
const EXPORT_PATH = path.join(PROJECT_ROOT, 'crm-lead-export.js');

test.describe('Phase 6.5 - Offline CSV & JSON Lead Export', () => {

    test('serializes leads to valid JSON and escaped CSV without formula injection', async ({ page }) => {
        const schemaCode = fs.readFileSync(SCHEMA_PATH, 'utf8');
        const exportCode = fs.readFileSync(EXPORT_PATH, 'utf8');

        const output = await page.evaluate(({ schemaSrc, exportSrc }) => {
            const win = {};
            win.ClientHubLeadSchema = new Function('window', `${schemaSrc}\nreturn window.ClientHubLeadSchema;`)(win);
            const exporter = new Function('window', `${exportSrc}\nreturn window.ClientHubLeadExport;`)(win);

            const leads = [
                win.ClientHubLeadSchema.createCrmLeadRecord(
                    {
                        ID: 'lead_exp_1',
                        Name: 'Meera Nair',
                        Business: 'Nair, Logistics & Co.',
                        Phone: '+91 98204 77889',
                        Email: 'meera@nairlogistics.in',
                        City: 'Thane',
                        Niche: 'Logistics',
                        Status: 'QUALIFIED',
                        Notes: '=SUM(1,2)\nLine 2',
                        FollowUpDate: '2026-11-25'
                    },
                    { nowIso: '2026-11-22T17:00:00.000Z' }
                )
            ];

            const jsonStr = exporter.serializeLeadsToJson(leads);
            const csvStr = exporter.serializeLeadsToCsv(leads);
            const parsedJson = JSON.parse(jsonStr);

            return { jsonStr, csvStr, parsedJson };
        }, { schemaSrc: schemaCode, exportSrc: exportCode });

        expect(Array.isArray(output.parsedJson)).toBe(true);
        expect(output.parsedJson).toHaveLength(1);
        expect(output.parsedJson[0].Name).toBe('Meera Nair');
        expect(output.parsedJson[0].Business).toBe('Nair, Logistics & Co.');

        const lines = output.csvStr.split('\n');
        expect(lines[0]).toContain('ID,Name,Business,Phone,Email');
        expect(output.csvStr).toContain('"Nair, Logistics & Co."');
        expect(output.csvStr).toContain('"\'=SUM(1,2)\nLine 2"');

        const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
        if (fs.existsSync(workerPath)) {
            const workerCode = fs.readFileSync(workerPath, 'utf8');
            expect(workerCode).not.toContain('localStorage');
            expect(workerCode).not.toContain('indexedDB');
            expect(workerCode).not.toContain('fetch(');
        }
    });

});
