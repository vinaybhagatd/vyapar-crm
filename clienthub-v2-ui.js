/**
 * ClientHub v2 mobile-first Alpine component.
 * Local-first, zero-backend. OCR is delegated to the shipped PP-OCRv4 worker.
 */
(function (globalScope) {
    'use strict';

    const Core = globalScope.ClientHubV2;

    const FILTER_CHIPS = Object.freeze(['All', '🔥 Hot', 'Retail', 'Wholesale', 'Services', 'Pharma']);
    const INDUSTRY_CHIPS = Object.freeze(['Retail', 'Wholesale', 'Services', 'Pharma', 'Other']);
    const TEMP_OPTIONS = Object.freeze(['Hot', 'Warm', 'Cold']);

    const OUTREACH_CTA_TEXT = 'Just reply YES if relevant.';
    const OUTREACH_OPTOUT_TEXT = "Not relevant? Reply STOP and I won't follow up.";
    const OUTREACH_EVENT_STORAGE_KEY = 'clienthub_whatsapp_event_context';
    const OUTREACH_PACK_STORAGE_KEY = 'clienthub_v2_outreach_pack';
    const OUTREACH_SPAM_PATTERNS = Object.freeze(['just checking in', 'just following up', 'bumping this', '10x']);
    const OUTREACH_PACKS_FALLBACK = Object.freeze([
        Object.freeze({ id: 'event', label: 'Event & Expo' }),
        Object.freeze({ id: 'founder', label: 'Founder & SaaS' }),
        Object.freeze({ id: 'msme', label: 'MSME & Local Business' }),
        Object.freeze({ id: 'custom', label: 'Custom' })
    ]);

    const MAX_SCAN_IMAGE_SIDE = 1400;
    const SCAN_PREVIEW_QUALITY = 0.85;

    function fitScanDimensions(width, height, maxSide) {
        const safeWidth = Math.max(1, Math.round(Number(width) || 0));
        const safeHeight = Math.max(1, Math.round(Number(height) || 0));
        const limit = Math.max(1, Number(maxSide) || MAX_SCAN_IMAGE_SIDE);
        const longest = Math.max(safeWidth, safeHeight);
        if (longest <= limit) return { width: safeWidth, height: safeHeight };
        const scale = limit / longest;
        return {
            width: Math.max(1, Math.round(safeWidth * scale)),
            height: Math.max(1, Math.round(safeHeight * scale))
        };
    }

    function renderResizedScanImage(source, sourceWidth, sourceHeight, maxSide) {
        const dimensions = fitScanDimensions(sourceWidth, sourceHeight, maxSide);
        const canvas = document.createElement('canvas');
        canvas.width = dimensions.width;
        canvas.height = dimensions.height;
        try {
            const context = canvas.getContext('2d', { willReadFrequently: true });
            if (!context) throw new Error('Could not prepare image for OCR.');
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, dimensions.width, dimensions.height);
            context.drawImage(source, 0, 0, dimensions.width, dimensions.height);
            const preview = canvas.toDataURL('image/jpeg', SCAN_PREVIEW_QUALITY);
            const imageData = context.getImageData(0, 0, dimensions.width, dimensions.height);
            return {
                preview,
                imageData,
                width: dimensions.width,
                height: dimensions.height
            };
        } finally {
            // Release the temporary backing store immediately; iOS WebKit keeps
            // canvas memory alive until dimensions are zeroed.
            canvas.width = 0;
            canvas.height = 0;
        }
    }

    function loadImageFromObjectUrl(objectUrl) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.decoding = 'async';
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error('Could not decode image file.'));
            image.src = objectUrl;
        });
    }

    async function decodeFileToScanImage(file) {
        if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
            throw new Error('Image preview is not supported in this browser.');
        }
        const objectUrl = URL.createObjectURL(file);
        try {
            const image = await loadImageFromObjectUrl(objectUrl);
            const width = image.naturalWidth || image.width;
            const height = image.naturalHeight || image.height;
            if (!width || !height) throw new Error('Image has no readable dimensions.');
            return renderResizedScanImage(image, width, height, MAX_SCAN_IMAGE_SIDE);
        } finally {
            if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl);
        }
    }

    function captureVideoFrameToScanImage(video) {
        const width = Math.max(1, Math.round(Number(video && video.videoWidth) || 0));
        const height = Math.max(1, Math.round(Number(video && video.videoHeight) || 0));
        if (!width || !height) throw new Error('Could not capture camera frame.');
        return renderResizedScanImage(video, width, height, MAX_SCAN_IMAGE_SIDE);
    }

    function whatsAppLinkApi() {
        return globalScope.ClientHubWhatsAppLink || null;
    }

    function googleReviewsApi() {
        return globalScope.ClientHubGoogleReviews || null;
    }

    function readLocalValue(key) {
        try {
            return typeof localStorage !== 'undefined' ? String(localStorage.getItem(key) || '') : '';
        } catch (_err) {
            return '';
        }
    }

    function writeLocalValue(key, value) {
        try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(key, String(value || ''));
        } catch (_err) { /* storage optional */ }
    }

    function createEmptyReview() {
        return {
            id: '',
            name: '',
            role: '',
            company: '',
            phones: [{ number: '', type: 'whatsapp' }],
            email: '',
            website: '',
            gstin: '',
            address: '',
            city: '',
            niche: '',
            industry: '',
            temp: 'Warm',
            note: '',
            crmStatus: 'NEW',
            followUpDate: '',
            status: 'Pending',
            nextFollowUp: null,
            createdAt: new Date().toISOString(),
            lastContacted: null
        };
    }

    function clientHubV2() {
        const initial = Core ? Core.loadState() : { leads: [], templates: [], lastBackupAt: null, newLeadsSinceBackup: 0 };
        initial.templates = (initial.templates || []).slice().sort((a, b) => Number(a.step) - Number(b.step));
        const initialPack = readLocalValue(OUTREACH_PACK_STORAGE_KEY) || 'event';
        const initialEventContext = readLocalValue(OUTREACH_EVENT_STORAGE_KEY) || '';
        const googleApi = googleReviewsApi();
        const loadedGoogleConfig = googleApi && typeof googleApi.loadConfig === 'function'
            ? googleApi.loadConfig()
            : {};
        const initialGoogleConfig = {
            businessName: loadedGoogleConfig && loadedGoogleConfig.businessName ? String(loadedGoogleConfig.businessName) : '',
            placeId: loadedGoogleConfig && loadedGoogleConfig.placeId ? String(loadedGoogleConfig.placeId) : '',
            googleMapsUrl: loadedGoogleConfig && loadedGoogleConfig.googleMapsUrl ? String(loadedGoogleConfig.googleMapsUrl) : ''
        };
        const loadedGoogleReviews = googleApi && typeof googleApi.loadReviews === 'function'
            ? googleApi.loadReviews()
            : [];
        const initialGoogleReviews = Array.isArray(loadedGoogleReviews) ? loadedGoogleReviews : [];

        return {
            // ── Navigation / shell ───────────────────────────────────────────
            currentView: 'leads',
            activeTab: 'leads',
            toastMessage: '',
            toastKind: 'info',
            _toastTimer: null,

            // ── Persisted state ──────────────────────────────────────────────
            leads: initial.leads,
            templates: initial.templates,
            lastBackupAt: initial.lastBackupAt,
            newLeadsSinceBackup: initial.newLeadsSinceBackup,

            // ── Leads view ───────────────────────────────────────────────────
            leadsSearch: '',
            leadFilter: 'All',
            filterChips: FILTER_CHIPS,
            detailLeadId: '',
            confirmDeleteOpen: false,
            pendingDeleteId: '',

            // ── Scan view ────────────────────────────────────────────────────
            scanSide: 'front',
            frontPreview: '',
            backPreview: '',
            frontText: '',
            backText: '',
            frontOcrLead: null,
            backOcrLead: null,
            rawPasteOpen: false,
            rawFrontText: '',
            rawBackText: '',
            torchOn: false,
            cameraActive: false,
            cameraStream: null,
            _cameraStarting: false,
            _cameraStartToken: 0,
            scanBusy: false,
            scanStage: 'capture',
            _lastScanFile: null,
            ocrStatus: 'IDLE',
            ocrError: '',
            workerReady: false,
            workerInitialized: false,
            workerFailed: false,
            _worker: null,
            _ocrWorkerGeneration: 0,
            _initPromise: null,
            _resolveInit: null,
            _rejectInit: null,
            _pendingOcr: null,
            voiceCaptureListening: false,
            voiceCaptureStatus: '',
            _voiceCaptureSession: null,
            _voiceCaptureLastParsed: null,
            _voiceCaptureFinished: false,

            // ── OCR Review view ──────────────────────────────────────────────
            review: createEmptyReview(),
            reviewSnippets: [],
            reviewActiveField: 'name',
            reviewMoreOpen: false,
            reviewAllowDuplicate: false,
            reviewSaving: false,
            reviewMicActive: false,
            reviewNoteStatus: '',
            reviewDuplicateFlash: false,
            _recognition: null,

            // ── Follow-Ups view ──────────────────────────────────────────────
            upcomingOpen: false,
            followTemplatesManageOpen: false,

            // ── Outreach queue sheet ─────────────────────────────────────────
            queueSheetOpen: false,
            queueTemplateId: initial.templates[0] ? initial.templates[0].id : '',
            queueSearchQuery: '',
            queueStatusFilter: 'ALL',
            queueDueTodayOnly: false,
            queueAutoMarkContacted: true,
            queueBatchSize: 5,
            queuedContactedIds: [],
            queueNotice: '',

            // ── WhatsApp sheet ───────────────────────────────────────────────
            waSheetOpen: false,
            waLeadId: '',
            waTemplateId: '',
            waMessage: '',
            waStage: 'compose',
            waManageOpen: false,
            lastWaUrl: '',
            waPack: initialPack,
            waPresetId: '',
            waTouchStage: 'Day 0',
            waEventContext: initialEventContext,
            waHookNote: '',
            waProofPoint: '',
            waJobTitle: '',
            waMessageDirty: false,
            waOutcomes: [],
            waOutcomePresetId: 'event_day0',
            _waOutcomeWrite: null,
            waCustomPresets: [],
            waCustomPresetName: '',
            waCustomPresetPack: 'custom',
            waCustomPresetStage: 'Day 0',
            waPresetNotice: '',

            // ── Template editor sheet ────────────────────────────────────────
            templateEditorOpen: false,
            templateDraft: { id: '', step: 0, label: '', text: '', isNew: true },

            // Google Reviews sheet
            googleReviewsOpen: false,
            googleReviewsTab: 'reviews',
            googleReviewsConfig: initialGoogleConfig,
            googleReviews: initialGoogleReviews,
            googleReviewDraft: { rating: 5, author: '', text: '' },
            googleReviewAddOpen: false,
            googleReviewsNotice: '',

            // ── Settings / Backup sheet ──────────────────────────────────────
            settingsOpen: false,
            restorePreview: null,
            pwaHealth: 'Checking…',
            pwaHealthy: false,
            _swControllerChangeBound: false,
            _swRefreshing: false,
            _visibilityHandler: null,
            _pageHideHandler: null,

            // ── Alpine lifecycle ─────────────────────────────────────────────
            init() {
                this.persist();
                this.registerServiceWorker();
                this.bindLifecycleCleanup();
                this.maybeImportLegacyIndexedDb();
                this.loadWaOutcomes();
                this.loadWaCustomPresets();
            },

            bindLifecycleCleanup() {
                if (typeof document !== 'undefined' && !this._visibilityHandler) {
                    this._visibilityHandler = () => {
                        if (document.visibilityState === 'hidden') {
                            this.stopScanCamera();
                            this.disposeOcrWorker();
                        } else if (this.activeTab === 'scan' && !this._worker) {
                            this.initWorker();
                        }
                    };
                    document.addEventListener('visibilitychange', this._visibilityHandler);
                }
                if (typeof window !== 'undefined' && !this._pageHideHandler) {
                    this._pageHideHandler = () => {
                        this.stopScanCamera();
                        this.disposeOcrWorker();
                    };
                    window.addEventListener('pagehide', this._pageHideHandler);
                }
            },

            destroy() {
                this.stopScanCamera();
                this.disposeOcrWorker();
                if (typeof document !== 'undefined' && this._visibilityHandler) {
                    document.removeEventListener('visibilitychange', this._visibilityHandler);
                    this._visibilityHandler = null;
                }
                if (typeof window !== 'undefined' && this._pageHideHandler) {
                    window.removeEventListener('pagehide', this._pageHideHandler);
                    this._pageHideHandler = null;
                }
                if (this._toastTimer) {
                    clearTimeout(this._toastTimer);
                    this._toastTimer = null;
                }
            },

            get waPresetPerformanceText() {
                const preset = this.waActivePreset;
                if (!preset) return '';
                const outcomes = this.waOutcomes || [];
                const filtered = outcomes.filter((o) => o.presetId === preset.id);
                const opened = filtered.filter((o) => o.OpenedAt).length;
                const replied = filtered.filter((o) => o.RepliedAt).length;
                const won = filtered.filter((o) => o.WonAt).length;
                const pct = opened > 0 ? Math.round((replied / opened) * 100) : 0;
                return `Opened: ${opened} \u2022 Replied: ${replied} (${pct}%) \u2022 Meetings: ${won}`;
            },

            async loadWaOutcomes() {
                const api = globalScope.ClientHubWhatsAppPresets;
                if (api && typeof api.listOutcomes === 'function') {
                    this.waOutcomes = await api.listOutcomes();
                }
            },

            async loadWaCustomPresets() {
                const api = globalScope.ClientHubWhatsAppPresets;
                if (!api || typeof api.listCustomPresets !== 'function') return;
                try {
                    const items = await api.listCustomPresets();
                    this.waCustomPresets = Array.isArray(items) ? items : [];
                } catch (_err) {
                    this.waCustomPresets = [];
                }
            },

            get waOutcomePreset() {
                const api = whatsAppLinkApi();
                if (!api || typeof api.getWhatsAppPresetById !== 'function') return null;
                const presetId = this.waPresetId || this.waOutcomePresetId || 'event_day0';
                return api.getWhatsAppPresetById(presetId, this.waCustomPresets || []) || null;
            },

            queueWaOutcome(work) {
                const run = () => Promise.resolve().then(work);
                const chained = (this._waOutcomeWrite || Promise.resolve()).then(run, run);
                this._waOutcomeWrite = chained.catch(() => {});
                return chained;
            },

            async recordOpenedOutcomes(openedEntries) {
                const entries = Array.isArray(openedEntries) ? openedEntries : [];
                const preset = this.waOutcomePreset;
                const api = globalScope.ClientHubWhatsAppPresets;
                if (!entries.length || !preset || !api || typeof api.recordOutcome !== 'function') return;
                await this.queueWaOutcome(async () => {
                    for (const entry of entries) {
                        const leadId = entry && (entry.id || entry.leadId || '');
                        if (!leadId) continue;
                        await api.recordOutcome({
                            presetId: preset.id,
                            leadId,
                            leadName: entry.name || entry.business || '',
                            eventType: 'opened'
                        });
                    }
                    await this.loadWaOutcomes();
                });
            },

            async recordWaOutcome(lead, type) {
                const preset = this.waOutcomePreset;
                if (!preset || !lead) return;
                const api = globalScope.ClientHubWhatsAppPresets;
                if (api && typeof api.recordOutcome === 'function') {
                    await this.queueWaOutcome(async () => {
                        await api.recordOutcome({ presetId: preset.id, leadId: lead.id, leadName: lead.name, eventType: type });
                        await this.loadWaOutcomes();
                    });
                    this.toast(`Outcome recorded: ${type}`, 'success');
                }
            },

            async saveWaCustomPreset() {
                const api = globalScope.ClientHubWhatsAppPresets;
                if (!api || typeof api.saveCustomPreset !== 'function') return;
                try {
                    const preset = await api.saveCustomPreset({
                        label: this.waCustomPresetName,
                        pack: this.waCustomPresetPack,
                        touchStage: this.waCustomPresetStage,
                        template: this.waMessage
                    });
                    this.waPresetNotice = `Saved "${preset.label}" to ${preset.touchStage}.`;
                    this.waCustomPresetName = '';
                    await this.loadWaCustomPresets();
                    this.applyWaPreset(preset);
                } catch (err) {
                    this.waPresetNotice = `Error: ${err.message}`;
                }
            },

            async deleteWaCustomPreset() {
                const preset = this.waActivePreset;
                if (!preset || !preset.id.startsWith('custom_')) return;
                const api = globalScope.ClientHubWhatsAppPresets;
                if (api && typeof api.deleteCustomPreset === 'function') {
                    await api.deleteCustomPreset(preset.id);
                    this.waPresetNotice = `Deleted "${preset.label}".`;
                    await this.loadWaCustomPresets();
                    this.waPresetId = '';
                    this.waOutcomePresetId = 'event_day0';
                    this.waTemplateId = this.templates[0] ? this.templates[0].id : '';
                    this.waMessage = this.renderOutreachMessage(this.templates[0] ? this.templates[0].text : '');
                }
            },

            persist() {
                if (!Core) return false;
                return Core.persistState({
                    leads: this.leads,
                    templates: this.templates,
                    lastBackupAt: this.lastBackupAt,
                    newLeadsSinceBackup: this.newLeadsSinceBackup
                });
            },

            async maybeImportLegacyIndexedDb() {
                if (this.leads.length > 0) return;
                const store = globalScope.ClientHubLeadStore;
                if (!store || typeof store.listLeads !== 'function') return;
                try {
                    const legacy = await store.listLeads();
                    if (Array.isArray(legacy) && legacy.length > 0 && this.leads.length === 0) {
                        this.leads = legacy.map((item) => Core.mapLegacyLead(item));
                        this.newLeadsSinceBackup = this.leads.length;
                        this.persist();
                    }
                } catch (_err) { /* legacy store optional */ }
            },

            toast(message, kind) {
                this.toastMessage = String(message || '');
                this.toastKind = kind || 'info';
                if (this._toastTimer) clearTimeout(this._toastTimer);
                this._toastTimer = setTimeout(() => {
                    this.toastMessage = '';
                    this._toastTimer = null;
                }, 3200);
            },

            // ── Navigation ───────────────────────────────────────────────────
            setTab(tab) {
                if (!['leads', 'scan', 'followups'].includes(tab)) return;
                if (this.voiceCaptureListening || this._voiceCaptureSession) {
                    const wasListening = this.voiceCaptureListening;
                    this.cancelVoiceCapture();
                    if (wasListening) this.voiceCaptureStatus = 'Voice capture stopped.';
                }
                this.activeTab = tab;
                if (tab === 'leads') {
                    this.currentView = 'leads';
                    this.stopScanCamera();
                    if (!this.scanBusy) this.disposeOcrWorker();
                } else if (tab === 'followups') {
                    this.currentView = 'followups';
                    this.stopScanCamera();
                    if (!this.scanBusy) this.disposeOcrWorker();
                } else if (tab === 'scan') {
                    this.currentView = 'scan';
                    // Lazily start the OCR engine only when the scanner is opened
                    // instead of loading the models on every app mount.
                    this.initWorker();
                    this.runNextTick(() => this.startScanCamera(true));
                }
            },

            runNextTick(callback) {
                const fn = typeof callback === 'function' ? callback : () => {};
                if (typeof this.$nextTick === 'function') {
                    this.$nextTick(fn);
                } else {
                    setTimeout(fn, 0);
                }
            },

            // ── Leads helpers + derived lists ────────────────────────────────
            get filteredLeads() {
                const query = String(this.leadsSearch || '').trim().toLowerCase();
                const filter = this.leadFilter || 'All';
                return (Array.isArray(this.leads) ? this.leads : []).filter((lead) => {
                    if (!lead) return false;
                    if (filter === '🔥 Hot') {
                        if (lead.temp !== 'Hot') return false;
                    } else if (filter !== 'All') {
                        if (String(lead.industry || '').toLowerCase() !== filter.toLowerCase()) return false;
                    }
                    if (!query) return true;
                    const haystack = [
                        lead.name,
                        lead.company,
                        lead.role,
                        lead.city,
                        lead.industry,
                        lead.note,
                        ...((lead.phones || []).map((phone) => phone && phone.number))
                    ].map((value) => String(value || '').toLowerCase()).join(' ');
                    return haystack.includes(query);
                });
            },

            get detailLead() {
                if (!this.detailLeadId) return null;
                return (this.leads || []).find((lead) => lead.id === this.detailLeadId) || null;
            },

            get pendingDeleteLead() {
                if (!this.pendingDeleteId) return null;
                return (this.leads || []).find((lead) => lead.id === this.pendingDeleteId) || null;
            },

            openLeadDetail(lead) {
                if (!lead) return;
                this.detailLeadId = lead.id || '';
            },

            closeLeadDetail() {
                this.detailLeadId = '';
                this.confirmDeleteOpen = false;
                this.pendingDeleteId = '';
            },

            requestDeleteLead(lead) {
                if (!lead) return;
                this.pendingDeleteId = lead.id || '';
                this.confirmDeleteOpen = true;
            },

            cancelDeleteLead() {
                this.confirmDeleteOpen = false;
                this.pendingDeleteId = '';
            },

            confirmDeleteLead() {
                const id = this.pendingDeleteId;
                if (!id) return;
                const before = this.leads.length;
                this.leads = this.leads.filter((lead) => lead.id !== id);
                if (this.leads.length < before && this.newLeadsSinceBackup > 0) {
                    this.newLeadsSinceBackup = Math.max(0, this.newLeadsSinceBackup - 1);
                }
                this.persist();
                this.confirmDeleteOpen = false;
                this.pendingDeleteId = '';
                this.detailLeadId = '';
                this.toast('Lead deleted.', 'success');
            },

            primaryPhone(lead, preferWhatsApp) {
                const phones = (lead && Array.isArray(lead.phones)) ? lead.phones : [];
                if (preferWhatsApp !== false) {
                    const wa = phones.find((phone) => phone && phone.type === 'whatsapp' && Core.normalizePhoneDigits(phone.number));
                    if (wa) return wa;
                }
                return phones.find((phone) => phone && Core.normalizePhoneDigits(phone.number)) || phones[0] || null;
            },

            primaryPhoneLabel(lead) {
                const phone = this.primaryPhone(lead, true);
                return phone && phone.number ? phone.number : 'No phone';
            },

            telHref(lead) {
                const phone = this.primaryPhone(lead, false);
                const raw = phone && phone.number ? phone.number : '';
                return raw ? `tel:${raw.replace(/[^\d+]/g, '')}` : '#';
            },

            whatsAppHref(lead) {
                const phone = this.primaryPhone(lead, true);
                const digits = phone ? Core.normalizePhoneDigits(phone.number) : '';
                return digits.length === 10 ? `https://wa.me/91${digits}` : '';
            },

            leadMetaLine(lead) {
                const bits = [];
                if (lead.city) bits.push(lead.city);
                if (lead.industry) bits.push(lead.industry);
                if (lead.status === 'Done') bits.push('Done');
                else if (lead.nextFollowUp) bits.push(`Follow-up ${lead.nextFollowUp}`);
                return bits.join(' · ') || this.primaryPhoneLabel(lead);
            },

            // ── Follow-ups ───────────────────────────────────────────────────
            get todayKey() {
                return Core.todayDateKey(new Date());
            },

            get followUpBuckets() {
                const today = Core.todayDateKey(new Date());
                const overdue = [];
                const todayList = [];
                const upcoming = [];
                for (const lead of (this.leads || [])) {
                    if (!lead || !lead.nextFollowUp) continue;
                    if (lead.status === 'Done') {
                        upcoming.push(lead);
                    } else if (lead.nextFollowUp < today) {
                        overdue.push(lead);
                    } else if (lead.nextFollowUp === today) {
                        todayList.push(lead);
                    } else {
                        upcoming.push(lead);
                    }
                }
                const sorter = (a, b) => String(a.nextFollowUp || '').localeCompare(String(b.nextFollowUp || ''));
                overdue.sort(sorter);
                todayList.sort(sorter);
                upcoming.sort(sorter);
                return { overdue, today: todayList, upcoming };
            },

            get followUpBadgeCount() {
                const buckets = this.followUpBuckets;
                return buckets.overdue.length + buckets.today.length;
            },

            followUpLabel(lead) {
                if (!lead) return '';
                if (lead.status === 'Done') return 'Completed';
                if (!lead.nextFollowUp) return 'No date';
                const today = Core.todayDateKey(new Date());
                if (lead.nextFollowUp < today) return `Overdue · ${lead.nextFollowUp}`;
                if (lead.nextFollowUp === today) return 'Today';
                return lead.nextFollowUp;
            },

            markLeadDone(lead) {
                if (!lead) return;
                lead.status = 'Done';
                lead.nextFollowUp = null;
                lead.lastContacted = new Date().toISOString();
                this.persist();
                this.toast('Marked done.', 'success');
            },

            // ── OCR worker ───────────────────────────────────────────────────
            isOcrNotInitializedError(error) {
                const message = error && error.message ? error.message : String(error || '');
                return /models not initialized\.\s*run init first\.?/i.test(message);
            },

            _logOcrInitFailure(error) {
                const message = error && error.message ? error.message : String(error || 'Unknown OCR initialization error');
                const lower = message.toLowerCase();
                const context = [];
                if (/worker|script|importscripts|load failed|failed to fetch|networkerror|not found|404/.test(lower)) {
                    context.push('missing worker/model asset in the offline cache');
                }
                if (/onnx|model|inference|wasm|ort/.test(lower)) {
                    context.push('verify ./vendor/ort/ and ./models/ are available and precached');
                }
                if (/timeout/.test(lower)) {
                    context.push('model initialization timed out; retry once assets are cached');
                }
                if (/quota|indexeddb|idb|storage|cache/.test(lower)) {
                    context.push('check Cache API/IndexedDB availability and storage quota');
                }
                if (typeof caches === 'undefined') {
                    context.push('Cache API unavailable (requires HTTPS/localhost and storage permission)');
                }
                if (typeof indexedDB === 'undefined') {
                    context.push('IndexedDB unavailable; offline model caching may fail');
                }
                if (context.length === 0) {
                    context.push('verify ./ocr.worker.js, ./vendor/ort/, and ./models/ are cached');
                }
                const detail = `[OCR] Initialization failed: ${message} (${context.join('; ')})`;
                if (typeof console !== 'undefined' && typeof console.warn === 'function') {
                    console.warn(detail);
                }
                return detail;
            },

            _terminateOcrWorker() {
                this._ocrWorkerGeneration = (this._ocrWorkerGeneration || 0) + 1;
                const worker = this._worker;
                this._worker = null;
                if (!worker) return;
                try {
                    worker.onmessage = null;
                    worker.onerror = null;
                    worker.terminate();
                } catch (_err) { /* ignore */ }
            },

            _startOcrWorker() {
                this._terminateOcrWorker();
                const generation = this._ocrWorkerGeneration;
                const worker = new Worker('./ocr.worker.js');
                this._worker = worker;
                worker.onmessage = (event) => {
                    if (this._ocrWorkerGeneration !== generation) return;
                    this.handleWorkerMessage(event);
                };
                worker.onerror = (event) => {
                    if (this._ocrWorkerGeneration !== generation) return;
                    if (event && typeof event.preventDefault === 'function') event.preventDefault();
                    const raw = event && event.message
                        ? event.message
                        : 'OCR worker failed to load. Verify ./ocr.worker.js is available and cached.';
                    const error = new Error(raw);
                    this._logOcrInitFailure(error);
                    this._failOcrInitialization(error);
                };
            },

            _failOcrInitialization(error) {
                const failure = error instanceof Error ? error : new Error(String(error || 'OCR engine failed to initialize.'));
                const rejectInit = this._rejectInit;
                this._resolveInit = null;
                this._rejectInit = null;
                this._initPromise = null;
                this.workerReady = false;
                this.workerInitialized = false;
                this.workerFailed = true;
                this.ocrStatus = 'ERROR';
                this.ocrError = failure.message || 'OCR engine failed to initialize.';
                const pending = this._pendingOcr;
                this._pendingOcr = null;
                if (pending) {
                    try { pending.reject(failure); } catch (_err) { /* ignore */ }
                }
                this._terminateOcrWorker();
                if (rejectInit) {
                    try { rejectInit(failure); } catch (_err) { /* ignore */ }
                }
            },

            initWorker() {
                return this.ensureOcrInitialized().catch(() => {});
            },

            ensureOcrInitialized() {
                if (this._worker && this.workerReady && this.workerInitialized) {
                    return Promise.resolve();
                }
                if (this._initPromise) return this._initPromise;
                if (typeof Worker === 'undefined') {
                    const error = new Error('OCR worker is not supported in this browser.');
                    this._logOcrInitFailure(error);
                    this._failOcrInitialization(error);
                    const rejected = Promise.reject(error);
                    rejected.catch(() => {});
                    return rejected;
                }
                if (this.workerFailed) this._terminateOcrWorker();
                this.workerFailed = false;
                this.workerReady = false;
                this.workerInitialized = false;
                this.ocrStatus = 'LOADING';
                this.ocrError = '';
                let resolveInit;
                let rejectInit;
                const initPromise = new Promise((resolve, reject) => {
                    resolveInit = resolve;
                    rejectInit = reject;
                });
                // Fire-and-forget callers (scan tab, lifecycle recovery) must never
                // trigger an unhandled rejection if initialization fails.
                initPromise.catch(() => {});
                this._initPromise = initPromise;
                this._resolveInit = resolveInit;
                this._rejectInit = rejectInit;
                try {
                    if (!this._worker) this._startOcrWorker();
                    this._worker.postMessage({ type: 'INIT', payload: {} });
                } catch (err) {
                    const failure = err instanceof Error ? err : new Error(String(err || 'Unable to start OCR worker.'));
                    this._logOcrInitFailure(failure);
                    this._failOcrInitialization(failure);
                }
                return initPromise;
            },

            disposeOcrWorker() {
                const rejectInit = this._rejectInit;
                this._resolveInit = null;
                this._rejectInit = null;
                this._initPromise = null;
                if (this._pendingOcr) {
                    const pending = this._pendingOcr;
                    this._pendingOcr = null;
                    try { pending.reject(new Error('OCR worker released.')); } catch (_err) { /* ignore */ }
                }
                this._terminateOcrWorker();
                this.workerReady = false;
                this.workerInitialized = false;
                if (!this.scanBusy) this.ocrStatus = this.workerFailed ? 'ERROR' : 'IDLE';
                if (rejectInit) {
                    try { rejectInit(new Error('OCR worker released.')); } catch (_err) { /* ignore */ }
                }
            },

            retryOcrWorker() {
                this.disposeOcrWorker();
                this.workerFailed = false;
                this.workerInitialized = false;
                this.workerReady = false;
                this.ocrStatus = 'IDLE';
                this.ocrError = '';
                return this.initWorker();
            },

            handleWorkerMessage(event) {
                const msg = event && event.data ? event.data : {};
                const status = String(msg.status || msg.type || '').toUpperCase();
                const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : msg;
                if (status === 'INIT_PROGRESS') {
                    if (this._initPromise || !this.workerReady) this.ocrStatus = 'LOADING';
                    return;
                }
                if (status === 'READY' || status === 'INIT_COMPLETE') {
                    if (msg.isInitialized === false || payload.isInitialized === false) {
                        const error = new Error(msg.message || 'OCR models failed to initialize.');
                        error.code = 'INIT_FAILED';
                        this._logOcrInitFailure(error);
                        this._failOcrInitialization(error);
                        return;
                    }
                    this.workerReady = true;
                    this.workerInitialized = true;
                    this.workerFailed = false;
                    this.ocrStatus = 'READY';
                    const resolveInit = this._resolveInit;
                    this._resolveInit = null;
                    this._rejectInit = null;
                    this._initPromise = null;
                    if (resolveInit) resolveInit();
                    return;
                }
                if (status === 'COMPLETE') {
                    this.ocrStatus = 'COMPLETE';
                    const pending = this._pendingOcr;
                    this._pendingOcr = null;
                    if (pending) pending.resolve(payload);
                    return;
                }
                if (status === 'ERROR') {
                    const message = payload.message || msg.message || 'OCR processing error.';
                    const code = String(msg.code || payload.code || '').toUpperCase();
                    const isInitError = code === 'INIT_FAILED'
                        || (this._initPromise && !this._pendingOcr)
                        || (!this._pendingOcr && this.ocrStatus === 'LOADING');
                    if (isInitError) {
                        const error = new Error(message);
                        error.code = code || 'INIT_FAILED';
                        this._logOcrInitFailure(error);
                        this._failOcrInitialization(error);
                        return;
                    }
                    this.ocrStatus = 'ERROR';
                    this.ocrError = message;
                    const pending = this._pendingOcr;
                    this._pendingOcr = null;
                    if (pending) {
                        const error = new Error(message);
                        error.code = code;
                        pending.reject(error);
                    }
                    return;
                }
                if (status) this.ocrStatus = status;
            },

            async ensureWorkerReady() {
                return this.ensureOcrInitialized();
            },

            _postOcrJob(imageData) {
                return new Promise((resolve, reject) => {
                    if (!this._worker || !this.workerReady || !this.workerInitialized) {
                        reject(new Error('OCR worker is not ready.'));
                        return;
                    }
                    this.ocrStatus = 'RUNNING';
                    this._pendingOcr = { resolve, reject };
                    try {
                        this._worker.postMessage({ type: 'RUN_OCR', payload: { imageData } });
                    } catch (err) {
                        this._pendingOcr = null;
                        const error = err instanceof Error ? err : new Error(String(err || 'Unable to send OCR job.'));
                        reject(error);
                    }
                });
            },

            async runOcrImageData(imageData) {
                const runOnce = async () => {
                    await this.ensureOcrInitialized();
                    return this._postOcrJob(imageData);
                };
                try {
                    return await runOnce();
                } catch (error) {
                    if (!this.isOcrNotInitializedError(error)) throw error;
                    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
                        console.warn('[OCR] Worker reported uninitialized models; re-running INIT and retrying OCR once.');
                    }
                    this.workerReady = false;
                    this.workerInitialized = false;
                    this.workerFailed = false;
                    this.ocrError = '';
                    this.ocrStatus = 'LOADING';
                    return runOnce();
                }
            },

            applyOcrTextForSide(side, text) {
                const cleanText = typeof text === 'string' ? text : '';
                if (side === 'front') this.frontText = cleanText;
                else this.backText = cleanText;
            },

            async finishOcrForSide(side, previewDataUrl, imageData) {
                if (previewDataUrl) {
                    if (side === 'front') this.frontPreview = previewDataUrl;
                    else this.backPreview = previewDataUrl;
                }
                const response = await this.runOcrImageData(imageData);
                const responseLead = response && response.lead && typeof response.lead === 'object'
                    ? response.lead
                    : (response && response.ocrResult && response.ocrResult.lead && typeof response.ocrResult.lead === 'object'
                        ? response.ocrResult.lead
                        : {});
                const text = typeof response.text === 'string'
                    ? response.text
                    : (response && response.ocrResult && typeof response.ocrResult.text === 'string'
                        ? response.ocrResult.text
                        : (typeof responseLead.rawText === 'string' ? responseLead.rawText : ''));
                const ocrLead = {
                    name: typeof responseLead.name === 'string' ? responseLead.name.trim() : '',
                    email: typeof responseLead.email === 'string' ? responseLead.email.trim() : '',
                    phone: typeof responseLead.phone === 'string' ? responseLead.phone.trim() : '',
                    company: typeof responseLead.company === 'string' ? responseLead.company.trim() : ''
                };
                if (side === 'front') this.frontOcrLead = ocrLead;
                else this.backOcrLead = ocrLead;
                this.applyOcrTextForSide(side, text);
                this.ocrStatus = 'COMPLETE';
                if (side === 'front' && !this.backText) {
                    this.scanSide = 'back';
                    this.toast('Front side scanned. Add the back side or continue to review.', 'success');
                } else {
                    this.openReviewFromTexts();
                }
            },

            async processScanFile(event) {
                const file = event && event.target && event.target.files ? event.target.files[0] : null;
                if (event && event.target) event.target.value = '';
                return this.runScanFile(file);
            },

            async runScanFile(file) {
                if (!file || this.scanBusy) return;
                this.stopScanCamera();
                this.scanBusy = true;
                this.scanStage = 'scanning';
                this.ocrError = '';
                this._lastScanFile = file;
                const side = this.scanSide;
                let succeeded = false;
                let imageData = null;
                try {
                    const prepared = await decodeFileToScanImage(file);
                    const preview = prepared.preview;
                    if (side === 'front') this.frontPreview = preview;
                    else this.backPreview = preview;
                    imageData = prepared.imageData;
                    await this.finishOcrForSide(side, preview, imageData);
                    imageData = null;
                    succeeded = true;
                } catch (err) {
                    this.ocrStatus = 'ERROR';
                    this.ocrError = err && err.message ? err.message : 'Could not scan this card.';
                    this.toast(this.ocrError, 'error');
                } finally {
                    imageData = null;
                    if (succeeded) this._lastScanFile = null;
                    this.scanBusy = false;
                    this.scanStage = 'capture';
                    if (this.activeTab !== 'scan') this.disposeOcrWorker();
                }
            },

            async retryScanOcr() {
                if (this.scanBusy) return;
                const file = this._lastScanFile;
                if (this.workerFailed) {
                    this.retryOcrWorker();
                    if (!file) return;
                    try {
                        await this.ensureOcrInitialized();
                    } catch (_err) {
                        return;
                    }
                }
                if (file) {
                    this.ocrError = '';
                    return this.runScanFile(file);
                }
            },

            openUploadCardPicker() {
                if (this.scanBusy) return;
                this.stopScanCamera();
                const input = this.$refs && this.$refs.scanUploadInput ? this.$refs.scanUploadInput : document.getElementById('scan-upload-input');
                if (input && typeof input.click === 'function') input.click();
            },

            openCameraCapture() {
                if (this.scanBusy) return;
                this.stopScanCamera();
                const input = this.$refs && this.$refs.scanCameraInput ? this.$refs.scanCameraInput : document.getElementById('scan-camera-input');
                if (input && typeof input.click === 'function') input.click();
            },

            async captureShutter() {
                if (this.scanBusy) return;
                if (this.cameraActive && this.$refs && this.$refs.scanVideo) {
                    const video = this.$refs.scanVideo;
                    if (video.videoWidth > 0 && video.videoHeight > 0) {
                        this.scanBusy = true;
                        this.scanStage = 'scanning';
                        this.ocrError = '';
                        const side = this.scanSide;
                        let imageData = null;
                        try {
                            const prepared = captureVideoFrameToScanImage(video);
                            const preview = prepared.preview;
                            imageData = prepared.imageData;
                            await this.finishOcrForSide(side, preview, imageData);
                            imageData = null;
                            return;
                        } catch (err) {
                            this.ocrStatus = 'ERROR';
                            this.ocrError = err && err.message ? err.message : 'Could not scan camera frame.';
                            this.toast(this.ocrError, 'error');
                            return;
                        } finally {
                            imageData = null;
                            this.scanBusy = false;
                            this.scanStage = 'capture';
                            if (this.activeTab !== 'scan') this.disposeOcrWorker();
                        }
                    }
                }
                this.openCameraCapture();
            },

            async startScanCamera(silent) {
                if (this.cameraActive || this._cameraStarting) return this.cameraActive;
                if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
                    if (!silent) this.toast('Camera not available — use Upload card.', 'warn');
                    return false;
                }
                const token = (this._cameraStartToken || 0) + 1;
                this._cameraStartToken = token;
                this._cameraStarting = true;
                try {
                    const stream = await navigator.mediaDevices.getUserMedia({
                        video: { facingMode: { ideal: 'environment' } },
                        audio: false
                    });
                    if (this._cameraStartToken !== token) {
                        if (stream && typeof stream.getTracks === 'function') {
                            stream.getTracks().forEach((track) => {
                                try { track.stop(); } catch (_err) { /* ignore */ }
                            });
                        }
                        return false;
                    }
                    this.cameraStream = stream;
                    this.cameraActive = true;
                    this.runNextTick(() => {
                        const video = this.$refs && this.$refs.scanVideo;
                        if (video) video.srcObject = stream;
                    });
                    return true;
                } catch (_err) {
                    if (this._cameraStartToken === token && !silent) this.toast('Camera unavailable — use Upload card.', 'warn');
                    return false;
                } finally {
                    if (this._cameraStartToken === token) this._cameraStarting = false;
                }
            },

            stopScanCamera() {
                this._cameraStartToken = (this._cameraStartToken || 0) + 1;
                this._cameraStarting = false;
                if (this.cameraStream && typeof this.cameraStream.getTracks === 'function') {
                    this.cameraStream.getTracks().forEach((track) => {
                        try { track.stop(); } catch (_err) { /* ignore */ }
                    });
                }
                this.cameraStream = null;
                this.cameraActive = false;
                this.torchOn = false;
                const video = this.$refs && this.$refs.scanVideo;
                if (video) video.srcObject = null;
            },

            async toggleTorch() {
                if (this.torchOn) {
                    try {
                        const track = this._activeVideoTrack();
                        if (track && typeof track.applyConstraints === 'function') {
                            await track.applyConstraints({ advanced: [{ torch: false }] });
                        }
                    } catch (_err) { /* ignore */ }
                    this.torchOn = false;
                    return;
                }
                if (!this.cameraActive) {
                    const started = await this.startScanCamera(true);
                    if (!started) {
                        this.toast('Torch needs camera access. Use Upload card instead.', 'warn');
                        return;
                    }
                }
                const track = this._activeVideoTrack();
                const capabilities = track && typeof track.getCapabilities === 'function' ? track.getCapabilities() : null;
                if (!track || !capabilities || !capabilities.torch) {
                    this.toast('Torch is not supported on this device.', 'warn');
                    return;
                }
                try {
                    await track.applyConstraints({ advanced: [{ torch: true }] });
                    this.torchOn = true;
                } catch (_err) {
                    this.toast('Could not switch on the torch.', 'warn');
                }
            },

            _activeVideoTrack() {
                if (!this.cameraStream || typeof this.cameraStream.getVideoTracks !== 'function') return null;
                const tracks = this.cameraStream.getVideoTracks();
                return tracks && tracks.length ? tracks[0] : null;
            },

            switchScanSide(side) {
                if (side !== 'front' && side !== 'back') return;
                this.scanSide = side;
            },

            continueToReview() {
                if (this.scanBusy || this.scanStage === 'scanning') return;
                this.openReviewFromTexts();
            },

            parseRawPaste() {
                this.frontText = String(this.rawFrontText || '');
                this.backText = String(this.rawBackText || '');
                this.frontOcrLead = null;
                this.backOcrLead = null;
                this.rawPasteOpen = false;
                this.openReviewFromTexts();
            },

            hasVoiceCaptureData(parsed) {
                if (!parsed || typeof parsed !== 'object') return false;
                return Boolean(parsed.name || parsed.whatsapp || parsed.company || parsed.jobTitle ||
                    parsed.event || parsed.hook || parsed.proof);
            },

            describeVoiceCapture(parsed) {
                const data = parsed && typeof parsed === 'object' ? parsed : {};
                const name = data.name || 'no name';
                const phone = data.whatsapp || 'no WhatsApp number';
                const extras = [];
                if (data.company) extras.push('company');
                if (data.jobTitle) extras.push('role');
                if (data.event) extras.push('event');
                if (data.hook) extras.push('hook');
                if (data.proof) extras.push('proof');
                return name + ' | ' + phone + (extras.length ? ' + ' + extras.join(', ') : '');
            },

            cancelVoiceCapture() {
                this._voiceCaptureFinished = true;
                const session = this._voiceCaptureSession;
                this._voiceCaptureSession = null;
                this.voiceCaptureListening = false;
                this._voiceCaptureLastParsed = null;
                if (session && typeof session.stop === 'function') {
                    try { session.stop(); } catch (_err) { /* ignore */ }
                }
            },

            applyVoiceCapture(parsed) {
                if (!parsed) return;
                if (parsed.event) this.waEventContext = parsed.event;
                if (parsed.hook) this.waHookNote = parsed.hook;
                if (parsed.proof) this.waProofPoint = parsed.proof;
                this.onWaContextChange();
                this.toast('Voice details captured', 'success');
            },

            setReviewWhatsAppPhone(number) {
                const value = String(number || '').trim();
                if (!value) return;
                const normalize = (Core && typeof Core.normalizePhoneDigits === 'function')
                    ? Core.normalizePhoneDigits
                    : (raw) => String(raw || '').replace(/\D/g, '').slice(-10);
                const digits = normalize(value);
                if (!Array.isArray(this.review.phones)) this.review.phones = [];
                let targetIndex = this.review.phones.findIndex((phone) =>
                    phone && digits && normalize(phone.number) === digits);
                if (targetIndex < 0) {
                    targetIndex = this.review.phones.findIndex((phone) =>
                        !phone || !String(phone.number || '').trim());
                }
                if (targetIndex < 0) {
                    this.review.phones.unshift({ number: value, type: 'whatsapp' });
                    targetIndex = 0;
                } else {
                    this.review.phones[targetIndex].number = value;
                    this.review.phones[targetIndex].type = 'whatsapp';
                }
                this.review.phones.forEach((phone, index) => {
                    if (!phone || index === targetIndex) return;
                    if (phone.type === 'whatsapp') phone.type = 'call';
                });
            },

            applyVoiceCaptureResult(parsed) {
                if (!this.hasVoiceCaptureData(parsed)) return false;
                if (!this.review || typeof this.review !== 'object') this.review = createEmptyReview();
                if (parsed.name) this.review.name = String(parsed.name);
                if (parsed.company) this.review.company = String(parsed.company);
                if (parsed.jobTitle) this.review.role = String(parsed.jobTitle);
                if (parsed.whatsapp) this.setReviewWhatsAppPhone(parsed.whatsapp);

                // Outreach context mapping
                if (parsed.event) this.waEventContext = String(parsed.event);
                if (parsed.hook) this.waHookNote = String(parsed.hook);
                if (parsed.proof) this.waProofPoint = String(parsed.proof);
                this.onWaContextChange();

                const contextLines = [];
                if (parsed.event) contextLines.push('Event: ' + parsed.event);
                if (parsed.hook) contextLines.push('Hook: ' + parsed.hook);
                if (parsed.proof) contextLines.push('Proof: ' + parsed.proof);
                if (contextLines.length > 0) {
                    const existing = String(this.review.note || '').trim();
                    const existingLower = existing.toLowerCase();
                    const additions = contextLines.filter((line) => !existingLower.includes(line.toLowerCase()));
                    if (additions.length > 0) {
                        this.review.note = existing ? existing + '\n' + additions.join('\n') : additions.join('\n');
                    }
                }

                this.reviewAllowDuplicate = false;
                this.reviewDuplicateFlash = false;
                this.reviewNoteStatus = '';
                this.currentView = 'review';
                this.activeTab = 'scan';
                this.stopScanCamera();
                this.toast('Voice details captured: ' + this.describeVoiceCapture(parsed), 'success');
                return true;
            },

            toggleVoiceCapture() {
                const voiceApi = globalScope.ClientHubVoice;
                const supported = voiceApi && typeof voiceApi.isSupported === 'function'
                    ? Boolean(voiceApi.isSupported())
                    : Boolean(globalScope.SpeechRecognition || globalScope.webkitSpeechRecognition);
                if (!voiceApi || typeof voiceApi.start !== 'function' || !supported) {
                    this.voiceCaptureListening = false;
                    this.voiceCaptureStatus = 'Voice recognition is not supported in this browser - enter details manually.';
                    return false;
                }

                if (this.voiceCaptureListening || this._voiceCaptureSession) {
                    const pending = this._voiceCaptureLastParsed;
                    const session = this._voiceCaptureSession;
                    this._voiceCaptureFinished = true;
                    this._voiceCaptureSession = null;
                    this.voiceCaptureListening = false;
                    this._voiceCaptureLastParsed = null;
                    if (session && typeof session.stop === 'function') {
                        try { session.stop(); } catch (_err) { /* ignore */ }
                    }
                    if (this.hasVoiceCaptureData(pending)) {
                        this.voiceCaptureStatus = 'Captured: ' + this.describeVoiceCapture(pending);
                        this.applyVoiceCaptureResult(pending);
                    } else {
                        this.voiceCaptureStatus = 'Voice capture stopped.';
                    }
                    return true;
                }

                this._voiceCaptureLastParsed = null;
                this._voiceCaptureFinished = false;
                this.voiceCaptureListening = true;
                this.voiceCaptureStatus = 'Listening for name, WhatsApp number, company and role...';
                let session = null;
                try {
                    session = voiceApi.start({
                        lang: 'en-IN',
                        onStateChange: (state) => {
                            if (state === 'listening') {
                                this.voiceCaptureListening = true;
                                return;
                            }
                            if (this._voiceCaptureFinished) return;
                            this._voiceCaptureFinished = true;
                            this._voiceCaptureSession = null;
                            this.voiceCaptureListening = false;
                            const pending = this._voiceCaptureLastParsed;
                            this._voiceCaptureLastParsed = null;
                            if (this.hasVoiceCaptureData(pending)) {
                                this.voiceCaptureStatus = 'Captured: ' + this.describeVoiceCapture(pending);
                                this.applyVoiceCaptureResult(pending);
                            } else if (!this.voiceCaptureStatus || /^Listening/.test(this.voiceCaptureStatus)) {
                                this.voiceCaptureStatus = 'No voice details captured - tap and try again.';
                            }
                        },
                        onInterim: (text) => {
                            if (text) this.voiceCaptureStatus = 'Heard: "' + text + '"';
                        },
                        onResult: (parsed) => {
                            if (!this.hasVoiceCaptureData(parsed)) return;
                            this._voiceCaptureLastParsed = parsed;
                            this.voiceCaptureStatus = 'Captured: ' + this.describeVoiceCapture(parsed);
                        },
                        onError: (error) => {
                            this._voiceCaptureFinished = true;
                            this._voiceCaptureSession = null;
                            this.voiceCaptureListening = false;
                            this._voiceCaptureLastParsed = null;
                            this.voiceCaptureStatus = error && error.message ? error.message : 'Voice capture failed.';
                        }
                    });
                    if (this._voiceCaptureFinished) {
                        this._voiceCaptureSession = null;
                        if (session && typeof session.stop === 'function') {
                            try { session.stop(); } catch (_err) { /* ignore */ }
                        }
                    } else {
                        this._voiceCaptureSession = session || null;
                    }
                } catch (error) {
                    this._voiceCaptureFinished = true;
                    this._voiceCaptureSession = null;
                    this.voiceCaptureListening = false;
                    this._voiceCaptureLastParsed = null;
                    this.voiceCaptureStatus = error && error.message ? error.message : 'Unable to start voice capture.';
                }
                return true;
            },

            resetScan() {
                this.cancelVoiceCapture();
                this.stopScanCamera();
                this.disposeOcrWorker();
                this.frontPreview = '';
                this.backPreview = '';
                this.frontText = '';
                this.backText = '';
                this.frontOcrLead = null;
                this.backOcrLead = null;
                this.rawFrontText = '';
                this.rawBackText = '';
                this.scanSide = 'front';
                this.scanStage = 'capture';
                this._lastScanFile = null;
                this.ocrError = '';
                this.ocrStatus = this.workerReady ? 'READY' : 'IDLE';
            },

            // ── OCR Review ───────────────────────────────────────────────────
            get scanViewfinderPreview() {
                return this.scanSide === 'back'
                    ? (this.backPreview || this.frontPreview || '')
                    : (this.frontPreview || '');
            },

            get scanAligned() {
                return Boolean(this.frontPreview || this.backPreview || this.scanStage === 'scanning');
            },

            get scanHelperText() {
                return this.scanAligned
                    ? 'Card ready for scanning'
                    : 'Position the business card inside the frame';
            },

            get scanProgressText() {
                return this.ocrStatus === 'LOADING'
                    ? 'Initializing OCR models...'
                    : 'Extracting contact details...';
            },

            get ocrText() {
                const front = String(this.frontText || '').trim();
                const back = String(this.backText || '').trim();
                return [front, back].filter(Boolean).join('\n');
            },

            openReviewFromTexts() {
                this.cancelVoiceCapture();
                let parsed = Core.parseIndianVisitingCard(this.frontText || '', this.backText || '');
                if (Core && typeof Core.mergeOcrLeadIntoCard === 'function') {
                    if (this.backOcrLead) parsed = Core.mergeOcrLeadIntoCard(parsed, this.backOcrLead);
                    if (this.frontOcrLead) parsed = Core.mergeOcrLeadIntoCard(parsed, this.frontOcrLead);
                }
                const phones = (parsed.phones && parsed.phones.length > 0)
                    ? parsed.phones.map((phone) => ({ number: phone.number, type: phone.type }))
                    : [{ number: '', type: 'whatsapp' }];
                this.review = {
                    id: '',
                    name: parsed.name || '',
                    role: parsed.role || '',
                    company: parsed.company || '',
                    phones,
                    email: parsed.email || '',
                    website: parsed.website || '',
                    gstin: parsed.gstin || '',
                    address: parsed.address || '',
                    city: parsed.city || '',
                    niche: '',
                    industry: '',
                    temp: 'Warm',
                    note: '',
                    crmStatus: 'NEW',
                    followUpDate: '',
                    status: 'Pending',
                    nextFollowUp: null,
                    createdAt: new Date().toISOString(),
                    lastContacted: null
                };
                const mappedValues = [
                    parsed.name,
                    parsed.role,
                    parsed.company,
                    parsed.email
                ].concat(phones.map((phone) => phone.number));
                this.reviewSnippets = Core.extractUnmappedCardLines(this.frontText || '', this.backText || '', mappedValues);
                this.reviewActiveField = 'name';
                this.reviewAllowDuplicate = false;
                this.reviewMoreOpen = false;
                this.reviewDuplicateFlash = false;
                this.reviewMicActive = false;
                this.reviewNoteStatus = '';
                this.currentView = 'review';
                this.activeTab = 'scan';
                this.stopScanCamera();
                // OCR is finished; release the WASM heap before the user spends
                // time editing the lead on memory-constrained iOS WebKit.
                this.disposeOcrWorker();
            },

            get reviewValidation() {
                return Core && typeof Core.buildCardReviewValidation === 'function'
                    ? Core.buildCardReviewValidation(this.review || {})
                    : { isValid: false, confidence: 0, fields: { name: false, email: false, phone: false, company: false }, lead: { name: '', email: '', phone: '', company: '' } };
            },

            get reviewState() {
                const result = this.reviewValidation;
                const api = globalScope.ClientHubReviewWorkflow;
                if (api && typeof api.evaluateReviewWorkflow === 'function') {
                    return api.evaluateReviewWorkflow(
                        { isValid: result.isValid, confidence: result.confidence, fields: result.fields },
                        result.lead
                    );
                }
                return {
                    reviewTier: result.isValid ? 'AUTO_READY' : 'MANUAL_REQUIRED',
                    requiresManualReview: !result.isValid,
                    confidence: result.confidence,
                    passedFields: [],
                    failedFields: [],
                    missingFields: [],
                    reasons: [],
                    summaryText: result.isValid ? 'AUTO_READY' : 'MANUAL_REQUIRED'
                };
            },

            get reviewTargetFieldLabel() {
                const labels = {
                    name: 'Full Name',
                    email: 'Email',
                    phone: 'Phone Number',
                    company: 'Company Name',
                    role: 'Job Title'
                };
                return labels[this.reviewActiveField] || 'Full Name';
            },

            reviewFieldValue(field) {
                const review = this.review || {};
                if (field === 'phone') {
                    const phones = Array.isArray(review.phones) ? review.phones : [];
                    const primary = phones.find((phone) => phone && phone.type === 'whatsapp' && String(phone.number || '').trim())
                        || phones.find((phone) => phone && String(phone.number || '').trim());
                    return primary ? String(primary.number || '').trim() : '';
                }
                if (field === 'name' || field === 'role' || field === 'company' || field === 'email') {
                    return String(review[field] || '').trim();
                }
                return '';
            },

            reviewFieldState(field) {
                const value = this.reviewFieldValue(field);
                if (!value) return 'empty';
                const valid = Core && typeof Core.validateCardField === 'function' && Core.validateCardField(field, value);
                return valid ? 'high' : 'review';
            },

            reviewFieldStatus(field) {
                const state = this.reviewFieldState(field);
                if (state === 'high') return 'High confidence';
                if (state === 'empty') return 'Missing';
                return 'Needs review';
            },

            reviewPhoneRowState(phone) {
                const value = phone && phone.number ? String(phone.number).trim() : '';
                if (!value) return 'empty';
                return Core && typeof Core.validateCardField === 'function' && Core.validateCardField('phone', value)
                    ? 'high'
                    : 'review';
            },

            clearReviewField(field) {
                if (!this.review) return;
                if (field === 'phone') {
                    this.review.phones = [{ number: '', type: 'whatsapp' }];
                    return;
                }
                if (['name', 'role', 'company', 'email', 'website', 'gstin', 'address', 'city', 'niche'].includes(field)) {
                    this.review[field] = '';
                }
            },

            assignSnippetToFocusedField(line, index) {
                this.assignSnippetToField(line, index, this.reviewActiveField || 'name');
            },

            assignSnippetToField(line, index, field) {
                const target = String(field || '');
                if (!['name', 'email', 'phone', 'company', 'role'].includes(target)) return;
                const text = String(line || '').trim();
                if (!text) return;
                if (target === 'phone') {
                    const parsed = Core && typeof Core.parseIndianVisitingCard === 'function'
                        ? Core.parseIndianVisitingCard(text, '')
                        : { phones: [] };
                    const extracted = parsed.phones && parsed.phones[0] ? parsed.phones[0].number : text;
                    if (!Array.isArray(this.review.phones)) this.review.phones = [];
                    const existing = this.review.phones[0] && String(this.review.phones[0].number || '').trim();
                    if (existing) {
                        this.review.phones[0].number = `${existing} ${extracted}`.trim();
                    } else {
                        this.review.phones[0] = { number: extracted, type: 'whatsapp' };
                    }
                } else {
                    const existing = String(this.review[target] || '').trim();
                    this.review[target] = existing ? `${existing} ${text}`.trim() : text;
                }
                if (index >= 0 && index < this.reviewSnippets.length) {
                    this.reviewSnippets.splice(index, 1);
                }
            },

            get duplicateLead() {
                if (this.reviewAllowDuplicate || !Core) return null;
                const pool = (this.leads || []).filter((lead) => !this.review.id || lead.id !== this.review.id);
                return Core.findDuplicateLead(this.review, pool);
            },

            get reviewNameWarning() {
                const value = String(this.review.name || '').trim();
                return value.length < 2;
            },

            get reviewPhoneWarning() {
                const phones = Array.isArray(this.review.phones) ? this.review.phones : [];
                return !phones.some((phone) => phone && Core.normalizePhoneDigits(phone.number).length >= 10);
            },

            addReviewPhone() {
                const hasWhatsApp = (this.review.phones || []).some((phone) => phone && phone.type === 'whatsapp' && String(phone.number || '').trim());
                this.review.phones.push({ number: '', type: hasWhatsApp ? 'call' : 'whatsapp' });
            },

            removeReviewPhone(index) {
                if (!Array.isArray(this.review.phones)) return;
                const removed = this.review.phones[index];
                this.review.phones.splice(index, 1);
                if (this.review.phones.length === 0) {
                    this.review.phones.push({ number: '', type: 'whatsapp' });
                    return;
                }
                if (removed && removed.type === 'whatsapp' && !this.review.phones.some((phone) => phone.type === 'whatsapp')) {
                    this.review.phones[0].type = 'whatsapp';
                }
            },

            setReviewPhoneType(index, type) {
                if (!['whatsapp', 'call', 'office'].includes(type)) return;
                (this.review.phones || []).forEach((phone, i) => {
                    if (!phone) return;
                    if (i === index) phone.type = type;
                    else if (type === 'whatsapp' && phone.type === 'whatsapp') phone.type = 'call';
                });
            },

            chooseIndustry(value) {
                this.review.industry = this.review.industry === value ? '' : value;
            },

            chooseTemp(value) {
                this.review.temp = value;
            },

            toggleNoteMic() {
                const SpeechRecognitionCtor = globalScope.SpeechRecognition || globalScope.webkitSpeechRecognition;
                if (!SpeechRecognitionCtor) {
                    this.reviewNoteStatus = 'Voice input is not supported in this browser — type your note.';
                    return;
                }
                if (this.reviewMicActive && this._recognition) {
                    try { this._recognition.stop(); } catch (_err) { /* ignore */ }
                    this.reviewMicActive = false;
                    this.reviewNoteStatus = 'Voice input stopped.';
                    return;
                }
                try {
                    const recognition = new SpeechRecognitionCtor();
                    recognition.lang = 'en-IN';
                    recognition.interimResults = false;
                    recognition.continuous = false;
                    recognition.onstart = () => {
                        this.reviewMicActive = true;
                        this.reviewNoteStatus = 'Listening…';
                    };
                    recognition.onresult = (event) => {
                        const results = event && event.results ? Array.from(event.results) : [];
                        const transcript = results
                            .map((result) => (result && result[0] && result[0].transcript) ? result[0].transcript : '')
                            .join(' ')
                            .trim();
                        if (transcript) {
                            this.review.note = this.review.note ? `${this.review.note} ${transcript}` : transcript;
                            this.reviewNoteStatus = 'Note captured.';
                        }
                    };
                    recognition.onerror = (event) => {
                        this.reviewMicActive = false;
                        this.reviewNoteStatus = `Voice input unavailable (${(event && event.error) || 'error'}) — type your note.`;
                    };
                    recognition.onend = () => {
                        this.reviewMicActive = false;
                    };
                    this._recognition = recognition;
                    recognition.start();
                } catch (_err) {
                    this.reviewMicActive = false;
                    this.reviewNoteStatus = 'Could not start voice input — type your note.';
                }
            },

            buildLeadFromReview() {
                const source = this.review || {};
                const phones = Core.normalizePhoneList((source.phones || []).filter((phone) => phone && String(phone.number || '').trim()));
                const existing = source.id ? (this.leads || []).find((lead) => lead.id === source.id) : null;
                return Core.normalizeV2Lead({
                    id: source.id || '',
                    name: source.name,
                    role: source.role,
                    company: source.company,
                    phones,
                    email: source.email,
                    website: source.website,
                    gstin: source.gstin,
                    address: source.address,
                    city: source.city,
                    niche: source.niche || '',
                    industry: source.industry,
                    temp: source.temp,
                    note: source.note,
                    status: source.crmStatus || source.status || 'Pending',
                    nextFollowUp: source.followUpDate || source.nextFollowUp || null,
                    createdAt: source.createdAt || (existing && existing.createdAt) || new Date().toISOString(),
                    lastContacted: source.lastContacted || (existing && existing.lastContacted) || null,
                    reviewRequestAt: (existing && existing.reviewRequestAt) || '',
                    reviewRequestStatus: (existing && existing.reviewRequestStatus) || 'NOT_REQUESTED',
                    reviewRequestUrl: (existing && existing.reviewRequestUrl) || '',
                    reviewRating: existing && existing.reviewRating !== undefined ? existing.reviewRating : null
                });
            },

            resetReview() {
                if (this._recognition) {
                    try { this._recognition.stop(); } catch (_err) { /* ignore */ }
                    this._recognition = null;
                }
                this.cancelVoiceCapture();
                this.voiceCaptureStatus = '';
                this.reviewMicActive = false;
                this.reviewNoteStatus = '';
                this.review = createEmptyReview();
                this.reviewSnippets = [];
                this.reviewActiveField = 'name';
                this.reviewAllowDuplicate = false;
                this.reviewDuplicateFlash = false;
                this.reviewSaving = false;
                this.reviewMoreOpen = false;
            },

            saveReview(openWhatsApp) {
                if (this.reviewSaving) return null;
                if (this.duplicateLead && !this.reviewAllowDuplicate) {
                    this.reviewDuplicateFlash = true;
                    this.toast('Possible duplicate found — Merge & Update or Save as New.', 'warn');
                    setTimeout(() => { this.reviewDuplicateFlash = false; }, 1200);
                    return null;
                }
                this.reviewSaving = true;
                try {
                    const lead = this.buildLeadFromReview();
                    const index = (this.leads || []).findIndex((item) => item.id === lead.id);
                    if (index >= 0) {
                        const next = this.leads.slice();
                        next.splice(index, 1, lead);
                        this.leads = next;
                    } else {
                        this.leads = [lead, ...this.leads];
                        this.newLeadsSinceBackup = Number(this.newLeadsSinceBackup || 0) + 1;
                    }
                    this.persist();
                    this.reviewSaving = false;
                    this.resetReview();
                    this.resetScan();
                    this.currentView = 'leads';
                    this.activeTab = 'leads';
                    if (openWhatsApp) {
                        this.openWhatsAppSheet(lead);
                    } else {
                        this.toast(`Saved ${lead.name || 'lead'}.`, 'success');
                    }
                    return lead;
                } catch (_err) {
                    this.reviewSaving = false;
                    this.toast('Could not save this lead.', 'error');
                    return null;
                }
            },

            saveAndWhatsApp() {
                return this.saveReview(true);
            },

            mergeDuplicate() {
                const match = this.duplicateLead;
                if (!match) return null;
                const incoming = this.buildLeadFromReview();
                const existingPhones = Array.isArray(match.phones) ? match.phones : [];
                const combinedPhones = [];
                const seen = new Set();
                for (const phone of [...(incoming.phones || []), ...existingPhones]) {
                    if (!phone || !String(phone.number || '').trim()) continue;
                    const key = Core.normalizePhoneDigits(phone.number);
                    if (!key || seen.has(key)) continue;
                    seen.add(key);
                    combinedPhones.push({ number: phone.number, type: phone.type });
                }
                const notes = [];
                [match.note, incoming.note].forEach((noteText) => {
                    const value = String(noteText || '').trim();
                    if (value && !notes.includes(value)) notes.push(value);
                });
                const merged = Core.normalizeV2Lead({
                    id: match.id,
                    name: incoming.name || match.name,
                    role: incoming.role || match.role,
                    company: incoming.company || match.company,
                    phones: Core.normalizePhoneList(combinedPhones),
                    email: incoming.email || match.email,
                    website: incoming.website || match.website,
                    gstin: incoming.gstin || match.gstin,
                    address: incoming.address || match.address,
                    city: incoming.city || match.city,
                    niche: incoming.niche || match.niche || '',
                    industry: incoming.industry || match.industry,
                    temp: incoming.temp || match.temp,
                    note: notes.join('\n'),
                    status: match.status === 'Done' ? match.status : (incoming.status || match.status),
                    nextFollowUp: incoming.nextFollowUp || match.nextFollowUp,
                    createdAt: match.createdAt || incoming.createdAt,
                    lastContacted: match.lastContacted || incoming.lastContacted,
                    reviewRequestAt: match.reviewRequestAt || incoming.reviewRequestAt || '',
                    reviewRequestStatus: match.reviewRequestStatus || incoming.reviewRequestStatus || 'NOT_REQUESTED',
                    reviewRequestUrl: match.reviewRequestUrl || incoming.reviewRequestUrl || '',
                    reviewRating: (match.reviewRating !== undefined && match.reviewRating !== null)
                        ? match.reviewRating
                        : (incoming.reviewRating !== undefined ? incoming.reviewRating : null)
                });
                this.leads = (this.leads || []).map((lead) => lead.id === match.id ? merged : lead);
                this.persist();
                this.resetReview();
                this.resetScan();
                this.currentView = 'leads';
                this.activeTab = 'leads';
                this.toast(`Merged into ${merged.name || 'existing lead'}.`, 'success');
                return merged;
            },

            saveAsNewFromDuplicate() {
                this.reviewAllowDuplicate = true;
                return this.saveReview(false);
            },

            // ── Outreach queue ───────────────────────────────────────────────
            get queueActiveTemplate() {
                const templates = Array.isArray(this.templates) ? this.templates : [];
                return templates.find((tpl) => tpl && tpl.id === this.queueTemplateId) || templates[0] || null;
            },

            toQueueRecord(lead) {
                const source = lead && typeof lead === 'object' ? lead : {};
                const phone = this.primaryPhone(source, true);
                const rawStatus = String(source.status || 'Pending').toLowerCase();
                const status = rawStatus === 'done' ? 'DONE' : (rawStatus === 'contacted' ? 'CONTACTED' : 'NEW');
                return {
                    ID: source.id || '',
                    Name: source.name || '',
                    Business: source.company || '',
                    Phone: phone && phone.number ? phone.number : '',
                    Email: source.email || '',
                    City: source.city || '',
                    Niche: source.niche || source.industry || '',
                    Status: status,
                    FollowUpDate: source.nextFollowUp || '',
                    Notes: source.note || ''
                };
            },

            get outreachQueueState() {
                const empty = { totalMatched: 0, eligibleCount: 0, ineligibleCount: 0, items: [] };
                const queueApi = globalScope.ClientHubWhatsAppQueue;
                if (!Core || !queueApi || typeof queueApi.buildOutreachQueueItems !== 'function') return empty;
                const template = this.queueActiveTemplate;
                const leads = Array.isArray(this.leads) ? this.leads : [];
                const records = leads.map((lead) => this.toQueueRecord(lead));
                const criteria = {
                    query: this.queueSearchQuery,
                    status: this.queueStatusFilter,
                    dueOnOrBefore: this.queueDueTodayOnly ? Core.todayDateKey(new Date()) : '',
                    excludeIds: this.queuedContactedIds
                };
                const view = this;
                return queueApi.buildOutreachQueueItems(records, criteria, {
                    defaultCountryCode: '91',
                    template: template ? template.text : '',
                    buildUrl: (record) => {
                        if (!record || !template) return null;
                        const lead = leads.find((item) => item && item.id === record.ID);
                        if (!lead) return null;
                        const message = Core.interpolateTemplate(template.text || '', lead, view.waOutreachOptions);
                        return Core.buildWhatsAppUrl(lead, message) || null;
                    }
                });
            },

            get queueNextEligibleItem() {
                const items = (this.outreachQueueState && this.outreachQueueState.items) || [];
                return items.find((item) => item && item.eligible && item.url) || null;
            },

            get queueNextLeadLabel() {
                const item = this.queueNextEligibleItem;
                if (!item) return '';
                return item.name || item.business || item.id || 'Unnamed lead';
            },

            get queueMessagePreview() {
                const item = this.queueNextEligibleItem;
                const template = this.queueActiveTemplate;
                if (!item || !template || !Core) return '';
                const lead = (this.leads || []).find((candidate) => candidate && candidate.id === item.id);
                if (!lead) return '';
                return Core.interpolateTemplate(template.text || '', lead, this.waOutreachOptions);
            },

            get queueContactedLeads() {
                const ids = Array.isArray(this.queuedContactedIds) ? this.queuedContactedIds : [];
                return ids
                    .map((id) => (this.leads || []).find((lead) => lead && lead.id === id))
                    .filter(Boolean);
            },

            openOutreachQueue() {
                const templates = Array.isArray(this.templates) ? this.templates : [];
                if (!templates.some((tpl) => tpl && tpl.id === this.queueTemplateId)) {
                    const preferred = templates.find((tpl) => tpl && tpl.id === this.selectedFollowTemplateId) || templates[0] || null;
                    this.queueTemplateId = preferred ? preferred.id : '';
                }
                this.queueNotice = '';
                this.queueSheetOpen = true;
                this.stopScanCamera();
            },

            closeOutreachQueue() {
                this.queueSheetOpen = false;
            },

            resolveOpenedQueueEntries(items, summary) {
                const openedIds = Array.isArray(summary && summary.openedIds) ? summary.openedIds : [];
                return (Array.isArray(items) ? items : []).filter((entry) => entry && entry.id && openedIds.includes(entry.id));
            },

            markOpenedLeadsContacted(openedItems) {
                if (!Array.isArray(openedItems) || openedItems.length === 0) return;
                const openedIds = [];
                for (const entry of openedItems) {
                    const targetId = (entry && (entry.id || entry.leadId)) || '';
                    if (targetId && !openedIds.includes(targetId)) openedIds.push(targetId);
                }
                if (openedIds.length === 0) return;

                const queued = Array.isArray(this.queuedContactedIds) ? this.queuedContactedIds.slice() : [];
                for (const id of openedIds) {
                    if (!queued.includes(id)) queued.push(id);
                }
                this.queuedContactedIds = queued;

                if (!this.queueAutoMarkContacted) return;
                let changed = false;
                const nextLeads = (this.leads || []).map((lead) => {
                    if (!lead || !openedIds.includes(lead.id) || lead.status !== 'Pending') return lead;
                    changed = true;
                    return Object.assign({}, lead, { status: 'Contacted' });
                });
                if (changed) {
                    this.leads = nextLeads;
                    this.persist();
                }
            },

            openNextQueuedLead() {
                const queueApi = globalScope.ClientHubWhatsAppQueue;
                const items = (this.outreachQueueState && this.outreachQueueState.items) || [];
                if (!queueApi || typeof queueApi.batchOpenOutreachQueue !== 'function' || items.length === 0) return null;
                const summary = queueApi.batchOpenOutreachQueue(items, { maxBatchSize: 1 });
                const openedEntries = this.resolveOpenedQueueEntries(items, summary);
                this.markOpenedLeadsContacted(openedEntries);
                this.recordOpenedOutcomes(openedEntries);
                const openedName = openedEntries[0]
                    ? (openedEntries[0].name || openedEntries[0].business || openedEntries[0].id)
                    : '';
                this.queueNotice = summary.openedCount > 0
                    ? `Opened WhatsApp chat for ${openedName || 'lead'}.`
                    : 'Popup blocked by browser — allow popups for outreach.';
                this.toast(this.queueNotice, summary.openedCount > 0 ? 'success' : 'warn');
                return summary;
            },

            batchOpenQueuedLeads() {
                const queueApi = globalScope.ClientHubWhatsAppQueue;
                const items = (this.outreachQueueState && this.outreachQueueState.items) || [];
                if (!queueApi || typeof queueApi.batchOpenOutreachQueue !== 'function' || items.length === 0) return null;
                const summary = queueApi.batchOpenOutreachQueue(items, {
                    maxBatchSize: this.queueBatchSize || 5
                });
                const openedEntries = this.resolveOpenedQueueEntries(items, summary);
                this.markOpenedLeadsContacted(openedEntries);
                this.recordOpenedOutcomes(openedEntries);
                const remaining = Number(summary.remainingEligible || 0);
                this.queueNotice = `Opened ${summary.openedCount} of ${summary.attempted || summary.openedCount} queued WhatsApp chat(s)` +
                    (remaining > 0 ? ` · ${remaining} still in queue` : '');
                this.toast(this.queueNotice, 'success');
                return summary;
            },

            getOutreachProgressPercent() {
                const opened = Array.isArray(this.queuedContactedIds) ? this.queuedContactedIds.length : 0;
                const remaining = this.outreachQueueState && typeof this.outreachQueueState.eligibleCount === 'number'
                    ? this.outreachQueueState.eligibleCount
                    : 0;
                const total = opened + remaining;
                if (total <= 0) return 0;
                return Math.min(100, Math.max(0, Math.round((opened / total) * 100)));
            },

            resetOutreachSession() {
                this.queuedContactedIds = [];
                this.queueNotice = 'Outreach queue session reset — ready to open leads one by one.';
            },

            // ── WhatsApp sheet ───────────────────────────────────────────────
            get waLead() {
                if (!this.waLeadId) return null;
                return (this.leads || []).find((lead) => lead.id === this.waLeadId) || null;
            },

            get waPackOptions() {
                const api = whatsAppLinkApi();
                if (api && Array.isArray(api.WHATSAPP_OUTREACH_PACKS) && api.WHATSAPP_OUTREACH_PACKS.length) {
                    return api.WHATSAPP_OUTREACH_PACKS;
                }
                return OUTREACH_PACKS_FALLBACK;
            },

            get waPresetsForPack() {
                const api = whatsAppLinkApi();
                if (!api || typeof api.getWhatsAppPresetsByPack !== 'function') return [];
                const presets = api.getWhatsAppPresetsByPack(this.waPack || 'event', this.waCustomPresets || []) || [];
                return presets.filter((preset) => preset && preset.channel !== 'email');
            },

            get waStageOptions() {
                const stages = [];
                for (const preset of this.waPresetsForPack) {
                    if (preset.touchStage && !stages.includes(preset.touchStage)) stages.push(preset.touchStage);
                }
                return stages.length ? stages : ['Day 0'];
            },

            get waActivePreset() {
                if (!this.waPresetId) return null;
                const api = whatsAppLinkApi();
                if (!api || typeof api.getWhatsAppPresetById !== 'function') return null;
                return api.getWhatsAppPresetById(this.waPresetId, this.waCustomPresets || []) || null;
            },

            get waActivePresetLabel() {
                const preset = this.waActivePreset;
                if (!preset) return '';
                return `${preset.packLabel || ''} - ${preset.touchStage || ''} ${preset.label || ''}`.replace(/\s+/g, ' ').trim();
            },

            get waOutreachOptions() {
                return {
                    event: this.waEventContext,
                    hook: this.waHookNote,
                    proof: this.waProofPoint,
                    jobTitle: this.waJobTitle
                };
            },

            get waReadiness() {
                const text = String(this.waMessage || '');
                const api = whatsAppLinkApi();
                if (api && typeof api.evaluateWhatsAppReplyReadiness === 'function') {
                    try {
                        return api.evaluateWhatsAppReplyReadiness(text);
                    } catch (_err) { /* fall through */ }
                }
                const wordCount = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
                let tone = 'success';
                let label = 'Concise';
                if (wordCount > 80) {
                    tone = 'danger';
                    label = 'Shorten for better replies';
                } else if (wordCount > 50) {
                    tone = 'warning';
                    label = 'Getting long';
                }
                const lower = text.toLowerCase();
                const spamMatches = OUTREACH_SPAM_PATTERNS.filter((phrase) => lower.includes(phrase));
                return {
                    wordCount,
                    tone,
                    label,
                    spamMatches,
                    spamHint: spamMatches.length
                        ? 'Soft hint: lead with value instead of "just checking in", "just following up", "bumping this" or "10x".'
                        : ''
                };
            },

            get waCtaOn() {
                return String(this.waMessage || '').includes(OUTREACH_CTA_TEXT);
            },

            get waOptoutOn() {
                return String(this.waMessage || '').includes(OUTREACH_OPTOUT_TEXT);
            },

            openWhatsAppFromDetail(lead) {
                if (!lead) return;
                const id = lead.id || '';
                this.openWhatsAppSheet(lead);
                this.closeLeadDetail();
                this.waLeadId = id;
            },

            renderOutreachMessage(templateText) {
                const lead = this.waLead;
                if (!lead) return '';
                return Core.interpolateTemplate(templateText || '', lead, this.waOutreachOptions);
            },

            openWhatsAppSheet(lead) {
                if (!lead) return;
                this.waLeadId = lead.id || '';
                const context = Core.parseOutreachContext(lead);
                const stickyEvent = readLocalValue(OUTREACH_EVENT_STORAGE_KEY);
                this.waEventContext = context.event || stickyEvent || '';
                this.waHookNote = context.hook || this.waHookNote || '';
                this.waProofPoint = context.proof || this.waProofPoint || '';
                this.waJobTitle = context.jobTitle || '';
                const validPackIds = this.waPackOptions.map((pack) => pack.id);
                const storedPack = readLocalValue(OUTREACH_PACK_STORAGE_KEY);
                this.waPack = validPackIds.includes(storedPack) ? storedPack : (validPackIds[0] || 'event');
                this.waPresetId = '';
                this.waTouchStage = 'Day 0';
                this.waMessageDirty = false;
                const firstTemplate = this.templates && this.templates.length ? this.templates[0] : null;
                this.waTemplateId = firstTemplate ? firstTemplate.id : '';
                this.waMessage = firstTemplate ? Core.interpolateTemplate(firstTemplate.text, lead, this.waOutreachOptions) : '';
                this.waStage = 'compose';
                this.waManageOpen = false;
                this.lastWaUrl = '';
                this.waSheetOpen = true;
                this.stopScanCamera();
            },

            closeWhatsAppSheet() {
                this.waSheetOpen = false;
                this.waManageOpen = false;
                this.waStage = 'compose';
                this.waPresetId = '';
                this.waMessageDirty = false;
            },

            selectWaTemplate(templateId) {
                const template = (this.templates || []).find((item) => item.id === templateId);
                if (!template) return;
                this.waTemplateId = template.id;
                this.waPresetId = '';
                this.waMessage = this.renderOutreachMessage(template.text);
                this.waMessageDirty = false;
            },

            selectWaPack(packId) {
                if (!packId) return;
                this.waPack = packId;
                writeLocalValue(OUTREACH_PACK_STORAGE_KEY, packId);
                const presets = (this.waPresetsForPack || []);
                const first = presets.find((preset) => preset.touchStage === 'Day 0') || presets[0] || null;
                if (first) {
                    this.applyWaPreset(first);
                } else {
                    this.waPresetId = '';
                    this.waTouchStage = 'Day 0';
                }
            },

            selectWaStage(stage) {
                if (!stage) return;
                this.waTouchStage = stage;
                const preset = this.waPresetsForPack.find((item) => item.touchStage === stage) || null;
                if (preset) this.applyWaPreset(preset);
            },

            selectWaPresetById(presetId) {
                if (!presetId) return;
                const preset = this.waPresetsForPack.find((item) => item && (item.id === presetId || item.ID === presetId)) || null;
                if (preset) this.applyWaPreset(preset);
            },

            applyWaPreset(preset) {
                if (!preset) return;
                this.waPresetId = preset.id || '';
                this.waOutcomePresetId = preset.id || this.waOutcomePresetId || 'event_day0';
                this.waPack = preset.pack || this.waPack;
                this.waTouchStage = preset.touchStage || 'Day 0';
                this.waTemplateId = '';
                this.waMessage = this.renderOutreachMessage(preset.template);
                this.waMessageDirty = false;
            },

            onWaContextChange() {
                writeLocalValue(OUTREACH_EVENT_STORAGE_KEY, this.waEventContext || '');
                const preset = this.waActivePreset;
                if (preset && !this.waMessageDirty) {
                    this.waMessage = this.renderOutreachMessage(preset.template);
                }
            },

            onWaMessageEdited() {
                this.waMessageDirty = true;
            },

            toggleWaFooter(kind) {
                const snippet = kind === 'cta' ? OUTREACH_CTA_TEXT : (kind === 'optout' ? OUTREACH_OPTOUT_TEXT : '');
                if (!snippet) return;
                let message = String(this.waMessage || '');
                if (message.includes(snippet)) {
                    message = message
                        .replace(snippet, '')
                        .replace(/[ \t]{2,}/g, ' ')
                        .replace(/[ \t]+$/gm, '')
                        .trim();
                } else {
                    const base = message.trim();
                    message = base ? `${base} ${snippet}` : snippet;
                }
                this.waMessage = message;
                this.waMessageDirty = true;
            },

            openTemplateEditorFromScenario() {
                const preset = this.waActivePreset;
                if (!preset) return;
                const stepMatch = String(preset.touchStage || '').match(/(\d+)/);
                const step = stepMatch ? Number(stepMatch[1]) : 0;
                const label = `${preset.packLabel || 'Outreach'} - ${preset.touchStage || 'Day 0'} ${preset.label || ''}`
                    .replace(/\s+/g, ' ')
                    .trim();
                this.templateDraft = {
                    id: '',
                    step,
                    label,
                    text: preset.template || '',
                    isNew: true
                };
                this.templateEditorOpen = true;
            },

            insertWaToken(token) {
                if (!token) return;
                const base = String(this.waMessage || '');
                const spacer = base && !/[ \t\n]$/.test(base) ? ' ' : '';
                this.waMessage = base ? `${base}${spacer}${token}` : token;
                this.waMessageDirty = true;
            },

            editTemplateFromWa(template) {
                this.openTemplateEditor(template);
            },

            addTemplateFromWa() {
                this.openTemplateEditor(null);
            },

            deleteTemplateFromWa(template) {
                if (!template) return;
                this.deleteTemplate(template.id);
            },

            async copyWaMessage() {
                const text = String(this.waMessage || '');
                let copied = false;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                        await navigator.clipboard.writeText(text);
                        copied = true;
                    }
                } catch (_err) {
                    copied = false;
                }
                if (!copied) {
                    try {
                        const helper = document.createElement('textarea');
                        helper.value = text;
                        helper.setAttribute('readonly', '');
                        helper.style.position = 'fixed';
                        helper.style.top = '-1000px';
                        helper.style.opacity = '0';
                        document.body.appendChild(helper);
                        helper.select();
                        copied = Boolean(document.execCommand && document.execCommand('copy'));
                        document.body.removeChild(helper);
                    } catch (_err) {
                        copied = false;
                    }
                }
                this.toast(copied ? 'Message copied.' : 'Copy unavailable — select the text and copy manually.', copied ? 'success' : 'warn');
            },

            openWhatsAppChat() {
                const lead = this.waLead;
                if (!lead) return;
                
                // Check if we have a WhatsApp phone number
                const waPhone = this.primaryPhone(lead, true);
                const digits = waPhone ? Core.normalizePhoneDigits(waPhone.number) : '';
                
                if (digits.length === 10) {
                    const url = Core.buildWhatsAppUrl(lead, this.waMessage);
                    if (!url) return;
                    this.lastWaUrl = url;
                    if (lead.status === 'Pending') lead.status = 'Contacted';
                    lead.lastContacted = new Date().toISOString();
                    this.persist();
                    this.waStage = 'stamp';
                    try {
                        globalScope.open(url, '_blank', 'noopener,noreferrer');
                    } catch (_err) { /* popup blocked */ }
                } else if (lead.email) {
                    // Fallback to email
                    const api = whatsAppLinkApi();
                    if (api && typeof api.sendEmailFallback === 'function') {
                        api.sendEmailFallback(lead, { template: this.waMessage, stage: 'Follow-up' });
                        this.toast('No WhatsApp number - email fallback triggered.', 'info');
                        if (lead.status === 'Pending') lead.status = 'Contacted';
                        lead.lastContacted = new Date().toISOString();
                        this.persist();
                        this.waSheetOpen = false;
                    }
                } else {
                    this.toast('Add a 10-digit mobile number or email before opening WhatsApp.', 'warn');
                }
            },

            stampFollowUp(kind) {
                const lead = this.waLead;
                if (!lead) return;
                if (kind === 'done') {
                    lead.status = 'Done';
                    lead.nextFollowUp = null;
                } else {
                    const days = kind === 'tomorrow' ? 1 : kind === '3days' ? 3 : 7;
                    lead.nextFollowUp = Core.addDaysDateKey(days, new Date());
                    if (lead.status === 'Pending' || lead.status === 'Done') lead.status = 'Contacted';
                }
                lead.lastContacted = lead.lastContacted || new Date().toISOString();
                this.persist();
                const savedMessage = kind === 'done'
                    ? `${lead.name || 'Lead'} marked as done.`
                    : `Follow-up set for ${lead.nextFollowUp}.`;
                this.waSheetOpen = false;
                this.waStage = 'compose';
                this.waManageOpen = false;
                this.toast(savedMessage, 'success');
            },

            // ── Shared template manager ──────────────────────────────────────
            get selectedFollowTemplate() {
                if (!this.templates || this.templates.length === 0) return null;
                return this.templates.find((tpl) => tpl.id === this.selectedFollowTemplateId) || this.templates[0];
            },
            selectedFollowTemplateId: '',

            selectFollowTemplate(templateId) {
                this.selectedFollowTemplateId = templateId;
            },

            openTemplateEditor(template) {
                if (template && typeof template === 'object') {
                    this.templateDraft = {
                        id: template.id,
                        step: Number(template.step) || 0,
                        label: template.label || '',
                        text: template.text || '',
                        isNew: false
                    };
                } else {
                    const maxStep = (this.templates || []).reduce((max, tpl) => Math.max(max, Number(tpl.step) || 0), 0);
                    const nextStep = maxStep + 1;
                    this.templateDraft = {
                        id: '',
                        step: nextStep,
                        label: `Day ${nextStep} — New Template`,
                        text: 'Hi {FirstName}, ',
                        isNew: true
                    };
                }
                this.templateEditorOpen = true;
            },

            closeTemplateEditor() {
                this.templateEditorOpen = false;
            },

            insertEditorToken(token) {
                if (!token) return;
                const base = String(this.templateDraft.text || '');
                this.templateDraft.text = base ? `${base} ${token}` : token;
            },

            saveTemplate() {
                const label = String(this.templateDraft.label || '').trim();
                const text = String(this.templateDraft.text || '').trim();
                const stepNumber = Number(this.templateDraft.step);
                if (!label) {
                    this.toast('Give the template a short label.', 'warn');
                    return;
                }
                if (!text) {
                    this.toast('Add message text for the template.', 'warn');
                    return;
                }
                let saved;
                if (this.templateDraft.id) {
                    const existing = (this.templates || []).find((tpl) => tpl.id === this.templateDraft.id);
                    if (existing) {
                        saved = Object.assign({}, existing, {
                            step: Number.isFinite(stepNumber) ? stepNumber : existing.step,
                            label,
                            text
                        });
                    }
                    this.templates = this.templates.map((tpl) => tpl.id === this.templateDraft.id ? saved : tpl);
                } else {
                    saved = {
                        id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        step: Number.isFinite(stepNumber) ? stepNumber : 0,
                        label,
                        text
                    };
                    this.templates = [...this.templates, saved];
                }
                this.templates = this.templates.slice().sort((a, b) => Number(a.step) - Number(b.step));
                if (!this.selectedFollowTemplateId && this.templates.length) {
                    this.selectedFollowTemplateId = this.templates[0].id;
                }
                if (this.waTemplateId && saved && this.waTemplateId === saved.id) {
                    const lead = this.waLead;
                    if (lead) {
                        this.waMessage = Core.interpolateTemplate(saved.text, lead, this.waOutreachOptions);
                        this.waMessageDirty = false;
                    }
                }
                this.persist();
                this.templateEditorOpen = false;
                this.toast('Template saved.', 'success');
            },

            deleteTemplate(id) {
                if (!id) return false;
                if (!Array.isArray(this.templates) || this.templates.length <= 1) {
                    this.toast('Keep at least one template.', 'warn');
                    return false;
                }
                const existing = this.templates.find((tpl) => tpl.id === id);
                this.templates = this.templates.filter((tpl) => tpl.id !== id);
                if (this.selectedFollowTemplateId === id) {
                    this.selectedFollowTemplateId = this.templates[0] ? this.templates[0].id : '';
                }
                if (this.waTemplateId === id) {
                    const nextTemplate = this.templates[0];
                    this.waTemplateId = nextTemplate ? nextTemplate.id : '';
                    const lead = this.waLead;
                    if (nextTemplate && lead) {
                        this.waMessage = Core.interpolateTemplate(nextTemplate.text, lead, this.waOutreachOptions);
                        this.waMessageDirty = false;
                    }
                }
                if (this.templateDraft && this.templateDraft.id === id) this.templateEditorOpen = false;
                this.persist();
                this.toast(`Deleted ${existing ? existing.label : 'template'}.`, 'success');
                return true;
            },

            deleteTemplateFromEditor() {
                if (!this.templateDraft || !this.templateDraft.id) {
                    this.templateEditorOpen = false;
                    return;
                }
                this.deleteTemplate(this.templateDraft.id);
            },

            duplicateTemplateFromEditor() {
                if (!this.templateDraft || !this.templateDraft.id) {
                    this.templateEditorOpen = false;
                    return;
                }
                const template = this.templates.find((tpl) => tpl.id === this.templateDraft.id);
                if (template) {
                    this.templateEditorOpen = false;
                    this.openTemplateEditor({
                        step: (Number(template.step) || 0) + 1,
                        label: `Copy of ${template.label}`,
                        text: template.text
                    });
                }
            },

            async copyToken(token) {
                if (!token) return;
                let copied = false;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                        await navigator.clipboard.writeText(token);
                        copied = true;
                    }
                } catch (_err) {
                    copied = false;
                }
                if (!copied) {
                    try {
                        const helper = document.createElement('textarea');
                        helper.value = token;
                        helper.setAttribute('readonly', '');
                        helper.style.position = 'fixed';
                        helper.style.top = '-1000px';
                        helper.style.opacity = '0';
                        document.body.appendChild(helper);
                        helper.select();
                        copied = Boolean(document.execCommand && document.execCommand('copy'));
                        document.body.removeChild(helper);
                    } catch (_err) {
                        copied = false;
                    }
                }
                this.toast(copied ? `Copied ${token}` : `Token: ${token}`, copied ? 'success' : 'info');
            },

            // ── Settings / backup ────────────────────────────────────────────
            get needsBackupAlert() {
                if (!this.lastBackupAt) return true;
                if (Number(this.newLeadsSinceBackup || 0) >= 5) return true;
                const stamp = Date.parse(this.lastBackupAt);
                if (!Number.isFinite(stamp)) return true;
                return (Date.now() - stamp) >= 7 * 24 * 60 * 60 * 1000;
            },

            get storageBytes() {
                if (!Core) return 0;
                return Core.storageByteSize({
                    leads: this.leads,
                    templates: this.templates,
                    lastBackupAt: this.lastBackupAt,
                    newLeadsSinceBackup: this.newLeadsSinceBackup
                });
            },

            get storageKbLabel() {
                const kb = this.storageBytes / 1024;
                return `${kb < 10 ? kb.toFixed(2) : kb.toFixed(1)} KB`;
            },

            get lastBackupLabel() {
                if (!this.lastBackupAt) return 'Never';
                const date = new Date(this.lastBackupAt);
                if (Number.isNaN(date.getTime())) return 'Unknown';
                return date.toLocaleString();
            },

            get backupAgeLabel() {
                if (!this.lastBackupAt) return 'No local backup yet';
                const stamp = Date.parse(this.lastBackupAt);
                if (!Number.isFinite(stamp)) return 'Unknown backup age';
                const days = Math.floor((Date.now() - stamp) / (24 * 60 * 60 * 1000));
                if (days <= 0) return 'Backed up today';
                if (days === 1) return 'Backed up 1 day ago';
                return `Backed up ${days} days ago`;
            },

            // Google Reviews
            get googleReviewsSorted() {
                return (Array.isArray(this.googleReviews) ? this.googleReviews : [])
                    .slice()
                    .sort((a, b) => String((b && b.CreatedAt) || '').localeCompare(String((a && a.CreatedAt) || '')));
            },

            get googleReviewUrl() {
                const api = googleReviewsApi();
                if (!api || typeof api.buildGoogleReviewUrl !== 'function') return '';
                try {
                    return api.buildGoogleReviewUrl(this.googleReviewsConfig || {}) || '';
                } catch (_err) {
                    return '';
                }
            },

            get googleReviewSummary() {
                const fallback = { total: 0, ratedCount: 0, average: 0, pendingCount: 0, negativeCount: 0 };
                const api = googleReviewsApi();
                if (!api || typeof api.calculateReviewSummary !== 'function') return fallback;
                try {
                    return api.calculateReviewSummary(this.googleReviews) || fallback;
                } catch (_err) {
                    return fallback;
                }
            },

            get googleReviewsEntrySub() {
                if (!this.googleReviewUrl) return 'Set up a review link';
                const summary = this.googleReviewSummary;
                if (!summary || !summary.total) return 'Review link ready';
                return `${summary.average} avg \u00b7 ${summary.pendingCount} pending`;
            },

            openGoogleReviews() {
                this.googleReviewsTab = this.googleReviewUrl ? 'reviews' : 'setup';
                this.googleReviewAddOpen = false;
                this.googleReviewsNotice = '';
                this.googleReviewsOpen = true;
            },

            closeGoogleReviews() {
                this.googleReviewsOpen = false;
                this.googleReviewAddOpen = false;
            },

            setGoogleReviewsTab(tab) {
                if (!['reviews', 'setup'].includes(tab)) return;
                this.googleReviewsTab = tab;
                this.googleReviewsNotice = '';
            },

            saveGoogleReviewsConfig() {
                const api = googleReviewsApi();
                if (!api || typeof api.saveConfig !== 'function') {
                    this.googleReviewsNotice = 'Google Reviews helper is unavailable.';
                    return;
                }
                const saved = api.saveConfig(this.googleReviewsConfig || {}) || {};
                this.googleReviewsConfig = {
                    businessName: saved.businessName || '',
                    placeId: saved.placeId || '',
                    googleMapsUrl: saved.googleMapsUrl || ''
                };
                const hasLink = Boolean(this.googleReviewUrl);
                this.googleReviewsNotice = hasLink
                    ? 'Google Reviews setup saved.'
                    : 'Setup saved. Add a Place ID or Google Maps URL.';
                this.toast(this.googleReviewsNotice, hasLink ? 'success' : 'info');
            },

            addGoogleReview() {
                const api = googleReviewsApi();
                if (!api || typeof api.normalizeReview !== 'function') {
                    this.googleReviewsNotice = 'Google Reviews helper is unavailable.';
                    return;
                }
                const draft = this.googleReviewDraft || {};
                const review = api.normalizeReview({
                    Author: draft.author,
                    Rating: draft.rating,
                    Text: draft.text,
                    Status: 'PENDING'
                });
                this.googleReviews = [review].concat(Array.isArray(this.googleReviews) ? this.googleReviews : []);
                if (typeof api.saveReviews === 'function') {
                    const saved = api.saveReviews(this.googleReviews);
                    if (Array.isArray(saved)) this.googleReviews = saved;
                }
                this.googleReviewDraft.author = '';
                this.googleReviewDraft.text = '';
                this.googleReviewAddOpen = false;
                this.googleReviewsNotice = 'Review added locally.';
                this.toast('Review added locally.', 'success');
            },

            updateGoogleReviewStatus(review, nextStatus) {
                if (!review) return;
                const normalized = ['PENDING', 'RESPONDED', 'RESOLVED'].includes(String(nextStatus || '').toUpperCase())
                    ? String(nextStatus || '').toUpperCase()
                    : 'PENDING';
                this.googleReviews = (Array.isArray(this.googleReviews) ? this.googleReviews : []).map((item) => (
                    item && item.ID === review.ID
                        ? Object.assign({}, item, { Status: normalized, UpdatedAt: new Date().toISOString() })
                        : item
                ));
                const api = googleReviewsApi();
                if (api && typeof api.saveReviews === 'function') {
                    const saved = api.saveReviews(this.googleReviews);
                    if (Array.isArray(saved)) this.googleReviews = saved;
                }
                this.googleReviewsNotice = `Review marked ${normalized.toLowerCase()}.`;
                this.toast(this.googleReviewsNotice, 'success');
            },

            googleReviewRequestUrlFor(lead) {
                const source = lead && typeof lead === 'object' ? lead : {};
                const phone = this.primaryPhone(source, true);
                const record = {
                    Name: source.name || '',
                    Business: source.company || '',
                    Phone: phone && phone.number ? phone.number : ''
                };
                const api = googleReviewsApi();
                let url = '';
                if (api && typeof api.buildReviewRequestWhatsAppUrl === 'function') {
                    try {
                        url = api.buildReviewRequestWhatsAppUrl(record, this.googleReviewsConfig || {}, '91') || '';
                    } catch (_err) {
                        url = '';
                    }
                }
                return url || this.googleReviewUrl || '';
            },

            requestGoogleReview(lead) {
                if (!lead) return;
                const reviewUrl = this.googleReviewUrl;
                const targetUrl = this.googleReviewRequestUrlFor(lead);
                if (!targetUrl) {
                    this.toast('Configure a Google review link in Settings first.', 'warn');
                    return;
                }
                const nowIso = new Date().toISOString();
                lead.reviewRequestAt = nowIso;
                lead.reviewRequestStatus = 'REQUESTED';
                lead.reviewRequestUrl = reviewUrl;
                this.persist();
                this.toast(`Review request opened for ${lead.name || 'lead'}.`, 'success');
                try {
                    globalScope.open(targetUrl, '_blank', 'noopener,noreferrer');
                } catch (_err) { /* popup blocked is non-fatal */ }
            },

            openSettings() {
                this.settingsOpen = true;
                this.restorePreview = null;
                this.checkPwaHealth();
            },

            closeSettings() {
                this.settingsOpen = false;
            },

            downloadFile(filename, content, mimeType) {
                const blob = new Blob([content], { type: mimeType });
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.href = url;
                anchor.download = filename;
                anchor.style.display = 'none';
                document.body.appendChild(anchor);
                anchor.click();
                document.body.removeChild(anchor);
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            },

            exportJson() {
                if (!Core) return;
                const payload = Core.buildBackupPayload({
                    leads: this.leads,
                    templates: this.templates,
                    lastBackupAt: this.lastBackupAt,
                    newLeadsSinceBackup: this.newLeadsSinceBackup
                });
                const dateKey = Core.todayDateKey(new Date());
                const filename = `clienthub-backup-${dateKey}.json`;
                this.downloadFile(filename, JSON.stringify(payload, null, 2), 'application/json');
                this.lastBackupAt = payload.exportedAt;
                this.newLeadsSinceBackup = 0;
                this.persist();
                this.toast(`Backup saved: ${filename}`, 'success');
            },

            exportCsv() {
                if (!Core) return;
                const csv = Core.buildCsv(this.leads);
                const dateKey = Core.todayDateKey(new Date());
                const filename = `clienthub-leads-${dateKey}.csv`;
                this.downloadFile(filename, csv, 'text/csv;charset=utf-8');
                // CSV is a spreadsheet export, not a restorable full backup: keep
                // lastBackupAt / newLeadsSinceBackup untouched so the gear reminder
                // still nudges for a Full Backup (.json).
                this.toast(`CSV exported: ${filename}`, 'success');
            },

            triggerRestorePicker() {
                const input = this.$refs && this.$refs.restoreInput ? this.$refs.restoreInput : document.getElementById('restore-input');
                if (input && typeof input.click === 'function') input.click();
            },

            async handleRestoreFile(event) {
                const file = event && event.target && event.target.files ? event.target.files[0] : null;
                if (!file) return;
                try {
                    const text = await file.text();
                    const preview = Core.inspectRestorePayload(text, this.leads);
                    if (!preview || !preview.valid) {
                        this.restorePreview = null;
                        this.toast('That file is not a valid ClientHub backup.', 'error');
                    } else {
                        this.restorePreview = Object.assign({ fileName: file.name }, preview);
                    }
                } catch (_err) {
                    this.restorePreview = null;
                    this.toast('Could not read the backup file.', 'error');
                } finally {
                    if (event && event.target) event.target.value = '';
                }
            },

            cancelRestore() {
                this.restorePreview = null;
            },

            applyRestore(mode) {
                const preview = this.restorePreview;
                if (!preview || !preview.valid) return;
                if (mode === 'replace') {
                    this.leads = (preview.leads || []).map((lead) => Core.mapLegacyLead(lead));
                    if (preview.templates && preview.templates.length > 0) {
                        this.templates = preview.templates.slice().sort((a, b) => Number(a.step) - Number(b.step));
                    }
                    this.newLeadsSinceBackup = 0;
                    this.persist();
                    this.restorePreview = null;
                    this.toast(`Replaced all data with ${this.leads.length} lead(s).`, 'success');
                    return;
                }
                const merged = Core.mergeRestoredLeads(this.leads, preview.leads || []);
                this.leads = merged.leads;
                if (preview.templates && preview.templates.length > 0) {
                    this.templates = Core.mergeTemplates(this.templates, preview.templates)
                        .slice()
                        .sort((a, b) => Number(a.step) - Number(b.step));
                }
                this.newLeadsSinceBackup = Number(this.newLeadsSinceBackup || 0) + merged.added;
                this.persist();
                this.restorePreview = null;
                this.toast(`Merged ${merged.added} new lead(s), skipped ${merged.skipped} duplicate(s).`, 'success');
            },

            registerServiceWorker() {
                if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
                    this.pwaHealth = 'Service workers unsupported in this browser';
                    this.pwaHealthy = false;
                    return;
                }
                try {
                    if (!this._swControllerChangeBound) {
                        this._swControllerChangeBound = true;
                        this._swRefreshing = false;
                        const hadController = Boolean(navigator.serviceWorker.controller);
                        navigator.serviceWorker.addEventListener('controllerchange', () => {
                            // Never reload on first-install claim, and never reload
                            // more than once per page lifetime (prevents update loops).
                            if (!hadController || this._swRefreshing) return;
                            this._swRefreshing = true;
                            if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
                                window.location.reload();
                            }
                        });
                    }
                    navigator.serviceWorker.register('./sw.js', { scope: './' })
                        .then(() => this.checkPwaHealth())
                        .catch((err) => {
                            this.pwaHealthy = false;
                            this.pwaHealth = `Service Worker registration failed${err && err.message ? ': ' + err.message : ''}`;
                        });
                } catch (err) {
                    this.pwaHealthy = false;
                    this.pwaHealth = `Service Worker registration failed${err && err.message ? ': ' + err.message : ''}`;
                }
            },

            async checkPwaHealth() {
                if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
                    this.pwaHealthy = false;
                    this.pwaHealth = 'Service workers unsupported in this browser';
                    return;
                }
                try {
                    const registrations = await navigator.serviceWorker.getRegistrations();
                    const expectedScope = new URL('./', document.baseURI).href;
                    const registration = registrations.find((reg) => reg.scope === expectedScope) || registrations[0] || null;
                    if (!registration) {
                        this.pwaHealthy = false;
                        this.pwaHealth = 'Service Worker not registered yet';
                        return;
                    }
                    const state = registration.active ? 'active' : (registration.installing ? 'installing' : 'waiting');
                    const scopePath = new URL(registration.scope).pathname;
                    this.pwaHealthy = Boolean(registration.active);
                    this.pwaHealth = `Service Worker ${state} · scope ${scopePath}`;
                } catch (_err) {
                    this.pwaHealthy = false;
                    this.pwaHealth = 'PWA health check failed';
                }
            }
        };
    }

    globalScope.clientHubV2 = clientHubV2;

    if (typeof document !== 'undefined') {
        document.addEventListener('alpine:init', () => {
            if (globalScope.Alpine && typeof globalScope.Alpine.data === 'function') {
                globalScope.Alpine.data('clientHubV2', clientHubV2);
            }
        });
    }
})(typeof window !== 'undefined' ? window : globalThis);
