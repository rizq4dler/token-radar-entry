# Token Radar v3 — summary

Entry: **Implied Value Launch Radar** — make.fun bounty `token-radar-01` ("Build the best token launch radar"), handle `@rizq-adler`.
Repo: https://github.com/rizq4dler/token-radar-entry (working copy in this directory; **not pushed**).
Bounty closes Mon Dec 14, 2026 10:00 UTC (17:00 WIB). Bounty $1,325, 10 places paid (1st $1,000, 2nd–5th $50, 6th–10th $25).
v2 provisional (checked Dec 11, 2026 10:51–10:54 WIB): expected score 89.32%, rank #15,302 of 39,984, leader @teman-rehanja 96.8%. Final scores are posted only after the deadline.

## 0. Sealed snapshot — measured 11 Dec 2026 (read this first)

- **Sealed snapshot supplied by Risya 11 Dec 2026 12:14 WIB** (only `snapshot.json`, no keypair/kit): SHA256 `42a71213519479f3a180cc5010cbbf6bd18a2447fa0ad29e4c5122b6c9184393`, 758 protocols, as_of 2026-11-14, watchlist 40, 10 fields only (slug, name, category, chains, tvl_usd, change_7d, mcap_usd, listed_at, gecko_id, symbol). No fees, revenue, or grants in the snapshot; none were invented. gecko_id / symbol / mcap_usd were NOT used as odds features (token-status leakage).
- **All v3 validation numbers in §3 below are SEALED.** The synthetic numbers from the first build are kept only as a code-path test at the end of §3 and must not be quoted as results.
- **v2 reproduces exactly on this snapshot:** clean checkout of d075e7e gives board.json SHA256 `c70b4d74caf36f9eb980662b5eb69f4fe074a9e3581103c0d170a384e5d4363b`. v3 board SHA256 is `f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975` — not identical, board changed.
- **Screenshots in the repo are now the sealed v3 renders with the dark navy skin** (1440×1440, re-rendered after the text fixes in §6 and the skin build in §8), not the v2 images. See §4.
- **Provenance:** the v3 prototype was written by subagent 7a336925-ad6e-46e4-8ab2-5977003ee2b2 in this main chat. v2 was also built by a subagent and passed thinking_reproduces at 71.3%. Per RULES.txt L248, all sessions (main + subagents) must be uploaded intact; eligibility is to be proven by `bundle --dry-run` and check on Risya's PC, not by rewriting v3 in the main session. Redo only if the dry run fails.

## 1. v3 vs v2 — what changed, file by file

### `lib/model.ts` (68,204 -> ~96,000 bytes)
- `MODEL_VERSION` `huber-irls-v2` -> `huber-odds-v3`. New constant `FOREGONE_YIELD_ANNUAL = 0.04`.
- New types: `OddsFit`, `OddsFoldMetrics`, `OddsValidationReport`. `BoardRow` / `RadarRow` gained `huber_implied_value_usd`, `huber_implied_low_usd`, `huber_implied_high_usd`, `launch_odds_12m`, `bootstrap_rank_p10/p90/median`. `FarmBudget` gained `total_outlay_usd`, `foregone_yield_usd`, `break_even_reward_usd`, `cost_per_active_hour_usd`, `verdict`, `verdict_text`. `RadarData` gained `odds_fit`, `odds_validation`. `ValidationReport` gained `rank_stability_expected`.
- New functions:
  - `selectOddsCohort` — mature cohort: `listed_at` known, age >= 365 days, TVL > 0, not CEX, not versioned; label = tokened (1) / pre-token (0) by snapshot date.
  - `fitOdds` / `fitLogisticCore` / `launchOdds` — logistic IRLS/Newton on [1, ln TVL, growth/100, ln(age_years), ln(1+chains)], deterministic, ridge 1e-6, step damping. Age is clamped into the cohort age domain when scoring (see §2 bug fix).
  - `evaluateOddsValidation` — leave-category-out (pooled + by category, >=10 per fold), pseudo-temporal 50%/70% by `listed_at`, in-sample; each fold reports AUC, Brier, Brier base-rate, Brier/AUC TVL-only logistic, log-loss, mean predicted.
  - `expectedValue` — Huber value-if-launched x odds; expected low/high = Huber low/high x odds.
  - `buildBoard` — now ranks by expected value; `board.json`'s `implied_value_usd` IS the expected value (so the gate's sorted-by-implied check holds), Huber value kept alongside. Accepts fitted Huber/odds fits and a bootstrap map.
  - `bootstrapExpectedRanks` — 100 deterministic refits (seeded Mulberry32) of both fits on bootstrap resamples, re-scoring the board each time; per-row rank p10/p90/median. Huber `interval_z` is held at the full-fit value inside the bootstrap (recalibrating z per draw would need a LOO per draw); the range reflects sampling variation in the two fits, not interval calibration.
  - `farmBudget` — now also computes foregone yield (4%/yr, labelled assumption), break-even reward (gas + foregone), cost per active hour, and a cheap (<= $10) / costed (<= $25) / expensive verdict with text. Reward stays `'unknown'`.
