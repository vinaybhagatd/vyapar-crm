/**
 * ClientHub
 * UI overlap and layout regression gate
 *
 * This spec is intentionally model-agnostic: it boots the shipped app, mounts
 * Alpine, switches all workspace tabs, and measures the rendered DOM. It fails
 * on hard, observable facts instead of relying on a visual guess:
 *
 *   - uncaught page errors or console errors
 *   - external network requests (offline-first violation)
 *   - raw Alpine expressions leaking into visible text / mounted state
 *   - hidden or empty tab panels
 *   - overlapping interactive controls
 *   - overlapping sibling layout blocks
 *   - horizontal page overflow or controls clipped outside the viewport
 *   - overlap regressions in the scanner review stage
 *
 * By default the spec serves the repository root on an ephemeral localhost
 * port, so it cannot accidentally inspect a stale server root. To inspect an
 * already-running local server instead, set CLIENTHUB_URL:
 *
 *   PowerShell:
 *     $env:CLIENTHUB_URL = 'http://localhost:8000'
 *     npx playwright test tests/ui-overlap-detection.spec.js
 *     Remove-Item Env:\CLIENTHUB_URL
 *
 * The JSON/PNG failure attachments make the report readable by a human or an
 * agent without guessing which selectors collided.
 */

const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const EXTERNAL_URL = process.env.CLIENTHUB_URL ? process.env.CLIENTHUB_URL.trim() : '';

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.wasm': 'application/wasm',
    '.onnx': 'application/octet-stream',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav'
};

const VIEWPORTS = [
    { name: 'desktop-1280', width: 1280, height: 900, mobile: false },
    { name: 'phone-390', width: 390, height: 844, mobile: true },
    { name: 'phone-320', width: 320, height: 720, mobile: true }
];

const TABS = [
    { name: 'leads', tab: '#bottom-nav-leads', panel: '#v2-leads-view' },
    { name: 'scan', tab: '#bottom-nav-scan', panel: '#v2-scan-view' },
    { name: 'followups', tab: '#bottom-nav-followups', panel: '#v2-followups-view' }
];

function startStaticServer(rootDir) {
    const normalizedRoot = path.resolve(rootDir);
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            let relPath;
            try {
                relPath = decodeURIComponent(urlPath).replace(/^\/+/, '') || 'index.html';
            } catch (err) {
                res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Bad request');
                return;
            }
            const filePath = path.resolve(normalizedRoot, relPath);
            const insideRoot = filePath === normalizedRoot || filePath.startsWith(normalizedRoot + path.sep);

            if (!insideRoot || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not found');
                return;
            }

            const ext = path.extname(filePath).toLowerCase();
            const stat = fs.statSync(filePath);
            res.writeHead(200, {
                'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
                'Content-Length': stat.size,
                'Cache-Control': 'no-store'
            });
            fs.createReadStream(filePath).pipe(res);
        });

        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            resolve({ server, url: `http://127.0.0.1:${address.port}` });
        });
    });
}

function entryUrlFor(baseUrl) {
    const url = new URL(baseUrl);
    if (!/\.html?$/i.test(url.pathname)) {
        url.pathname = `${url.pathname.replace(/\/?$/, '/')}index.html`;
    }
    url.search = '';
    url.hash = '';
    return url.toString();
}

async function openClientHub(browser, viewport) {
    const local = EXTERNAL_URL ? null : await startStaticServer(PROJECT_ROOT);
    const baseUrl = EXTERNAL_URL || local.url;
    const entryUrl = entryUrlFor(baseUrl);
    const origin = new URL(entryUrl).origin;

    const context = await browser.newContext(viewport.mobile
        ? { viewport: { width: viewport.width, height: viewport.height }, isMobile: true, hasTouch: true }
        : { viewport: { width: viewport.width, height: viewport.height } });
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });

    const pageErrors = [];
    const consoleErrors = [];
    const externalRequests = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', (request) => {
        const requestUrl = request.url();
        if (!/^https?:/i.test(requestUrl)) return;
        try {
            if (new URL(requestUrl).origin !== origin) externalRequests.push(requestUrl);
        } catch (err) {
            externalRequests.push(requestUrl);
        }
    });

    await page.goto(entryUrl, { waitUntil: 'load' });
    await page.waitForFunction(() => {
        const app = document.querySelector('#v2-app');
        if (!window.Alpine || typeof window.Alpine.$data !== 'function' || !app) return false;
        const data = window.Alpine.$data(app);
        return Boolean(
            data &&
            typeof data.setTab === 'function' &&
            typeof data.openSettings === 'function'
        );
    }, null, { timeout: 20000 });
    await page.waitForTimeout(120);

    return {
        page,
        baseUrl,
        entryUrl,
        pageErrors,
        consoleErrors,
        externalRequests,
        close: async () => {
            await context.close();
            if (local) await new Promise((resolve) => local.server.close(resolve));
        }
    };
}

