# GenAI Trading Engine

[![Node.js CI](https://github.com/sarthakpande108/genai-trading-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/sarthakpande108/genai-trading-engine/actions/workflows/ci.yml)

An AI-assisted **market research and paper-trading engine** built with Node.js. It combines deterministic quantitative calculations, structured LLM-assisted analysis, historical forecast evaluation and risk-aware paper portfolio accounting.

The project is evolving toward prediction-market research and crypto/on-chain data infrastructure. The current EVM module provides tested indexing primitives—not a production indexer or a live trading system.

> **Safety:** Research and paper trading only. No live broker order placement is implemented or enabled. Forecasts are not investment advice and do not establish profitability.

## What you can explore

- **Quantitative research:** deterministic SMA, EMA, RSI, ATR, price-change, range and volume features.
- **AI-assisted analysis:** structured Gemini output with schema, direction, probability and price-level validation. The model interprets supplied evidence; it does not replace deterministic calculations.
- **Forecast history:** PostgreSQL-backed forecasts and 1-, 3- and 5-session outcome evaluation.
- **Probability evaluation:** Brier score, log loss and equal-width reliability bins for binary forecasts.
- **Backtesting and paper portfolio:** deterministic SMA-crossover backtests, cash constraints, costs, position sizing, risk checks, orders, fills, positions, fees and P&L snapshots.
- **EVM indexing foundations:** normalized JSON-RPC logs, bounded block-range planning, chain-scoped event IDs and checkpoint hash comparison for reorg recovery.
- **Chronological validation:** expanding-window walk-forward folds with an optional embargo gap.

## Architecture

```mermaid
flowchart TD
  A[Market data] --> B[Validation and deterministic features]
  B --> C[Structured AI analysis]
  C --> D[Validated forecast]
  D --> E[Forecast history and outcome evaluation]
  F[Strategy rules] --> G[Backtest and risk checks]
  G --> H[Paper portfolio]
  I[Binary forecast observations] --> J[Brier / log loss / calibration]
  K[EVM JSON-RPC logs] --> L[Normalization and range planning]
  L --> M[Reorg checkpoint comparison]
```

## Probability scoring

Use binary forecast observations with probabilities between 0 and 1 and outcomes represented as `0`, `1`, `false` or `true`.

```js
import {
  brierScore,
  logLoss,
  calibrationBins,
  evaluateBinaryForecasts,
} from "./probability-scoring.js";

const forecasts = [
  { probability: 0.80, outcome: true },
  { probability: 0.35, outcome: false },
  { probability: 0.60, outcome: true },
];

console.log(brierScore(forecasts));             // lower is better
console.log(logLoss(forecasts));                // lower is better
console.log(calibrationBins(forecasts, { nBins: 5 }));
console.log(evaluateBinaryForecasts(forecasts));
```

Log loss clips probabilities only for numerical stability. Empty calibration bins retain null averages, so missing coverage is not confused with a zero observed event rate. Calibration quality should be assessed on sufficiently large, chronological out-of-sample samples.

## EVM log indexing primitives

The current module is provider- and database-independent. It is designed as a correctness layer for a future narrow EVM protocol indexer.

```js
import {
  normalizeEvmLog,
  planEvmLogRanges,
  findEvmReorgRollback,
} from "./evm-log-indexing.js";

const ranges = planEvmLogRanges({
  fromBlock: 20_000_000,
  toBlock: 20_001_250,
  maxBlockRange: 500,
});

// Normalize one eth_getLogs result with its chain ID.
const event = normalizeEvmLog({ chainId: 8453, log });

// Compare stored checkpoints with canonical block hashes.
// A number means replay from that block; null means no mismatch.
const replayFrom = findEvmReorgRollback({
  checkpoints: [
    { blockNumber: 100, blockHash: "0x..." },
    { blockNumber: 101, blockHash: "0x..." },
  ],
  canonicalBlockHashes: [
    { blockNumber: 100, blockHash: "0x..." },
    { blockNumber: 101, blockHash: "0x..." },
  ],
});
```

The normalized event ID is `chainId:transactionHash:logIndex`. Block hashes are retained separately for canonical-chain comparison. The module does not fetch RPC data, decode protocol ABIs, persist checkpoints or perform database rollback. Those responsibilities belong in a future provider/storage adapter with deterministic replay tests.

## Quantitative validation

`generateWalkForwardFolds(observations, { initialTrainSize, testSize, stepSize, gap })` creates expanding-window chronological folds. Observations must be ordered oldest to newest. The optional `gap` embargoes observations between train and test windows; it is measured in observation indices, not elapsed time.

`autocorrelationAdjustedSharpeTStat(returns, { maxLag })` provides a Lo-style Bartlett-weighted Sharpe t-statistic for equally spaced simple returns. It is a diagnostic—not a corrected PSR/DSR probability or a substitute for out-of-sample evaluation.

Avoid look-ahead leakage: build features point-in-time, keep test outcomes out of model/strategy tuning, and compare against simple baselines. Report sample size and uncertainty alongside performance metrics.

## Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20+ |
| API / deployment | Vercel Functions |
| LLM analysis | Gemini |
| Market data | Angel One SmartAPI |
| Persistence | Neon PostgreSQL |
| Quantitative logic | Deterministic JavaScript |
| Testing | Node.js test runner and GitHub Actions |

## Local setup

1. Install Node.js 20 or later.
2. Copy `.env.example` to `.env` and configure credentials locally.
3. Install dependencies and run tests:

```bash
npm ci
npm test
npm run db:migrate
```

The project does not load `.env` automatically. Never commit credentials. If a credential has ever been committed, revoke or rotate it with the provider; deleting the file does not remove it from Git history.

## Environment variables

```dotenv
DATABASE_URL=                 # Neon pooled URL for app traffic
DATABASE_URL_UNPOOLED=        # Neon direct URL for migrations
ANGEL_API_KEY=
ANGEL_CLIENT_CODE=
ANGEL_MPIN=
ANGEL_TOTP_SECRET=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash
DEMO_API_KEY=                 # long random value for the Vercel demo
NEWSAPI_KEY=                  # optional
PG_POOL_MAX=5
```

## Validation and limitations

- AI-generated directional probabilities are not calibrated by default.
- Use chronological walk-forward evaluation and hold out final test data.
- Market-data freshness uses an NSE weekday/session approximation, not an official exchange holiday calendar.
- Backtests simplify fills, taxes, slippage, market impact and corporate actions.
- Gemini and hosting quotas can limit demo availability; there is no paid fallback or automatic model switching.
- EVM indexing is currently a set of tested primitives, not a continuously running chain indexer.
- Live broker order placement is not implemented or enabled.

## Contributing

Issues and pull requests are welcome. Useful contributions include deterministic tests, point-in-time-safe evaluation, reproducible data ingestion, provider adapters, clear provenance and careful failure handling. Please avoid claims of predictive performance without reproducible out-of-sample evidence.

## Disclaimer

For educational and engineering experimentation only. Nothing here is investment advice or a recommendation to buy, sell or hold any security. Historical tests and AI-generated analysis do not guarantee future results.
