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

test('Pipe separators are never converted to digit 1 in phone extraction', () => {
    const tight = core.parseIndianVisitingCard('Mob: 98765|43210', '');
    assert.deepStrictEqual(tight.phones, [{ number: '9876543210', type: 'whatsapp' }]);

    const prefixed = core.parseIndianVisitingCard('WA: +91 98204|11223', '');
    assert.deepStrictEqual(prefixed.phones, [{ number: '9820411223', type: 'whatsapp' }]);

    const bordered = core.parseIndianVisitingCard('WA: |98204 11223|', '');
    assert.deepStrictEqual(bordered.phones, [{ number: '9820411223', type: 'whatsapp' }]);

    // OCR letter repairs still work on each side of a pipe separator.
    const noisy = core.parseIndianVisitingCard('Mob: +91 982O4|ll223', '');
    assert.deepStrictEqual(noisy.phones, [{ number: '9820411223', type: 'whatsapp' }]);

    // Worker-reported phone values with pipes also pass through extraction intact.
    const merged = core.mergeOcrLeadIntoCard(
        core.parseIndianVisitingCard('Asha Rao\nAsha Retail', ''),
        { phone: '98765|43210' }
    );
    assert.deepStrictEqual(merged.phones, [{ number: '9876543210', type: 'whatsapp' }]);
    assert.strictEqual(core.normalizePhoneDigits('|98765|43210|'), '9876543210');
});

