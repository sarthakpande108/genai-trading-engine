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


// Acklam's inverse-normal approximation; used for the expected maximum of
// multiple unskilled Sharpe trials (Bailey & López de Prado, 2014).
function normalQuantile(p) {
  if (!(p > 0 && p < 1)) throw new RangeError("probability must be in (0, 1)");
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969,
    138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887,
    66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184,
    -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143,
    3.75440866190742];
  const low = 0.02425;
  const high = 1 - low;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > high) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
    / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * Expected maximum per-period Sharpe among nTrials unskilled trials.
 * sharpeStd is the per-period standard deviation of trial Sharpe estimates.
 * The trial count should reflect the effective search breadth; correlated
 * variants make the raw number of experiments an imperfect proxy.
 */
export function expectedMaxSharpe(nTrials, sharpeStd) {
  if (!Number.isInteger(nTrials) || nTrials < 1) {
    throw new RangeError("nTrials must be an integer >= 1");
  }
  finite(sharpeStd, "sharpeStd");
  if (sharpeStd < 0) throw new RangeError("sharpeStd must be non-negative");
  if (nTrials === 1 || sharpeStd === 0) return 0;
  const gamma = 0.5772156649015329;
  const first = normalQuantile(1 - 1 / nTrials);
  const second = normalQuantile(1 - 1 / (nTrials * Math.E));
  return sharpeStd * ((1 - gamma) * first + gamma * second);
}

/**
 * Deflated Sharpe Ratio: PSR evaluated against the expected maximum Sharpe
 * from nTrials unskilled trials (Bailey & López de Prado, 2014).
 *
 * All Sharpe inputs and sharpeStd are per-period. kurtosis is raw/Pearson
 * kurtosis (3 for a normal distribution). This does not estimate the effective
 * number of trials or correct serial dependence; supply a defensible effective
 * trial count and use an appropriate dependence-aware method when returns are
 * autocorrelated.
 */
export function deflatedSharpeRatio({
  sharpe,
  nTrials,
  sharpeStd,
  observations,
  skewness = 0,
  kurtosis = 3,
} = {}) {
  for (const [name, value] of Object.entries({ sharpe, skewness, kurtosis })) finite(value, name);
  if (!Number.isInteger(observations) || observations < 2) {
    throw new RangeError("observations must be an integer >= 2");
  }
  const benchmarkSharpe = expectedMaxSharpe(nTrials, sharpeStd);
  return probabilisticSharpeRatio({
    sharpe, benchmarkSharpe, observations, skewness, kurtosis,
  });
}


/**
 * Lo-style autocorrelation-adjusted Sharpe t-statistic.
 *
 * Returns are per-period simple returns. The statistic is SR * sqrt(T) / eta,
 * where eta^2 = 1 + 2 * sum((1 - k/(q+1)) * rho_k) uses Bartlett weights.
 * The default lag count is floor(T^(1/3)). This is a dependence adjustment
 * for the Sharpe t-statistic, not an autocorrelation-corrected PSR/DSR.
 */
export function autocorrelationAdjustedSharpeTStat(returns, { maxLag } = {}) {
  if (!Array.isArray(returns) || returns.length < 3) {
    throw new RangeError("returns must be an array with at least three observations");
  }
  returns.forEach((value, index) => finite(value, "returns[" + index + "]"));

  const count = returns.length;
  const mean = returns.reduce((sum, value) => sum + value, 0) / count;
  const centered = returns.map((value) => value - mean);
  const sumSquares = centered.reduce((sum, value) => sum + value * value, 0);
  if (sumSquares === 0) throw new RangeError("returns must have non-zero variance");

  const sampleStd = Math.sqrt(sumSquares / (count - 1));
  const lagCount = maxLag === undefined ? Math.floor(count ** (1 / 3)) : maxLag;
  if (typeof lagCount !== "number" || !Number.isInteger(lagCount)
      || lagCount < 0 || lagCount >= count) {
    throw new RangeError("maxLag must be an integer in [0, observations - 1]");
  }

  let weightedAutocorrelation = 0;
  for (let lag = 1; lag <= lagCount; lag += 1) {
    let crossProduct = 0;
    for (let index = lag; index < count; index += 1) {
      crossProduct += centered[index] * centered[index - lag];
    }
    const rho = crossProduct / sumSquares;
    weightedAutocorrelation += (1 - lag / (lagCount + 1)) * rho;
  }

  const varianceInflation = 1 + 2 * weightedAutocorrelation;
  if (!Number.isFinite(varianceInflation) || varianceInflation <= 0) {
    throw new RangeError("selected autocorrelation lags produce a non-positive variance adjustment");
  }
  const periodicSharpe = mean / sampleStd;
  return periodicSharpe * Math.sqrt(count) / Math.sqrt(varianceInflation);
}