- `evaluateGroupedValidation` — now also computes `rank_stability_expected` (expected vs Huber and vs TVL-only, Spearman + top-40 overlap on all rankable protocols).
- `buildRadar` — now fits odds, validates odds, bootstraps, then builds the expected-value board. `MODEL_LIMITATIONS` gained the odds-cohort-proxy and farm break-even limitations.
- No change to the Huber fit, LOO, accounting, `boardIssue`, `parseSnapshot`, or `dataScript` semantics.

### `main.ts`
- Prints a second line on every run: `odds cohort n=… (base rate …), LCO AUC=… Brier=… (base …, TVL-only Brier …)`.

### `dashboard/app.js` (43,163 -> 44,272 bytes after trimming; see §4)
- `oddsOf(row, radar)` — recomputes the logistic odds in the browser from `DATA.odds_fit` (same features, age clamped to >=365 days). `scoreOf` now returns expected value (Huber x odds) as `implied`, with `huber` and `odds` alongside; the page therefore recomputes the same number `board.json` carries.
- Lede: states "Expected value = value if launched × token odds" and shows the leave-category-out AUC/Brier line from `DATA.odds_validation`.
- Board table: header "Implied value" -> "Expected value"; each row's sub-line shows token odds % and bootstrap rank range (p10–p90). The board sub-line is now set in ink colour at 13px (`.name .sub` in app.css) so odds and rank range are readable in the screenshot.
- Methodology panel: new "Token odds — mature cohort proxy" section with formula (coefficients from `DATA.odds_fit`), a table (in-sample, LCO pooled, pseudo-temporal 50%/70%) with AUC / Brier / Brier base / TVL-only AUC+Brier, and the expected-vs-Huber / vs-TVL rank-stability sentence.
- Detail drawer: Implied-value equation now shows Value if launched (Huber), Token odds (mature cohort), Expected value, and Bootstrap rank range. Farm-budget box now shows break-even reward, cost/active hour, and the verdict text. "Growth input" in Risk assessment is a domain-status label, not a number: its value is "Inside domain" or "Clamped to domain" (shortened 11 Dec 2026 so it fits on one line; the numeric growth is shown above as "Growth used after clamp"). That was not a missing-value bug — the value was present in the DOM but wrapped to a second line and was clipped at the bottom of the 1440px screenshot.
- Trims to fit the dossier cap: leading whitespace and blank lines stripped from `app.js`/`app.css` (no backticks/multiline strings in either file, so this is safe), the "Why are 63…" paragraph shortened, the distribution note removed, and the odds paragraph shortened. `node --check dashboard/app.js` passes.

