// Odds term evidence for display only (v4). Does not affect ranking or board.json.
// Bootstrap coefficient CIs, leave-category-out drop-one-term ablation, and a
// seeded placebo term, all on the same mature cohort as fitOdds in model.ts.
// Placebo definition: a uniform(0,1) feature from a fixed-seed Mulberry32 PRNG,
// assigned per protocol in slug order, added as a fifth term. It is rejected
// when its bootstrap 95% CI includes zero and adding it does not materially
// change leave-category-out Brier (|delta| < 0.002).
import { ageDays, fitOdds, isPreToken, selectOddsCohort } from './model.ts';
import type { SnapshotProtocol } from './model.ts';

export interface OddsTermEvidence {
  seed: number;
  bootstrap_draws: number;
  terms: Array<{
    name: string;
    estimate: number;
    ci95_low: number;
    ci95_high: number;
    distinct_from_zero_95pct: boolean;
    /** LCO Brier when this term is dropped minus full-model LCO Brier. */
    ablation_brier_delta: number;
  }>;
  full_lco_brier: number;
  placebo: {
    estimate: number;
    ci95_low: number;
    ci95_high: number;
    distinct_from_zero_95pct: boolean;
    lco_brier_with_placebo: number;
    brier_delta: number;
    rejected: boolean;
  };
}

const SEED = 0x4f445431;
const DRAWS = 500;
const NAMES = ['log_tvl', 'growth_fraction', 'log_age_years', 'log1p_chains'];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round4 = (v: number) => Math.round(v * 10000) / 10000;
const sigmoid = (z: number) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

function features(p: SnapshotProtocol, asOf: string, medianAge: number, growthDomain: readonly [number, number], maxAge: number): number[] {
  const age = clamp(ageDays(asOf, p.listed_at) ?? medianAge, 365, maxAge);
  const growth = clamp(clamp(p.change_7d ?? 0, -60, 120), growthDomain[0], growthDomain[1]);
  return [1, Math.log(Math.max(1, p.tvl_usd)), growth / 100, Math.log(Math.max(1, age) / 365), Math.log(1 + (p.chains?.length ?? 0))];
}

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    const d = M[c]![c]!;
    for (let j = c; j <= n; j++) M[c]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]!;
      for (let j = c; j <= n; j++) M[r]![j]! -= f * M[c]![j]!;
    }
  }
  return M.map((row) => row[n]!);
}

function fitLogistic(X: number[][], y: number[]): number[] {
  const k = X[0]!.length;
  const base = y.reduce((s, v) => s + v, 0) / y.length;
  let beta = new Array<number>(k).fill(0);
  beta[0] = Math.log(Math.max(1e-6, base / Math.max(1e-6, 1 - base)));
  for (let iter = 0; iter < 50; iter++) {
    const grad = new Array<number>(k).fill(0);
    const hess = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    for (let i = 0; i < X.length; i++) {
      const p = sigmoid(X[i]!.reduce((s, v, j) => s + v * beta[j]!, 0));
      const w = Math.max(1e-9, p * (1 - p));
      for (let j = 0; j < k; j++) {
        grad[j]! += X[i]![j]! * (y[i]! - p);
        for (let m = 0; m < k; m++) hess[j]![m]! += w * X[i]![j]! * X[i]![m]!;
      }
    }
    for (let j = 1; j < k; j++) hess[j]![j]! += 1e-6;
    let step: number[];
    try { step = solve(hess, grad); } catch { break; }
    let scale = 1;
    while (scale > 1 / 16 && Math.max(...step.map(Math.abs)) * scale > 5) scale /= 2;
    const next = beta.map((v, j) => v + step[j]! * scale);
    const maxStep = Math.max(...next.map((v, j) => Math.abs(v - beta[j]!)));
    beta = next;
    if (maxStep < 1e-8) break;
  }
  return beta;
}

