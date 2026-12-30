const HASH = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HEX_DATA = /^0x(?:[0-9a-fA-F]{2})*$/;

function blockNumber(value, name) {
  const parsed = typeof value === "string" && /^0x[0-9a-fA-F]+$/.test(value)
    ? Number.parseInt(value, 16) : value;
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer or hex quantity`);
  }
  return parsed;
}

function positiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive safe integer`);
  }
  return value;
}

/**
 * Normalize an EVM eth_getLogs entry without decoding protocol-specific ABI data.
 * The identity is chainId + transactionHash + logIndex; blockHash is retained
 * separately so consumers can detect a changed canonical chain after a reorg.
 */
export function normalizeEvmLog({ chainId, log } = {}) {
  positiveInteger(chainId, "chainId");
  if (!log || typeof log !== "object" || Array.isArray(log)) {
    throw new TypeError("log must be an RPC log object");
  }
  const address = log.address;
  const blockHash = log.blockHash;
  const transactionHash = log.transactionHash;
  if (typeof address !== "string" || !ADDRESS.test(address)) {
    throw new TypeError("log.address must be a 20-byte hex address");
  }
  if (typeof blockHash !== "string" || !HASH.test(blockHash)) {
    throw new TypeError("log.blockHash must be a 32-byte hex hash");
  }
  if (typeof transactionHash !== "string" || !HASH.test(transactionHash)) {
    throw new TypeError("log.transactionHash must be a 32-byte hex hash");
  }
  if (!Array.isArray(log.topics) || log.topics.some((topic) =>
    typeof topic !== "string" || !HASH.test(topic)
  )) {
    throw new TypeError("log.topics must be an array of 32-byte hex hashes");
  }
  if (typeof log.data !== "string" || !HEX_DATA.test(log.data)) {
    throw new TypeError("log.data must be even-length hex bytes");
  }
  const index = blockNumber(log.logIndex, "log.logIndex");
  const number = blockNumber(log.blockNumber, "log.blockNumber");
  if (typeof log.removed !== "undefined" && typeof log.removed !== "boolean") {
    throw new TypeError("log.removed must be boolean when present");
  }
  return {
    eventId: `${chainId}:${transactionHash.toLowerCase()}:${index}`,
    chainId,
    blockNumber: number,
    blockHash: blockHash.toLowerCase(),
    transactionHash: transactionHash.toLowerCase(),
    logIndex: index,
    address: address.toLowerCase(),
    topics: log.topics.map((topic) => topic.toLowerCase()),
    data: log.data.toLowerCase(),
    removed: log.removed === true,
  };
}

/** Split an inclusive eth_getLogs block interval into bounded RPC requests. */
export function planEvmLogRanges({ fromBlock, toBlock, maxBlockRange } = {}) {
  const start = blockNumber(fromBlock, "fromBlock");
  const end = blockNumber(toBlock, "toBlock");
  positiveInteger(maxBlockRange, "maxBlockRange");
  if (end < start) throw new RangeError("toBlock must be greater than or equal to fromBlock");
  const ranges = [];
  for (let from = start; from <= end;) {
    const to = Math.min(end, from + maxBlockRange - 1);
    ranges.push({ fromBlock: from, toBlock: to });
    from = to + 1;
  }
  return ranges;
}

/**
 * Compare persisted checkpoints (ascending by block) with canonical hashes.
 * Return the first block that must be replayed after the newest matching
 * checkpoint, or null when every supplied checkpoint still matches.
 *
 * Each canonical block number must occur at most once. Duplicate entries are
 * ambiguous provider data and must not silently overwrite a conflicting hash.
 */
export function findEvmReorgRollback({ checkpoints, canonicalBlockHashes } = {}) {
  if (!Array.isArray(checkpoints) || !Array.isArray(canonicalBlockHashes)) {
    throw new TypeError("checkpoints and canonicalBlockHashes must be arrays");
  }
  let previous = -1;
  const normalized = checkpoints.map((checkpoint, index) => {
    if (!checkpoint || typeof checkpoint !== "object") {
      throw new TypeError(`checkpoint ${index} must be an object`);
    }
    const number = blockNumber(checkpoint.blockNumber, `checkpoint ${index} blockNumber`);
    if (number <= previous) throw new RangeError("checkpoints must be strictly ascending by blockNumber");
    previous = number;
    if (typeof checkpoint.blockHash !== "string" || !HASH.test(checkpoint.blockHash)) {
      throw new TypeError(`checkpoint ${index} blockHash must be a 32-byte hex hash`);
    }
    return { blockNumber: number, blockHash: checkpoint.blockHash.toLowerCase() };
  });
  const canonical = new Map();
  for (const entry of canonicalBlockHashes) {
    if (!entry || typeof entry !== "object") throw new TypeError("canonical hash entries must be objects");
    const number = blockNumber(entry.blockNumber, "canonical blockNumber");
    if (typeof entry.blockHash !== "string" || !HASH.test(entry.blockHash)) {
      throw new TypeError("canonical blockHash must be a 32-byte hex hash");
    }
    if (canonical.has(number)) {
      throw new RangeError(`canonical blockNumber ${number} must not be duplicated`);
    }
    canonical.set(number, entry.blockHash.toLowerCase());
  }
  if (normalized.length === 0) return null;
  let newestMatching = null;
  for (const checkpoint of normalized) {
    if (canonical.get(checkpoint.blockNumber) === checkpoint.blockHash) {
      newestMatching = checkpoint.blockNumber;
    } else {
      break;
    }
  }
  if (newestMatching === normalized[normalized.length - 1].blockNumber) return null;
  return newestMatching === null ? normalized[0].blockNumber : newestMatching + 1;
}
