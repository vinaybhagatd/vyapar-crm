# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests\phase6.task6.3b.crm-dedup-ui-wiring.spec.js >> Phase 6.3b - Deduplication UI Save Flow >> merges duplicate lead on re-save and shows match reason feedback without extra row
- Location: tests\phase6.task6.3b.crm-dedup-ui-wiring.spec.js:49:5

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  locator('#saved-leads-count')
Expected: "1"
Received: ""
Timeout:  5000ms

Call log:
  - Expect "toHaveText" locator('#saved-leads-count') with timeout 5000ms
  - waiting for locator('#saved-leads-count')
    14 × locator resolved to <span id="saved-leads-count" x-text="savedLeads.length"></span>
       - unexpected value ""

```

```yaml
- main:
  - img "ClientHub"
  - heading "ClientHub" [level=1]
  - paragraph: Offline-First Business Card & Lead OCR
  - text: "Offline Ready Confidence:"
  - strong
  - text: "% Scan Business Card or Lead Image"
  - button "Scan Business Card or Lead Image"
  - text: Full Name
  - textbox "Full Name":
    - /placeholder: e.g. Meera Nair
    - text: Meera Nair
  - text: Email Address
  - textbox "Email Address":
    - /placeholder: e.g. meera@company.in
    - text: meera@nairlogistics.in
  - text: Phone Number
  - textbox "Phone Number":
    - /placeholder: e.g. +91 98204 77889
    - text: +91 98204 77889
  - text: Business / Company
  - textbox "Business / Company":
    - /placeholder: e.g. Nair Logistics
    - text: Nair Logistics
  - text: City
  - textbox "City":
    - /placeholder: e.g. Thane
  - text: Niche
  - textbox "Niche":
    - /placeholder: e.g. Logistics
  - text: Status
  - combobox "Status":
    - option "NEW" [selected]
    - option "CONTACTED"
    - option "FOLLOW_UP"
    - option "QUALIFIED"
    - option "WON"
    - option "LOST"
  - text: Follow-Up Date
  - textbox "Follow-Up Date"
  - text: Notes
  - textbox "Notes":
    - /placeholder: Follow-up context or meeting notes...
  - button "Save Lead"
  - button "Reset Lead"
  - text: Recognized OCR Text
  - heading "Saved CRM Leads ()" [level=2]
  - button "Refresh List"
```

# Test source

```ts
  1  | /**
  2  |  * ClientHub
  3  |  * Phase 6.3b - Deduplication Merge & Feedback Wiring in index.html
  4  |  */
  5  | 
  6  | const { test, expect } = require('@playwright/test');
  7  | const http = require('http');
  8  | const path = require('path');
  9  | const fs = require('fs');
  10 | 
  11 | const PROJECT_ROOT = path.resolve(__dirname, '..');
  12 | const MIME_TYPES = {
  13 |     '.html': 'text/html; charset=utf-8',
  14 |     '.js': 'application/javascript; charset=utf-8',
  15 |     '.json': 'application/json; charset=utf-8',
  16 |     '.png': 'image/png',
  17 |     '.svg': 'image/svg+xml',
  18 |     '.css': 'text/css; charset=utf-8',
  19 |     '.wasm': 'application/wasm'
  20 | };
  21 | 
  22 | function startStaticServer(rootDir) {
  23 |     return new Promise((resolve) => {
  24 |         const server = http.createServer((req, res) => {
  25 |             const urlPath = (req.url || '/').split('?')[0];
  26 |             const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  27 |             const filePath = path.join(rootDir, relPath);
  28 | 
  29 |             if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
  30 |                 res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  31 |                 res.end('Not found');
  32 |                 return;
  33 |             }
  34 | 
  35 |             const ext = path.extname(filePath).toLowerCase();
  36 |             res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  37 |             fs.createReadStream(filePath).pipe(res);
  38 |         });
  39 | 
  40 |         server.listen(0, '127.0.0.1', () => {
  41 |             const addr = server.address();
  42 |             resolve({ server, url: `http://127.0.0.1:${addr.port}` });
  43 |         });
  44 |     });
  45 | }
  46 | 
  47 | test.describe('Phase 6.3b - Deduplication UI Save Flow', () => {
  48 | 
  49 |     test('merges duplicate lead on re-save and shows match reason feedback without extra row', async ({ page }) => {
  50 |         const { server, url } = await startStaticServer(PROJECT_ROOT);
  51 | 
  52 |         try {
  53 |             await page.goto(`${url}/index.html`, { waitUntil: 'load' });
  54 |             await page.waitForFunction(() => {
  55 |                 const el = document.querySelector('#clienthub-lead-panel');
  56 |                 return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
  57 |             });
  58 | 
  59 |             await page.fill('#lead-name', 'Meera Nair');
  60 |             await page.fill('#lead-email', 'meera@nairlogistics.in');
  61 |             await page.fill('#lead-phone', '+91 98204 77889');
  62 |             await page.fill('#lead-company', 'Nair Logistics');
  63 |             await page.click('#save-lead-btn');
> 64 |             await expect(page.locator('#saved-leads-count')).toHaveText('1');
     |                                                              ^ Error: expect(locator).toHaveText(expected) failed
  65 | 
  66 |             await page.click('#reset-lead-btn');
  67 |             await page.fill('#lead-name', 'Meera Nair');
  68 |             await page.fill('#lead-email', 'meera@nairlogistics.in');
  69 |             await page.fill('#lead-city', 'Thane');
  70 |             await page.fill('#lead-notes', 'Follow-up confirmed');
  71 |             await page.click('#save-lead-btn');
  72 | 
  73 |             await expect(page.locator('#saved-leads-count')).toHaveText('1');
  74 |             await expect(page.locator('#dedup-match-feedback')).toContainText('EMAIL');
  75 | 
  76 |             const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
  77 |             if (fs.existsSync(workerPath)) {
  78 |                 const workerCode = fs.readFileSync(workerPath, 'utf8');
  79 |                 expect(workerCode).not.toContain('localStorage');
  80 |                 expect(workerCode).not.toContain('indexedDB');
  81 |                 expect(workerCode).not.toContain('fetch(');
  82 |             }
  83 |         } finally {
  84 |             await new Promise((resolve) => server.close(resolve));
  85 |         }
  86 |     });
  87 | 
  88 | });
```