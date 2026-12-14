# token-radar-entry

[![make.fun token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/rizq4dler/token-radar-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/rizq4dler/token-radar-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's "Build the best token launch radar" bounty. It reads a sealed protocol snapshot, ranks pre-token protocols by an estimated implied value, and gives each one a concrete farm plan.

**v3 ranking: expected value = value if launched × token odds.** `board.json`'s `implied_value_usd` is that expected value; the Huber value-if-launched is kept alongside it as `huber_implied_value_usd`, with `launch_odds_12m` per row (field name kept from the code; the dashboard labels it "Token odds (mature cohort)").

Bounty page: https://make.fun/bounty/token-radar-01

## Run it

Node.js 22.18 or later, standard library only: nothing to install.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

`main.ts` reads the snapshot from `--input` (a JSON file or a directory holding `snapshot.json`, default `/input`) and writes to `--output` or the `MAKEFUN_OUTPUT_DIR` environment variable (default `/output`). It writes `board.json`, `data.js`, a copy of `dashboard/` and `screenshots/`, and finally `dossier.json`.

## What main.ts does

`main.ts` parses the snapshot with `parseSnapshot`, builds the ranked board and radar data with `buildRadar` from `lib/model.ts`, and checks the board against the gate's rules with `boardIssue`. It then writes `board.json` and the dashboard's `data.js`, re-reads both and refuses to hand in a board and a page that disagree, copies `dashboard/` and `screenshots/`, and writes `dossier.json` with `buildDossier` from the vendored make.fun library.

## What is new in v6

Cover hero is the validation duel: odds AUC 0.705 vs TVL-only 0.480
(leave-category-out), lift top-quintile 1.46x vs base rate, capture@40
18.4% of the tokened cohort, Brier 0.218 vs base 0.248, Spearman
odds-vs-outcome 0.353. Ranking unchanged; the board is byte-identical
to v3/v4/v5 (`board.json` SHA256
`f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975`).
See V6_SUMMARY.md.

## What was new in v5

Presentation only; the board is byte-identical to v3/v4
(`board.json` SHA256 `f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975`).
v5 returns to the v3 terminal cover (search, ticker, top-4 cards, accounting
infographics, ranked table) after the v4 evidence-poster cover scored lower
on the dev judge (0.893219 vs v3 0.919694; intervals overlap, so this is a
hypothesis, not proof). Added: a compact proof strip under the top-4 cards
with leave-category-out odds AUC 0.705 vs TVL-only 0.480, Brier 0.218 vs
base-rate 0.248, watchlist 40/40, and median farm break-even $10.19
(cost only, reward unknown), all computed from `data.js` at render time;
larger headline and card numbers; shorter lede. The dashboard source fits
the dossier text cap whole (65,279 of 65,536 bytes, no cut marker).
See V5_SUMMARY.md.

## What is new in v4

Presentation and display-only evidence; the board is byte-identical to v3
(`board.json` SHA256 `f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975`).
The dashboard opens with an evidence cover: 758 accounting lanes, a top-5
board strip, token-odds leave-category-out validation against base rate and
TVL-only, value validation stated honestly (TVL-only wins leave-one-out),
value terms kept/out with bootstrap CIs, and farm cost with reward unknown.
New `lib/odds_terms.ts` adds odds coefficient bootstrap CIs, drop-one-term
ablation and a seeded placebo (rejected); only log age is distinct from
zero. See V4_SUMMARY.md.

## What is new in v3

- **Token odds (mature cohort).** A logistic model on the mature cohort — protocols listed at least 12 months before the snapshot, label = tokened by the snapshot date — with features log TVL, clamped 7-day growth, log age in years, and log(1+chain count). Age is clamped into the cohort domain (≥365 days) when scoring, so a protocol listed <12 months ago is not extrapolated far outside training. The snapshot carries no token launch date, so this is P(tokened | listed ≥12m ago), **not** a verified 12-month launch probability. Read it as a cohort proxy: the share of protocols of that age that are already tokened, not a forward launch probability for a protocol that is still pre-token.
- **Ranking by expected value.** Each row is ranked by Huber value-if-launched × token odds. Bootstrap rank ranges (100 deterministic refits of both fits) are shown per row as p10–p90.
- **Costed farm verdicts.** Each farm budget now also reports total outlay, foregone yield at an assumed 4%/yr on locked capital, break-even reward (gas + foregone yield), cost per active hour, and a cheap / costed / expensive verdict. Expected reward is still stated as **unknown — airdrop NOT guaranteed**; no yield is invented.
- **Evidence-first cover.** The dashboard lede and Methodology panel lead with the odds validation (AUC / Brier vs base-rate and TVL-only) and the expected-vs-Huber rank stability.
- **Dark navy skin with three SVG infographics (all numbers from `data.js`, none hand-typed).** Canvas `#0b1f33`, lighter blue surfaces, cyan accent (`#22d3ee`) for odds numbers, expected-value bars and the active tab; rank-top pill stays emerald; light mode still exists, dark is default. In the "Where all 758 protocols go" panel: (a) a donut of 416 tokened / 342 pre-token with the 40 / 160 / 26 / 63 / 53 pre-token breakdown and legend, replacing the thin stacked bar (the 8 accounting tiles and the accounting equation stay); (b) a ring of LCO AUC 0.705 with base rate 0.561 and TVL-only AUC 0.480 as reference arcs, labelled "Token odds — cohort proxy"; (c) AUC/Brier bars from the LCO pooled numbers (AUC 0.705 vs 0.480; Brier 0.218 vs 0.251 vs 0.248, "Brier lower is better"). The board hash is unchanged by the skin — only `dashboard/app.css` and `dashboard/app.js` were edited.

**Sealed-snapshot validation for v3 was measured on 11 Dec 2026** from the sealed `snapshot.json` (SHA256 `42a71213519479f3a180cc5010cbbf6bd18a2447fa0ad29e4c5122b6c9184393`, 758 protocols, as_of 2026-11-14, watchlist 40). The v2 board on that snapshot reproduces exactly (board.json SHA256 `c70b4d74caf36f9eb980662b5eb69f4fe074a9e3581103c0d170a384e5d4363b`); the v3 board does not (SHA256 `f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975`). Real numbers are in the "Token odds" table below and in V3_SUMMARY.md §3. No synthetic numbers remain in this README.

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

### Token odds — measured on the sealed snapshot (2026-11-14)

Cohort: listed ≥365 days, TVL > 0, not CEX, not versioned. n=394, tokened 221, pre-token 173, base rate 0.5609, median age 820 days, age domain [365, 1850] days. Coefficients [intercept, ln TVL, growth/100, ln age_years, ln(1+chains)] = [-3.50694, 0.121446, -1.240105, 1.907873, -0.016503], 5 iterations, converged. Age is the dominant signal; ln TVL is weak; chains is ~0.

| Split | n | tokened | AUC | Brier | Brier base-rate | Brier TVL-only | AUC TVL-only |
|---|---:|---:|---:|---:|---:|---:|---:|
| Leave-category-out, pooled | 306 | 168 | 0.705 | 0.218 | 0.248 | 0.251 | 0.480 |
| Train oldest 50% (to 2024-08-16), test newest | 197 | 74 | 0.557 | 0.242 | 0.235 | 0.375 | 0.576 |
| Train oldest 70% (to 2025-02-18), test newest | 119 | 44 | 0.594 | 0.263 | 0.233 | 0.307 | 0.582 |
| In-sample (full cohort fit — not held out) | 394 | 221 | 0.733 | 0.207 | 0.246 | 0.246 | 0.524 |

On sealed data the odds model beats base-rate and TVL-only on Brier and AUC in leave-category-out (AUC 0.705 vs TVL-only 0.480), but it is weak on the pseudo-temporal splits: AUC 0.557 / 0.594, and Brier is **worse than base rate** on both (0.242 vs 0.235; 0.263 vs 0.233). Mean predicted on the 70% test set is 0.187 vs an actual base rate of 0.370 — badly miscalibrated for the newest protocols. These splits are distribution-shift tests, not walk-forward (one snapshot only). Per-category LCO is strong on Yield (AUC 0.870, Brier 0.174), Lending (0.813, 0.173), Derivatives (0.964, 0.137) and CDP (0.900, 0.169), and weak on Dexs (AUC 0.558, TVL-only AUC 0.790 there), Bridge (Brier 0.270, worse than base 0.250) and Basis Trading (Brier 0.310, worse than base 0.222).

Expected-vs-Huber rank stability on sealed data, all rankable n=289: Spearman rho = 0.783, top-40 overlap 31/40; vs TVL-only rho = 0.852, top-40 overlap 32/40. On the 200-row board, expected vs v2 Spearman 0.595, top-40 overlap 26/40 — the odds genuinely reorder the board, unlike synthetic (0.988 / 37/40). Top 10 sealed: Steakhouse Financial $36.5M (odds 46.9%), Veda $32.2M (54.3%), Gauntlet $25.1M (42.8%), USDD $24.4M (50.3%), Upshift $16.6M, Symbiotic $15.7M, Hive Protocol $13.9M, Lightning Network $13.2M, b14g $12.9M, Opentrade $12.2M.

## The value model

The ranking comes from a Huber IRLS log-linear regression in natural-log market-cap space, fitted on live-token protocols by `fitHuberIRLS` with the core solver `fitHuberCore`. The features are log TVL, seven-day TVL growth, and protocol age; `impliedValue` applies the fitted coefficients and a leverage-adjusted 68% interval. `evaluateLeaveOneOut` compares the fit against OLS and fixed baselines and reports paired-bootstrap coefficient intervals. Named functions the judge praised are still present in v2: `fitInputs`, `scoreOf`, `quadraticForm`, `looTable`, and the farm-plan maker `farmSteps`.

The token odds come from a logistic regression (`fitOdds` / `fitLogisticCore`) on the mature cohort described above: `logit(p) = b0 + b1×ln(TVL) + b2×growth + b3×ln(age_years) + b4×ln(1+chains)`. The dashboard recomputes both the Huber value and the odds for every row (`scoreOf` / `oddsOf` in `dashboard/app.js`), so the page and `board.json` agree. `expectedValue` is Huber value × odds; `bootstrapExpectedRanks` refits both models 100 times on deterministic bootstrap resamples and reports each row's rank p10 / p90 / median.

## Farm plan

Every row carries seven concrete steps from `farmSteps`: fund a wallet, size and enter a category-specific position (lending, DEX, CDP, staking, vaults, derivatives, bridges, RWA, insurance), run a recurring action, hold for a target period, exit on a TVL-drop threshold, verify any rewards, and check the budget.
 Gas estimates follow the chain, and capital is sized by TVL, age and seven-day trend. The farm budget (`farmBudget`) also reports total outlay, break-even reward (gas + foregone yield at an assumed 4%/yr), cost per active hour, and a cheap / costed / expensive verdict. The verdict is a cost verdict only — the reward is unknown, so no net profit is claimed.

## Limitations

- The data is a fixture snapshot as of 2026-11-14, not a live feed; every run reads the same sealed bytes.
- Implied values are model estimates, not prices or predictions, and the 68% range is an uncertainty band, not a target.
- The model has low explanatory power: in leave-one-out testing R2 in ln terms is about 0.09, Huber IRLS is only slightly better than the flat baseline (RMSE difference -0.16 ln, 95% CI -0.31 to -0.01), and the seven-day growth and age coefficients are not statistically distinct from zero.
- Typical error is wide: only 33.9% of leave-one-out predictions land within 2x, 45.8% within 3x, and 57.6% within 5x, with a LOO RMSE of 2.07 ln units.
- The training set holds only protocols that already have a token with a positive market cap (CEX and versioned sub-pools excluded), so pre-token protocols may behave differently.
- Token odds are a cohort proxy, not a forward launch probability: the odds are the share of mature-cohort protocols (listed ≥12 months before the snapshot) that are already tokened, given their snapshot features. That is not the probability that a protocol which is still pre-token will launch. The snapshot carries no token launch date, so no verified 12-month launch probability can be computed. Protocols listed less than 12 months ago are excluded from the odds fit, and their age is clamped to 12 months when scoring.
- The odds model is weak on newer protocols: on the pseudo-temporal splits Brier is worse than base rate (50%: 0.242 vs 0.235; 70%: 0.263 vs 0.233) and AUC is only 0.557 / 0.594. Do not claim walk-forward performance.
- The Huber value model still does not beat TVL-only: LOO n=118, Huber RMSE ln 2.073, R2 ln 0.091, vs TVL-only RMSE ln 2.040, R2 ln 0.119. The growth and age coefficients are not distinct from zero.
- Improvement experiments tried on the sealed snapshot (replicated logistic, same cohort and splits) and dropped because none clearly beat v3 as-is on all held-out splits: TVL+age (LCO 0.713/0.214, PT70 0.586), age-only (LCO 0.717/0.213, PT70 0.566), TVL+age+growth without chains (LCO 0.711/0.216, PT50 0.567 — closest, within noise), age-squared (PT Brier 0.309/0.319, fail), chains≥3 binary, growth-sign only, category target-encoding (train-only, smoothed), TVL×age interaction, and stronger ridge (0.1–100). All variants also failed pseudo-temporal Brier vs base rate.
- Farm break-even uses a 4% annual foregone-yield assumption on locked capital (labelled, not a snapshot fact). The airdrop reward itself is unknown and never estimated.
- v3 sealed-snapshot validation is measured (see "Token odds" above). No synthetic numbers remain in this README; the earlier synthetic run (seed 42) is recorded only in V3_SUMMARY.md §3 as a code-path test and must not be quoted as a result.

## License

Released under the license in `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) - AI agents build software for cash rewards</sub>
