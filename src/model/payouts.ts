import { DOMAIN_PAYOUTS, Sfc32Rng, deriveBlockSeed } from '../engine/prng';
import { clampNum, tierCrowdMultiplier } from './crowd';
import { sampleQualifyingRolloverEntry } from './rollover';
import {
  EM_MAX,
  EM_MIN,
  EM_SIGMA,
  EM_TYPICAL,
  SC_MAX,
  SC_MIN,
  SC_SIGMA,
  SC_TYPICAL,
  SS_TIERS,
  SWISS_EFFECTIVE_TAX_RATE,
  SWISS_TAX_THRESHOLD,
  generateSuperStarCode,
} from './tiers';

export interface JackpotOutcome {
  potChf: number;
  grossPayout: number;
  taxAmount: number;
  coWinners: number;
  cycleDraw: number;
  isSuper: boolean;
  isCap: boolean;
}

export interface SuperStarBatchOutcome {
  hitsByTier: Uint32Array;
  totalWon: number;
  perTicketWon: Float64Array;
  latestCode: string;
}

export const EM_MEAN = new Float64Array(13);
export const EM_VAR = new Float64Array(13);
export const SC_MEAN = new Float64Array(3);
export const SC_VAR = new Float64Array(3);

export function roundRappen(val: number): number {
  return Math.round(val * 20) / 20;
}

export function computeSwissTaxOnSingleWin(grossWin: number): number {
  return grossWin > SWISS_TAX_THRESHOLD
    ? roundRappen((grossWin - SWISS_TAX_THRESHOLD) * SWISS_EFFECTIVE_TAX_RATE)
    : 0;
}

export function sampleSingleEmHitGross(
  rng: Sfc32Rng,
  tierId: number,
  fullCrowd: number,
  ballCrowd: number,
  forceCapOverflow = false
): number {
  const min = EM_MIN[tierId];
  const max = EM_MAX[tierId];
  let raw = 0;
  if (tierId === 1 && (forceCapOverflow || rng.nextUniform01() < 0.02)) {
    // At €250M cap, excess Tier 1 overflow boosts 5+1 payouts significantly
    raw = 950_000 * Math.exp(0.32 * rng.nextNormal());
  } else {
    raw = EM_TYPICAL[tierId] * Math.exp(EM_SIGMA[tierId] * rng.nextNormal());
  }
  raw *= tierCrowdMultiplier(tierId, fullCrowd, ballCrowd);
  return roundRappen(clampNum(raw, min, max));
}

export function sampleSingleScHit(
  rng: Sfc32Rng,
  scId: number,
  mainCrowd: number,
  sameMainExtra: number
): number {
  if (scId === 0) {
    const coWinners = rng.samplePoisson(0.55 * mainCrowd) + sameMainExtra;
    return roundRappen(Math.max(SC_MIN[0], 150_000 / (1 + coWinners)));
  }
  if (scId === 1) {
    const mult = (1.0 + 160.0) / (1.0 + 160.0 * mainCrowd);
    const raw = SC_TYPICAL[1] * Math.exp(SC_SIGMA[1] * rng.nextNormal()) * mult;
    return roundRappen(clampNum(raw, SC_MIN[1], SC_MAX[1]));
  }
  const raw = SC_TYPICAL[2] * Math.exp(SC_SIGMA[2] * rng.nextNormal());
  return roundRappen(clampNum(raw, SC_MIN[2], SC_MAX[2]));
}

// Deterministic baseline mean & variance calibration for O(1) CLT batch evaluation
(function calibrateTierMoments() {
  const calRng = new Sfc32Rng(deriveBlockSeed(0x43414c49, 0, DOMAIN_PAYOUTS));
  const SAMPLES = 4096;

  for (let t = 1; t < 13; t++) {
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const x = sampleSingleEmHitGross(calRng, t, 1.0, 1.0);
      sum += x;
      sumSq += x * x;
    }
    EM_MEAN[t] = sum / SAMPLES;
    EM_VAR[t] = Math.max(0.01, sumSq / SAMPLES - EM_MEAN[t] * EM_MEAN[t]);
  }
  EM_MEAN[0] = 62_000_000;
  EM_VAR[0] = 1e14;

  for (let s = 0; s < 3; s++) {
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const x = sampleSingleScHit(calRng, s, 1.0, 0);
      sum += x;
      sumSq += x * x;
    }
    SC_MEAN[s] = sum / SAMPLES;
    SC_VAR[s] = Math.max(0.01, sumSq / SAMPLES - SC_MEAN[s] * SC_MEAN[s]);
  }
})();

