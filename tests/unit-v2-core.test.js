'use strict';

const assert = require('assert');
const path = require('path');

const core = require(path.join(__dirname, '..', 'clienthub-v2-core.js'));

let passed = 0;
function test(name, fn) {
    try {
        fn();
        passed += 1;
        console.log(`PASS ${name}`);
    } catch (error) {
        console.error(`FAIL ${name}`);
        console.error(error && error.stack ? error.stack : error);
        process.exitCode = 1;
    }
}

test('Indian mobile & WhatsApp priority', () => {
    const parsed = core.parseIndianVisitingCard(
        'WA: +91 98204 11223\nMob: 98204 99887\nTel: 022-25441234',
        ''
    );
    assert.strictEqual(parsed.phones.length, 3);
    const byNumber = Object.fromEntries(parsed.phones.map((p) => [p.number, p.type]));
    assert.strictEqual(byNumber['9820411223'], 'whatsapp');
    assert.strictEqual(byNumber['9820499887'], 'call');
    assert.strictEqual(byNumber['022-25441234'], 'office');
});

test('OCR digit noise & GSTIN & city', () => {
    const parsed = core.parseIndianVisitingCard(
        'Mob: +91 982O4 ll223\nGSTIN: 27AABCM1234F1Z5\nThane 400604',
        ''
    );
    assert.strictEqual(parsed.phones[0].number, '9820411223');
    assert.strictEqual(parsed.phones[0].type, 'whatsapp');
    assert.strictEqual(parsed.gstin, '27AABCM1234F1Z5');
    assert.strictEqual(parsed.city, 'Thane');
});

test('Name vs company vs role separation', () => {
    const parsed = core.parseIndianVisitingCard(
        'Mehta Hardware & Tools Pvt Ltd\nRajesh Mehta\nManaging Director',
        ''
    );
    assert.ok(parsed.company.includes('Mehta Hardware'), `company was ${parsed.company}`);
    assert.strictEqual(parsed.name, 'Rajesh Mehta');
    assert.strictEqual(parsed.role, 'Managing Director');
});

test('Front + back address merge', () => {
    const parsed = core.parseIndianVisitingCard(
        'Mehta Hardware & Tools Pvt Ltd\nRajesh Mehta\nManaging Director\nShop 12, Main Road, Thane 400604\nTel: 022-25441234\ninfo@mehtahardware.in',
        'Branch: 4th Floor, MIDC, Pune 411018\nTel: 020-12345678'
    );
    assert.ok(parsed.address.includes('Shop 12, Main Road, Thane 400604'));
    assert.ok(parsed.address.includes('• Branch: 4th Floor, MIDC, Pune 411018'));
    assert.ok(parsed.address.includes('• Tel: 020-12345678'));
    assert.strictEqual(parsed.email, 'info@mehtahardware.in');
    assert.strictEqual(parsed.company, 'Mehta Hardware & Tools Pvt Ltd');
});

test('Duplicate detection by last-10 phone digits and lowercase email', () => {
    const existingPhone = { id: 'lead_1', name: 'Mehta', phones: [{ number: '+91 98204 11223', type: 'whatsapp' }], email: '' };
    const existingEmail = { id: 'lead_2', name: 'Swastik', phones: [{ number: '9000000001', type: 'whatsapp' }], email: 'hello@swastikpharma.in' };
    const leads = [existingPhone, existingEmail];

    const byPhone = core.findDuplicateLead({ phones: [{ number: '+91 98204 11223' }] }, leads);
    assert.strictEqual(byPhone, existingPhone);

    const byEmail = core.findDuplicateLead({ phones: [{ number: '9999999999' }], email: 'HELLO@SWASTIKPHARMA.IN' }, leads);
    assert.strictEqual(byEmail, existingEmail);

    const none = core.findDuplicateLead({ phones: [{ number: '9811111111' }], email: 'new@example.com' }, leads);
    assert.strictEqual(none, null);
});

test('Template interpolation', () => {
    const message = core.interpolateTemplate(
        'Hi {FirstName} at {Company} ({NoteContext})',
        { name: 'Priya Deshmukh', company: 'Swastik Pharma', note: 'CMPL Expo' }
    );
    assert.strictEqual(message, 'Hi Priya at Swastik Pharma (CMPL Expo)');
});

test('Outreach context parses labelled note lines and role', () => {
    const context = core.parseOutreachContext({
        role: 'Founder',
        note: 'Met at expo\nEvent: SaaS Rising Bengaluru\nHook: AI invoice demo\nProof: a 6-person agency booked 11 calls'
    });
    assert.deepStrictEqual(context, {
        event: 'SaaS Rising Bengaluru',
        hook: 'AI invoice demo',
        proof: 'a 6-person agency booked 11 calls',
        jobTitle: 'Founder'
    });
});

