/**
 * ClientHub
 * Phase 7.1 - Safe Main-Thread WhatsApp Click-to-Chat Link Generator
 */

(function (globalScope) {
    'use strict';

    const DEFAULT_WHATSAPP_TEMPLATE = 'Hi {{Name}}, following up from ClientHub regarding {{Business}}. Let me know a good time to connect.';
    const MAX_WHATSAPP_TEXT_LENGTH = 900;

    function cleanText(value) {
        if (typeof value !== 'string') return '';
        return value.trim().replace(/\s+/g, ' ');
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

    function formatWhatsAppOutreachMessage(lead, options) {
        const rec = lead && typeof lead === 'object' ? lead : {};
        const opts = options && typeof options === 'object' ? options : {};
        const template = typeof opts.template === 'string' && opts.template.trim()
            ? opts.template
            : DEFAULT_WHATSAPP_TEMPLATE;

        const tokens = {
            Name: cleanText(rec.Name || rec.name || 'there'),
            Business: cleanText(rec.Business || rec.business || rec.company || 'your business'),
            Phone: cleanText(rec.Phone || rec.phone || ''),
            Email: cleanText(rec.Email || rec.email || ''),
            City: cleanText(rec.City || rec.city || ''),
            Niche: cleanText(rec.Niche || rec.niche || ''),
            Status: cleanText(rec.Status || rec.status || 'NEW'),
            FollowUpDate: cleanText(rec.FollowUpDate || rec.followUpDate || '')
        };

        let message = template;
        for (const [key, val] of Object.entries(tokens)) {
            const pattern = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'g');
            message = message.replace(pattern, val);
        }

        message = cleanText(message.replace(/\s{2,}/g, ' '));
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

    const api = {
        DEFAULT_WHATSAPP_TEMPLATE,
        MAX_WHATSAPP_TEXT_LENGTH,
        normalizeWhatsAppPhone,
        formatWhatsAppOutreachMessage,
        buildWhatsAppChatUrl
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubWhatsAppLink = api;
})(typeof window !== 'undefined' ? window : globalThis);
