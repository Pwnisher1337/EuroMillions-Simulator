import { describe, expect, it } from 'vitest';
import { applyReplayConfig, hydrateStore } from '../src/app/bootstrap';
import { buildCurrentReplayConfig } from '../src/app/shareActions';
import { DEFAULT_SETTINGS } from '../src/settings';
import type { ReplayConfig } from '../src/share/urlCodec';
import { SimStore } from '../src/store';
import { parseHallOfFameData } from '../src/ui/hallOfFame';

function dirtyStore(): SimStore {
  const store = new SimStore(0xdeadbeef);
  store.setSuperStarCount(7);
  store.setTicketCount(9);
  store.applyCustomTickets([{ slot: 2, main: [10, 20, 30, 40, 50], stars: [11, 12] }]);
  store.setRandomEachDraw(true);
  store.gameMode = 'bankroll';
  store.resetRunState(false);
  store.runLocalDraws(5_000);
  return store;
}

function summary(store: SimStore) {
  return {
    seed: store.masterSeed,
    mode: store.gameMode,
    ticketCount: store.ticketCount,
    superStarCount: store.superStarCount,
    randomEachDraw: store.randomEachDraw,
    tickets: store.tickets.map((t) => [t.main, t.stars, !!t.isCustom]),
    draws: store.totalDraws,
    won: store.getEffectiveTotalWon(),
  };
}

describe('Hall of Fame replay restores the whole run setup', () => {
  const configs: ReplayConfig[] = [
    { seed: 0x1234abcd, ticketCount: 3, mode: 'classic', applySwissTax: true, enableSuperStar: false },
    {
      seed: 0x0badf00d,
      ticketCount: 5,
      mode: 'sniper',
      applySwissTax: false,
      enableSuperStar: true,
      sniperThreshold: 150_000_000,
      customTickets: [{ slot: 0, main: [1, 2, 3, 4, 5], stars: [1, 2] }],
    },
    {
      seed: 0x7777,
      ticketCount: 4,
      mode: 'classic',
      applySwissTax: true,
      enableSuperStar: true,
      superStarCount: 2,
      randomEachDraw: true,
    },
  ];

  for (const cfg of configs) {
    it(`replaying ${cfg.mode} 0x${cfg.seed.toString(16)} on a used store matches a fresh replay link`, () => {
      const fresh = hydrateStore(DEFAULT_SETTINGS, cfg);
      const reused = dirtyStore();
      applyReplayConfig(reused, cfg);

      expect(summary(reused)).toEqual(summary(fresh));
      expect(buildCurrentReplayConfig(reused)).toEqual(buildCurrentReplayConfig(fresh));

      fresh.runLocalDraws(20_000);
      reused.runLocalDraws(20_000);
      expect(summary(reused)).toEqual(summary(fresh));
    });
  }
});

describe('Hall of Fame stored data', () => {
  const run = (mode: string, id: string) => ({
    id,
    seed: 1,
    ticketCount: 1,
    draws: 100,
    years: 1,
    quantile: 0.1,
    jackpotNet: 1,
    netBalance: 1,
    mode,
    timestamp: 0,
  });

  it('drops pre-fix Lifetime jackpot records from old data', () => {
    const { data, migrated } = parseHallOfFameData({
      jackpotRuns: [run('lifetime', 'a'), run('classic', 'b'), run('lifetime', 'c')],
      lifetimesCount: 10,
      lifetimeJackpots: 3,
    });
    expect(migrated).toBe(true);
    expect(data.schema).toBe(2);
    expect(data.jackpotRuns.map((r) => r.id)).toEqual(['b']);
    expect(data.lifetimeJackpots).toBe(1);
    expect(data.lifetimesCount).toBe(10);
  });

  it('keeps current data unchanged', () => {
    const { data, migrated } = parseHallOfFameData({
      schema: 2,
      jackpotRuns: [run('lifetime', 'a')],
      lifetimeJackpots: 1,
    });
    expect(migrated).toBe(false);
    expect(data.jackpotRuns).toHaveLength(1);
    expect(data.lifetimeJackpots).toBe(1);
  });

  it('survives garbage', () => {
    expect(parseHallOfFameData(null).data.jackpotRuns).toEqual([]);
    expect(parseHallOfFameData('x').data.lifetimesCount).toBe(0);
  });
});
