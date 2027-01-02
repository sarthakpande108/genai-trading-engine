/**
 * Leakage-safe evaluation for resolved binary prediction-market snapshots.
 *
 * Market token prices are treated as market-implied probability proxies, not
 * as objective probabilities or executable prices. Outcomes are accepted
 * only with explicit resolution provenance and timestamps.
 */
import { evaluateBinaryForecasts } from "../quantitative/probability-scoring.js";

function requiredString(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  return value.trim();
}

function timestamp(value, name) {
  if (typeof value !== "string") {
    throw new TypeError(`${name} must be an ISO timestamp string`);
  }
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) {
    throw new TypeError(`${name} must be a valid timestamp`);
  }
  return { milliseconds, iso: new Date(milliseconds).toISOString() };
}

function validateProbability(value, name) {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be between 0 and 1`);
  }
  return value;
}

function validateOutcome(value, name) {
  if (![0, 1, true, false].includes(value)) {
    throw new TypeError(`${name} must be boolean, 0 or 1`);
  }
  return Number(value);
}

function normalizeSnapshots(records) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new TypeError("records must be a non-empty array");
  }

  const seenSnapshots = new Set();
  const marketMetadata = new Map();
  const normalized = records.map((record, index) => {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new TypeError(`record ${index} must be an object`);
    }
    const marketId = requiredString(record.marketId, `record ${index} marketId`);
    const forecastTime = timestamp(record.forecastTimestamp, `record ${index} forecastTimestamp`);
    const resolvedTime = timestamp(record.resolvedAt, `record ${index} resolvedAt`);
    if (forecastTime.milliseconds >= resolvedTime.milliseconds) {
      throw new RangeError(`record ${index} forecastTimestamp must be before resolvedAt`);
    }
    const resolutionSource = requiredString(record.resolutionSource, `record ${index} resolutionSource`);
    const dataSource = requiredString(record.dataSource, `record ${index} dataSource`);
    const outcome = validateOutcome(record.outcome, `record ${index} outcome`);
    const marketProbability = validateProbability(
      record.marketProbability,
      `record ${index} marketProbability`,
    );
    const hasModelProbability = record.modelProbability !== undefined && record.modelProbability !== null;
    const modelProbability = hasModelProbability
      ? validateProbability(record.modelProbability, `record ${index} modelProbability`)
      : null;

    const snapshotKey = `${marketId}|${forecastTime.iso}`;
    if (seenSnapshots.has(snapshotKey)) {
      throw new Error(`duplicate market snapshot: ${snapshotKey}`);
    }
    seenSnapshots.add(snapshotKey);

    const metadata = {
      outcome,
      resolvedAt: resolvedTime.iso,
      resolutionSource,
    };
    const prior = marketMetadata.get(marketId);
    if (prior && (
      prior.outcome !== metadata.outcome
      || prior.resolvedAt !== metadata.resolvedAt
      || prior.resolutionSource !== metadata.resolutionSource
    )) {
      throw new Error(`market ${marketId} has inconsistent outcome or resolution provenance`);
    }
    marketMetadata.set(marketId, metadata);

    return {
      marketId,
      forecastTimestamp: forecastTime.iso,
      forecastMilliseconds: forecastTime.milliseconds,
      resolvedAt: resolvedTime.iso,
      resolutionSource,
      dataSource,
      outcome,
      marketProbability,
      modelProbability,
      marketQuestion: typeof record.marketQuestion === "string" ? record.marketQuestion : null,
      tokenId: typeof record.tokenId === "string" ? record.tokenId : null,
    };
  });

  const modelCoverage = normalized.filter((row) => row.modelProbability !== null).length;
  if (modelCoverage !== 0 && modelCoverage !== normalized.length) {
    throw new Error("modelProbability must be present for every record or none");
  }

  normalized.sort((a, b) =>
    a.forecastMilliseconds - b.forecastMilliseconds
    || a.marketId.localeCompare(b.marketId)
  );
  return { normalized, marketCount: marketMetadata.size, hasModel: modelCoverage > 0 };
}

function score(rows, probabilityKey, nBins) {
  return evaluateBinaryForecasts(
    rows.map((row) => ({ probability: row[probabilityKey], outcome: row.outcome })),
    { nBins },
  );
}

/**
 * Evaluate market-implied probabilities and, optionally, model probabilities.
 * Repeated snapshots are scored separately, while latest-per-market scores
 * give each resolved market equal weight irrespective of snapshot frequency.
 */
export function evaluateResolvedMarketSnapshots(records, { nBins = 10 } = {}) {
  if (!Number.isInteger(nBins) || nBins < 1 || nBins > 100) {
    throw new RangeError("nBins must be an integer between 1 and 100");
  }
  const { normalized, marketCount, hasModel } = normalizeSnapshots(records);
  const latestByMarket = new Map();
  for (const row of normalized) {
    const previous = latestByMarket.get(row.marketId);
    if (!previous || row.forecastMilliseconds > previous.forecastMilliseconds) {
      latestByMarket.set(row.marketId, row);
    }
  }
  const latest = [...latestByMarket.values()].sort((a, b) =>
    a.forecastMilliseconds - b.forecastMilliseconds
    || a.marketId.localeCompare(b.marketId)
  );

  const evaluateRows = (rows) => {
    const result = { marketImplied: score(rows, "marketProbability", nBins) };
    if (hasModel) result.modelForecast = score(rows, "modelProbability", nBins);
    return result;
  };
  const sourceNames = (key) => [...new Set(normalized.map((row) => row[key]))].sort();

  return {
    suite: "prediction-market-calibration",
    schemaVersion: 1,
    dataset: {
      marketCount,
      snapshotCount: normalized.length,
      latestSnapshotCount: latest.length,
      firstForecastAt: normalized[0].forecastTimestamp,
      lastForecastAt: normalized.at(-1).forecastTimestamp,
      resolutionSources: sourceNames("resolutionSource"),
      dataSources: sourceNames("dataSource"),
    },
    allSnapshots: evaluateRows(normalized),
    latestSnapshotPerMarket: evaluateRows(latest),
    interpretation: {
      marketProbability: "Historical YES-token price proxy; not necessarily a midpoint or executable price.",
      latestSnapshotPerMarket: "One final pre-resolution snapshot per market prevents frequently sampled markets dominating the score.",
      modelForecast: hasModel ? "Compared on the same rows and resolved outcomes as the market-implied baseline." : "Not supplied.",
      limitations: [
        "Resolved-market samples can contain survivorship and venue-selection bias.",
        "Brier score and log loss do not adjust for liquidity, spread, fees or market impact.",
        "Resolution provenance is carried through but the cited source is not independently adjudicated by this evaluator.",
      ],
    },
  };
}
