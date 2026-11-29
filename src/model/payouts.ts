import { DOMAIN_PAYOUTS, Sfc32Rng, deriveBlockSeed, mix32 } from '../engine/prng';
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

/*
 * Replay determinism: every random amount below is a pure function of
 * (master seed, block, stream, position inside the block). It never depends on how
 * many draws are committed at once, so every simulation speed pays the same.
 */

/** The first hits of a stream within a block are sampled one by one. */
const EXACT_HITS = 16;
/** Later hits are grouped; each hit in a group pays the group's sampled average. */
const GROUP_HITS = 64;

/** One independent payout stream: a ticket/tier combination within a block. */
export interface PayoutStream {
  masterSeed: number;
  blockId: number;
  stream: number;
}

const keyedRng = new Sfc32Rng(new Uint32Array([1, 2, 3, 4]));

/** Returns a shared RNG positioned for (stream, position). Use it before the next call. */
export function seekPayoutRng(key: PayoutStream, position: number): Sfc32Rng {
  let h = mix32(key.masterSeed ^ Math.imul(key.blockId + 1, 0x9e3779b1));
  h = mix32(h ^ Math.imul(key.stream + 1, 0x85ebca77));
  keyedRng.setKey(mix32(h ^ Math.imul(position + 1, 0xc2b2ae3d)));
  return keyedRng;
}

/** Calls `pay` for the runs covering hits [firstHit, firstHit + hits). */
function forEachHitRun(
  key: PayoutStream,
  firstHit: number,
  hits: number,
  alwaysExact: boolean,
  pay: (rng: Sfc32Rng, count: number, exact: boolean) => void
): void {
  const end = firstHit + hits;
  let k = firstHit;
  while (k < end) {
    if (alwaysExact || k < EXACT_HITS) {
      pay(seekPayoutRng(key, k), 1, true);
      k++;
    } else {
      const group = Math.floor((k - EXACT_HITS) / GROUP_HITS);
      const next = Math.min(end, EXACT_HITS + (group + 1) * GROUP_HITS);
      // Offset keeps group positions apart from single-hit positions
      pay(seekPayoutRng(key, 0x40000000 + group), next - k, false);
      k = next;
    }
  }
}

export function sampleEmTierBatchGrossAndTax(
  key: PayoutStream,
  tierId: number,
  firstHit: number,
  hits: number,
  fullCrowd: number,
  ballCrowd: number,
  forceCapOverflow = false
): { gross: number; tax: number } {
  let gross = 0;
  let tax = 0;
  // Tier 1 (5+1) can be taxable, so every hit is sampled individually
  forEachHitRun(key, firstHit, hits, tierId === 1, (rng, count, exact) => {
    if (exact) {
      const g = sampleSingleEmHitGross(rng, tierId, fullCrowd, ballCrowd, forceCapOverflow);
      gross += g;
      tax += computeSwissTaxOnSingleWin(g);
      return;
    }
    const mult = tierCrowdMultiplier(tierId, fullCrowd, ballCrowd);
    const avg = mult * (EM_MEAN[tierId] + Math.sqrt(EM_VAR[tierId] / GROUP_HITS) * rng.nextNormal());
    gross += count * roundRappen(clampNum(avg, EM_MIN[tierId], EM_MAX[tierId]));
  });
  return { gross: roundRappen(gross), tax: roundRappen(tax) };
}

