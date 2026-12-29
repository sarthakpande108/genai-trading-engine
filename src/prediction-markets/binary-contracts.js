/**
 * Fee-explicit analytics for binary YES/NO contracts.
 *
 * A binary share pays 1 unit of collateral if its outcome occurs, otherwise 0.
 * Market prices are not automatically true probabilities: spreads, fees,
 * liquidity, settlement rules and trader beliefs all matter.
 */
import { analyzeOrderBook } from "../market-data/order-book.js";

function probability(value, name) {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(name + " must be between 0 and 1");
  }
}

function nonNegativeFinite(value, name) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(name + " must be a non-negative finite number");
  }
}

/** Convert a binary contract price to its raw price-implied probability (before fees). */
export function binaryPriceImpliedProbability(price) {
  probability(price, "price");
  return price;
}

/**
 * Compute the expected net profit per share using a caller-supplied probability
 * and explicit fee per share. No venue-specific fee schedule is assumed.
 */
export function binaryContractExpectedValue({
  side,
  price,
  estimatedYesProbability,
  feePerShare = 0,
} = {}) {
  if (!["YES", "NO"].includes(side)) throw new TypeError("side must be YES or NO");
  probability(price, "price");
  probability(estimatedYesProbability, "estimatedYesProbability");
  nonNegativeFinite(feePerShare, "feePerShare");
  if (feePerShare > 1) throw new RangeError("feePerShare cannot exceed the maximum binary payout");

  const estimatedWinProbability = side === "YES"
    ? estimatedYesProbability
    : 1 - estimatedYesProbability;
  const expectedValuePerShare = estimatedWinProbability - price - feePerShare;
  return {
    side,
    price,
    estimatedWinProbability,
    feePerShare,
    expectedValuePerShare,
    breakEvenWinProbability: price + feePerShare,
    positiveExpectedValue: expectedValuePerShare > 0,
    assumptions: [
      "One share pays 1 unit on a win and 0 on a loss",
      "Fee is supplied explicitly as collateral units per share",
      "Excludes slippage, settlement disputes, collateral funding and counterparty risk",
    ],
  };
}

/**
 * Compare YES and NO token books. The mid-price sum deviation is a diagnostic,
 * not an executable arbitrage calculation; use executable depth and all costs
 * before drawing any trading conclusion.
 */
export function analyzeBinaryMarket({ yesBook, noBook, topLevels = 5, depthBps = 50 } = {}) {
  const yes = analyzeOrderBook(yesBook, { topLevels, depthBps });
  const no = analyzeOrderBook(noBook, { topLevels, depthBps });
  return {
    yes,
    no,
    yesMidImpliedProbability: yes.midPrice,
    noMidImpliedProbability: no.midPrice,
    midpointComplementDeviation: yes.midPrice + no.midPrice - 1,
    interpretation: "Midpoint complement deviation is a monitoring statistic, not proof of arbitrage.",
  };
}
