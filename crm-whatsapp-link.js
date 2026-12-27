/**
 * ClientHub
 * Phase 7.1 - Safe Main-Thread WhatsApp Click-to-Chat Link Generator
 * Phase 16.1 - Outreach preset packs, cadence, context tokens and reply readiness
 */

(function (globalScope) {
    'use strict';

    const DEFAULT_WHATSAPP_TEMPLATE = "Hi {{Name}}, following up about {{Business}}. I wanted to make sure your enquiry doesn't get lost in a busy week. Would it be useful if I sent a short summary of the next steps?";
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
            touchStage: "Day 0",
            template: "Hi {{name}}, great meeting you at {{event}} today! ({{hook}}) Would it be useful if I sent a quick summary of our chat so the leads you collected for {{company}} don't go cold?"
        }),
        Object.freeze({
            id: 'event_day3',
            pack: 'event',
            packLabel: 'Event & Expo',
            label: 'Value Follow-Up',
            touchStage: "Day 3",
            template: 'Hi {{name}}, quick follow-up after {{event}}. One idea for {{company}}: note the next step for each expo contact while the conversation is still fresh. Quick example from a fellow founder: {{proof}}. Worth a 2-line breakdown?'
        }),
        Object.freeze({
            id: 'event_day7',
            pack: 'event',
            packLabel: 'Event & Expo',
            label: 'Graceful Close',
            touchStage: "Day 7",
            template: 'Hi {{name}}, last note from my side after {{event}}. If follow-ups are not a priority for {{company}} right now, no stress at all—should I check back next month?'
        }),
        Object.freeze({
            id: 'founder_day0',
            pack: 'founder',
            packLabel: 'Founder & SaaS',
            label: 'Mutual Builder Intro',
            touchStage: "Day 0",
            template: "Hi {{name}}, great connecting about {{company}} ({{hook}}). I had one quick thought on turning networking introductions into real conversations instead of forgotten contacts. Would you be open to swapping notes?"
        }),
        Object.freeze({
            id: 'founder_day3',
            pack: 'founder',
            packLabel: 'Founder & SaaS',
            label: 'Proof Point',
            touchStage: "Day 3",
            template: "Hi {{name}}, quick follow-up for {{company}}. Quick example from a fellow founder: {{proof}}. Would a simple checklist for turning introductions into discovery conversations be useful?"
        }),
        Object.freeze({
            id: 'founder_day7',
            pack: 'founder',
            packLabel: 'Founder & SaaS',
            label: 'Graceful Close',
            touchStage: "Day 7",
            template: "Hi {{name}}, last note for now—if keeping introductions and follow-ups organized isn't a priority for {{company}} yet, no worries at all. Should I check back next month?"
        }),
        Object.freeze({
            id: 'msme_day0',
            pack: 'msme',
            packLabel: 'MSME & Local Business',
            label: 'Direct Value Opener',
            touchStage: "Day 0",
            template: 'Hi {{name}}, nice connecting regarding {{company}}. If buyer enquiries or quotations slip through after a busy week, I can share a simple way to keep every follow-up in one place and know the next step. Would that be useful?'
        }),
        Object.freeze({
            id: 'msme_day3',
            pack: 'msme',
            packLabel: 'MSME & Local Business',
            label: 'Simple Case Note',
            touchStage: "Day 3",
            template: "Hi {{name}}, sharing a quick result—{{proof}}. If you'd like, I can send a simple follow-up checklist so {{company}} keeps buyer enquiries and quotations moving. Just reply YES if useful."
        }),
        Object.freeze({
            id: 'msme_day7',
            pack: 'msme',
            packLabel: 'MSME & Local Business',
            label: 'Graceful Close',
            touchStage: "Day 7",
            template: "Hi {{name}}, last note from my side for {{company}}. If organising enquiry follow-ups isn't a priority right now, no stress—should I check back next month?"
        }),
        Object.freeze({
            id: 'INTRO_FOLLOW_UP',
            pack: 'custom',
            packLabel: 'Custom',
            label: 'Initial Intro & Follow-Up',
            touchStage: "Day 0",
            template: DEFAULT_WHATSAPP_TEMPLATE
        }),

        /* MSME Hinglish pack */
        Object.freeze({
            id: 'msme_hinglish_day0',
            pack: 'msme_hinglish',
            packLabel: 'MSME Hinglish',
            label: 'Hinglish Handshake',
            touchStage: 'Day 0',
            template: 'Hi {{name}} ji, {{event}} mein aapse milkar achha laga! ({{hook}}) {{company}} ke buyer enquiries aur quotations ka follow-up agar busy week mein mushkil hota hai, toh main ek simple tarika bata sakta hoon jisse next step saaf rahe. Batayiyega, useful lagega?'
        }),

        Object.freeze({
            id: 'msme_hinglish_day3',
            pack: 'msme_hinglish',
            packLabel: 'MSME Hinglish',
            label: 'Hinglish Value Follow-Up',
            touchStage: 'Day 3',
            template: 'Hi {{name}} ji, {{company}} ke liye ek quick result—{{proof}}. Agar buyer enquiries aur quotations ka follow-up simple tarike se organize karna ho, toh bas YES reply kar dijiye.'
        }),

        Object.freeze({
            id: 'msme_hinglish_day7',
            pack: 'msme_hinglish',
            packLabel: 'MSME Hinglish',
            label: 'Hinglish Graceful Close',
            touchStage: 'Day 7',
            template: 'Hi {{name}} ji, {{event}} ke baad mera yeh last follow-up hai. Samajhta hoon {{company}} mein kaam busy rehta hai—agar enquiry follow-ups ko organize karna abhi priority nahi hai toh bilkul koi baat nahi. Not relevant? Reply STOP aur main dubara message nahi karunga.'
        }),

        /* Founder Email pack (channel: email) */
        Object.freeze({
            id: 'email_founder_day0',
            pack: 'email_founder',
            packLabel: 'Founder Email',
            label: 'Founder Day 0 Email',
            touchStage: 'Day 0',
            channel: 'email',
            emailSubject: 'Great meeting you at {{event}}',
            template: 'Hi {{name}},\n\nIt was great meeting you at {{event}} today. I enjoyed hearing about {{hook}} and what you are building at {{company}}.\n\nSince you prefer email over WhatsApp, I am following up here instead. I am building ClientHub, a lightweight, offline-first PWA that turns visiting cards into organized follow-ups so founders do not lose track of event leads.\n\nIf you are open to it, I would love to swap notes or share a quick 2-minute walkthrough sometime next week. Just reply to this email whenever it is convenient.'
        }),

        Object.freeze({
            id: 'email_founder_day3',
            pack: 'email_founder',
            packLabel: 'Founder Email',
            label: 'Founder Day 3 Email',
            touchStage: 'Day 3',
            channel: 'email',
            emailSubject: 'Quick follow-up for {{company}}',
            template: 'Hi {{name}},\n\nQuick follow-up after {{event}} — I wanted to share one practical takeaway that might be useful for {{company}}: {{proof}}.\n\nWith ClientHub, founders can scan visiting cards offline and queue structured Day 0–7 follow-ups without manual data entry or risking spam flags.\n\nIf a 2-minute walkthrough would be helpful, just reply YES and I will send over a quick link. No stress at all if timing is tight right now.'
        }),

        Object.freeze({
            id: 'email_founder_day7',
            pack: 'email_founder',
            packLabel: 'Founder Email',
            label: 'Founder Day 7 Email',
            touchStage: 'Day 7',
            channel: 'email',
            emailSubject: 'Closing the loop — {{company}}',
            template: 'Hi {{name}},\n\nWrapping up my follow-ups from {{event}}, so this will be my last note for now.\n\nI know things move fast at {{company}} — if capturing event leads or streamlining WhatsApp follow-ups is not a priority right now, no stress at all.\n\nIf timing opens up later, just reply to this thread and I will be happy to share a quick look at ClientHub. Wishing you and the team the best!'
        }),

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

    function buildEmailFallbackUrl(lead, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const rec = lead && typeof lead === 'object' ? lead : {};
        
        // Skip if no email address
        if (!rec.Email) {
            return null;
        }
        
        const stage = rec.OutreachStage || 'new';
        
        // Determine subject based on outreach stage
        let subject;
        if (stage === 'day0_sent' || stage === 'day0') {
            subject = 'Great meeting you at {{event}}'.replace('{{event}}', (rec.Event || rec.event || rec.EventName || ''));
            if (!subject || subject.trim() === '{{event}}') {
                subject = 'Great connecting — {{company}}'.replace('{{company}}', rec.Business || rec.Company || '');
            }
        } else if (stage === 'day3_sent' || stage === 'day3') {
            subject = 'Quick follow-up for {{company}}'.replace('{{company}}', rec.Business || rec.Company || '');
        } else if (stage === 'day7_sent' || stage === 'day7') {
            subject = 'Closing the loop — {{company}}'.replace('{{company}}', rec.Business || rec.Company || '');
        } else {
            subject = 'Quick follow-up';
        }
        
        // Build body from the template with token interpolation
        const template = typeof opts.template === 'string' && opts.template.trim()
            ? opts.template
            : 'Hi {{name}}, quick follow-up—{{proof}}.';
        
        const values = {
            Name: rec.Name || rec.name || '',
            Company: rec.Business || rec.Company || '',
            Event: rec.Event || rec.event || '',
            Hook: rec.Hook || rec.hook || '',
            Proof: rec.Proof || rec.proof || ''
        };
        
        let message = template;
        for (const [canonical, names] of Object.entries({
            Name: ['Name', 'name'],
            Company: ['Business', 'business', 'Company', 'company'],
            Event: ['Event', 'event'],
            Hook: ['Hook', 'hook'],
            Proof: ['Proof', 'proof']
        })) {
            for (const name of names) {
                const pattern = new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`, 'gi');
                message = message.replace(pattern, values[canonical] || '');
            }
        }
        
        // Clean up optional tokens
        message = message
            .replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, '')
            .replace(/\(\s*\)/g, '')
            .replace(/\s+([,.;:!?])/g, '')
            .replace(/\s*[—–-]\s*(?=[,.;:!?]|$)/g, '')
            .replace(/\s{2,}/g, ' ');
        
        message = message.trim();
        
        // Append sign-off
        const signOff = '\n\nBest,\n';
        const fullBody = message + signOff;
        
        const encodedBody = encodeURIComponent(fullBody);
        const encodedSubject = encodeURIComponent(subject);
        
        return 'mailto:?subject=' + encodedSubject + '&body=' + encodedBody;
    }

    function sendEmailFallback(lead, options) {
        // Use the lead from options or global state
        const rec = lead || (window && window.lead ? window.lead : {});
        
        // Determine outreach stage
        const stage = rec.OutreachStage || (window && window.outreachStage ? window.outreachStage : 'new');
        
        // Build email subject based on stage
        let subject;
        if (stage === 'day0_sent' || stage === 'day0') {
            subject = "Great meeting you at {{event}}".replace("{{event}}", rec.Event || rec.event || '');
            if (!subject || subject.trim() === "{{event}}") {
                subject = "Great connecting — {{company}}".replace("{{company}}", rec.Business || rec.Company || '');
            }
        } else if (stage === 'day3_sent' || stage === 'day3') {
            subject = "Quick follow-up for {{company}}".replace("{{company}}", rec.Business || rec.Company || '');
        } else if (stage === 'day7_sent' || stage === 'day7') {
            subject = "Closing the loop — {{company}}".replace("{{company}}", rec.Business || rec.Company || '');
        } else {
            subject = "Follow-up";
        }
        
        // Build body from template with token interpolation
        const template = options && options.template 
            ? options.template 
            : (rec.template || "Hi {{name}}, quick follow-up—{{proof}}.");
        
        const values = {
            Name: rec.Name || rec.name || '',
            Company: rec.Business || rec.Company || '',
            Event: rec.Event || rec.event || '',
            Hook: rec.Hook || rec.hook || '',
            Proof: rec.Proof || rec.proof || ''
        };
        
        let message = template;
        for (const [canonical, names] of Object.entries({
            Name: ['Name', 'name'],
            Company: ['Business', 'business', 'Company', 'company'],
            Event: ['Event', 'event'],
            Hook: ['Hook', 'hook'],
            Proof: ['Proof', 'proof']
        })) {
            for (const name of names) {
                const pattern = new RegExp("\\{\\{\\s*" + name + "\\s*\\}\\}", "gi");
                message = message.replace(pattern, values[canonical] || "");
            }
        }
        
        // Clean up optional tokens
        message = message
            .replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, "")
            .replace(/\(\s*\)/g, "")
            .replace(/\s+([,.;:!?])/g, "$1")
            .replace(/\s*[—–-]\s*(?=[,.;:!?]|$)/g, "")
            .replace(/\s{2,}/g, " ");
        
        message = message.trim();
        
        // Append sign-off
        const signOff = "\n\nBest,\n";
        const fullBody = message + signOff;
        
        // Encode and construct mailto: URL
        const encodedBody = encodeURIComponent(fullBody);
        const encodedSubject = encodeURIComponent(subject);
        
        // Navigate to mailto: URL
        window.location.href = "mailto:" + (rec.Email || "") + "?subject=" + encodedSubject + "&body=" + encodedBody;
        
        // Update outreach stage and due dates (advance to next stage)
        if (window && window.updateOutreachStage) {
            window.updateOutreachStage(stage, rec.ID);
        }
        
        // Increment preset opened counter
        if (window && window.incrementPresetOpened) {
            window.incrementPresetOpened(rec.WhatsAppPresetId || rec.presetId);
        }
        
        return true;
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
        buildEmailFallbackUrl,
        sendEmailFallback,
        getWhatsAppPresetById,
        getWhatsAppPresetsByPack,
        evaluateWhatsAppReplyReadiness
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubWhatsAppLink = api;
    globalScope.sendEmailFallback = sendEmailFallback;
    globalScope.buildEmailFallbackUrl = buildEmailFallbackUrl;
})(typeof window !== 'undefined' ? window : globalThis);
