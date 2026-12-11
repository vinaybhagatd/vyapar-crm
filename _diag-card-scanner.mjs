import fs from "fs";
import { chromium } from "playwright";

const items = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const first = items[0];
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const page = browser.contexts()[0].pages().find((pg) => pg.url().includes("4173") || pg.url().includes("clienthub")) || browser.contexts()[0].pages()[0];

const logs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(`[console.${m.type()}] ${m.text()}`); });
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));

const before = await page.evaluate(() => {
  const el = document.getElementById("ch-card-scanner");
  const comp = el && el._x_dataStack ? el._x_dataStack[0] : null;
  return comp ? { stage: comp.stage, workerReady: comp.workerReady, keys: Object.keys(comp) } : { missing: true };
});
console.log("Before upload:", JSON.stringify(before));

await page.locator('#ch-card-scanner input[type="file"]').setInputFiles({
  name: first.fileName,
  mimeType: first.mimeType,
  buffer: fs.readFileSync(first.filePath)
});

for (let i = 0; i < 15; i++) {
  await page.waitForTimeout(2000);
  const snap = await page.evaluate(() => {
    const el = document.getElementById("ch-card-scanner");
    const comp = el && el._x_dataStack ? el._x_dataStack[0] : null;
    if (!comp) return null;
    const out = {};
    for (const k of Object.keys(comp)) {
      const v = comp[k];
      if (typeof v !== "function") out[k] = v;
    }
    return out;
  });
  console.log(`+${(i + 1) * 2}s state:`, JSON.stringify({
    stage: snap?.stage,
    workerReady: snap?.workerReady,
    error: snap?.error || snap?.errorMessage || snap?.ocrError || null,
    mappedLead: snap?.mappedLead,
    unmappedCount: Array.isArray(snap?.unmappedLines) ? snap.unmappedLines.length : 0
  }));
  if (snap?.stage === "review" || snap?.stage === "error") break;
}

console.log("Browser errors/warnings:", logs);
await browser.close();
