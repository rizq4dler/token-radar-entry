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

## The value model

The ranking comes from a Huber IRLS log-linear regression in natural-log market-cap space, fitted on live-token protocols by `fitHuberIRLS` with the core solver `fitHuberCore`. The features are log TVL, seven-day TVL growth, and protocol age; `impliedValue` applies the fitted coefficients and a leverage-adjusted 68% interval. `evaluateLeaveOneOut` compares the fit against OLS and fixed baselines and reports paired-bootstrap coefficient intervals.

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
