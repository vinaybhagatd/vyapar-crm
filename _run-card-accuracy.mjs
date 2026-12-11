import fs from "fs";
import { createRequire } from "module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const { evaluateCard, loadCorpus } = require("./tests/support/ocr-corpus.js");

const [,, inputPath] = process.argv;
const items = JSON.parse(fs.readFileSync(inputPath, "utf8"));
const cardsByFile = new Map(loadCorpus().cards.map((card) => [card.file, card]));
const targetOrigin = "http://127.0.0.1:4173";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const context = browser.contexts()[0];
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send("Network.enable");
await cdp.send("Network.setBypassServiceWorker", { bypass: true });
await page.goto(targetOrigin + "/", { waitUntil: "load", timeout: 30000 });
await page.waitForFunction(() => {
  const el = document.getElementById("ch-card-scanner");
  return el?._x_dataStack?.[0]?.workerReady === true;
}, undefined, { timeout: 180000 });

const hasScanner = await page.evaluate(() => Boolean(document.getElementById("ch-card-scanner")));
if (!hasScanner) throw new Error("#ch-card-scanner not found on " + targetOrigin + "/");

let totalPassedFields = 0, totalRequiredFields = 0, passedCards = 0;
const report = [];

for (const item of items) {
  const card = cardsByFile.get(item.fileName);
  if (!card) throw new Error(`No labeled corpus entry for ${item.fileName}`);
  await page.evaluate(() => { const el = document.getElementById("ch-card-scanner"); const comp = el && el._x_dataStack ? el._x_dataStack[0] : null; if (comp && typeof comp.resetScanner === "function") comp.resetScanner(); });
  await page.locator('#ch-card-scanner input[type="file"]').setInputFiles({ name: item.fileName, mimeType: item.mimeType, buffer: fs.readFileSync(item.filePath) });
  await page.waitForFunction(() => {
    const el = document.getElementById("ch-card-scanner");
    const comp = el?._x_dataStack?.[0];
    return comp && (comp.stage === "review" || comp.error);
  }, undefined, { timeout: 120000 });
  const resultState = await page.evaluate(() => { const el = document.getElementById("ch-card-scanner"); const comp = el && el._x_dataStack ? el._x_dataStack[0] : null; return { mappedLead: comp ? JSON.parse(JSON.stringify(comp.mappedLead || {})) : {}, unmappedLines: comp ? JSON.parse(JSON.stringify(comp.unmappedLines || [])) : [], error: comp?.error || "" }; });

  const evaluation = evaluateCard(resultState.mappedLead, card);
  const requiredFields = evaluation.required.length;
  const passedFields = requiredFields - evaluation.failed.length;
  totalPassedFields += passedFields;
  totalRequiredFields += requiredFields;
  if (evaluation.passed) passedCards += 1;
  const fieldDetails = {};
  for (const field of evaluation.required) {
    const expected = field === "name"
      ? card.fields.name
      : field === "phone"
        ? card.fields.phones
        : card.fields.emails;
    fieldDetails[field] = {
      expected,
      actual: resultState.mappedLead[field] || "",
      passed: evaluation.checks[field]
    };
  }
  report.push({
    file: item.fileName,
    accuracyPct: Number(((passedFields / requiredFields) * 100).toFixed(1)),
    required: evaluation.required,
    failed: evaluation.failed,
    error: resultState.error,
    fields: fieldDetails,
    unmappedLines: resultState.unmappedLines
  });
}

const overallAccuracy = totalRequiredFields > 0 ? (totalPassedFields / totalRequiredFields) * 100 : 0;
console.log(JSON.stringify({
  overallAccuracyPct: Number(overallAccuracy.toFixed(1)),
  passedRequiredFields: totalPassedFields,
  totalRequiredFields,
  cardPassRatePct: Number(((passedCards / items.length) * 100).toFixed(1)),
  thresholdPct: 90,
  passed: overallAccuracy >= 90,
  cards: report
}, null, 2));
await page.close();
await browser.close();
if (overallAccuracy < 90) process.exit(1);
