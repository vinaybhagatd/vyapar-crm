/**
 * ClientHub
 * Phase 13.1 - Labelled corpus and accuracy gate
 *
 * The only test in the suite that measures recognition quality on real
 * photographs. Every other OCR test either draws its own card or checks that
 * the pipeline is wired. This one compares the worker's lead against ground
 * truth a human read off each card, and fails when the measured card-level
 * pass rate falls below the recorded floor.
 *
 * See docs/TASK-13.1-OCR-CORPUS-GATE.md and tests/corpus/labels.json.
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const {
    loadCorpus,
    evaluateCard,
    summarise,
    matchesName,
    matchesPhone,
    matchesEmail,
    matchesCompany,
    startStaticServer,
    startOcrSession
} = require('./support/ocr-corpus');

const corpus = loadCorpus();

test.describe('Phase 13.1 - OCR corpus and accuracy gate', () => {

    test('the corpus is complete, labelled and made of real photographs', () => {
        expect(corpus.cards.length).toBeGreaterThanOrEqual(5);

        const ids = new Set();
        for (const card of corpus.cards) {
            expect(card.id, 'every card needs an id').toBeTruthy();
            expect(ids.has(card.id), `duplicate corpus id: ${card.id}`).toBe(false);
            ids.add(card.id);

            expect(card.source, `${card.id} must be a photograph`).toBe('photograph');
            expect(fs.existsSync(card.path), `${card.id} file is missing: ${card.file}`).toBe(true);
            expect(fs.statSync(card.path).size).toBeGreaterThan(20 * 1024);

            const fields = card.fields || {};
            expect(Array.isArray(fields.phones), `${card.id} needs a phones array`).toBe(true);
            expect(fields.phones.length, `${card.id} needs at least one phone`).toBeGreaterThan(0);
            expect(fields.phones.some((value) => String(value).replace(/\D/g, '').length >= 7), `${card.id} has no usable phone`).toBe(true);
            expect(Array.isArray(fields.emails), `${card.id} needs an emails array`).toBe(true);

            expect(Array.isArray(card.required), `${card.id} needs a required field list`).toBe(true);
            expect(card.required.length, `${card.id} must require at least one field`).toBeGreaterThan(0);
            for (const field of card.required) {
                expect(['name', 'phone', 'email'], `${card.id} requires unknown field ${field}`).toContain(field);
                if (field === 'name') expect(fields.name, `${card.id} requires a name it does not have`).toBeTruthy();
                if (field === 'email') expect(fields.emails.length, `${card.id} requires an email it does not have`).toBeGreaterThan(0);
            }
        }

        // The gate value is part of the corpus contract, not a magic number in a spec.
        expect(Number.isFinite(corpus.gate.minCardPassRate), 'labels.json needs gate.minCardPassRate').toBe(true);
        expect(corpus.gate.minCardPassRate).toBeGreaterThanOrEqual(0);
        expect(corpus.gate.minCardPassRate).toBeLessThanOrEqual(1);
        expect(corpus.gate.measuredOn, 'the floor must record when it was measured').toBeTruthy();
    });

    test('scoring rules accept real formatting and reject wrong data', () => {
        // Phones: any printed format, digits must agree.
        expect(matchesPhone('+91 98094 50603', ['+91 9809450603'])).toBe(true);
        expect(matchesPhone('9809450603', ['+91 9809450603'])).toBe(true);
        expect(matchesPhone('+91 98094 50603', ['+94 77 013 0790'])).toBe(false);
        expect(matchesPhone('', ['+91 9809450603'])).toBe(false);

        // Names: order-insensitive token containment, punctuation-insensitive.
        expect(matchesName('RAJ KUMAR PAWAR', 'Raj Kumar Pawar')).toBe(true);
        expect(matchesName('Pawar, Raj Kumar', 'Raj Kumar Pawar')).toBe(true);
        expect(matchesName('Raj Pawar', 'Raj Kumar Pawar')).toBe(false);

        // Emails: exact address, case-insensitive, trailing full stop tolerated.
        expect(matchesEmail('Bookings@TheMunnarQueen.in.', ['bookings@themunnarqueen.in'])).toBe(true);
        expect(matchesEmail('bookings@themunnarqueen.co', ['bookings@themunnarqueen.in'])).toBe(false);
        expect(matchesEmail('', ['bookings@themunnarqueen.in'])).toBe(false);

        // Companies: at least half the significant words.
        expect(matchesCompany('Himalayan Hotel & Hospitality', 'Himalayan Hotel and Hospitality Pvt. Ltd')).toBe(true);
        expect(matchesCompany('Munnar Queen Resort', 'The Munnar Queen Resort & Spa')).toBe(true);
        expect(matchesCompany('Aditya Electricals', 'Luxurious Trips DMC')).toBe(false);

        // Card-level: only the required fields decide, and a team card needs no name.
        const teamCard = {
            fields: { name: '', phones: ['+91 8111925661'], emails: ['info@thehopetours.com'], company: 'HOPE Tours and Travels' },
            required: ['phone', 'email']
        };
        expect(evaluateCard({ phone: '+91 81119 25661', email: 'info@thehopetours.com' }, teamCard).passed).toBe(true);
        expect(evaluateCard({ phone: '+91 81119 25661', email: '' }, teamCard).passed).toBe(false);

        const namedCard = {
            fields: { name: 'Anil Tripathi', phones: ['+91 88588 67770'], emails: ['itpvns@gmail.com'], company: 'India Travel Planner' },
            required: ['name', 'phone', 'email']
        };
        const partial = evaluateCard({ name: 'Anil Tripathi', phone: '+91 88588 67770', email: 'x@y.com' }, namedCard);
        expect(partial.failed).toEqual(['email']);
        expect(partial.passed).toBe(false);
    });

    test('upright labelled photographs do not receive a saturated skew correction', async ({ page }) => {
        const { server, url } = await startStaticServer();

        try {
            await page.goto(`${url}/manifest.json`, { waitUntil: 'load' });
            await page.addScriptTag({ url: `${url}/ocr-image-preprocess.js` });

            const angles = await page.evaluate(async () => {
                const files = [
                    'Visiting-Card-2.jpg',
                    'Visiting-Card-India-Travel-Planner.jpg'
                ];

                const results = [];
                for (const file of files) {
                    const response = await fetch(`tests/${encodeURIComponent(file)}`);
                    if (!response.ok) throw new Error(`Could not load ${file}: ${response.status}`);
                    const bitmap = await createImageBitmap(await response.blob());
                    const canvas = document.createElement('canvas');
                    canvas.width = bitmap.width;
                    canvas.height = bitmap.height;
                    const context = canvas.getContext('2d');
                    if (!context) throw new Error('Could not prepare card pixels');
                    context.drawImage(bitmap, 0, 0);
                    bitmap.close();

                    results.push({
                        file,
                        angle: window.ClientHubImagePreprocess.estimateSkewAngle(
                            context.getImageData(0, 0, canvas.width, canvas.height)
                        )
                    });
                }
                return results;
            });

            for (const result of angles) {
                expect(
                    result.angle,
                    `${result.file} should not receive a false skew correction`
                ).toBe(0);
            }
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    test('the real worker recognises the corpus at or above the recorded floor', async ({ page }) => {
        test.setTimeout(600000);

        const { server, url } = await startStaticServer();
        const results = [];

        try {
            const session = await startOcrSession(page, url);

            for (const card of corpus.cards) {
                const result = await session.recognise(card);
                results.push(result);

                const failed = result.evaluation.failed.length > 0 ? ` failed: ${result.evaluation.failed.join(', ')}` : '';
                console.log(
                    `[corpus] ${result.evaluation.passed ? 'PASS' : 'MISS'} ${card.id.padEnd(24)} ` +
                    `${String(result.ms).padStart(6)} ms${failed} | ` +
                    `name="${result.lead.name || ''}" phone="${result.lead.phone || ''}" ` +
                    `email="${result.lead.email || ''}" company="${result.lead.company || ''}"`
                );
            }

            const summary = summarise(results);
            const requiredFieldStats = results.reduce((stats, entry) => ({
                passed: stats.passed + entry.evaluation.required.length - entry.evaluation.failed.length,
                total: stats.total + entry.evaluation.required.length
            }), { passed: 0, total: 0 });
            const requiredFieldAccuracy = requiredFieldStats.total > 0
                ? requiredFieldStats.passed / requiredFieldStats.total
                : 0;
            console.log(`[corpus] ${summary.passed}/${summary.cards} cards (${(summary.cardPassRate * 100).toFixed(1)} %), init ${session.initMs} ms`);
            console.log(`[corpus] required-field accuracy ${requiredFieldStats.passed}/${requiredFieldStats.total} (${(requiredFieldAccuracy * 100).toFixed(1)} %)`);
            for (const [field, stats] of Object.entries(summary.perField)) {
                if (stats.scored > 0) {
                    console.log(`[corpus]   ${field}: ${stats.hit}/${stats.scored}`);
                }
            }

            await test.info().attach('corpus-report', {
                body: JSON.stringify({
                    measuredOn: new Date().toISOString(),
                    initMs: session.initMs,
                    summary,
                    requiredFieldStats,
                    requiredFieldAccuracy,
                    cards: results.map((entry) => ({
                        id: entry.card.id,
                        orientation: entry.card.orientation,
                        required: entry.evaluation.required,
                        checks: entry.evaluation.checks,
                        failed: entry.evaluation.failed,
                        passed: entry.evaluation.passed,
                        ms: entry.ms,
                        extracted: entry.lead,
                        preprocessing: entry.preprocessing
                    }))
                }, null, 2),
                contentType: 'application/json'
            });

            // The runner itself must have worked: at least one card decoded.
            expect(summary.cards).toBe(corpus.cards.length);
            expect(results.every((entry) => entry.status === 'COMPLETE')).toBe(true);

            // The gate. A drop below the recorded floor means recognition
            // regressed, which the wiring tests cannot see.
            expect(
                summary.cardPassRate,
                `card-level pass rate ${(summary.cardPassRate * 100).toFixed(1)} % is below the recorded floor ` +
                `${(corpus.gate.minCardPassRate * 100).toFixed(1)} % (see tests/corpus/labels.json)`
            ).toBeGreaterThanOrEqual(corpus.gate.minCardPassRate);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
