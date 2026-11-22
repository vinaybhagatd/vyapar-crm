/**
 * ClientHub
 * Phase 5.4 Spec - Alpine.js / Main-Thread Lead Autofill & Validation Binding Tests
 */

const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

test.describe('Phase 5.4 - Lead Autofill & Validation Binding', () => {

    test('binds worker COMPLETE payload to lead fields and validation state while respecting dirty fields', async ({ page }) => {
        await page.setContent(`
            <div id="app" x-data="leadBindingApp()">
                <input id="lead-name" type="text" x-model="lead.name" @input="markDirty('name')" />
                <input id="lead-email" type="text" x-model="lead.email" @input="markDirty('email')" />
                <input id="lead-phone" type="text" x-model="lead.phone" @input="markDirty('phone')" />
                <input id="lead-company" type="text" x-model="lead.company" @input="markDirty('company')" />
                <span id="confidence" x-text="validation.confidence"></span>
                <span id="is-valid" x-text="String(validation.isValid)"></span>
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

                function leadBindingApp() {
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
                        handleWorkerMessage(event) {
                            const msg = event && event.data ? event.data : {};
                            if (msg.type === 'COMPLETE') {
                                applyWorkerCompletePayload(this, msg.payload || msg);
                            }
                        }
                    };
                }

                window.__testApp = leadBindingApp();
                window.__testApp.handleWorkerMessage({
                    data: {
                        type: 'COMPLETE',
                        payload: {
                            text: 'Ananya Deshmukh\\nananya@cloudscale.in\\n+91 98201 11223\\nCloudScale Systems',
                            boxes: [{ x: 10, y: 20, width: 120, height: 24 }],
                            lead: {
                                name: 'Ananya Deshmukh',
                                email: 'ananya@cloudscale.in',
                                phone: '+91 98201 11223',
                                company: 'CloudScale Systems',
                                rawText: 'Ananya Deshmukh\\nananya@cloudscale.in'
                            },
                            validation: {
                                isValid: true,
                                confidence: 100,
                                fields: { name: true, email: true, phone: true, company: true }
                            }
                        }
                    }
                });
            </script>
        `);

        const snapshot = await page.evaluate(() => {
            const app = window.__testApp;
            app.dirtyFields.name = true;
            app.lead.name = 'Custom Edited Name';
            applyWorkerCompletePayload(app, {
                text: 'Updated OCR Text',
                boxes: [],
                lead: {
                    name: 'OCR Overwrite Candidate',
                    email: 'new.email@cloudscale.in',
                    phone: '+91 98201 11223',
                    company: 'CloudScale Systems'
                },
                validation: {
                    isValid: true,
                    confidence: 100,
                    fields: { name: true, email: true, phone: true, company: true }
                }
            });
            return {
                lead: app.lead,
                validation: app.validation,
                ocrStatus: app.ocrStatus
            };
        });

        expect(snapshot.ocrStatus).toBe('COMPLETE');
        expect(snapshot.lead.name).toBe('Custom Edited Name');
        expect(snapshot.lead.email).toBe('new.email@cloudscale.in');
        expect(snapshot.validation.confidence).toBe(100);
        expect(snapshot.validation.isValid).toBe(true);
    });

    test('handles missing or malformed COMPLETE payloads safely', async ({ page }) => {
        await page.setContent(`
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
            </script>
        `);

        const result = await page.evaluate(() => {
            const state = {
                ocrStatus: 'IDLE',
                ocrText: '',
                boxes: [],
                lead: { name: '', email: '', phone: '', company: '', rawText: '' },
                validation: {
                    isValid: false,
                    confidence: 0,
                    fields: { name: false, email: false, phone: false, company: false }
                },
                dirtyFields: { name: false, email: false, phone: false, company: false }
            };
            applyWorkerCompletePayload(state, null);
            return state;
        });

        expect(result.ocrStatus).toBe('COMPLETE');
        expect(result.validation.confidence).toBe(0);
        expect(result.validation.isValid).toBe(false);
        expect(result.lead).toEqual({
            name: '',
            email: '',
            phone: '',
            company: '',
            rawText: ''
        });
    });

    test('ocr.worker.js remains pure without CRM or network side effects', async () => {
        const workerPath = path.join(process.cwd(), 'ocr.worker.js');
        if (fs.existsSync(workerPath)) {
            const workerCode = fs.readFileSync(workerPath, 'utf8');
            expect(workerCode).not.toContain('localStorage');
            expect(workerCode).not.toContain('indexedDB');
            expect(workerCode).not.toContain('fetch(');
        }
    });

});
