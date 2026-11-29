import { describe, expect, it } from 'vitest';
import { decodeReplayHash, encodeReplayHash } from '../src/share/urlCodec';
import { SimStore } from '../src/store';

describe('Setup Slip, Super-Star Count & Replay Codec', () => {
  it('keeps default SimStore ticketCount at 12 and supports independent 0..4 Super-Star counts', () => {
    const store = new SimStore(0x12345678);
    expect(store.ticketCount).toBe(12);
    expect(store.superStarCount).toBe(0);
    expect(store.costPerDraw).toBeCloseTo(42.0, 6);

    store.setTicketCount(3);
    expect(store.costPerDraw).toBeCloseTo(10.5, 6);

    store.setSuperStarCount(1);
    expect(store.enableSuperStar).toBe(true);
    expect(store.hasCustomSuperStarCount).toBe(true);
    expect(store.superStarCount).toBe(1);
    expect(store.costPerDraw).toBeCloseTo(12.5, 6);

    store.setSuperStarCount(4);
    expect(store.superStarCount).toBe(4);
    expect(store.costPerDraw).toBeCloseTo(18.5, 6);

    store.runLocalDraws(4);
    expect(store.totalDraws).toBe(4);
    expect(store.totalSpent).toBeCloseTo(74.0, 6);

    let sumTkSpent = 0;
    for (let i = 0; i < store.ticketCount; i++) {
      sumTkSpent += store.tkSpent[i];
    }
    expect(sumTkSpent).toBeCloseTo(store.totalSpent, 6);

    store.setSuperStarCount(0);
    expect(store.enableSuperStar).toBe(false);
    expect(store.superStarCount).toBe(0);
    expect(store.costPerDraw).toBeCloseTo(10.5, 6);
  });

  it('preserves full-line Super-Star pricing when enableSuperStar boolean is toggled directly', () => {
    const store = new SimStore(0x87654321);
    store.setTicketCount(5);
    store.enableSuperStar = true;
    expect(store.superStarCount).toBe(5);
    expect(store.hasCustomSuperStarCount).toBe(false);
    expect(store.costPerDraw).toBeCloseTo(27.5, 6);
  });

  it('round-trips custom superStarCount through URL hash without breaking existing configs', () => {
    const withCustomSs = {
      seed: 0x7f92a1c4,
      ticketCount: 3,
      mode: 'classic' as const,
      applySwissTax: true,
      enableSuperStar: true,
      superStarCount: 2,
    };

    const hash = encodeReplayHash(withCustomSs);
    expect(decodeReplayHash(hash)).toEqual(withCustomSs);

    const withoutCustomSs = {
      seed: 0x7f92a1c4,
      ticketCount: 6,
      mode: 'lifetime' as const,
      applySwissTax: false,
      enableSuperStar: true,
    };
    const hash2 = encodeReplayHash(withoutCustomSs);
    expect(decodeReplayHash(hash2)).toEqual(withoutCustomSs);
  });

  it('round-trips randomEachDraw through URL hash and query parameters', () => {
    const cfg = {
      seed: 0x13572468,
      ticketCount: 5,
      mode: 'classic' as const,
      applySwissTax: true,
      enableSuperStar: false,
      randomEachDraw: true,
    };
    const hash = encodeReplayHash(cfg);
    expect(decodeReplayHash(hash)).toEqual(cfg);

    expect(decodeReplayHash('?seed=13572468&t=5&mode=classic&rand=1')).toEqual(cfg);
  });
});