test('OCR trailing pipe read as digit 1 does not shift Indian mobile digits', () => {
    const card = core.parseIndianVisitingCard([
        'Sales Team',
        'Luxurious TripS DMC',
        '+91-94038 92313（Hotline）',
        '+91-96501861821+918700695618',
        'enquiry@luxurioustrips.com'
    ].join('\n'), '');
    assert.deepStrictEqual(
        card.phones.map((phone) => phone.number),
        ['9403892313', '9650186182', '8700695618']
    );

    // Plain local, trunk-prefixed, and country-prefixed forms all repair the same way.
    assert.strictEqual(core.parseIndianVisitingCard('WA: 96501861821', '').phones[0].number, '9650186182');
    assert.strictEqual(core.parseIndianVisitingCard('WA: 096501861821', '').phones[0].number, '9650186182');
    assert.strictEqual(core.parseIndianVisitingCard('WA: +91-96501861821', '').phones[0].number, '9650186182');

    // A genuine 10-digit number and a valid +91 number ending in 1 remain untouched.
    assert.strictEqual(core.parseIndianVisitingCard('WA: +91 9650186182', '').phones[0].number, '9650186182');
    assert.strictEqual(core.normalizePhoneDigits('+91-9650186182'), '9650186182');
    assert.strictEqual(core.normalizePhoneDigits('+91-96501861821'), '9650186182');

    const merged = core.mergeOcrLeadIntoCard(
        core.parseIndianVisitingCard('Asha Rao\nAsha Retail', ''),
        { phone: '+91-96501861821' }
    );
    assert.deepStrictEqual(merged.phones, [{ number: '9650186182', type: 'whatsapp' }]);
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

test('Front + back address merge keeps only address lines', () => {
    const parsed = core.parseIndianVisitingCard(
        'Mehta Hardware & Tools Pvt Ltd\nRajesh Mehta\nManaging Director\nShop 12, Main Road, Thane 400604\nTel: 022-25441234\ninfo@mehtahardware.in',
        'Branch: 4th Floor, MIDC, Pune 411018\nTel: 020-12345678'
    );
    assert.ok(parsed.address.includes('Shop 12, Main Road, Thane 400604'));
    assert.ok(parsed.address.includes('Branch: 4th Floor, MIDC, Pune 411018'));
    assert.ok(!parsed.address.includes('020-12345678'));
    assert.strictEqual(parsed.email, 'info@mehtahardware.in');
    assert.strictEqual(parsed.company, 'Mehta Hardware & Tools Pvt Ltd');
});

test('Email captured and non-address card details are not crammed into Address', () => {
    const parsed = core.parseIndianVisitingCard(
        [
            'TravelKutir',
            'EXPLORE THE WORLD',
            'ANKIT SINGH MAURYA',
            'Vill-Bhatti ohta, Varanasi',
            'Uttar Pradesh-221107',
            '+91 8052577700',
            'travelkutir@gmail.com',
            'www.travelkutir.in'
        ].join('\n'),
        ''
    );
    assert.strictEqual(parsed.email, 'travelkutir@gmail.com');
    assert.strictEqual(parsed.name, 'ANKIT SINGH MAURYA');
    assert.strictEqual(parsed.address, 'Vill-Bhatti ohta, Varanasi\nUttar Pradesh-221107');
    assert.ok(!parsed.address.includes('EXPLORE THE WORLD'));
    assert.ok(!parsed.address.includes('TravelKutir'));
    assert.ok(!parsed.address.includes('8052577700'));
    assert.ok(!parsed.address.includes('travelkutir@gmail.com'));
    assert.ok(!parsed.address.includes('www.travelkutir.in'));
});

test('Worker OCR lead overrides parser identity fields and keeps role/address', () => {
    const text = [
        'Director-Sales & Marketing',
        'Ph: +919809450603',
        'THE MUNNAR OUEEN RESORT & SPA',
        'Chithirapuram P.O., Munnar, Idukki (Dist), Kerala 685565',
        'bookings@themunnarqueen.in',
        'www.munnarqueen.in',
        'ADIVISION OF RJM HOSPITALITY'
    ].join('\n');
    const parsed = core.parseIndianVisitingCard(text, '');
    const merged = core.mergeOcrLeadIntoCard(parsed, {
        name: 'BALSANKAR P.B.',
        email: 'bookings@themunnarqueen.in',
        phone: '+919809450603',
        company: 'Themunnarqueen'
    });
    assert.strictEqual(merged.name, 'BALSANKAR P.B.');
    assert.strictEqual(merged.role, 'Director-Sales & Marketing');
    assert.strictEqual(merged.company, 'Themunnarqueen');
    assert.strictEqual(merged.email, 'bookings@themunnarqueen.in');
    assert.strictEqual(merged.phones[0].number, '9809450603');
    assert.strictEqual(merged.phones[0].type, 'whatsapp');
    assert.ok(merged.address.includes('Chithirapuram P.O.'));
    assert.ok(!merged.address.includes('BALSANKAR'));
    assert.ok(!merged.address.includes('ADIVISION'));
    assert.strictEqual(merged.website, 'www.munnarqueen.in');
});

test('Phone label suffix does not create spurious phone numbers', () => {
    const parsed = core.parseIndianVisitingCard(
        '+91-94038 92313（Hotline）\nenquiry@luxurioustrips.com',
        ''
    );
    assert.strictEqual(parsed.phones[0].number, '9403892313');
    assert.ok(!parsed.phones.some((phone) => phone.number === '038-9231301'));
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

    const sameNameDifferentContact = core.findDuplicateLead(
        { name: 'Mehta', phones: [{ number: '9811111112' }], email: 'other@example.com' },
        leads
    );
    assert.strictEqual(sameNameDifferentContact, null);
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
        'Day 10 — Loyalty Offer',
        'Trade Exhibition Exhibitors — Opener',
        'Trade Exhibition Exhibitors — Follow-up Questions',
        'Trade Exhibition Exhibitors — Free 5-Card Demo Handoff',
        'Trade Exhibition Exhibitors — Post-Demo ₹999 Pilot Pitch',
        'Trade Exhibition Exhibitors — Pricing Probe',
        'Real Estate Brokers — Opener',
        'Real Estate Brokers — Follow-up Questions',
        'Real Estate Brokers — Free 5-Card Demo Handoff',
        'Real Estate Brokers — Post-Demo ₹999 Pilot Pitch'
    ]);
    const custom = core.normalizeTemplate({ id: 'tpl_day7', step: 7, label: 'Day 7 — Case Study', text: 'Hi {FirstName}' });
    assert.strictEqual(custom.step, 7);
    assert.strictEqual(custom.label, 'Day 7 — Case Study');
});

