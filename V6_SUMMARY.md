# V6 summary

Last revision before the deadline, on top of v5 commit cce048d. Ranking and
board unchanged: `board.json` SHA256
`f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975`,
identical to v3, v4 and v5. Watchlist 40/40, 200 rows, runtime about 3 s.

## Why

Dev judge scores: v3 0.919694, v4 0.893219, v5 0.903325, intervals
overlapping. Hypothesis (not proof): in a pairwise screenshot comparison
the validation contrast must be readable at thumbnail size; in v5 the
proof strip was small and below the top-4 protocol cards.

## Changes

- Cover hero is now the validation duel at 58px: odds AUC 0.705 vs
  TVL-only 0.480 (leave-category-out, chance = 0.500), with lift
  top-quintile 1.46x vs base rate, capture@40 18.4% of the tokened
  cohort, and Brier 0.218 vs base 0.248 beside it.
- One punchline bar: watchlist 40/40 ranked, Spearman odds-vs-outcome
  0.353, median farm break-even $10.19 cost only with reward unknown,
  fixture snapshot, records no token.
- `lib/model.ts` oddsMetrics now also computes lift_top_quintile,
  capture_at_40 and spearman from the same fold pairs; no ranking,
  coefficient or board change (board hash verified identical).
- Dossier text 65,496 of 65,536 bytes, no cut marker. Screenshots
  re-rendered from the real dashboard in headless Chromium, 1440x1440,
  real clicks, each under the 524,288-byte cap. Cover checked readable
  shrunk to 360px: the AUC duel stays legible.

## Honesty labels kept

Fixture snapshot as of 2026-11-14 (not live); records no token; odds are
a cohort proxy, not a launch probability; leave-category-out and
pseudo-temporal, never walk-forward; farm economics are cost and
conditional break-even with reward unknown. No other entrant's numbers,
wording, layout, or code copied.
