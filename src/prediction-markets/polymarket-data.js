/**
 * Pure normalization for Polymarket Gamma market metadata + CLOB price history.
 * Network collection lives in scripts/collect-polymarket-eval-data.mjs.
 */

function parseArray(value, name) {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      throw new TypeError(`${name} must be a JSON array or array value`);
    }
  }
  if (!Array.isArray(parsed)) throw new TypeError(`${name} must be an array`);
  return parsed;
}

function parseFinite(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError(`${name} must be finite`);
  return number;
}

/**
 * Convert one resolved binary market and its YES-token price history into
 * provenance-carrying snapshots. Non-final/ambiguous outcomes are skipped.
 */
export function normalizePolymarketResolvedHistory(market, history) {
  if (!market || typeof market !== "object" || Array.isArray(market)) {
    throw new TypeError("market must be an object");
  }
  if (!Array.isArray(history)) throw new TypeError("history must be an array");

  const marketId = String(market.id ?? "").trim();
  const resolutionSource = String(market.resolutionSource ?? market.resolution_source ?? "").trim();
  const closedAtValue = market.closedTime ?? market.closed_time;
  const closedAtMs = typeof closedAtValue === "string" ? Date.parse(closedAtValue) : NaN;
  if (!marketId || !resolutionSource || !Number.isFinite(closedAtMs)) {
    return { records: [], skipReason: "missing_market_id_resolution_source_or_closed_time" };
  }

  const outcomes = parseArray(market.outcomes, "outcomes").map((value) => String(value).trim().toLowerCase());
  const prices = parseArray(market.outcomePrices ?? market.outcome_prices, "outcomePrices")
    .map((value) => parseFinite(value, "outcome price"));
  const tokenIds = parseArray(market.clobTokenIds ?? market.clob_token_ids, "clobTokenIds")
    .map((value) => String(value));
  if (outcomes.length !== 2 || prices.length !== 2 || tokenIds.length !== 2) {
    return { records: [], skipReason: "not_a_two_outcome_market" };
  }
  const yesIndex = outcomes.indexOf("yes");
  const noIndex = outcomes.indexOf("no");
  if (yesIndex < 0 || noIndex < 0 || yesIndex === noIndex) {
    return { records: [], skipReason: "outcomes_are_not_yes_no" };
  }

  const yesPrice = prices[yesIndex];
  const noPrice = prices[noIndex];
  let outcome;
  if (Math.abs(yesPrice - 1) <= 1e-6 && Math.abs(noPrice) <= 1e-6) outcome = 1;
  else if (Math.abs(yesPrice) <= 1e-6 && Math.abs(noPrice - 1) <= 1e-6) outcome = 0;
  else return { records: [], skipReason: "outcome_not_unambiguously_resolved" };

  const resolvedAt = new Date(closedAtMs).toISOString();
  const seen = new Map();
  for (const [index, point] of history.entries()) {
    if (!point || typeof point !== "object") continue;
    const seconds = parseFinite(point.t, `history[${index}].t`);
    const price = parseFinite(point.p, `history[${index}].p`);
    if (seconds <= 0 || price < 0 || price > 1) {
      throw new RangeError(`history[${index}] timestamp or price is outside its valid range`);
    }
    const timeMs = seconds * 1000;
    if (!Number.isSafeInteger(Math.trunc(timeMs))) {
      throw new RangeError(`history[${index}].t is outside the supported timestamp range`);
    }
    if (timeMs >= closedAtMs) continue;
    const iso = new Date(timeMs).toISOString();
    const prior = seen.get(iso);
    if (prior !== undefined && Math.abs(prior - price) > 1e-12) {
      throw new Error(`conflicting CLOB prices share timestamp ${iso}`);
    }
    seen.set(iso, price);
  }

  const marketQuestion = typeof market.question === "string" ? market.question : null;
  const tokenId = tokenIds[yesIndex];
  const records = [...seen.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([forecastTimestamp, marketProbability]) => ({
      marketId,
      marketQuestion,
      tokenId,
      forecastTimestamp,
      resolvedAt,
      marketProbability,
      outcome,
      resolutionSource,
      dataSource: "polymarket-gamma+clob-public-api",
    }));

  return {
    records,
    skipReason: records.length ? null : "no_pre_resolution_price_history",
  };
}
