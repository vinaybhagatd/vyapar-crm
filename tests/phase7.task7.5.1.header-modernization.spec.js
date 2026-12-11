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

test.describe('Phase 7.5.1 - Header Modernization', () => {
  test('renders the dark identity header without changing structure or ids', async ({ browser }) => {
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
        const el = document.querySelector('#clienthub-lead-panel');
        return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
      });

      // 1. The header is still the first element inside <main>.
      const isFirstChild = await page.evaluate(() => {
        const main = document.querySelector('main');
        return Boolean(main && main.firstElementChild && main.firstElementChild.tagName === 'HEADER');
      });
      expect(isFirstChild).toBe(true);

      // 2. Content is intact.
      const header = page.locator('header');
      await expect(header.locator('h1')).toHaveText('ClientHub');
      await expect(header.locator('p')).toHaveText('Scan contacts and turn high-conversion WhatsApp pitches into a closed deal');
      await expect(header.locator('img')).toHaveAttribute('src', 'Icon-ClientHub-v1.1.png');
      await expect(header).toContainText('Offline Ready');

      // 3. The dark identity treatment is actually applied by the prebuilt stylesheet.
      const colours = await page.evaluate(() => {
        const header = document.querySelector('header');
        const heading = header.querySelector('h1');
        return {
          background: getComputedStyle(header).backgroundColor,
          heading: getComputedStyle(heading).color
        };
      });
      expect(colours.background).toBe('rgb(15, 23, 42)'); // slate-900
      expect(colours.heading).toBe('rgb(255, 255, 255)'); // white

      // 4. No horizontal overflow on a phone viewport.
      const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(hasHorizontalOverflow).toBe(false);

      // 5. Element ids used by the other specs still exist.
      for (const id of [
        'clienthub-lead-panel',
        'ocr-status',
        'confidence',
        'lead-name',
        'lead-phone',
        'lead-email',
        'lead-company',
        'save-lead-btn',
        'voice-capture-btn'
      ]) {
        await expect(page.locator(`#${id}`)).toHaveCount(1);
      }
    } finally {
      await context.close();
      server.close();
    }
  });

  test('keeps the markup clean and bumps the offline cache for the changed shell', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    // Regression guard: the reverted corruption appended duplicate <style> blocks after </html>.
    expect(html).not.toContain('<style');
    const afterClose = html.slice(html.indexOf('</html>') + '</html>'.length).trim();
    expect(afterClose).toBe('');

    // index.html is a core precached asset, so its change must ship under a new cache name.
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    expect(sw).toContain("const CACHE_NAME = 'clienthub-v20-cache';");
    expect(sw).toContain('"./index.html"');
    expect(sw).not.toContain('clienthub-v13-cache');
  });
});
