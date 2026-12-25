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

function startServer() {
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

test.describe('Phase 9 - Mobile Responsive PWA Shell', () => {
  test('renders mobile-first layout without horizontal overflow and exposes PWA manifest', async ({ browser }) => {
    const { server, url } = await startServer();
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    });
    const page = await context.newPage();
    try {
      await page.goto(`${url}/index.html`, { waitUntil: 'load' });
      await page.waitForFunction(() => {
        const el = document.querySelector('#v2-app');
        return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
      });

      const hasHorizontalOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > window.innerWidth;
      });
      expect(hasHorizontalOverflow).toBe(false);

      await expect(page.locator('#v2-topbar')).toBeVisible();
      await expect(page.locator('#leads-search')).toBeVisible();
      await expect(page.locator('#bottom-nav-leads')).toBeVisible();
      await expect(page.locator('#bottom-nav-scan')).toBeVisible();
      await expect(page.locator('#bottom-nav-followups')).toBeVisible();

      const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
      expect(manifestHref).toBeTruthy();
    } finally {
      await context.close();
      server.close();
    }
  });
});
