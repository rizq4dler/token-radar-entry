# Token Radar v2 — summary

Entry: **Implied Value Launch Radar** — make.fun bounty `token-radar-01` ("Build the best token launch radar"), handle `@rizq-adler`.
Repo: https://github.com/rizq4dler/token-radar-entry (working copy in this directory; **not pushed**).
Snapshot: sealed fixture `as_of 2026-11-14`, source DefiLlama `api.llama.fi/protocols`, fetched 2026-11-14T01:18:33Z, `floor_usd` 50,000,000, 758 protocols, 40 watchlist.
Bounty closes Mon Dec 14, 2026 10:00 UTC (17:00 WIB). Bounty $1,325, 10 places paid (1st $1,000, 2nd–5th $50, 6th–10th $25).

## 1. v2 vs v1 differences, file by file

### `lib/model.ts` — additions only; board construction and ranking untouched
- New exported types: `FarmBudget` (capital_usd, gas_usd, hold_days, active_minutes, reward: `'unknown'`), `AccountingEntry`, `Accounting`, `GroupedFoldMetrics`, `ValidationReport`.
- `RadarRow` gained `farm_budget: FarmBudget`; `RadarData` gained `accounting?: Accounting` and `validation?: ValidationReport`.
- New exported functions:
  - `farmBudget(p, age)` / `farmBudgetFromRow(row)` — same sizing and gas inputs as `farmSteps`; reward is always `'unknown'`.
  - `notRankedReason(p)` — deterministic reason from snapshot fields (bridge/wrapped/staked flags, CEX, versioned, not on watchlist, below top 160 by TVL), labelled as flags, not verified facts.
  - `buildAccounting(snapshot)` — computes the 758 identity and the three excluded lists (63 / 26 / 53), sorted by TVL descending.
  - `evaluateGroupedValidation(protocols, asOf)` — leave-category-out (pooled + per-category, categories with >= 5 live protocols), pseudo-temporal 50%/70% splits by `listed_at`, and rank stability (Spearman + top-40 overlap) between the full Huber ranking and a TVL-only ranking on all 289 rankable protocols.
- `buildRadar` now also sets `accounting` and `validation`. No change to `board`, `liveRows`, `farmSteps`, `boardIssue`, or the fit.

### `dashboard/index.html`
- `<html>` now carries `data-theme="dark"` (dark mode default). No other change.

### `dashboard/app.css` (15,456 -> 19,502 bytes)
- Light palette kept as `:root`; new `html[data-theme="dark"]` overrides (dark canvas/surfaces, brighter emerald, dark bar/selected states).
- Hard-coded light colours in `.bar`, `tbody tr[data-selected]`, `.equation` switched to variables so both themes work.
- New styles: `.theme-toggle`, `.integrity` strip, `.acct` clickable number cards, `.acct-eq` identity line, `.meter`, `.warn`, `.excluded` section heads, `.budget` farm-budget box.

### `dashboard/app.js` (26,162 -> 36,489 bytes)
- Theme: dark by default, toggle in the header, choice remembered in `localStorage` only.
- `integrityStrip()` after the lede: accounting numbers as clickable buttons (tokened -> Live tab, watchlist/below-floor -> Pre-token tab, the three excluded groups -> Excluded tab and scroll to the section), the identity equation, a watchlist meter (40/40), and a runtime check that the parts sum to 758 (shows a warning if not).
- Third tab **Excluded** beside Pre-token / Live token, with `excludedTable()`: three tables (above floor not on watchlist 63; below floor not in top 160 26; not rankable 53), each row with name, category, TVL and reason.
- `modelPanel()` gained a grouped-validation section (pooled + per-category leave-category-out, pseudo-temporal splits, rank-stability sentence), all numbers read from `DATA.validation`, labelled as distribution-shift tests, not walk-forward.
- Detail drawer gained a farm-budget box (capital, gas, hold, active minutes, expected reward: unknown — airdrop NOT guaranteed).
- No hand-written numbers anywhere in the dashboard: every figure comes from `DATA` (snapshot-derived at build time).

### `README.md`
- New "What is new in v2" section and a measured validation table (leave-category-out + pseudo-temporal + rank stability). Limitations section unchanged.

### `main.ts`, `vendor/makefun-board.ts`, `dashboard/data` sources, `package.json`, `.makefun/owner.json`, `LICENSE` — unchanged.

### `screenshots/` — v2 screenshots (see section 4).

## 2. Measured numbers

