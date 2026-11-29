export type GameModeId = 'classic' | 'lifetime' | 'bankroll' | 'sniper';

export type CompletionReason = 'none' | 'jackpot' | 'lifetime_complete' | 'bankroll_broke';

export interface BankrollState {
  startingBankroll: number;
  currentBankroll: number;
  peakBankroll: number;
  peakDraw: number;
  drawsSurvived: number;
  isBroke: boolean;
  history: number[]; // Downsampled wallet curve for sparkline
}

export interface SniperState {
  thresholdChf: number;
  calendarDraws: number;
  playedDraws: number;
  skippedDraws: number;
  calendarCursor: number;
  currentPotChf: number;
  currentIsCap: boolean;
  currentIsSuper: boolean;
}
