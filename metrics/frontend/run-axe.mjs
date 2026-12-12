// Runs axe-core (WCAG 2.0/2.1/2.2 A and AA rules) on every page of the production build, using installed Chrome.
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import fs from "node:fs";

const PAGES = ["researcher", "topic-generator", "credibility", "aitools", "writer", "citation", "defenders", "library"];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const browser = await chromium.launch({ channel: "chrome", headless: true });
const out = {};
for (const viewport of [{ name: "desktop", width: 1366, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  for (const p of PAGES) {
    await page.goto(`http://localhost:3001/${p}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    out[`${p}_${viewport.name}`] = {
      violations: r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map(n => n.target.join(" ")) })),
      incomplete: r.incomplete.map(v => ({ id: v.id, nodes: v.nodes.length })),
      passes: r.passes.length,
    };
    console.log(p, viewport.name, "violations:", r.violations.length, "nodes:", r.violations.reduce((s, v) => s + v.nodes.length, 0));
  }
  await context.close();
}
await browser.close();
fs.writeFileSync("axe-results.json", JSON.stringify(out, null, 2));