### Baseline (v1 run, Dec 10, 2026) — recorded in `baseline/run.log`
- Fit n=118, LOO RMSE ln 2.073, interval_z 1.009; 758 protocols, 40 watchlist, 200 rows scored (160 early, 24 live set aside).
- Board top 5: steakhouse-financial $77,850,927; veda $59,397,372; gauntlet $58,622,362; usdd $48,527,220; nonce-capital $40,215,140. Bottom: metalx-swap $3,399,372.
- Fit coefficients [intercept 7.88652919, ln TVL 0.47861657, growth -0.34923687, age -0.08553177]; huber_k 1.345, 12 iterations, converged; residual scale ln 1.847828; downweighted 22.
- LOO (n=118): Huber RMSE ln 2.0727, MAE 1.5669, MedAE 1.2115, within 2x 33.9%, 3x 45.8%, 5x 57.6%, median ratio 0.91, R2 ln 0.0914, nested LOO coverage 67.8% (nominal 68%). OLS RMSE 2.0861, R2 0.0796. Fixed 0.25xTVL RMSE 2.2327, R2 -0.0544. TVL-only Huber RMSE 2.0404, R2 0.1194, within 2x 33.1%. Non-negative growth/age variant RMSE 2.0517, R2 0.1097.
- Bootstrap: Huber-OLS RMSE diff -0.0134 (95% CI -0.0423 to 0.0136, p=0.354, not distinct). Huber-fixed -0.16 (CI -0.3066 to -0.0138, p=0.032, distinct). log TVL 0.4786 (95% CI 0.2811-0.6646, distinct); growth -0.3492 (CI -8.7054 to 4.8331, boot SD 3.2814, NOT distinct); age -0.0855 (CI -0.4133 to 0.1909, NOT distinct).
- Training audit: total 758, pre-token 342, non-pre-token 416, excluded no positive mcap 288, candidate live with mcap+TVL 128, excluded CEX 9, versioned 1 (aave-v2), training n=118.

### v2 run (same snapshot, same command) — `out/`
- **board.json is byte-identical to the v1 baseline** (SHA-256 prefix `c70b4d74caf3` both runs; 200 rows, watchlist 40/40). The ranking did not change.
- Fit line identical: `fit n=118, LOO RMSE ln=2.073, interval_z=1.009`.
- `data.js` grew 288 KB -> 333 KB (accounting + validation + farm budgets).

### Validation added in v2 (computed at build time by `evaluateGroupedValidation`, stored in `data.js`)

| Split | n | Huber RMSE ln | Huber R2 ln | Huber within 2x | TVL-only RMSE ln | TVL-only R2 ln | TVL-only within 2x |
|---|---:|---:|---:|---:|---:|---:|---:|
| Leave-category-out, pooled | 73 | 2.0561 | 0.1939 | 38.4% | 2.0486 | 0.1997 | 41.1% |
| Train oldest 50% (to 2024-02-18), test newest | 44 | 2.1951 | -0.0435 | 38.6% | 2.0905 | 0.0536 | 45.5% |
| Train oldest 70% (to 2025-02-07), test newest | 27 | 2.6317 | -0.5345 | 18.5% | 2.3685 | -0.2429 | 37.0% |

Leave-category-out per category (Huber RMSE ln / TVL-only RMSE ln): Lending 2.221 / 2.236; Dexs 1.935 / 1.844; Liquid Staking 1.655 / 1.627; RWA 0.624 / 0.650; Canonical Bridge 3.035 / 3.053 (full per-category table is in `data.js` and in the dashboard model panel).
- Rank stability on all 289 rankable protocols: Spearman rho = 0.9884 between the full Huber ranking and a TVL-only ranking; top-40 overlap 38/40.
- Conclusion from the numbers: the full model and TVL-only are within noise on every split; both degrade on newer protocols. No model/ranking change was made (plan step C not pursued — no clear measured gap).

### Snapshot statistics (computed directly from `snapshot.json` with Python, Dec 10, 2026)
- 758 protocols; 40 watchlist; no duplicate slugs; 113 with `listed_at` null; 4 with `change_7d` null.
- Pre-token (mcap, gecko_id, symbol all null): 342. Tokened (at least one identifier): 416.
- Rankable pre-token (pre-token, not CEX, not versioned name): 289 — 103 at/above floor, 186 below floor.
- Watchlist: all 40 pre-token, all at/above floor, none CEX/versioned.
- Rankable above floor not on watchlist: 63 — mostly bridges / wrapped / staked products (e.g. WBTC TVL $7.91B, Binance Staked ETH $7.45B, Coinbase Bridge $7.23B, Binance Bitcoin, USDT0, Base Bridge, CCIP), plus a handful of genuine-looking ones (Sentora Curator $2.76B, Polymarket International, CIAN Yield Layer, etc.).
- Pre-token above floor NOT rankable (CEX/versioned): 29.
- Rankable below floor not in board: 26 (186 - 160). Non-rankable pre-token: 53 (342 - 289).
- Tokened: 187 at/above floor, 229 below floor.
- Accounting identity verified: 758 = 416 tokened + 342 pre-token; 342 = 40 watchlist ranked + 160 below-floor ranked + 26 below-floor not ranked + 63 above-floor not on watchlist + 53 non-rankable.

## 3. Gate checks

| Check | Result |
|---|---|
| `main.ts` exit code | 0 |
| Gate `boardIssue` | null (passes) |
| board.json rows | 200 (>= 100 required) |
| Watchlist covered | 40/40 |
| board.json vs data.js | agree (main.ts re-reads both and refuses on mismatch; run succeeded) |
| board.json v1 vs v2 | byte-identical (SHA-256 prefix `c70b4d74caf3`) |
| Dashboard source total (index.html + app.css + app.js) | 56,457 bytes (dossier text cap 65,536) |
| Dossier text | 56,723 bytes, no `[Cut at ...]` marker — all dashboard files fully included |
| Dossier rebuild | byte-identical on rebuild (1,162,265 bytes, schema `makefun/dossier/v1`, images 1-board.png, 2-detail.png, 3-filtered.png) |
| Screenshots | 3 images, each under the 524,288-byte cap (see section 4) |
| Accounting runtime check | 758 = 758, pre-token 342 = 342 (verified in data.js and in the dashboard at render time) |
| Dashboard renders offline | verified via headless Chromium render (CDP, `file://`, no network): board, detail drawer, filtered view, Excluded tab, validation section, and light/dark toggle all confirmed working with zero JS errors (see section 4) |

