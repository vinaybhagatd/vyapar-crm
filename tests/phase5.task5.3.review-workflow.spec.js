/**
 * ClientHub
 * Phase 5.3 - Validation Summary, Confidence Thresholds & Manual Review Flags
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const WORKFLOW_PATH = path.join(PROJECT_ROOT, 'ocr-review-workflow.js');

test.describe('Phase 5.3 - OCR Review Workflow & Thresholds', () => {

    test('marks high-confidence valid leads as AUTO_READY without manual review', async ({ page }) => {
        const workflowCode = fs.readFileSync(WORKFLOW_PATH, 'utf8');

        const result = await page.evaluate((code) => {
            const win = {};
            const loadApi = new Function('window', `${code}\nreturn window.ClientHubReviewWorkflow;`);
            const api = loadApi(win);
            return api.evaluateReviewWorkflow(
                {
                    isValid: true,
                    confidence: 96,
                    fields: { name: true, email: true, phone: true, company: true }
                },
                {
                    name: 'Meera Nair',
                    email: 'meera@nairlogistics.in',
                    phone: '+919820477889',
                    company: 'Nair Logistics'
                }
            );
        }, workflowCode);

        expect(result.reviewTier).toBe('AUTO_READY');
        expect(result.requiresManualReview).toBe(false);
        expect(result.reasons).toEqual([]);
        expect(result.summaryText).toContain('AUTO_READY');
    });

    test('flags borderline confidence or missing contact anchors for manual review', async ({ page }) => {
        const workflowCode = fs.readFileSync(WORKFLOW_PATH, 'utf8');

        const outcomes = await page.evaluate((code) => {
            const win = {};
            const loadApi = new Function('window', `${code}\nreturn window.ClientHubReviewWorkflow;`);
            const api = loadApi(win);

            const borderline = api.evaluateReviewWorkflow(
                {
                    isValid: true,
                    confidence: 72,
                    fields: { name: true, email: true, phone: false, company: true }
                },
                {
                    name: 'Aarav Shah',
                    email: 'aarav@shahventures.in',
                    phone: '',
                    company: 'Shah Ventures'
                }
            );

            const lowConfidence = api.evaluateReviewWorkflow(
                {
                    isValid: false,
                    confidence: 42,
                    fields: { name: true, email: false, phone: false, company: false }
                },
                {
                    name: 'Unclear Scan',
                    email: 'bad-email',
                    phone: '',
                    company: ''
                }
            );

            return { borderline, lowConfidence };
        }, workflowCode);

        expect(outcomes.borderline.reviewTier).toBe('REVIEW_RECOMMENDED');
        expect(outcomes.borderline.requiresManualReview).toBe(true);
        expect(outcomes.borderline.reasons.length).toBeGreaterThan(0);

        expect(outcomes.lowConfidence.reviewTier).toBe('MANUAL_REQUIRED');
        expect(outcomes.lowConfidence.requiresManualReview).toBe(true);
        expect(outcomes.lowConfidence.failedFields).toContain('email');

        const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
        if (fs.existsSync(workerPath)) {
            const workerCode = fs.readFileSync(workerPath, 'utf8');
            expect(workerCode).not.toContain('localStorage');
            expect(workerCode).not.toContain('indexedDB');
            expect(workerCode).not.toContain('fetch(');
        }
    });

});