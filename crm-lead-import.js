/**
 * ClientHub
 * Phase 6.6 - Offline JSON Lead Import with Deduplication Merging (Main Thread)
 */

(function (globalScope) {
    'use strict';

    function resolveSchema(options) {
        const opts = options && typeof options === 'object' ? options : {};
        if (opts.schema && typeof opts.schema.createCrmLeadRecord === 'function') {
            return opts.schema;
        }
        if (globalScope.ClientHubLeadSchema && typeof globalScope.ClientHubLeadSchema.createCrmLeadRecord === 'function') {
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

    function resolveStore(options) {
        const opts = options && typeof options === 'object' ? options : {};
        if (opts.store && typeof opts.store.saveLead === 'function' && typeof opts.store.listLeads === 'function') {
            return opts.store;
        }
        if (globalScope.ClientHubLeadStore && typeof globalScope.ClientHubLeadStore.saveLead === 'function') {
            return globalScope.ClientHubLeadStore;
        }
        if (typeof require === 'function') {
            try {
                return require('./crm-lead-store.js');
            } catch (_err) {
                return null;
            }
        }
        return null;
    }

    function resolveDedup(options) {
        const opts = options && typeof options === 'object' ? options : {};
        if (opts.dedup && typeof opts.dedup.prepareLeadForSave === 'function') {
            return opts.dedup;
        }
        if (globalScope.ClientHubLeadDedup && typeof globalScope.ClientHubLeadDedup.prepareLeadForSave === 'function') {
            return globalScope.ClientHubLeadDedup;
        }
        if (typeof require === 'function') {
            try {
                return require('./crm-lead-dedup.js');
            } catch (_err) {
                return null;
            }
        }
        return null;
    }

    function parseLeadsJsonText(jsonText) {
        if (typeof jsonText !== 'string' || !jsonText.trim()) {
            throw new Error('JSON import input is empty.');
        }

        const parsed = JSON.parse(jsonText);
        if (Array.isArray(parsed)) {
            return parsed;
        }
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.leads)) {
            return parsed.leads;
        }
        throw new Error('JSON import must be an array of lead objects or an object with a "leads" array.');
    }

    async function importLeadsFromJson(jsonText, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();

        const schema = resolveSchema(opts);
        const store = resolveStore(opts);
        const dedup = resolveDedup(opts);

        if (!store || typeof store.saveLead !== 'function' || typeof store.listLeads !== 'function') {
            throw new Error('CRM lead store is unavailable for JSON import.');
        }

        const rawItems = parseLeadsJsonText(jsonText);
        const existingList = Array.isArray(opts.existingLeads)
            ? opts.existingLeads.slice()
            : await store.listLeads(opts);

        const workingPool = existingList.slice();
        const savedRecords = [];
        const errors = [];
        let createdCount = 0;
        let mergedCount = 0;
        let skippedCount = 0;

        for (let i = 0; i < rawItems.length; i += 1) {
            const raw = rawItems[i];
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
                skippedCount += 1;
                errors.push(`Item at index ${i} is not a valid lead object.`);
                continue;
            }

            const baseRecord = schema && typeof schema.createCrmLeadRecord === 'function'
                ? schema.createCrmLeadRecord(
                    Object.assign({}, raw, { Source: raw.Source || 'JSON_IMPORT' }),
                    { nowIso }
                )
                : Object.assign({}, raw, {
                    Source: String(raw.Source || 'JSON_IMPORT'),
                    UpdatedAt: nowIso
                });

            let finalRecord = baseRecord;
            let wasDuplicate = false;

            if (dedup && typeof dedup.prepareLeadForSave === 'function') {
                const prepared = dedup.prepareLeadForSave(baseRecord, workingPool, {
                    nowIso,
                    schema
                });
                finalRecord = prepared.record;
                wasDuplicate = Boolean(prepared.isDuplicate);
            }

            const persisted = await store.saveLead(finalRecord, Object.assign({}, opts, { nowIso }));
            savedRecords.push(persisted);

            if (wasDuplicate) {
                mergedCount += 1;
                const existingIdx = workingPool.findIndex((item) => item && item.ID === persisted.ID);
                if (existingIdx >= 0) {
                    workingPool[existingIdx] = persisted;
                } else {
                    workingPool.push(persisted);
                }
            } else {
                createdCount += 1;
                workingPool.push(persisted);
            }
        }

        return {
            totalParsed: rawItems.length,
            importedCount: savedRecords.length,
            createdCount,
            mergedCount,
            skippedCount,
            errors,
            records: savedRecords
        };
    }

    const api = {
        parseLeadsJsonText,
        importLeadsFromJson
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubLeadImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
