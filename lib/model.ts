/**
 * Token launch radar model: fits a deterministic Huber IRLS log-linear
 * regression in natural-log market cap space on live-token protocols, evaluates
 * LOO cross-validation accuracy (within-2x/3x/5x, geometric bias, RMSE in
 * ln(USD)) with paired bootstrap uncertainty intervals against OLS and fixed
 * baselines, calibrates low/high prediction intervals on LOO coverage, and
 * scores pre-token protocols without any hardcoded protocol names.
 */

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.25,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
};

export const MODEL_VERSION = 'huber-odds-v3';
export const EARLY_ROWS = 160;
export const LIVE_ROWS = 24;
/** Annual foregone-yield rate used ONLY for the farm break-even cost (an
 * assumption, labelled in the dashboard/README — never a snapshot fact). */
export const FOREGONE_YIELD_ANNUAL = 0.04;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface CoefficientSummary {
  name: 'intercept' | 'log_tvl' | 'growth_fraction' | 'age_years';
  unit: string;
  estimate: number;
  boot_sd: number;
  ci95_low: number;
  ci95_high: number;
  distinct_from_zero_95pct: boolean;
}

export interface TrainingAudit {
  total_protocols: number;
  pre_token_count: number;
  non_pre_token_count: number;
  excluded_no_positive_mcap: number;
  excluded_no_positive_tvl: number;
  candidate_live_with_mcap_tvl: number;
  excluded_cex: number;
  excluded_versioned: number;
  training_sample_size: number;
  excluded_from_candidates: Array<{ slug: string; reason: 'CEX' | 'versioned' }>;
}

export interface HuberFit {
  sample_size: number;
  huber_k: number;
  iterations: number;
  converged: boolean;
  median_age_days: number;
  /** Training-domain bounds for growth_pct (percentage points) to avoid out-of-sample extrapolation spikes. */
  growth_domain_pct: [number, number];
  /** Robust residual scale in natural log units (MAD / 0.67449 of ln(USD)). */
  residual_scale_ln: number;
  /** Alias preserved for downstream compatibility (same value as residual_scale_ln). */
  residual_scale: number;
  /** Calibrated multiplier targeting nominal_coverage_pct on LOO normalized residuals. */
  interval_z: number;
  nominal_coverage_pct: number;
  /** [intercept, ln_tvl_usd, growth_fraction (change_7d_pct/100), age_years (age_days/365)] */
  coefficients: [number, number, number, number];
  /** (X^T W X)^-1 in feature space for leverage-adjusted intervals. */
  inv_xtwx: number[][];
  downweighted_count: number;
  target_unit: 'ln(mcap_usd)';
  growth_unit: 'fraction_of_100pct (clamped percentage points / 100)';
  age_unit: 'years (age_days / 365)';
}

export interface ErrorMetrics {
  n: number;
  /** Root-mean-square error in natural log units, ln(USD). */
  rmse_ln: number;
  /** Mean absolute error in natural log units, ln(USD). */
  mae_ln: number;
  /** Median absolute error in natural log units, ln(USD). */
  medae_ln: number;
  /** Share of LOO predictions within a multiplicative factor of 2x of actual mcap_usd. */
  within_2x_pct: number;
  /** Share of LOO predictions within a multiplicative factor of 3x of actual mcap_usd. */
  within_3x_pct: number;
  /** Share of LOO predictions within a multiplicative factor of 5x of actual mcap_usd. */
  within_5x_pct: number;
  /** Median ratio pred / actual (= exp(median(ln_pred - ln_actual))). < 1 means downward bias. */
  median_ratio_pred_to_actual: number;
  /** Geometric mean ratio exp(mean(ln_pred - ln_actual)). */
  geom_mean_ratio_pred_to_actual: number;
  r2_ln: number;
}

export interface BootstrapDiffCI {
  comparison: string;
  delta_rmse_ln: number;
  ci95_low: number;
  ci95_high: number;
  p_two_sided: number;
  statistically_distinct_95pct: boolean;
}

export interface IntervalCoverageReport {
  nominal_coverage_pct: number;
  calibrated_z: number;
  /** Nested LOO coverage where fold i uses z calibrated solely on the other n-1 LOO residuals. */
  nested_loo_coverage_pct: number;
  /** In-sample LOO coverage at calibrated_z. */
  loo_coverage_pct: number;
  /** Reference empirical LOO coverage at Gaussian IQR z = 0.67449 (nominal 50%). */
  loo_coverage_at_z_50pct: number;
}

export interface OddsFit {
  /** Logistic regression on the mature cohort (see selectOddsCohort). */
  sample_size: number;
  tokened: number;
  pre_token: number;
  base_rate: number;
  /** [intercept, log_tvl, growth_fraction, log_age_years, log1p_chains] */
  coefficients: [number, number, number, number, number];
  /** Feature means used only for display; scoring uses raw features. */
  feature_means: [number, number, number, number];
  median_age_days: number;
  growth_domain_pct: [number, number];
  /** Age domain of the cohort, in days — scoring clamps age into this
   * range so a protocol listed <12m ago is not extrapolated far outside
   * the training domain (its log-age is floored at 12 months). */
  age_domain_days: [number, number];
  /** Cohort definition, so the reader can see what "12-month" means here. */
  cohort_definition: string;
  iterations: number;
  converged: boolean;
}

export interface OddsFoldMetrics {
  label: string;
  n: number;
  tokened: number;
  base_rate: number;
  auc: number;
  brier: number;
  brier_base_rate: number;
  brier_tvl_only: number;
  auc_tvl_only: number;
  log_loss: number;
  mean_predicted: number;
  /** Tokened rate in the top odds quintile / base rate (same fold). */
  lift_top_quintile: number;
  /** Share of tokened cohort captured in the top 40 by odds (same fold). */
  capture_at_40: number;
  /** Spearman rank correlation, odds vs tokened label (same fold). */
  spearman: number;
}

export interface OddsValidationReport {
  /** Held-out folds. Like the value model, these are distribution-shift
   * tests on one snapshot — never a walk-forward claim. */
  leave_category_out: { pooled: OddsFoldMetrics; by_category: OddsFoldMetrics[] };
  pseudo_temporal: OddsFoldMetrics[];
  /** In-sample (full-cohort fit) numbers, labelled as such. */
  in_sample: OddsFoldMetrics;
}

export interface LooComparison {
  sample_size: number;
  rmse_unit: 'ln(USD)';
  huber_irls: ErrorMetrics;
  ols_log: ErrorMetrics;
  fixed_multiple: ErrorMetrics;
  starter_heuristic: ErrorMetrics;
  /** Tested separately without forcing coefficient signs in the main model. */
  huber_tvl_only: ErrorMetrics;
  /** Tested separately: refit dropping negative growth/age slopes when negative in fold. */
  huber_nonneg_growth_age: ErrorMetrics;
  rmse_diff_bootstrap: {
    huber_minus_ols: BootstrapDiffCI;
    huber_minus_fixed: BootstrapDiffCI;
    ols_minus_fixed: BootstrapDiffCI;
  };
  coefficient_bootstrap: CoefficientSummary[];
  interval_coverage: IntervalCoverageReport;
  huber_beats_fixed_rmse: boolean;
  huber_beats_fixed_mae: boolean;
  huber_beats_fixed_medae: boolean;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  /** Expected value = Huber value-if-launched x launch odds. This is the
   * ranking field: board.json is sorted descending by this value. */
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  /** Huber value if the token launches (before multiplying by odds). */
  huber_implied_value_usd: number;
  huber_implied_low_usd: number;
  huber_implied_high_usd: number;
  /** Peer-calibrated 12-month launch odds (cohort proxy, see OddsFit). */
  launch_odds_12m: number;
  /** Bootstrap (100 deterministic refits) rank range, 10th/90th pct, and median. */
  bootstrap_rank_p10: number | null;
  bootstrap_rank_p90: number | null;
  bootstrap_rank_median: number | null;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    log_tvl_elasticity?: number;
    huber_residual_scale_ln?: number;
    prediction_leverage?: number;
  };
  farm_steps: string[];
}

export interface FarmBudget {
  capital_usd: number;
  gas_usd: number;
  hold_days: number;
  active_minutes: number;
  /** The launch reward is not in the snapshot: never invent one. */
  reward: 'unknown';
  /** Capital locked + gas spent (outlay, not a loss — capital is returned on exit). */
  total_outlay_usd: number;
  /** Gas + foregone yield on locked capital at 4%/yr (assumption, see FOREGONE_YIELD_ANNUAL). */
  foregone_yield_usd: number;
  /** Reward a farmer must receive to break even on cost alone. */
  break_even_reward_usd: number;
  /** Break-even cost per active hour (cost side only; reward is unknown). */
  cost_per_active_hour_usd: number;
  verdict: 'cheap' | 'costed' | 'expensive';
  verdict_text: string;
}