export function sampleScTierBatchPayout(
  key: PayoutStream,
  scId: number,
  firstHit: number,
  hits: number,
  mainCrowd: number,
  sameMainExtra: number
): number {
  let sum = 0;
  forEachHitRun(key, firstHit, hits, scId === 0, (rng, count, exact) => {
    if (exact) {
      sum += sampleSingleScHit(rng, scId, mainCrowd, sameMainExtra);
      return;
    }
    const mult = scId === 1 ? (1.0 + 160.0) / (1.0 + 160.0 * mainCrowd) : 1.0;
    const avg =
      Math.min(SC_MAX[scId], SC_MEAN[scId] * mult) +
      mult * Math.sqrt(SC_VAR[scId] / GROUP_HITS) * rng.nextNormal();
    sum += count * roundRappen(clampNum(avg, SC_MIN[scId], SC_MAX[scId]));
  });
  return roundRappen(sum);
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

/** Super-Star hits are split over a binary tree spanning this many draws per block. */
const SS_SPAN = 1 << 18; // >= BLOCK_SIZE
const SS_LEAF = 64;

function popCount(v: number): number {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/** Number of hits landing in the left half when `n` are split between two equal halves. */
function splitHalf(rng: Sfc32Rng, n: number): number {
  if (n <= 256) {
    let left = 0;
    for (let rem = n; rem > 0; rem -= 32) {
      const bits = rng.nextUint32();
      left += popCount(rem >= 32 ? bits : bits & ((1 << rem) - 1));
    }
    return left;
  }
  return Math.max(0, Math.min(n, Math.round(n / 2 + Math.sqrt(n / 4) * rng.nextNormal())));
}

/**
 * Super-Star hit counter for one block. `countUpTo(line, tier, x)` is the number of
 * hits within the first x draws of the block, in whatever order it is asked.
 */
export class SuperStarBlock {
  private readonly nodes = new Map<number, number>();
  private masterSeed = 0;
  private blockId = -1;

  select(masterSeed: number, blockId: number): void {
    if (masterSeed === this.masterSeed && blockId === this.blockId) return;
    this.masterSeed = masterSeed;
    this.blockId = blockId;
    this.nodes.clear();
  }

  private rng(stream: number, position: number): Sfc32Rng {
    return seekPayoutRng({ masterSeed: this.masterSeed, blockId: this.blockId, stream }, position);
  }

  /** RNG for the code shown after draw x (stream 255 is otherwise unused). */
  codeRng(x: number): Sfc32Rng {
    return this.rng(255, x);
  }

  countUpTo(line: number, tier: number, x: number): number {
    // Streams below 256 belong to the EuroMillions and 2nd Chance tiers
    const id = line * SS_TIERS.length + tier;
    const stream = 256 + id;
    const cacheBase = id * SS_SPAN;

    let count = this.nodes.get(cacheBase);
    if (count === undefined) {
      count = this.rng(stream, 0).sampleBinomial(SS_SPAN, SS_TIERS[tier].probability);
      this.nodes.set(cacheBase, count);
    }

    let node = 1;
    let size = SS_SPAN;
    let offset = x;
    let before = 0;
    while (count > 0 && offset > 0) {
      if (offset >= size) return before + count;
      if (size <= SS_LEAF) {
        // Place the remaining hits on individual draws
        const rng = this.rng(stream, node);
        let left = count;
        for (let i = 0; i < offset && left > 0; i++) {
          if (rng.nextUniform01() * (size - i) < left) {
            left--;
            before++;
          }
        }
        break;
      }
      let leftCount = this.nodes.get(cacheBase + node);
      if (leftCount === undefined) {
        leftCount = splitHalf(this.rng(stream, node), count);
        this.nodes.set(cacheBase + node, leftCount);
      }
      size /= 2;
      if (offset < size) {
        count = leftCount;
        node = node * 2;
      } else {
        before += leftCount;
        offset -= size;
        count -= leftCount;
        node = node * 2 + 1;
      }
    }
    return before;
  }
}

/**
 * Evaluates Swiss Super-Star outcomes for draws [firstDraw, firstDraw + draws) of a block
 * across `ticketCount` lines.
 */
export function sampleSuperStarBatch(
  block: SuperStarBlock,
  firstDraw: number,
  draws: number,
  ticketCount: number
): SuperStarBatchOutcome {
  const hitsByTier = new Uint32Array(SS_TIERS.length);
  const perTicketWon = new Float64Array(ticketCount);
  let totalWon = 0;
  const end = firstDraw + draws;
  const latestCode = generateSuperStarCode(block.codeRng(end));

  if (draws <= 0 || ticketCount <= 0) {
    return { hitsByTier, totalWon, perTicketWon, latestCode };
  }

  for (let i = 0; i < ticketCount; i++) {
    for (let t = 0; t < SS_TIERS.length; t++) {
      const h = block.countUpTo(i, t, end) - block.countUpTo(i, t, firstDraw);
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
