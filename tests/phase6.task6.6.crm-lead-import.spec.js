/**
 * ClientHub
 * Phase 6.6 - Offline JSON Lead Import with Deduplication Merging Tests
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(PROJECT_ROOT, 'crm-lead-schema.js');
const STORE_PATH = path.join(PROJECT_ROOT, 'crm-lead-store.js');
const DEDUP_PATH = path.join(PROJECT_ROOT, 'crm-lead-dedup.js');
const IMPORT_PATH = path.join(PROJECT_ROOT, 'crm-lead-import.js');

function startLocalOriginServer() {
    return new Promise((resolve) => {
        const server = http.createServer((_req, res) => {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('<!DOCTYPE html><html><head><title>CRM Import Test</title></head><body></body></html>');
        });
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
        });
    });
}

test.describe('Phase 6.6 - Offline JSON Lead Import & Deduplication', () => {

    test('imports JSON leads, merges duplicates by email/phone, and reports counts', async ({ page }) => {
        const { server, url } = await startLocalOriginServer();
        const schemaCode = fs.readFileSync(SCHEMA_PATH, 'utf8');
        const storeCode = fs.readFileSync(STORE_PATH, 'utf8');
        const dedupCode = fs.readFileSync(DEDUP_PATH, 'utf8');
        const importCode = fs.readFileSync(IMPORT_PATH, 'utf8');

        try {
            await page.goto(url, { waitUntil: 'load' });

            const result = await page.evaluate(async ({ schemaSrc, storeSrc, dedupSrc, importSrc }) => {
                const win = { indexedDB: window.indexedDB };
                win.ClientHubLeadSchema = new Function('window', `${schemaSrc}\nreturn window.ClientHubLeadSchema;`)(win);
                win.ClientHubLeadStore = new Function('window', `${storeSrc}\nreturn window.ClientHubLeadStore;`)(win);
                win.ClientHubLeadDedup = new Function('window', `${dedupSrc}\nreturn window.ClientHubLeadDedup;`)(win);
                const importer = new Function('window', `${importSrc}\nreturn window.ClientHubLeadImport;`)(win);

                const dbName = `clienthub_import_test_${Date.now()}`;

                await win.ClientHubLeadStore.saveLead(
                    {
                        ID: 'lead_imp_existing',
                        Name: 'Meera Nair',
                        Business: 'Nair Logistics',
                        Phone: '+91 98204 77889',
                        Email: 'meera@nairlogistics.in',
                        City: '',
                        Niche: 'Logistics',
                        Status: 'QUALIFIED',
                        Notes: 'Initial call completed'
                    },
                    { dbName, nowIso: '2026-11-20T12:00:00.000Z' }
                );

                const jsonPayload = JSON.stringify([
                    {
                        Name: 'Meera Nair',
                        Business: 'Nair Logistics',
                        Phone: '+91 98204 77889',
                        Email: 'MEERA@NAIRLOGISTICS.IN',
                        City: 'Thane',
                        Status: 'NEW',
                        Notes: 'Imported duplicate card'
                    },
                    {
                        Name: 'Devika Patwardhan',
                        Business: 'Patwardhan Foods',
                        Phone: '+91 98207 22334',
                        Email: 'devika@patwardhanfoods.in',
                        City: 'Mumbai',
                        Niche: 'FMCG',
                        Status: 'NEW'
                    }
                ]);

                const summary = await importer.importLeadsFromJson(jsonPayload, {
                    dbName,
                    nowIso: '2026-11-22T17:15:00.000Z'
                });
                const allLeads = await win.ClientHubLeadStore.listLeads({ dbName });
                const mergedLead = await win.ClientHubLeadStore.getLeadById('lead_imp_existing', { dbName });

                return { summary, totalStored: allLeads.length, mergedLead };
            }, {
                schemaSrc: schemaCode,
                storeSrc: storeCode,
                dedupSrc: dedupCode,
                importSrc: importCode
            });

            expect(result.summary.totalParsed).toBe(2);
            expect(result.summary.importedCount).toBe(2);
            expect(result.summary.createdCount).toBe(1);
            expect(result.summary.mergedCount).toBe(1);
            expect(result.totalStored).toBe(2);
            expect(result.mergedLead.City).toBe('Thane');
            expect(result.mergedLead.Status).toBe('QUALIFIED');
            expect(result.mergedLead.Notes).toContain('Initial call completed');
            expect(result.mergedLead.Notes).toContain('Imported duplicate card');

            const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
            if (fs.existsSync(workerPath)) {
                const workerCode = fs.readFileSync(workerPath, 'utf8');
                expect(workerCode).not.toContain('localStorage');
                expect(workerCode).not.toContain('indexedDB');
                expect(workerCode).not.toContain('fetch(');
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

});
