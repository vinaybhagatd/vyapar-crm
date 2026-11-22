/**
 * ClientHub
 * Phase 6.5 - Offline CRM Lead CSV & JSON Export Helpers (Main Thread)
 */

(function (globalScope) {
    'use strict';

    const CRM_EXPORT_COLUMNS = Object.freeze([
        'ID',
        'Name',
        'Business',
        'Phone',
        'Email',
        'City',
        'Niche',
        'Status',
        'Notes',
        'FollowUpDate',
        'CreatedAt',
        'UpdatedAt',
        'Source',
        'Confidence'
    ]);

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

    function normalizeForExport(leads, options) {
        const list = Array.isArray(leads) ? leads : [];
        const schema = resolveSchemaHelper(options);
        return list
            .filter((item) => item && typeof item === 'object')
            .map((item) => {
                if (schema && typeof schema.normalizeCrmLeadRecord === 'function') {
                    return schema.normalizeCrmLeadRecord(item, options);
                }
                return Object.assign({}, item);
            });
    }

    function serializeLeadsToJson(leads, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const pretty = opts.pretty !== false;
        const normalized = normalizeForExport(leads, opts);
        return JSON.stringify(normalized, null, pretty ? 2 : 0);
    }

    function sanitizeCsvCell(value) {
        if (value === null || value === undefined) return '';
        let str = String(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        if (/^[=+\-@\t]/.test(str)) {
            str = `'${str}`;
        }
        if (/[",\n]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    }

    function serializeLeadsToCsv(leads, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const columns = Array.isArray(opts.columns) && opts.columns.length > 0
            ? opts.columns
            : CRM_EXPORT_COLUMNS;
        const normalized = normalizeForExport(leads, opts);

        const headerRow = columns.map((col) => sanitizeCsvCell(col)).join(',');
        const dataRows = normalized.map((record) =>
            columns.map((col) => sanitizeCsvCell(record[col])).join(',')
        );

        return [headerRow].concat(dataRows).join('\n');
    }

    function downloadLeadsExport(leads, format, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const normalizedFormat = String(format || 'json').trim().toLowerCase();
        const isCsv = normalizedFormat === 'csv';
        const content = isCsv
            ? serializeLeadsToCsv(leads, opts)
            : serializeLeadsToJson(leads, opts);
        const mimeType = isCsv
            ? 'text/csv;charset=utf-8;'
            : 'application/json;charset=utf-8;';
        const stamp = new Date().toISOString().slice(0, 10);
        const defaultName = isCsv ? `clienthub-leads-${stamp}.csv` : `clienthub-leads-${stamp}.json`;
        const filename = opts.filename || defaultName;

        const doc = opts.document || (typeof document !== 'undefined' ? document : null);
        const blobCtor = opts.Blob || (typeof Blob !== 'undefined' ? Blob : null);
        const urlApi = opts.URL || (typeof URL !== 'undefined' ? URL : null);

        if (!doc || !blobCtor || !urlApi || typeof urlApi.createObjectURL !== 'function') {
            return { filename, mimeType, content, triggered: false };
        }

        const blob = new blobCtor([content], { type: mimeType });
        const objectUrl = urlApi.createObjectURL(blob);
        const link = doc.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        doc.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => {
            if (typeof urlApi.revokeObjectURL === 'function') {
                urlApi.revokeObjectURL(objectUrl);
            }
        }, 0);

        return { filename, mimeType, content, triggered: true };
    }

    const api = {
        CRM_EXPORT_COLUMNS,
        serializeLeadsToJson,
        serializeLeadsToCsv,
        downloadLeadsExport
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubLeadExport = api;
})(typeof window !== 'undefined' ? window : globalThis);