export interface AccountingEntry {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

export interface Accounting {
  total_protocols: number;
  tokened: number;
  pre_token: number;
  /** Board rows: watchlist (40) + below-floor early (160). */
  watchlist_ranked: number;
  below_floor_ranked: number;
  below_floor_not_ranked: number;
  above_floor_not_watchlist: number;
  non_rankable_pre_token: number;
  live_set_aside: number;
  tokened_not_shown: number;
  above_floor_not_watchlist_list: AccountingEntry[];
  below_floor_not_ranked_list: AccountingEntry[];
  non_rankable_list: AccountingEntry[];
}

export interface GroupedFoldMetrics {
  label: string;
  n: number;
  huber_rmse_ln: number;
  huber_r2_ln: number;
  huber_within_2x_pct: number;
  tvl_only_rmse_ln: number;
  tvl_only_r2_ln: number;
  tvl_only_within_2x_pct: number;
}

export interface ValidationReport {
  /** Grouped cross-validation and pseudo-temporal splits. Both are
   * distribution-shift tests: there is only one snapshot, so no
   * walk-forward claim is possible. */
  leave_category_out: { pooled: GroupedFoldMetrics; by_category: GroupedFoldMetrics[] };
  pseudo_temporal: GroupedFoldMetrics[];
  rank_stability: {
    rankable_n: number;
    spearman_rho_full_vs_tvl_only: number;
    top40_overlap_full_vs_tvl_only: number;
    top40_n: number;
  };
  /** Expected-value (Huber x odds) ranking vs the Huber-only and TVL-only rankings. */
  rank_stability_expected?: {
    rankable_n: number;
    spearman_rho_expected_vs_huber: number;
    top40_overlap_expected_vs_huber: number;
    spearman_rho_expected_vs_tvl_only: number;
    top40_overlap_expected_vs_tvl_only: number;
    top40_n: number;
  };
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  huber_implied_value_usd: number;
  huber_implied_low_usd: number;
  huber_implied_high_usd: number;
  launch_odds_12m: number;
  bootstrap_rank_p10: number | null;
  bootstrap_rank_p90: number | null;
  bootstrap_rank_median: number | null;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  log_tvl_elasticity: number | null;
  huber_residual_scale_ln: number | null;
  prediction_leverage: number | null;
  farm_steps: string[];
  farm_budget: FarmBudget;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  training_audit?: TrainingAudit;
  huber_fit?: HuberFit;
  loo_comparison?: LooComparison;
  odds_fit?: OddsFit;
  odds_validation?: OddsValidationReport;
  limitations?: string[];
  /** Runtime-computed accounting of all 758 snapshot protocols. */
  accounting?: Accounting;
  /** Grouped / pseudo-temporal validation, computed at build time. */
  validation?: ValidationReport;
}

export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const MS_PER_DAY = 86_400_000;
const MAX_IMPLIED_USD = 100_000_000_000_000;
const HUBER_TUNING_K = 1.345;
const MAD_TO_SIGMA = 0.6744897501960817;
const NOMINAL_COVERAGE_PCT = 68;
const MIN_TRAINING_ROWS = 8;
const BOOTSTRAP_COEFF_DRAWS = 500;
const BOOTSTRAP_DIFF_DRAWS = 2000;
const DETERMINISTIC_SEED = 0x52414432;
const VERSION_SUFFIX_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export const MODEL_LIMITATIONS: readonly string[] = [
  'The model has low explanatory power: in the leave-one-out test on live protocols, TVL carries most of the small signal with an R2 (ln) of about 0.09; Huber IRLS is only slightly better than the flat baseline (RMSE difference -0.16 ln, 95% CI -0.31 to -0.01), while seven-day growth and age are not statistically distinct from zero.',
  'Typical error is still wide: in the leave-one-out test only 33.9% of predictions fall within 2x, 45.8% within 3x, and 57.6% within 5x of the actual value, with a LOO RMSE of 2.07 ln units, so the 68% low/high range is an uncertainty indicator and not a price target.',
  'Training-data bias warning: parameters are fitted only on protocols that already have a token with positive mcap_usd (excluding CEX and versioned sub-pools); pre-token protocols may never launch a token or may launch with a different FDV structure.',
  'Launch odds are a cohort proxy, not a verified launch-date probability: the snapshot carries no token launch date, so the odds model is fitted on protocols listed at least 12 months before the snapshot, with label = tokened by the snapshot date. A protocol listed less than 12 months ago is excluded from the odds fit (censored). Expected value = value-if-launched x odds.',
  'Farm break-even uses a 4% annual foregone-yield assumption on locked capital (labelled, not a snapshot fact). The airdrop reward itself is unknown and never estimated: the farm verdict is a cost verdict only.',
];

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function roundTo(value: number, decimals: number): number {
  const scale = 10 ** decimals;
  return Math.round(value * scale) / scale;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function computeMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function computeQuantile(values: readonly number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = clamp(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

function dot(a: readonly number[], b: readonly number[]): number {
  let acc = 0;
  for (let i = 0; i < a.length; i++) acc += a[i]! * b[i]!;
  return acc;
}

/** Deterministic Mulberry32 PRNG for reproducible bootstrap intervals (never uses wall time or Math.random). */
function createSeededRng(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Whole elapsed days between `listedAt` and `asOf`, clamped at zero. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const endMs = Date.parse(`${asOf}T00:00:00Z`);
  const startMs = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(endMs) || !Number.isFinite(startMs)) return null;
  return Math.max(0, Math.floor((endMs - startMs) / MS_PER_DAY));
}

/** True when no token identifier or market cap is recorded in the snapshot. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Pre-token protocols eligible for radar ranking (excludes CEXs and versioned sub-pools). */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSION_SUFFIX_RE.test(p.name);
}

/** Audit how snapshot protocols filter down to the live-token regression training set. */
export function auditTrainingSelection(protocols: readonly SnapshotProtocol[]): TrainingAudit {
  const preCount = protocols.filter(isPreToken).length;
  const nonPre = protocols.filter((p) => !isPreToken(p));
  const withPositiveMcap = nonPre.filter(
    (p) => p.mcap_usd !== null && Number.isFinite(p.mcap_usd) && p.mcap_usd > 0,
  );
  const candidates = withPositiveMcap.filter((p) => Number.isFinite(p.tvl_usd) && p.tvl_usd > 0);
  const excluded: Array<{ slug: string; reason: 'CEX' | 'versioned' }> = [];
  let cexCount = 0;
  let versionedCount = 0;
  let kept = 0;

  for (const p of [...candidates].sort((a, b) => compareStrings(a.slug, b.slug))) {
    if (p.category === 'CEX') {
      cexCount++;
      excluded.push({ slug: p.slug, reason: 'CEX' });
    } else if (VERSION_SUFFIX_RE.test(p.name)) {
      versionedCount++;
      excluded.push({ slug: p.slug, reason: 'versioned' });
    } else {
      kept++;
    }
  }

  return {
    total_protocols: protocols.length,
    pre_token_count: preCount,
    non_pre_token_count: nonPre.length,
    excluded_no_positive_mcap: nonPre.length - withPositiveMcap.length,
    excluded_no_positive_tvl: withPositiveMcap.length - candidates.length,
    candidate_live_with_mcap_tvl: candidates.length,
    excluded_cex: cexCount,
    excluded_versioned: versionedCount,
    training_sample_size: kept,
    excluded_from_candidates: excluded,
  };
}

/** Live-token protocols suitable for fitting market cap vs snapshot fundamentals. */
export function selectLiveTrainingSet(protocols: readonly SnapshotProtocol[]): SnapshotProtocol[] {
  return protocols
    .filter(
      (p) =>
        !isPreToken(p) &&
        p.mcap_usd !== null &&
        Number.isFinite(p.mcap_usd) &&
        p.mcap_usd > 0 &&
        Number.isFinite(p.tvl_usd) &&
        p.tvl_usd > 0 &&
        p.category !== 'CEX' &&
        !VERSION_SUFFIX_RE.test(p.name),
    )
    .sort((a, b) => compareStrings(a.slug, b.slug));
}

function buildFeatureVector(
  p: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  medianAgeDays: number,
  growthDomainPct: readonly [number, number],
): { x: [number, number, number, number]; growthPct: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const rawGrowth = finiteOr(p.change_7d, 0);
  const growthPct = clamp(
    clamp(rawGrowth, model.growth_floor, model.growth_cap),
    growthDomainPct[0],
    growthDomainPct[1],
  );
  const safeTvl = Math.max(1, p.tvl_usd);
  const ageForModel = age ?? medianAgeDays;
  const x: [number, number, number, number] = [
    1,
    Math.log(safeTvl),
    growthPct / 100,
    Math.max(0, ageForModel) / 365,
  ];
  return { x, growthPct, age };
}

/** Solve `A * x = b` via Gaussian elimination with partial pivoting. */
function solveLinearSystem(matrix: readonly (readonly number[])[], rhs: readonly number[]): number[] {
  const dim = matrix.length;
  const aug = matrix.map((row, idx) => [...row, rhs[idx]!]);

  for (let col = 0; col < dim; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col]![col]!);
    for (let r = col + 1; r < dim; r++) {
      const cand = Math.abs(aug[r]![col]!);
      if (cand > maxAbs) {
        maxAbs = cand;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) {
      throw new Error('Singular normal equations matrix in regression solver');
    }
    if (pivotRow !== col) {
      const tmp = aug[col]!;
      aug[col] = aug[pivotRow]!;
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col]![col]!;
    for (let j = col; j <= dim; j++) aug[col]![j]! /= pivot;

    for (let r = 0; r < dim; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]!;
      if (factor === 0) continue;
      for (let j = col; j <= dim; j++) {
        aug[r]![j]! -= factor * aug[col]![j]!;
      }
    }
  }

  return aug.map((row) => row[dim]!);
}

function invertMatrix(matrix: readonly (readonly number[])[]): number[][] {
  const dim = matrix.length;
  const cols: number[][] = [];
  for (let j = 0; j < dim; j++) {
    const unit = new Array<number>(dim).fill(0);
    unit[j] = 1;
    cols.push(solveLinearSystem(matrix, unit));
  }
  const inv = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      inv[r]![c] = cols[c]![r]!;
    }
  }
  return inv;
}

function solveWeightedLeastSquares(
  X: readonly (readonly number[])[],
  y: readonly number[],
  weights: readonly number[],
  ridge = 1e-8,
): { beta: number[]; xtwx: number[][] } {
  const n = X.length;
  const p = X[0]!.length;
  const xtwx = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xtwy = new Array<number>(p).fill(0);

  for (let i = 0; i < n; i++) {
    const w = weights[i]!;
    const xi = X[i]!;
    const yi = y[i]!;
    for (let j = 0; j < p; j++) {
      const wxij = w * xi[j]!;
      xtwy[j]! += wxij * yi;
      for (let k = 0; k < p; k++) {
        xtwx[j]![k]! += wxij * xi[k]!;
      }
    }
  }
  for (let j = 1; j < p; j++) {
    xtwx[j]![j]! += ridge;
  }

  return { beta: solveLinearSystem(xtwx, xtwy), xtwx };
}

function identityMatrix(dim: number): number[][] {
  return Array.from({ length: dim }, (_, r) =>
    Array.from({ length: dim }, (__, c) => (r === c ? 1 : 0)),
  );
}

function quadraticForm(x: readonly number[], mat: readonly (readonly number[])[]): number {
  let total = 0;
  for (let i = 0; i < x.length; i++) {
    let rowSum = 0;
    for (let j = 0; j < x.length; j++) {
      rowSum += mat[i]![j]! * x[j]!;
    }
    total += x[i]! * rowSum;
  }
  return Math.max(0, total);
}

/** Core IRLS Huber solver on an already-prepared training subset (used for main fit, LOO, and bootstrap). */
function fitHuberCore(
  train: readonly SnapshotProtocol[],
  asOf: string,
  model: ModelConstants,
  k = HUBER_TUNING_K,
  maxIter = 60,
  tol = 1e-8,
): Omit<HuberFit, 'interval_z' | 'nominal_coverage_pct'> {
  if (train.length < MIN_TRAINING_ROWS) {
    return {
      sample_size: train.length,
      huber_k: k,
      iterations: 0,
      converged: false,
      median_age_days: model.unknown_age_days,
      growth_domain_pct: [model.growth_floor, model.growth_cap],
      residual_scale_ln: 1,
      residual_scale: 1,
      coefficients: [Math.log(Math.max(1e-6, model.base_multiple)), 1, 0, 0],
      inv_xtwx: identityMatrix(4).map((row) => row.map((v) => v * 0.05)),
      downweighted_count: 0,
      target_unit: 'ln(mcap_usd)',
      growth_unit: 'fraction_of_100pct (clamped percentage points / 100)',
      age_unit: 'years (age_days / 365)',
    };
  }

  const clampedGrowths = train.map((p) => clamp(finiteOr(p.change_7d, 0), model.growth_floor, model.growth_cap));
  const growthDomain: [number, number] = [
    Math.min(...clampedGrowths),
    Math.max(...clampedGrowths),
  ];

  const knownAges = train
    .map((p) => ageDays(asOf, p.listed_at))
    .filter((d): d is number => d !== null);
  const medianAgeDays = knownAges.length > 0 ? computeMedian(knownAges) : model.unknown_age_days;

  const X = train.map((p) => buildFeatureVector(p, asOf, model, medianAgeDays, growthDomain).x);
  const y = train.map((p) => Math.log(p.mcap_usd!));

  let weights = new Array<number>(train.length).fill(1);
  let { beta, xtwx } = solveWeightedLeastSquares(X, y, weights);
  let iterations = 0;
  let converged = false;
  let residualScale = 1;

  for (let iter = 1; iter <= maxIter; iter++) {
    iterations = iter;
    const residuals = X.map((xi, i) => y[i]! - dot(xi, beta));
    const medRes = computeMedian(residuals);
    const mad = computeMedian(residuals.map((r) => Math.abs(r - medRes)));
    residualScale = Math.max(1e-6, mad / MAD_TO_SIGMA);
    const cutoff = k * residualScale;

    weights = residuals.map((r) => {
      const absR = Math.abs(r);
      return absR <= cutoff ? 1 : cutoff / absR;
    });

    const next = solveWeightedLeastSquares(X, y, weights);
    const maxStep = Math.max(...next.beta.map((v, idx) => Math.abs(v - beta[idx]!)));
    beta = next.beta;
    xtwx = next.xtwx;
    if (maxStep < tol) {
      converged = true;
      break;
    }
  }

  const finalResiduals = X.map((xi, i) => y[i]! - dot(xi, beta));
  const finalMed = computeMedian(finalResiduals);
  const finalMad = computeMedian(finalResiduals.map((r) => Math.abs(r - finalMed)));
  residualScale = Math.max(1e-6, finalMad / MAD_TO_SIGMA);

  const downweightedCount = weights.filter((w) => w < 0.999).length;
  const invXtwx = invertMatrix(xtwx);
  const scaleRounded = roundTo(residualScale, 6);

  return {
    sample_size: train.length,
    huber_k: k,
    iterations,
    converged,
    median_age_days: roundTo(medianAgeDays, 2),
    growth_domain_pct: [roundTo(growthDomain[0], 4), roundTo(growthDomain[1], 4)],
    residual_scale_ln: scaleRounded,
    residual_scale: scaleRounded,
    coefficients: [
      roundTo(beta[0]!, 8),
      roundTo(beta[1]!, 8),
      roundTo(beta[2]!, 8),
      roundTo(beta[3]!, 8),
    ],
    inv_xtwx: invXtwx,
    downweighted_count: downweightedCount,
    target_unit: 'ln(mcap_usd)',
    growth_unit: 'fraction_of_100pct (clamped percentage points / 100)',
    age_unit: 'years (age_days / 365)',
  };
}