## 4. Screenshots

Rendered offline in headless Chromium 158 (CDP, `file://` URL, no network) from the submitted `out/dashboard/`, at 1440x1100. The stock `--screenshot` flag of the VM's Hatch Chromium build fails at startup (requires a Hatch WebGL domain-policy file); the working route was CDP via `node /tmp/shot.mjs` with a policy file containing `hatch-webgl-allowed-domains-v1` + `example.com` and its SHA-256.

| File | Size | Shows |
|---|---|---|
| `screenshots/1-board.png` | 256,836 bytes | Board in dark mode: integrity strip (758 / 416 / 342 / 40 / 160 / 26 / 63 / 53), equation line, watchlist meter 40/40, Pre-token / Live token / Excluded tabs, top rows (Steakhouse Financial $77.9M, Veda $59.4M, Gauntlet $58.6M, USDD $48.5M) |
| `screenshots/2-detail.png` | 322,279 bytes | Detail drawer for Steakhouse Financial (rank 1 of 200): implied value $77.9M, low/high band $11.3M / $535.7M, farm-budget box (capital $200, gas $9, hold 42 days / 100 min active, expected reward "Unknown — airdrop NOT guaranteed"), 7 farm steps |
| `screenshots/3-filtered.png` | 248,602 bytes | Filtered view, category Lending: "13 rows shown" (Curvance, Tydro, Current, Project 0, Mystic Finance Lending, Templar Lending, Flux Finance, …) |

All three are distinct images and match the submitted dashboard (same files copied into `out/screenshots/` and embedded in `dossier.json`; hashes verified equal between `screenshots/` and `out/screenshots/`).

Extra checks done in the same headless session (not submitted as screenshots): Excluded tab renders all three tables (142 rows total: 63 + 26 + 53, WBTC present in the above-floor list); model panel shows the "Grouped validation — distribution-shift tests, not walk-forward" section with the pooled leave-category-out table and the Spearman rho = 0.9884 sentence; the theme toggle switches to light mode and the choice persists in `localStorage`.

## 5. What still needs Nada before submit (do NOT do these steps)

1. **Push to GitHub** — the working copy here is not pushed; the repo at https://github.com/rizq4dler/token-radar-entry still holds v1 (commit `b9ec74e`). Nada pushes from her own account.
2. **Bundle agent transcripts** — `node cli/makefun.mjs bundle` per the kit (`skill.md`); the bundle must include the system prompt file and all sessions, top-level plus subagents, unedited. Handed-over sessions take no paid place where `handed_over_places` is none — confirm the bundle setup before submitting.
3. **Submit to make.fun** — only after reviewing the v2 vs v1 differences above and the new screenshots; last submission before the deadline counts. Deadline Mon Dec 14, 2026 10:00 UTC (17:00 WIB).
4. No push and no submit were done by this build. No private keys or seed phrases were requested or used.

## 6. Redesign — Token Intelligence Terminal (Dec 10, 2026, after the v2 above)

Direction from Nada's references (Finzo fintech dashboard + ChainStreet Research terminal, used as visual direction only — no copied text, brands, or fake data): Dark Premium, Institutional, Data-dense — Bloomberg Terminal + institutional research + modern SaaS. First impression should be a professional analyst product, not an internal data table. Dashboard-only visual change; **no scoring, model, ranking, board.json, data.js content, or snapshot change**.

### What changed, file by file
- `dashboard/index.html` (466 -> 453 bytes): title is now "Token Radar — Token Intelligence Terminal". Nothing else.
- `dashboard/app.css` (19,502 -> 22,252 bytes): one appended "Token Intelligence Terminal redesign" block, all rules using the existing theme variables so light mode keeps working. Sticky compact terminal header (`.top`, emerald top edge, "TERMINAL" tag pill); metric cards restyled as bordered panels with 30px numerals and a "% of 758" context line; segmented 758 distribution bar (`.distbar`, 6 segments, widths computed at runtime); sticky search/filter toolbar (`.controls`, tucks under the header); roomier table rows (11px padding), rank pills (`.rank`, top 3 in emerald), wider 140px implied-value bars; consistent status badges (`.status.badge-pre` / `.badge-live`, uppercase pills); wider detail drawer (820px).
- `dashboard/app.js` (36,489 -> 41,562 bytes): eyebrow line "TOKEN INTELLIGENCE TERMINAL — PRE-TOKEN LAUNCH RADAR" above the headline; fact cards gain a computed "% of 758" line; integrity strip gains the distribution bar + computed legend (no hand-written numbers — an earlier draft hard-coded the counts in one note and was corrected to compute them from `DATA.accounting`); tabs relabelled F1 · Pre-token / F2 · Live token / F3 · Excluded; rank cells use `.rank` pills; status cells use badge classes; detail drawer gains two sections in the left column, both computed from data already in `DATA` (no new model code): **Value breakdown** (intercept / size / growth / maturity log-terms and their multiplicative factors, using `row.growth_multiplier` / `row.maturity_multiplier` and the fitted coefficients) and **Risk assessment** (interval width high/low, prediction leverage, age-input and growth-clamp flags, with a "Very wide / Wide / Narrow band" verdict; e.g. Steakhouse Financial: 47.3× wide, flagged fragile).
- `lib/model.ts`, `main.ts`, `vendor/makefun-board.ts`, `package.json` — untouched.

