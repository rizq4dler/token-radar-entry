# V5 summary

Presentation-only revision on top of v4 commit 2eabf77. The ranking model
(`lib/model.ts`), `package.json`, `vendor/`, and the board are unchanged:
`board.json` SHA256
`f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975`,
identical to v3 and v4. Watchlist 40/40, 200 rows, runtime about 3 s.

## Why

Dev judge scores: v3 0.919694, v4 0.893219, intervals overlapping.
Hypothesis (not proof): the v4 evidence-poster cover replaced the v3
product terminal and foregrounded the model's own weaknesses, so a
pairwise screenshot judge could read it as the weaker entry despite the
identical board. Sampling noise is also plausible.

## Changes

- Dashboard returns to the v3 terminal: search, ticker, top-4 cards,
  accounting infographics, ranked table, detail drawer, filters.
- New compact proof strip under the top-4 cards, computed from `data.js`
  at render time: odds AUC 0.705 vs TVL-only 0.480 (leave-category-out),
  Brier 0.218 vs base-rate 0.248 (lower wins), watchlist covered 40/40,
  median farm break-even $10.19 (cost only, reward unknown).
- Larger headline (34px) and card numbers (27px); shorter lede stating
  "Fixture snapshot as of 2026-11-14. Odds are a cohort proxy, not a
  launch probability."
- Methodology text tightened so the dashboard source fits the dossier
  text cap whole: 65,279 of 65,536 bytes, no cut marker (v4 was cut).
- Screenshots re-rendered from the real dashboard in headless Chromium
  (CDP, file://, 1440x1440, real clicks: hero card detail, Lending
  filter), no compositing. Sizes under the 524,288-byte cap.

## Honesty labels kept

Fixture snapshot as of 2026-11-14 (not live); records no token; odds are
a cohort proxy, not a launch probability; leave-category-out and
pseudo-temporal, never walk-forward; farm economics are cost and
conditional break-even with reward unknown. No other entrant's numbers,
wording, layout, or code copied.