export function oddsTermEvidence(protocols: readonly SnapshotProtocol[], asOf: string): OddsTermEvidence {
  const cohort = selectOddsCohort(protocols, asOf);
  const fit = fitOdds(protocols, asOf);
  const maxAge = fit.age_domain_days[1];
  const placeboOf = new Map<string, number>();
  const prng = rng(SEED ^ 0x504c4143);
  for (const p of cohort) placeboOf.set(p.slug, prng());
  const X = cohort.map((p) => features(p, asOf, fit.median_age_days, fit.growth_domain_pct, maxAge));
  const y = cohort.map((p) => (isPreToken(p) ? 0 : 1));
  const Xp = X.map((row, i) => [...row, placeboOf.get(cohort[i]!.slug)!]);

  // Bootstrap coefficient CIs (full model and placebo-augmented model).
  const boot: number[][] = Array.from({ length: 5 }, () => []);
  const bootP: number[] = [];
  const brng = rng(SEED);
  for (let d = 0; d < DRAWS; d++) {
    const idx = Array.from({ length: cohort.length }, () => Math.floor(brng() * cohort.length));
    const beta = fitLogistic(idx.map((i) => X[i]!), idx.map((i) => y[i]!));
    beta.forEach((v, j) => boot[j]!.push(v));
    bootP.push(fitLogistic(idx.map((i) => Xp[i]!), idx.map((i) => y[i]!))[5]!);
  }
  const ci = (vals: number[]): [number, number] => {
    const s = [...vals].sort((a, b) => a - b);
    return [round4(s[Math.floor(0.025 * s.length)]!), round4(s[Math.min(s.length - 1, Math.floor(0.975 * s.length))]!)];
  };

  // Leave-category-out Brier for a column subset (same folds as model.ts).
  const lcoBrier = (cols: number[], withPlacebo: boolean): number => {
    const byCat = new Map<string, number[]>();
    cohort.forEach((p, i) => {
      const c = p.category ?? 'Other';
      if (!byCat.has(c)) byCat.set(c, []);
      byCat.get(c)!.push(i);
    });
    let sum = 0;
    let n = 0;
    for (const [cat, testIdx] of byCat) {
      if (testIdx.length < 10) continue;
      const trainIdx = cohort.map((p, i) => i).filter((i) => (cohort[i]!.category ?? 'Other') !== cat);
      if (trainIdx.length < 20) continue;
      const pick = (i: number) => {
        const row = cols.map((c) => X[i]![c]!);
        if (withPlacebo) row.push(placeboOf.get(cohort[i]!.slug)!);
        return row;
      };
      const beta = fitLogistic(trainIdx.map(pick), trainIdx.map((i) => y[i]!));
      for (const i of testIdx) {
        const p = clamp(sigmoid(pick(i).reduce((s, v, j) => s + v * beta[j]!, 0)), 0.001, 0.999);
        sum += (p - y[i]!) ** 2;
        n++;
      }
    }
    return n > 0 ? round4(sum / n) : 0;
  };

  const fullBrier = lcoBrier([0, 1, 2, 3, 4], false);
  const terms = NAMES.map((name, t) => {
    const [lo, hi] = ci(boot[t + 1]!);
    const cols = [0, 1, 2, 3, 4].filter((c) => c !== t + 1);
    return {
      name,
      estimate: round4(fit.coefficients[t + 1]!),
      ci95_low: lo,
      ci95_high: hi,
      distinct_from_zero_95pct: lo > 0 || hi < 0,
      ablation_brier_delta: round4(lcoBrier(cols, false) - fullBrier),
    };
  });
  const [plo, phi] = ci(bootP);
  const placeboBeta = fitLogistic(Xp, y)[5]!;
  const placeboBrier = lcoBrier([0, 1, 2, 3, 4], true);
  const placeboDelta = round4(placeboBrier - fullBrier);
  return {
    seed: SEED,
    bootstrap_draws: DRAWS,
    terms,
    full_lco_brier: fullBrier,
    placebo: {
      estimate: round4(placeboBeta),
      ci95_low: plo,
      ci95_high: phi,
      distinct_from_zero_95pct: plo > 0 || phi < 0,
      lco_brier_with_placebo: placeboBrier,
      brier_delta: placeboDelta,
      rejected: plo <= 0 && phi >= 0 && Math.abs(placeboDelta) < 0.002,
    },
  };
}