/** Fit Huber IRLS on a subset of features (used for separate sign-constrained / TVL-only LOO checks). */
function fitHuberOnDesign(X: readonly (readonly number[])[], y: readonly number[], k = HUBER_TUNING_K): number[] {
  let w = new Array<number>(X.length).fill(1);
  let { beta } = solveWeightedLeastSquares(X, y, w);
  for (let iter = 0; iter < 60; iter++) {
    const res = X.map((xi, i) => y[i]! - dot(xi, beta));
    const med = computeMedian(res);
    const scale = Math.max(1e-6, computeMedian(res.map((r) => Math.abs(r - med))) / MAD_TO_SIGMA);
    const cutoff = k * scale;
    w = res.map((r) => (Math.abs(r) <= cutoff ? 1 : cutoff / Math.abs(r)));
    const next = solveWeightedLeastSquares(X, y, w);
    const maxStep = Math.max(...next.beta.map((v, idx) => Math.abs(v - beta[idx]!)));
    beta = next.beta;
    if (maxStep < 1e-8) break;
  }
  return beta;
}

/**
 * Fit the Huber IRLS model on live-token protocols and calibrate `interval_z`
 * from empirical LOO normalized residuals so the claimed 68% nominal range
 * reflects actual out-of-sample dispersion.
 */
export function fitHuberIRLS(
  protocols: readonly SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
  options: { k?: number; maxIter?: number; tol?: number; skipCalibration?: boolean } = {},
): HuberFit {
  const train = selectLiveTrainingSet(protocols);
  const core = fitHuberCore(
    train,
    asOf,
    model,
    options.k ?? HUBER_TUNING_K,
    options.maxIter ?? 60,
    options.tol ?? 1e-8,
  );

  let calibratedZ = 1.0;
  if (!options.skipCalibration && train.length >= MIN_TRAINING_ROWS + 4) {
    const normAbs: number[] = [];
    for (let i = 0; i < train.length; i++) {
      const held = train[i]!;
      const sub = train.filter((_, idx) => idx !== i);
      const subCore = fitHuberCore(sub, asOf, model, core.huber_k, options.maxIter ?? 60, options.tol ?? 1e-8);
      const { x } = buildFeatureVector(held, asOf, model, subCore.median_age_days, subCore.growth_domain_pct);
      const yPred = dot(x, subCore.coefficients);
      const lev = quadraticForm(x, subCore.inv_xtwx);
      const se = subCore.residual_scale_ln * Math.sqrt(1 + lev);
      normAbs.push(Math.abs(Math.log(held.mcap_usd!) - yPred) / Math.max(1e-6, se));
    }
    calibratedZ = roundTo(computeQuantile(normAbs, NOMINAL_COVERAGE_PCT / 100), 4);
  }

  return {
    ...core,
    interval_z: calibratedZ,
    nominal_coverage_pct: NOMINAL_COVERAGE_PCT,
  };
}

/* ------------------------------------------------------------------ */
/* Launch odds (v3)                                                    */
/*                                                                     */
/* The snapshot carries no token launch date, so a literal "launched   */
/* within 12 months" label cannot be built without inventing a date.  */
/* The honest, derivable proxy is a mature cohort: protocols listed    */
/* at least 12 months before the snapshot, labelled tokened (=1) or    */
/* pre-token (=0) by the snapshot date. That is P(tokened | listed     */
/* >=12m ago, snapshot features) — NOT a verified 12-month launch      */
/* probability. Age is NOT a deterministic separator here: both        */
/* outcomes occur at every age >=12m, unlike the naive split           */
/* (tokened & age<=12m vs pre-token & age>12m), which would make age   */
/* perfectly separate the label and give a spurious AUC ~1.            */
/* Features use snapshot fields only: log TVL, clamped 7d growth,     */
/* log age in years, log(1+chain count). No category one-hot (too      */
/* many thin categories for the cohort size); category is instead      */
/* used as the leave-category-out validation split.                    */
/* ------------------------------------------------------------------ */

export const ODDS_COHORT_MIN_AGE_DAYS = 365;

export function selectOddsCohort(protocols: readonly SnapshotProtocol[], asOf: string): SnapshotProtocol[] {
  return protocols
    .filter((p) => {
      const age = ageDays(asOf, p.listed_at);
      return (
        age !== null &&
        age >= ODDS_COHORT_MIN_AGE_DAYS &&
        Number.isFinite(p.tvl_usd) &&
        p.tvl_usd > 0 &&
        p.category !== 'CEX' &&
        !VERSION_SUFFIX_RE.test(p.name)
      );
    })
    .sort((a, b) => compareStrings(a.slug, b.slug));
}

function oddsFeatureVector(
  p: SnapshotProtocol,
  asOf: string,
  medianAgeDays: number,
  growthDomainPct: readonly [number, number],
  ageDomainDays: readonly [number, number] = [365, 3650],
): [number, number, number, number, number] {
  const age = ageDays(asOf, p.listed_at);
  const ageDaysForModel = clamp(age ?? medianAgeDays, ageDomainDays[0], ageDomainDays[1]);
  const rawGrowth = finiteOr(p.change_7d, 0);
  const growthPct = clamp(
    clamp(rawGrowth, MODEL.growth_floor, MODEL.growth_cap),
    growthDomainPct[0],
    growthDomainPct[1],
  );
  return [
    1,
    Math.log(Math.max(1, p.tvl_usd)),
    growthPct / 100,
    Math.log(Math.max(1, ageDaysForModel) / 365),
    Math.log(1 + (p.chains?.length ?? 0)),
  ];
}

function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

function fitLogisticCore(
  train: readonly SnapshotProtocol[],
  asOf: string,
  medianAgeDays: number,
  growthDomainPct: readonly [number, number],
  ageDomainDays: readonly [number, number] = [365, 3650],
): { coefficients: [number, number, number, number, number]; iterations: number; converged: boolean } {
  const fallback: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  if (train.length < 20) return { coefficients: fallback, iterations: 0, converged: false };
  const X = train.map((p) => oddsFeatureVector(p, asOf, medianAgeDays, growthDomainPct, ageDomainDays));
  const y = train.map((p) => (isPreToken(p) ? 0 : 1));
  const base = y.reduce((s, v) => s + v, 0) / y.length;
  let beta = [Math.log(Math.max(1e-6, base / Math.max(1e-6, 1 - base))), 0, 0, 0, 0];
  let converged = false;
  let iterations = 0;
  for (let iter = 1; iter <= 50; iter++) {
    iterations = iter;
    const pHat = X.map((xi) => sigmoid(dot(xi, beta)));
    const grad = [0, 0, 0, 0, 0];
    const hess = Array.from({ length: 5 }, () => new Array<number>(5).fill(0));
    for (let i = 0; i < X.length; i++) {
      const w = Math.max(1e-9, pHat[i]! * (1 - pHat[i]!));
      const resid = y[i]! - pHat[i]!;
      for (let j = 0; j < 5; j++) {
        grad[j] += X[i]![j]! * resid;
        for (let k = 0; k < 5; k++) hess[j]![k]! += w * X[i]![j]! * X[i]![k]!;
      }
    }
    for (let j = 1; j < 5; j++) hess[j]![j]! += 1e-6;
    let step: number[];
    try {
      step = solveLinearSystem(hess, grad);
    } catch {
      return { coefficients: beta as [number, number, number, number, number], iterations, converged: false };
    }
    // Damping: halve the step if it would jump too far (separation guard).
    let scale = 1;
    while (scale > 1 / 16 && Math.max(...step.map((v) => Math.abs(v))) * scale > 5) scale /= 2;
    const next = beta.map((v, idx) => v + step[idx]! * scale);
    const maxStep = Math.max(...next.map((v, idx) => Math.abs(v - beta[idx]!)));
    beta = next;
    if (maxStep < 1e-8) { converged = true; break; }
  }
  return {
    coefficients: beta.map((v) => roundTo(v, 6)) as [number, number, number, number, number],
    iterations,
    converged,
  };
}

/** Fit the odds logistic on the mature cohort. Returns null-ish fit (all-zero
 * coefficients, sample_size 0) when the cohort is too small to fit honestly. */
