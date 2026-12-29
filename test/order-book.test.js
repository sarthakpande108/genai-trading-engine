import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeOrderBook, analyzeOrderBook, estimateMarketOrder,
} from "../src/market-data/order-book.js";

const book = {
  bids: [{ price: 99.98, size: 10 }, { price: 99.97, size: 20 }],
  asks: [{ price: 100.02, size: 30 }, { price: 100.03, size: 40 }],
};

test("normalizes tuple/object levels and sorts each side", () => {
  const result = normalizeOrderBook({
    bids: [[99, 2], [100, 1]],
    asks: [{ price: 102, size: 4 }, { price: 101, size: 3 }],
  });
  assert.deepEqual(result.bids.map((x) => x.price), [100, 99]);
  assert.deepEqual(result.asks.map((x) => x.price), [101, 102]);
});

test("calculates spread, imbalance and microprice using documented formulas", () => {
  const result = analyzeOrderBook(book, { topLevels: 1, depthBps: 5 });
  assert.equal(result.midPrice, 100);
  assert.ok(Math.abs(result.spreadBps - 4) < 1e-10);
  assert.equal(result.orderBookImbalance, 0.25);
  assert.ok(Math.abs(result.microprice - 99.99) < 1e-10);
  assert.equal(result.depth.bidSize, 10);
  assert.equal(result.depth.askSize, 30);
});

test("estimates a buy sweep across levels and reports partial fills", () => {
  const result = estimateMarketOrder(book, { side: "BUY", quantity: 50 });
  assert.equal(result.filledQuantity, 50);
  assert.equal(result.unfilledQuantity, 0);
  assert.equal(result.complete, true);
  assert.ok(Math.abs(result.notional - (30 * 100.02 + 20 * 100.03)) < 1e-9);
  assert.ok(result.slippageBps > 0);

  const partial = estimateMarketOrder(book, { side: "SELL", quantity: 40 });
  assert.equal(partial.filledQuantity, 30);
  assert.equal(partial.unfilledQuantity, 10);
  assert.equal(partial.complete, false);
});

test("rejects malformed, empty and crossed books and invalid options", () => {
  assert.throws(() => normalizeOrderBook({ bids: [], asks: book.asks }), /non-empty/);
  assert.throws(() => normalizeOrderBook({
    bids: [[101, 1]], asks: [[100, 1]],
  }), /crossed/);
  assert.throws(() => analyzeOrderBook(book, { topLevels: 0 }), /topLevels/);
  assert.throws(() => estimateMarketOrder(book, { side: "HOLD", quantity: 1 }), /side/);
  assert.throws(() => estimateMarketOrder(book, { side: "BUY", quantity: 0 }), /quantity/);
});