/**
 * Runs entirely in the browser. Returns a list of measurable layout defects.
 * The algorithm deliberately compares only boxes that should never occupy the
 * same pixels:
 *   1. Visible interactive controls (excluding ancestors/descendants).
 *   2. Visible sibling layout blocks (excluding absolute/fixed overlays).
 *   3. Horizontal overflow and controls clipped outside the viewport.
 */
async function auditLayout(page) {
    return page.evaluate(() => {
        const TOLERANCE_PX = 2;
        const root = document.querySelector('main') || document.body;

        const rectOf = (el) => {
            const r = el.getBoundingClientRect();
            return {
                left: r.left,
                top: r.top,
                right: r.right,
                bottom: r.bottom,
                width: r.width,
                height: r.height
            };
        };

        const isVisible = (el) => {
            if (!el || !el.isConnected) return false;
            if (el.classList && el.classList.contains('sr-only')) return false;
            if (el.closest('[hidden]')) return false;
            if (el.getAttribute('aria-hidden') === 'true') return false;
            if (typeof el.checkVisibility === 'function') {
                const visible = el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
                if (!visible) return false;
            }
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || style.display === 'contents') {
                return false;
            }
            if (Number(style.opacity) === 0) return false;
            const r = el.getBoundingClientRect();
            return r.width > 0.5 && r.height > 0.5;
        };

        const describe = (el) => {
            let selector = el.tagName.toLowerCase();
            if (el.id) {
                selector += `#${el.id}`;
            } else if (el.classList && el.classList.length > 0) {
                selector += `.${Array.from(el.classList).slice(0, 3).join('.')}`;
            }
            const text = (
                el.getAttribute('aria-label') ||
                el.getAttribute('placeholder') ||
                el.textContent ||
                ''
            ).trim().replace(/\s+/g, ' ').slice(0, 48);
            const r = rectOf(el);
            return {
                selector,
                tag: el.tagName.toLowerCase(),
                id: el.id || '',
                text,
                rect: {
                    left: Math.round(r.left * 10) / 10,
                    top: Math.round(r.top * 10) / 10,
                    right: Math.round(r.right * 10) / 10,
                    bottom: Math.round(r.bottom * 10) / 10,
                    width: Math.round(r.width * 10) / 10,
                    height: Math.round(r.height * 10) / 10
                }
            };
        };

        const overlapOf = (a, b) => {
            const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (width <= TOLERANCE_PX || height <= TOLERANCE_PX) return null;
            return {
                width: Math.round(width * 10) / 10,
                height: Math.round(height * 10) / 10,
                area: Math.round(width * height * 10) / 10
            };
        };

        const issues = [];
        const controlsSelector = [
            'button',
            'a[href]',
            'input:not([type="hidden"])',
            'select',
            'textarea',
            '[role="button"]',
            '[role="tab"]',
            '[role="link"]',
            '[role="checkbox"]',
            '[role="switch"]'
        ].join(',');

        // Sticky/fixed action bars are intentional floating layers over scrolling
        // content (e.g. the sticky review CTAs). Their overlap with flow content is
        // expected, so exclude them from static layout overlap checks.
        const inFloatingLayer = (el) => {
            let node = el;
            while (node && node !== root && node !== document.body) {
                const style = getComputedStyle(node);
                if (style.position === 'fixed' || style.position === 'sticky') return true;
                node = node.parentElement;
            }
            return false;
        };
        const floating = new WeakSet();
        for (const el of root.querySelectorAll('*')) {
            if (inFloatingLayer(el)) floating.add(el);
        }

        const controls = Array.from(root.querySelectorAll(controlsSelector))
            .filter((el) => isVisible(el) && !el.matches('input.sr-only') && !floating.has(el));

        for (let i = 0; i < controls.length; i += 1) {
            for (let j = i + 1; j < controls.length; j += 1) {
                const a = controls[i];
                const b = controls[j];
                if (a.contains(b) || b.contains(a)) continue;
                const hit = overlapOf(rectOf(a), rectOf(b));
                if (hit) {
                    issues.push({
                        type: 'control-overlap',
                        overlap: hit,
                        a: describe(a),
                        b: describe(b)
                    });
                }
            }
        }

        const BLOCK_TAGS = new Set([
            'DIV', 'SECTION', 'HEADER', 'FOOTER', 'NAV', 'MAIN', 'FORM', 'FIELDSET',
            'UL', 'OL', 'LI', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
            'ARTICLE', 'ASIDE', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH',
            'LABEL', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'DETAILS', 'SUMMARY'
        ]);

        const isSiblingBlock = (el) => {
            if (!BLOCK_TAGS.has(el.tagName)) return false;
            if (!isVisible(el)) return false;
            if (el.closest('svg') || el.closest('template') || el.closest('select')) return false;
            const style = getComputedStyle(el);
            if (style.position === 'absolute' || style.position === 'fixed' || style.position === 'sticky') return false;
            if (style.display === 'inline' || style.display === 'contents') return false;
            if (el.getAttribute('aria-hidden') === 'true') return false;
            return true;
        };

        const parents = [root, ...root.querySelectorAll('*')];
        for (const parent of parents) {
            if (parent !== root && parent.closest('svg, template, select')) continue;
            const children = Array.from(parent.children).filter(isSiblingBlock);
            for (let i = 0; i < children.length; i += 1) {
                for (let j = i + 1; j < children.length; j += 1) {
                    const a = children[i];
                    const b = children[j];
                    const hit = overlapOf(rectOf(a), rectOf(b));
                    if (hit) {
                        issues.push({
                            type: 'sibling-overlap',
                            overlap: hit,
                            parent: describe(parent),
                            a: describe(a),
                            b: describe(b)
                        });
                    }
                }
            }
        }

        const insideHorizontalScroller = (el) => {
            let node = el.parentElement;
            while (node && node !== document.documentElement) {
                const style = getComputedStyle(node);
                if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) return true;
                node = node.parentElement;
            }
            return false;
        };

        const viewportWidth = window.innerWidth;
        const clippedControls = [];
        for (const el of controls) {
            const r = rectOf(el);
            if (insideHorizontalScroller(el)) continue;
            if (r.left < -1 || r.right > viewportWidth + 1) {
                clippedControls.push({
                    type: 'control-outside-viewport',
                    a: describe(el),
                    viewportWidth,
                    viewportHeight: window.innerHeight
                });
            }
        }
        issues.push(...clippedControls);

        const documentOverflow = document.documentElement.scrollWidth > viewportWidth + 1;
        if (documentOverflow) {
            issues.push({
                type: 'horizontal-page-overflow',
                viewportWidth,
                documentScrollWidth: document.documentElement.scrollWidth,
                bodyScrollWidth: document.body.scrollWidth
            });
        }

        return {
            issues,
            controlCount: controls.length,
            viewport: { width: viewportWidth, height: window.innerHeight }
        };
    });
}