export function fitOdds(
  protocols: readonly SnapshotProtocol[],
  asOf: string,
): OddsFit {
  const cohort = selectOddsCohort(protocols, asOf);
  const tokened = cohort.filter((p) => !isPreToken(p)).length;
  const preToken = cohort.length - tokened;
  const baseRate = cohort.length > 0 ? tokened / cohort.length : 0;
  const knownAges = cohort.map((p) => ageDays(asOf, p.listed_at)).filter((d): d is number => d !== null);
  const medianAgeDays = knownAges.length > 0 ? computeMedian(knownAges) : MODEL.unknown_age_days;
  const clampedGrowths = cohort.map((p) => clamp(finiteOr(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap));
  const growthDomain: [number, number] =
    clampedGrowths.length > 0
      ? [roundTo(Math.min(...clampedGrowths), 4), roundTo(Math.max(...clampedGrowths), 4)]
      : [MODEL.growth_floor, MODEL.growth_cap];
  const featureMeans: [number, number, number, number] =
    cohort.length > 0
      ? ([
          roundTo(cohort.reduce((s, p) => s + Math.log(Math.max(1, p.tvl_usd)), 0) / cohort.length, 4),
          roundTo(cohort.reduce((s, p) => s + clamp(finiteOr(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap) / 100, 0) / cohort.length, 4),
          roundTo(cohort.reduce((s, p) => s + Math.log(Math.max(1, ageDays(asOf, p.listed_at) ?? medianAgeDays) / 365), 0) / cohort.length, 4),
          roundTo(cohort.reduce((s, p) => s + Math.log(1 + (p.chains?.length ?? 0)), 0) / cohort.length, 4),
        ] as [number, number, number, number])
      : [0, 0, 0, 0];
  const core = fitLogisticCore(cohort, asOf, medianAgeDays, growthDomain);
  const maxAge = knownAges.length > 0 ? Math.max(...knownAges) : 365;
  return {
    sample_size: cohort.length,
    tokened,
    pre_token: preToken,
    base_rate: roundTo(baseRate, 4),
    coefficients: core.coefficients,
    feature_means: featureMeans,
    median_age_days: roundTo(medianAgeDays, 2),
    growth_domain_pct: growthDomain,
    age_domain_days: [365, maxAge],
    cohort_definition:
      'Mature cohort: listed_at known, age >= 365 days at snapshot, not CEX, not versioned; label = tokened by snapshot date (1) vs pre-token (0). This is P(tokened | listed >=12m ago), a cohort proxy — the snapshot has no token launch date, so a verified 12-month launch probability cannot be computed.',
    iterations: core.iterations,
    converged: core.converged,
  };
}

export function launchOdds(p: SnapshotProtocol, asOf: string, oddsFit: OddsFit): number {
  if (oddsFit.sample_size < 20) return oddsFit.base_rate;
  const x = oddsFeatureVector(p, asOf, oddsFit.median_age_days, oddsFit.growth_domain_pct, oddsFit.age_domain_days);
  return clamp(sigmoid(dot(x, oddsFit.coefficients)), 0.001, 0.999);
}

function oddsMetrics(label: string, pairs: Array<{ y: number; p: number; pTvl: number }>): OddsFoldMetrics {
  const n = pairs.length;
  const tokened = pairs.filter((r) => r.y === 1).length;
  const baseRate = n > 0 ? tokened / n : 0;
  const aucOf = (get: (r: { y: number; p: number; pTvl: number }) => number): number => {
    const pos = pairs.filter((r) => r.y === 1);
    const neg = pairs.filter((r) => r.y === 0);
    if (pos.length === 0 || neg.length === 0) return 0.5;
    let wins = 0;
    for (const a of pos) for (const b of neg) {
      const pa = get(a); const pb = get(b);
      wins += pa > pb ? 1 : pa === pb ? 0.5 : 0;
    }
    return roundTo(wins / (pos.length * neg.length), 4);
  };
  const brier = (get: (r: { y: number; p: number; pTvl: number }) => number): number => {
    if (n === 0) return 0;
    return roundTo(pairs.reduce((s, r) => s + (get(r) - r.y) ** 2, 0) / n, 4);
  };
  const logLoss =
    n === 0
      ? 0
      : roundTo(
          -pairs.reduce((s, r) => {
            const pc = clamp(r.p, 1e-9, 1 - 1e-9);
            return s + (r.y === 1 ? Math.log(pc) : Math.log(1 - pc));
          }, 0) / n,
          4,
        );
  const byOdds = [...pairs].sort((a, b) => b.p - a.p);
  const quintile = byOdds.slice(0, Math.max(1, Math.floor(n / 5)));
  const quintileRate = quintile.length > 0 ? quintile.filter((r) => r.y === 1).length / quintile.length : 0;
  const capture40 = tokened > 0 ? byOdds.slice(0, 40).filter((r) => r.y === 1).length / tokened : 0;
  const rankOf = (vals: number[]): number[] => {
    const order = vals.map((v, i) => [v, i] as [number, number]).sort((a, b) => a[0] - b[0]);
    const ranks = new Array<number>(vals.length);
    for (let i = 0; i < order.length;) {
      let j = i;
      while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) ranks[order[k]![1]] = avg;
      i = j + 1;
    }
    return ranks;
  };
  const rp = rankOf(pairs.map((r) => r.p));
  const ry = rankOf(pairs.map((r) => r.y));
  const mean = (v: number[]): number => (v.length > 0 ? v.reduce((s2, x) => s2 + x, 0) / v.length : 0);
  const mp = mean(rp); const my = mean(ry);
  let cov = 0; let vp = 0; let vy = 0;
  for (let i = 0; i < n; i++) { cov += (rp[i]! - mp) * (ry[i]! - my); vp += (rp[i]! - mp) ** 2; vy += (ry[i]! - my) ** 2; }
  const spearman = vp > 0 && vy > 0 ? cov / Math.sqrt(vp * vy) : 0;
  return {
    label,
    n,
    tokened,
    base_rate: roundTo(baseRate, 4),
    auc: aucOf((r) => r.p),
    brier: brier((r) => r.p),
    brier_base_rate: roundTo(n > 0 ? pairs.reduce((s, r) => s + (baseRate - r.y) ** 2, 0) / n : 0, 4),
    brier_tvl_only: brier((r) => r.pTvl),
    auc_tvl_only: aucOf((r) => r.pTvl),
    log_loss: logLoss,
    mean_predicted: roundTo(n > 0 ? pairs.reduce((s, r) => s + r.p, 0) / n : 0, 4),
    lift_top_quintile: roundTo(baseRate > 0 ? quintileRate / baseRate : 0, 4),
    capture_at_40: roundTo(capture40, 4),
    spearman: roundTo(spearman, 4),
  };
}

function fitTvlOnlyLogistic(
  train: readonly SnapshotProtocol[],
  asOf: string,
): { a: number; b: number } {
  // Intercept + log TVL only, fitted by the same Newton routine on a 2-feature design.
  const X = train.map((p) => [1, Math.log(Math.max(1, p.tvl_usd))]);
  const y = train.map((p) => (isPreToken(p) ? 0 : 1));
  const base = y.length > 0 ? y.reduce((s, v) => s + v, 0) / y.length : 0.5;
  let beta = [Math.log(Math.max(1e-6, base / Math.max(1e-6, 1 - base))), 0];
  for (let iter = 0; iter < 50; iter++) {
    const pHat = X.map((xi) => sigmoid(xi[0]! * beta[0]! + xi[1]! * beta[1]!));
    const grad = [0, 0];
    const hess = [[0, 0], [0, 0]];
    for (let i = 0; i < X.length; i++) {
      const w = Math.max(1e-9, pHat[i]! * (1 - pHat[i]!));
      const resid = y[i]! - pHat[i]!;
      for (let j = 0; j < 2; j++) {
        grad[j] += X[i]![j]! * resid;
        for (let k = 0; k < 2; k++) hess[j]![k]! += w * X[i]![j]! * X[i]![k]!;
      }
    }
    hess[1]![1]! += 1e-6;
    let step: number[];
    try { step = solveLinearSystem(hess, grad); } catch { break; }
    const next = beta.map((v, idx) => v + step[idx]!);
    const maxStep = Math.max(...next.map((v, idx) => Math.abs(v - beta[idx]!)));
    beta = next;
    if (maxStep < 1e-8) break;
  }
  return { a: roundTo(beta[0]!, 6), b: roundTo(beta[1]!, 6) };
}

export function evaluateOddsValidation(
  protocols: readonly SnapshotProtocol[],
  asOf: string,
): OddsValidationReport {
  const cohort = selectOddsCohort(protocols, asOf);
  const fullFit = fitOdds(protocols, asOf);
  const predictPairs = (
    train: readonly SnapshotProtocol[],
    test: readonly SnapshotProtocol[],
  ): Array<{ y: number; p: number; pTvl: number }> => {
    const trainFit = fitOdds(train, asOf);
    // fitOdds on a subset re-derives its own cohort (listed>=12m) — train is
    // already a subset of the cohort, so this is the same set.
    const tvl = fitTvlOnlyLogistic(train, asOf);
    return test.map((p) => ({
      y: isPreToken(p) ? 0 : 1,
      p: launchOdds(p, asOf, trainFit),
      pTvl: clamp(sigmoid(tvl.a + tvl.b * Math.log(Math.max(1, p.tvl_usd))), 0.001, 0.999),
    }));
  };
  const tvlFull = fitTvlOnlyLogistic(cohort, asOf);
  const inSample = oddsMetrics(
    'in-sample (full cohort fit — not held out)',
    cohort.map((p) => ({
      y: isPreToken(p) ? 0 : 1,
      p: launchOdds(p, asOf, fullFit),
      pTvl: clamp(
        sigmoid(tvlFull.a + tvlFull.b * Math.log(Math.max(1, p.tvl_usd))),
        0.001,
        0.999,
      ),
    })),
  );
  const byCat = new Map<string, SnapshotProtocol[]>();
  for (const p of cohort) {
    const c = p.category ?? 'Other';
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c)!.push(p);
  }
  const byCategory: OddsFoldMetrics[] = [];
  const pooledPairs: Array<{ y: number; p: number; pTvl: number }> = [];
  for (const [cat, test] of [...byCat.entries()].sort((a, b) => b[1].length - a[1].length)) {
    if (test.length < 10) continue;
    const train = cohort.filter((p) => (p.category ?? 'Other') !== cat);
    if (train.length < 20) continue;
    const pairs = predictPairs(train, test);
    pooledPairs.push(...pairs);
    byCategory.push(oddsMetrics(`leave-${cat}-out`, pairs));
  }
  const pooled = oddsMetrics('leave-category-out (pooled)', pooledPairs);
  const dated = [...cohort].sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const pseudoTemporal: OddsFoldMetrics[] = [];
  for (const frac of [0.5, 0.7]) {
    const cut = Math.floor(dated.length * frac);
    const train = dated.slice(0, cut);
    const test = dated.slice(cut);
    if (train.length < 20 || test.length === 0) continue;
    pseudoTemporal.push(
      oddsMetrics(
        `train oldest ${Math.round(frac * 100)}% (to ${train[train.length - 1]!.listed_at}), test newest`,
        predictPairs(train, test),
      ),
    );
  }
  return { leave_category_out: { pooled, by_category: byCategory }, pseudo_temporal: pseudoTemporal, in_sample: inSample };
}

export interface ExpectedValuation {
  huber_implied: number;
  huber_low: number;
  huber_high: number;
  odds: number;
  expected: number;
  expected_low: number;
  expected_high: number;
}

/** Expected launch value = Huber value-if-launched x launch odds. */
export function expectedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  huberFit: HuberFit,
  oddsFit: OddsFit,
): ExpectedValuation {
  const huber = impliedValue(protocol, asOf, model, huberFit);
  const odds = launchOdds(protocol, asOf, oddsFit);
  const expected = clamp(Math.round(huber.implied * odds), 1, MAX_IMPLIED_USD);
  const expectedLow = clamp(Math.round(huber.low * odds), 1, expected);
  const expectedHigh = clamp(Math.round(huber.high * odds), expected, MAX_IMPLIED_USD);
  return {
    huber_implied: huber.implied,
    huber_low: huber.low,
    huber_high: huber.high,
    odds: roundTo(odds, 4),
    expected,
    expected_low: expectedLow,
    expected_high: expectedHigh,
  };
}

function summarizeLogErrors(yTrue: readonly number[], yPred: readonly number[]): ErrorMetrics {
  const n = yTrue.length;
  if (n === 0) {
    return {
      n: 0,
      rmse_ln: 0,
      mae_ln: 0,
      medae_ln: 0,
      within_2x_pct: 0,
      within_3x_pct: 0,
      within_5x_pct: 0,
      median_ratio_pred_to_actual: 1,
      geom_mean_ratio_pred_to_actual: 1,
      r2_ln: 0,
    };
  }
  const errors = yTrue.map((yt, i) => yt - yPred[i]!);
  const absErrors = errors.map((e) => Math.abs(e));
  const mse = errors.reduce((acc, e) => acc + e * e, 0) / n;
  const mae = absErrors.reduce((acc, e) => acc + e, 0) / n;
  const medae = computeMedian(absErrors);

  const ln2 = Math.log(2);
  const ln3 = Math.log(3);
  const ln5 = Math.log(5);
  const w2 = (absErrors.filter((a) => a <= ln2).length / n) * 100;
  const w3 = (absErrors.filter((a) => a <= ln3).length / n) * 100;
  const w5 = (absErrors.filter((a) => a <= ln5).length / n) * 100;

  const predOverActual = errors.map((e) => Math.exp(-e));
  const medRatio = computeMedian(predOverActual);
  const geomMeanRatio = Math.exp(errors.reduce((acc, e) => acc - e, 0) / n);

  const yMean = yTrue.reduce((acc, y) => acc + y, 0) / n;
  const sst = yTrue.reduce((acc, y) => acc + (y - yMean) ** 2, 0);
  const sse = errors.reduce((acc, e) => acc + e * e, 0);
  const r2 = sst > 0 ? 1 - sse / sst : 0;

  return {
    n,
    rmse_ln: roundTo(Math.sqrt(mse), 4),
    mae_ln: roundTo(mae, 4),
    medae_ln: roundTo(medae, 4),
    within_2x_pct: roundTo(w2, 1),
    within_3x_pct: roundTo(w3, 1),
    within_5x_pct: roundTo(w5, 1),
    median_ratio_pred_to_actual: roundTo(medRatio, 3),
    geom_mean_ratio_pred_to_actual: roundTo(geomMeanRatio, 3),
    r2_ln: roundTo(r2, 4),
  };
}

function pairedBootstrapRmseDiff(
  comparison: string,
  errA: readonly number[],
  errB: readonly number[],
  draws: number,
  rng: () => number,
): BootstrapDiffCI {
  const n = errA.length;
  if (n === 0) {
    return {
      comparison,
      delta_rmse_ln: 0,
      ci95_low: 0,
      ci95_high: 0,
      p_two_sided: 1,
      statistically_distinct_95pct: false,
    };
  }
  const obsA = Math.sqrt(errA.reduce((s, e) => s + e * e, 0) / n);
  const obsB = Math.sqrt(errB.reduce((s, e) => s + e * e, 0) / n);
  const obsDiff = obsA - obsB;

  const bootDiffs = new Array<number>(draws);
  for (let b = 0; b < draws; b++) {
    let sumSqA = 0;
    let sumSqB = 0;
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rng() * n);
      sumSqA += errA[idx]! * errA[idx]!;
      sumSqB += errB[idx]! * errB[idx]!;
    }
    bootDiffs[b] = Math.sqrt(sumSqA / n) - Math.sqrt(sumSqB / n);
  }
  bootDiffs.sort((a, b) => a - b);

  const ciLow = computeQuantile(bootDiffs, 0.025);
  const ciHigh = computeQuantile(bootDiffs, 0.975);
  const geZero = bootDiffs.filter((d) => d >= 0).length / draws;
  const leZero = bootDiffs.filter((d) => d <= 0).length / draws;
  const pTwoSided = Math.min(1, 2 * Math.min(geZero, leZero));
  const distinct = ciLow > 0 || ciHigh < 0;

  return {
    comparison,
    delta_rmse_ln: roundTo(obsDiff, 4),
    ci95_low: roundTo(ciLow, 4),
    ci95_high: roundTo(ciHigh, 4),
    p_two_sided: roundTo(pTwoSided, 4),
    statistically_distinct_95pct: distinct,
  };
}