### Bug found and fixed during verification
- The top-3 rank pill was first given the class `rank top`; `top` collides with the header's `.top` class (`position: sticky; z-index: 30`), so the pills painted above the sticky header while scrolling (confirmed with `elementFromPoint`). Renamed to `rank rank-top` (`.rank.rank-top` in CSS). After the fix, `elementFromPoint` at the header/toolbar returns the sticky bars, rank pills compute `position: static`, and a scrolled render is clean.
- A first sticky-toolbar offset (78px) left a sliver of scrolling content visible between header and toolbar; corrected to 56px so the toolbar tucks under the header (sticky disabled below 900px width, as before).

### Gate checks re-run after the redesign
- `main.ts` exit 0; fit n=118, LOO RMSE ln=2.073, interval_z=1.009 — identical.
- `board.json` byte-identical to v1 (SHA-256 `c70b4d74caf36f9eb980662b5eb69f4fe074a9e3581103c0d170a384e5d4363b`), 200 rows, watchlist 40/40, board vs data.js agree.
- Dashboard source total 64,282 bytes (index.html 453 + app.css 22,252 + app.js 41,562) — under the 65,536-byte dossier text cap, 1,254 bytes of headroom. Dossier text 64,503 bytes, no `[Cut at ...]` marker; dossier rebuilt at 1,260,260 bytes.
- Offline render in headless Chromium 158 (CDP, `file://`, no network): zero JS errors, no exceptions in Runtime events; board 215 table rows rendered; detail drawer opens with breakdown + risk; filtered Lending view "13 rows shown" (Curvance, Tydro, Current…); Excluded tab 142 rows; Live tab 24 rows; grouped-validation section present (checked via `textContent` — `innerText` uppercases the `text-transform: uppercase` h3, so the case-sensitive check reads false); theme toggle switches to light mode and persists; sticky header/toolbar verified after scrolling to 900px.

### Screenshots re-rendered (1440×1100, offline, from the submitted `out/dashboard/`)
- `screenshots/1-board.png` — 267,792 bytes — terminal board: header + eyebrow, metric cards, integrity strip with distribution bar, F1/F2/F3 tabs, rank pills, NO TOKEN badges.
- `screenshots/2-detail.png` — 364,137 bytes — Steakhouse Financial drawer with Value breakdown + Risk assessment + farm budget.
- `screenshots/3-filtered.png` — 263,366 bytes — Lending filter, 13 rows shown.
- All three under the 524,288-byte cap; hashes identical between `screenshots/` and `out/screenshots/`; dossier embeds the new images.

### What was kept
All of it: 758 total, 40 watchlist, 160 below-floor, 26 below-floor not ranked, 63 above-floor not watchlist, 53 not rankable, search, category filter, token-status tabs, sortable table, protocol detail, implied-value calculation, light mode, integrity strip, watchlist meter 40/40, Excluded tab, validation section, farm budget (reward still "Unknown — airdrop NOT guaranteed"). No external fonts/CDN/images; system fonts only; no network.

### Still needs Nada before submit (not done)
Same as section 5: review the redesigned UI/screenshots, then push to GitHub from her account, bundle transcripts, and submit to make.fun before Mon Dec 14, 2026 17:00 WIB.

## 7. ChainStreet-format layout (Dec 10, 2026, after section 6)

Nada asked for the layout/positions of the ChainStreet Research terminal reference (left sidebar, top search/ticker bar, F-key tab bar, big top cards, dense table). Layout only — none of its content: no BTC/ETH/SPY/NVDA, no S&P 500 / NASDAQ / Dow / VIX, no "Global Indices & Futures", no ChainStreet branding. Every number shown comes from our own snapshot/board (`DATA` in `data.js`). Dashboard-only visual change; **no scoring, model, ranking, board.json, data.js content, or snapshot change**.

### What changed, file by file
- `dashboard/index.html` — unchanged (453 bytes).
- `dashboard/app.css` (22,262 -> 21,215 bytes): appended ChainStreet layout block. `.app` flex row; fixed 196px navy `.side` (sticky, full height, brand + nav + snapshot meta + theme toggle; collapses to 56px icon rail under 900px); `.main` column; `.top` restyled as a full-width sticky bar (rounded bottom corners only); `.tick` ticker strip; `.fbar` sticky F-key tab bar; `.hero` 4-column top-card grid + `.hcard` styles; `.shell` narrowed to 1240px max. Vertical compression so the 1440×1100 board shot still shows hero + integrity strip + top table rows: tighter top bar/ticker/fbar/hero/lede/integrity/controls/table padding, smaller fact numbers (30px -> 26px), headline 34px -> 28px.
- `dashboard/app.js` (41,567 -> 42,868 bytes): new `sidebar()` (Overview scroll-to-top + F1 Pre-token / F2 Live token / F3 Excluded / F4 Methodology, all switching the real views), `ticker()` (top 5 board rows by implied value: rank, name, implied value, 7d change — all from `DATA.rows`), `hero()` (top 4 protocols as big clickable cards opening the detail drawer), `fbar()` (F1–F4 tab bar; F4 Methodology shows the model/validation panel). Search moved from the filter row into the top bar (same input, same behaviour, focus preserved across re-renders); the filter row keeps category + count only. `render()` now builds `.app` > sidebar + `.main` (top bar, ticker, shell). Fact card 3 is now a single number ("200", equation "40 + 160" on its delta line); lede paragraph and distribution note shortened (same facts, fewer words).
- `lib/model.ts`, `main.ts`, `vendor/makefun-board.ts`, `package.json` — untouched.

