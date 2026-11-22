/**
 * ClientHub
 * Phase 6.3 - Deterministic CRM Lead Deduplication & Merge Helpers (Main Thread)
 */

(function (globalScope) {
    'use strict';

    function cleanSingleLine(value) {
        if (typeof value !== 'string') return '';
        return value.trim().replace(/\s+/g, ' ');
    }

    function cleanMultiline(value) {
        if (typeof value !== 'string') return '';
        return value.replace(/\r\n/g, '\n').trim();
    }

    function normalizeEmailKey(value) {
        return cleanSingleLine(value).toLowerCase();
    }

    function normalizePhoneKey(value) {
        const cleaned = cleanSingleLine(value);
        if (!cleaned) return '';
        const hasPlus = cleaned.startsWith('+');
        const digits = cleaned.replace(/[^0-9]/g, '');
        if (!digits) return '';
        return hasPlus ? `+${digits}` : digits;
    }

    function normalizeTextKey(value) {
        return cleanSingleLine(value).toLowerCase();
    }

    function resolveSchemaHelper(options) {
        const opts = options && typeof options === 'object' ? options : {};
        if (opts.schema && typeof opts.schema.normalizeCrmLeadRecord === 'function') {
            return opts.schema;
        }
        if (globalScope.ClientHubLeadSchema && typeof globalScope.ClientHubLeadSchema.normalizeCrmLeadRecord === 'function') {
            return globalScope.ClientHubLeadSchema;
        }
        if (typeof require === 'function') {
            try {
                return require('./crm-lead-schema.js');
            } catch (_err) {
                return null;
            }
        }
        return null;
    }

    function toNormalizedLead(input, options) {
        const schema = resolveSchemaHelper(options);
        if (schema && typeof schema.createCrmLeadRecord === 'function') {
            return schema.createCrmLeadRecord(input, options);
        }
        const raw = input && typeof input === 'object' ? input : {};
        return {
            ID: cleanSingleLine(raw.ID || raw.id || ''),
            Name: cleanSingleLine(raw.Name || raw.name || ''),
            Business: cleanSingleLine(raw.Business || raw.business || raw.company || ''),
            Phone: normalizePhoneKey(raw.Phone || raw.phone || ''),
            Email: normalizeEmailKey(raw.Email || raw.email || ''),
            City: cleanSingleLine(raw.City || raw.city || ''),
            Niche: cleanSingleLine(raw.Niche || raw.niche || ''),
            Status: cleanSingleLine(raw.Status || raw.status || 'NEW').toUpperCase() || 'NEW',
            Notes: cleanMultiline(raw.Notes || raw.notes || ''),
            FollowUpDate: cleanSingleLine(raw.FollowUpDate || raw.followUpDate || ''),
            CreatedAt: cleanSingleLine(raw.CreatedAt || raw.createdAt || ''),
            UpdatedAt: cleanSingleLine(raw.UpdatedAt || raw.updatedAt || ''),
            Source: cleanSingleLine(raw.Source || raw.source || 'MANUAL') || 'MANUAL',
            Confidence: typeof raw.Confidence === 'number' ? raw.Confidence : null
        };
    }

    function findDuplicateLead(candidate, existingLeads, options) {
        const cand = toNormalizedLead(candidate, options);
        const list = Array.isArray(existingLeads) ? existingLeads : [];

        const candId = cleanSingleLine(cand.ID);
        const candEmail = normalizeEmailKey(cand.Email);
        const candPhone = normalizePhoneKey(cand.Phone);
        const candName = normalizeTextKey(cand.Name);
        const candBusiness = normalizeTextKey(cand.Business);

        for (const rawExisting of list) {
            if (!rawExisting || typeof rawExisting !== 'object') continue;
            const existing = toNormalizedLead(rawExisting, options);

            if (candId && existing.ID && candId === existing.ID) {
                return { match: existing, matchReason: 'ID', isDuplicate: true };
            }
        }

        for (const rawExisting of list) {
            if (!rawExisting || typeof rawExisting !== 'object') continue;
            const existing = toNormalizedLead(rawExisting, options);

            if (candEmail && existing.Email && candEmail === existing.Email) {
                return { match: existing, matchReason: 'EMAIL', isDuplicate: true };
            }
        }

        for (const rawExisting of list) {
            if (!rawExisting || typeof rawExisting !== 'object') continue;
            const existing = toNormalizedLead(rawExisting, options);

            if (candPhone && existing.Phone && candPhone === existing.Phone) {
                return { match: existing, matchReason: 'PHONE', isDuplicate: true };
            }
        }

        for (const rawExisting of list) {
            if (!rawExisting || typeof rawExisting !== 'object') continue;
            const existing = toNormalizedLead(rawExisting, options);

            const exName = normalizeTextKey(existing.Name);
            const exBusiness = normalizeTextKey(existing.Business);
            if (candName && candBusiness && exName && exBusiness && candName === exName && candBusiness === exBusiness) {
                return { match: existing, matchReason: 'NAME_BUSINESS', isDuplicate: true };
            }
        }

        return { match: null, matchReason: null, isDuplicate: false };
    }

    function mergeNotes(existingNotes, incomingNotes) {
        const base = cleanMultiline(existingNotes);
        const next = cleanMultiline(incomingNotes);
        if (!base) return next;
        if (!next || base.includes(next)) return base;
        return `${base}\n---\n${next}`;
    }

    function mergeCrmLeadRecords(existingLead, incomingLead, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();

        const base = toNormalizedLead(existingLead, { nowIso });
        const incoming = toNormalizedLead(incomingLead, { nowIso });

        const chosenStatus = incoming.Status && incoming.Status !== 'NEW'
            ? incoming.Status
            : (base.Status || 'NEW');

        const mergedConfidence = typeof incoming.Confidence === 'number' && Number.isFinite(incoming.Confidence)
            ? incoming.Confidence
            : base.Confidence;

        const merged = {
            ID: base.ID || incoming.ID,
            Name: incoming.Name || base.Name,
            Business: incoming.Business || base.Business,
            Phone: incoming.Phone || base.Phone,
            Email: incoming.Email || base.Email,
            City: incoming.City || base.City,
            Niche: incoming.Niche || base.Niche,
            Status: chosenStatus,
            Notes: mergeNotes(base.Notes, incoming.Notes),
            FollowUpDate: incoming.FollowUpDate || base.FollowUpDate,
            CreatedAt: base.CreatedAt || incoming.CreatedAt || nowIso,
            UpdatedAt: nowIso,
            Source: incoming.Source || base.Source || 'MANUAL',
            Confidence: mergedConfidence
        };

        const schema = resolveSchemaHelper(opts);
        if (schema && typeof schema.normalizeCrmLeadRecord === 'function') {
            return schema.normalizeCrmLeadRecord(merged, { nowIso });
        }
        return merged;
    }

    function prepareLeadForSave(candidate, existingLeads, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();

        const normalizedCandidate = toNormalizedLead(candidate, { nowIso });
        const found = findDuplicateLead(normalizedCandidate, existingLeads, { nowIso });

        if (found.isDuplicate && found.match) {
            const mergedRecord = mergeCrmLeadRecords(found.match, normalizedCandidate, { nowIso });
            return {
                record: mergedRecord,
                isDuplicate: true,
                matchReason: found.matchReason,
                matchedLeadId: found.match.ID
            };
        }

        return {
            record: normalizedCandidate,
            isDuplicate: false,
            matchReason: null,
            matchedLeadId: null
        };
    }

    const api = {
        normalizeEmailKey,
        normalizePhoneKey,
        normalizeTextKey,
        findDuplicateLead,
        mergeCrmLeadRecords,
        prepareLeadForSave
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubLeadDedup = api;
})(typeof window !== 'undefined' ? window : globalThis);