async function visiblePanelState(page) {
    return page.evaluate((panels) => panels.map((selector) => {
        const el = document.querySelector(selector);
        if (!el) return { selector, exists: false, visible: false };
        const style = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const visible = style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            Number(style.opacity) !== 0 &&
            r.width > 0.5 &&
            r.height > 0.5;
        const visibleControls = Array.from(el.querySelectorAll('button, a[href], input, select, textarea'))
            .filter((child) => {
                const cs = getComputedStyle(child);
                const cr = child.getBoundingClientRect();
                return cs.display !== 'none' && cs.visibility !== 'hidden' &&
                    Number(cs.opacity) !== 0 && cr.width > 0.5 && cr.height > 0.5;
            }).length;
        return {
            selector,
            exists: true,
            visible,
            height: Math.round(r.height * 10) / 10,
            width: Math.round(r.width * 10) / 10,
            textLength: (el.innerText || '').trim().length,
            visibleControls
        };
    }), TABS.map((tab) => tab.panel));
}

async function attachFailureArtifacts(testInfo, page, name, issues) {
    if (!issues.length) return;
    await testInfo.attach(`${name}.json`, {
        body: JSON.stringify(issues, null, 2),
        contentType: 'application/json'
    });
    try {
        await testInfo.attach(`${name}.png`, {
            body: await page.screenshot({ fullPage: true }),
            contentType: 'image/png'
        });
    } catch (err) {
        // Screenshot is diagnostic only; the JSON report still contains the facts.
    }
}

function formatIssues(issues) {
    return issues.map((issue, index) => `${index + 1}. ${JSON.stringify(issue)}`).join('\n');
}

