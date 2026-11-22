/**
 * ClientHub
 * Phase 6.3 - Deterministic CRM Lead Deduplication & Merge Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(PROJECT_ROOT, 'crm-lead-schema.js');
const DEDUP_PATH = path.join(PROJECT_ROOT, 'crm-lead-dedup.js');

test.describe('Phase 6.3 - Deterministic Lead Deduplication', () => {

    test('matches duplicates deterministically by email, phone, and name+business', async ({ page }) => {
        const schemaCode = fs.readFileSync(SCHEMA_PATH, 'utf8');
        const dedupCode = fs.readFileSync(DEDUP_PATH, 'utf8');

        const matches = await page.evaluate(({ schemaSrc, dedupSrc }) => {
            const win = {};
            win.ClientHubLeadSchema = new Function('window', `${schemaSrc}\nreturn window.ClientHubLeadSchema;`)(win);
            const dedup = new Function('window', `${dedupSrc}\nreturn window.ClientHubLeadDedup;`)(win);

            const existing = [
                win.ClientHubLeadSchema.createCrmLeadRecord({
                    ID: 'lead_101',
                    Name: 'Neha Joshi',
                    Business: 'Joshi Logistics',
                    Phone: '+91 98201 55667',
                    Email: 'neha@joshilogistics.in',
                    City: 'Thane',
                    Niche: 'Logistics',
                    Status: 'QUALIFIED'
                }),
                win.ClientHubLeadSchema.createCrmLeadRecord({
                    ID: 'lead_102',
                    Name: 'Vikram Sawant',
                    Business: 'Sawant Metals',
                    Phone: '+91 98204 88990',
                    Email: '',
                    City: 'Mumbai',
                    Niche: 'Metals',
                    Status: 'NEW'
                })
            ];

            const byEmail = dedup.findDuplicateLead(
                { Name: 'Neha J.', Email: 'NEHA@JOSHILOGISTICS.IN' },
                existing
            );
            const byPhone = dedup.findDuplicateLead(
                { Name: 'Vikram S.', Phone: '+919820488990' },
                existing
            );
            const byNameBusiness = dedup.findDuplicateLead(
                { Name: '  neha   joshi ', Business: 'JOSHI LOGISTICS' },
                existing
            );
            const distinctLead = dedup.findDuplicateLead(
                { Name: 'Kavita Rane', Business: 'Rane Textiles', Email: 'kavita@ranetextiles.in' },
                existing
            );

            return { byEmail, byPhone, byNameBusiness, distinctLead };
        }, { schemaSrc: schemaCode, dedupSrc: dedupCode });

        expect(matches.byEmail.isDuplicate).toBe(true);
        expect(matches.byEmail.matchReason).toBe('EMAIL');
        expect(matches.byEmail.match.ID).toBe('lead_101');

        expect(matches.byPhone.isDuplicate).toBe(true);
        expect(matches.byPhone.matchReason).toBe('PHONE');
        expect(matches.byPhone.match.ID).toBe('lead_102');

        expect(matches.byNameBusiness.isDuplicate).toBe(true);
        expect(matches.byNameBusiness.matchReason).toBe('NAME_BUSINESS');
        expect(matches.byNameBusiness.match.ID).toBe('lead_101');

        expect(matches.distinctLead.isDuplicate).toBe(false);
        expect(matches.distinctLead.match).toBeNull();
    });

    test('merges duplicate scan while preserving ID, CreatedAt, higher status, and notes', async ({ page }) => {
        const schemaCode = fs.readFileSync(SCHEMA_PATH, 'utf8');
        const dedupCode = fs.readFileSync(DEDUP_PATH, 'utf8');

        const prepared = await page.evaluate(({ schemaSrc, dedupSrc }) => {
            const win = {};
            win.ClientHubLeadSchema = new Function('window', `${schemaSrc}\nreturn window.ClientHubLeadSchema;`)(win);
            const dedup = new Function('window', `${dedupSrc}\nreturn window.ClientHubLeadDedup;`)(win);

            const existing = [
                win.ClientHubLeadSchema.createCrmLeadRecord(
                    {
                        ID: 'lead_existing_9',
                        Name: 'Meera Nair',
                        Business: 'Nair Logistics',
                        Phone: '+91 98204 77889',
                        Email: 'meera@nairlogistics.in',
                        City: '',
                        Niche: 'Supply Chain',
                        Status: 'QUALIFIED',
                        Notes: 'Initial call completed',
                        FollowUpDate: '2026-11-24'
                    },
                    { nowIso: '2026-11-20T10:00:00.000Z' }
                )
            ];

            return dedup.prepareLeadForSave(
                {
                    Name: 'Meera Nair',
                    Business: 'Nair Logistics',
                    Phone: '+91 98204 77889',
                    Email: 'meera@nairlogistics.in',
                    City: 'Thane',
                    Status: 'NEW',
                    Notes: 'Re-scanned card at seminar'
                },
                existing,
                { nowIso: '2026-11-22T16:00:00.000Z' }
            );
        }, { schemaSrc: schemaCode, dedupSrc: dedupCode });

        expect(prepared.isDuplicate).toBe(true);
        expect(prepared.matchReason).toBe('EMAIL');
        expect(prepared.record.ID).toBe('lead_existing_9');
        expect(prepared.record.CreatedAt).toBe('2026-11-20T10:00:00.000Z');
        expect(prepared.record.UpdatedAt).toBe('2026-11-22T16:00:00.000Z');
        expect(prepared.record.City).toBe('Thane');
        expect(prepared.record.Niche).toBe('Supply Chain');
        expect(prepared.record.Status).toBe('QUALIFIED');
        expect(prepared.record.Notes).toContain('Initial call completed');
        expect(prepared.record.Notes).toContain('Re-scanned card at seminar');

        const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
        if (fs.existsSync(workerPath)) {
            const workerCode = fs.readFileSync(workerPath, 'utf8');
            expect(workerCode).not.toContain('localStorage');
            expect(workerCode).not.toContain('indexedDB');
            expect(workerCode).not.toContain('fetch(');
        }
    });

});