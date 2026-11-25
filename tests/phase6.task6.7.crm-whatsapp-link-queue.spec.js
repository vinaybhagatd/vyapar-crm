/**
 * ClientHub
 * Phase 6.7 - CRM WhatsApp Link & Outreach Queue Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');

test.describe('Phase 6.7 - CRM WhatsApp Link & Outreach Queue', () => {
    test('normalizes numbers, formats templates, builds wa.me URLs, and builds/batches outreach queue items', async ({ page }) => {
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
        await page.addScriptTag({ path: path.join(PROJECT_ROOT, 'crm-whatsapp-link.js') });
        await page.addScriptTag({ path: path.join(PROJECT_ROOT, 'crm-whatsapp-queue.js') });

        const results = await page.evaluate(() => {
            const linkApi = window.ClientHubWhatsAppLink;
            const queueApi = window.ClientHubWhatsAppQueue;

            const normalizedWithCode = linkApi.normalizeWhatsAppPhone('(982) 013-3445', { defaultCountryCode: '91' });
            const normalizedWithoutCode = linkApi.normalizeWhatsAppPhone('(982) 013-3445');
            const normalizedInvalid = linkApi.normalizeWhatsAppPhone('123');

            const sampleLeads = [
                {
                    ID: 'L-1',
                    Name: 'Karan Kulkarni',
                    Business: 'Kulkarni Works',
                    Phone: '9820133445',
                    City: 'Thane',
                    Niche: 'Industrial',
                    Status: 'NEW',
                    FollowUpDate: '2026-11-25'
                },
                {
                    ID: 'L-2',
                    Name: 'Meera Deshmukh',
                    Business: 'Deshmukh Traders',
                    Phone: '+91 98201 99887',
                    City: 'Mumbai',
                    Niche: 'Retail',
                    Status: 'NEW',
                    FollowUpDate: '2026-11-26'
                },
                {
                    ID: 'L-3',
                    Name: 'No Phone Lead',
                    Business: 'Acme',
                    Phone: '',
                    City: 'Thane',
                    Status: 'NEW',
                    FollowUpDate: '2026-11-24'
                }
            ];

            const formattedMessage = linkApi.formatWhatsAppOutreachMessage(sampleLeads[0], {
                template: 'Hi {{Name}} from {{Business}} ({{City}})'
            });

            const directUrl = linkApi.buildWhatsAppChatUrl(sampleLeads[0], {
                defaultCountryCode: '91',
                template: 'Hi {{Name}} from {{Business}}'
            });

            const urlWithoutText = linkApi.buildWhatsAppChatUrl(sampleLeads[0], {
                defaultCountryCode: '91',
                includeText: false
            });

            const missingPhoneUrl = linkApi.buildWhatsAppChatUrl(sampleLeads[2], {
                defaultCountryCode: '91'
            });

            const queue = queueApi.buildOutreachQueueItems(
                sampleLeads,
                { status: 'NEW', dueOnOrBefore: '2026-11-25' },
                { defaultCountryCode: '91', template: 'Hello {{Name}} from {{Business}}' }
            );

            const openedUrls = [];
            const originalOpen = window.open;
            window.open = (targetUrl) => {
                openedUrls.push(targetUrl);
                return null;
            };

            let batchSummary = null;
            try {
                batchSummary = queueApi.batchOpenOutreachQueue(queue.items, { maxBatchSize: 1 });
            } finally {
                window.open = originalOpen;
            }

            return {
                hasLinkApi: Boolean(linkApi),
                hasQueueApi: Boolean(queueApi),
                normalizedWithCode,
                normalizedWithoutCode,
                normalizedInvalid,
                formattedMessage,
                directUrl,
                urlWithoutText,
                missingPhoneUrl,
                queue,
                batchSummary,
                openedUrls
            };
        });

        expect(results.hasLinkApi).toBe(true);
        expect(results.hasQueueApi).toBe(true);

        expect(results.normalizedWithCode).toBe('919820133445');
        expect(results.normalizedWithoutCode).toBe('9820133445');
        expect(results.normalizedInvalid).toBe('');

        expect(results.formattedMessage).toBe('Hi Karan Kulkarni from Kulkarni Works (Thane)');
        expect(results.directUrl).toBe(
            'https://wa.me/919820133445?text=' + encodeURIComponent('Hi Karan Kulkarni from Kulkarni Works')
        );
        expect(results.urlWithoutText).toBe('https://wa.me/919820133445');
        expect(results.missingPhoneUrl).toBeNull();

        expect(results.queue.totalMatched).toBe(2);
        expect(results.queue.eligibleCount).toBe(1);
        expect(results.queue.ineligibleCount).toBe(1);

        expect(results.batchSummary.attempted).toBe(1);
        expect(results.batchSummary.openedCount).toBe(1);
        expect(results.batchSummary.remainingEligible).toBe(0);
        const expectedQueueUrl = 'https://wa.me/919820133445?text=' + encodeURIComponent('Hello Karan Kulkarni from Kulkarni Works');
        expect(results.queue.items[0].url).toBe(expectedQueueUrl);
        expect(results.openedUrls).toEqual([expectedQueueUrl]);
    });
});
