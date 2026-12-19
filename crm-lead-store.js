/**
 * ClientHub
 * Phase 6.2 - Offline-First CRM Lead IndexedDB Store (Main Thread)
 */

(function (globalScope) {
    'use strict';

    const DB_NAME = 'clienthub_crm_db';
    const DB_VERSION = 1;
    const STORE_NAME = 'leads';

    const memoryFallback = new Map();

    function resolveSchemaHelper(options) {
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

    function buildRecord(leadInput, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();
        const schema = resolveSchemaHelper(opts);

        if (schema && typeof schema.createCrmLeadRecord === 'function') {
            const created = schema.createCrmLeadRecord(leadInput, { nowIso });
            if (typeof schema.normalizeCrmLeadRecord === 'function') {
                return schema.normalizeCrmLeadRecord(
                    Object.assign({}, created, { UpdatedAt: nowIso }),
                    { nowIso }
                );
            }
            return created;
        }

        const raw = leadInput && typeof leadInput === 'object' ? leadInput : {};
        return {
            ID: String(raw.ID || raw.id || `lead_${nowIso.replace(/[^0-9]/g, '').slice(0, 14)}`),
            Name: String(raw.Name || raw.name || '').trim().replace(/\s+/g, ' '),
            Business: String(raw.Business || raw.business || raw.company || '').trim().replace(/\s+/g, ' '),
            Phone: String(raw.Phone || raw.phone || '').trim().replace(/\s+/g, ' '),
            Email: String(raw.Email || raw.email || '').trim().toLowerCase(),
            City: String(raw.City || raw.city || '').trim().replace(/\s+/g, ' '),
            Niche: String(raw.Niche || raw.niche || '').trim().replace(/\s+/g, ' '),
            Status: String(raw.Status || raw.status || 'NEW').trim().toUpperCase(),
            OutreachStage: String(raw.OutreachStage || 'new').trim(),
            LastContactedAt: String(raw.LastContactedAt || '').trim() || null,
            LastChannel: String(raw.LastChannel || '').trim() || null,
            NextFollowUpAt: String(raw.NextFollowUpAt || '').trim() || null,
            Notes: String(raw.Notes || raw.notes || '').replace(/\r\n/g, '\n').trim(),
            FollowUpDate: String(raw.FollowUpDate || raw.followUpDate || '').trim(),
            CreatedAt: String(raw.CreatedAt || raw.createdAt || nowIso),
            UpdatedAt: nowIso,
            Source: String(raw.Source || raw.source || 'MANUAL'),
            Confidence: typeof raw.Confidence === 'number' ? raw.Confidence : null,
            GoogleReviewRequestAt: String(raw.GoogleReviewRequestAt || raw.googleReviewRequestAt || ''),
            GoogleReviewStatus: String(raw.GoogleReviewStatus || raw.googleReviewStatus || 'NOT_REQUESTED').toUpperCase(),
            GoogleReviewRating: typeof raw.GoogleReviewRating === 'number' ? raw.GoogleReviewRating : null,
            GoogleReviewUrl: String(raw.GoogleReviewUrl || raw.googleReviewUrl || '')
        };
    }

    function openLeadDb(options) {
        const opts = options && typeof options === 'object' ? options : {};
        const dbName = opts.dbName || DB_NAME;
        const dbVersion = typeof opts.dbVersion === 'number' ? opts.dbVersion : DB_VERSION;

        let idb = opts.indexedDB || null;
        if (!idb && typeof indexedDB !== 'undefined') {
            try {
                idb = indexedDB;
            } catch (_err) {
                idb = null;
            }
        }

        if (!idb) {
            return Promise.resolve({ mode: 'memory', store: memoryFallback });
        }

        return new Promise((resolve, reject) => {
            let request;
            try {
                request = idb.open(dbName, dbVersion);
            } catch (err) {
                if (err && err.name === 'SecurityError') {
                    resolve({ mode: 'memory', store: memoryFallback });
                    return;
                }
                reject(err);
                return;
            }

            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    const store = db.createObjectStore(STORE_NAME, { keyPath: 'ID' });
                    store.createIndex('Email', 'Email', { unique: false });
                    store.createIndex('Phone', 'Phone', { unique: false });
                    store.createIndex('Status', 'Status', { unique: false });
                    store.createIndex('UpdatedAt', 'UpdatedAt', { unique: false });
                }
            };

            request.onsuccess = () => {
                resolve({ mode: 'idb', db: request.result });
            };

            request.onerror = () => {
                const err = request.error;
                if (err && err.name === 'SecurityError') {
                    resolve({ mode: 'memory', store: memoryFallback });
                    return;
                }
                reject(err || new Error('Failed to open CRM IndexedDB database.'));
            };
        });
    }

    function runStoreRequest(conn, modeStr, fn) {
        return new Promise((resolve, reject) => {
            const tx = conn.db.transaction(STORE_NAME, modeStr);
            const store = tx.objectStore(STORE_NAME);
            let result;

            try {
                result = fn(store);
            } catch (err) {
                reject(err);
                return;
            }

            tx.oncomplete = () => {
                resolve(result ? result.result : undefined);
            };
            tx.onerror = () => {
                reject(tx.error || new Error('CRM IndexedDB transaction failed.'));
            };
            tx.onabort = () => {
                reject(tx.error || new Error('CRM IndexedDB transaction aborted.'));
            };
        });
    }

    async function saveLead(leadInput, options) {
        const record = buildRecord(leadInput, options);
        const conn = await openLeadDb(options);

        if (conn.mode === 'memory') {
            conn.store.set(record.ID, Object.assign({}, record));
            return Object.assign({}, record);
        }

        try {
            await runStoreRequest(conn, 'readwrite', (store) => store.put(record));
            return record;
        } finally {
            if (conn.db && typeof conn.db.close === 'function') {
                conn.db.close();
            }
        }
    }

    async function getLeadById(id, options) {
        const targetId = String(id || '').trim();
        if (!targetId) return null;

        const conn = await openLeadDb(options);

        if (conn.mode === 'memory') {
            const found = conn.store.get(targetId);
            return found ? Object.assign({}, found) : null;
        }

        try {
            const found = await runStoreRequest(conn, 'readonly', (store) => store.get(targetId));
            return found || null;
        } finally {
            if (conn.db && typeof conn.db.close === 'function') {
                conn.db.close();
            }
        }
    }

    async function listLeads(options) {
        const opts = options && typeof options === 'object' ? options : {};
        const statusFilter = opts.status ? String(opts.status).trim().toUpperCase() : '';
        const conn = await openLeadDb(opts);

        let items = [];
        if (conn.mode === 'memory') {
            items = Array.from(conn.store.values()).map((item) => Object.assign({}, item));
        } else {
            try {
                const all = await runStoreRequest(conn, 'readonly', (store) => store.getAll());
                items = Array.isArray(all) ? all : [];
            } finally {
                if (conn.db && typeof conn.db.close === 'function') {
                    conn.db.close();
                }
            }
        }

        if (statusFilter) {
            items = items.filter((item) => String(item.Status || '').toUpperCase() === statusFilter);
        }

        items.sort((a, b) => String(b.UpdatedAt || '').localeCompare(String(a.UpdatedAt || '')));
        return items;
    }

    async function deleteLead(id, options) {
        const targetId = String(id || '').trim();
        if (!targetId) return false;

        const conn = await openLeadDb(options);

        if (conn.mode === 'memory') {
            return conn.store.delete(targetId);
        }

        try {
            await runStoreRequest(conn, 'readwrite', (store) => store.delete(targetId));
            return true;
        } finally {
            if (conn.db && typeof conn.db.close === 'function') {
                conn.db.close();
            }
        }
    }

    const api = {
        DB_NAME,
        DB_VERSION,
        STORE_NAME,
        openLeadDb,
        saveLead,
        getLeadById,
        listLeads,
        deleteLead
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubLeadStore = api;
})(typeof window !== 'undefined' ? window : globalThis);