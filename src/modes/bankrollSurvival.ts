import type { BankrollState } from './types';

export const BANKROLL_PRESETS = [100, 1000, 10000] as const;

export function createInitialBankrollState(startingBankroll: number): BankrollState {
  return {
    startingBankroll,
    currentBankroll: startingBankroll,
    peakBankroll: startingBankroll,
    peakDraw: 0,
    drawsSurvived: 0,
    isBroke: false,
    history: [startingBankroll],
  };
}

export function pushBankrollHistoryPoint(state: BankrollState, value: number): void {
  state.history.push(value);
  if (state.history.length > 140) {
    // Downsample every other point while preserving endpoints
    const next: number[] = [state.history[0]];
    for (let i = 1; i < state.history.length - 1; i += 2) {
      next.push(state.history[i]);
    }
    next.push(state.history[state.history.length - 1]);
    state.history = next;
  }
}
