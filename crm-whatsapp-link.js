/**
 * ClientHub
 * Phase 7.1 - Safe Main-Thread WhatsApp Click-to-Chat Link Generator
 * Phase 16.1 - Outreach preset packs, cadence, context tokens and reply readiness
 */

(function (globalScope) {
    'use strict';

    const DEFAULT_WHATSAPP_TEMPLATE = 'Hi {{Name}}, following up from ClientHub regarding {{Business}}. Let me know a good time to connect.';
    const MAX_WHATSAPP_TEXT_LENGTH = 900;

    const WHATSAPP_OUTREACH_PACKS = Object.freeze([
        Object.freeze({ id: 'event', label: 'Event & Expo', hint: 'Same-day handshake to graceful close' }),
        Object.freeze({ id: 'founder', label: 'Founder & SaaS', hint: 'Builder-to-builder follow-up' }),
        Object.freeze({ id: 'msme', label: 'MSME & Local Business', hint: 'Direct value for local owners' }),
        Object.freeze({ id: 'custom', label: 'Custom', hint: 'Your saved presets' })
    ]);

    const WHATSAPP_OUTREACH_PRESETS = Object.freeze([
        Object.freeze({
            id: 'event_day0',
            pack: 'event',
            packLabel: 'Event & Expo',
            label: 'Same-Day Handshake',
            touchStage: 'Day 0',
            template: 'Hi {{name}}, great meeting you at {{event}} today! {{hook}} Happy to stay connected—what are you focusing on most at {{company}} right now?'
        }),
        Object.freeze({
            id: 'event_day3',
            pack: 'event',
            packLabel: 'Event & Expo',
            label: 'Value Follow-Up',
            touchStage: 'Day 3',
            template: 'Hi {{name}}, quick thought after {{event}}—{{proof}}. Happy to share a 2-line breakdown if useful for {{company}}?'
        }),
        Object.freeze({
            id: 'event_day7',
            pack: 'event',
            packLabel: 'Event & Expo',
            label: 'Graceful Close',
            touchStage: 'Day 7',
            template: 'Hi {{name}}, last note from my side after {{event}}. If timing is off, no stress at all—should I check back next month?'
        }),
        Object.freeze({
            id: 'founder_day0',
            pack: 'founder',
            packLabel: 'Founder & SaaS',
            label: 'Mutual Builder Intro',
            touchStage: 'Day 0',
            template: "Hi {{name}}, noticed what you're building at {{company}} ({{hook}}). We built a lightweight offline tool for founder follow-ups on WhatsApp. Open to swapping notes?"
        }),
        Object.freeze({
            id: 'founder_day3',
            pack: 'founder',
            packLabel: 'Founder & SaaS',
            label: 'Proof Point',
            touchStage: 'Day 3',
            template: "Hi {{name}}, quick example from a fellow founder: {{proof}}. Worth a 5-min look? Just reply YES and I'll send a short demo."
        }),
        Object.freeze({
            id: 'founder_day7',
            pack: 'founder',
            packLabel: 'Founder & SaaS',
            label: 'Graceful Close',
            touchStage: 'Day 7',
            template: "Hi {{name}}, last note for now—if {{company}}'s timing isn't right, no worries at all. Should I check back next month?"
        }),
        Object.freeze({
            id: 'msme_day0',
            pack: 'msme',
            packLabel: 'MSME & Local Business',
            label: 'Direct Value Opener',
            touchStage: 'Day 0',
            template: 'Hi {{name}}, nice connecting regarding {{company}}. We help businesses turn visiting cards into instant WhatsApp follow-ups without manual typing. Want to see how it works?'
        }),
        Object.freeze({
            id: 'msme_day3',
            pack: 'msme',
            packLabel: 'MSME & Local Business',
            label: 'Simple Case Note',
            touchStage: 'Day 3',
            template: "Hi {{name}}, sharing a quick result—{{proof}}. Reply YES if you'd like me to share how to set this up for {{company}}."
        }),
        Object.freeze({
            id: 'msme_day7',
            pack: 'msme',
            packLabel: 'MSME & Local Business',
            label: 'Graceful Close',
            touchStage: 'Day 7',
            template: "Hi {{name}}, last note from my side for {{company}}. If now isn't the right time, no stress—should I check back next month?"
        }),
        Object.freeze({
            id: 'INTRO_FOLLOW_UP',
            pack: 'custom',
            packLabel: 'Custom',
            label: 'Initial Intro & Follow-Up',
            touchStage: 'Day 0',
            template: DEFAULT_WHATSAPP_TEMPLATE
        })
    ]);

    const SPAM_PATTERNS = Object.freeze(['just checking in', 'just following up', 'bumping this', '10x']);

    function cleanText(value) {
        if (typeof value !== 'string') return '';
        return value.trim().replace(/\s+/g, ' ');
    }

    function firstValue(rec, opts, keys, fallback) {
        for (const key of keys) {
            const value = rec && rec[key];
            if (typeof value === 'string' && value.trim()) return cleanText(value);
        }
        for (const key of keys) {
            const value = opts && opts[key];
            if (typeof value === 'string' && value.trim()) return cleanText(value);
        }
        return fallback || '';
    }

    function normalizeWhatsAppPhone(phone, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const defaultCountryCode = cleanText(opts.defaultCountryCode || '').replace(/[^0-9]/g, '');

        const raw = cleanText(phone);
        if (!raw) return '';

        let digits = raw.replace(/[^0-9]/g, '').replace(/^0+/, '');
        if (!digits) return '';

        if (digits.length === 10 && defaultCountryCode) {
            digits = `${defaultCountryCode}${digits}`;
        }

        if (digits.length < 7 || digits.length > 15) {
            return '';
        }

        return digits;
    }

    function resolveTokenValues(lead, options) {
        const rec = lead && typeof lead === 'object' ? lead : {};
        const opts = options && typeof options === 'object' ? options : {};

        return {
            Name: firstValue(rec, opts, ['Name', 'name'], 'there'),
            Business: firstValue(rec, opts, ['Business', 'business', 'Company', 'company'], 'your business'),
            Phone: firstValue(rec, opts, ['Phone', 'phone'], ''),
            Email: firstValue(rec, opts, ['Email', 'email'], ''),
            City: firstValue(rec, opts, ['City', 'city'], ''),
            Niche: firstValue(rec, opts, ['Niche', 'niche'], ''),
            Status: firstValue(rec, opts, ['Status', 'status'], 'NEW'),
            FollowUpDate: firstValue(rec, opts, ['FollowUpDate', 'followUpDate'], ''),
            JobTitle: firstValue(rec, opts, ['JobTitle', 'jobTitle', 'job_title', 'designation'], ''),
            Event: firstValue(rec, opts, ['Event', 'event'], ''),
            Hook: firstValue(rec, opts, ['Hook', 'hook', 'Note', 'note'], ''),
            Proof: firstValue(rec, opts, ['Proof', 'proof', 'Result', 'result'], '')
        };
    }

    function cleanOptionalContext(message, values) {
        let output = message;

        if (!values.Event) {
            output = output
                .replace(/\bat\s+\{\{\s*event\s*\}\}\s+today\b/gi, 'today')
                .replace(/\bafter\s+\{\{\s*event\s*\}\}/gi, 'recently')
                .replace(/\bfrom\s+\{\{\s*event\s*\}\}/gi, 'from the event')
                .replace(/\bregarding\s+\{\{\s*event\s*\}\}/gi, 'regarding the event')
                .replace(/\{\{\s*event\s*\}\}/gi, 'the event');
        }

        if (!values.Hook) {
            output = output
                .replace(/\(\s*\{\{\s*hook\s*\}\}\s*\)/gi, '')
                .replace(/\{\{\s*hook\s*\}\}/gi, '');
        }

        if (!values.Proof) {
            output = output
                .replace(/\bfrom a fellow founder:\s*\{\{\s*proof\s*\}\}/gi, 'from a fellow founder')
                .replace(/\bquick result\s*[—–-]\s*\{\{\s*proof\s*\}\}/gi, 'quick result')
                .replace(/\{\{\s*proof\s*\}\}/gi, 'a quick example');
        }

        if (!values.JobTitle) {
            output = output.replace(/\{\{\s*jobtitle\s*\}\}/gi, '');
        }

        return output;
    }

    function formatWhatsAppOutreachMessage(lead, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const template = typeof opts.template === 'string' && opts.template.trim()
            ? opts.template
            : DEFAULT_WHATSAPP_TEMPLATE;
        const values = resolveTokenValues(lead, opts);

        let message = cleanOptionalContext(template, values);

        const aliases = {
            Name: ['Name', 'name'],
            Business: ['Business', 'business', 'Company', 'company'],
            Phone: ['Phone', 'phone'],
            Email: ['Email', 'email'],
            City: ['City', 'city'],
            Niche: ['Niche', 'niche'],
            Status: ['Status', 'status'],
            FollowUpDate: ['FollowUpDate', 'followUpDate'],
            JobTitle: ['JobTitle', 'jobTitle', 'job_title'],
            Event: ['Event', 'event'],
            Hook: ['Hook', 'hook'],
            Proof: ['Proof', 'proof']
        };

        for (const [canonical, names] of Object.entries(aliases)) {
            for (const name of names) {
                const pattern = new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`, 'gi');
                message = message.replace(pattern, values[canonical] || '');
            }
        }

        // Unresolved optional / custom tokens never leak into a wa.me URL.
        message = message
            .replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, '')
            .replace(/\(\s*\)/g, '')
            .replace(/\s+([,.;:!?])/g, '$1')
            .replace(/\s*[—–-]\s*(?=[,.;:!?]|$)/g, '')
            .replace(/\s{2,}/g, ' ');

        message = cleanText(message);
        if (message.length > MAX_WHATSAPP_TEXT_LENGTH) {
            message = message.slice(0, MAX_WHATSAPP_TEXT_LENGTH).trim();
        }

        return message;
    }

    function buildWhatsAppChatUrl(lead, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const rec = lead && typeof lead === 'object' ? lead : {};
        const phoneDigits = normalizeWhatsAppPhone(rec.Phone || rec.phone || '', opts);

        if (!phoneDigits) {
            return null;
        }

        const baseUrl = `https://wa.me/${phoneDigits}`;
        const includeText = opts.includeText !== false;

        if (!includeText) {
            return baseUrl;
        }

        const text = formatWhatsAppOutreachMessage(rec, opts);
        if (!text) {
            return baseUrl;
        }

        const encoded = encodeURIComponent(text);
        const fullUrl = `${baseUrl}?text=${encoded}`;

        try {
            const parsed = new URL(fullUrl);
            if (parsed.protocol !== 'https:' || parsed.hostname !== 'wa.me') {
                return null;
            }
            return parsed.toString();
        } catch (_err) {
            return null;
        }
    }

    function getWhatsAppPresetById(presetId, customPresets) {
        const target = cleanText(presetId || '');
        if (!target) return null;
        const custom = Array.isArray(customPresets) ? customPresets : [];
        return WHATSAPP_OUTREACH_PRESETS.find((preset) => preset.id === target)
            || custom.find((preset) => preset && (preset.id === target || preset.ID === target))
            || null;
    }

    function getWhatsAppPresetsByPack(packId, customPresets) {
        const targetPack = cleanText(packId || 'custom');
        const custom = Array.isArray(customPresets) ? customPresets : [];
        const builtIns = WHATSAPP_OUTREACH_PRESETS.filter((preset) => {
            if (targetPack === 'custom') return preset.pack === 'custom';
            return preset.pack === targetPack;
        });

        const customMatches = custom.filter((preset) => {
            if (!preset) return false;
            if (targetPack === 'custom') return true;
            return cleanText(preset.pack || 'custom') === targetPack;
        });

        return builtIns.concat(customMatches);
    }

    function evaluateWhatsAppReplyReadiness(text) {
        const raw = typeof text === 'string' ? text : '';
        const wordCount = raw.trim() ? raw.trim().split(/\s+/).filter(Boolean).length : 0;
        let tone = 'success';
        let label = 'Concise';
        if (wordCount > 80) {
            tone = 'danger';
            label = 'Shorten for better replies';
        } else if (wordCount > 50) {
            tone = 'warning';
            label = 'Getting long';
        }

        const lower = raw.toLowerCase();
        const spamMatches = SPAM_PATTERNS.filter((phrase) => lower.includes(phrase));
        const spamHint = spamMatches.length
            ? 'Soft hint: lead with value instead of "just checking in", "just following up", "bumping this" or "10x".'
            : '';

        return { wordCount, tone, label, spamMatches, spamHint };
    }

    const api = {
        DEFAULT_WHATSAPP_TEMPLATE,
        MAX_WHATSAPP_TEXT_LENGTH,
        WHATSAPP_OUTREACH_PACKS,
        WHATSAPP_OUTREACH_PRESETS,
        normalizeWhatsAppPhone,
        formatWhatsAppOutreachMessage,
        buildWhatsAppChatUrl,
        getWhatsAppPresetById,
        getWhatsAppPresetsByPack,
        evaluateWhatsAppReplyReadiness
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubWhatsAppLink = api;
})(typeof window !== 'undefined' ? window : globalThis);
