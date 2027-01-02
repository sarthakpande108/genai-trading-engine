import test from "node:test";
import assert from "node:assert/strict";
import { evaluateResolvedMarketSnapshots } from "../src/prediction-markets/evaluation.js";
import { normalizePolymarketResolvedHistory } from "../src/prediction-markets/polymarket-data.js";

const source = "https://example.com/resolution-rules";

function row(marketId, forecastTimestamp, marketProbability, outcome, extra = {}) {
  return {
    marketId,
    forecastTimestamp,
    resolvedAt: "2026-01-03T00:00:00.000Z",
    marketProbability,
    outcome,
    resolutionSource: source,
    dataSource: "test-fixture",
    ...extra,
  };
}

test("evaluation reports both all-snapshot and equal-weight latest-per-market scores", () => {
  const result = evaluateResolvedMarketSnapshots([
    row("m1", "2026-01-01T12:00:00.000Z", 0.7, 1, { modelProbability: 0.8 }),
    row("m1", "2026-01-02T12:00:00.000Z", 0.8, 1, { modelProbability: 0.9 }),
    row("m2", "2026-01-01T12:00:00.000Z", 0.6, 0, { modelProbability: 0.4 }),
    row("m2", "2026-01-02T12:00:00.000Z", 0.4, 0, { modelProbability: 0.2 }),
  ], { nBins: 5 });

  assert.equal(result.dataset.marketCount, 2);
  assert.equal(result.dataset.snapshotCount, 4);
  assert.equal(result.dataset.latestSnapshotCount, 2);
  assert.ok(Math.abs(result.latestSnapshotPerMarket.marketImplied.brierScore - 0.08) < 1e-14);
  assert.ok(Math.abs(result.latestSnapshotPerMarket.marketImplied.logLoss - (-(Math.log(0.8) + Math.log(0.6)) / 2)) < 1e-14);
  assert.ok(result.latestSnapshotPerMarket.modelForecast.brierScore < result.latestSnapshotPerMarket.marketImplied.brierScore);
  assert.equal(result.latestSnapshotPerMarket.marketImplied.sampleSize, 2);
});

test("evaluation sorts snapshots chronologically but rejects look-ahead timestamps", () => {
  const unsorted = [
    row("m1", "2026-01-02T12:00:00.000Z", 0.8, 1),
    row("m1", "2026-01-01T12:00:00.000Z", 0.7, 1),
  ];
  const report = evaluateResolvedMarketSnapshots(unsorted);
  assert.equal(report.dataset.firstForecastAt, "2026-01-01T12:00:00.000Z");
  assert.throws(
    () => evaluateResolvedMarketSnapshots([row("m1", "2026-01-03T00:00:00.000Z", 1, 1)]),
    /must be before resolvedAt/,
  );
});

test("evaluation rejects duplicate snapshots and conflicting resolution provenance", () => {
  const first = row("m1", "2026-01-01T12:00:00.000Z", 0.7, 1);
  assert.throws(() => evaluateResolvedMarketSnapshots([first, first]), /duplicate market snapshot/);
  assert.throws(() => evaluateResolvedMarketSnapshots([
    first,
    row("m1", "2026-01-02T12:00:00.000Z", 0.8, 0),
  ]), /inconsistent outcome or resolution provenance/);
});

test("model probabilities must cover the same rows as market probabilities", () => {
  assert.throws(() => evaluateResolvedMarketSnapshots([
    row("m1", "2026-01-01T12:00:00.000Z", 0.7, 1, { modelProbability: 0.8 }),
    row("m2", "2026-01-01T12:00:00.000Z", 0.6, 0),
  ]), /present for every record or none/);
});

test("normalizer uses the YES token regardless of outcome array ordering", () => {
  const result = normalizePolymarketResolvedHistory({
    id: 42,
    question: "Will the event occur?",
    outcomes: '["No","Yes"]',
    outcomePrices: '["0","1"]',
    clobTokenIds: '["no-token","yes-token"]',
    closedTime: "2026-01-03T00:00:00.000Z",
    resolutionSource: source,
  }, [
    { t: 1767225600, p: "0.63" },
    { t: 1767312000, p: "0.71" },
    { t: 1767398400, p: "0.99" },
  ]);

  assert.equal(result.records.length, 2);
  assert.equal(result.records[0].marketProbability, 0.63);
  assert.equal(result.records[0].outcome, 1);
  assert.equal(result.records[0].tokenId, "yes-token");
  assert.equal(result.records[1].forecastTimestamp, "2026-01-02T00:00:00.000Z");
});

test("normalizer skips ambiguous, unresolved and non-binary markets", () => {
  const common = {
    id: 7,
    outcomes: '["Yes","No"]',
    clobTokenIds: '["yes","no"]',
    closedTime: "2026-01-03T00:00:00.000Z",
    resolutionSource: source,
  };
  assert.equal(normalizePolymarketResolvedHistory({
    ...common, outcomePrices: '["0.5","0.5"]',
  }, [{ t: 1767225600, p: 0.5 }]).skipReason, "outcome_not_unambiguously_resolved");
  assert.equal(normalizePolymarketResolvedHistory({
    ...common, outcomePrices: '["1","0"]', outcomes: '["Up","Down"]',
  }, [{ t: 1767225600, p: 0.5 }]).skipReason, "outcomes_are_not_yes_no");
  assert.equal(normalizePolymarketResolvedHistory({
    ...common, outcomePrices: '["1","0"]', resolutionSource: "",
  }, [{ t: 1767225600, p: 0.5 }]).skipReason, "missing_market_id_resolution_source_or_closed_time");
});

test("normalizer rejects conflicting points with the same timestamp", () => {
  assert.throws(() => normalizePolymarketResolvedHistory({
    id: 42,
    outcomes: '["Yes","No"]',
    outcomePrices: '["1","0"]',
    clobTokenIds: '["yes","no"]',
    closedTime: "2026-01-03T00:00:00.000Z",
    resolutionSource: source,
  }, [
    { t: 1767225600, p: 0.6 },
    { t: 1767225600, p: 0.7 },
  ]), /conflicting CLOB prices/);
});
