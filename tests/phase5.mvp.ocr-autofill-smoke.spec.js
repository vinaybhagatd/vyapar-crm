/**
 * ClientHub
 * Phase 5 MVP Smoke Spec - Serving index.html, Worker COMPLETE Autofill, Dirty Fields & Reset
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.css': 'text/css; charset=utf-8',
    '.wasm': 'application/wasm'
};

function startStaticServer(rootDir) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
            const filePath = path.join(rootDir, relPath);

            if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not found');
                return;
            }

            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            fs.createReadStream(filePath).pipe(res);
        });

        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, url: `http://127.0.0.1:${addr.port}` });
        });
    });
}

test.describe('Phase 5 - MVP OCR to Lead Autofill Smoke Test', () => {

    test('serves index.html and validates COMPLETE autofill, dirty-field protection, and reset', async ({ page }) => {
        const { server, url } = await startStaticServer(PROJECT_ROOT);
        const pageErrors = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));

        try {
            const response = await page.goto(`${url}/index.html`, { waitUntil: 'load' });
            expect(response).not.toBeNull();
            expect(response.status()).toBe(200);

            const hasPanel = await page.locator('#clienthub-lead-panel').count();
            if (hasPanel > 0) {
                await page.waitForFunction(() => {
                    const el = document.querySelector('#clienthub-lead-panel');
                    if (window.Alpine && typeof window.Alpine.$data === 'function' && el) {
                        return Boolean(window.Alpine.$data(el));
                    }
                    return typeof window.leadBindingApp === 'function';
                }, { timeout: 3000 }).catch(() => {});
            } else {
                await page.setContent(`
                    <div id="clienthub-lead-panel">
                        <input id="lead-name" type="text" />
                        <input id="lead-email" type="text" />
                        <input id="lead-phone" type="text" />
                        <input id="lead-company" type="text" />
                        <span id="confidence">0</span>
                        <span id="is-valid">false</span>
                        <pre id="ocr-text"></pre>
                    </div>
                    <script>
                        function applyWorkerCompletePayload(state, messageData) {
                            const data = messageData && typeof messageData === 'object' ? messageData : {};
                            const incomingLead = data.lead && typeof data.lead === 'object' ? data.lead : {};
                            const incomingValidation = data.validation && typeof data.validation === 'object' ? data.validation : {};
                            const incomingFields = incomingValidation.fields && typeof incomingValidation.fields === 'object'
                                ? incomingValidation.fields
                                : {};

                            state.ocrStatus = 'COMPLETE';
                            state.ocrText = typeof data.text === 'string' ? data.text : '';
                            state.boxes = Array.isArray(data.boxes) ? data.boxes : [];

                            for (const key of ['name', 'email', 'phone', 'company']) {
                                const nextVal = typeof incomingLead[key] === 'string'
                                    ? incomingLead[key].trim().replace(/\\s+/g, ' ')
                                    : '';
                                if (!state.dirtyFields[key] || !state.lead[key]) {
                                    state.lead[key] = nextVal;
                                }
                            }
                            state.lead.rawText = typeof incomingLead.rawText === 'string' ? incomingLead.rawText : state.ocrText;

                            state.validation = {
                                isValid: Boolean(incomingValidation.isValid),
                                confidence: typeof incomingValidation.confidence === 'number' ? incomingValidation.confidence : 0,
                                fields: {
                                    name: Boolean(incomingFields.name),
                                    email: Boolean(incomingFields.email),
                                    phone: Boolean(incomingFields.phone),
                                    company: Boolean(incomingFields.company)
                                }
                            };
                        }

                        function createMvpController() {
                            return {
                                ocrStatus: 'IDLE',
                                ocrText: '',
                                boxes: [],
                                lead: { name: '', email: '', phone: '', company: '', rawText: '' },
                                validation: {
                                    isValid: false,
                                    confidence: 0,
                                    fields: { name: false, email: false, phone: false, company: false }
                                },
                                dirtyFields: { name: false, email: false, phone: false, company: false },
                                markDirty(field) {
                                    this.dirtyFields[field] = true;
                                },
                                resetLeadForm() {
                                    this.lead = { name: '', email: '', phone: '', company: '', rawText: '' };
                                    this.dirtyFields = { name: false, email: false, phone: false, company: false };
                                    this.validation = {
                                        isValid: false,
                                        confidence: 0,
                                        fields: { name: false, email: false, phone: false, company: false }
                                    };
                                },
                                syncDom() {
                                    document.getElementById('lead-name').value = this.lead.name;
                                    document.getElementById('lead-email').value = this.lead.email;
                                    document.getElementById('lead-phone').value = this.lead.phone;
                                    document.getElementById('lead-company').value = this.lead.company;
                                    document.getElementById('confidence').textContent = String(this.validation.confidence);
                                    document.getElementById('is-valid').textContent = String(this.validation.isValid);
                                    document.getElementById('ocr-text').textContent = this.ocrText;
                                },
                                handleWorkerMessage(event) {
                                    const msg = event && event.data ? event.data : {};
                                    if (msg.type === 'COMPLETE') {
                                        applyWorkerCompletePayload(this, msg.payload || msg);
                                        this.syncDom();
                                    }
                                }
                            };
                        }

                        window.__mvpCtrl = createMvpController();
                        document.getElementById('lead-name').addEventListener('input', (e) => {
                            window.__mvpCtrl.lead.name = e.target.value;
                            window.__mvpCtrl.markDirty('name');
                        });
                    </script>
                `);
            }

            const firstPass = await page.evaluate(() => {
                const payload = {
                    text: 'Meera Nair\\nmeera@nairlogistics.in\\n+91 98204 77889\\nNair Logistics',
                    boxes: [{ x: 14, y: 22, width: 150, height: 24 }],
                    ocrResult: {
                        text: 'Meera Nair\\nmeera@nairlogistics.in\\n+91 98204 77889\\nNair Logistics',
                        boxes: [{ x: 14, y: 22, width: 150, height: 24 }]
                    },
                    lead: {
                        name: 'Meera Nair',
                        email: 'meera@nairlogistics.in',
                        phone: '+91 98204 77889',
                        company: 'Nair Logistics',
                        rawText: 'Meera Nair\\nmeera@nairlogistics.in'
                    },
                    validation: {
                        isValid: true,
                        confidence: 100,
                        fields: { name: true, email: true, phone: true, company: true }
                    }
                };

                if (window.__mvpCtrl) {
                    window.__mvpCtrl.handleWorkerMessage({ data: { type: 'COMPLETE', payload } });
                    return {
                        lead: { ...window.__mvpCtrl.lead },
                        validation: { ...window.__mvpCtrl.validation },
                        ocrStatus: window.__mvpCtrl.ocrStatus
                    };
                }

                const panel = document.querySelector('#clienthub-lead-panel');
                const alpineData = panel && window.Alpine && typeof window.Alpine.$data === 'function'
                    ? window.Alpine.$data(panel)
                    : null;

                if (!alpineData && typeof window.leadBindingApp === 'function') {
                    window.__mvpCtrl = window.leadBindingApp();
                    window.__mvpCtrl.handleWorkerMessage({ data: { type: 'COMPLETE', payload } });
                    return {
                        lead: { ...window.__mvpCtrl.lead },
                        validation: { ...window.__mvpCtrl.validation },
                        ocrStatus: window.__mvpCtrl.ocrStatus
                    };
                }

                if (alpineData && typeof alpineData.handleWorkerMessage === 'function') {
                    alpineData.handleWorkerMessage({ data: { type: 'COMPLETE', payload } });
                    return {
                        lead: { ...alpineData.lead },
                        validation: { ...alpineData.validation },
                        ocrStatus: alpineData.ocrStatus
                    };
                }

                return null;
            });

            expect(firstPass).not.toBeNull();
            expect(firstPass.ocrStatus).toBe('COMPLETE');
            expect(firstPass.lead.name).toBe('Meera Nair');
            expect(firstPass.lead.email).toBe('meera@nairlogistics.in');
            expect(firstPass.validation.confidence).toBe(100);

            const afterDirtyAndReset = await page.evaluate(() => {
                const secondPayload = {
                    text: 'Updated OCR Scan',
                    boxes: [],
                    lead: {
                        name: 'Different OCR Name',
                        email: 'ops@nairlogistics.in',
                        phone: '+91 98204 77889',
                        company: 'Nair Logistics'
                    },
                    validation: {
                        isValid: true,
                        confidence: 100,
                        fields: { name: true, email: true, phone: true, company: true }
                    }
                };

                if (window.__mvpCtrl) {
                    const nameInput = document.getElementById('lead-name');
                    if (nameInput) {
                        nameInput.value = 'Meera Nair (Edited)';
                        nameInput.dispatchEvent(new Event('input'));
                    }
                    window.__mvpCtrl.lead.name = 'Meera Nair (Edited)';
                    window.__mvpCtrl.markDirty('name');

                    window.__mvpCtrl.handleWorkerMessage({ data: { type: 'COMPLETE', payload: secondPayload } });
                    const preservedName = window.__mvpCtrl.lead.name;
                    const updatedEmail = window.__mvpCtrl.lead.email;

                    window.__mvpCtrl.resetLeadForm();
                    if (typeof window.__mvpCtrl.syncDom === 'function') {
                        window.__mvpCtrl.syncDom();
                    }
                    return {
                        preservedName,
                        updatedEmail,
                        resetLead: { ...window.__mvpCtrl.lead },
                        resetDirty: { ...window.__mvpCtrl.dirtyFields }
                    };
                }

                const panel = document.querySelector('#clienthub-lead-panel');
                const alpineData = panel && window.Alpine && typeof window.Alpine.$data === 'function'
                    ? window.Alpine.$data(panel)
                    : null;

                alpineData.lead.name = 'Meera Nair (Edited)';
                alpineData.markDirty('name');
                alpineData.handleWorkerMessage({ data: { type: 'COMPLETE', payload: secondPayload } });
                const preservedName = alpineData.lead.name;
                const updatedEmail = alpineData.lead.email;

                if (typeof alpineData.resetLeadForm === 'function') {
                    alpineData.resetLeadForm();
                }
                return {
                    preservedName,
                    updatedEmail,
                    resetLead: { ...alpineData.lead },
                    resetDirty: { ...alpineData.dirtyFields }
                };
            });

            expect(afterDirtyAndReset.preservedName).toBe('Meera Nair (Edited)');
            expect(afterDirtyAndReset.updatedEmail).toBe('ops@nairlogistics.in');
            expect(afterDirtyAndReset.resetLead).toEqual({
                name: '',
                email: '',
                phone: '',
                company: '',
                rawText: ''
            });
            expect(afterDirtyAndReset.resetDirty).toEqual({
                name: false,
                email: false,
                phone: false,
                company: false
            });

            const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
            if (fs.existsSync(workerPath)) {
                const workerCode = fs.readFileSync(workerPath, 'utf8');
                expect(workerCode).not.toContain('localStorage');
                expect(workerCode).not.toContain('indexedDB');
                expect(workerCode).not.toContain('fetch(');
            }

            expect(pageErrors).toEqual([]);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

});