test('Seed templates use concise high-conversion pitch frameworks and upgrade untouched defaults', () => {
    const seeds = core.normalizeTemplates([]);
    assert.strictEqual(seeds.length, 13);
    assert.ok(seeds[0].text.includes('no pitch'));
    assert.ok(seeds[0].text.includes('Would it be okay'));
    assert.ok(seeds[1].text.includes('Quick example from a fellow founder'));
    assert.ok(seeds[2].text.includes('1-page brochure'));
    assert.ok(seeds[3].text.includes('Would it be crazy'));
    assert.ok(seeds[3].text.includes('No pressure either way'));

    const lead = { name: 'Meera Nair', company: 'Nair Logistics' };
    for (const seed of seeds.filter((tpl) => tpl.id.indexOf('tpl_day') === 0)) {
        assert.ok(seed.text.includes('{FirstName}'), `${seed.id} should personalize the first name`);
        assert.ok(seed.text.includes('{Company}'), `${seed.id} should personalize the company`);
        const rendered = core.interpolateTemplate(seed.text, lead);
        assert.ok(!/\{\{|\{|\}\}/.test(rendered), `${seed.id} left unresolved tokens: ${rendered}`);
        assert.ok(!/\s{2,}|\(\)/.test(rendered), `${seed.id} left ragged spacing: ${rendered}`);
        assert.ok(rendered.split(/\s+/).filter(Boolean).length <= 50, `${seed.id} should stay concise`);
    }

    const contextLead = {
        name: 'Meera Nair',
        company: 'Nair Logistics',
        note: 'Met at expo\nEvent: SaaS Rising Bengaluru\nHook: AI invoice demo\nProof: a 6-person agency booked 11 calls'
    };
    const day0 = core.interpolateTemplate(seeds[0].text, contextLead);
    assert.ok(day0.includes('great meeting you at SaaS Rising Bengaluru today!'));
    assert.ok(day0.includes('(AI invoice demo)'));
    assert.ok(day0.includes('Nair Logistics'));
    const day2 = core.interpolateTemplate(seeds[1].text, contextLead);
    assert.ok(day2.includes('Quick example from a fellow founder: a 6-person agency booked 11 calls.'));
    const day1NoContext = core.interpolateTemplate(seeds[0].text, lead);
    assert.ok(day1NoContext.includes('great meeting you today!'));
    assert.ok(!day1NoContext.includes('()'));
    const day2NoContext = core.interpolateTemplate(seeds[1].text, lead);
    assert.ok(day2NoContext.includes('Quick example from a fellow founder.'));

    const legacyDay0 = 'Hi {FirstName}, great meeting you. I work with businesses like {Company} on WhatsApp follow-ups and customer retention. {NoteContext}';
    const upgraded = core.normalizeTemplates([
        { id: 'tpl_day0_intro', step: 0, label: 'Day 0 — Intro Pitch', text: legacyDay0 },
        { id: 'tpl_day2_value', step: 2, label: 'Day 2 — Value Follow-Up', text: 'My edited template for {Company}.' }
    ]);
    assert.strictEqual(upgraded.find((tpl) => tpl.id === 'tpl_day0_intro').text, seeds[0].text);
    assert.strictEqual(upgraded.find((tpl) => tpl.id === 'tpl_day2_value').text, 'My edited template for {Company}.');
});

test('Audience discovery templates preserve literal placeholders, labels, and line breaks', () => {
    const seeds = core.normalizeTemplates([]);
    const expected = [
        {
            id: 'tpl_expo_opener',
            label: 'Trade Exhibition Exhibitors — Opener',
            step: 0,
            placeholders: ['[Name]', '[Expo Name]'],
            includes: ['Hi [Name], saw you exhibited at [Expo Name]. Quick question — after the show, how many visitor cards did your team end up with, and are they all followed up yet?']
        },
        {
            id: 'tpl_expo_followup',
            label: 'Trade Exhibition Exhibitors — Follow-up Questions',
            step: 1,
            bullets: 4,
            includes: [
                '- Where are those cards right now — in a bag, on a desk, or already typed into Excel?',
                '- Did anyone on your team accidentally message the same visitor twice or hit a wrong phone number/email?'
            ]
        },
        {
            id: 'tpl_expo_demo',
            label: 'Trade Exhibition Exhibitors — Free 5-Card Demo Handoff',
            step: 2,
            includes: ['send me photos of just 5 cards right here', 'send back a clean verified list']
        },
        {
            id: 'tpl_expo_pilot',
            label: 'Trade Exhibition Exhibitors — Post-Demo ₹999 Pilot Pitch',
            step: 3,
            includes: ['Lead Rescue Pilot is ₹999 one-time (no subscription)', 'up to 25 visiting cards', 'action checklist, and CSV export']
        },
        {
            id: 'tpl_expo_pricing',
            label: 'Trade Exhibition Exhibitors — Pricing Probe',
            step: 4,
            includes: ['For your next big show with ~100 cards, what would you expect a per-expo pack like this to cost?']
        },
        {
            id: 'tpl_re_opener',
            label: 'Real Estate Brokers — Opener',
            step: 0,
            placeholders: ['[Name]', '[City/Area]'],
            includes: ['Hi [Name], quick question from a fellow [City/Area] networking circle']
        },
        {
            id: 'tpl_re_followup',
            label: 'Real Estate Brokers — Follow-up Questions',
            step: 1,
            bullets: 4,
            includes: [
                '- How many physical cards or slips did you collect in the last 30 days?',
                '- Are you paying for any CRM/app or assistant time to enter contacts right now?'
            ]
        },
        {
            id: 'tpl_re_demo',
            label: 'Real Estate Brokers — Free 5-Card Demo Handoff',
            step: 2,
            includes: ['Send me photos of 5 recent buyer or investor cards on WhatsApp', 'personalized site-visit WhatsApp drafts for free']
        },
        {
            id: 'tpl_re_pilot',
            label: 'Real Estate Brokers — Post-Demo ₹999 Pilot Pitch',
            step: 3,
            includes: ['up to 25 visiting cards for ₹999 one-time', 'Should I reserve one slot for your next 25 cards?']
        }
    ];

    for (const spec of expected) {
        const tpl = seeds.find((item) => item.id === spec.id);
        assert.ok(tpl, `${spec.id} should be seeded`);
        assert.strictEqual(tpl.label, spec.label);
        assert.strictEqual(tpl.step, spec.step);
        assert.deepStrictEqual(Object.keys(tpl).sort(), ['id', 'label', 'step', 'text']);
        for (const placeholder of spec.placeholders || []) {
            assert.ok(tpl.text.includes(placeholder), `${spec.id} should keep ${placeholder}`);
        }
        for (const snippet of spec.includes) {
            assert.ok(tpl.text.includes(snippet), `${spec.id} should include: ${snippet}`);
        }
        if (spec.bullets) {
            const bulletLines = tpl.text.split('\n').filter((line) => line.startsWith('- '));
            assert.strictEqual(bulletLines.length, spec.bullets, `${spec.id} should keep bullet line breaks`);
        }
        assert.ok(!/\{(?:FirstName|Event|City|NoteContext)\}/.test(tpl.text), `${spec.id} should not replace audience placeholders`);
    }

    const followup = seeds.find((item) => item.id === 'tpl_expo_followup');
    const rendered = core.interpolateTemplate(followup.text, { name: 'Meera Nair', company: 'Nair Logistics' });
    assert.strictEqual(rendered, followup.text);
    assert.strictEqual(rendered.split('\n').filter((line) => line.startsWith('- ')).length, 4);
});

test('Template normalization migrates legacy defaults to audience templates without duplicates', () => {
    const legacyDefaults = core.SEED_TEMPLATES
        .filter((tpl) => tpl.id.indexOf('tpl_day') === 0)
        .map((tpl) => Object.assign({}, tpl));
    const migrated = core.normalizeTemplates(legacyDefaults);
    assert.strictEqual(migrated.length, 13);
    const ids = migrated.map((tpl) => tpl.id);
    const labels = migrated.map((tpl) => tpl.label.toLowerCase());
    assert.strictEqual(new Set(ids).size, ids.length);
    assert.strictEqual(new Set(labels).size, labels.length);
    assert.strictEqual(core.normalizeTemplates(migrated).length, 13);

    const customOnly = core.normalizeTemplates([
        { id: 'tpl_custom', step: 1, label: 'Custom Template', text: 'Hi {FirstName}' }
    ]);
    assert.deepStrictEqual(customOnly.map((tpl) => tpl.label), ['Custom Template']);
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

test('Card review validation scores name/email/phone/company at 25 each', () => {
    assert.strictEqual(core.validateCardField('name', 'Rajesh Mehta'), true);
    assert.strictEqual(core.validateCardField('name', '12345'), false);
    assert.strictEqual(core.validateCardField('email', 'rajesh@mehtahardware.in'), true);
    assert.strictEqual(core.validateCardField('phone', '022-28564490'), true);
    assert.strictEqual(core.validateCardField('company', 'Mehta Hardware & Tools Pvt Ltd'), true);
    const full = core.buildCardReviewValidation({
        name: 'Rajesh Mehta',
        email: 'rajesh@mehtahardware.in',
        phones: [{ number: '9820411223', type: 'whatsapp' }],
        company: 'Mehta Hardware & Tools Pvt Ltd'
    });
    assert.strictEqual(full.confidence, 100);
    assert.strictEqual(full.isValid, true);
    assert.deepStrictEqual(full.fields, { name: true, email: true, phone: true, company: true });
    const partial = core.buildCardReviewValidation({ name: 'Rajesh Mehta', company: 'Mehta Hardware' });
    assert.strictEqual(partial.confidence, 50);
    assert.strictEqual(partial.isValid, true);
    assert.strictEqual(partial.fields.phone, false);
});

test('Unmapped OCR snippets exclude mapped fields and normalized phone lines', () => {
    const front = [
        'Mehta Hardware & Tools Pvt Ltd',
        'Rajesh Mehta',
        'Managing Director',
        'WA: +91 98204 11223',
        'rajesh@mehtahardware.in',
        'GSTIN 27AABCM1234F1Z5'
    ].join('\n');
    const back = 'Branch: 4th Floor, MIDC, Pune 411018';
    const snippets = core.extractUnmappedCardLines(
        front,
        back,
        ['Mehta Hardware & Tools Pvt Ltd', 'Rajesh Mehta', 'Managing Director', '9820411223', 'rajesh@mehtahardware.in']
    );
    assert.deepStrictEqual(snippets, [
        'GSTIN 27AABCM1234F1Z5',
        'Branch: 4th Floor, MIDC, Pune 411018'
    ]);
});

test('V38 scan captured fields map into the v2 lead model', () => {
    const base = {
        name: 'Rajesh Mehta',
        phones: [{ number: '9820411223', type: 'whatsapp' }],
        niche: 'Hardware',
        status: 'NEW',
        nextFollowUp: '2026-12-30'
    };
    const fresh = core.normalizeV2Lead(base);
    assert.strictEqual(fresh.status, 'Pending');
    assert.strictEqual(fresh.niche, 'Hardware');
    assert.strictEqual(fresh.industry, 'Hardware');
    assert.strictEqual(fresh.nextFollowUp, '2026-12-30');
    assert.strictEqual(core.normalizeV2Lead({ ...base, status: 'QUALIFIED' }).status, 'Contacted');
    assert.strictEqual(core.normalizeV2Lead({ ...base, status: 'WON' }).status, 'Done');
    assert.strictEqual(core.normalizeV2Lead({ ...base, status: 'LOST' }).status, 'Done');
    const withIndustry = core.normalizeV2Lead({ ...base, industry: 'Retail', niche: 'Hardware' });
    assert.strictEqual(withIndustry.industry, 'Retail');
    assert.strictEqual(withIndustry.niche, 'Hardware');
});

test('Google review request metadata survives v2 lead normalization and legacy mapping', () => {
    const normalized = core.normalizeV2Lead({
        name: 'Asha Rao',
        reviewRequestAt: '2026-12-27T09:00:00.000Z',
        reviewRequestStatus: 'requested',
        reviewRequestUrl: 'https://search.google.com/local/writereview?placeid=ChIJ123',
        reviewRating: 5
    });
    assert.strictEqual(normalized.reviewRequestAt, '2026-12-27T09:00:00.000Z');
    assert.strictEqual(normalized.reviewRequestStatus, 'REQUESTED');
    assert.strictEqual(normalized.reviewRequestUrl, 'https://search.google.com/local/writereview?placeid=ChIJ123');
    assert.strictEqual(normalized.reviewRating, 5);

    const legacy = core.mapLegacyLead({
        Name: 'Vikram Shah',
        Phone: '9820411223',
        GoogleReviewRequestAt: '2026-12-26T08:00:00.000Z',
        GoogleReviewStatus: 'RESPONDED',
        GoogleReviewUrl: 'https://search.google.com/local/writereview?placeid=ChIJ456',
        GoogleReviewRating: 4
    });
    assert.strictEqual(legacy.reviewRequestAt, '2026-12-26T08:00:00.000Z');
    assert.strictEqual(legacy.reviewRequestStatus, 'RESPONDED');
    assert.strictEqual(legacy.reviewRequestUrl, 'https://search.google.com/local/writereview?placeid=ChIJ456');
    assert.strictEqual(legacy.reviewRating, 4);

    const plain = core.normalizeV2Lead({ name: 'Plain Lead' });
    assert.strictEqual(plain.reviewRequestAt, '');
    assert.strictEqual(plain.reviewRequestStatus, 'NOT_REQUESTED');
    assert.strictEqual(plain.reviewRequestUrl, '');
    assert.strictEqual(plain.reviewRating, null);
    assert.strictEqual(core.mapLegacyLead({ Name: 'Old Lead', GoogleReviewRating: '9' }).reviewRating, 5);
});

if (process.exitCode) {
    console.error(`\n${passed} passed, failures present`);
} else {
    console.log(`\nAll ${passed} unit tests passed`);
}
