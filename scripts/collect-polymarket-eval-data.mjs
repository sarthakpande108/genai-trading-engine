#!/usr/bin/env node
/**
 * Collect a bounded, public Polymarket resolved-market evaluation sample.
 *
 * Gamma supplies market metadata/resolution fields; CLOB supplies historical
 * YES-token prices. Requests are sequential, bounded and retried. No trading
 * or authenticated endpoint is called.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { normalizePolymarketResolvedHistory } from "../src/prediction-markets/polymarket-data.js";

const GAMMA = "https://gamma-api.polymarket.com";
const CLOB = "https://clob.polymarket.com";

function arg(name, fallback) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  if (found) return found.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const maxMarkets = Number(arg("max-markets", "30"));
const pageSize = Number(arg("page-size", "50"));
const outputPath = resolve(arg("output", "benchmarks/data/polymarket-resolved-snapshots.jsonl"));
const maxRetries = 4;

if (!Number.isInteger(maxMarkets) || maxMarkets < 1 || maxMarkets > 500) {
  throw new Error("--max-markets must be an integer between 1 and 500");
}
if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
  throw new Error("--page-size must be an integer between 1 and 100");
}

const pause = (milliseconds) => new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));

async function fetchJson(url) {
  let lastError;
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    let response;
    try {
      response = await fetch(url, {
        headers: { accept: "application/json", "user-agent": "prediction-market-eval-suite/1.0" },
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      lastError = error;
      if (attempt === maxRetries - 1) break;
      await pause(500 * (2 ** attempt));
      continue;
    }

    if (!response.ok) {
      const retryable = response.status === 429 || response.status >= 500;
      const error = new Error(`HTTP ${response.status} for ${url}`);
      if (!retryable || attempt === maxRetries - 1) throw error;
      const retryAfter = Number(response.headers.get("retry-after"));
      await pause(Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 15000)
        : 500 * (2 ** attempt));
      lastError = error;
      continue;
    }

    try {
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt === maxRetries - 1) break;
      await pause(500 * (2 ** attempt));
    }
  }
  throw lastError ?? new Error(`request failed: ${url}`);
}

async function getMarkets(offset) {
  const url = new URL("/markets", GAMMA);
  url.search = new URLSearchParams({
    closed: "true",
    limit: String(pageSize),
    offset: String(offset),
    order: "closed_time",
    ascending: "false",
  }).toString();
  const result = await fetchJson(url);
  if (!Array.isArray(result)) throw new Error("Gamma /markets response was not an array");
  return result;
}

async function getHistory(tokenId, market) {
  const url = new URL("/prices-history", CLOB);
  url.search = new URLSearchParams({ market: tokenId, interval: "max", fidelity: "60" }).toString();
  let result = await fetchJson(url);
  let history = Array.isArray(result?.history) ? result.history : [];

  // Some older markets return no interval=max data; the API also accepts an
  // explicit startTs/endTs range. Use the market's startDate only as a bound.
  if (history.length === 0 && market.startDate && market.closedTime) {
    const startTs = Math.floor(Date.parse(market.startDate) / 1000);
    const endTs = Math.floor(Date.parse(market.closedTime) / 1000) - 1;
    if (Number.isFinite(startTs) && Number.isFinite(endTs) && endTs > startTs) {
      const ranged = new URL("/prices-history", CLOB);
      ranged.search = new URLSearchParams({
        market: tokenId,
        startTs: String(startTs),
        endTs: String(endTs),
        fidelity: "60",
      }).toString();
      result = await fetchJson(ranged);
      history = Array.isArray(result?.history) ? result.history : [];
    }
  }
  return history;
}

const rows = [];
const skipped = {};
let examined = 0;
let offset = 0;

while (examined < maxMarkets) {
  const page = await getMarkets(offset);
  if (page.length === 0) break;
  offset += page.length;
  for (const market of page) {
    if (examined >= maxMarkets) break;
    examined += 1;
    try {
      const tokenIds = market.clobTokenIds ?? market.clob_token_ids;
      const outcomes = market.outcomes;
      const parse = (value) => typeof value === "string" ? JSON.parse(value) : value;
      const outcomeList = parse(outcomes);
      const tokenList = parse(tokenIds);
      if (!Array.isArray(outcomeList) || !Array.isArray(tokenList) || outcomeList.length !== 2) {
        skipped.not_binary = (skipped.not_binary ?? 0) + 1;
        continue;
      }
      const yesIndex = outcomeList.findIndex((value) => String(value).trim().toLowerCase() === "yes");
      if (yesIndex < 0 || typeof tokenList[yesIndex] !== "string") {
        skipped.no_yes_token = (skipped.no_yes_token ?? 0) + 1;
        continue;
      }
      const history = await getHistory(tokenList[yesIndex], market);
      const normalized = normalizePolymarketResolvedHistory(market, history);
      if (normalized.records.length === 0) {
        const reason = normalized.skipReason ?? "no_pre_resolution_price_history";
        skipped[reason] = (skipped[reason] ?? 0) + 1;
        continue;
      }
      rows.push(...normalized.records);
      await pause(150);
    } catch (error) {
      skipped.request_or_normalization_error = (skipped.request_or_normalization_error ?? 0) + 1;
      process.stderr.write(`Skipping market ${market?.id ?? "unknown"}: ${error.message}\n`);
    }
  }
  if (page.length < pageSize) break;
}

if (rows.length === 0) {
  throw new Error(
    `No eligible resolved binary markets with pre-resolution price history found. ${JSON.stringify(skipped)}`,
  );
}

rows.sort((a, b) =>
  a.forecastTimestamp.localeCompare(b.forecastTimestamp)
  || a.marketId.localeCompare(b.marketId)
);
const payload = rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
const datasetHash = createHash("sha256").update(payload).digest("hex");
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, payload, "utf8");

const manifest = {
  schemaVersion: 1,
  dataset: outputPath,
  sha256: datasetHash,
  collectedAt: new Date().toISOString(),
  sources: {
    marketMetadata: `${GAMMA}/markets`,
    priceHistory: `${CLOB}/prices-history`,
  },
  collection: {
    maxMarkets,
    pageSize,
    examinedMarkets: examined,
    includedMarkets: new Set(rows.map((row) => row.marketId)).size,
    snapshots: rows.length,
    skipped,
  },
  priceSemantics: "CLOB historical YES-token trade-price series; not guaranteed to be midpoint or executable price.",
  outcomeSemantics: "Only binary markets with Gamma final outcomePrices at 1/0, a closedTime and a non-empty resolutionSource are included.",
};
const manifestPath = /\.jsonl$/i.test(outputPath)
  ? outputPath.replace(/\.jsonl$/i, ".manifest.json")
  : `${outputPath}.manifest.json`;
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
process.stdout.write(JSON.stringify({ outputPath, manifestPath, datasetSha256: datasetHash, ...manifest.collection }, null, 2) + "\n");
