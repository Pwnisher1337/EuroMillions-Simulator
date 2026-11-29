import {
  ROLLOVER_POT_CHF,
  ROLLOVER_TABLE_SIZE,
  countQualifyingCalendarDraws,
  getRolloverEntry,
} from '../model/rollover';
import type { SniperState } from './types';

export const SNIPER_THRESHOLDS = [
  { value: 100_000_000, label: 'CHF 100M+' },
  { value: 160_000_000, label: 'CHF 160M+' },
  { value: 200_000_000, label: 'CHF 200M+' },
  { value: 234_000_000, label: '€250M Cap' },
] as const;

export function computeQualifyingShare(thresholdChf: number): number {
  let hits = 0;
  for (let i = 0; i < ROLLOVER_TABLE_SIZE; i++) {
    if (ROLLOVER_POT_CHF[i] >= thresholdChf) hits++;
  }
  return Math.max(1, hits) / ROLLOVER_TABLE_SIZE;
}

export function createInitialSniperState(
  thresholdChf: number,
  seed = 0
): SniperState {
  const startIdx = seed & (ROLLOVER_TABLE_SIZE - 1);
  const entry = getRolloverEntry(startIdx);
  return {
    thresholdChf,
    calendarDraws: 0,
    playedDraws: 0,
    skippedDraws: 0,
    calendarCursor: startIdx,
    currentPotChf: entry.potChf,
    currentIsCap: entry.isCap,
    currentIsSuper: entry.isSuper,
  };
}

export function advanceSniperCalendarForPlayedDraws(
  state: SniperState,
  playedCount: number
): void {
  if (playedCount <= 0) return;
  const res = countQualifyingCalendarDraws(
    state.calendarCursor,
    playedCount,
    state.thresholdChf
  );
  state.playedDraws += playedCount;
  state.calendarDraws += res.calendarDraws;
  state.skippedDraws = Math.max(0, state.calendarDraws - state.playedDraws);
  state.calendarCursor = res.nextCalIdx;
  state.currentPotChf = res.lastEntry.potChf;
  state.currentIsCap = res.lastEntry.isCap;
  state.currentIsSuper = res.lastEntry.isSuper;
}
