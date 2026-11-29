import { DOMAIN_ROLLOVER, Sfc32Rng, deriveBlockSeed } from '../engine/prng';
import { FX_CHF_PER_EUR, JACKPOT_BASE_ODDS } from './tiers';

export const ROLLOVER_TABLE_SIZE = 16384; // Power-of-2 stationary European rollover cycle table

export const ROLLOVER_POT_CHF = new Float64Array(ROLLOVER_TABLE_SIZE);
export const ROLLOVER_LAMBDA = new Float32Array(ROLLOVER_TABLE_SIZE);
export const ROLLOVER_DRAW_NUM = new Uint8Array(ROLLOVER_TABLE_SIZE);
export const ROLLOVER_FLAGS = new Uint8Array(ROLLOVER_TABLE_SIZE); // bit 0 = Superdraw, bit 1 = €250M Cap

export interface RolloverEntry {
  potChf: number;
  lambda: number;
  cycleDraw: number;
  isSuper: boolean;
  isCap: boolean;
}

(function buildStationaryRolloverTable() {
  const rng = new Sfc32Rng(deriveBlockSeed(0x524f4c4c, 0, DOMAIN_ROLLOVER));
  const BASE_EUR = 17e6;
  const SUPER_EUR = 130e6;
  const CAP_EUR = 250e6;

  let potEur = BASE_EUR;
  let drawInCycle = 1;
  let cappedDraws = 0;
  let isSuperCycle = false;

  const totalSteps = ROLLOVER_TABLE_SIZE + 512;
  for (let step = 0; step < totalSteps; step++) {
    const isFriday = (step & 1) === 1;
    const baseSales = isFriday ? 31e6 : 22e6;
    const hype =
      Math.pow(Math.max(0, (potEur - BASE_EUR) / (CAP_EUR - BASE_EUR)), 1.25) * 38e6;
    const sales = baseSales + hype * (0.9 + 0.2 * rng.nextUniform01());

    const poolEur = sales * 1.1; // Official €1.10/line Common Prize Fund contribution
    const tier1Share = drawInCycle <= 5 ? 0.5 : 0.42;
    if (drawInCycle > 1) {
      potEur = Math.min(CAP_EUR, potEur + poolEur * tier1Share);
    }
    const atCap = potEur >= CAP_EUR - 1;
    if (atCap) cappedDraws++;

    const lam = sales / JACKPOT_BASE_ODDS;
    if (step >= 512) {
      const idx = step - 512;
      ROLLOVER_POT_CHF[idx] = Math.round(potEur * FX_CHF_PER_EUR);
      ROLLOVER_LAMBDA[idx] = lam;
      ROLLOVER_DRAW_NUM[idx] = Math.min(255, drawInCycle);
      ROLLOVER_FLAGS[idx] = (isSuperCycle ? 1 : 0) | (atCap ? 2 : 0);
    }

    const winners = rng.samplePoisson(lam);
    if (winners > 0 || cappedDraws >= 5) {
      isSuperCycle = rng.nextUniform01() < 0.065; // Reserve-fund €130M Superdraws (~4-5x/yr)
      potEur = isSuperCycle ? SUPER_EUR : BASE_EUR;
      drawInCycle = 1;
      cappedDraws = 0;
    } else {
      drawInCycle++;
    }
  }
})();

export function getRolloverEntry(index: number): RolloverEntry {
  const idx = index & (ROLLOVER_TABLE_SIZE - 1);
  const flags = ROLLOVER_FLAGS[idx];
  return {
    potChf: ROLLOVER_POT_CHF[idx],
    lambda: ROLLOVER_LAMBDA[idx],
    cycleDraw: ROLLOVER_DRAW_NUM[idx],
    isSuper: (flags & 1) !== 0,
    isCap: (flags & 2) !== 0,
  };
}

/**
 * Counts how many calendar draws pass to observe `targetPlayed` qualifying draws
 * (pot >= thresholdChf) in O(1) for full table periods + O(remainder).
 */
export function countQualifyingCalendarDraws(
  startCalIdx: number,
  targetPlayed: number,
  thresholdChf: number
): { calendarDraws: number; nextCalIdx: number; lastEntry: RolloverEntry } {
  if (targetPlayed <= 0) {
    const idx = startCalIdx & (ROLLOVER_TABLE_SIZE - 1);
    return { calendarDraws: 0, nextCalIdx: idx, lastEntry: getRolloverEntry(idx) };
  }

  let qualifyingPerCycle = 0;
  let lastValidInCycle = 0;
  for (let i = 0; i < ROLLOVER_TABLE_SIZE; i++) {
    if (ROLLOVER_POT_CHF[i] >= thresholdChf) {
      qualifyingPerCycle++;
      lastValidInCycle = i;
    }
  }

  // Fallback safety if threshold exceeds max table value
  if (qualifyingPerCycle === 0) {
    return {
      calendarDraws: targetPlayed * 50,
      nextCalIdx: (startCalIdx + targetPlayed) & (ROLLOVER_TABLE_SIZE - 1),
      lastEntry: getRolloverEntry(lastValidInCycle),
    };
  }

  let calDraws = 0;
  let remaining = targetPlayed;
  if (remaining > qualifyingPerCycle) {
    const fullCycles = Math.floor((remaining - 1) / qualifyingPerCycle);
    calDraws += fullCycles * ROLLOVER_TABLE_SIZE;
    remaining -= fullCycles * qualifyingPerCycle;
  }

  let idx = startCalIdx & (ROLLOVER_TABLE_SIZE - 1);
  let lastMatchedIdx = idx;
  while (remaining > 0) {
    calDraws++;
    if (ROLLOVER_POT_CHF[idx] >= thresholdChf) {
      lastMatchedIdx = idx;
      remaining--;
    }
    idx = (idx + 1) & (ROLLOVER_TABLE_SIZE - 1);
  }

  return {
    calendarDraws: calDraws,
    nextCalIdx: idx,
    lastEntry: getRolloverEntry(lastMatchedIdx),
  };
}

export function sampleQualifyingRolloverEntry(
  rng: Sfc32Rng,
  minPotChf = 0
): RolloverEntry {
  if (minPotChf <= 0) {
    return getRolloverEntry(rng.nextUint32());
  }
  const start = rng.nextUint32() & (ROLLOVER_TABLE_SIZE - 1);
  for (let offset = 0; offset < ROLLOVER_TABLE_SIZE; offset++) {
    const idx = (start + offset) & (ROLLOVER_TABLE_SIZE - 1);
    if (ROLLOVER_POT_CHF[idx] >= minPotChf) {
      return getRolloverEntry(idx);
    }
  }
  return getRolloverEntry(start);
}
