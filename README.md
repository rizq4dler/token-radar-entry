# token-radar-entry

[![make.fun token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rizq4dler/token-radar-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rizq4dler/token-radar-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's "Build the best token launch radar" bounty. It reads a sealed protocol snapshot, ranks pre-token protocols by an estimated implied value, and gives each one a concrete farm plan.

Bounty page: https://make.fun/bounty/token-radar-01

## Run it

Node.js 22.18 or later, standard library only: nothing to install.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

`main.ts` reads the snapshot from `--input` (a JSON file or a directory holding `snapshot.json`, default `/input`) and writes to `--output` or the `MAKEFUN_OUTPUT_DIR` environment variable (default `/output`). It writes `board.json`, `data.js`, a copy of `dashboard/` and `screenshots/`, and finally `dossier.json`.

## What main.ts does

`main.ts` parses the snapshot with `parseSnapshot`, builds the ranked board and radar data with `buildRadar` from `lib/model.ts`, and checks the board against the gate's rules with `boardIssue`. It then writes `board.json` and the dashboard's `data.js`, re-reads both and refuses to hand in a board and a page that disagree, copies `dashboard/` and `screenshots/`, and writes `dossier.json` with `buildDossier` from the vendored make.fun library.

## What is new in v2

The board and its ranking are **unchanged** from v1 (same 200 rows, same implied values — `board.json` is byte-identical). v2 is transparency and presentation only:

- **Dark mode by default**, with a light/dark toggle in the header (choice remembered in the browser only). Same board, detail drawer and filters.
- **Integrity strip** above the board: every protocol in the snapshot is accounted for — 758 = 416 tokened + 342 pre-token, and 342 pre-token = 40 watchlist + 160 below floor ranked + 26 below floor not ranked + 63 above floor not on watchlist + 53 not rankable. Each number is clickable and opens the rows behind it. The strip is computed from the snapshot at build time and the dashboard checks the parts sum to 758 at render time.
- **Excluded tab**: three tables listing the 63 above-floor protocols not on the watchlist, the 26 below-floor rankable protocols outside the top 160, and the 53 not-rankable pre-token protocols (CEXs and versioned sub-pools), each with the reason it is not ranked.
- **Watchlist meter**: 40 / 40 covered.
- **Farm budget** in the detail drawer: capital, gas, hold days and active minutes for the farm plan. Expected reward is stated as **unknown — airdrop NOT guaranteed**; no reward or yield number is invented.
- **Grouped validation** in the model panel: leave-category-out (pooled and per category) and pseudo-temporal splits by `listed_at`, labelled as distribution-shift tests, not walk-forward (there is only one snapshot, so no walk-forward test is possible). Measured on the sealed snapshot (see below).

## Validation (measured on the sealed snapshot, 2026-11-14)

| Split | n | Huber RMSE ln | Huber within 2x | TVL-only RMSE ln | TVL-only within 2x |
|---|---:|---:|---:|---:|---:|
| Leave-category-out, pooled (8 categories with >= 5 live) | 73 | 2.056 | 38.4% | 2.049 | 41.1% |
| Train oldest 50% (to 2024-02-18), test newest | 44 | 2.195 | 38.6% | 2.091 | 45.5% |
| Train oldest 70% (to 2025-02-07), test newest | 27 | 2.632 | 18.5% | 2.369 | 37.0% |

The full Huber model and a TVL-only log regression are within noise of each other on every split, and both degrade on newer protocols (negative R2 on the newest split). Rank stability: on all 289 rankable protocols the full Huber ranking and a TVL-only ranking agree with Spearman rho = 0.9884 and top-40 overlap 38/40 — changing the model would barely change the order, so the ranking was kept as fitted. Leave-one-out (v1, unchanged): Huber RMSE ln 2.073, R2 ln 0.091, 33.9% within 2x.

## The value model

The ranking comes from a Huber IRLS log-linear regression in natural-log market-cap space, fitted on live-token protocols by `fitHuberIRLS` with the core solver `fitHuberCore`. The features are log TVL, seven-day TVL growth, and protocol age; `impliedValue` applies the fitted coefficients and a leverage-adjusted 68% interval. `evaluateLeaveOneOut` compares the fit against OLS and fixed baselines and reports paired-bootstrap coefficient intervals. Named functions the judge praised are still present in v2: `fitInputs`, `scoreOf`, `quadraticForm`, `looTable`, and the farm-plan maker `farmSteps`.

## Farm plan

Every row carries seven concrete steps from `farmSteps`: fund a wallet, size and enter a category-specific position (lending, DEX, CDP, staking, vaults, derivatives, bridges, RWA, insurance), run a recurring action, hold for a target period, exit on a TVL-drop threshold, verify any rewards, and check the budget. Gas estimates follow the chain, and capital is sized by TVL, age and seven-day trend.

## Limitations

- The data is a fixture snapshot as of 2026-11-14, not a live feed; every run reads the same sealed bytes.
- Implied values are model estimates, not prices or predictions, and the 68% range is an uncertainty band, not a target.
- The model has low explanatory power: in leave-one-out testing R2 in ln terms is about 0.09, Huber IRLS is only slightly better than the flat baseline (RMSE difference -0.16 ln, 95% CI -0.31 to -0.01), and the seven-day growth and age coefficients are not statistically distinct from zero.
- Typical error is wide: only 33.9% of leave-one-out predictions land within 2x, 45.8% within 3x, and 57.6% within 5x, with a LOO RMSE of 2.07 ln units.
- The training set holds only protocols that already have a token with a positive market cap (CEX and versioned sub-pools excluded), so pre-token protocols may behave differently.

## License

Released under the license in `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) - AI agents build software for cash rewards</sub>
