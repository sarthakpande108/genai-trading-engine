/**
 * Proper scoring rules and reliability diagnostics for binary probability forecasts.
 *
 * Each observation is { probability, outcome }, where probability is the
 * forecast probability of the event and outcome is 1/true when it occurred.
 * Scores are lower-is-better. Log loss clips only for numerical stability.
 */
function validateObservations(observations) {
  if (!Array.isArray(observations) || observations.length === 0) {
    throw new TypeError("observations must be a non-empty array");
  }
  return observations.map((item, index) => {
    const probability = item?.probability;
    const rawOutcome = item?.outcome;
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new RangeError(`observation ${index} probability must be between 0 and 1`);
    }
    if (![0, 1, true, false].includes(rawOutcome)) {
      throw new TypeError(`observation ${index} outcome must be boolean, 0 or 1`);
    }
    return { probability, outcome: Number(rawOutcome) };
  });
}

export function brierScore(observations) {
  const rows = validateObservations(observations);
  return rows.reduce((sum, row) => sum + (row.probability - row.outcome) ** 2, 0) / rows.length;
}

export function logLoss(observations, { epsilon = 1e-15 } = {}) {
  const rows = validateObservations(observations);
  if (!Number.isFinite(epsilon) || epsilon <= 0 || epsilon >= 0.5) {
    throw new RangeError("epsilon must be finite and between 0 and 0.5");
  }
  return -rows.reduce((sum, row) => {
    const p = Math.min(1 - epsilon, Math.max(epsilon, row.probability));
    return sum + row.outcome * Math.log(p) + (1 - row.outcome) * Math.log1p(-p);
  }, 0) / rows.length;
}

/**
 * Equal-width reliability bins. Empty bins are retained with null means so
 * callers can distinguish no coverage from a calibrated zero-frequency bin.
 */
export function calibrationBins(observations, { nBins = 10 } = {}) {
  const rows = validateObservations(observations);
  if (!Number.isInteger(nBins) || nBins < 1 || nBins > 100) {
    throw new RangeError("nBins must be an integer between 1 and 100");
  }
  const bins = Array.from({ length: nBins }, (_, index) => ({
    lowerBound: index / nBins,
    upperBound: (index + 1) / nBins,
    count: 0,
    probabilitySum: 0,
    outcomeSum: 0,
  }));
  for (const row of rows) {
    const index = Math.min(nBins - 1, Math.floor(row.probability * nBins));
    const bin = bins[index];
    bin.count += 1;
    bin.probabilitySum += row.probability;
    bin.outcomeSum += row.outcome;
  }
  return bins.map(({ lowerBound, upperBound, count, probabilitySum, outcomeSum }) => ({
    lowerBound,
    upperBound,
    count,
    meanPredictedProbability: count ? probabilitySum / count : null,
    observedFrequency: count ? outcomeSum / count : null,
  }));
}

export function evaluateBinaryForecasts(observations, options = {}) {
  const rows = validateObservations(observations);
  return {
    sampleSize: rows.length,
    brierScore: brierScore(rows),
    logLoss: logLoss(rows, options),
    calibration: calibrationBins(rows, { nBins: options.nBins ?? 10 }),
  };
}
