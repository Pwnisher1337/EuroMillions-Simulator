import { describe, expect, it } from 'vitest';
import { DOMAIN_PAYOUTS, Sfc32Rng, deriveBlockSeed } from '../src/engine/prng';
import { computeTicketCrowdProfile } from '../src/model/crowd';
import { computeEtfPortfolioValue } from '../src/model/opportunityCost';
import {
  SuperStarBlock,
  computeSwissTaxOnSingleWin,
  sampleEmTierBatchGrossAndTax,
  sampleScTierBatchPayout,
  sampleSingleEmHitGross,
  sampleSingleScHit,
  sampleSuperStarBatch,
} from '../src/model/payouts';
import { LIFETIME_DRAWS, SS_TIERS, SUPER_STAR_SPACE } from '../src/model/tiers';

describe('Actuarial Payouts, Swiss Tax, Crowd Dilution & Shadow ETF', () => {
  it('enforces Swiss BGS >CHF 1M tax threshold and 5-Rappen rounding', () => {
    expect(computeSwissTaxOnSingleWin(500_000)).toBe(0);
    expect(computeSwissTaxOnSingleWin(1_000_000)).toBe(0);
    expect(computeSwissTaxOnSingleWin(1_000_001)).toBe(0.3);
    expect(computeSwissTaxOnSingleWin(50_000_000)).toBe(14_700_000);
    expect(computeSwissTaxOnSingleWin(17_500_000)).toBe(4_950_000);
  });

  it('caps Swiss 2nd Chance 4-match payouts strictly at CHF 950 with 0.05 CHF rounding', () => {
    const rng = new Sfc32Rng(deriveBlockSeed(0x99887766, 0, DOMAIN_PAYOUTS));
    for (let i = 0; i < 2000; i++) {
      const p4 = sampleSingleScHit(rng, 1, 0.7, 0);
      expect(p4).toBeGreaterThanOrEqual(450);
      expect(p4).toBeLessThanOrEqual(950);
      expect(Math.round(p4 * 20)).toBeCloseTo(p4 * 20, 6);
    }

    const batch4 = sampleScTierBatchPayout({ masterSeed: 0x99887766, blockId: 0, stream: 14 }, 1, 0, 1000, 1.0, 0);
    expect(batch4).toBeGreaterThanOrEqual(1000 * 450);
    expect(batch4).toBeLessThanOrEqual(1000 * 950);
  });

  it('applies crowd dilution so 1-2-3-4-5 pays less on pari-mutuel pools than uncommon high numbers', () => {
    const popular = computeTicketCrowdProfile([1, 2, 3, 4, 5], [1, 2]);
    const uncommon = computeTicketCrowdProfile([33, 38, 42, 46, 50], [10, 12]);

    expect(popular.fullCrowd).toBeGreaterThan(10);
    expect(uncommon.fullCrowd).toBeLessThan(0.85);

    const rngA = new Sfc32Rng(deriveBlockSeed(0x55443322, 1, DOMAIN_PAYOUTS));
    const key = { masterSeed: 0x55443322, blockId: 1, stream: 3 };

    const popBatch = sampleEmTierBatchGrossAndTax(key, 3, 0, 100, popular.fullCrowd, popular.ballCrowd);
    const uncBatch = sampleEmTierBatchGrossAndTax(key, 3, 0, 100, uncommon.fullCrowd, uncommon.ballCrowd);

    expect(popBatch.gross).toBeLessThan(uncBatch.gross);

    const popSingle = sampleSingleEmHitGross(rngA, 4, popular.fullCrowd, popular.ballCrowd);
    expect(popSingle).toBeGreaterThanOrEqual(60);
  });

  it('validates Swiss Super-Star probabilities (51,000 / 676,000) and ~50.98% RTP', () => {
    const totalCombs = SS_TIERS.reduce((acc, tier) => acc + tier.combinations, 0);
    expect(totalCombs).toBe(51_000);

    const theoreticalRtp = SS_TIERS.reduce(
      (acc, tier) => acc + (tier.combinations / SUPER_STAR_SPACE) * tier.payoutChf,
      0
    ) / 2.0;
    expect(theoreticalRtp).toBeGreaterThan(0.50);
    expect(theoreticalRtp).toBeLessThan(0.52);

    const block = new SuperStarBlock();
    const draws = 200_000;
    const blocks = 50; // rare top prizes make a single block too noisy
    const lines = 4;
    let totalWon = 0;
    for (let b = 0; b < blocks; b++) {
      block.select(0x13579bdf, b);
      totalWon += sampleSuperStarBatch(block, 0, draws, lines).totalWon;
    }
    const spent = blocks * draws * lines * 2.0;
    const simRtp = totalWon / spent;
    expect(simRtp).toBeGreaterThan(0.42);
    expect(simRtp).toBeLessThan(0.60);
  });

  it('computes realistic Shadow ETF compounding and 80-year cap behavior', () => {
    // 12 tickets * CHF 3.50 = CHF 42/draw over 80 years (8,348 draws) @ 6.5%/yr
    const life = computeEtfPortfolioValue(LIFETIME_DRAWS, 42, 0.065, true);
    expect(life.capped).toBe(false);
    expect(life.invested).toBeCloseTo(LIFETIME_DRAWS * 42, 2);
    expect(life.etfValue).toBeGreaterThan(9_000_000);

    // Beyond 80 years must cap at 80-year human horizon
    const cosmic = computeEtfPortfolioValue(5_000_000, 42, 0.065, true);
    expect(cosmic.capped).toBe(true);
    expect(cosmic.effectiveDraws).toBe(LIFETIME_DRAWS);
    expect(cosmic.etfValue).toBeCloseTo(life.etfValue, 2);
  });
});
