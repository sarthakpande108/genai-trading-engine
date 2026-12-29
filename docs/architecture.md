# Architecture

This repository is organized by domain for new and actively maintained modules.
The original root-level files remain as compatibility entry points because
existing Vercel functions, tests and consumers import those paths. They delegate
to the canonical implementations under `src/`.

```text
api/                         Vercel HTTP entry points
src/
  chain/
    evm-log-indexing.js      EVM log normalization, range planning and reorg checks
  market-data/
    order-book.js            Provider-neutral L2 snapshot analytics
  prediction-markets/
    binary-contracts.js      Binary YES/NO contract analytics
  quantitative/
    probability-scoring.js   Brier score, log loss and reliability bins
    walk-forward.js          Chronological expanding-window splits
docs/
  architecture.md
migrations/                  Versioned PostgreSQL schema changes
scripts/                     Database and live-validation utilities
test/                        Node test-runner suites
public/                      Browser application
api/                         Vercel serverless routes
*.js                         Backward-compatible legacy entry points
```

## Import and compatibility policy

- New domain code belongs under `src/<domain>/`.
- Root-level legacy modules are retained as thin re-export facades. Do not add
  new implementation logic to those facades.
- Existing import paths remain supported during the migration.
- `index.js` is the package-level public API. Export stable functions there;
  avoid exposing internal helpers.

## Data flow and boundaries

1. Provider adapters fetch or receive external market data.
2. Adapters normalize timestamps, numeric units, symbols/token IDs and source
   metadata before domain analytics consume the data.
3. Domain modules are deterministic and side-effect-free where possible.
4. Strategy and portfolio modules consume analytics only after explicit
   freshness, liquidity and risk checks.
5. Persistence records source, observed time, received time and schema version.

## Market-data invariants

- An L2 snapshot is distinct from a stream of incremental updates. Do not pass
  deltas into snapshot analytics without applying them to a maintained book.
- Bid levels are sorted descending; ask levels ascending.
- Market-order sweep estimates consume visible levels only and are not fill
  guarantees. They exclude fees, hidden liquidity, latency and market impact.
- Provider-native price and quantity units must be retained and documented.
- Stale or incomplete books must be rejected by provider adapters.

## Prediction-market invariants

- A binary share pays one unit of collateral on a win and zero on a loss.
- A token price is a raw price-implied probability before fees, not an objective
  probability or guaranteed fair value.
- YES and NO books may have spreads and independent liquidity. Midpoint
  complement deviation is a diagnostic, not executable arbitrage.
- Fee assumptions must be explicit inputs; do not hard-code venue fee schedules.
- Store market resolution source, rules, timestamp and dispute process before
  using outcomes as labels for model evaluation.

## EVM indexing invariants

- Event identity is chain-scoped: chain ID, transaction hash and log index.
- Block hash is retained separately to detect canonical-chain changes.
- Block-range planning is inclusive and bounded.
- The current module does not fetch RPC data, decode protocol ABIs, persist
  checkpoints or execute database rollback.

## Research and risk principles

- Keep features point-in-time and validation chronological.
- Evaluate probabilities with proper scoring rules and reliability diagnostics.
- Report sample size, data coverage, fees, slippage and uncertainty.
- Do not infer profitability from in-sample metrics or a single backtest.
- Paper execution remains the default. Live broker execution requires separate
  review and explicit provider-specific controls.

## Quantitative reference

Conceptual cross-checks use
[`51bodila/quant-trading-math`](https://github.com/51bodila/quant-trading-math),
particularly probability, portfolio risk and microstructure topics. Implementations
in this repository are independent JavaScript code.