### Fitting the 65,536-byte dossier text cap (was 64,282, only 1,254 headroom)
The new layout first landed at 66,391 bytes — 855 over. Trimmed to **64,536 bytes (1,000 headroom)** by cutting decoration only, never a feature: removed all CSS comments, all `transition` declarations, all `box-shadow` declarations, `::selection`, the drawer keyframe animation, the `:has()` sort-column highlight, input hover rules, `text-wrap`, drawer scrollbar/overscroll props, dead `.fact` gradient lines, label `letter-spacing`, five hover rules, placeholder-colour rules, the `.status` dot, the sidebar "TERMINAL" section header, `color-scheme` lines, `-webkit-font-smoothing`, and a few dead rules (`.detail-head .brand-name/.sub`, `.model .table-wrap`). Shortened the lede paragraph and distribution note in JS.

### Bug found and fixed during verification
- Trimming `color-scheme` broke the detail drawer in dark mode: Chrome's UA stylesheet colours `<dialog>` with `CanvasText`, which defaulted to black once the page no longer declared a dark colour scheme, so the drawer title and section headings ("Steakhouse Financial", "Implied value", "Value breakdown", "Risk assessment", "Farm plan") rendered black-on-dark. Fixed by setting `color: var(--ink)` explicitly on `.detail` (+19 bytes). Re-verified visually: drawer headings readable in dark mode; light mode also re-rendered and checked.

### Gate checks re-run after the layout change
- `main.ts` exit 0; fit n=118, LOO RMSE ln=2.073, interval_z=1.009 — identical.
- `board.json` byte-identical to v1 (SHA-256 `c70b4d74caf36f9eb980662b5eb69f4fe074a9e3581103c0d170a384e5d4363b`), 200 rows, watchlist 40/40, board vs data.js agree.
- Dashboard source total **64,536 bytes** (index.html 453 + app.css 21,215 + app.js 42,868) — under the 65,536-byte cap, 1,000 bytes of headroom. Dossier rebuilt at 1,178,889 bytes, schema `makefun/dossier/v1`, no `[Cut at ...]` marker.
- Offline render in headless Chromium 158 (CDP, `file://`, no network): zero JS errors, zero console errors. Verified by scripted interaction: sidebar present (196px, sticky) with nav Overview / F1 Pre-token / F2 Live token / F3 Excluded / F4 Methodology; top search present; ticker 5 items, scrollWidth == clientWidth (1,229px, fits, no scrollbar); hero 4 cards (Steakhouse $77.9M, Veda $59.4M, Gauntlet $58.6M, USDD $48.5M); F1–F4 tab bar; board 215 table rows rendered (200 board + model-panel tables); integrity strip present, watchlist meter 40/40; hero card opens drawer (Steakhouse Financial, Value breakdown + Risk assessment + reward "Unknown"); sidebar Excluded -> 142 rows (63 + 26 + 53); sidebar Live -> 24 rows; sidebar Methodology -> grouped-validation section visible; F1 back -> "200 rows shown"; Lending filter -> "13 rows shown", first Curvance; top-bar search "veda" (category all) -> "1 rows shown", Veda; "steak" -> Steakhouse Financial; theme toggle dark -> light, stored in `localStorage`, toggles back; top bar + fbar sticky after scrolling to 900px; validation section present.

### Screenshots re-rendered (1440×1100, offline, from the submitted `out/dashboard/`)
- `screenshots/1-board.png` — 241,384 bytes — ChainStreet layout: sidebar, top search bar, top-5 ticker, F1–F4 tabs, 4 hero cards, headline + metric cards, integrity strip with distribution bar, filter row, table header + rank 1 (Steakhouse Financial $77.9M).
- `screenshots/2-detail.png` — 352,799 bytes — Steakhouse Financial drawer with Value breakdown + Risk assessment + farm budget, headings readable after the colour fix.
- `screenshots/3-filtered.png` — 239,902 bytes — Lending filter, 13 rows shown, Curvance first.
- All three under the 524,288-byte cap; hashes identical between `screenshots/` and `out/screenshots/`; dossier embeds the new images. Light mode separately rendered and checked (light canvas/cards, navy sidebar, toggle reads "Dark mode").

### What was kept
All of it: 758 total, 40 watchlist, 160 below-floor, 26 below-floor not ranked, 63 above-floor not watchlist, 53 not rankable, search, category filter, token-status tabs, sortable table, protocol detail, implied-value calculation, light mode, integrity strip, distribution bar, watchlist meter 40/40, Excluded tab, validation section, farm budget (reward still "Unknown — airdrop NOT guaranteed"). No external fonts/CDN/images; system fonts only; no network.

### Still needs Nada before submit (not done)
Same as section 5: review the ChainStreet-layout UI/screenshots, then push to GitHub from her account, bundle transcripts, and submit to make.fun before Mon Dec 14, 2026 17:00 WIB.