function bootstrapCoefficients(
  live: readonly SnapshotProtocol[],
  fullCore: Omit<HuberFit, 'interval_z' | 'nominal_coverage_pct'>,
  asOf: string,
  model: ModelConstants,
  draws: number,
  rng: () => number,
): CoefficientSummary[] {
  const n = live.length;
  const meta: Array<{ name: CoefficientSummary['name']; unit: string }> = [
    { name: 'intercept', unit: 'ln(USD)' },
    { name: 'log_tvl', unit: 'ln(USD) per unit ln(tvl_usd)' },
    { name: 'growth_fraction', unit: 'ln(USD) per +100pp change_7d' },
    { name: 'age_years', unit: 'ln(USD) per year without token' },
  ];

  if (n < MIN_TRAINING_ROWS) {
    return meta.map((m, idx) => ({
      name: m.name,
      unit: m.unit,
      estimate: fullCore.coefficients[idx]!,
      boot_sd: 0,
      ci95_low: fullCore.coefficients[idx]!,
      ci95_high: fullCore.coefficients[idx]!,
      distinct_from_zero_95pct: false,
    }));
  }

  const samples: number[][] = [[], [], [], []];
  for (let b = 0; b < draws; b++) {
    const draw = new Array<SnapshotProtocol>(n);
    for (let i = 0; i < n; i++) draw[i] = live[Math.floor(rng() * n)]!;
    const fitB = fitHuberCore(draw, asOf, model);
    for (let j = 0; j < 4; j++) samples[j]!.push(fitB.coefficients[j]!);
  }

  return meta.map((m, j) => {
    const vals = samples[j]!;
    const mean = vals.reduce((a, c) => a + c, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, c) => a + (c - mean) ** 2, 0) / vals.length);
    const lo = computeQuantile(vals, 0.025);
    const hi = computeQuantile(vals, 0.975);
    return {
      name: m.name,
      unit: m.unit,
      estimate: roundTo(fullCore.coefficients[j]!, 4),
      boot_sd: roundTo(sd, 4),
      ci95_low: roundTo(lo, 4),
      ci95_high: roundTo(hi, 4),
      distinct_from_zero_95pct: lo > 0 || hi < 0,
    };
  });
}

/**
 * Deterministic leave-one-out cross-validation comparing Huber IRLS against OLS,
 * fixed multiple (`0.25 * TVL`), starter heuristic, TVL-only Huber, and a
 * separate sign-constrained variant, plus paired bootstrap CIs and LOO interval coverage.
 */
export function evaluateLeaveOneOut(
  protocols: readonly SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
): LooComparison {
  const live = selectLiveTrainingSet(protocols);
  const n = live.length;
  const fullCore = fitHuberCore(live, asOf, model);
  const rng = createSeededRng(DETERMINISTIC_SEED);

  const yTrue: number[] = [];
  const predHuber: number[] = [];
  const predOls: number[] = [];
  const predFixed: number[] = [];
  const predStarter: number[] = [];
  const predTvlOnly: number[] = [];
  const predNonNegGA: number[] = [];
  const normAbsResiduals: number[] = [];

  for (let i = 0; i < n; i++) {
    const heldOut = live[i]!;
    const train = live.filter((_, idx) => idx !== i);
    const subCore = fitHuberCore(train, asOf, model);

    const { x, growthPct, age } = buildFeatureVector(
      heldOut,
      asOf,
      model,
      subCore.median_age_days,
      subCore.growth_domain_pct,
    );
    const yt = Math.log(heldOut.mcap_usd!);
    const yh = dot(x, subCore.coefficients);
    const lev = quadraticForm(x, subCore.inv_xtwx);
    const seLog = subCore.residual_scale_ln * Math.sqrt(1 + lev);

    yTrue.push(yt);
    predHuber.push(yh);
    normAbsResiduals.push(Math.abs(yt - yh) / Math.max(1e-6, seLog));

    const Xtr = train.map(
      (p) => buildFeatureVector(p, asOf, model, subCore.median_age_days, subCore.growth_domain_pct).x,
    );
    const ytr = train.map((p) => Math.log(p.mcap_usd!));
    const olsBeta =
      train.length >= MIN_TRAINING_ROWS
        ? solveWeightedLeastSquares(Xtr, ytr, new Array<number>(train.length).fill(1)).beta
        : [Math.log(Math.max(1e-6, model.base_multiple)), 1, 0, 0];
    predOls.push(dot(x, olsBeta));

    predFixed.push(Math.log(Math.max(1, Math.round(heldOut.tvl_usd * model.base_multiple))));

    const gMult = 1 + (growthPct / 100) * model.growth_weight;
    const mAge = age ?? model.unknown_age_days;
    const mMult =
      model.maturity_floor +
      (clamp(mAge, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
    predStarter.push(Math.log(Math.max(1, Math.round(heldOut.tvl_usd * model.base_multiple * gMult * mMult))));

    if (train.length >= MIN_TRAINING_ROWS) {
      const Xtvl = Xtr.map((r) => [r[0]!, r[1]!]);
      const betaTvl = fitHuberOnDesign(Xtvl, ytr);
      predTvlOnly.push(betaTvl[0]! + betaTvl[1]! * x[1]);

      const keep = [0, 1];
      if (subCore.coefficients[2] >= 0) keep.push(2);
      if (subCore.coefficients[3] >= 0) keep.push(3);
      if (keep.length === 4) {
        predNonNegGA.push(yh);
      } else {
        const Xsub = Xtr.map((r) => keep.map((idx) => r[idx]!));
        const bSub = fitHuberOnDesign(Xsub, ytr);
        const xSub = keep.map((idx) => x[idx]!);
        predNonNegGA.push(dot(xSub, bSub));
      }
    } else {
      predTvlOnly.push(yh);
      predNonNegGA.push(yh);
    }
  }

  const huberMetrics = summarizeLogErrors(yTrue, predHuber);
  const olsMetrics = summarizeLogErrors(yTrue, predOls);
  const fixedMetrics = summarizeLogErrors(yTrue, predFixed);
  const starterMetrics = summarizeLogErrors(yTrue, predStarter);
  const tvlOnlyMetrics = summarizeLogErrors(yTrue, predTvlOnly);
  const nonNegGAMetrics = summarizeLogErrors(yTrue, predNonNegGA);

  const errHuber = yTrue.map((yt, i) => yt - predHuber[i]!);
  const errOls = yTrue.map((yt, i) => yt - predOls[i]!);
  const errFixed = yTrue.map((yt, i) => yt - predFixed[i]!);

  const calibratedZ = n > 0 ? roundTo(computeQuantile(normAbsResiduals, NOMINAL_COVERAGE_PCT / 100), 4) : 1;
  const looCov = n > 0 ? roundTo((normAbsResiduals.filter((v) => v <= calibratedZ).length / n) * 100, 1) : 0;
  const z50Cov = n > 0 ? roundTo((normAbsResiduals.filter((v) => v <= MAD_TO_SIGMA).length / n) * 100, 1) : 0;

  let nestedCovered = 0;
  if (n > 2) {
    for (let i = 0; i < n; i++) {
      const others = normAbsResiduals.filter((_, idx) => idx !== i);
      const zFold = computeQuantile(others, NOMINAL_COVERAGE_PCT / 100);
      if (normAbsResiduals[i]! <= zFold) nestedCovered++;
    }
  }
  const nestedCov = n > 2 ? roundTo((nestedCovered / n) * 100, 1) : 0;

  return {
    sample_size: n,
    rmse_unit: 'ln(USD)',
    huber_irls: huberMetrics,
    ols_log: olsMetrics,
    fixed_multiple: fixedMetrics,
    starter_heuristic: starterMetrics,
    huber_tvl_only: tvlOnlyMetrics,
    huber_nonneg_growth_age: nonNegGAMetrics,
    rmse_diff_bootstrap: {
      huber_minus_ols: pairedBootstrapRmseDiff('Huber IRLS - OLS (log)', errHuber, errOls, BOOTSTRAP_DIFF_DRAWS, rng),
      huber_minus_fixed: pairedBootstrapRmseDiff('Huber IRLS - Fixed 0.25*TVL', errHuber, errFixed, BOOTSTRAP_DIFF_DRAWS, rng),
      ols_minus_fixed: pairedBootstrapRmseDiff('OLS (log) - Fixed 0.25*TVL', errOls, errFixed, BOOTSTRAP_DIFF_DRAWS, rng),
    },
    coefficient_bootstrap: bootstrapCoefficients(live, fullCore, asOf, model, BOOTSTRAP_COEFF_DRAWS, rng),
    interval_coverage: {
      nominal_coverage_pct: NOMINAL_COVERAGE_PCT,
      calibrated_z: calibratedZ,
      nested_loo_coverage_pct: nestedCov,
      loo_coverage_pct: looCov,
      loo_coverage_at_z_50pct: z50Cov,
    },
    huber_beats_fixed_rmse: huberMetrics.rmse_ln < fixedMetrics.rmse_ln,
    huber_beats_fixed_mae: huberMetrics.mae_ln < fixedMetrics.mae_ln,
    huber_beats_fixed_medae: huberMetrics.medae_ln < fixedMetrics.medae_ln,
  };
}

export interface ImpliedValuation {
  implied: number;
  low: number;
  high: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
  leverage: number;
}

/**
 * Score a single protocol. When a fitted `HuberFit` is supplied, uses the
 * log-linear Huber IRLS model and leverage-adjusted prediction bounds; without
 * one, falls back deterministically to `model` constants.
 */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  fit?: HuberFit,
): ImpliedValuation {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finiteOr(protocol.change_7d, 0);

  if (fit !== undefined) {
    const { x, growthPct } = buildFeatureVector(
      protocol,
      asOf,
      model,
      fit.median_age_days,
      fit.growth_domain_pct,
    );
    const logPred = dot(x, fit.coefficients);
    const leverage = quadraticForm(x, fit.inv_xtwx);
    const seLog = fit.residual_scale_ln * Math.sqrt(1 + leverage);
    const halfWidth = fit.interval_z * seLog;

    const implied = clamp(Math.round(Math.exp(logPred)), 1, MAX_IMPLIED_USD);
    const low = clamp(Math.round(Math.exp(logPred - halfWidth)), 1, implied);
    const high = clamp(Math.round(Math.exp(logPred + halfWidth)), implied, MAX_IMPLIED_USD);

    const growthMult = Math.exp(fit.coefficients[2] * (growthPct / 100));
    const ageYrs = (age ?? fit.median_age_days) / 365;
    const maturityMult = Math.exp(fit.coefficients[3] * ageYrs);

    return { implied, low, high, growthPct, growthMult, maturityMult, age, leverage };
  }

  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
  const implied = clamp(
    Math.round(protocol.tvl_usd * model.base_multiple * growthMult * maturityMult),
    1,
    MAX_IMPLIED_USD,
  );
  const low = Math.max(1, Math.round(implied * 0.5));
  const high = Math.min(MAX_IMPLIED_USD, Math.max(implied, Math.round(implied * 2)));
  return { implied, low, high, growthPct, growthMult, maturityMult, age, leverage: 0 };
}

interface ChainGasProfile {
  tier: 'Ethereum' | 'L2' | 'Solana' | 'Other';
  setupGas: number;
  coreGas: number;
  weeklyGas: number;
  exitGas: number;
}

const L2_CHAINS = new Set([
  'Base',
  'Arbitrum',
  'Optimism',
  'Scroll',
  'Linea',
  'zkSync Era',
  'Blast',
  'Mode',
  'Starknet',
  'Mantle',
  'Polygon',
  'Ink',
  'World Chain',
  'Morph',
  'BSquared',
  'Mezo',
  'RSK',
  'Robinhood Chain',
  'Reya Network',
]);

function primaryChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'Primary Chain';
}

