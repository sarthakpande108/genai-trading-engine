import test from "node:test";
import assert from "node:assert/strict";
import { historicalExpectedShortfall, summarizeBacktest } from "../performance.js";

test("historical ES averages the empirical worst tail with fractional boundary weight", () => {
  assert.ok(Math.abs(historicalExpectedShortfall([0.1, 0, -0.1, -0.2], { confidence: 0.5 }) - 0.15) < 1e-12);
  assert.ok(Math.abs(historicalExpectedShortfall([0.02, -0.01, -0.03, 0.01], {
    confidence: 0.75,
  }) - 0.03) < 1e-12);
});

test("historical ES validates confidence, sample size and finite simple returns", () => {
  assert.throws(() => historicalExpectedShortfall([0.1]), RangeError);
  assert.throws(() => historicalExpectedShortfall([0.1, -0.1], { confidence: 1 }), RangeError);
  assert.throws(() => historicalExpectedShortfall([0.1, NaN]), TypeError);
  assert.throws(() => historicalExpectedShortfall([0.1, -1.1]), RangeError);
});

test("backtest summary exposes 95% historical ES from equity-curve returns", () => {
  const summary = summarizeBacktest({
    initialCapital: 100,
    finalEquity: 88,
    equityCurve: [{ equity: 100 }, { equity: 110 }, { equity: 99 }, { equity: 88 }],
    trades: [],
  });
  assert.ok(Math.abs(summary.historicalExpectedShortfall95 - (1 / 9)) < 1e-12);
});

test("backtest summary leaves historical ES unavailable without enough returns", () => {
  const summary = summarizeBacktest({
    initialCapital: 100,
    finalEquity: 100,
    equityCurve: [{ equity: 100 }, { equity: 101 }],
    trades: [],
  });
  assert.equal(summary.historicalExpectedShortfall95, null);
});


test("historical ES does not dilute a sparse loss with flat observations", () => {
  const returns = [-0.1, ...Array(99).fill(0)];
  assert.ok(Math.abs(historicalExpectedShortfall(returns, { confidence: 0.95 }) - 0.02) < 1e-12);
});

test("historical ES gives fractional weight to the boundary observation", () => {
  // The 37.5% tail contains one full -10% loss and half of the tied -6% boundary loss.
  const returns = [-0.1, -0.06, -0.06, 0.02];
  const expected = (0.1 + 0.5 * 0.06) / 1.5;
  assert.ok(Math.abs(historicalExpectedShortfall(returns, { confidence: 0.625 }) - expected) < 1e-12);
});
