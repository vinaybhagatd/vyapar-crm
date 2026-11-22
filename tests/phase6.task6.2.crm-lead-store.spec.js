/**
 * ClientHub
 * Phase 6.2 - Offline-First CRM Lead Store Tests (IndexedDB Persistence)
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(PROJECT_ROOT, 'crm-lead-schema.js');
const STORE_PATH = path.join(PROJECT_ROOT, 'crm-lead-store.js');

function startLocalOriginServer() {
    return new Promise((resolve) => {
        const server = http.createServer((_req, res) => {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('<!DOCTYPE html><html><head><title>CRM Store Test</title></head><body></body></html>');
        });
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
        });
    });
}

test.describe('Phase 6.2 - Offline-First CRM Lead Storage', () => {

    test('saves, reads, filters, and deletes normalized CRM leads in IndexedDB', async ({ page }) => {
        const { server, url } = await startLocalOriginServer();
        const schemaCode = fs.readFileSync(SCHEMA_PATH, 'utf8');
        const storeCode = fs.readFileSync(STORE_PATH, 'utf8');

        try {
            await page.goto(url, { waitUntil: 'load' });

            const outcome = await page.evaluate(async ({ schemaSrc, storeSrc }) => {
                const win = { indexedDB: window.indexedDB };
                const loadSchema = new Function('window', `${schemaSrc}\nreturn window.ClientHubLeadSchema;`);
                const loadStore = new Function('window', `${storeSrc}\nreturn window.ClientHubLeadStore;`);

                win.ClientHubLeadSchema = loadSchema(win);
                const store = loadStore(win);
                const dbName = `clienthub_test_${Date.now()}`;

                const saved1 = await store.saveLead(
                    {
                        ID: 'lead_test_001',
                        Name: '  Siddharth Joshi  ',
                        Business: 'Joshi Infra',
                        Phone: '+91 98209 11223',
                        Email: 'SIDDHARTH@JOSHIINFRA.IN',
                        City: 'Thane',
                        Niche: 'Construction',
                        Status: 'NEW',
                        FollowUpDate: '2026-11-28'
                    },
                    { dbName, nowIso: '2026-11-22T15:00:00.000Z' }
                );

                await store.saveLead(
                    {
                        ID: 'lead_test_002',
                        Name: 'Priya Iyer',
                        Business: 'Iyer Studio',
                        Phone: '+91 98205 66778',
                        Email: 'priya@iyerstudio.in',
                        City: 'Mumbai',
                        Niche: 'Design',
                        Status: 'FOLLOW_UP',
                        FollowUpDate: '2026-11-29'
                    },
                    { dbName, nowIso: '2026-11-22T15:05:00.000Z' }
                );

                const fetched = await store.getLeadById('lead_test_001', { dbName });
                const allLeads = await store.listLeads({ dbName });
                const followUpLeads = await store.listLeads({ dbName, status: 'FOLLOW_UP' });
                await store.deleteLead('lead_test_001', { dbName });
                const afterDelete = await store.getLeadById('lead_test_001', { dbName });

                return {
                    saved1,
                    fetched,
                    allCount: allLeads.length,
                    followUpCount: followUpLeads.length,
                    afterDelete
                };
            }, { schemaSrc: schemaCode, storeSrc: storeCode });

            expect(outcome.saved1.Name).toBe('Siddharth Joshi');
            expect(outcome.saved1.Email).toBe('siddharth@joshiinfra.in');
            expect(outcome.saved1.Phone).toBe('+919820911223');
            expect(outcome.fetched).not.toBeNull();
            expect(outcome.fetched.Business).toBe('Joshi Infra');
            expect(outcome.allCount).toBe(2);
            expect(outcome.followUpCount).toBe(1);
            expect(outcome.afterDelete).toBeNull();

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