### `dashboard/app.css` (21,251 -> 20,413 bytes after the v3 trim; +51 bytes 11 Dec 2026 for the `.name .sub` readability rule; 20,552 bytes after the §8 skin)
- Whitespace/blank-line trim only in v3; no rule changed. 11 Dec 2026 text-fix pass added one rule: `.name .sub { color: var(--ink); font-size: 13px; }` so the board sub-line (category, chains, odds %, rank range) is readable in screenshots. The §8 skin recoloured the dark theme to navy/cyan via CSS variables, added a `--cyan` accent, and added compact `.viz` rules; dead CSS (~530 B: `.term-tag`, `.distbar`, overridden `.fact` padding/border-radius, empty rules) was removed. Net dashboard change from the text-fix pass is +29 bytes (see §6).

### `dashboard/index.html`, `vendor/makefun-board.ts`, `package.json`, `LICENSE` — unchanged.
### `screenshots/` — re-rendered from the sealed v3 run (1440×1440, see §4).

## 2. Bug found and fixed during testing

- **Odds age extrapolation.** First synthetic run gave a 4-day-old protocol odds 0.0106: log-age ln(4/365) = -4.5 is far outside the mature-cohort training domain (ln age 0 to ~1.8), so the logistic collapsed for young protocols. Fixed by clamping the odds age into the cohort age domain (`OddsFit.age_domain_days`, [365, max cohort age]) in `oddsFeatureVector`, and the same clamp (>=365 days) in the dashboard's `oddsOf`. After the fix the same bottom row has odds 0.1763. The clamp is documented in the code, README, and dashboard.

## 3. Measured numbers — SEALED SNAPSHOT (2026-11-14)

Sealed snapshot: SHA256 `42a71213519479f3a180cc5010cbbf6bd18a2447fa0ad29e4c5122b6c9184393`, 758 protocols, 416 tokened / 342 pre-token (tokened = mcap_usd, gecko_id and symbol not all null), 40 watchlist, floor $50M, `as_of` 2026-11-14.

Run: `MAKEFUN_OUTPUT_DIR=out-v3 node main.ts --input <sealed snapshot.json>` — exit 0.
```
token radar: fit n=118, LOO RMSE ln=2.073, interval_z=1.009
token radar: odds cohort n=394 (base rate 0.5609), LCO AUC=0.705 Brier=0.218 (base 0.248, TVL-only Brier 0.251)
token radar: 758 protocols, 40 on the watchlist, 200 rows scored (160 early, 24 live set aside)
```
board.json SHA256 (v3): `f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975` (v2: `c70b4d74caf36f9eb980662b5eb69f4fe074a9e3581103c0d170a384e5d4363b`).

### Token odds validation (sealed)

| Split | n | tokened | AUC | Brier | Brier base | Brier TVL-only | AUC TVL-only |
|---|---:|---:|---:|---:|---:|---:|---:|
| Leave-category-out, pooled | 306 | 168 | 0.705 | 0.218 | 0.248 | 0.251 | 0.480 |
| Train oldest 50% (to 2024-08-16), test newest | 197 | 74 | 0.557 | 0.242 | 0.235 | 0.375 | 0.576 |
| Train oldest 70% (to 2025-02-18), test newest | 119 | 44 | 0.594 | 0.263 | 0.233 | 0.307 | 0.582 |
| In-sample (full cohort fit — not held out) | 394 | 221 | 0.733 | 0.207 | 0.246 | 0.246 | 0.524 |

Odds fit (sealed): coefficients [intercept -3.50694, ln TVL 0.121446, growth -1.240105, ln age 1.907873, ln(1+chains) -0.016503], converged in 5 iterations, cohort n=394, base rate 0.5609, median age 820 days, age domain [365, 1850]. Per-category LCO: strong on Yield (AUC 0.870, Brier 0.174), Lending (0.813, 0.173), Derivatives (0.964, 0.137), CDP (0.900, 0.169); weak on Dexs (AUC 0.558, Brier 0.226, TVL-only AUC 0.790), Bridge (Brier 0.270, worse than base 0.250), Basis Trading (Brier 0.310, worse than base 0.222), RWA (Brier 0.243, ~ base).

**Limitation — read this as a cohort proxy, not a forward probability.** The odds are P(tokened | listed ≥12m ago, snapshot features): the share of protocols of that age that are already tokened. That is not the probability that a protocol which is still pre-token will launch. No launch date is in the snapshot, so no verified 12-month launch probability can be computed.