## 8. Minimal visual polish (Dec 11, 2026, after section 7)

Nada reviewed the ChainStreet-layout screenshots (Dec 11 00:00 WIB) and asked for minimal polish only: balance the integrity cards, tighten vertical space, improve ticker readability, keep hero cards consistent, tidy the sidebar, remove the duplicate theme toggle. No new features, no big refactor, no backend/scorer change. Dashboard-only CSS/JS tweaks in `dashboard/app.css` and `dashboard/app.js`.

### What changed, fix by fix
1. **Integrity metrics balance** — `.acct` changed from `display: flex; flex-wrap: wrap` to `display: grid; grid-template-columns: repeat(4, minmax(0, 1fr))`, so the 8 buttons render 4+4 (758 / 416 / 342 / 40 on row 1; 160 / 26 / 63 / 53 on row 2). All 8 buttons, labels, values, click targets and the `acct-eq` equation line unchanged. Added a narrow-screen rule only: under 720px the grid becomes 2 columns.
2. **Vertical tightening (CSS values only, no restructure)** — `.shell` padding 16px -> 12px top, `.top` 8px -> 6px, `.top-search` min-height 40px -> 36px, `.fbar` margin 10px -> 6px and padding 4px -> 2px, `.hero` gap/margin 10px -> 8px, `.hcard` padding 10px -> 8px, `.lede` padding 12px/10px -> 8px/6px, headline 28px -> 26px, lede paragraph margin 8px -> 4px, `.fact` padding 8px -> 6px, `.integrity` padding 14px -> 10px, `.acct` margin 14px -> 10px, `.acct button` padding 8px -> 6px, `.acct-eq` padding 8px -> 6px and line-height 1.7 -> 1.5, `.distbar` margin 10px -> 8px, `.dist-note`/`.integrity .sub` margins 6px -> 4px, `.meter` margin 8px -> 6px, `.controls` padding 8px -> 6px, filter inputs min-height 40px -> 36px, tab buttons 32px -> 30px, `caption` padding 10px -> 8px, `td`/`th` padding 9px -> 8px. Body text kept >= 13px; numbers unchanged in size.
3. **Ticker readability** — `.tick span` padding 6px 10px -> 6px 12px, one line per item (already `white-space: nowrap`). Same 5 items, same data; verified no overflow (scrollWidth == clientWidth, 1,229px) and no item wraps.
4. **Hero cards consistency** — still exactly 4 cards, same data and same 22px value size; added `min-height: 96px` to `.hcard` so all four are equal height (measured 113px each).
5. **Sidebar empty space** — tightened only: `.side` padding 14px -> 10px, nav buttons min-height 36px -> 32px, `.side-meta` padding 12px -> 8px. No new sidebar content added. Note: the empty middle is structural — a 5-item nav with the snapshot meta pinned to the bottom of a 100vh sidebar (`margin-top: auto`) — so tightening only marginally reduces it; removing the pin would just move the gap below the meta, so it was left as is.
6. **Duplicate theme toggle removed** — the sidebar toggle (`app.js` sidebar `side-meta` button, text "Light"/"Dark") was deleted, along with its now-dead `.side-meta .theme-toggle` CSS rule. The top-bar toggle ("Light mode"/"Dark mode", same `toggleTheme()`, same `localStorage` persistence) is now the single control. Verified: exactly one `.theme-toggle` in the DOM, light mode works from it and persists, dark is the default.

### Byte accounting (exact)
- Before: **64,536 bytes** (index.html 453 + app.css 21,215 + app.js 42,868) — 1,000 bytes headroom.
- After: **64,434 bytes** (index.html 453 + app.css 21,251 + app.js 42,730) — **1,102 bytes headroom**, under the 65,536-byte cap. Net change **-102 bytes**: app.js -138 (sidebar toggle removed), app.css +36 (4-column grid +29, hero min-height +16, 2-column narrow rule +64, minus the deleted sidebar-toggle rule -64, minus a few 1-digit shortenings -9).
- Dossier text after rebuild: 64,700 bytes, no `[Cut at ...]` marker (836 bytes of headroom in the dossier text itself).

