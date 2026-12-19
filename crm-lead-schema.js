/**
 * ClientHub
 * Phase 6.1 - Canonical CRM Lead Schema & Pure Helpers (Main Thread)
 */

(function (globalScope) {
    'use strict';

    const CRM_LEAD_STATUSES = Object.freeze([
        'NEW',
        'CONTACTED',
        'FOLLOW_UP',
        'QUALIFIED',
        'WON',
        'LOST'
    ]);

    function cleanSingleLine(value) {
        if (typeof value !== 'string') return '';
        return value.trim().replace(/\s+/g, ' ');
    }

    function cleanMultiline(value) {
        if (typeof value !== 'string') return '';
        return value.replace(/\r\n/g, '\n').trim();
    }

    function normalizePhoneValue(value) {
        const cleaned = cleanSingleLine(value);
        if (!cleaned) return '';
        const hasPlus = cleaned.startsWith('+');
        const digitsOnly = cleaned.replace(/[^0-9]/g, '');
        if (!digitsOnly) return '';
        return hasPlus ? `+${digitsOnly}` : digitsOnly;
    }

    function normalizeFollowUpDate(value) {
        const cleaned = cleanSingleLine(value);
        if (!cleaned) return '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
            return cleaned;
        }
        const parsed = new Date(cleaned);
        if (Number.isNaN(parsed.getTime())) {
            return '';
        }
        return parsed.toISOString().slice(0, 10);
    }

    function normalizeStatus(value) {
        const upper = cleanSingleLine(value).toUpperCase().replace(/\s+/g, '_');
        return CRM_LEAD_STATUSES.includes(upper) ? upper : 'NEW';
    }

    function generateLeadId(nowIso) {
        const stamp = nowIso.replace(/[^0-9]/g, '').slice(0, 14);
        const rand = Math.random().toString(36).slice(2, 8);
        return `lead_${stamp}_${rand}`;
    }

    function createCrmLeadRecord(input, options) {
        const src = input && typeof input === 'object' ? input : {};
        const opts = options && typeof options === 'object' ? options : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();

        const rawId = cleanSingleLine(src.ID || src.id || '');
        const record = {
            ID: rawId || generateLeadId(nowIso),
            Name: cleanSingleLine(src.Name || src.name || ''),
            Business: cleanSingleLine(src.Business || src.business || src.company || ''),
            Phone: normalizePhoneValue(src.Phone || src.phone || ''),
            Email: cleanSingleLine(src.Email || src.email || '').toLowerCase(),
            City: cleanSingleLine(src.City || src.city || ''),
            Niche: cleanSingleLine(src.Niche || src.niche || ''),
            Status: normalizeStatus(src.Status || src.status || 'NEW'),
            OutreachStage: src.OutreachStage || 'new',
            LastContactedAt: src.LastContactedAt || null,
            LastChannel: src.LastChannel || null,
            NextFollowUpAt: src.NextFollowUpAt || null,
            Notes: cleanMultiline(src.Notes || src.notes || ''),
            FollowUpDate: normalizeFollowUpDate(src.FollowUpDate || src.followUpDate || ''),
            CreatedAt: cleanSingleLine(src.CreatedAt || src.createdAt || '') || nowIso,
            UpdatedAt: cleanSingleLine(src.UpdatedAt || src.updatedAt || '') || nowIso,
            Source: cleanSingleLine(src.Source || src.source || 'MANUAL'),
            Confidence: typeof src.Confidence === 'number'
                ? src.Confidence
                : (typeof src.confidence === 'number' ? src.confidence : null),
            GoogleReviewRequestAt: cleanSingleLine(src.GoogleReviewRequestAt || src.googleReviewRequestAt || ''),
            GoogleReviewStatus: cleanSingleLine(src.GoogleReviewStatus || src.googleReviewStatus || 'NOT_REQUESTED').toUpperCase(),
            GoogleReviewRating: typeof (src.GoogleReviewRating ?? src.googleReviewRating) === 'number'
                ? Math.max(0, Math.min(5, Number(src.GoogleReviewRating ?? src.googleReviewRating)))
                : null,
            GoogleReviewUrl: cleanSingleLine(src.GoogleReviewUrl || src.googleReviewUrl || '')
        };

        return normalizeCrmLeadRecord(record, { nowIso: record.UpdatedAt });
    }

    function normalizeCrmLeadRecord(record, options) {
        const rec = record && typeof record === 'object' ? record : {};
        const opts = options && typeof options === 'object' ? options : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();

        const id = cleanSingleLine(rec.ID || rec.id || '') || generateLeadId(nowIso);
        const createdAt = cleanSingleLine(rec.CreatedAt || rec.createdAt || '') || nowIso;
        const updatedAt = cleanSingleLine(rec.UpdatedAt || rec.updatedAt || '') || createdAt;

        return {
            ID: id,
            Name: cleanSingleLine(rec.Name),
            Business: cleanSingleLine(rec.Business),
            Phone: normalizePhoneValue(rec.Phone),
            Email: cleanSingleLine(rec.Email).toLowerCase(),
            City: cleanSingleLine(rec.City),
            Niche: cleanSingleLine(rec.Niche),
            Status: normalizeStatus(rec.Status),
            OutreachStage: rec.OutreachStage || 'new',
            LastContactedAt: rec.LastContactedAt,
            LastChannel: rec.LastChannel || null,
            NextFollowUpAt: rec.NextFollowUpAt || null,
            Notes: cleanMultiline(rec.Notes),
            FollowUpDate: normalizeFollowUpDate(rec.FollowUpDate),
            CreatedAt: createdAt,
            UpdatedAt: updatedAt,
            Source: cleanSingleLine(rec.Source || 'MANUAL') || 'MANUAL',
            Confidence: typeof rec.Confidence === 'number' && Number.isFinite(rec.Confidence)
                ? rec.Confidence
                : null,
            GoogleReviewRequestAt: cleanSingleLine(rec.GoogleReviewRequestAt || rec.googleReviewRequestAt || ''),
            GoogleReviewStatus: cleanSingleLine(rec.GoogleReviewStatus || rec.googleReviewStatus || 'NOT_REQUESTED').toUpperCase(),
            GoogleReviewRating: typeof (rec.GoogleReviewRating ?? rec.googleReviewRating) === 'number'
                ? Math.max(0, Math.min(5, Number(rec.GoogleReviewRating ?? rec.googleReviewRating)))
                : null,
            GoogleReviewUrl: cleanSingleLine(rec.GoogleReviewUrl || rec.googleReviewUrl || '')
        };
    }

    function mapOcrLeadToCrmRecord(ocrLead, ocrContext, options) {
        const leadObj = ocrLead && typeof ocrLead === 'object' ? ocrLead : {};
        const ctx = ocrContext && typeof ocrContext === 'object' ? ocrContext : {};
        const validation = ctx.validation && typeof ctx.validation === 'object' ? ctx.validation : {};
        const extra = ctx.extra && typeof ctx.extra === 'object' ? ctx.extra : {};

        const rawExcerpt = cleanMultiline(leadObj.rawText || ctx.text || '');
        const existingNotes = cleanMultiline(extra.Notes || extra.notes || '');
        const mergedNotes = existingNotes
            ? (rawExcerpt && !existingNotes.includes(rawExcerpt) ? `${existingNotes}\n---\nOCR:\n${rawExcerpt}` : existingNotes)
            : (rawExcerpt ? `OCR Text:\n${rawExcerpt}` : '');

        return createCrmLeadRecord({
            ID: extra.ID || extra.id || '',
            Name: extra.Name || leadObj.name || '',
            Business: extra.Business || leadObj.company || '',
            Phone: extra.Phone || leadObj.phone || '',
            Email: extra.Email || leadObj.email || '',
            City: extra.City || '',
            Niche: extra.Niche || '',
            Status: extra.Status || 'NEW',
            Notes: mergedNotes,
            FollowUpDate: extra.FollowUpDate || '',
            Source: extra.Source || 'OCR_SCAN',
            Confidence: typeof validation.confidence === 'number' ? validation.confidence : null
        }, options);
    }

    const api = {
        CRM_LEAD_STATUSES,
        createCrmLeadRecord,
        normalizeCrmLeadRecord,
        mapOcrLeadToCrmRecord
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubLeadSchema = api;
})(typeof window !== 'undefined' ? window : globalThis);