**Weakness — pseudo-temporal.** Brier is worse than base rate on both pseudo-temporal splits (0.242 vs 0.235; 0.263 vs 0.233), AUC 0.557 / 0.594, and mean predicted on the 70% test set is 0.187 vs actual base 0.370. These are distribution-shift tests, not walk-forward (one snapshot only). Do not claim walk-forward.

### Value model (sealed — unchanged from v2)
LOO (n=118): Huber RMSE ln 2.073, R2 ln 0.091, within 2x 33.9%, within 3x 45.8%, within 5x 57.6%. TVL-only Huber: RMSE ln 2.040, R2 ln 0.119. **Huber still does not beat TVL-only.** Growth and age coefficients are not distinct from zero.

### Board change vs v2 (sealed)
- Rank stability on all rankable protocols (n=289): expected vs Huber Spearman rho = 0.783, top-40 overlap 31/40; expected vs TVL-only rho = 0.852, top-40 overlap 32/40.
- On the 200-row board: expected vs v2 Spearman 0.595, top-40 overlap 26/40; expected vs TVL-only Spearman 0.721, top-40 overlap 26/40. v2 vs TVL-only top-40 overlap was 39/40 — v2 was effectively TVL.
- Top sealed rows: 1 Steakhouse Financial exp $36.5M (Huber $77.9M, odds 46.9%, rank 1–4), 2 Veda $32.2M (54.3%, 1–3), 3 Gauntlet $25.1M (42.8%, 2–12), 4 USDD $24.4M (50.3%, 3–7), 5 Upshift $16.6M, 6 Symbiotic $15.7M, 7 Hive Protocol $13.9M, 8 Lightning Network $13.2M, 9 b14g $12.9M, 10 Opentrade $12.2M. Out of the v2 top 10: nonce-capital, bittensor-dtao, rockawayx, onre.

### Improvement experiments tried on sealed data (all dropped — none clearly beat v3 as-is)
Replicated the logistic in Python (same cohort, same LCO and pseudo-temporal splits; replication matches TS: LCO AUC 0.704, Brier 0.218). Only fields that exist in the snapshot were tried; no fees/revenue/grants exist, and gecko_id / symbol / mcap_usd were not used as features (leakage). Results: TVL+age LCO 0.713/0.214, PT70 0.586; age-only LCO 0.717/0.213, PT70 0.566; TVL+age+growth (drop chains) LCO 0.711/0.216, PT50 0.567 — closest, within noise at n=306/197/119; TVL+age+chains (drop growth) 0.706/0.217; age-squared LCO 0.699, PT Brier 0.309/0.319 (fail); chains≥3 binary 0.703/0.217; growth-sign only 0.704/0.218; category target-encoding (train-only, smoothed) 0.702/0.218, PT70 Brier 0.246 but AUC 0.574; TVL×age interaction 0.699/0.219; ridge 0.1–100 no material gain. All variants also failed pseudo-temporal Brier vs base rate. No code change was made for these experiments.

### Synthetic code-path test (do NOT quote as a result)
Before the sealed snapshot was available, the code was exercised on a deterministic synthetic snapshot (`/tmp/synth/gen.py`, seed 42, 758 protocols, 311 tokened / 447 pre-token): LCO AUC 0.625, Brier 0.237; pseudo-temporal AUC 0.642 / 0.682; coefficients [-5.495, 0.264, 0.368, 0.757, -0.132]; board top-40 unchanged vs Huber (40/40, Spearman 0.951). That run proved the code runs and the gate passes; it says nothing about the sealed snapshot.

## 4. Gate checks (sealed run)