function chainGasProfile(chain: string): ChainGasProfile {
  if (chain === 'Ethereum') {
    return { tier: 'Ethereum', setupGas: 6, coreGas: 8, weeklyGas: 4, exitGas: 6 };
  }
  if (chain === 'Solana') {
    return { tier: 'Solana', setupGas: 0.1, coreGas: 0.1, weeklyGas: 0.1, exitGas: 0.1 };
  }
  if (L2_CHAINS.has(chain)) {
    return { tier: 'L2', setupGas: 1, coreGas: 1, weeklyGas: 1, exitGas: 1 };
  }
  return { tier: 'Other', setupGas: 1, coreGas: 2, weeklyGas: 1, exitGas: 2 };
}

function fmtGasUsd(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? `$${rounded}` : `$${rounded.toFixed(2)}`;
}

function positionSizing(p: SnapshotProtocol, age: number | null): {
  capital: number;
  holdDays: number;
  cycles: number;
} {
  let baseCap = 50;
  if (p.tvl_usd >= 1_000_000_000) baseCap = 200;
  else if (p.tvl_usd >= 100_000_000) baseCap = 120;
  else if (p.tvl_usd >= 25_000_000) baseCap = 80;

  const isYoung = age === null || age < 180;
  const isFalling = p.change_7d !== null && p.change_7d < -5;
  let capMult = 1;
  if (isYoung) capMult *= 0.7;
  if (isFalling) capMult *= 0.75;
  const capital = Math.max(25, Math.round((baseCap * capMult) / 5) * 5);

  let holdDays = 42;
  if (age === null || age < 180) holdDays = 21;
  else if (age < 365) holdDays = 35;
  if (isFalling) holdDays = Math.max(14, holdDays - 7);

  const cycles = Math.max(2, Math.floor(holdDays / 7));
  return { capital, holdDays, cycles };
}

type CategoryTemplateKey =
  | 'lending'
  | 'cdp'
  | 'dex'
  | 'liquid_staking'
  | 'yield_vault'
  | 'derivatives'
  | 'bridge'
  | 'rwa'
  | 'insurance'
  | 'general';

export function categoryTemplateOf(category: string | null): CategoryTemplateKey {
  const cat = (category ?? '').toLowerCase();
  if (cat.includes('cdp') || cat.includes('dual-token stablecoin') || cat.includes('stablecoin wrapper')) return 'cdp';
  if (cat.includes('lend') || cat.includes('collateral')) return 'lending';
  if (cat.includes('dex') || cat.includes('liquidity manager')) return 'dex';
  if (
    cat.includes('staking') ||
    cat.includes('restak') ||
    cat.includes('anchor btc') ||
    cat.includes('decentralized btc')
  ) {
    return 'liquid_staking';
  }
  if (
    cat.includes('yield') ||
    cat.includes('curator') ||
    cat.includes('allocator') ||
    cat.includes('farm')
  ) {
    return 'yield_vault';
  }
  if (
    cat.includes('derivative') ||
    cat.includes('perpetual') ||
    cat.includes('basis trading') ||
    cat.includes('prediction')
  ) {
    return 'derivatives';
  }
  if (cat.includes('bridge') || cat === 'chain') return 'bridge';
  if (cat.includes('rwa') || cat.includes('payment') || cat.includes('crypto card')) return 'rwa';
  if (
    cat.includes('insurance') ||
    cat.includes('cedefi') ||
    cat.includes('index') ||
    cat.includes('governance')
  ) {
    return 'insurance';
  }
  return 'general';
}

function categoryCoreSteps(
  template: CategoryTemplateKey,
  catLabel: string,
  chain: string,
  capital: number,
  cycles: number,
): { coreAction: string; recurringAction: string } {
  switch (template) {
    case 'lending':
      return {
        coreAction: `Supply $${capital} USDC as collateral in the ${catLabel} market on ${chain} with LTV at or below 35%.`,
        recurringAction: `Execute a small borrow or repayment cycle on ${chain} (${catLabel}) every 7d for ${cycles} rounds.`,
      };
    case 'cdp':
      return {
        coreAction: `Lock $${capital} collateral in the ${catLabel} vault on ${chain} and mint under 40% debt ratio.`,
        recurringAction: `Adjust ${catLabel} collateral or repay a small debt slice on ${chain} every 7d for ${cycles} rounds.`,
      };
    case 'dex':
      return {
        coreAction: `Provide $${capital} to a deep stable or major pair LP pool in the ${catLabel} on ${chain}.`,
        recurringAction: `Run two $25 swaps and check LP range balance on ${chain} (${catLabel}) every 7d for ${cycles} rounds.`,
      };
    case 'liquid_staking':
      return {
        coreAction: `Stake $${capital} of base gas or BTC asset via ${catLabel} on ${chain} and retain the receipt token.`,
        recurringAction: `Verify ${catLabel} receipt balance or restake rewards on ${chain} every 7d for ${cycles} rounds.`,
      };
    case 'yield_vault':
      return {
        coreAction: `Deposit $${capital} USDC into a capped-risk ${catLabel} vault on ${chain} and keep vault shares.`,
        recurringAction: `Check ${catLabel} vault utilization and rebalance shares on ${chain} every 7d for ${cycles} rounds.`,
      };
    case 'derivatives':
      return {
        coreAction: `Post $${capital} USDC margin on the ${catLabel} venue on ${chain} and open a low-leverage hedge.`,
        recurringAction: `Open and close one small hedged ${catLabel} trade on ${chain} every 7d for ${cycles} rounds.`,
      };
    case 'bridge':
      return {
        coreAction: `Bridge $${capital} USDC onto ${chain} via the ${catLabel} route and keep funds on-chain.`,
        recurringAction: `Complete one small transfer or destination check via ${catLabel} on ${chain} every 7d for ${cycles} rounds.`,
      };
    case 'rwa':
      return {
        coreAction: `Mint or hold $${capital} of the ${catLabel} asset on ${chain} in self-custody.`,
        recurringAction: `Confirm ${catLabel} yield accrual and rotate $10 on ${chain} every 7d for ${cycles} rounds.`,
      };
    case 'insurance':
      return {
        coreAction: `Commit $${capital} into an active ${catLabel} pool on ${chain} and retain the position receipt.`,
        recurringAction: `Review pool terms and cast one ${catLabel} check on ${chain} every 7d for ${cycles} rounds.`,
      };
    default:
      return {
        coreAction: `Deploy $${capital} USDC into the primary ${catLabel} contract on ${chain} and hold the receipt.`,
        recurringAction: `Trigger one small ${catLabel} contract interaction on ${chain} every 7d for ${cycles} rounds.`,
      };
  }
}

function exitThresholdPct(change7d: number | null): number {
  if (change7d === null) return -15;
  if (change7d < -10) return Math.round(change7d - 10);
  if (change7d <= 15) return Math.round(Math.min(-10, change7d - 12));
  return Math.round(clamp(change7d * -0.25, -25, -10));
}

