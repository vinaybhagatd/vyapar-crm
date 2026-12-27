'use strict';

(function (globalScope) {
    'use strict';

    function cleanText(value) {
        if (typeof value !== 'string') return '';
        return value.trim().replace(/\s+/g, ' ');
    }

    function normalizeStatus(value) {
        return cleanText(value || 'NEW').toUpperCase();
    }

    function matchesCriteria(lead, criteria) {
        const rec = lead && typeof lead === 'object' ? lead : {};
        const crit = criteria && typeof criteria === 'object' ? criteria : {};

        // Leads already opened this session must leave the queue, otherwise
        // "Open Next" keeps returning the same lead and the session counter
        // (and the progress meter that reads it) can never reach the end.
        const excludeIds = Array.isArray(crit.excludeIds) ? crit.excludeIds : [];
        if (excludeIds.length > 0) {
            const id = cleanText(rec.ID || rec.id || '');
            if (id && excludeIds.some((candidate) => cleanText(candidate || '') === id)) {
                return false;
            }
        }

        const statusFilter = cleanText(crit.status || 'ALL').toUpperCase();
        if (statusFilter && statusFilter !== 'ALL' && normalizeStatus(rec.Status) !== statusFilter) {
            return false;
        }

        const dueOnOrBefore = cleanText(crit.dueOnOrBefore || '');
        if (dueOnOrBefore) {
            const followUp = cleanText(rec.FollowUpDate || rec.followUpDate || '');
            if (!followUp || followUp > dueOnOrBefore) {
                return false;
            }
        }

        const query = cleanText(crit.query || '').toLowerCase();
        if (query) {
            const haystack = [
                rec.ID,
                rec.Name,
                rec.Business,
                rec.Phone,
                rec.Email,
                rec.City,
                rec.Niche,
                rec.Status,
                rec.Notes
            ]
                .map((v) => cleanText(v || '').toLowerCase())
                .join(' ');
            if (!haystack.includes(query)) {
                return false;
            }
        }

        return true;
    }

    function buildOutreachQueueItems(leads, criteria, options) {
        const list = Array.isArray(leads) ? leads : [];
        const opts = options && typeof options === 'object' ? options : {};
        const linkApi = globalScope.ClientHubWhatsAppLink;

        const matched = list.filter((lead) => matchesCriteria(lead, criteria));
        const items = [];
        let eligibleCount = 0;
        let ineligibleCount = 0;

        matched.forEach((lead, index) => {
            const rec = lead && typeof lead === 'object' ? lead : {};
            let url = null;
            if (typeof opts.buildUrl === 'function') {
                try {
                    url = opts.buildUrl(rec, opts);
                } catch (_err) {
                    url = null;
                }
            } else if (linkApi && typeof linkApi.buildWhatsAppChatUrl === 'function') {
                url = linkApi.buildWhatsAppChatUrl(rec, opts);
            }
            const eligible = Boolean(url);

            if (eligible) {
                eligibleCount += 1;
            } else {
                ineligibleCount += 1;
            }

            items.push({
                index,
                id: rec.ID || '',
                lead: rec,
                name: cleanText(rec.Name || rec.name || 'Unnamed Lead'),
                business: cleanText(rec.Business || rec.business || ''),
                phone: cleanText(rec.Phone || rec.phone || ''),
                status: normalizeStatus(rec.Status),
                followUpDate: cleanText(rec.FollowUpDate || rec.followUpDate || ''),
                url,
                eligible
            });
        });

        return {
            totalMatched: matched.length,
            eligibleCount,
            ineligibleCount,
            items
        };
    }

    function batchOpenOutreachQueue(items, options) {
        const list = Array.isArray(items) ? items : [];
        const opts = options && typeof options === 'object' ? options : {};
        const maxBatchSize = Number.isFinite(Number(opts.maxBatchSize)) && Number(opts.maxBatchSize) > 0
            ? Math.floor(Number(opts.maxBatchSize))
            : list.length;

        const eligibleItems = list.filter((entry) => entry && entry.eligible && entry.url);
        const batch = eligibleItems.slice(0, maxBatchSize);
        let openedCount = 0;
        const openedIds = [];

        for (const entry of batch) {
            try {
                if (typeof globalScope.open === 'function') {
                    globalScope.open(entry.url, '_blank', 'noopener,noreferrer');
                }
                openedCount += 1;
                if (entry.id) {
                    openedIds.push(entry.id);
                }
            } catch (_err) {
                // Ignore popup blocker errors in headless/restricted environments
            }
        }

        return {
            attempted: batch.length,
            openedCount,
            remainingEligible: Math.max(0, eligibleItems.length - batch.length),
            openedIds
        };
    }

    const api = {
        buildOutreachQueueItems,
        batchOpenOutreachQueue
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubWhatsAppQueue = api;
})(typeof window !== 'undefined' ? window : globalThis);
