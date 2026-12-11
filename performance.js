/**
 * Performance analytics for runBacktest() results.
 * Annualization assumes equally spaced observations.
 */

function finite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(name + " must be finite");
}

function normalCdf(value) {
  // Abramowitz-Stegun 7.1.26; maximum absolute error is approximately 1.5e-7.
  const sign = value < 0 ? -1 : 1;
  const x = Math.abs(value) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t
    - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Historical Expected Shortfall (CVaR), expressed as a positive loss fraction.
 * Uses the empirical worst (1-confidence) tail with fractional boundary
 * weighting, so small samples do not require rounding the tail count.
 * Returns must be simple per-period returns, not prices or P&L amounts.
 */
export function historicalExpectedShortfall(returns, { confidence = 0.95 } = {}) {
  if (!Array.isArray(returns) || returns.length < 2) {
    throw new RangeError("returns must be an array with at least two observations");
  }
  finite(confidence, "confidence");
  if (confidence <= 0 || confidence >= 1) {
    throw new RangeError("confidence must be between 0 and 1");
  }
  const losses = returns.map((value, index) => {
    finite(value, "returns[" + index + "]");
    if (value < -1) throw new RangeError("simple returns cannot be below -100%");
    return -value;
  }).sort((a, b) => b - a);

  const tailMass = (1 - confidence) * losses.length;
  let remaining = tailMass;
  let weightedLoss = 0;
  for (const loss of losses) {
    if (remaining <= 0) break;
    const weight = Math.min(1, remaining);
    weightedLoss += loss * weight;
    remaining -= weight;
  }
  return weightedLoss / tailMass;
}

/**
 * Approximate probability that the population Sharpe exceeds a benchmark.
 *
 * Sharpe and benchmarkSharpe are per-period (not annualized). observations is
 * the number of IID return observations. skewness and kurtosis describe the
 * same per-period return sample; kurtosis is raw/Pearson kurtosis (3 for a
 * normal distribution), not excess kurtosis.
 *
 * This is a statistical diagnostic, not a guarantee of strategy profitability.
 * Serial correlation, non-stationarity and data snooping can invalidate the
 * IID approximation; use a multiple-testing adjustment when many strategies
 * were tried.
 */
export function probabilisticSharpeRatio({
  sharpe,
  benchmarkSharpe = 0,
  observations,
  skewness = 0,
  kurtosis = 3,
} = {}) {
  for (const [name, value] of Object.entries({
    sharpe, benchmarkSharpe, skewness, kurtosis,
  })) finite(value, name);
  if (!Number.isInteger(observations) || observations < 2) {
    throw new RangeError("observations must be an integer >= 2");
  }

  const variance = 1 - skewness * sharpe + ((kurtosis - 1) / 4) * sharpe ** 2;
  if (!Number.isFinite(variance) || variance <= 0) {
    throw new RangeError("skewness and kurtosis produce an invalid Sharpe variance");
  }
  const z = (sharpe - benchmarkSharpe) * Math.sqrt(observations - 1) / Math.sqrt(variance);
  return normalCdf(z);
}

export function summarizeBacktest(result, { periodsPerYear = 252, riskFreeRate = 0 } = {}) {
  if (!result || !Array.isArray(result.equityCurve) || !Array.isArray(result.trades)) {
    throw new TypeError("result must contain equityCurve and trades arrays");
  }
  if (!Number.isInteger(periodsPerYear) || periodsPerYear < 1) {
    throw new RangeError("periodsPerYear must be a positive integer");
  }
  finite(riskFreeRate, "riskFreeRate");

  const curve = result.equityCurve;
  const equities = curve.map((point, index) => {
    if (!point || !Number.isFinite(point.equity) || point.equity <= 0) {
      throw new RangeError("equityCurve values must be positive and finite (index " + index + ")");
    }
    return point.equity;
  });
  const returns = equities.slice(1).map((value, index) => value / equities[index] - 1);
  const mean = returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : 0;
  const variance = returns.length > 1
    ? returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1)
    : 0;
  const volatility = Math.sqrt(variance);
  const annualizedVolatility = volatility * Math.sqrt(periodsPerYear);
  const periodicRiskFree = riskFreeRate / periodsPerYear;
  const sharpeRatio = volatility > 0
    ? ((mean - periodicRiskFree) / volatility) * Math.sqrt(periodsPerYear)
    : null;

  let peak = equities[0] ?? result.initialCapital;
  let maxDrawdown = 0;
  for (const equity of equities) {
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, (peak - equity) / peak);
  }

  const pnls = result.trades.map((trade, index) => {
    if (!trade || !Number.isFinite(trade.pnl)) {
      throw new TypeError("trade " + index + " must contain a finite pnl");
    }
    return trade.pnl;
  });
  const winners = pnls.filter((pnl) => pnl > 0);
  const losers = pnls.filter((pnl) => pnl < 0);
  const grossProfit = winners.reduce((sum, pnl) => sum + pnl, 0);
  const grossLoss = Math.abs(losers.reduce((sum, pnl) => sum + pnl, 0));
  const firstEquity = equities[0] ?? result.initialCapital;
  const finalEquity = result.finalEquity ?? equities.at(-1) ?? result.initialCapital;
  const totalReturn = result.initialCapital > 0 ? finalEquity / result.initialCapital - 1 : null;
  const cagr = equities.length > 1 && totalReturn > -1
    ? (finalEquity / firstEquity) ** (periodsPerYear / (equities.length - 1)) - 1
    : null;

  return {
    totalReturn,
    cagr,
    annualizedVolatility,
    sharpeRatio,
    maxDrawdown,
    historicalExpectedShortfall95: returns.length >= 2
      ? historicalExpectedShortfall(returns, { confidence: 0.95 })
      : null,
    tradeCount: pnls.length,
    winRate: pnls.length ? winners.length / pnls.length : 0,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : null),
    averageTradePnl: pnls.length ? pnls.reduce((sum, pnl) => sum + pnl, 0) / pnls.length : 0,
    grossProfit,
    grossLoss,
  };
}