### Gate checks re-run after the polish
- `main.ts` exit 0; fit n=118, LOO RMSE ln=2.073, interval_z=1.009 — identical.
- `board.json` byte-identical to v1 (SHA-256 `c70b4d74caf36f9eb980662b5eb69f4fe074a9e3581103c0d170a384e5d4363b`), 200 rows, watchlist 40/40, board vs data.js agree (main.ts re-reads both and refuses on mismatch; run succeeded).
- `lib/model.ts`, `main.ts`, `vendor/makefun-board.ts`, `board.json`, `data.js`, snapshot fixture — untouched. No feature removed or added; no external dependency, font, CDN or network request.
- Offline render in headless Chromium 158 (CDP, `file://`, no network), two repeat runs, zero JS errors, zero console errors. Verified by scripted interaction: integrity strip 8 buttons in 4 columns (row tops 534/534/534/534 then 603/603/603/603, no orphan); exactly one theme toggle, in the top bar ("Light mode"), none in the sidebar; dark default, toggle to light persists (`localStorage` "light"), toggles back to dark; hero 4 cards, all 113px high (Steakhouse $77.9M, Veda $59.4M, Gauntlet $58.6M, USDD $48.5M); ticker 5 items, no overflow, no wrapping; sidebar 196px with nav Overview / F1 Pre-token / F2 Live token / F3 Excluded / F4 Methodology and snapshot meta; board "200 rows shown", watchlist meter 40/40; hero card opens Steakhouse drawer (Value breakdown + Risk assessment + reward "Unknown"); Lending filter "13 rows shown", first Curvance; top-bar search "veda" -> "1 rows shown"; sidebar Excluded -> 142 rows (63 + 26 + 53); sidebar Live -> 24 rows; sidebar Methodology -> grouped-validation section visible; F1 back -> "200 rows shown"; sort headers present (Rank, Protocol, TVL, 7d, Age, Implied value).
- **Rows visible in the first 1440×1100 viewport: 3** (Steakhouse Financial, Veda, Gauntlet — 2 full + 1 partial; table header top at 939px, first row top at 968px), vs **1 partial row before** the polish (only rank 1 cut off at the bottom). That is +2 rows, as targeted. Note for reproducibility: the stock `--screenshot` flag of this Chromium build fails at startup (needs a Hatch WebGL domain-policy file); screenshots were taken via CDP with `Emulation.setDeviceMetricsOverride` 1440×1100 — without the override the window reports a 963px viewport, which is why the first verification pass miscounted visible rows and was re-run correctly.

### Screenshots re-rendered (1440×1100, offline, from the submitted `out/dashboard/`)
- `screenshots/1-board.png` — 253,943 bytes (248K) — ChainStreet layout after polish: 4+4 integrity grid, single top-bar theme toggle, no sidebar toggle, tighter hero/lede/integrity/filter, 3 board rows visible (Steakhouse, Veda, Gauntlet).
- `screenshots/2-detail.png` — 352,799 bytes — Steakhouse Financial drawer (re-rendered; unchanged content, headings readable).
- `screenshots/3-filtered.png` — 249,503 bytes — Lending filter, 13 rows shown, Curvance first.
- All three under the 524,288-byte cap; hashes identical between `screenshots/` and `out/screenshots/`; dossier rebuilt (1,218,128 bytes, schema `makefun/dossier/v1`) embedding the new images.

### What was kept
All of it: 758 total, 40 watchlist, 160 below-floor, 26 below-floor not ranked, 63 above-floor not watchlist, 53 not rankable, search, category filter, token-status tabs, sortable table, protocol detail, implied-value calculation, light mode (single top-bar toggle), integrity strip, distribution bar, watchlist meter 40/40, Excluded tab, validation section, farm budget (reward still "Unknown — airdrop NOT guaranteed"). No external fonts/CDN/images; system fonts only; no network.

### Still needs Nada before submit (not done)
Same as section 5: final review of this polished UI/screenshots, then `bundle --dry-run` to confirm the recorded sessions (top-level + all subagents + system prompt) are detected before any push — paid-place eligibility must be proven by the dry run, not assumed — then push to GitHub from her account and submit to make.fun before Mon Dec 14, 2026 17:00 WIB. No push and no submit were done here.

## 9. Reconciliation 132, integrity sentence, 1440x1440 screenshots, git commit (Dec 11, 2026)

### Task 1 — Reconciliation, computed from the build data (snapshot.json + out/data.js accounting, never hand-written)

Definitions used (from lib/model.ts): pre-token means mcap_usd, gecko_id and symbol are all null; rankable means pre-token and not CEX and not a versioned sub-pool name. Floor is $50,000,000 TVL.

- Not rankable total: 53. Above the floor: **29**. Below the floor: **24**. 29 + 24 = 53.
- Tokenless at or above the floor: 40 watchlist + 63 above-floor-not-watchlist + 29 above-floor not-rankable = **132**. The check passes exactly; no number was changed to force a fit. Excluded by the house rule above the floor: 132 - 40 = 92 (63 + 29).
- Cross-check: the same split (29 above / 24 below, 132 total) comes out of out/data.js accounting (non_rankable_list) as well as from snapshot.json directly.

Not rankable BELOW the floor, first 24, TVL descending:
1. BigONE — $46,299,338
2. Coin8 — $43,598,429
3. Zoomex — $43,462,874
4. Niza — $41,818,593
5. Aera V2 — $40,478,203
6. OrangeX — $37,991,385
7. Byte Exchange — $34,064,718
8. BDEX V3 — $30,543,993
9. Rysk V12 — $28,456,225
10. Metric V1 — $24,619,534
11. Bucket Protocol V2 — $24,102,761
12. Okcoin — $21,070,991
13. Hibt — $17,938,402
14. BitVenus — $16,150,696
15. Hotcoin — $9,645,466
16. Bitlo — $9,592,784
17. Privacy Pools V1 — $8,517,742
18. HashKey Global — $8,375,779
19. BulbaSwap V3 — $7,919,991
20. LBank — $7,216,056
21. LeveX — $7,147,183
22. PotatoSwap V2 — $6,802,013
23. NBX — $6,641,582
24. Royco V2 — $6,436,246

