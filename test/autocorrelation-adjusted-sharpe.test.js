import test from "node:test";
import assert from "node:assert/strict";
import { autocorrelationAdjustedSharpeTStat } from "../performance.js";

test("Lo-style Bartlett adjustment matches a hand-calculated lag-one reference", () => {
  // Centered values [-1.5, -0.5, 0.5, 1.5] give rho(1) = 0.25.
  // With q=1, the Bartlett weight is 0.5 and eta=sqrt(1.25).
  const expected = (2.5 / Math.sqrt(5 / 3)) * Math.sqrt(4) / Math.sqrt(1.25);
  assert.ok(Math.abs(autocorrelationAdjustedSharpeTStat([1, 2, 3, 4], { maxLag: 1 }) - expected) < 1e-12);
});

test("positive serial dependence reduces the absolute Sharpe t-statistic", () => {
  const returns = Array.from({ length: 60 }, (_, i) => 0.01 + 0.02 * Math.sin(i / 3));
  const iidApproximation = autocorrelationAdjustedSharpeTStat(returns, { maxLag: 0 });
  const adjusted = autocorrelationAdjustedSharpeTStat(returns);
  assert.ok(Math.abs(adjusted) < Math.abs(iidApproximation));
});

test("zero-lag adjustment equals the usual sample Sharpe t-statistic", () => {
  const returns = [0.01, -0.02, 0.03, 0.015, -0.005];
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  const expected = mean / Math.sqrt(variance) * Math.sqrt(returns.length);
  assert.ok(Math.abs(autocorrelationAdjustedSharpeTStat(returns, { maxLag: 0 }) - expected) < 1e-12);
});

test("autocorrelation-adjusted Sharpe validates observations and lag choices", () => {
  assert.throws(() => autocorrelationAdjustedSharpeTStat([1, 2]), RangeError);
  assert.throws(() => autocorrelationAdjustedSharpeTStat([1, 1, 1]), RangeError);
  assert.throws(() => autocorrelationAdjustedSharpeTStat([1, 2, NaN]), TypeError);
  assert.throws(() => autocorrelationAdjustedSharpeTStat([1, 2, 3], { maxLag: -1 }), RangeError);
  assert.throws(() => autocorrelationAdjustedSharpeTStat([1, 2, 3], { maxLag: 1.5 }), RangeError);
  assert.throws(() => autocorrelationAdjustedSharpeTStat([1, 2, 3], { maxLag: 3 }), RangeError);
});
