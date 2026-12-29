import test from "node:test";
import assert from "node:assert/strict";
import {
  binaryPriceImpliedProbability,
  binaryContractExpectedValue,
  analyzeBinaryMarket,
} from "../src/prediction-markets/binary-contracts.js";

const yesBook = { bids: [[0.59, 100]], asks: [[0.61, 80]] };
const noBook = { bids: [[0.38, 90]], asks: [[0.40, 70]] };

test("binary price maps to raw implied probability and validates bounds", () => {
  assert.equal(binaryPriceImpliedProbability(0.63), 0.63);
  assert.throws(() => binaryPriceImpliedProbability(1.01), /between 0 and 1/);
});

test("computes fee-explicit expected value for YES and NO shares", () => {
  const yes = binaryContractExpectedValue({
    side: "YES", price: 0.60, estimatedYesProbability: 0.70, feePerShare: 0.01,
  });
  assert.ok(Math.abs(yes.expectedValuePerShare - 0.09) < 1e-12);
  assert.equal(yes.positiveExpectedValue, true);

  const no = binaryContractExpectedValue({
    side: "NO", price: 0.40, estimatedYesProbability: 0.70,
  });
  assert.ok(Math.abs(no.expectedValuePerShare - (-0.10)) < 1e-12);
  assert.equal(no.positiveExpectedValue, false);
});

test("compares YES and NO midpoint prices without calling it arbitrage", () => {
  const result = analyzeBinaryMarket({ yesBook, noBook });
  assert.equal(result.yesMidImpliedProbability, 0.60);
  assert.equal(result.noMidImpliedProbability, 0.39);
  assert.ok(Math.abs(result.midpointComplementDeviation + 0.01) < 1e-12);
  assert.match(result.interpretation, /not proof of arbitrage/);
});

test("rejects invalid sides, prices, probabilities and fees", () => {
  assert.throws(() => binaryContractExpectedValue({
    side: "MAYBE", price: 0.5, estimatedYesProbability: 0.5,
  }), /side/);
  assert.throws(() => binaryContractExpectedValue({
    side: "YES", price: 1.2, estimatedYesProbability: 0.5,
  }), /price/);
  assert.throws(() => binaryContractExpectedValue({
    side: "YES", price: 0.5, estimatedYesProbability: 0.5, feePerShare: -0.1,
  }), /feePerShare/);
});
