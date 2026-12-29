import test from "node:test";
import assert from "node:assert/strict";
import {
  brierScore, logLoss, calibrationBins, evaluateBinaryForecasts,
} from "../probability-scoring.js";

test("Brier score matches hand-calculated binary forecast reference", () => {
  const rows = [
    { probability: 0.9, outcome: 1 },
    { probability: 0.8, outcome: 0 },
    { probability: 0.2, outcome: 0 },
    { probability: 0.1, outcome: 1 },
  ];
  assert.equal(brierScore(rows), (0.01 + 0.64 + 0.04 + 0.81) / 4);
});

test("log loss matches the natural-log reference and is finite at endpoints", () => {
  const rows = [{ probability: 0.8, outcome: 1 }, { probability: 0.25, outcome: 0 }];
  const expected = -(Math.log(0.8) + Math.log(0.75)) / 2;
  assert.ok(Math.abs(logLoss(rows) - expected) < 1e-14);
  assert.ok(Number.isFinite(logLoss([
    { probability: 1, outcome: 0 }, { probability: 0, outcome: 1 },
  ])));
});

test("calibration bins include probability 1 in the final bin and retain empty bins", () => {
  const bins = calibrationBins([
    { probability: 0, outcome: 0 },
    { probability: 0.51, outcome: 1 },
    { probability: 1, outcome: 1 },
  ], { nBins: 2 });
  assert.deepEqual(bins, [
    { lowerBound: 0, upperBound: 0.5, count: 1, meanPredictedProbability: 0, observedFrequency: 0 },
    { lowerBound: 0.5, upperBound: 1, count: 2, meanPredictedProbability: 0.755, observedFrequency: 1 },
  ]);
});

test("empty calibration bins are explicitly null, not zero-frequency", () => {
  const bins = calibrationBins([{ probability: 0.2, outcome: 1 }], { nBins: 3 });
  assert.equal(bins[0].count, 1);
  assert.equal(bins[1].count, 0);
  assert.equal(bins[1].observedFrequency, null);
});

test("aggregate evaluation reports sample size and both proper scores", () => {
  const result = evaluateBinaryForecasts([
    { probability: 0.7, outcome: true },
    { probability: 0.3, outcome: false },
  ], { nBins: 5 });
  assert.equal(result.sampleSize, 2);
  assert.ok(result.brierScore < 0.1);
  assert.ok(result.logLoss > 0);
  assert.equal(result.calibration.length, 5);
});

test("invalid probabilities, outcomes and options fail closed", () => {
  assert.throws(() => brierScore([]), /non-empty/);
  assert.throws(() => brierScore([{ probability: 1.1, outcome: 1 }]), /probability/);
  assert.throws(() => brierScore([{ probability: 0.5, outcome: "yes" }]), /outcome/);
  assert.throws(() => logLoss([{ probability: 0.5, outcome: 1 }], { epsilon: 0.5 }), /epsilon/);
  assert.throws(() => calibrationBins([{ probability: 0.5, outcome: 1 }], { nBins: 0 }), /nBins/);
});
