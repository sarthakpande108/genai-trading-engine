import test from "node:test";
import assert from "node:assert/strict";
import { probabilisticSharpeRatio } from "../performance.js";

test("probabilistic Sharpe ratio matches the normal-return reference case", () => {
  const probability = probabilisticSharpeRatio({
    sharpe: 0.1,
    benchmarkSharpe: 0,
    observations: 100,
    skewness: 0,
    kurtosis: 3,
  });
  // Standard-normal CDF of z = 0.1 * sqrt(99) / sqrt(1.005).
  assert.ok(Math.abs(probability - 0.8395254172) < 2e-7);
});

test("probabilistic Sharpe ratio responds to benchmark and sample size", () => {
  const base = probabilisticSharpeRatio({ sharpe: 0.2, observations: 50 });
  const higherBenchmark = probabilisticSharpeRatio({
    sharpe: 0.2, benchmarkSharpe: 0.1, observations: 50,
  });
  const moreObservations = probabilisticSharpeRatio({ sharpe: 0.2, observations: 200 });
  assert.ok(higherBenchmark < base);
  assert.ok(moreObservations > base);
  assert.ok(Math.abs(probabilisticSharpeRatio({ sharpe: 0, observations: 20 }) - 0.5) < 1e-8);
});

test("probabilistic Sharpe ratio validates sample and distribution inputs", () => {
  assert.throws(() => probabilisticSharpeRatio({ sharpe: 0.1, observations: 1 }), RangeError);
  assert.throws(() => probabilisticSharpeRatio({ sharpe: 0.1, observations: 10.5 }), RangeError);
  assert.throws(() => probabilisticSharpeRatio({ sharpe: NaN, observations: 10 }), TypeError);
  assert.throws(() => probabilisticSharpeRatio({
    sharpe: 2, observations: 10, skewness: 10, kurtosis: 0,
  }), RangeError);
});
