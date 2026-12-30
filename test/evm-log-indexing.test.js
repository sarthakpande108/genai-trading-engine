import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEvmLog, planEvmLogRanges, findEvmReorgRollback,
} from "../evm-log-indexing.js";

const hash = (digit) => `0x${digit.repeat(64)}`;
const address = `0x${"a".repeat(40)}`;

test("normalizes RPC log identity across hex quantities and casing", () => {
  const event = normalizeEvmLog({
    chainId: 8453,
    log: {
      address: address.toUpperCase().replace("0X", "0x"),
      blockNumber: "0x10",
      blockHash: hash("B"),
      transactionHash: hash("C"),
      logIndex: "0x2",
      topics: [hash("D")],
      data: "0x00ff",
    },
  });
  assert.equal(event.eventId, `8453:${hash("c")}:2`);
  assert.equal(event.blockNumber, 16);
  assert.equal(event.address, address);
  assert.equal(event.removed, false);
});

test("keeps removed logs as explicit reorg tombstones", () => {
  const event = normalizeEvmLog({
    chainId: 1,
    log: {
      address, blockNumber: 1, blockHash: hash("a"),
      transactionHash: hash("b"), logIndex: 0, topics: [], data: "0x", removed: true,
    },
  });
  assert.equal(event.removed, true);
});

test("rejects malformed identities and log payloads", () => {
  const valid = {
    address, blockNumber: 1, blockHash: hash("a"),
    transactionHash: hash("b"), logIndex: 0, topics: [], data: "0x",
  };
  assert.throws(() => normalizeEvmLog({ chainId: 0, log: valid }), /chainId/);
  assert.throws(() => normalizeEvmLog({ chainId: 1, log: { ...valid, blockHash: "0x12" } }), /blockHash/);
  assert.throws(() => normalizeEvmLog({ chainId: 1, log: { ...valid, data: "0x0" } }), /data/);
  assert.throws(() => normalizeEvmLog({ chainId: 1, log: { ...valid, topics: ["0x12"] } }), /topics/);
});

test("plans inclusive bounded ranges without gaps or overlap", () => {
  assert.deepEqual(planEvmLogRanges({
    fromBlock: 100, toBlock: 110, maxBlockRange: 4,
  }), [
    { fromBlock: 100, toBlock: 103 },
    { fromBlock: 104, toBlock: 107 },
    { fromBlock: 108, toBlock: 110 },
  ]);
  assert.deepEqual(planEvmLogRanges({
    fromBlock: "0x5", toBlock: "0x5", maxBlockRange: 1,
  }), [{ fromBlock: 5, toBlock: 5 }]);
});

test("rejects invalid or reversed block ranges", () => {
  assert.throws(() => planEvmLogRanges({ fromBlock: 9, toBlock: 8, maxBlockRange: 2 }), /greater than/);
  assert.throws(() => planEvmLogRanges({ fromBlock: 0, toBlock: 1, maxBlockRange: 0 }), /maxBlockRange/);
});

test("detects a reorg and rewinds to the first block after the common ancestor", () => {
  assert.equal(findEvmReorgRollback({
    checkpoints: [
      { blockNumber: 10, blockHash: hash("a") },
      { blockNumber: 11, blockHash: hash("b") },
      { blockNumber: 12, blockHash: hash("c") },
    ],
    canonicalBlockHashes: [
      { blockNumber: 10, blockHash: hash("a") },
      { blockNumber: 11, blockHash: hash("b") },
      { blockNumber: 12, blockHash: hash("d") },
    ],
  }), 12);
});

test("rewinds from the earliest checkpoint when the first stored block changed", () => {
  assert.equal(findEvmReorgRollback({
    checkpoints: [
      { blockNumber: 10, blockHash: hash("a") },
      { blockNumber: 11, blockHash: hash("b") },
    ],
    canonicalBlockHashes: [{ blockNumber: 10, blockHash: hash("f") }],
  }), 10);
});

test("rejects duplicate canonical block numbers instead of hiding a reorg", () => {
  const checkpoints = [
    { blockNumber: 10, blockHash: hash("a") },
    { blockNumber: 11, blockHash: hash("b") },
  ];
  assert.throws(() => findEvmReorgRollback({
    checkpoints,
    canonicalBlockHashes: [
      { blockNumber: 10, blockHash: hash("f") },
      { blockNumber: 10, blockHash: hash("a") },
      { blockNumber: 11, blockHash: hash("b") },
    ],
  }), /canonical blockNumber 10 must not be duplicated/);
  assert.throws(() => findEvmReorgRollback({
    checkpoints,
    canonicalBlockHashes: [
      { blockNumber: 10, blockHash: hash("a") },
      { blockNumber: 10, blockHash: hash("a") },
    ],
  }), /canonical blockNumber 10 must not be duplicated/);
});

test("returns null when all checkpoints match and validates checkpoint ordering", () => {
  const checkpoints = [
    { blockNumber: 10, blockHash: hash("a") },
    { blockNumber: 11, blockHash: hash("b") },
  ];
  assert.equal(findEvmReorgRollback({
    checkpoints,
    canonicalBlockHashes: checkpoints,
  }), null);
  assert.throws(() => findEvmReorgRollback({
    checkpoints: [checkpoints[1], checkpoints[0]],
    canonicalBlockHashes: [],
  }), /strictly ascending/);
});