test('Outreach tokens resolve and collapse empty optional context cleanly', () => {
    const lead = {
        name: 'Meera Nair',
        company: 'Nair Logistics',
        role: 'Founder',
        phones: [{ number: '9820477889', type: 'whatsapp' }],
        email: 'meera@nairlogistics.in',
        note: 'Event: SaaS Rising Bengaluru\nHook: AI invoice demo\nProof: a 6-person agency booked 11 calls'
    };
    const eventDay0 = 'Hi {{name}}, great meeting you at {{event}} today! {{hook}} Happy to stay connected-what are you focusing on most at {{company}} right now?';
    assert.strictEqual(
        core.interpolateTemplate(eventDay0, lead),
        'Hi Meera, great meeting you at SaaS Rising Bengaluru today! AI invoice demo Happy to stay connected-what are you focusing on most at Nair Logistics right now?'
    );
    assert.strictEqual(
        core.interpolateTemplate(eventDay0, lead, { event: '', hook: '', proof: '' }),
        'Hi Meera, great meeting you today! Happy to stay connected-what are you focusing on most at Nair Logistics right now?'
    );

    const founderDay0 = "Hi {{name}}, noticed what you're building at {{company}} ({{hook}}). We built a lightweight offline tool for founder follow-ups on WhatsApp. Open to swapping notes?";
    assert.strictEqual(
        core.interpolateTemplate(founderDay0, lead, { hook: '' }),
        "Hi Meera, noticed what you're building at Nair Logistics. We built a lightweight offline tool for founder follow-ups on WhatsApp. Open to swapping notes?"
    );

    const msmeDay3 = "Hi {{name}}, sharing a quick result-{{proof}}. Reply YES if you'd like me to share how to set this up for {{company}}.";
    assert.strictEqual(
        core.interpolateTemplate(msmeDay3, lead, { proof: '' }),
        "Hi Meera, sharing a quick result. Reply YES if you'd like me to share how to set this up for Nair Logistics."
    );

    const combined = core.interpolateTemplate('Hi {{name}} ({{jobTitle}}) {{Phone}} {{Email}}', lead);
    assert.strictEqual(combined, 'Hi Meera (Founder) 9820477889 meera@nairlogistics.in');
    assert.strictEqual(core.interpolateTemplate('Hi {{name}} {{unknown}} - {{jobTitle}} for {{company}}.', lead, { jobTitle: '' }), 'Hi Meera - for Nair Logistics.');
    assert.strictEqual(core.interpolateTemplate('Hi {FirstName} at {Company} ({NoteContext})', { name: 'Priya Deshmukh', company: 'Swastik Pharma', note: '' }), 'Hi Priya at Swastik Pharma');
});

test('Company inferred from non-free email domain', () => {
    const parsed = core.parseIndianVisitingCard('Priya Deshmukh\npriya@swastik-pharma.in\n9820411223', '');
    assert.strictEqual(parsed.company, 'Swastik Pharma');
    assert.strictEqual(parsed.name, 'Priya Deshmukh');

    const free = core.parseIndianVisitingCard('Priya Deshmukh\npriya@gmail.com', '');
    assert.strictEqual(free.company, '');
});

test('Template normalization seeds defaults and supports CRUD data', () => {
    const seeds = core.normalizeTemplates([]);
    assert.deepStrictEqual(seeds.map((t) => t.label), [
        'Day 0 — Intro Pitch',
        'Day 2 — Value Follow-Up',
        'Day 5 — Send Brochure',
        'Day 10 — Loyalty Offer'
    ]);
    const custom = core.normalizeTemplate({ id: 'tpl_day7', step: 7, label: 'Day 7 — Case Study', text: 'Hi {FirstName}' });
    assert.strictEqual(custom.step, 7);
    assert.strictEqual(custom.label, 'Day 7 — Case Study');
});

test('WhatsApp URL uses 91 + last 10 digits and encoded message', () => {
    const url = core.buildWhatsAppUrl(
        { phones: [{ number: '+91 98204 11223', type: 'whatsapp' }] },
        'Hi Priya & team'
    );
    assert.strictEqual(url, 'https://wa.me/919820411223?text=Hi%20Priya%20%26%20team');
});

test('Backup restore merge counts duplicates', () => {
    const existing = [{ id: 'lead_1', name: 'A', phones: [{ number: '9820411223', type: 'whatsapp' }], email: 'a@x.in' }];
    const payload = {
        leads: [
            { id: 'lead_1', name: 'A', phones: [{ number: '+91 98204 11223', type: 'whatsapp' }] },
            { id: 'lead_2', name: 'B', phones: [{ number: '9811111111', type: 'whatsapp' }], email: 'b@x.in' }
        ],
        templates: [{ id: 'tpl_custom', step: 7, label: 'Day 7 — Case Study', text: 'Hi {FirstName}' }]
    };
    const preview = core.inspectRestorePayload(payload, existing);
    assert.strictEqual(preview.valid, true);
    assert.strictEqual(preview.totalCount, 2);
    assert.strictEqual(preview.newCount, 1);
    assert.strictEqual(preview.duplicateCount, 1);
    const merged = core.mergeRestoredLeads(existing, payload.leads);
    assert.strictEqual(merged.added, 1);
    assert.strictEqual(merged.skipped, 1);
    assert.strictEqual(merged.leads.length, 2);
    const templates = core.mergeTemplates(core.cloneSeedTemplates(), payload.templates);
    assert.ok(templates.some((t) => t.id === 'tpl_custom'));
});

test('Follow-up date helpers use local YYYY-MM-DD', () => {
    const base = new Date(2026, 11, 25, 12, 0, 0);
    assert.strictEqual(core.todayDateKey(base), '2026-12-25');
    assert.strictEqual(core.addDaysDateKey(1, base), '2026-12-26');
    assert.strictEqual(core.addDaysDateKey(3, base), '2026-12-28');
    assert.strictEqual(core.addDaysDateKey(7, base), '2027-01-01');
});

if (process.exitCode) {
    console.error(`\n${passed} passed, failures present`);
} else {
    console.log(`\nAll ${passed} unit tests passed`);
}