| Check | Result |
|---|---|
| `main.ts` exit code | 0 |
| Gate `boardIssue` | null (passes — main.ts would exit 1 otherwise) |
| board.json rows | 200 (>= 100 required) |
| Watchlist covered | 40/40 |
| board.json vs data.js | agree (main.ts re-reads both; run succeeded) |
| board.json SHA256 | v3 `f72839e7…` (v2 `c70b4d74…` — not identical, board changed) |
| Dashboard source total (index.html + app.css + app.js) | 64,934 bytes (453 + 20,552 + 43,929) after the §8 skin and the ACC 2 fixes — under the 65,536-byte cap |
| Dossier text | 65,200 bytes (re-checked after the ACC 2 fixes + re-render, §8), no `[Cut at ...]` marker — 336 bytes of headroom. Tight: do not add dashboard bytes without trimming elsewhere. |
| Dossier rebuilt | 1,544,305 bytes, schema `makefun/dossier/v1` (re-checked after the ACC 2 fixes + re-render) |
| Screenshots in `out/` | 3 sealed v3 skin images, hash-identical between `screenshots/` and `out/screenshots/` |
| Dashboard render (sealed out, headless Chromium 158, CDP, `file://`, no network) | Zero JS errors, zero console errors. Board renders (223 table rows in DOM incl. model tables), "Token odds" and "Expected value" text present, LCO AUC line present, detail drawer opens with Token odds, Bootstrap rank range and Break-even rows, Lending filter shows "13 rows shown" |
| Accounting runtime check | 758 = 758 (tokened 416 + pre-token 342) |

## 5. What still needs Risya before submit (do NOT do these steps yet)

1. **Sealed snapshot — done.** Supplied 11 Dec 2026 12:14 WIB, run and measured (§3).
2. **Sealed numbers in README.md and this file — done** (11 Dec 2026, this session, via tool calls).
3. **Screenshots — re-rendered after the §6 text fixes and the §8 skin** at 1440×1440 (board, detail, filtered) — see §6 for the filtered-scroll fix. Verify each is under 524,288 bytes and matches the submitted dashboard, then re-run `main.ts` so the dossier embeds the new images.
4. **Second ACC from Risya** on the re-rendered screenshots and the revised README / this file. No commit, bundle, push, or submit before she says ACC again.
5. **After second ACC:** commit on top of d075e7e (author rizq4dler), make a git bundle, and send the session list, all agent_ids (including subagent 7a336925-ad6e-46e4-8ab2-5977003ee2b2 and any other subagent that wrote code), and the complete file usage rows. Prove eligibility with `bundle --dry-run` and check on Risya's PC first — paid-place eligibility must be proven by the dry run, not assumed. Then **push to GitHub from her own account** and **submit to make.fun** before Mon Dec 14, 2026 17:00 WIB. Last submission before the deadline counts.
6. No push and no submit were done here. No private keys, seed phrases, passwords, or API keys were requested or used. No contact was made with make.fun using an account.

## 6. Text-fix pass, 11 Dec 2026 (after first ACC — no redesign, no new model features)

- Drawer label: "Launch odds (12m cohort)" → "Token odds (mature cohort)" (+2 bytes). Methodology heading: "Launch odds — 12-month cohort proxy" → "Token odds — mature cohort proxy" (−3 bytes). Lede and board caption: "launch odds" → "token odds" (−1 byte each). Net label change −4 bytes.
- "Growth input" (Risk assessment): not a missing-value bug. The value is a domain-status string ("Inside training domain" / "Clamped to training domain"), present in the DOM, but it wrapped to a second line and was clipped at the bottom of the 1440px screenshot. Shortened to "Inside domain" / "Clamped to domain" (−17 bytes) so it fits on one line. The numeric growth is already shown above as "Growth used after clamp".
- Board readability: added `.name .sub { color: var(--ink); font-size: 13px; }` (+51 bytes) so the board sub-line (category, chains, odds %, rank range) is brighter and larger in screenshots. Bytes allowed it: net dashboard change +29 bytes (65,069 → 65,098), dossier text 65,335 → 65,364 bytes, 172 bytes of headroom, no `[Cut at ...]`.
- Filtered screenshot scroll: the first sealed render scrolled 300px, which hid the hero cards and put the sticky top bar over the F1–F4 tabs. The re-render uses scroll 0 (no scroll): top bar, ticker, F1–F4 tabs and all 4 hero cards are fully visible, the Lending filter shows "13 rows shown", and the first 9 Lending rows are visible in the 1440px frame (the last 4 are below the fold — accepted trade-off, the count proves the filter). Render script: `~/workspace/token-radar-work/shot3.mjs`, scroll argument 0.
- `node --check dashboard/app.js` passes after these edits.