Not rankable ABOVE the floor, first 29, TVL descending:
1. Bybit — $13,824,458,555
2. Bitfinex — $12,570,924,793
3. Robinhood — $12,173,647,267
4. Bitget — $5,514,291,040
5. Gemini — $4,508,154,485
6. Bitstamp — $3,846,685,048
7. HTX — $3,748,907,902
8. Deribit — $3,327,937,264
9. KuCoin — $2,385,373,011
10. Crypto-com — $1,920,527,301
11. HashKey Exchange — $1,304,101,212
12. Poloniex — $821,121,567
13. OSL Exchange — $603,794,495
14. BingX — $508,290,917
15. Indodax — $440,186,252
16. Korbit — $434,884,665
17. RocketSwap Anubis V2 — $350,253,227
18. Bitvavo — $326,551,262
19. Bitunix — $262,067,854
20. Aera V3 — $164,751,329
21. CoinDCX — $144,889,104
22. Pionex — $104,484,412
23. Bitrue — $104,131,385
24. Ourbit — $98,527,523
25. VALR — $85,706,223
26. BloFin — $72,067,498
27. Toobit — $60,844,288
28. BYDFi — $59,939,371
29. Coinstore — $50,230,704

Note: by the dashboard's own reason labels, the above-floor not-rankable group is 27 CEX and 2 versioned sub-pools (RocketSwap Anubis V2, Aera V3); the below-floor group is 15 CEX and 9 versioned sub-pools.

### Task 2 — Integrity sentence (runtime-computed, no new component)

Added one plain-text sentence inside the existing integrity strip, directly after the accounting equation line, as a `p.sub` element. It is computed at render time from DATA.accounting: count of non_rankable_list entries with tvl_usd >= DATA.floor_usd (29), plus watchlist_ranked (40) plus above_floor_not_watchlist (63) = 132; excluded = 132 - 40 = 92. Rendered text verified in the browser: "132 tokenless protocols at or above the floor: 40 on the watchlist and ranked, 92 excluded by the house rule and not ranked." No number in the sentence is hard-coded; if the data changed, the sentence would change with it. Cost: app.js grew 42,730 -> 43,163 bytes (+433).

### Task 3 — Screenshots, 1440x1440, real browser

Method (for the bundle notes): headless Chromium 158 at /opt/meta-chromium/chrome, driven via CDP from a Node script (/tmp/shot1440.mjs) in this VM session. Page URL file:///home/hatch/workspace/token-radar-v2/out/dashboard/index.html, no network. Viewport set with Emulation.setDeviceMetricsOverride to 1440x1440, deviceScaleFactor 1. Captured with Page.captureScreenshot as PNG. The stock --screenshot flag of this Chromium build fails at startup (needs a Hatch WebGL domain-policy file); the working route was CDP with --hatch-webgl-allowed-domains-file=/tmp/webgl-policy.txt and its SHA-256. Interactions were real clicks/changes in the live page (hero card click opens the drawer; category select change to Lending). For 3-filtered.png the page was scrolled 300px before capture so all 13 Lending rows fit in the 1440px viewport with the filter control still visible; nothing was composited or hand-assembled. Two full render runs were made; 1-board.png and 2-detail.png came out byte-identical across both runs, 3-filtered.png differs only because the second run added the 300px scroll.

- screenshots/1-board.png — 324,384 bytes — meter 40/40, accounting strip with the 132 sentence, 9 ranking rows visible (Steakhouse Financial, Veda, Gauntlet, USDD, Nonce Capital, Bittensor dTAO, Upshift, RockawayX, OnRe).
- screenshots/2-detail.png — 408,813 bytes — Steakhouse Financial drawer, all 7 farm steps fully visible (steps 1-7, Budget step 7 fully in frame), plus value breakdown and risk assessment.
- screenshots/3-filtered.png — 275,802 bytes — Lending filter, "13 rows shown", all 13 rows visible (Curvance, Tydro, Current, Project 0, Mystic Finance Lending, Templar Lending, Flux Finance, Fira, marginfi Lending, Native Credit Pool, Vena Finance, BEND, Vesu).
- All three under the 524,288-byte cap; hashes identical between screenshots/ and out/screenshots/.

### Task 4 — Named functions

Verified present in v2 source: fitInputs, scoreOf, looTable in dashboard/app.js; quadraticForm in dashboard/app.js and lib/model.ts; farmSteps (the farm-plan maker) in lib/model.ts. All five names are now also mentioned in README.md, in "The value model" section.

### Task 5 — Git

Repo-local identity set to match the v1 commit author exactly (repo-local config only; global config untouched, it had no identity set): user.name "rizq4dler", user.email "158709808+rizq4dler@users.noreply.github.com". One commit for this task (see git log below). baseline/ left untracked, as instructed. No push.

### Task 6 — Numbers (see report)

Dashboard source total 64,867 / 65,536 bytes (453 + 21,251 + 43,163), headroom 669 bytes. board.json SHA-256 c70b4d74caf36f9eb980662b5eb69f4fe074a9e3581103c0d170a384e5d4363b, 200 rows. Dossier rebuilt 1,218,562 bytes, schema makefun/dossier/v1, dossier text 65,133 bytes, no cut marker.

### Task 7 — Cleanliness counts (counts only, no values shown)

Case-insensitive occurrence counts of the three phrases across the 5 session files (top-level + 4 v2 subagents): "seed phrase" 55, "private key" 61, "API key" 125. Per file, in the same order as listed in the task: "seed phrase" [34, 10, 4, 4, 3]; "private key" [36, 18, 4, 2, 1]; "API key" [75, 28, 4, 7, 11]. These are counts of the phrases appearing in the text (mostly in warnings not to share them); no matched text or value is shown here.
