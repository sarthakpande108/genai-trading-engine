import test from "node:test";
import assert from "node:assert/strict";
import { deflatedSharpeRatio, expectedMaxSharpe } from "../performance.js";

test("expected maximum Sharpe matches the documented reference example", () => {
  assert.ok(Math.abs(expectedMaxSharpe(50, 0.5) - 1.14) < 0.01);
  assert.equal(expectedMaxSharpe(1, 0.5), 0);
  assert.equal(expectedMaxSharpe(50, 0), 0);
});

test("deflated Sharpe penalizes a wider strategy search", () => {
  const common = { sharpe: 0.2, sharpeStd: 0.1, observations: 252 };
  const oneTrial = deflatedSharpeRatio({ ...common, nTrials: 1 });
  const manyTrials = deflatedSharpeRatio({ ...common, nTrials: 50 });
  assert.ok(manyTrials < oneTrial);
});

test("deflated Sharpe increases with observed Sharpe and sample size", () => {
  const base = deflatedSharpeRatio({
    sharpe: 0.5, nTrials: 10, sharpeStd: 0.05, observations: 100,
  });
  const stronger = deflatedSharpeRatio({
    sharpe: 0.7, nTrials: 10, sharpeStd: 0.05, observations: 100,
  });
  const moreData = deflatedSharpeRatio({
    sharpe: 0.5, nTrials: 10, sharpeStd: 0.05, observations: 300,
  });
  assert.ok(stronger > base);
  assert.ok(moreData > base);
});

test("deflated Sharpe validates trial and sample inputs", () => {
  assert.throws(() => expectedMaxSharpe(0, 0.1), RangeError);
  assert.throws(() => expectedMaxSharpe(10, -0.1), RangeError);
  assert.throws(() => deflatedSharpeRatio({
    sharpe: 0.2, nTrials: 1.5, sharpeStd: 0.1, observations: 100,
  }), RangeError);
  assert.throws(() => deflatedSharpeRatio({
    sharpe: 0.2, nTrials: 10, sharpeStd: 0.1, observations: 1,
  }), RangeError);
});
