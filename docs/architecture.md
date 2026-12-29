# Architecture and domain boundaries

The repository is being extended incrementally. Existing root-level modules remain
in place to preserve current imports and deployment behavior. New domain modules
live under `src/`; avoid moving legacy files until all consumers and deployment
entry points have been migrated with compatibility tests.

## Current boundaries

```text
api/                         Vercel HTTP entry points
src/
  market-data/
    order-book.js            Provider-neutral L2 snapshot analytics
  prediction-markets/
    binary-contracts.js      Binary YES/NO pricing and fee-explicit EV
test/                        Node test-runner suites
migrations/                  PostgreSQL schema migrations
scripts/                     Local validation and database tooling
public/                      Browser application
*.js                         Existing application and quant modules
```

## Data flow

1. Provider adapters fetch or receive market data. They should not contain
   pricing formulas or strategy decisions.
2. Normalize timestamps, numeric units, symbols/token IDs and source metadata
   at the ingestion boundary.
3. Domain analytics consume normalized snapshots and return deterministic,
   side-effect-free results.
4. Strategy and portfolio modules consume analytics only after explicit
   freshness, liquidity and risk checks.
5. Persistence records source, observed time, received time and schema version.

## Market-data invariants

- An L2 snapshot is distinct from a stream of incremental updates. Do not pass
  deltas into snapshot analytics without first applying them to a maintained book.
- Bid levels are sorted descending; ask levels ascending.
- Market-order sweep estimates consume visible levels only and are not fill
  guarantees. They exclude fees, hidden liquidity, latency and market impact.
- Provider-native price and quantity units must be retained and documented.
  Prediction-market prices are often in [0, 1]; crypto prices are not.
- Stale or incomplete books must be rejected by a future provider adapter rather
  than silently treated as current.

## Prediction-market invariants

- A binary share pays one unit of collateral on a win and zero on a loss.
- A token price is a raw price-implied probability before fees, not an objective
  probability or guaranteed fair value.
- YES and NO books may have spreads and independent liquidity. A midpoint
  complement deviation is a diagnostic, not executable arbitrage.
- Fee assumptions must be explicit inputs. Do not hard-code a venue fee schedule.
- Market resolution source, rules, timestamp and dispute process must be stored
  before using a market as a labeled outcome for model evaluation.

## Research and risk principles

- Keep features point-in-time and validation chronological.
- Evaluate probabilities with proper scoring rules and reliability diagnostics.
- Report sample size, data coverage, fees, slippage and uncertainty.
- Do not infer profitability from in-sample metrics or a single backtest.
- Paper execution remains the default; live broker execution requires a
  separately reviewed, explicit opt-in and provider-specific controls.

## Quant reference

The quantitative concepts are cross-checked against
[`51bodila/quant-trading-math`](https://github.com/51bodila/quant-trading-math),
particularly Level 1 (probability), Level 5 (time series), Level 8 (portfolio
risk) and Level 9 (microstructure and execution). The implementation here is
independent JavaScript code; no source files are copied from that project.
