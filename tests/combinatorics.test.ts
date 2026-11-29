import { describe, expect, it } from 'vitest';
import { createJsFallbackKernel } from '../src/engine/jsFallbackKernel';
import { DOMAIN_DRAWS, arraysToMasks, deriveBlockSeed, masksToMainArray, maskToStarArray } from '../src/engine/prng';
import type { Ticket } from '../src/engine/types';
import { createWasmKernel } from '../src/engine/wasmKernel';

function comb(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let num = 1;
  let den = 1;
  for (let i = 0; i < k; i++) {
    num *= n - i;
    den *= i + 1;
  }
  return num / den;
}

function exactEmProb(mainMatch: number, starMatch: number): number {
  const pMain = (comb(5, mainMatch) * comb(45, 5 - mainMatch)) / comb(50, 5);
  const pStar = (comb(2, starMatch) * comb(10, 2 - starMatch)) / comb(12, 2);
  return pMain * pStar;
}

function exactScProb(mainMatch: number): number {
  return (comb(5, mainMatch) * comb(45, 5 - mainMatch)) / comb(50, 5);
}

function buildTestTickets(): Ticket[] {
  const tickets: Ticket[] = [];
  for (let i = 0; i < 12; i++) {
    const base = i * 4 + 1;
    const main = [
      ((base + 0) % 50) + 1,
      ((base + 1) % 50) + 1,
      ((base + 2) % 50) + 1,
      ((base + 3) % 50) + 1,
      ((base + 7) % 50) + 1,
    ].sort((a, b) => a - b);
    const stars = [(i % 12) + 1, ((i + 5) % 12) + 1].sort((a, b) => a - b);
    const { lo, hi, starMask } = arraysToMasks(main, stars);
    tickets.push({ main, stars, lo, hi, starMask, isCustom: false });
  }
  return tickets;
}

describe('Combinatorics & Kernel Statistical Verification', () => {
  it('produces valid distinct 5/50 main + 2/12 stars + 5/50 SC balls on single draws', () => {
    const kernel = createWasmKernel(deriveBlockSeed(0x12345678, 0, DOMAIN_DRAWS));
    kernel.setTickets(buildTestTickets());

    for (let i = 0; i < 500; i++) {
      const res = kernel.runBatch(1, false);
      expect(res.drawsDone).toBe(1);
      const emMain = masksToMainArray(res.mainLo, res.mainHi);
      const emStars = maskToStarArray(res.starMask);
      const scMain = masksToMainArray(res.scLo, res.scHi);

      expect(new Set(emMain).size).toBe(5);
      expect(emMain.every((n) => n >= 1 && n <= 50)).toBe(true);
      expect(new Set(emStars).size).toBe(2);
      expect(emStars.every((s) => s >= 1 && s <= 12)).toBe(true);
      expect(new Set(scMain).size).toBe(5);
      expect(scMain.every((n) => n >= 1 && n <= 50)).toBe(true);
    }
  });

  it('matches exact hypergeometric probabilities for EuroMillions & 2nd Chance on WASM and JS kernels', () => {
    const tickets = buildTestTickets();
    const DRAWS = 600_000;
    const TOTAL_LINES = DRAWS * tickets.length; // 7,200,000 ticket-draws

    const emSpecs: Array<[number, number, number]> = [
      [12, 2, 0], // 13th
      [11, 2, 1], // 12th
      [10, 1, 2], // 11th
      [9, 3, 0],  // 10th
      [8, 3, 1],  // 9th
      [7, 2, 2],  // 8th
      [6, 4, 0],  // 7th
      [5, 3, 2],  // 6th
    ];

    for (const factory of [createWasmKernel, createJsFallbackKernel]) {
      const kernel = factory(deriveBlockSeed(0xabcdef01, 3, DOMAIN_DRAWS));
      kernel.setTickets(tickets);
      const res = kernel.runBatch(DRAWS, false);
      expect(res.drawsDone).toBe(DRAWS);

      const emTierTotals = new Float64Array(13);
      for (let tk = 0; tk < 12; tk++) {
        for (let t = 0; t < 13; t++) {
          emTierTotals[t] += res.emHits[tk * 13 + t];
        }
      }

      // Check z-scores on top 8 frequent EuroMillions tiers (all within 4.5 sigma)
      for (const [tierId, m, s] of emSpecs) {
        const p = exactEmProb(m, s);
        const expected = TOTAL_LINES * p;
        const std = Math.sqrt(TOTAL_LINES * p * (1 - p));
        const z = Math.abs(emTierTotals[tierId] - expected) / std;
        expect(z).toBeLessThan(4.5);
      }

      // Check Swiss 2nd Chance 3-match and 4-match tiers
      let sc4 = 0;
      let sc3 = 0;
      for (let tk = 0; tk < 12; tk++) {
        sc4 += res.scHits[tk * 3 + 1];
        sc3 += res.scHits[tk * 3 + 2];
      }

      const expSc3 = TOTAL_LINES * exactScProb(3);
      const stdSc3 = Math.sqrt(TOTAL_LINES * exactScProb(3) * (1 - exactScProb(3)));
      expect(Math.abs(sc3 - expSc3) / stdSc3).toBeLessThan(4.5);

      const expSc4 = TOTAL_LINES * exactScProb(4);
      const stdSc4 = Math.sqrt(TOTAL_LINES * exactScProb(4) * (1 - exactScProb(4)));
      expect(Math.abs(sc4 - expSc4) / stdSc4).toBeLessThan(4.5);
    }
  });
});
