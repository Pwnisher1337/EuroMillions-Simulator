import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_LOCALES,
  getLocaleDictionary,
  setLocale,
} from '../src/i18n/locales';
import {
  HUMAN_LIFETIME_YEARS,
  RECORDED_HISTORY_YEARS,
  TIMELINE_EVENTS,
  computeLinearPosition,
  computeLogPosition,
  computeTimelineSnapshot,
  getHistoricalEquivalent,
  getLinearDomainMax,
  getLogDomainMax,
} from '../src/model/timeline';

describe('timeline model', () => {
  it('defines at least 20 strictly ascending events spanning modern times to deep time across all locales', () => {
    expect(TIMELINE_EVENTS.length).toBeGreaterThanOrEqual(20);
    expect(TIMELINE_EVENTS[0].yearsAgo).toBeLessThanOrEqual(30);
    expect(TIMELINE_EVENTS[TIMELINE_EVENTS.length - 1].yearsAgo).toBeGreaterThanOrEqual(
      66_000_000
    );

    const ids = new Set<string>();
    for (let i = 0; i < TIMELINE_EVENTS.length; i++) {
      const ev = TIMELINE_EVENTS[i];
      expect(ids.has(ev.id)).toBe(false);
      ids.add(ev.id);

      if (i > 0) {
        expect(ev.yearsAgo).toBeGreaterThan(TIMELINE_EVENTS[i - 1].yearsAgo);
      }

      for (const loc of SUPPORTED_LOCALES) {
        const dict = getLocaleDictionary(loc);
        expect(dict[ev.titleKey]?.trim().length).toBeGreaterThan(0);
        expect(dict[ev.descKey]?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('computes accurate snapshots without NaN or Infinity across key horizons', () => {
    const horizons = [0, 25, 80, 5_200, 450_000, 1_340_000, 100_000_000];
    for (const years of horizons) {
      const snap = computeTimelineSnapshot(years);
      expect(Number.isFinite(snap.years)).toBe(true);
      expect(Number.isFinite(snap.lifetimes)).toBe(true);
      expect(Number.isFinite(snap.generations)).toBe(true);
      expect(Number.isFinite(snap.recordedHistoryPct)).toBe(true);
      expect(Number.isFinite(snap.humanLifetimePct)).toBe(true);
      expect(snap.passedEvents.length + snap.olderEvents.length).toBe(
        TIMELINE_EVENTS.length
      );
    }

    const zero = computeTimelineSnapshot(0);
    expect(zero.lifetimes).toBe(0);
    expect(zero.recordedHistoryPct).toBe(100);
    expect(zero.passedEvents).toHaveLength(0);
    expect(zero.latestPassed).toBeNull();
    expect(zero.nextEvent?.id).toBe('emLaunch');

    const life = computeTimelineSnapshot(HUMAN_LIFETIME_YEARS);
    expect(life.lifetimes).toBe(1);
    expect(life.passedEvents).toHaveLength(3); // 22, 57, 80
    expect(life.latestPassed?.id).toBe('lifetime');
    expect(life.nextEvent?.id).toBe('swissFed');

    const hist = computeTimelineSnapshot(RECORDED_HISTORY_YEARS);
    expect(hist.recordedHistoryPct).toBeCloseTo(100, 6);
    expect(hist.latestPassed?.id).toBe('writing');
    expect(hist.nextEvent?.id).toBe('iceAge');

    const mill = computeTimelineSnapshot(1_340_000);
    expect(mill.lifetimes).toBeCloseTo(16_750, 5);
    expect(mill.recordedHistoryPct).toBeCloseTo((5_200 / 1_340_000) * 100, 6);
    expect(mill.latestPassed?.id).toBe('fire');
    expect(mill.nextEvent?.id).toBe('homoErectus');

    const deep = computeTimelineSnapshot(100_000_000);
    expect(deep.passedEvents).toHaveLength(TIMELINE_EVENTS.length);
    expect(deep.latestPassed?.id).toBe('dinosaurs');
    expect(deep.nextEvent).toBeNull();
  });

  it('maps linear and log scale positions monotonically within [0, 1]', () => {
    for (const years of [15, 80, 5_200, 1_340_000, 66_000_000]) {
      const linMax = getLinearDomainMax(years);
      const logMax = getLogDomainMax(years);

      expect(computeLinearPosition(0, linMax)).toBe(1);
      expect(computeLinearPosition(linMax, linMax)).toBe(0);
      expect(computeLogPosition(0, logMax)).toBe(1);
      expect(computeLogPosition(logMax, logMax)).toBe(0);

      let prevLin = 1;
      let prevLog = 1;
      for (const ev of TIMELINE_EVENTS) {
        if (ev.yearsAgo <= linMax) {
          const pos = computeLinearPosition(ev.yearsAgo, linMax);
          expect(pos).toBeGreaterThanOrEqual(0);
          expect(pos).toBeLessThanOrEqual(1);
          expect(pos).toBeLessThan(prevLin);
          prevLin = pos;
        }
        if (ev.yearsAgo <= logMax) {
          const pos = computeLogPosition(ev.yearsAgo, logMax);
          expect(pos).toBeGreaterThanOrEqual(0);
          expect(pos).toBeLessThanOrEqual(1);
          expect(pos).toBeLessThan(prevLog);
          prevLog = pos;
        }
      }
    }
  });

  it('returns non-empty localized historical equivalents across all magnitude tiers', () => {
    const samples = [
      0, 12, 120, 900, 2_500, 6_000, 20_000, 120_000, 500_000, 2_500_000, 25_000_000,
      80_000_000,
    ];
    for (const loc of SUPPORTED_LOCALES) {
      setLocale(loc);
      for (const y of samples) {
        const text = getHistoricalEquivalent(y);
        expect(text.trim().length).toBeGreaterThan(0);
      }
    }
    setLocale('en');
  });
});
