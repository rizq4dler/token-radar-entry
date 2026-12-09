/**
 * Token launch radar model: fits a robust Huber IRLS log-linear regression on
 * live-token protocols from a sealed DefiLlama snapshot, evaluates fit quality
 * via deterministic leave-one-out cross-validation against fixed-multiple
 * baselines, and scores pre-token protocols with both point estimates and
 * low/high prediction bounds.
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

export const MODEL_VERSION = 'huber-irls-v1';
export const EARLY_ROWS = 160;
export const LIVE_ROWS = 24;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface HuberFit {
  sample_size: number;
  huber_k: number;
  iterations: number;
  converged: boolean;
  median_age_days: number;
  residual_scale: number;
  interval_z: number;
  /** [intercept, log_tvl, growth_fraction, age_years] */
  coefficients: [number, number, number, number];
  /** (X^T W X)^-1 for leverage-aware prediction intervals */
  inv_xtwx: number[][];
  downweighted_count: number;
}

export interface ErrorMetrics {
  n: number;
  rmse_log: number;
  mae_log: number;
  medae_log: number;
  mdape_pct: number;
  r2_log: number;
}

export interface LooComparison {
  sample_size: number;
  huber_irls: ErrorMetrics;
  ols_log: ErrorMetrics;
  fixed_multiple: ErrorMetrics;
  starter_heuristic: ErrorMetrics;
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
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    log_tvl_elasticity?: number;
    huber_residual_scale?: number;
    prediction_leverage?: number;
  };
  farm_steps: string[];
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
  growth_multiplier: number;
  maturity_multiplier: number;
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
  huber_fit?: HuberFit;
  loo_comparison?: LooComparison;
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
const INTERVAL_Z_IQR = 0.6744897501960817; // ~50% central interval in log space
const MIN_TRAINING_ROWS = 8;
const VERSION_SUFFIX_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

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

function dot(a: readonly number[], b: readonly number[]): number {
  let acc = 0;
  for (let i = 0; i < a.length; i++) acc += a[i]! * b[i]!;
  return acc;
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
): { x: [number, number, number, number]; growthPct: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const rawGrowth = finiteOr(p.change_7d, 0);
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);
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

/** Invert a symmetric positive-definite `p x p` matrix using linear solves. */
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

/**
 * Fit a Huber M-estimator via Iteratively Reweighted Least Squares (IRLS) in
 * log-market-cap space:
 *   ln(mcap_usd) = b0 + b1 * ln(tvl_usd) + b2 * (growth_pct / 100) + b3 * (age_days / 365)
 */
