const { test, expect } = require('@playwright/test');
const http = require('http');
const path = require('path');
const fs = require('fs');

const PROJECT_ROOT = path.resolve(__dirname, '..');

function startStaticServer(rootDir) {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = (req.url || '/').split('?')[0];
            const relPath = decodeURIComponent(urlPath).replace(/^\/+/, '') || 'index.html';
            const filePath = path.join(rootDir, relPath);
            if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                res.writeHead(404);
                res.end('Not found');
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            const mime = ext === '.js' ? 'application/javascript' : ext === '.css' ? 'text/css' : ext === '.html' ? 'text/html' : 'application/octet-stream';
            res.writeHead(200, { 'Content-Type': mime });
            fs.createReadStream(filePath).pipe(res);
        });
        server.listen(0, '127.0.0.1', () => {
            resolve({ server, url: `http://127.0.0.1:${server.address().port}` });
        });
    });
}

test('Google Reviews UI appears inside the CRM and can add a review', async ({ page }) => {
    const { server, url } = await startStaticServer(PROJECT_ROOT);
    try {
        await page.goto(`${url}/index.html`, { waitUntil: 'load' });
        await page.waitForFunction(() => {
            const el = document.querySelector('#clienthub-lead-panel');
            return Boolean(window.ClientHubGoogleReviews && window.Alpine && window.Alpine.$data && el);
        });

        await page.click('#tab-crm');
        await expect(page.locator('#google-reviews-panel')).toBeVisible();
        await page.fill('#google-business-name', 'ClientHub Test Business');
        await page.fill('#google-place-id', 'ChIJTestPlace');
        await page.click('#save-google-reviews-config');
        await expect(page.locator('#open-google-review-link')).toHaveAttribute('href', /writereview.*placeid=.*ChIJTestPlace/i);

        await page.fill('#google-review-author', 'Test Customer');
        await page.fill('#google-review-text', 'Excellent service');
        await page.selectOption('#google-review-rating', '5');
        await page.click('#add-google-review');
        await expect(page.locator('#google-reviews-list [data-google-review-id]')).toHaveCount(1);
        await expect(page.locator('#google-review-average')).toHaveText('5');
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