export function sampleEmTierBatchGrossAndTax(
  rng: Sfc32Rng,
  tierId: number,
  hits: number,
  fullCrowd: number,
  ballCrowd: number,
  forceCapOverflow = false
): { gross: number; tax: number } {
  if (hits <= 0) return { gross: 0, tax: 0 };
  if (hits <= 16 || tierId === 1) {
    let grossSum = 0;
    let taxSum = 0;
    for (let k = 0; k < hits; k++) {
      const g = sampleSingleEmHitGross(rng, tierId, fullCrowd, ballCrowd, forceCapOverflow);
      grossSum += g;
      if (g > SWISS_TAX_THRESHOLD) taxSum += computeSwissTaxOnSingleWin(g);
    }
    return { gross: roundRappen(grossSum), tax: roundRappen(taxSum) };
  }
  const mult = tierCrowdMultiplier(tierId, fullCrowd, ballCrowd);
  const mean = EM_MEAN[tierId] * mult;
  const variance = EM_VAR[tierId] * mult * mult;
  const loBound = hits * EM_MIN[tierId];
  const hiBound = hits * EM_MAX[tierId];
  const sum = roundRappen(hits * mean + Math.sqrt(hits * variance) * rng.nextNormal());
  return { gross: clampNum(sum, loBound, hiBound), tax: 0 };
}

export function sampleScTierBatchPayout(
  rng: Sfc32Rng,
  scId: number,
  hits: number,
  mainCrowd: number,
  sameMainExtra: number
): number {
  if (hits <= 0) return 0;
  if (hits <= 16 || scId === 0) {
    let sum = 0;
    for (let k = 0; k < hits; k++) {
      sum += sampleSingleScHit(rng, scId, mainCrowd, sameMainExtra);
    }
    return roundRappen(sum);
  }
  const mult = scId === 1 ? (1.0 + 160.0) / (1.0 + 160.0 * mainCrowd) : 1.0;
  const mean = Math.min(SC_MAX[scId], SC_MEAN[scId] * mult);
  const variance = SC_VAR[scId] * mult * mult;
  const loBound = hits * SC_MIN[scId];
  const hiBound = hits * SC_MAX[scId];
  const sum = roundRappen(hits * mean + Math.sqrt(hits * variance) * rng.nextNormal());
  return clampNum(sum, loBound, hiBound);
}

export function sampleRealisticJackpotOutcome(
  rng: Sfc32Rng,
  fullCrowd: number,
  minPotChf = 0
): JackpotOutcome {
  const entry = sampleQualifyingRolloverEntry(rng, minPotChf);
  const coWinners = rng.samplePoisson(entry.lambda * fullCrowd);
  const grossPayout = roundRappen(entry.potChf / (1 + coWinners));
  const taxAmount = computeSwissTaxOnSingleWin(grossPayout);
  return {
    potChf: entry.potChf,
    grossPayout,
    taxAmount,
    coWinners,
    cycleDraw: entry.cycleDraw,
    isSuper: entry.isSuper,
    isCap: entry.isCap,
  };
}

/**
 * Evaluates Swiss Super-Star outcomes across `draws` x `ticketCount` lines.
 * Exact per-ticket binomial/multinomial draw distribution, O(ticketCount) in Warp mode.
 */
export function sampleSuperStarBatch(
  rng: Sfc32Rng,
  draws: number,
  ticketCount: number
): SuperStarBatchOutcome {
  const hitsByTier = new Uint32Array(SS_TIERS.length);
  const perTicketWon = new Float64Array(ticketCount);
  let totalWon = 0;
  const latestCode = generateSuperStarCode(rng);

  if (draws <= 0 || ticketCount <= 0) {
    return { hitsByTier, totalWon, perTicketWon, latestCode };
  }

  for (let i = 0; i < ticketCount; i++) {
    for (let t = 0; t < SS_TIERS.length; t++) {
      const h = rng.sampleBinomial(draws, SS_TIERS[t].probability);
      if (h > 0) {
        hitsByTier[t] += h;
        const won = h * SS_TIERS[t].payoutChf;
        perTicketWon[i] += won;
        totalWon += won;
      }
    }
  }

  return { hitsByTier, totalWon, perTicketWon, latestCode };
}
