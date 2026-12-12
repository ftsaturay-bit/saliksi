// Shared helpers: timed POST to the local app, >=4s spacing between AI calls, rate-limit backoff + logging.
import fs from "node:fs";
export const BASE = "http://localhost:3000";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG = new URL("./raw/calls.jsonl", import.meta.url);
let last = 0;
export const GAP_MS = 4500;

const isRateLimit = (status, text) => status === 429 || /rate.?limit|429|too many requests/i.test(text);

/** POST JSON to an app route. Spaces calls, retries on rate limit (records each), logs every attempt to raw/calls.jsonl. */
export async function call(route, body, { tag = "", extraGap = 0, maxRetries = 2 } = {}) {
  let rateLimits = 0;
  for (let attempt = 0; ; attempt++) {
    const wait = last + GAP_MS + extraGap - Date.now();
    if (wait > 0) await sleep(wait);
    const t0 = performance.now();
    let status = 0, text = "", err = null;
    try {
      const res = await fetch(BASE + route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
      status = res.status; text = await res.text();
    } catch (e) { err = String(e); }
    const ms = Math.round(performance.now() - t0);
    last = Date.now();
    const rl = !err && status !== 200 && isRateLimit(status, text);
    fs.appendFileSync(LOG, JSON.stringify({ ts: new Date().toISOString(), route, tag, attempt, status, ms, rateLimited: rl, error: err, bodySnippet: status === 200 ? undefined : text.slice(0, 300) }) + "\n");
    if (rl && attempt < maxRetries) { rateLimits++; console.log(`  [rate limit] ${route} ${tag}, backing off 45s`); await sleep(45000); continue; }
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status, ms, json, text, err, rateLimits: rateLimits + (rl ? 1 : 0), finalRateLimited: rl };
  }
}