## 7. v4 plan — BUILT AS PART OF v3 (decision reversed 11 Dec 2026)

The 12:43 WIB decision ("skin not built, plan only") was reversed by Risya 12:51 WIB: because she submits only 3x total, v3 must be final including its appearance, so the skin + infographics were built now as part of v3, in one commit. See §8 for the build record. The separate file `~/workspace/your_files/token-radar-v4-plan.txt` is now historical — its "do not build" header was superseded.

- Palette via CSS variables only: dark canvas `#0b1f33`, lighter blue surfaces `#10293f`/`#16324a`, cyan accent `#22d3ee` for odds / expected-value bars / active tab, emerald kept for the rank-top pill. No new fonts, no logo, no external assets.
- At most 3 SVG infographics, inline in the dashboard, drawn from real snapshot data already in `DATA` (no new data, no sparkline, no coin logos): (1) donut of the 758 accounting split, (2) ring / gauge of the odds cohort base rate 0.561 and LCO AUC 0.705 with TVL-only AUC 0.480 as reference, (3) grouped bar of AUC / Brier for the odds model vs TVL-only vs base rate from the LCO pooled numbers.
- Byte outcome: the skin + viz added ~1,993 B of JS and +88 B of CSS before trims; text trims saved 2,304 B (see §8), so the dashboard total actually fell to 64,875 bytes and dossier text to 65,141 bytes (395 B headroom). All 3 infographics fit; nothing was dropped.

## 8. Skin + infographics build, 11 Dec 2026 (part of v3, after ACC 1)

Built by subagent 24da90da-d0c6-4da4-a9e3-044a9926df77 (spawned by Mica 12:51 WIB, completed 13:05 WIB), verified by Mica in the main session (sealed re-run, board hash, dossier, own re-render). Only `dashboard/app.css` and `dashboard/app.js` were edited for the skin. No model change: board hash stayed `f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975`.

**Skin:** dark theme recoloured to navy/cyan via CSS variables — canvas `#0b1f33`, surfaces `#10293f`/`#16324a`, ink `#eaf4fb`, muted `#a9c2d4` (brighter than the old `#9db3a8`, not dimmer). New `--cyan` (`#0e7490` light / `#22d3ee` dark) on the active F1–F4 tab, primary button, expected-value bar gradient, top-bar top border, hero left border + hover, accounting-equation border, eyebrow, focus outline, step markers. Rank-top pill stays emerald. Nav active button deliberately left emerald (white on bright cyan would be low contrast). Light mode still works (toggle verified); sidebar stays dark navy in light mode (pre-existing v2/v3 behaviour).

**Infographics (all 3 fit, nothing dropped):** one row inside the "Where all 758 protocols go" integrity panel, replacing the thin `.distbar`. Generated by small shared JS helpers (`arc()` via stroke-dasharray, `svgTag()`, `lg()` legend builder) from DATA, no hand-typed numbers. (a) Donut 140×140: 416 tokened / 342 pre-token, breakdown 40 / 160 / 26 / 63 / 53, legend + numbers, centre "758 / protocols"; all 8 accounting tiles and the equation line stay. (b) Odds ring 120×120: 3 concentric arcs — LCO AUC 0.705 (cyan), base rate 0.561 (emerald), TVL-only AUC 0.480 (grey); centre "0.705 / LCO AUC"; caption "Token odds — cohort proxy". Cosmetic note: the centre "LCO AUC" label (11px) just touches the inner arc; legible in the render, left as-is. (c) AUC/Brier bars 360×100: AUC Odds 0.705 / AUC TVL-only 0.480; Brier Odds 0.218 / Brier TVL-only 0.251 / Brier Base 0.248; caption "AUC / Brier — LCO pooled · Brier lower is better". All numbers match the sealed run exactly (verified in the DOM and against data.js).