/** Format one farm step string within the gate's 20..600 trimmed-character requirement. */
export function stepText(step: FarmStep): string {
  let out = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`.trim();
  if (out.length > 600) out = `${out.slice(0, 596)}...`;
  if (out.length < 20) out = `${out} Verify on the official app.`;
  return out;
}

/**
 * Derive 7 concrete, deterministic farming steps purely from snapshot attributes
 * (no protocol names, conditional program checks, chain gas table, change_7d exit
 * threshold, and computed budget summary with no-airdrop disclaimer).
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = primaryChain(p);
  const catLabel = p.category ?? 'DeFi';
  const gas = chainGasProfile(chain);
  const { capital, holdDays, cycles } = positionSizing(p, age);
  const template = categoryTemplateOf(p.category);
  const { coreAction, recurringAction } = categoryCoreSteps(template, catLabel, chain, capital, cycles);

  const step1Gas = gas.setupGas;
  const step2Gas = gas.coreGas;
  const step3Gas = roundTo(cycles * gas.weeklyGas, 2);
  const step4Gas = 0;
  const step5Gas = gas.exitGas;
  const step6Gas = 0;

  const totalCapital = capital;
  const totalGas = roundTo(step1Gas + step2Gas + step3Gas + step4Gas + step5Gas + step6Gas, 2);

  const min1 = 10;
  const min2 = 15;
  const min3 = cycles * 10;
  const min5 = 5;
  const min6 = 10;
  const totalActiveMin = min1 + min2 + min3 + min5 + min6;

  const exitPct = exitThresholdPct(p.change_7d);
  const cur7d = p.change_7d === null ? 'n/a' : `${roundTo(p.change_7d, 1)}%`;

  return [
    {
      text: `Fund a fresh ${chain} wallet and check official ${catLabel} docs for whether a points or rewards track exists.`,
      cost: `est. ${fmtGasUsd(step1Gas)} gas (${gas.tier})`,
      time: `${min1} min`,
    },
    {
      text: coreAction,
      cost: `est. $${capital} cap + ${fmtGasUsd(step2Gas)} gas`,
      time: `${min2} min`,
    },
    {
      text: recurringAction,
      cost: `est. ${fmtGasUsd(step3Gas)} gas (${cycles}x ${fmtGasUsd(gas.weeklyGas)})`,
      time: `${min3} min total`,
    },
    {
      text: `Hold the ${chain} ${catLabel} position across ${holdDays} days (sized by TVL, age, and 7d trend).`,
      cost: `est. $${capital} locked`,
      time: `${holdDays} days`,
    },
    {
      text: `Exit ${chain} ${catLabel} if 7d TVL drops past ${exitPct}% (now ${cur7d}) or security risk rises.`,
      cost: `est. ${fmtGasUsd(step5Gas)} exit gas`,
      time: `${min5} min`,
    },
    {
      text: `If ${chain} ${catLabel} announces rewards, verify official links before claiming and logging txs.`,
      cost: `est. $0 check`,
      time: `${min6} min`,
    },
    {
      text: `Budget on ${chain} ${catLabel}: verify total outlay; airdrop is NOT guaranteed.`,
      cost: `est. $${totalCapital} cap + ${fmtGasUsd(totalGas)} gas`,
      time: `${holdDays}d + ${totalActiveMin}m`,
    },
  ];
}

/** Build the ranked pre-token board covering the entire watchlist plus top early pre-token protocols below the floor.
 * Ranking is by EXPECTED value (Huber value-if-launched x launch odds);
 * board.json's implied_value_usd IS that expected value, so the gate's
 * sorted-by-implied check holds. The Huber value is kept alongside it. */
export function buildBoard(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
  fit?: HuberFit,
  oddsFit?: OddsFit,
  bootstrapRanks?: Map<string, { p10: number; p90: number; median: number }>,
): BoardRow[] {
  const fitted = fit ?? fitHuberIRLS(snapshot.protocols, snapshot.as_of, model);
  const odds = oddsFit ?? fitOdds(snapshot.protocols, snapshot.as_of);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const selected = new Map<string, SnapshotProtocol>();

  for (const slug of snapshot.watchlist) {
    const proto = bySlug.get(slug);
    if (proto !== undefined) selected.set(slug, proto);
  }

  const early = snapshot.protocols
    .filter((p) => !selected.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || compareStrings(a.slug, b.slug))
    .slice(0, EARLY_ROWS);
  for (const p of early) selected.set(p.slug, p);

  const scored = [...selected.values()].map((p) => ({
    p,
    val: expectedValue(p, snapshot.as_of, model, fitted, odds),
  }));

  scored.sort(
    (a, b) => b.val.expected - a.val.expected || compareStrings(a.p.slug, b.p.slug),
  );

  return scored.map((item, idx) => {
    const boot = bootstrapRanks?.get(item.p.slug);
    const huber = impliedValue(item.p, snapshot.as_of, model, fitted);
    return {
      rank: idx + 1,
      slug: item.p.slug,
      name: item.p.name,
      category: item.p.category,
      chains: item.p.chains,
      tvl_usd: item.p.tvl_usd,
      change_7d: item.p.change_7d,
      mcap_usd: item.p.mcap_usd,
      listed_at: item.p.listed_at,
      gecko_id: item.p.gecko_id,
      symbol: item.p.symbol,
      token_status: 'pre-token',
      age_days: huber.age,
      implied_value_usd: item.val.expected,
      implied_low_usd: item.val.expected_low,
      implied_high_usd: item.val.expected_high,
      huber_implied_value_usd: item.val.huber_implied,
      huber_implied_low_usd: item.val.huber_low,
      huber_implied_high_usd: item.val.huber_high,
      launch_odds_12m: item.val.odds,
      bootstrap_rank_p10: boot ? boot.p10 : null,
      bootstrap_rank_p90: boot ? boot.p90 : null,
      bootstrap_rank_median: boot ? boot.median : null,
      model: {
        base_multiple: model.base_multiple,
        growth_pct: huber.growthPct,
        growth_multiplier: roundTo(huber.growthMult, 4),
        maturity_multiplier: roundTo(huber.maturityMult, 4),
        age_days: huber.age,
        log_tvl_elasticity: roundTo(fitted.coefficients[1], 4),
        huber_residual_scale_ln: roundTo(fitted.residual_scale_ln, 4),
        prediction_leverage: roundTo(huber.leverage, 6),
      },
      farm_steps: farmSteps(item.p, huber.age).map(stepText),
    };
  });
}

/** Bootstrap rank ranges for the expected-value board: B deterministic
 * refits of both the Huber value model (resampled live-token set) and the
 * odds logistic (resampled mature cohort), re-scoring the board each time.
 * Huber interval_z is held at the full-fit value inside the bootstrap
 * (recalibrating z per draw would need a LOO per draw); the rank range
 * therefore reflects sampling variation in the two fits, not interval
 * calibration. Returns per-slug p10 / p90 / median rank. */
export function bootstrapExpectedRanks(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
  draws = 100,
): Map<string, { p10: number; p90: number; median: number }> {
  const rng = createSeededRng(DETERMINISTIC_SEED ^ 0x4f444453);
  const live = selectLiveTrainingSet(snapshot.protocols);
  const cohort = selectOddsCohort(snapshot.protocols, snapshot.as_of);
  const fullHuber = fitHuberIRLS(snapshot.protocols, snapshot.as_of, model);
  const fullOdds = fitOdds(snapshot.protocols, snapshot.as_of);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const selected = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const proto = bySlug.get(slug);
    if (proto !== undefined) selected.set(slug, proto);
  }
  const early = snapshot.protocols
    .filter((p) => !selected.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || compareStrings(a.slug, b.slug))
    .slice(0, EARLY_ROWS);
  for (const p of early) selected.set(p.slug, p);
  const boardProtocols = [...selected.values()];
  const ranks = new Map<string, number[]>();
  for (const p of boardProtocols) ranks.set(p.slug, []);
  if (live.length < MIN_TRAINING_ROWS || cohort.length < 20) return new Map();
  for (let b = 0; b < draws; b++) {
    const liveDraw = new Array<SnapshotProtocol>(live.length);
    for (let i = 0; i < live.length; i++) liveDraw[i] = live[Math.floor(rng() * live.length)]!;
    const huberDraw = fitHuberCore(liveDraw, snapshot.as_of, model);
    const huberFit: HuberFit = { ...huberDraw, interval_z: fullHuber.interval_z, nominal_coverage_pct: NOMINAL_COVERAGE_PCT };
    const cohortDraw = new Array<SnapshotProtocol>(cohort.length);
    for (let i = 0; i < cohort.length; i++) cohortDraw[i] = cohort[Math.floor(rng() * cohort.length)]!;
    const knownAges = cohortDraw.map((p) => ageDays(snapshot.as_of, p.listed_at)).filter((d): d is number => d !== null);
    const medianAge = knownAges.length > 0 ? computeMedian(knownAges) : fullOdds.median_age_days;
    const oddsCore = fitLogisticCore(cohortDraw, snapshot.as_of, medianAge, fullOdds.growth_domain_pct, fullOdds.age_domain_days);
    const oddsDraw: OddsFit = { ...fullOdds, coefficients: oddsCore.coefficients, iterations: oddsCore.iterations, converged: oddsCore.converged };
    const scored = boardProtocols
      .map((p) => ({ slug: p.slug, v: expectedValue(p, snapshot.as_of, model, huberFit, oddsDraw).expected }))
      .sort((a, b) => b.v - a.v || compareStrings(a.slug, b.slug));
    scored.forEach((s, idx) => ranks.get(s.slug)!.push(idx + 1));
  }
  const out = new Map<string, { p10: number; p90: number; median: number }>();
  for (const [slug, arr] of ranks) {
    const sorted = [...arr].sort((a, b) => a - b);
    out.set(slug, {
      p10: sorted[Math.floor(0.1 * (sorted.length - 1))]!,
      p90: sorted[Math.floor(0.9 * (sorted.length - 1))]!,
      median: computeMedian(sorted),
    });
  }
  return out;
}

/** Live-token protocols sorted by market cap, kept strictly separate from pre-token rankings. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort(
      (a, b) =>
        (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) ||
        b.tvl_usd - a.tvl_usd ||
        compareStrings(a.slug, b.slug),
    )
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    huber_implied_value_usd: row.huber_implied_value_usd,
    huber_implied_low_usd: row.huber_implied_low_usd,
    huber_implied_high_usd: row.huber_implied_high_usd,
    launch_odds_12m: row.launch_odds_12m,
    bootstrap_rank_p10: row.bootstrap_rank_p10,
    bootstrap_rank_p90: row.bootstrap_rank_p90,
    bootstrap_rank_median: row.bootstrap_rank_median,
    growth_pct: row.model.growth_pct,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    log_tvl_elasticity: row.model.log_tvl_elasticity ?? null,
    huber_residual_scale_ln: row.model.huber_residual_scale_ln ?? null,
    prediction_leverage: row.model.prediction_leverage ?? null,
    farm_steps: row.farm_steps,
    farm_budget: farmBudgetFromRow(row),
  };
}

/** Structured cost of the farm plan for one row, from the same sizing and
 * gas inputs farmSteps uses. The reward is unknown: it is reported as
 * unknown, never estimated. */
export function farmBudget(p: SnapshotProtocol, age: number | null): FarmBudget {
  const chain = primaryChain(p);
  const gas = chainGasProfile(chain);
  const { capital, holdDays, cycles } = positionSizing(p, age);
  const totalGas = roundTo(
    gas.setupGas + gas.coreGas + cycles * gas.weeklyGas + gas.exitGas,
    2,
  );
  const activeMinutes = 10 + 15 + cycles * 10 + 5 + 10;
  const foregoneYield = roundTo(capital * FOREGONE_YIELD_ANNUAL * (holdDays / 365), 2);
  const breakEven = roundTo(totalGas + foregoneYield, 2);
  const costPerHour = roundTo(breakEven / Math.max(1, activeMinutes / 60), 2);
  const verdict: FarmBudget['verdict'] = breakEven <= 10 ? 'cheap' : breakEven <= 25 ? 'costed' : 'expensive';
  const verdictText =
    verdict === 'cheap'
      ? `Cheap to farm: break-even reward $${breakEven.toFixed(2)} (${fmtGasUsd(totalGas)} gas + $${foregoneYield.toFixed(2)} foregone yield at 4%/yr).`
      : verdict === 'costed'
        ? `Costed farm: break-even reward $${breakEven.toFixed(2)} (${fmtGasUsd(totalGas)} gas + $${foregoneYield.toFixed(2)} foregone yield at 4%/yr).`
        : `Expensive farm: break-even reward $${breakEven.toFixed(2)} (${fmtGasUsd(totalGas)} gas + $${foregoneYield.toFixed(2)} foregone yield at 4%/yr) — only farm if you already use this protocol.`;
  return {
    capital_usd: capital,
    gas_usd: totalGas,
    hold_days: holdDays,
    active_minutes: activeMinutes,
    reward: 'unknown',
    total_outlay_usd: roundTo(capital + totalGas, 2),
    foregone_yield_usd: foregoneYield,
    break_even_reward_usd: breakEven,
    cost_per_active_hour_usd: costPerHour,
    verdict,
    verdict_text: verdictText,
  };
}

function farmBudgetFromRow(row: BoardRow): FarmBudget {
  const proto: SnapshotProtocol = {
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    gecko_id: row.gecko_id,
    symbol: row.symbol,
  };
  return farmBudget(proto, row.age_days);
}

/** Why a pre-token protocol is not ranked, from snapshot fields only.
 * Name/category patterns mark bridges and wrapped/staked products; the
 * label is a flag for the reader, not a verified fact about the token. */
function notRankedReason(p: SnapshotProtocol): string {
  if (p.category === 'CEX') return 'CEX';
  if (VERSION_SUFFIX_RE.test(p.name)) return 'versioned sub-pool';
  const hay = `${p.name} ${p.slug} ${p.category ?? ''}`.toLowerCase();
  if (hay.includes('bridge')) return 'bridge product';
  if (/(wrapped|staked|staking|lst|lrt|restak|sbtc|fbtc|wbtc|bgbtc|xbtc)/.test(hay)) {
    return 'wrapped / staked product';
  }
  if ((p.category ?? '').toLowerCase().includes('liquid staking')) {
    return 'liquid-staking product';
  }
  return 'not on the watchlist';
}

/** Account for every protocol in the snapshot, computed at build time.
 * Identity: total = tokened + pre-token, and
 * pre-token = watchlist_ranked + below_floor_ranked + below_floor_not_ranked
 *   + above_floor_not_watchlist + non_rankable_pre_token. */
export function buildAccounting(snapshot: Snapshot): Accounting {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const boardSlugs = new Set<string>();
  for (const slug of snapshot.watchlist) {
    if (bySlug.has(slug)) boardSlugs.add(slug);
  }
  const early = snapshot.protocols
    .filter((p) => !boardSlugs.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || compareStrings(a.slug, b.slug))
    .slice(0, EARLY_ROWS);
  for (const p of early) boardSlugs.add(p.slug);

  const tokened = snapshot.protocols.filter((p) => !isPreToken(p));
  const preToken = snapshot.protocols.filter(isPreToken);
  const rankable = preToken.filter(isRankable);
  const aboveFloorNotWatchlist = rankable
    .filter((p) => p.tvl_usd >= snapshot.floor_usd && !snapshot.watchlist.includes(p.slug))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || compareStrings(a.slug, b.slug));
  const belowFloorNotRanked = rankable
    .filter((p) => p.tvl_usd < snapshot.floor_usd && !boardSlugs.has(p.slug))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || compareStrings(a.slug, b.slug));
  const nonRankable = preToken
    .filter((p) => !isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || compareStrings(a.slug, b.slug));
  const toEntry = (p: SnapshotProtocol): AccountingEntry => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    tvl_usd: p.tvl_usd,
    reason: notRankedReason(p),
  });

  return {
    total_protocols: snapshot.protocols.length,
    tokened: tokened.length,
    pre_token: preToken.length,
    watchlist_ranked: snapshot.watchlist.filter((s) => boardSlugs.has(s)).length,
    below_floor_ranked: early.length,
    below_floor_not_ranked: belowFloorNotRanked.length,
    above_floor_not_watchlist: aboveFloorNotWatchlist.length,
    non_rankable_pre_token: nonRankable.length,
    live_set_aside: LIVE_ROWS,
    tokened_not_shown: tokened.length - LIVE_ROWS,
    above_floor_not_watchlist_list: aboveFloorNotWatchlist.map(toEntry),
    below_floor_not_ranked_list: belowFloorNotRanked.map(toEntry),
    non_rankable_list: nonRankable.map(toEntry),
  };
}

function groupedMetrics(
  label: string,
  pairs: Array<{ yt: number; ypHuber: number; ypTvl: number }>,
): GroupedFoldMetrics {
  const fold = (get: (p: { yt: number; ypHuber: number; ypTvl: number }) => { yt: number; yp: number }) => {
    const rows = pairs.map((p) => get(p));
    const n = rows.length;
    const errs = rows.map((r) => r.yt - r.yp);
    const rmse = Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / Math.max(1, n));
    const yMean = rows.reduce((s, r) => s + r.yt, 0) / Math.max(1, n);
    const sst = rows.reduce((s, r) => s + (r.yt - yMean) ** 2, 0);
    const sse = errs.reduce((s, e) => s + e * e, 0);
    const w2 = (errs.filter((e) => Math.abs(e) <= Math.log(2)).length / Math.max(1, n)) * 100;
    return { rmse: roundTo(rmse, 4), r2: roundTo(sst > 0 ? 1 - sse / sst : 0, 4), w2: roundTo(w2, 1) };
  };
  const h = fold((p) => ({ yt: p.yt, yp: p.ypHuber }));
  const t = fold((p) => ({ yt: p.yt, yp: p.ypTvl }));
  return {
    label,
    n: pairs.length,
    huber_rmse_ln: h.rmse,
    huber_r2_ln: h.r2,
    huber_within_2x_pct: h.w2,
    tvl_only_rmse_ln: t.rmse,
    tvl_only_r2_ln: t.r2,
    tvl_only_within_2x_pct: t.w2,
  };
}

function fitTvlOnly(train: readonly SnapshotProtocol[]): { a: number; b: number } {
  const xs = train.map((p) => Math.log(Math.max(1, p.tvl_usd)));
  const ys = train.map((p) => Math.log(p.mcap_usd!));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  const b = den === 0 ? 0 : num / den;
  return { a: my - b * mx, b };
}

/** Leave-category-out and pseudo-temporal (listed_at) validation for the
 * full Huber model against a TVL-only log regression, plus rank stability
 * of the board order between the two models. Labels say
 * "distribution-shift test": with one snapshot there is no time dimension,
 * so no walk-forward claim is made. */
export function evaluateGroupedValidation(
  protocols: readonly SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
  huberFit?: HuberFit,
  oddsFit?: OddsFit,
): ValidationReport {
  const live = selectLiveTrainingSet(protocols);
  const predict = (
    train: readonly SnapshotProtocol[],
    test: readonly SnapshotProtocol[],
  ): Array<{ yt: number; ypHuber: number; ypTvl: number }> => {
    const fit = fitHuberIRLS(train, asOf, model, { skipCalibration: true });
    const tvl = fitTvlOnly(train);
    return test.map((p) => ({
      yt: Math.log(p.mcap_usd!),
      ypHuber: Math.log(
        Math.max(1, impliedValue(p, asOf, model, fit).implied),
      ),
      ypTvl: tvl.a + tvl.b * Math.log(Math.max(1, p.tvl_usd)),
    }));
  };

  const byCat = new Map<string, SnapshotProtocol[]>();
  for (const p of live) {
    const c = p.category ?? 'Other';
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c)!.push(p);
  }
  const byCategory: GroupedFoldMetrics[] = [];
  const pooledPairs: Array<{ yt: number; ypHuber: number; ypTvl: number }> = [];
  for (const [cat, test] of [...byCat.entries()].sort((a, b) => b[1].length - a[1].length)) {
    if (test.length < 5) continue;
    const train = live.filter((p) => (p.category ?? 'Other') !== cat);
    const pairs = predict(train, test);
    pooledPairs.push(...pairs);
    byCategory.push(groupedMetrics(`leave-${cat}-out`, pairs));
  }
  const pooled = groupedMetrics('leave-category-out (pooled)', pooledPairs);

  const dated = live
    .filter((p) => p.listed_at)
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const pseudoTemporal: GroupedFoldMetrics[] = [];
  for (const frac of [0.5, 0.7]) {
    const cut = Math.floor(dated.length * frac);
    const train = dated.slice(0, cut);
    const test = dated.slice(cut);
    const pairs = predict(train, test);
    pseudoTemporal.push(
      groupedMetrics(
        `train oldest ${Math.round(frac * 100)}% (to ${train[train.length - 1]!.listed_at}), test newest`,
        pairs,
      ),
    );
  }

  // Rank stability between the full Huber ranking and TVL-only on rankable.
  const fullFit = fitHuberIRLS(protocols, asOf, model);
  const tvlAll = fitTvlOnly(live);
  const rankable = protocols.filter(isRankable);
  const rankOf = (fn: (p: SnapshotProtocol) => number): Map<string, number> => {
    const scored = rankable
      .map((p) => ({ slug: p.slug, v: fn(p) }))
      .sort((a, b) => b.v - a.v);
    const m = new Map<string, number>();
    scored.forEach((s, i) => m.set(s.slug, i + 1));
    return m;
  };
  const fullRank = rankOf((p) => impliedValue(p, asOf, model, fullFit).implied);
  const tvlRank = rankOf((p) => Math.exp(tvlAll.a + tvlAll.b * Math.log(Math.max(1, p.tvl_usd))));
  const topFull = [...fullRank.entries()]
    .filter(([, r]) => r <= 40)
    .map(([s]) => s);
  const topTvl = new Set(
    [...tvlRank.entries()].filter(([, r]) => r <= 40).map(([s]) => s),
  );
  const n = rankable.length;
  let d2 = 0;
  for (const p of rankable) {
    const a = fullRank.get(p.slug)!;
    const b = tvlRank.get(p.slug)!;
    d2 += (a - b) ** 2;
  }
  const rho = 1 - (6 * d2) / (n * (n * n - 1));

  // Expected-value ranking vs Huber-only and vs TVL-only.
  const huberForExpected = huberFit ?? fullFit;
  const oddsForExpected = oddsFit ?? fitOdds(protocols, asOf);
  const expectedRank = rankOf((p) => expectedValue(p, asOf, model, huberForExpected, oddsForExpected).expected);
  const spearman = (a: Map<string, number>, b: Map<string, number>): number => {
    let dd = 0;
    for (const p of rankable) dd += (a.get(p.slug)! - b.get(p.slug)!) ** 2;
    return roundTo(1 - (6 * dd) / (n * (n * n - 1)), 4);
  };
  const topSet = (m: Map<string, number>): Set<string> =>
    new Set([...m.entries()].filter(([, r]) => r <= 40).map(([s]) => s));
  const topExpected = topSet(expectedRank);
  const topHuber = topSet(fullRank);

  return {
    leave_category_out: { pooled, by_category: byCategory },
    pseudo_temporal: pseudoTemporal,
    rank_stability: {
      rankable_n: n,
      spearman_rho_full_vs_tvl_only: roundTo(rho, 4),
      top40_overlap_full_vs_tvl_only: topFull.filter((s) => topTvl.has(s)).length,
      top40_n: 40,
    },
    rank_stability_expected: {
      rankable_n: n,
      spearman_rho_expected_vs_huber: spearman(expectedRank, fullRank),
      top40_overlap_expected_vs_huber: [...topExpected].filter((s) => topHuber.has(s)).length,
      spearman_rho_expected_vs_tvl_only: spearman(expectedRank, tvlRank),
      top40_overlap_expected_vs_tvl_only: [...topExpected].filter((s) => topTvl.has(s)).length,
      top40_n: 40,
    },
  };
}

/** Build the complete radar output: training audit, fitted Huber model, LOO diagnostics, ranked board, and live set. */
export function buildRadar(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; radar: RadarData } {
  const trainingAudit = auditTrainingSelection(snapshot.protocols);
  const fit = fitHuberIRLS(snapshot.protocols, snapshot.as_of, model);
  const loo = evaluateLeaveOneOut(snapshot.protocols, snapshot.as_of, model);
  const oddsFit = fitOdds(snapshot.protocols, snapshot.as_of);
  const oddsValidation = evaluateOddsValidation(snapshot.protocols, snapshot.as_of);
  const bootstrap = bootstrapExpectedRanks(snapshot, model, 100);
  const board = buildBoard(snapshot, model, fit, oddsFit, bootstrap);
  const live = liveRows(snapshot);
  const watchSet = new Set(snapshot.watchlist);
  const earlyCount = board.filter((r) => !watchSet.has(r.slug)).length;

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: earlyCount,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    training_audit: trainingAudit,
    huber_fit: fit,
    loo_comparison: loo,
    odds_fit: oddsFit,
    odds_validation: oddsValidation,
    limitations: [...MODEL_LIMITATIONS],
    accounting: buildAccounting(snapshot),
    validation: evaluateGroupedValidation(snapshot.protocols, snapshot.as_of, model, fit, oddsFit),
  };
  return { board, radar };
}

/** Parse and validate `snapshot.json`. */
export function parseSnapshot(text: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SnapshotError('snapshot.json root must be a JSON object');
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.as_of)) {
    throw new SnapshotError('snapshot.json missing YYYY-MM-DD as_of date');
  }
  if (typeof obj.source !== 'string') {
    throw new SnapshotError('snapshot.json missing source string');
  }
  if (typeof obj.floor_usd !== 'number' || !Number.isSafeInteger(obj.floor_usd) || obj.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json missing positive integer floor_usd');
  }
  if (!Array.isArray(obj.protocols)) {
    throw new SnapshotError('snapshot.json missing protocols array');
  }
  if (!Array.isArray(obj.watchlist) || obj.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json missing watchlist string array');
  }

  const protocols: SnapshotProtocol[] = obj.protocols.map((entry, idx) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new SnapshotError(`snapshot.json protocol[${idx}] is not an object`);
    }
    const p = entry as Record<string, unknown>;
    if (
      typeof p.slug !== 'string' ||
      typeof p.name !== 'string' ||
      typeof p.tvl_usd !== 'number' ||
      !Number.isFinite(p.tvl_usd)
    ) {
      throw new SnapshotError(`snapshot.json protocol[${idx}] missing slug, name, or finite tvl_usd`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });

  return {
    as_of: obj.as_of,
    source: obj.source,
    floor_usd: obj.floor_usd,
    protocols,
    watchlist: obj.watchlist as string[],
  };
}

/** Validate the ranked board against all RULES.txt gate invariants. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) {
    return `board has ${board.length} rows (expected 100..4000)`;
  }

  const validSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seenSlugs = new Set<string>();
  for (const row of board) {
    if (row.slug.length < 1 || row.slug.length > 128 || /\s/.test(row.slug)) {
      return `invalid slug format: ${row.slug}`;
    }
    if (!validSlugs.has(row.slug)) {
      return `unknown snapshot slug: ${row.slug}`;
    }
    if (seenSlugs.has(row.slug)) {
      return `duplicate slug in board: ${row.slug}`;
    }
    seenSlugs.add(row.slug);

    if (typeof row.name !== 'string' || row.name.trim().length === 0) {
      return `${row.slug} has empty name`;
    }
    if (!Number.isSafeInteger(row.implied_value_usd) || row.implied_value_usd <= 0 || row.implied_value_usd > MAX_IMPLIED_USD) {
      return `${row.slug} has invalid implied_value_usd ${row.implied_value_usd}`;
    }
    if (!Number.isSafeInteger(row.implied_low_usd) || row.implied_low_usd <= 0 || row.implied_low_usd > row.implied_value_usd) {
      return `${row.slug} has invalid implied_low_usd ${row.implied_low_usd}`;
    }
    if (!Number.isSafeInteger(row.implied_high_usd) || row.implied_high_usd < row.implied_value_usd || row.implied_high_usd > MAX_IMPLIED_USD) {
      return `${row.slug} has invalid implied_high_usd ${row.implied_high_usd}`;
    }
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug} has ${row.farm_steps?.length ?? 0} farm steps`;
    }
    for (const step of row.farm_steps) {
      const trimmed = step.trim();
      if (trimmed.length < 20 || trimmed.length > 600) {
        return `${row.slug} has a farm step of ${trimmed.length} trimmed characters`;
      }
    }
  }

  const missingWatchlist = snapshot.watchlist.filter((s) => !seenSlugs.has(s));
  if (missingWatchlist.length > 0) {
    return `missing ${missingWatchlist.length} watchlist slug(s): ${missingWatchlist.slice(0, 5).join(', ')}`;
  }

  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < byRank.length; i++) {
    if (byRank[i]!.rank !== i + 1) {
      return `rank ${i + 1} expected, got ${byRank[i]!.rank}`;
    }
    if (i > 0 && byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) {
      return `rank ${i + 1} (${byRank[i]!.slug}) outranks rank ${i} on implied_value_usd`;
    }
  }

  if (byRank.length >= 2 && byRank[0]!.implied_value_usd === byRank[byRank.length - 1]!.implied_value_usd) {
    return `all ${byRank.length} rows share the same implied_value_usd`;
  }

  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