async function seedScannerReview(page) {
    await page.click('#bottom-nav-scan');
    await page.click('#raw-paste-toggle');
    await page.fill('#raw-front-text', [
        'Mira Shah',
        'Founder',
        'Northstar Studio',
        'WA: +91 98765 43210',
        'mira@northstarstudio.in',
        'GSTIN 27ABCDE1234F1Z5'
    ].join('\n'));
    await page.fill('#raw-back-text', '4th Floor, MIDC, Pune 411018');
    await page.click('#raw-parse-btn');
    await expect(page.locator('#v2-review-view')).toBeVisible();
    await page.waitForTimeout(120);
}

test.describe('ClientHub UI overlap and layout gate', () => {

    test('mounts cleanly with no raw Alpine directives, runtime errors, or external requests', async ({ browser }, testInfo) => {
        for (const viewport of VIEWPORTS) {
            const app = await openClientHub(browser, viewport);
            const name = `health-${viewport.name}`;
            try {
                const health = await app.page.evaluate(() => {
                    const visibleText = (document.body.innerText || '').replace(/\s+/g, ' ');
                    const alpineMarkers = [
                        'x-text=', 'x-show=', 'x-if=', 'x-for=', 'x-model=',
                        '@click=', ':class=', ':aria-selected='
                    ];
                    const leakedMarkers = alpineMarkers.filter((marker) => visibleText.includes(marker));
                    const visibleCloaks = Array.from(document.querySelectorAll('[x-cloak]')).filter((el) => {
                        const style = getComputedStyle(el);
                        const r = el.getBoundingClientRect();
                        return style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0;
                    }).length;
                    const app = document.querySelector('#v2-app');
                    const data = window.Alpine && window.Alpine.$data ? window.Alpine.$data(app) : null;
                    return {
                        hasAlpine: Boolean(window.Alpine),
                        hasMountedData: Boolean(data && typeof data.setTab === 'function'),
                        leakedMarkers,
                        visibleCloaks,
                        bodyBackground: getComputedStyle(document.body).backgroundColor,
                        sheetCount: document.styleSheets.length
                    };
                });

                const healthIssues = [];
                if (!health.hasAlpine) healthIssues.push({ type: 'alpine-missing' });
                if (!health.hasMountedData) healthIssues.push({ type: 'alpine-not-mounted' });
                if (health.leakedMarkers.length) {
                    healthIssues.push({ type: 'raw-alpine-text-visible', markers: health.leakedMarkers });
                }
                if (health.visibleCloaks > 0) {
                    healthIssues.push({ type: 'visible-x-cloak-elements', count: health.visibleCloaks });
                }
                if (health.bodyBackground === 'rgba(0, 0, 0, 0)' || health.bodyBackground === 'transparent') {
                    healthIssues.push({ type: 'local-stylesheet-not-applied', bodyBackground: health.bodyBackground });
                }
                if (app.pageErrors.length) healthIssues.push({ type: 'page-errors', errors: app.pageErrors });
                if (app.consoleErrors.length) healthIssues.push({ type: 'console-errors', errors: app.consoleErrors });
                if (app.externalRequests.length) {
                    healthIssues.push({ type: 'external-network-requests', requests: app.externalRequests });
                }

                await attachFailureArtifacts(testInfo, app.page, name, healthIssues);
                expect(healthIssues, `${viewport.name}\n${formatIssues(healthIssues)}`).toEqual([]);
            } finally {
                await app.close();
            }
        }
    });

    test('has no DOM overlaps, clipped controls, or hidden panels while switching tabs', async ({ browser }, testInfo) => {
        for (const viewport of VIEWPORTS) {
            const app = await openClientHub(browser, viewport);
            try {
                for (const tab of TABS) {
                    await app.page.click(tab.tab);
                    await app.page.waitForTimeout(80);
                    await expect(app.page.locator(tab.tab), `${viewport.name} ${tab.name} tab selected`)
                        .toHaveAttribute('aria-current', 'page');

                    const panelState = await visiblePanelState(app.page);
                    const issues = [];

                    for (const panel of panelState) {
                        if (!panel.exists) {
                            issues.push({ type: 'panel-missing', viewport: viewport.name, tab: tab.name, panel: panel.selector });
                            continue;
                        }
                        const shouldBeVisible = panel.selector === tab.panel;
                        if (panel.visible !== shouldBeVisible) {
                            issues.push({
                                type: shouldBeVisible ? 'panel-hidden' : 'panel-should-be-hidden',
                                viewport: viewport.name,
                                tab: tab.name,
                                panel: panel.selector,
                                height: panel.height
                            });
                        }
                        if (panel.selector === tab.panel) {
                            if (panel.height < 80 || panel.textLength === 0 || panel.visibleControls === 0) {
                                issues.push({
                                    type: 'active-panel-empty-or-collapsed',
                                    viewport: viewport.name,
                                    tab: tab.name,
                                    panel: panel.selector,
                                    height: panel.height,
                                    textLength: panel.textLength,
                                    visibleControls: panel.visibleControls
                                });
                            }
                        }
                    }

                    if (tab.name === 'followups') {
                        const templatesInPanel = await app.page.evaluate(() => {
                            const section = document.querySelector('#templates-section');
                            return Boolean(section && section.closest('#v2-followups-view'));
                        });
                        if (!templatesInPanel) {
                            issues.push({
                                type: 'templates-section-outside-followups-panel',
                                viewport: viewport.name
                            });
                        }
                    }

                    const audit = await auditLayout(app.page);
                    for (const issue of audit.issues) {
                        issues.push(Object.assign({ viewport: viewport.name, tab: tab.name }, issue));
                    }

                    if (app.pageErrors.length) {
                        issues.push({ type: 'page-errors', viewport: viewport.name, errors: app.pageErrors });
                    }
                    if (app.consoleErrors.length) {
                        issues.push({ type: 'console-errors', viewport: viewport.name, errors: app.consoleErrors });
                    }
                    if (app.externalRequests.length) {
                        issues.push({
                            type: 'external-network-requests',
                            viewport: viewport.name,
                            requests: app.externalRequests
                        });
                    }

                    await attachFailureArtifacts(testInfo, app.page, `layout-${viewport.name}-${tab.name}`, issues);
                    expect(issues, `${viewport.name} / ${tab.name} tab\n${formatIssues(issues)}`).toEqual([]);
                }
            } finally {
                await app.close();
            }
        }
    });

    test('keeps the scanner review stage overlap-free on desktop and phones', async ({ browser }, testInfo) => {
        for (const viewport of VIEWPORTS) {
            const app = await openClientHub(browser, viewport);
            try {
                await seedScannerReview(app.page);

                const issues = [];
                const reviewAudit = await auditLayout(app.page);
                for (const issue of reviewAudit.issues) {
                    issues.push(Object.assign({ viewport: viewport.name, stage: 'review' }, issue));
                }

                await app.page.click('#review-more-toggle');
                await app.page.waitForTimeout(80);
                const moreAudit = await auditLayout(app.page);
                for (const issue of moreAudit.issues) {
                    issues.push(Object.assign({ viewport: viewport.name, stage: 'review-more-details' }, issue));
                }

                await app.page.click('#review-preview-toggle');
                await app.page.waitForTimeout(80);
                const collapsedAudit = await auditLayout(app.page);
                for (const issue of collapsedAudit.issues) {
                    issues.push(Object.assign({ viewport: viewport.name, stage: 'review-previews-collapsed' }, issue));
                }

                if (app.pageErrors.length) issues.push({ type: 'page-errors', viewport: viewport.name, errors: app.pageErrors });
                if (app.consoleErrors.length) issues.push({ type: 'console-errors', viewport: viewport.name, errors: app.consoleErrors });

                await attachFailureArtifacts(testInfo, app.page, `scanner-review-${viewport.name}`, issues);
                expect(issues, `${viewport.name} scanner review\n${formatIssues(issues)}`).toEqual([]);
            } finally {
                await app.close();
            }
        }
    });

    test('detector catches an injected control overlap (self-check)', async ({ browser }) => {
        const app = await openClientHub(browser, VIEWPORTS[0]);
        try {
            await app.page.evaluate(() => {
                const a = document.querySelector('#leads-search');
                const b = document.querySelector('#lead-filter-chips .v2-chip');
                b.id = 'injected-overlap-target';
                const ar = a.getBoundingClientRect();
                const br = b.getBoundingClientRect();
                b.style.position = 'relative';
                b.style.zIndex = '999';
                b.style.transform = `translate(${ar.left - br.left}px, ${ar.top - br.top}px)`;
            });
            await app.page.waitForTimeout(50);

            const audit = await auditLayout(app.page);
            const injected = audit.issues.find((issue) =>
                issue.type === 'control-overlap' &&
                [issue.a.id, issue.b.id].sort().join(',') === 'injected-overlap-target,leads-search'
            );
            expect(injected, 'detector must report the injected control overlap').toBeTruthy();
        } finally {
            await app.close();
        }
    });
});
