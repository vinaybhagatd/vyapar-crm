/**
 * ClientHub
 * Phase 16.1 - Local WhatsApp preset and outcome store
 *
 * Custom presets and per-preset outcomes live in their own IndexedDB database so
 * they never widen the CRM lead record or block the existing lead store. When
 * IndexedDB is unavailable the same API falls back to an in-memory map.
 */

(function (globalScope) {
    'use strict';

    const DB_NAME = 'clienthub_whatsapp_presets_db';
    const DB_VERSION = 1;
    const CUSTOM_STORE = 'custom_presets';
    const OUTCOME_STORE = 'outcomes';
    const STAGES = ['Day 0', 'Day 3', 'Day 7'];

    const memoryStores = {
        custom_presets: new Map(),
        outcomes: new Map()
    };

    function cleanText(value) {
        if (typeof value !== 'string') return '';
        return value.trim().replace(/\s+/g, ' ');
    }

    function normalizeStage(value) {
        const raw = cleanText(value || '').toLowerCase();
        if (raw === 'day 3' || raw === 'day3' || raw === '3') return 'Day 3';
        if (raw === 'day 7' || raw === 'day7' || raw === '7') return 'Day 7';
        return 'Day 0';
    }

    function normalizePack(value) {
        const raw = cleanText(value || '').toLowerCase();
        if (raw === 'event' || raw === 'founder' || raw === 'msme') return raw;
        return 'custom';
    }

    function makeId(prefix) {
        return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    }

    function buildCustomPreset(input, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const raw = input && typeof input === 'object' ? input : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();
        const existingId = cleanText(raw.ID || raw.id || '');
        const id = existingId || makeId('custom');
        const label = cleanText(raw.label || raw.Label || raw.name || raw.Name || 'Untitled Preset');
        const template = String(raw.template || raw.Template || '').trim();

        return {
            ID: id,
            id,
            label,
            pack: normalizePack(raw.pack || raw.Pack || 'custom'),
            touchStage: normalizeStage(raw.touchStage || raw.stage || raw.Stage || 'Day 0'),
            template,
            Source: 'custom',
            CreatedAt: cleanText(raw.CreatedAt || raw.createdAt || nowIso) || nowIso,
            UpdatedAt: nowIso
        };
    }

    function buildOutcome(input, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const raw = input && typeof input === 'object' ? input : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();
        const presetId = cleanText(raw.presetId || raw.presetID || raw.PresetId || '') || 'custom';
        const leadId = cleanText(raw.leadId || raw.LeadId || raw.ID || raw.id || '');
        if (!leadId) return null;

        const ID = `${presetId}::${leadId}`;
        const eventType = cleanText(raw.eventType || raw.type || '').toLowerCase();
        const openedAt = cleanText(raw.OpenedAt || raw.openedAt || '') || (eventType === 'opened' ? nowIso : '');
        const repliedAt = cleanText(raw.RepliedAt || raw.repliedAt || '') || (eventType === 'replied' ? nowIso : '');
        const wonAt = cleanText(raw.WonAt || raw.wonAt || '') || (eventType === 'won' || eventType === 'meeting' ? nowIso : '');
        return {
            ID,
            id: ID,
            presetId,
            leadId,
            leadName: cleanText(raw.leadName || raw.LeadName || raw.name || ''),
            OpenedAt: openedAt,
            RepliedAt: repliedAt,
            WonAt: wonAt,
            UpdatedAt: nowIso
        };
    }

    function openPresetDb(options) {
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
            return Promise.resolve({ mode: 'memory', stores: memoryStores });
        }

        return new Promise((resolve, reject) => {
            let request;
            try {
                request = idb.open(dbName, dbVersion);
            } catch (err) {
                if (err && err.name === 'SecurityError') {
                    resolve({ mode: 'memory', stores: memoryStores });
                    return;
                }
                reject(err);
                return;
            }

            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(CUSTOM_STORE)) {
                    db.createObjectStore(CUSTOM_STORE, { keyPath: 'ID' });
                }
                if (!db.objectStoreNames.contains(OUTCOME_STORE)) {
                    db.createObjectStore(OUTCOME_STORE, { keyPath: 'ID' });
                }
            };

            request.onsuccess = () => resolve({ mode: 'idb', db: request.result });
            request.onerror = () => {
                const err = request.error;
                if (err && err.name === 'SecurityError') {
                    resolve({ mode: 'memory', stores: memoryStores });
                    return;
                }
                reject(err || new Error('Failed to open the WhatsApp preset IndexedDB database.'));
            };
        });
    }

    function runStoreRequest(conn, storeName, modeStr, fn) {
        return new Promise((resolve, reject) => {
            const tx = conn.db.transaction(storeName, modeStr);
            const store = tx.objectStore(storeName);
            let result;

            try {
                result = fn(store);
            } catch (err) {
                reject(err);
                return;
            }

            tx.oncomplete = () => resolve(result ? result.result : undefined);
            tx.onerror = () => reject(tx.error || new Error('WhatsApp preset IndexedDB transaction failed.'));
            tx.onabort = () => reject(tx.error || new Error('WhatsApp preset IndexedDB transaction aborted.'));
        });
    }

    async function withDb(options, work) {
        const conn = await openPresetDb(options);
        try {
            return await work(conn);
        } finally {
            if (conn.db && typeof conn.db.close === 'function') {
                conn.db.close();
            }
        }
    }

    async function listCustomPresets(options) {
        return withDb(options, async (conn) => {
            let items = [];
            if (conn.mode === 'memory') {
                items = Array.from(conn.stores.custom_presets.values());
            } else {
                const all = await runStoreRequest(conn, CUSTOM_STORE, 'readonly', (store) => store.getAll());
                items = Array.isArray(all) ? all : [];
            }
            return items
                .map((item) => buildCustomPreset(item, { nowIso: item.UpdatedAt || item.CreatedAt }))
                .sort((a, b) => String(a.label).localeCompare(String(b.label)));
        });
    }

    async function saveCustomPreset(input, options) {
        const record = buildCustomPreset(input, options);
        if (!record.template) {
            throw new Error('A custom preset needs a message template.');
        }
        return withDb(options, async (conn) => {
            if (conn.mode === 'memory') {
                conn.stores.custom_presets.set(record.ID, Object.assign({}, record));
                return Object.assign({}, record);
            }
            await runStoreRequest(conn, CUSTOM_STORE, 'readwrite', (store) => store.put(record));
            return record;
        });
    }

    async function deleteCustomPreset(id, options) {
        const target = cleanText(id || '');
        if (!target) return false;
        return withDb(options, async (conn) => {
            if (conn.mode === 'memory') {
                return conn.stores.custom_presets.delete(target);
            }
            await runStoreRequest(conn, CUSTOM_STORE, 'readwrite', (store) => store.delete(target));
            return true;
        });
    }

    async function listOutcomes(options) {
        return withDb(options, async (conn) => {
            let items = [];
            if (conn.mode === 'memory') {
                items = Array.from(conn.stores.outcomes.values());
            } else {
                const all = await runStoreRequest(conn, OUTCOME_STORE, 'readonly', (store) => store.getAll());
                items = Array.isArray(all) ? all : [];
            }
            return items;
        });
    }

    async function getOutcome(id, options) {
        const target = cleanText(id || '');
        if (!target) return null;
        return withDb(options, async (conn) => {
            if (conn.mode === 'memory') {
                const found = conn.stores.outcomes.get(target);
                return found ? Object.assign({}, found) : null;
            }
            const found = await runStoreRequest(conn, OUTCOME_STORE, 'readonly', (store) => store.get(target));
            return found || null;
        });
    }

    async function recordOutcome(input, options) {
        const draft = buildOutcome(input, options);
        if (!draft) return null;
        const eventType = cleanText((input && (input.eventType || input.type)) || 'opened').toLowerCase();
        const nowIso = draft.UpdatedAt;

        const existing = await getOutcome(draft.ID, options);
        const record = Object.assign({}, existing || {}, {
            ID: draft.ID,
            id: draft.ID,
            presetId: draft.presetId,
            leadId: draft.leadId,
            leadName: draft.leadName || (existing && existing.leadName) || '',
            OpenedAt: draft.OpenedAt || (existing && existing.OpenedAt) || '',
            RepliedAt: draft.RepliedAt || (existing && existing.RepliedAt) || '',
            WonAt: draft.WonAt || (existing && existing.WonAt) || '',
            UpdatedAt: nowIso
        });

        if (eventType === 'opened') {
            record.OpenedAt = record.OpenedAt || nowIso;
        } else if (eventType === 'replied') {
            record.RepliedAt = nowIso;
        } else if (eventType === 'won' || eventType === 'meeting') {
            record.WonAt = nowIso;
        }
        record.UpdatedAt = nowIso;

        return withDb(options, async (conn) => {
            if (conn.mode === 'memory') {
                conn.stores.outcomes.set(record.ID, Object.assign({}, record));
                return Object.assign({}, record);
            }
            await runStoreRequest(conn, OUTCOME_STORE, 'readwrite', (store) => store.put(record));
            return record;
        });
    }

    async function clearOutcomes(options) {
        return withDb(options, async (conn) => {
            if (conn.mode === 'memory') {
                conn.stores.outcomes.clear();
                return true;
            }
            await runStoreRequest(conn, OUTCOME_STORE, 'readwrite', (store) => store.clear());
            return true;
        });
    }

    const api = {
        DB_NAME,
        DB_VERSION,
        CUSTOM_STORE,
        OUTCOME_STORE,
        STAGES,
        openPresetDb,
        buildCustomPreset,
        buildOutcome,
        listCustomPresets,
        saveCustomPreset,
        deleteCustomPreset,
        listOutcomes,
        getOutcome,
        recordOutcome,
        clearOutcomes
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubWhatsAppPresets = api;
})(typeof window !== 'undefined' ? window : globalThis);