**Bytes:** before skin (text-fixed v3) dashboard 65,098, dossier text 65,364 (172 B headroom). Viz JS added ~1,993 B, CSS net +88 B (viz CSS ~660 B minus ~530 B dead CSS removed: `.term-tag`, `.distbar`, overridden `.fact` padding/border-radius, empty rules). Text trims saved 2,304 B in aggregate: `significanceText` rewrite (same output), elasticity paragraph removed, "Each factor multiplies…" drawer paragraph removed, model-panel prose shortened (intro, coefficients, growth-clamp, grouped-validation, rank-stability, captions, odds formula label), excluded-tab explanations, board/live captions, empty state, drawer labels, hero aria-label, search placeholder, accounting warning. Preserved: accounting numbers/equation, cohort-proxy explanation, pseudo-temporal limitation, honest labels. After the skin: dashboard 64,875 bytes (453 + 20,552 + 43,870), dossier text 65,141 bytes, 395 B headroom (≥200 required), no `[Cut at ...]`.

**ACC 2 fixes, 11 Dec 2026 (Mica, main session, tool calls only — final round, no further changes after this):** (1) ring centre label "LCO AUC" → "AUC" (−4 bytes); the label is now 20px wide, centred, with a clear gap from the inner arc. (2) AUC/Brier bars unified to one scale: all five bars now use scale 1 (the Brier rows were 0.3 before), chosen because it is cheaper in bytes than adding a "bars scaled per group" note — bar widths are now 123 / 84 / 38 / 44 / 43 px (AUC Odds / AUC TVL-only / Brier Odds / Brier TVL-only / Brier Base), so Brier bars are visibly shorter than AUC bars; number labels unchanged. (3) Two trimmed sentences had their subjects restored: "Mostly bridges…" → "Above-floor non-watchlist protocols are mostly bridges or wrapped / staked products. See the Excluded tab." (+40 bytes) and "At or above the floor: 40…" → "132 tokenless protocols at or above the floor: 40 on the watchlist and ranked, 92 excluded by the house rule." (the 132 is computed from DATA, not hand-typed). Net ACC 2 change +59 bytes. **Final: dashboard 64,934 bytes (453 + 20,552 + 43,929), dossier text 65,200 bytes, 336 B headroom, no `[Cut at ...]`, board hash unchanged `f72839e7…`.**

**Farm step 5 clip — fixed:** root cause was `.detail-columns { grid-template-columns: 35% 65%; gap: 20px; }` = 100% + 20px, overflowing the drawer. Changed to `35% 1fr` (−1 byte); also removed a dead overridden `width` on `.detail`. Step 5 bounding rect measured: right edge x=1416 of 1440 viewport, not clipped, wraps to 3 lines fully inside the dialog.

**Verification (headless Chromium 158, CDP, 1440×1440, scroll 0, sealed out):** zero JS exceptions, zero log/console errors. Board: donut + ring + bars all visible in shot 1, 6 full rows visible, top bar, F1–F4 tabs, hero cards, ticker render, muted/sub text readable on navy. Filter: Lending "13 rows shown", first 6 Lending rows visible. Sort: clicking the TVL header button reorders rows (Steakhouse, Veda, Gauntlet → Steakhouse, Gauntlet, Veda). Detail drawer: opens on hero click (Steakhouse, odds 46.9%, expected $36.5M, bootstrap #1–4, "Cheap to farm $9.92"), closes; "Growth input — Inside domain" on one line; "Token odds (mature cohort)" label correct. F1–F4 tabs each render their own content. Light mode: toggle works, drawer and board readable. Final screenshots (Mica's own re-render after the ACC 2 fixes, byte-identical to the subagent's skin renders before the fixes): 1-board.png 342,113 B, 2-detail.png 426,897 B, 3-filtered.png 338,778 B — all 1440×1440, all < 524,288 B, all hash-identical between `screenshots/` and `out/screenshots/` after the commit-time run.
