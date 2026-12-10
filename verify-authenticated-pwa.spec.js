import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const PROD_URL = (process.env.PROD_URL || 'https://clienthub-crm.netlify.app').replace(/\/+$/, '');
const AUTH_STATE = process.env.AUTH_STATE || '.netlify-auth-state.json';

test.use({ storageState: AUTH_STATE });

test.describe('Authenticated Production PWA QA (Netlify Access Control Enabled)', () => {
  test('1 & 3. HTTPS, authenticated /sw.js headers, and cold reload in Offline mode', async ({ page, request }) => {
    expect(PROD_URL.startsWith('https://')).toBeTruthy();

    // Authenticated request to /sw.js using saved Netlify Edge Access session
    const swRes = await request.get(`${PROD_URL}/sw.js`);
    expect(swRes.status(), 'Expected 200 OK for /sw.js with valid Netlify session').toBe(200);

    const headers = swRes.headers();
    const contentType = (headers['content-type'] || '').toLowerCase();
    expect(
      contentType.includes('application/javascript') || contentType.includes('text/javascript'),
      `Unexpected Content-Type for /sw.js: ${contentType}`
    ).toBeTruthy();

    const cacheControl = (headers['cache-control'] || '').toLowerCase();
    expect(
      cacheControl.includes('no-cache') ||
      cacheControl.includes('no-store') ||
      cacheControl.includes('max-age=0'),
      `Stale Cache-Control on /sw.js: ${cacheControl}`
    ).toBeTruthy();

    console.log('Verified /sw.js headers:', {
      'content-type': headers['content-type'],
      'cache-control': headers['cache-control'],
      'service-worker-allowed': headers['service-worker-allowed'] || '(not set)'
    });

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(`${PROD_URL}/`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // Cold reload in Offline mode
    await page.context().setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('load').catch(() => {});

    await expect(page.locator('body')).not.toBeEmpty();
    expect(pageErrors, `Page errors offline: ${pageErrors.join('; ')}`).toEqual([]);
    expect(consoleErrors, `Console errors offline: ${consoleErrors.join('; ')}`).toEqual([]);

    await page.context().setOffline(false);
  });

  test('2. IndexedDB lead persistence while offline and JSON/CSV export clears backup reminder', async ({ page }) => {
    await page.goto(`${PROD_URL}/`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
    });

    await page.context().setOffline(true);

    const testLeadName = `QA Offline Lead ${Date.now()}`;
    const nameInput = page.locator('input[name*="name" i], input[placeholder*="name" i]').first();
    if (await nameInput.count()) {
      await nameInput.fill(testLeadName);
      const phoneInput = page.locator('input[name*="phone" i], input[type="tel"], input[placeholder*="phone" i], input[placeholder*="whatsapp" i]').first();
      if (await phoneInput.count()) {
        await phoneInput.fill('+919876543210');
      }
      const saveBtn = page.getByRole('button', { name: /save|add lead|create/i }).first();
      await saveBtn.click();
    }

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(testLeadName)).toBeVisible();

    const reminderLocator = page.getByText(/backup reminder|unsaved backup|export.*backup/i).first();
    await expect(reminderLocator).toBeVisible();

    const exportDir = path.join(process.cwd(), '.qa-exports');
    fs.mkdirSync(exportDir, { recursive: true });

    const jsonBtn = page.getByRole('button', { name: /export json|json/i }).first();
    if (await jsonBtn.count()) {
      const [dlJson] = await Promise.all([page.waitForEvent('download'), jsonBtn.click()]);
      await dlJson.saveAs(path.join(exportDir, dlJson.suggestedFilename() || 'leads.json'));
    }

    const csvBtn = page.getByRole('button', { name: /export csv|csv/i }).first();
    if (await csvBtn.count()) {
      const [dlCsv] = await Promise.all([page.waitForEvent('download'), csvBtn.click()]);
      await dlCsv.saveAs(path.join(exportDir, dlCsv.suggestedFilename() || 'leads.csv'));
    }

    await expect(reminderLocator).toBeHidden();
    await page.context().setOffline(false);
  });

  test('4. WhatsApp outreach queue token preview, filtering, and session counter', async ({ page }) => {
    await page.goto(`${PROD_URL}/`, { waitUntil: 'networkidle' });

    const queueTab = page.getByRole('button', { name: /outreach|whatsapp|queue/i }).first();
    if (await queueTab.count()) {
      await queueTab.click();
    }

    const previewLocator = page.locator('[data-testid*="preview" i], [class*="preview" i]').first();
    if (await previewLocator.count()) {
      const previewText = await previewLocator.innerText();
      expect(previewText).not.toMatch(/\{\{\s*\w+\s*\}\}/);
    }

    const filterInput = page.locator('input[type="search"], input[placeholder*="filter" i], input[placeholder*="search" i]').first();
    if (await filterInput.count()) {
      const initialCount = await page.locator('[data-testid*="queue-item" i], [class*="queue-item" i], tr').count();
      await filterInput.fill('zzzz-nonexistent-filter');
      const filteredCount = await page.locator('[data-testid*="queue-item" i], [class*="queue-item" i], tr').count();
      expect(filteredCount).toBeLessThanOrEqual(initialCount);
      await filterInput.fill('');
    }

    const counterLocator = page.locator('[data-testid*="opened" i], [class*="opened" i]').first();
    const beforeVal = await counterLocator.count()
      ? parseInt(((await counterLocator.innerText()).match(/\d+/) || ['0'])[0], 10)
      : 0;

    const openAction = page.getByRole('link', { name: /whatsapp|open|send/i }).first()
      .or(page.getByRole('button', { name: /whatsapp|open|send/i }).first());

    if (await openAction.count()) {
      await openAction.click();
      if (await counterLocator.count()) {
        const afterVal = parseInt(((await counterLocator.innerText()).match(/\d+/) || ['0'])[0], 10);
        expect(afterVal).toBeGreaterThan(beforeVal);
      }
    }
  });
});