/**
 * ClientHub
 * Phase 10.7 - Subpath portability
 *
 * Regression guard for the defect where index.html referenced every asset with a
 * root-absolute path ("/vendor/alpine.min.js", "/crm-lead-store.js", ...). On GitHub
 * Pages a project site is served from /vyapar-crm/, so those resolved to the domain
 * root and 404'd: Alpine never loaded, Tailwind never applied and the panel never
 * mounted, while the OCR worker (already relative) still reported READY.
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const PREFIX = '/vyapar-crm/';

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.wasm': 'application/wasm',
    '.mjs': 'text/javascript; charset=utf-8',
    '.onnx': 'application/octet-stream'
};

// Serves the project under a /vyapar-crm/ prefix, mimicking GitHub Pages project sites.
function startSubpathServer(rootDir) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];

            if (!urlPath.startsWith(PREFIX)) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Outside deployment prefix');
                return;
            }

            const relPath = urlPath.slice(PREFIX.length).replace(/^\/+/, '') || 'index.html';
            const filePath = path.join(rootDir, relPath);

            if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not found');
                return;
            }

            const ext = path.extname(filePath).toLowerCase();
            const stat = fs.statSync(filePath);
            res.writeHead(200, {
                'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                'Content-Length': stat.size
            });
            fs.createReadStream(filePath).pipe(res);
        });

        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, url: `http://127.0.0.1:${addr.port}` });
        });
    });
}

test.describe('Phase 10.7 - Subpath portable asset paths', () => {

    test('index.html, manifest.json and sw.js use deployment-relative paths', () => {
        const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');

        // No root-absolute asset references of any kind.
        expect(html).not.toMatch(/(?:href|src)="\//);
        expect(html).not.toMatch(/register\('\//);

        // The v2 redesign assets stay deployment-relative.
        expect(html).toContain('src="vendor/alpine.min.js"');
        expect(html).toContain('href="src/styles/v2.css"');
        expect(html).toContain('src="crm-lead-store.js"');
        expect(html).toContain('src="crm-whatsapp-link.js"');
        expect(html).toContain('src="crm-whatsapp-queue.js"');
        expect(html).toContain('src="google-reviews.js"');
        expect(html).toContain('src="clienthub-v2-core.js"');
        expect(html).toContain('src="clienthub-v2-ui.js"');
        expect(html).toContain('href="manifest.json"');
        expect(html).toContain('href="Icon-ClientHub-v1.1.png"');
        const uiJs = fs.readFileSync(path.join(PROJECT_ROOT, 'clienthub-v2-ui.js'), 'utf8');
        expect(uiJs).toContain("register('./sw.js', { scope: './' })");

        const manifest = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'manifest.json'), 'utf8'));
        expect(manifest.start_url).toBe('./index.html');
        expect(manifest.scope).toBe('./');
        for (const icon of manifest.icons) {
            expect(icon.src.startsWith('/')).toBe(false);
        }

        const sw = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
        expect(sw).toContain("const CACHE_NAME = 'clienthub-v56-cache';");
        expect(sw).toContain('"./src/styles/v2.css"');
        expect(sw).toContain('"./crm-whatsapp-link.js"');
        expect(sw).toContain('"./google-reviews.js"');
        expect(sw).toContain('"./clienthub-v2-core.js"');
        expect(sw).toContain('"./clienthub-v2-ui.js"');
        expect(sw).toContain('"./voice-capture.js"');
    });

    test('app boots, styles and mounts when served from a /vyapar-crm/ subpath', async ({ page }) => {
        test.setTimeout(300000);
        const { server, url } = await startSubpathServer(PROJECT_ROOT);

        const failed = [];
        page.on('response', (r) => {
            // Chromium asks the origin root for /favicon.ico, which is outside the
            // deployment prefix by design; it is not an application asset.
            if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) {
                failed.push(`${r.status()} ${r.url()}`);
            }
        });

        try {
            await page.goto(`${url}${PREFIX}index.html`, { waitUntil: 'load', timeout: 120000 });

            // Alpine must load and mount the v2 shell; on the defect it was undefined.
            await page.waitForFunction(
                () => {
                    const el = document.getElementById('v2-app');
                    return Boolean(window.Alpine && window.Alpine.$data && el && window.Alpine.$data(el));
                },
                null,
                { timeout: 60000 }
            );

            const header = await page.evaluate(() => {
                const el = document.querySelector('#v2-topbar');
                if (!el) return null;
                return {
                    background: getComputedStyle(el).backgroundColor,
                    title: getComputedStyle(document.querySelector('.v2-view-title')).color
                };
            });

            // Dark v2 top bar / light title proves src/styles/v2.css actually loaded.
            expect(header).not.toBeNull();
            expect(header.background).toBe('rgba(11, 18, 32, 0.96)');
            expect(header.title).toBe('rgb(248, 250, 252)');

            // The v2 core and optional legacy CRM store must have executed under the subpath.
            expect(await page.evaluate(() => typeof window.ClientHubV2)).toBe('object');
            expect(await page.evaluate(() => typeof window.ClientHubLeadStore)).toBe('object');

            // The service worker must register at the deployment scope, not the origin root.
            const scope = await page.waitForFunction(
                async () => {
                    const reg = await navigator.serviceWorker.getRegistration();
                    return reg && reg.scope ? reg.scope : null;
                },
                null,
                { timeout: 60000 }
            );
            expect(String(await scope.jsonValue())).toContain('/vyapar-crm/');

            // The OCR worker is lazily initialized on entering the scanner and
            // still reaches READY (real models or documented fallback).
            await page.click('#bottom-nav-scan');
            await page.waitForFunction(
                () => {
                    const el = document.querySelector('#v2-app');
                    const data = window.Alpine && window.Alpine.$data ? window.Alpine.$data(el) : null;
                    return Boolean(data && data.workerReady === true);
                },
                null,
                { timeout: 180000 }
            );

            // Nothing may 404 from the deployment directory.
            expect(failed, `failed requests:\n${failed.join('\n')}`).toEqual([]);
        } finally {
            server.close();
        }
    });
});
