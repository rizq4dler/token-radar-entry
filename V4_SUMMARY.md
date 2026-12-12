# v4 summary — evidence cover, same board

v4 changes presentation and adds display-only odds term evidence. The ranking
model and `board.json` are unchanged: SHA256
`f72839e72f29c4cd7d023bf7e1ceb247c9d985c6323180b17e2c821cc4432975`,
verified after every code change in a clean build. Watchlist 40/40.

## Cover (dashboard top, real render)

Layout A: few elements, large numbers, minimum 18px text, key numbers
40–64px, designed to stay readable downscaled to 1024px and 768px.
Order: title and ranking definition; 758 accounting lanes
(416 tokened + 342 pre-token = 40 watchlist + 160 below-floor ranked +
26 below-floor not ranked + 63 above-floor not watchlist + 53 not rankable);
top-5 board strip (name, expected value, odds; rows are real buttons opening
the detail view); token odds leave-category-out pooled n=306
(AUC 0.705 vs TVL-only 0.480; Brier 0.218 vs base-rate 0.248 vs TVL-only
0.251; mature cohort n=394, base rate 0.561, cohort proxy
P(tokened | listed ≥12m), not a launch date); value validation stated
honestly (Huber leave-one-out RMSE ln 2.073, n=118, R² 0.091, 33.9% within
2×; TVL-only RMSE ln 2.040 wins; nominal 68% interval covered 67.8% nested
leave-one-out); value terms kept/out with bootstrap 95% CI (only log_tvl
distinct from zero; growth and age out); farm cost only with reward unknown
(cheap 81, costed 61, expensive 58, break-even median $10.19 if a reward
exists). No rank-range coverage is presented as calibration. Which
screenshot file is the judged image is belum diverifikasi (unverified), so
1-board.png is the main cover and 2-detail.png / 3-filtered.png are readable
standalone. Screenshots are real dashboard renders via real clicks in
headless Chromium, no compositing, no separate poster page.

## Odds term evidence (new, display only)

`lib/odds_terms.ts` (new file; `lib/model.ts` untouched) computes, on the
same mature cohort: bootstrap 95% coefficient CIs (500 draws, fixed seed),
leave-category-out drop-one-term ablation, and a seeded placebo term
(uniform(0,1) feature from a fixed-seed Mulberry32 PRNG in slug order,
rejected when its CI includes zero and |Brier delta| < 0.002). Results are
stored in `data.js` as `odds_terms`, not in `board.json` or dossier text.
Two clean builds produced byte-identical `data.js`.

Honest results: only log_age_years is distinct from zero
(1.908, CI [1.416, 2.534]; dropping it worsens LCO Brier by +0.0366).
log_tvl (0.121, CI [-0.013, 0.268]), growth_fraction (-1.240,
CI [-4.287, 1.198]) and log1p_chains (-0.017, CI [-0.298, 0.298]) are not
distinct from zero, and dropping each slightly improves LCO Brier
(deltas -0.0007, -0.0016, -0.0026). The placebo is rejected
(estimate -0.317, CI [-1.131, 0.422], Brier delta +0.0012). The ablation
full-model LCO Brier here is 0.2185 vs 0.2182 in model.ts validation;
the small difference is fold refit domain handling, stated not hidden.

## Proxy tests (proxy, bukan juri asli)

Readability and blind A/B v3-vs-v4 proxy tests were run with subagents;
results are recorded in the session handoff, not claimed as judge evidence.

Revision round: farm cost block (cheap/costed/expensive counts and
break-even median, cost only, reward unknown) moved into the cover's
bottom-left card from board data; odds card now states the
pseudo-temporal caveat (odds Brier vs base rate, from
odds_validation.pseudo_temporal) that it does not beat base rate.
Dashboard source was compacted (whitespace and CSS variable names)
and a few methodology sentences shortened so the dossier text fits
whole under 65,536 bytes with no cut marker.
