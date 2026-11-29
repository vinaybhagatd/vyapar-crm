const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.mjs': 'application/javascript; charset=utf-8'
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const filePath = path.join(ROOT, rel);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

test.describe('Phase 10 - Pause-Tolerant Voice Capture & Reset Lead', () => {
  test('captures name and mobile number across a pause and clears both on Reset Lead', async ({ browser }) => {
    const { server, url } = await startStaticServer();
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      window.__mockInstances = [];
      class MockSpeechRecognition {
        constructor() {
          this.continuous = false;
          this.interimResults = false;
          this.lang = 'en-IN';
          this.onresult = null;
          this.onend = null;
          this.onerror = null;
          this._listeners = {};
          this.active = false;
          window.__mockInstances.push(this);
        }
        addEventListener(type, fn) {
          this._listeners[type] = this._listeners[type] || [];
          this._listeners[type].push(fn);
        }
        start() {
          this.active = true;
        }
        stop() {
          this.active = false;
          if (typeof this.onend === 'function') this.onend({ type: 'end' });
          for (const fn of (this._listeners.end || [])) fn({ type: 'end' });
        }
        abort() {
          this.stop();
        }
        emitTranscript(transcriptText, isFinal = true) {
          const eventObj = {
            resultIndex: 0,
            results: [
              Object.assign([{ transcript: transcriptText, confidence: 0.96 }], { isFinal })
            ]
          };
          if (typeof this.onresult === 'function') this.onresult.call(this, eventObj);
          for (const fn of (this._listeners.result || [])) fn.call(this, eventObj);
        }
      }
      window.SpeechRecognition = MockSpeechRecognition;
      window.webkitSpeechRecognition = MockSpeechRecognition;
    });

    try {
      await page.goto(`${url}/index.html`, { waitUntil: 'load' });
      await page.waitForFunction(() => {
        const panel = document.querySelector('#clienthub-lead-panel');
        return Boolean(window.Alpine && window.Alpine.$data && panel && window.Alpine.$data(panel));
      });

      const voiceBtn = page.locator('#voice-capture-btn');
      await expect(voiceBtn).toBeVisible();
      await voiceBtn.click();

      await page.waitForFunction(() => Array.isArray(window.__mockInstances) && window.__mockInstances.length > 0);
      await page.evaluate(() => {
        const latest = window.__mockInstances[window.__mockInstances.length - 1];
        latest.emitTranscript('Rohan Deshmukh', true);
      });

      // Pause briefly while capture remains open for the mobile number
      await page.waitForTimeout(600);

      await page.evaluate(() => {
        const latest = window.__mockInstances[window.__mockInstances.length - 1];
        latest.emitTranscript('Rohan Deshmukh mobile 9820445566', true);
        latest.stop();
      });

      await expect(page.locator('#lead-name')).toHaveValue(/Rohan Deshmukh/i);
      await expect(page.locator('#lead-phone')).toHaveValue(/9820445566/);

      const resetBtn = page.locator('#reset-lead-btn, button').filter({ hasText: /reset/i }).first();
      await resetBtn.click();

      await expect(page.locator('#lead-name')).toHaveValue('');
      await expect(page.locator('#lead-phone')).toHaveValue('');
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
