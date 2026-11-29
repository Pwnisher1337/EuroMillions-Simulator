import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, parseSeedInput } from '../src/settings';
import { SimStore } from '../src/store';

describe('Settings, Seed Parsing & Seed Rotation', () => {
  it('parses valid hex seed strings and rejects invalid or zero values', () => {
    expect(parseSeedInput('7f92a1c4')).toBe(0x7f92a1c4);
    expect(parseSeedInput('0xABCD1234')).toBe(0xabcd1234);
    expect(parseSeedInput('  ff ')).toBe(0xff);

    expect(parseSeedInput('')).toBeNull();
    expect(parseSeedInput('0')).toBeNull();
    expect(parseSeedInput('0x0')).toBeNull();
    expect(parseSeedInput('zzzz')).toBeNull();
    expect(parseSeedInput('123456789')).toBeNull();
  });

  it('provides expected default settings', () => {
    const s = loadSettings();
    expect(s).toEqual(DEFAULT_SETTINGS);
    expect(s.autoNewSeed).toBe(true);
    expect(s.keepTicketsOnNewSeed).toBe(true);
    expect(s.showMilestoneToasts).toBe(true);
    expect(s.showSimpleEtfInsight).toBe(true);
  });

  it('rolls a new draw seed while preserving active tickets on resetRunState(true, false) and replays deterministically on resetRunState(false, false)', () => {
    const initialSeed = 0x42424242;
    const store = new SimStore(initialSeed);
    store.setTicketCount(4);
    const originalTickets = store.tickets.map((t) => ({
      main: [...t.main],
      stars: [...t.stars],
      lo: t.lo,
      hi: t.hi,
      starMask: t.starMask,
      isCustom: t.isCustom,
    }));

    store.runLocalDraws(10);
    const firstRunDraw = { ...store.latestDraw };

    // Locked seed replay: same draws and same tickets
    store.resetRunState(false, false);
    expect(store.masterSeed).toBe(initialSeed);
    expect(store.tickets).toEqual(originalTickets);
    store.runLocalDraws(10);
    expect(store.latestDraw).toEqual(firstRunDraw);

    // Auto new seed keeping tickets: new seed and fresh draws, exact same tickets
    store.resetRunState(true, false);
    expect(store.masterSeed).not.toBe(initialSeed);
    expect(store.tickets).toEqual(originalTickets);
    store.runLocalDraws(10);
    expect(store.latestDraw).not.toEqual(firstRunDraw);
  });
});
