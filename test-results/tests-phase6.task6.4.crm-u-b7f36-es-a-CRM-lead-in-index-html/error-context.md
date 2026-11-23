# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests\phase6.task6.4.crm-ui-wiring.spec.js >> Phase 6.4 - CRM Lead Save, List & Delete Wiring >> saves, lists across reload, and deletes a CRM lead in index.html
- Location: tests\phase6.task6.4.crm-ui-wiring.spec.js:49:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('#saved-leads-list')
Timeout: 5000ms
- Expected substring  - 1
+ Received string     + 4

- Karan Kulkarni
+
+                     
+                     
+                 

Call log:
  - Expect "toContainText" locator('#saved-leads-list') with timeout 5000ms
  - waiting for locator('#saved-leads-list')
    14 × locator resolved to <div id="saved-leads-list" class="divide-y divide-slate-100 border border-slate-200 rounded-lg">…</div>
       - unexpected value "
                    
                    
                "

```

# Page snapshot

```yaml
- main [ref=e2]:
  - generic [ref=e3]:
    - generic [ref=e4]:
      - img "ClientHub" [ref=e5]
      - generic [ref=e6]:
        - heading "ClientHub" [level=1] [ref=e7]
        - paragraph [ref=e8]: Offline-First Business Card & Lead OCR
    - generic [ref=e9]: Offline Ready
  - generic [ref=e10]:
    - generic [ref=e14]:
      - text: "Confidence:"
      - strong
      - text: "%"
    - generic [ref=e19]:
      - generic [ref=e20]: Scan Business Card or Lead Image
      - button "Scan Business Card or Lead Image" [ref=e22] [cursor=pointer]
    - generic [ref=e23]:
      - generic [ref=e24]:
        - generic [ref=e25]: Full Name
        - textbox "Full Name" [ref=e26]:
          - /placeholder: e.g. Meera Nair
          - text: Karan Kulkarni
      - generic [ref=e27]:
        - generic [ref=e28]: Email Address
        - textbox "Email Address" [ref=e29]:
          - /placeholder: e.g. meera@company.in
          - text: karan@kulkarniworks.in
      - generic [ref=e30]:
        - generic [ref=e31]: Phone Number
        - textbox "Phone Number" [ref=e32]:
          - /placeholder: e.g. +91 98204 77889
          - text: +91 98201 33445
      - generic [ref=e33]:
        - generic [ref=e34]: Business / Company
        - textbox "Business / Company" [ref=e35]:
          - /placeholder: e.g. Nair Logistics
          - text: Kulkarni Works
      - generic [ref=e36]:
        - generic [ref=e37]: City
        - textbox "City" [ref=e38]:
          - /placeholder: e.g. Thane
          - text: Thane
      - generic [ref=e39]:
        - generic [ref=e40]: Niche
        - textbox "Niche" [ref=e41]:
          - /placeholder: e.g. Logistics
          - text: Industrial
      - generic [ref=e42]:
        - generic [ref=e43]: Status
        - combobox "Status" [ref=e44]:
          - option "NEW" [selected]
          - option "CONTACTED"
          - option "FOLLOW_UP"
          - option "QUALIFIED"
          - option "WON"
          - option "LOST"
      - generic [ref=e45]:
        - generic [ref=e46]: Follow-Up Date
        - textbox "Follow-Up Date" [ref=e47]
      - generic [ref=e48]:
        - generic [ref=e49]: Notes
        - textbox "Notes" [ref=e50]:
          - /placeholder: Follow-up context or meeting notes...
    - generic [ref=e52]:
      - button "Save Lead" [active] [ref=e53] [cursor=pointer]
      - button "Reset Lead" [ref=e54] [cursor=pointer]
    - generic [ref=e55]: Recognized OCR Text
    - generic [ref=e59]:
      - heading "Saved CRM Leads ()" [level=2] [ref=e60]
      - button "Refresh List" [ref=e61] [cursor=pointer]
```

# Test source

```ts
  1  | /**
  2  |  * ClientHub
  3  |  * Phase 6.4 - CRM Lead Save, List & Delete UI Wiring Tests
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
  47 | test.describe('Phase 6.4 - CRM Lead Save, List & Delete Wiring', () => {
  48 | 
  49 |     test('saves, lists across reload, and deletes a CRM lead in index.html', async ({ page }) => {
  50 |         const { server, url } = await startStaticServer(PROJECT_ROOT);
  51 | 
  52 |         try {
  53 |             await page.goto(`${url}/index.html`, { waitUntil: 'load' });
  54 |             await page.waitForFunction(() => {
  55 |                 const el = document.querySelector('#clienthub-lead-panel');
  56 |                 return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
  57 |             });
  58 | 
  59 |             await page.fill('#lead-name', 'Karan Kulkarni');
  60 |             await page.fill('#lead-email', 'karan@kulkarniworks.in');
  61 |             await page.fill('#lead-phone', '+91 98201 33445');
  62 |             await page.fill('#lead-company', 'Kulkarni Works');
  63 |             await page.fill('#lead-city', 'Thane');
  64 |             await page.fill('#lead-niche', 'Industrial');
  65 |             await page.selectOption('#lead-status', 'NEW');
  66 |             await page.click('#save-lead-btn');
  67 | 
> 68 |             await expect(page.locator('#saved-leads-list')).toContainText('Karan Kulkarni');
     |                                                             ^ Error: expect(locator).toContainText(expected) failed
  69 | 
  70 |             await page.reload({ waitUntil: 'load' });
  71 |             await page.waitForFunction(() => {
  72 |                 const el = document.querySelector('#clienthub-lead-panel');
  73 |                 return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
  74 |             });
  75 |             await expect(page.locator('#saved-leads-list')).toContainText('Karan Kulkarni');
  76 | 
  77 |             const deleteBtn = page.locator('#saved-leads-list button', { hasText: 'Delete' }).first();
  78 |             await deleteBtn.click();
  79 |             await expect(page.locator('#saved-leads-list')).not.toContainText('Karan Kulkarni');
  80 | 
  81 |             const workerPath = path.join(PROJECT_ROOT, 'ocr.worker.js');
  82 |             if (fs.existsSync(workerPath)) {
  83 |                 const workerCode = fs.readFileSync(workerPath, 'utf8');
  84 |                 expect(workerCode).not.toContain('localStorage');
  85 |                 expect(workerCode).not.toContain('indexedDB');
  86 |                 expect(workerCode).not.toContain('fetch(');
  87 |             }
  88 |         } finally {
  89 |             await new Promise((resolve) => server.close(resolve));
  90 |         }
  91 |     });
  92 | 
  93 | });
```