export function fitHuberIRLS(
  protocols: readonly SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
  options: { k?: number; maxIter?: number; tol?: number } = {},
): HuberFit {
  const k = options.k ?? HUBER_TUNING_K;
  const maxIter = options.maxIter ?? 60;
  const tol = options.tol ?? 1e-8;

  const train = selectLiveTrainingSet(protocols);
  if (train.length < MIN_TRAINING_ROWS) {
    return {
      sample_size: train.length,
      huber_k: k,
      iterations: 0,
      converged: false,
      median_age_days: model.unknown_age_days,
      residual_scale: 1,
      interval_z: INTERVAL_Z_IQR,
      coefficients: [Math.log(Math.max(1e-6, model.base_multiple)), 1, 0, 0],
      inv_xtwx: identityMatrix(4).map((row) => row.map((v) => v * 0.05)),
      downweighted_count: 0,
    };
  }

  const knownAges = train
    .map((p) => ageDays(asOf, p.listed_at))
    .filter((d): d is number => d !== null);
  const medianAgeDays = knownAges.length > 0 ? computeMedian(knownAges) : model.unknown_age_days;

  const X = train.map((p) => buildFeatureVector(p, asOf, model, medianAgeDays).x);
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

  return {
    sample_size: train.length,
    huber_k: k,
    iterations,
    converged,
    median_age_days: roundTo(medianAgeDays, 2),
    residual_scale: roundTo(residualScale, 6),
    interval_z: INTERVAL_Z_IQR,
    coefficients: [
      roundTo(beta[0]!, 8),
      roundTo(beta[1]!, 8),
      roundTo(beta[2]!, 8),
      roundTo(beta[3]!, 8),
    ],
    inv_xtwx: invXtwx,
    downweighted_count: downweightedCount,
  };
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

function summarizeLogErrors(yTrue: readonly number[], yPred: readonly number[]): ErrorMetrics {
  const n = yTrue.length;
  if (n === 0) {
    return { n: 0, rmse_log: 0, mae_log: 0, medae_log: 0, mdape_pct: 0, r2_log: 0 };
  }
  const errors = yTrue.map((yt, i) => yt - yPred[i]!);
  const absErrors = errors.map((e) => Math.abs(e));
  const mse = errors.reduce((acc, e) => acc + e * e, 0) / n;
  const mae = absErrors.reduce((acc, e) => acc + e, 0) / n;
  const medae = computeMedian(absErrors);
  const relErrors = errors.map((e) => Math.abs(Math.exp(-e) - 1));
  const mdape = computeMedian(relErrors) * 100;

  const yMean = yTrue.reduce((acc, y) => acc + y, 0) / n;
  const sst = yTrue.reduce((acc, y) => acc + (y - yMean) ** 2, 0);
  const sse = errors.reduce((acc, e) => acc + e * e, 0);
  const r2 = sst > 0 ? 1 - sse / sst : 0;

  return {
    n,
    rmse_log: roundTo(Math.sqrt(mse), 4),
    mae_log: roundTo(mae, 4),
    medae_log: roundTo(medae, 4),
    mdape_pct: roundTo(mdape, 2),
    r2_log: roundTo(r2, 4),
  };
}

/**
 * Deterministic leave-one-out cross-validation comparing Huber IRLS against OLS
 * in log scale, a fixed multiple (`base_multiple * tvl_usd`), and the heuristic
 * starter formula.
 */
export function evaluateLeaveOneOut(
  protocols: readonly SnapshotProtocol[],
  asOf: string,
  model: ModelConstants = MODEL,
): LooComparison {
  const live = selectLiveTrainingSet(protocols);
  const n = live.length;
  const yTrue: number[] = [];
  const predHuber: number[] = [];
  const predOls: number[] = [];
  const predFixed: number[] = [];
  const predStarter: number[] = [];

  for (let i = 0; i < n; i++) {
    const heldOut = live[i]!;
    const train = live.filter((_, idx) => idx !== i);
    const fit = fitHuberIRLS(train, asOf, model);

    const knownAges = train
      .map((p) => ageDays(asOf, p.listed_at))
      .filter((d): d is number => d !== null);
    const medAge = knownAges.length > 0 ? computeMedian(knownAges) : model.unknown_age_days;

    const Xtr = train.map((p) => buildFeatureVector(p, asOf, model, medAge).x);
    const ytr = train.map((p) => Math.log(p.mcap_usd!));
    const olsBeta =
      train.length >= MIN_TRAINING_ROWS
        ? solveWeightedLeastSquares(Xtr, ytr, new Array<number>(train.length).fill(1)).beta
        : [Math.log(Math.max(1e-6, model.base_multiple)), 1, 0, 0];

    const { x, growthPct, age } = buildFeatureVector(heldOut, asOf, model, fit.median_age_days);
    const { x: xOls } = buildFeatureVector(heldOut, asOf, model, medAge);

    yTrue.push(Math.log(heldOut.mcap_usd!));
    predHuber.push(dot(x, fit.coefficients));
    predOls.push(dot(xOls, olsBeta));
    predFixed.push(Math.log(Math.max(1, Math.round(heldOut.tvl_usd * model.base_multiple))));

    const gMult = 1 + (growthPct / 100) * model.growth_weight;
    const mAge = age ?? model.unknown_age_days;
    const mMult =
      model.maturity_floor +
      (clamp(mAge, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
    predStarter.push(Math.log(Math.max(1, Math.round(heldOut.tvl_usd * model.base_multiple * gMult * mMult))));
  }

  const huberMetrics = summarizeLogErrors(yTrue, predHuber);
  const olsMetrics = summarizeLogErrors(yTrue, predOls);
  const fixedMetrics = summarizeLogErrors(yTrue, predFixed);
  const starterMetrics = summarizeLogErrors(yTrue, predStarter);

  return {
    sample_size: n,
    huber_irls: huberMetrics,
    ols_log: olsMetrics,
    fixed_multiple: fixedMetrics,
    starter_heuristic: starterMetrics,
    huber_beats_fixed_rmse: huberMetrics.rmse_log < fixedMetrics.rmse_log,
    huber_beats_fixed_mae: huberMetrics.mae_log < fixedMetrics.mae_log,
    huber_beats_fixed_medae: huberMetrics.medae_log < fixedMetrics.medae_log,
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
 * Score a single protocol. When a fitted `HuberFit` is passed, uses the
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
  const growthPct = clamp(rawGrowth, model.growth_floor, model.growth_cap);

  if (fit !== undefined) {
    const { x } = buildFeatureVector(protocol, asOf, model, fit.median_age_days);
    const logPred = dot(x, fit.coefficients);
    const leverage = quadraticForm(x, fit.inv_xtwx);
    const seLog = fit.residual_scale * Math.sqrt(1 + leverage);
    const halfWidth = fit.interval_z * seLog;

    const implied = clamp(Math.round(Math.exp(logPred)), 1, MAX_IMPLIED_USD);
    const low = clamp(Math.round(Math.exp(logPred - halfWidth)), 1, implied);
    const high = clamp(Math.round(Math.exp(logPred + halfWidth)), implied, MAX_IMPLIED_USD);

    const growthMult = Math.exp(fit.coefficients[2] * (growthPct / 100));
    const ageYrs = (age ?? fit.median_age_days) / 365;
    const maturityMult = Math.exp(fit.coefficients[3] * ageYrs);

    return { implied, low, high, growthPct, growthMult, maturityMult, age, leverage };
  }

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

function primaryChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its primary network';
}

function targetDepositUsd(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function qualifyingWindowDays(age: number | null): number {
  if (age === null) return 35;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function categoryAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const cat = (p.category ?? '').toLowerCase();
  if (cat.includes('lend') || cat.includes('cdp') || cat.includes('collateral')) {
    return `Deposit $${capital} of USDC as collateral on ${p.name} (${chain}) and borrow a conservative 25% share.`;
  }
  if (cat.includes('dex') || cat.includes('yield') || cat.includes('leveraged farm')) {
    return `Add $${capital} to a deep stable or core liquidity pool on ${p.name} (${chain}) and keep LP tokens unstaked or staked in-app.`;
  }
  if (cat.includes('bridge')) {
    return `Bridge $${capital} in USDC to ${chain} via ${p.name} and complete at least two distinct cross-chain transfers.`;
  }
  if (cat.includes('staking') || cat.includes('restak')) {
    return `Stake $${capital} equivalent of the base gas asset through ${p.name} on ${chain} and hold the receipt token.`;
  }
  if (cat.includes('perpetual') || cat.includes('derivative')) {
    return `Post $${capital} USDC margin on ${p.name} (${chain}) and maintain modest two-way volume without excessive leverage.`;
  }
  if (cat.includes('prediction')) {
    return `Allocate $${capital} across two active markets on ${p.name} (${chain}) and hold positions until resolution.`;
  }
  if (cat.includes('curator') || cat.includes('allocator')) {
    return `Allocate $${capital} into an active ${p.name} strategy vault on ${chain} and keep vault shares in your wallet.`;
  }
  if (cat.includes('stable') || cat.includes('rwa')) {
    return `Mint or hold $${capital} of ${p.name}'s core asset on ${chain} across multiple snapshot intervals.`;
  }
  if (cat.includes('insurance')) {
    return `Underwrite or purchase $${capital} of protocol cover on ${p.name} (${chain}) for an active term.`;
  }
  return `Deploy $${capital} of USDC into ${p.name}'s primary contract on ${chain} and retain the position receipt.`;
}

/** Format one farm step string within the gate's 20..600 trimmed-character requirement. */
export function stepText(step: FarmStep): string {
  let out = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`.trim();
  if (out.length > 600) out = `${out.slice(0, 596)}...`;
  if (out.length < 20) out = `${out} Verify on the official app.`;
  return out;
}

/** Derive concrete farming steps purely from snapshot attributes (no hardcoded protocol names). */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = primaryChain(p);
  const capital = targetDepositUsd(p);
  const windowDays = qualifyingWindowDays(age);
  const gasSetup = capital >= 150 ? 6 : 3;
  const cadenceNote =
    p.change_7d !== null && p.change_7d >= 10
      ? 'weekly while TVL momentum remains elevated'
      : 'once every 7 to 10 days';

  return [
    {
      text: `Prepare a dedicated wallet on ${chain} funded solely for farming ${p.name} and verify the official domain before signing.`,
      cost: `~$2 in ${chain} gas`,
      time: '10 minutes',
    },
    {
      text: categoryAction(p, capital, chain),
      cost: `$${capital} working capital + ~$${gasSetup} gas`,
      time: '15 minutes',
    },
    {
      text: `Refresh on-chain activity ${cadenceNote} with a small rebalance, claim, or governance interaction.`,
      cost: `~$1-3 gas per action`,
      time: '10 minutes per cycle',
    },
    {
      text: `Maintain active balance for at least ${windowDays} consecutive days to span multiple eligibility checkpoints.`,
      cost: `$${capital} capital lockup (recoverable)`,
      time: `${windowDays} days`,
    },
    {
      text: `Track every transaction hash, chain, and entry date in a ledger and monitor ${p.name}'s official announcements for claim windows.`,
      cost: '$0',
      time: '5 minutes weekly',
    },
  ];
}

/** Build the ranked pre-token board covering the entire watchlist plus top early pre-token protocols below the floor. */
export function buildBoard(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
  fit?: HuberFit,
): BoardRow[] {
  const fitted = fit ?? fitHuberIRLS(snapshot.protocols, snapshot.as_of, model);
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
    val: impliedValue(p, snapshot.as_of, model, fitted),
  }));

  scored.sort(
    (a, b) => b.val.implied - a.val.implied || compareStrings(a.p.slug, b.p.slug),
  );

  return scored.map((item, idx) => ({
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
    age_days: item.val.age,
    implied_value_usd: item.val.implied,
    implied_low_usd: item.val.low,
    implied_high_usd: item.val.high,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: item.val.growthPct,
      growth_multiplier: roundTo(item.val.growthMult, 4),
      maturity_multiplier: roundTo(item.val.maturityMult, 4),
      age_days: item.val.age,
      log_tvl_elasticity: roundTo(fitted.coefficients[1], 4),
      huber_residual_scale: roundTo(fitted.residual_scale, 4),
      prediction_leverage: roundTo(item.val.leverage, 6),
    },
    farm_steps: farmSteps(item.p, item.val.age).map(stepText),
  }));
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
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
  };
}

/** Build the complete radar output: fitted Huber model, LOO diagnostics, ranked pre-token board, and live set. */
export function buildRadar(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { board: BoardRow[]; radar: RadarData } {
  const fit = fitHuberIRLS(snapshot.protocols, snapshot.as_of, model);
  const loo = evaluateLeaveOneOut(snapshot.protocols, snapshot.as_of, model);
  const board = buildBoard(snapshot, model, fit);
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
    huber_fit: fit,
    loo_comparison: loo,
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
