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
- **Market microstructure:** provider-neutral L2 snapshot normalization, bid/ask spread, top-of-book imbalance, microprice, near-mid depth and visible-book market-order sweep estimates.
- **Prediction-market research:** binary YES/NO contract price-implied probabilities, explicit-fee expected value and YES/NO midpoint complement monitoring.
- **EVM indexing foundations:** normalized JSON-RPC logs, bounded block-range planning, chain-scoped event IDs and checkpoint hash comparison for reorg recovery.
- **Chronological validation:** expanding-window walk-forward folds with an optional embargo gap.

## Architecture

```mermaid
flowchart TD
  A[Market data providers] --> B[Normalized market snapshots]
  B --> C[L2 microstructure analytics]
  C --> D[Strategy and risk checks]
  E[Prediction market YES/NO books] --> F[Binary pricing and fee-explicit EV]
  F --> D
  G[Historical observations] --> H[Walk-forward evaluation and calibration]
  D --> I[Backtest and paper portfolio]
  J[EVM JSON-RPC logs] --> K[Normalization and range planning]
  K --> L[Reorg checkpoint comparison]
  M[Market data] --> N[Deterministic features]
  N --> O[Structured AI analysis]
  O --> P[Validated forecast history]
```

## Market microstructure (crypto and prediction markets)

The new domain modules are provider-neutral: they accept a normalized L2 snapshot and do not make network calls or depend on an exchange SDK. The same calculations can be used for crypto spot/perpetual order books and prediction-market outcome-token books, provided each provider adapter preserves its native price and size units.

```js
import {
  analyzeOrderBook,
  estimateMarketOrder,
} from "./src/market-data/order-book.js";

const book = {
  bids: [{ price: 99.98, size: 10 }, { price: 99.97, size: 20 }],
  asks: [{ price: 100.02, size: 30 }, { price: 100.03, size: 40 }],
};

console.log(analyzeOrderBook(book, { topLevels: 5, depthBps: 50 }));
console.log(estimateMarketOrder(book, { side: "BUY", quantity: 25 }));
```

Analytics include quoted spread in basis points, size imbalance, size-weighted microprice, depth around mid and a visible-level sweep with partial-fill reporting. Sweep estimates are not execution guarantees: they exclude fees, hidden liquidity, latency and market impact.

## Binary prediction-market analytics

A binary share pays one unit of collateral if its outcome occurs and zero otherwise. Price is a raw price-implied probability before fees—not an objective probability.

```js
import {
  analyzeBinaryMarket,
  binaryContractExpectedValue,
} from "./src/prediction-markets/binary-contracts.js";

const market = analyzeBinaryMarket({ yesBook, noBook });
const edge = binaryContractExpectedValue({
  side: "YES",
  price: 0.60,
  estimatedYesProbability: 0.68,
  feePerShare: 0.01, // explicit collateral units; no venue fee is assumed
});
```

The expected value is per share. Fee assumptions must come from the relevant venue's current rules and be supplied explicitly. YES/NO midpoint complement deviation is a monitoring statistic, not proof of executable arbitrage.

## Probability scoring

Use binary forecast observations with probabilities between 0 and 1 and outcomes represented as `0`, `1`, `false` or `true`.

```js
import {
  brierScore,
  logLoss,
  calibrationBins,
  evaluateBinaryForecasts,
} from "./src/quantitative/probability-scoring.js";

const forecasts = [
  { probability: 0.80, outcome: true },
  { probability: 0.35, outcome: false },
  { probability: 0.60, outcome: true },
];

console.log(brierScore(forecasts));
console.log(logLoss(forecasts));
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
} from "./src/chain/evm-log-indexing.js";

const ranges = planEvmLogRanges({
  fromBlock: 20_000_000,
  toBlock: 20_001_250,
  maxBlockRange: 500,
});
const event = normalizeEvmLog({ chainId: 8453, log });
```

The normalized event ID is `chainId:transactionHash:logIndex`. The module does not fetch RPC data, decode protocol ABIs, persist checkpoints or perform database rollback.

## Quantitative validation

`generateWalkForwardFolds(observations, { initialTrainSize, testSize, stepSize, gap })` (implemented in `src/quantitative/walk-forward.js`) creates expanding-window chronological folds. Observations must be ordered oldest to newest. The optional `gap` embargoes observations between train and test windows; it is measured in observation indices, not elapsed time.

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
- The L2 analytics operate on complete snapshots, not incremental WebSocket deltas. A provider adapter must maintain sequence-correct books and detect gaps/resync.
- Prediction-market analytics are venue-neutral calculations only; no Polymarket/Kalshi API integration, market resolution verification or order submission is included yet.
- EVM indexing is currently a set of tested primitives, not a continuously running chain indexer.
- Live broker order placement is not implemented or enabled.

## Contributing

Issues and pull requests are welcome. Useful contributions include deterministic tests, point-in-time-safe evaluation, reproducible data ingestion, provider adapters, clear provenance and careful failure handling. Please avoid claims of predictive performance without reproducible out-of-sample evidence.

See [docs/architecture.md](docs/architecture.md) for module boundaries and data invariants.

## Disclaimer

For educational and engineering experimentation only. Nothing here is investment advice or a recommendation to buy, sell or hold any security. Historical tests and AI-generated analysis do not guarantee future results.


## Reproducible prediction-market evaluation

A public, offline-first evaluation path is available for resolved binary markets. It keeps historical market-implied prices separate from optional model forecasts and requires a resolution timestamp plus a resolution-source field. It reports Brier score, log loss and reliability bins for all snapshots and for the latest pre-resolution snapshot per market; the latter gives every market equal weight instead of allowing high-frequency markets to dominate.

Collect a bounded sample from Polymarket's public Gamma and CLOB read APIs (no API key or order endpoint is used):

```bash
npm run collect:polymarket-eval -- --max-markets 30 --page-size 50
```

Evaluate the saved JSONL file without network access:

```bash
npm run eval:polymarket -- --input benchmarks/data/polymarket-resolved-snapshots.jsonl --output benchmarks/data/evaluation-report.json
```

The collector is deliberately sequential, has bounded retries, records a SHA-256 dataset fingerprint and writes a manifest describing the API sources, collection parameters, included markets and skipped-market reasons. Only markets with an unambiguous binary final outcome, a non-empty resolution source, a valid close timestamp and pre-resolution YES-token history are included. The outcome source is carried into the report; it is not independently adjudicated by this project.

**Interpretation:** Polymarket historical YES-token price points are market-implied probability proxies, not necessarily midpoints or executable prices. Resolved-market samples can have survivorship and venue-selection bias. The report does not account for spreads, fees, liquidity or market impact and does not establish strategy profitability. A model forecast may be added as `modelProbability` to each row; it is compared against the market baseline on exactly the same snapshots and outcomes.

Collection requires outbound network access. Unit tests use fixed fixture inputs and never call a live market API or place orders. Keep collected data and reports local; they are excluded from version control.
