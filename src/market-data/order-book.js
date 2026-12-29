/**
 * Provider-neutral level-2 order-book analytics.
 *
 * Accepts [price, size] tuples and { price, size } levels (as commonly returned
 * by CLOB APIs). Inputs are snapshots, not incremental WebSocket deltas.
 * Prices and sizes must be expressed in consistent provider-native units.
 */

function positiveFinite(value, name) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(name + " must be a positive finite number");
  }
}

function normalizeLevels(levels, side) {
  if (!Array.isArray(levels) || levels.length === 0) {
    throw new TypeError(side + " must be a non-empty array of price/size levels");
  }
  const normalized = levels.map((level, index) => {
    const price = Array.isArray(level) ? level[0] : level?.price;
    const size = Array.isArray(level) ? level[1] : level?.size;
    positiveFinite(price, side + "[" + index + "].price");
    positiveFinite(size, side + "[" + index + "].size");
    return { price, size };
  });
  normalized.sort((a, b) => side === "bids" ? b.price - a.price : a.price - b.price);
  return normalized;
}

/** Normalize and validate an L2 snapshot, sorting bids high-to-low and asks low-to-high. */
export function normalizeOrderBook({ bids, asks } = {}) {
  const normalizedBids = normalizeLevels(bids, "bids");
  const normalizedAsks = normalizeLevels(asks, "asks");
  if (normalizedBids[0].price > normalizedAsks[0].price) {
    throw new RangeError("order book is crossed: best bid exceeds best ask");
  }
  return { bids: normalizedBids, asks: normalizedAsks };
}

/**
 * Summarize spread, top-of-book imbalance, microprice and near-mid depth.
 * depthBps is the maximum distance from mid included on either side.
 */
export function analyzeOrderBook(snapshot, { topLevels = 5, depthBps = 50 } = {}) {
  if (!Number.isInteger(topLevels) || topLevels < 1) {
    throw new RangeError("topLevels must be a positive integer");
  }
  if (!Number.isFinite(depthBps) || depthBps < 0) {
    throw new RangeError("depthBps must be a non-negative finite number");
  }
  const { bids, asks } = normalizeOrderBook(snapshot);
  const bestBid = bids[0];
  const bestAsk = asks[0];
  const midPrice = (bestBid.price + bestAsk.price) / 2;
  const spread = bestAsk.price - bestBid.price;
  const topBidSize = bids.slice(0, topLevels).reduce((sum, level) => sum + level.size, 0);
  const topAskSize = asks.slice(0, topLevels).reduce((sum, level) => sum + level.size, 0);
  const topTotalSize = topBidSize + topAskSize;
  const bestLevelSize = bestBid.size + bestAsk.size;
  const depthFraction = depthBps / 10_000;
  const bidDepth = bids
    .filter((level) => level.price >= midPrice * (1 - depthFraction))
    .reduce((sum, level) => sum + level.size, 0);
  const askDepth = asks
    .filter((level) => level.price <= midPrice * (1 + depthFraction))
    .reduce((sum, level) => sum + level.size, 0);

  return {
    bestBid: bestBid.price,
    bestAsk: bestAsk.price,
    midPrice,
    spread,
    spreadBps: midPrice === 0 ? null : (spread / midPrice) * 10_000,
    topBidSize,
    topAskSize,
    orderBookImbalance: topTotalSize === 0 ? null : topBidSize / topTotalSize,
    microprice: (bestAsk.price * bestBid.size + bestBid.price * bestAsk.size) / bestLevelSize,
    depth: { withinBps: depthBps, bidSize: bidDepth, askSize: askDepth },
    levelCounts: { bids: bids.length, asks: asks.length },
  };
}

/**
 * Estimate a market order against a static snapshot. This is a visible-book
 * sweep only: it excludes fees, hidden liquidity, latency and market impact.
 */
export function estimateMarketOrder(snapshot, { side, quantity } = {}) {
  if (!["BUY", "SELL"].includes(side)) throw new TypeError("side must be BUY or SELL");
  positiveFinite(quantity, "quantity");
  const book = normalizeOrderBook(snapshot);
  const levels = side === "BUY" ? book.asks : book.bids;
  let remaining = quantity;
  let notional = 0;
  let filledQuantity = 0;
  const fills = [];

  for (const level of levels) {
    if (remaining <= 0) break;
    const fillSize = Math.min(remaining, level.size);
    fills.push({ price: level.price, quantity: fillSize });
    filledQuantity += fillSize;
    notional += fillSize * level.price;
    remaining -= fillSize;
  }

  const averageFillPrice = filledQuantity > 0 ? notional / filledQuantity : null;
  const midPrice = (book.bids[0].price + book.asks[0].price) / 2;
  const slippageBps = averageFillPrice === null
    ? null
    : (side === "BUY" ? 1 : -1) * (averageFillPrice - midPrice) / midPrice * 10_000;

  return {
    side,
    requestedQuantity: quantity,
    filledQuantity,
    unfilledQuantity: Math.max(0, remaining),
    complete: remaining <= 0,
    notional,
    averageFillPrice,
    slippageBps,
    fills,
    assumptions: ["Static visible L2 snapshot", "No fees, hidden liquidity, latency or market-impact model"],
  };
}
