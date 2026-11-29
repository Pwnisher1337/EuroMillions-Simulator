import {
  BLOCK_SIZE,
  DOMAIN_DRAWS,
  DOMAIN_TICKETS,
  Sfc32Rng,
  arraysToMasks,
  deriveBlockSeed,
  makeRandomMasterSeed,
  maskToStarArray,
  masksToMainArray,
} from './engine/prng';
import type { RandomTicketMask, Ticket } from './engine/types';
import { createSimKernel } from './engine/wasmKernel';
import { computeTicketCrowdProfile } from './model/crowd';
import {
  type JackpotOutcome,
  SuperStarBlock,
  sampleEmTierBatchGrossAndTax,
  sampleRealisticJackpotOutcome,
  sampleScTierBatchPayout,
  sampleSuperStarBatch,
  seekPayoutRng,
} from './model/payouts';
import { DEFAULT_ETF_ANNUAL_RETURN } from './model/opportunityCost';
import {
  DRAWS_PER_DAY,
  DRAWS_PER_YEAR,
  LIFETIME_DRAWS,
  SUPER_STAR_COST,
  TICKET_COST_BASE,
} from './model/tiers';
import {
  createInitialBankrollState,
  pushBankrollHistoryPoint,
} from './modes/bankrollSurvival';
import {
  advanceSniperCalendarForPlayedDraws,
  createInitialSniperState,
} from './modes/jackpotSniper';
import type {
  BankrollState,
  CompletionReason,
  GameModeId,
  SniperState,
} from './modes/types';

export type SpeedMetric = 'draws' | 'days' | 'years' | 'warp';

export const SPEED_METRICS: Record<
  Exclude<SpeedMetric, 'warp'>,
  {
    unitShort: string;
    steps: number[];
    presets: Array<{ value: number; label: string }>;
    defaultIndex: number;
  }
> = {
  draws: {
    unitShort: 'draws/s',
    steps: [
      1, 2, 3, 4, 5, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 250, 300,
      500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 15000, 25000, 50000,
      75000, 100000, 250000, 500000, 1000000,
    ],
    presets: [
      { value: 1, label: '1' },
      { value: 10, label: '10' },
      { value: 100, label: '100' },
      { value: 1000, label: '1k' },
      { value: 10000, label: '10k' },
      { value: 100000, label: '100k' },
      { value: 1000000, label: '1M' },
    ],
    defaultIndex: 14,
  },
  days: {
    unitShort: 'days/s',
    steps: [
      1, 2, 3, 4, 5, 7, 10, 14, 15, 20, 25, 30, 45, 60, 75, 90, 100, 120, 150,
      180, 200, 250, 300, 365, 500, 730, 1000,
    ],
    presets: [
      { value: 1, label: '1d' },
      { value: 7, label: '7d' },
      { value: 30, label: '30d' },
      { value: 90, label: '90d' },
      { value: 365, label: '1y' },
      { value: 1000, label: '1,000d' },
    ],
    defaultIndex: 11,
  },
  years: {
    unitShort: 'yrs/s',
    steps: [
      1, 2, 3, 5, 8, 10, 15, 20, 25, 30, 50, 75, 100, 150, 200, 250, 300, 500,
      750, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 25000, 50000, 100000,
    ],
    presets: [
      { value: 1, label: '1y' },
      { value: 10, label: '10y' },
      { value: 100, label: '100y' },
      { value: 1000, label: '1,000y' },
      { value: 10000, label: '10k y' },
      { value: 100000, label: '100k y' },
    ],
    defaultIndex: 12,
  },
};

export function ticketKey(t: Pick<Ticket, 'lo' | 'hi' | 'starMask'>): string {
  return `${t.lo}:${t.hi}:${t.starMask}`;
}

export class SimStore {
  masterSeed: number;
  readonly localKernel = createSimKernel();
  private ticketRng = new Sfc32Rng();
  // Hits already paid in the current block: ticket slot x (13 EM + 3 2nd Chance tiers)
  private readonly blockHits = new Uint32Array(12 * 16);
  private readonly superStarBlock = new SuperStarBlock();

  // Block-deterministic cursor for local stepping so Warp == Local stream
  currentBlockId = 0;
  drawsInCurrentBlock = 0;

  ticketCount = 12;
  readonly ticketPool: Array<Ticket | null> = new Array(12).fill(null);
  tickets: Ticket[] = [];

  gameMode: GameModeId = 'classic';
  applySwissTax = true;
  randomEachDraw = false;
  private _enableSuperStar = false;
  private _customSuperStarCount: number | null = null;
  slipDraws = 1;
  etfAnnualReturn = DEFAULT_ETF_ANNUAL_RETURN;
  bankrollStart = 1000;
  sniperThreshold = 160_000_000;

  speedMetric: SpeedMetric = 'warp';
  lastSliderMetric: Exclude<SpeedMetric, 'warp'> = 'years';
  readonly speedIndices: Record<Exclude<SpeedMetric, 'warp'>, number> = {
    draws: SPEED_METRICS.draws.defaultIndex,
    days: SPEED_METRICS.days.defaultIndex,
    years: SPEED_METRICS.years.defaultIndex,
  };

  isRunning = false;
  completionReason: CompletionReason = 'none';

  // Aggregate simulation totals
  totalDraws = 0;
  totalSpent = 0;
  totalWonEMGross = 0;
  totalEmTax = 0;
  totalWonSC = 0;
  totalWonSS = 0;

  readonly emHits = new Float64Array(13);
  readonly emWonGross = new Float64Array(13);
  readonly emTax = new Float64Array(13);
  readonly scHits = new Float64Array(3);
  readonly scWon = new Float64Array(3);
  readonly ssHits = new Float64Array(9);
  readonly ssWon = new Float64Array(9);

  // Per-ticket slot telemetry
  readonly tkDraws = new Float64Array(12);
  readonly tkSpent = new Float64Array(12);
  readonly tkWonGross = new Float64Array(12);
  readonly tkTax = new Float64Array(12);
  readonly tkHits = new Float64Array(12);
  readonly tkBestEmTier = new Int8Array(12).fill(99);
  readonly tkBestScTier = new Int8Array(12).fill(99);
  readonly tkFullCrowd = new Float32Array(12).fill(1.0);
  readonly tkMainCrowd = new Float32Array(12).fill(1.0);
  readonly tkBallCrowd = new Float32Array(12).fill(1.0);
  readonly tkSameMainExtra = new Uint8Array(12);

  ticketSortMode: 'index' | 'roi' = 'index';

  // Latest draw masks & Super-Star code
  hasLatestDraw = false;
  readonly latestDraw = { mainLo: 0, mainHi: 0, starMask: 0, scLo: 0, scHi: 0 };
  latestSuperStarCode = '—';
  winningTicketIndex = -1;
  lastJackpotMeta: JackpotOutcome | null = null;

  // Mode states
  bankroll: BankrollState = createInitialBankrollState(1000);
  sniper: SniperState = createInitialSniperState(160_000_000, 0);

  constructor(initialSeed?: number) {
    this.masterSeed = (initialSeed ?? makeRandomMasterSeed()) >>> 0;
    if (this.masterSeed === 0) this.masterSeed = 0x9e3779b9;
    this.reseedAuxStreams();
    this.generateTickets(false);
    this.resetRunState(false);
  }

  get enableSuperStar(): boolean {
    return this._enableSuperStar;
  }

  set enableSuperStar(val: boolean) {
    this._enableSuperStar = val;
    if (!val) this._customSuperStarCount = null;
  }

  get superStarCount(): number {
    if (!this._enableSuperStar) return 0;
    return this._customSuperStarCount ?? this.ticketCount;
  }

  get hasCustomSuperStarCount(): boolean {
    return this._enableSuperStar && this._customSuperStarCount !== null;
  }

  setSuperStarCount(count: number): void {
    const clamped = Math.max(0, Math.min(12, Math.round(count)));
    if (clamped === 0) {
      this._enableSuperStar = false;
      this._customSuperStarCount = null;
    } else {
      this._enableSuperStar = true;
      this._customSuperStarCount = clamped;
    }
  }

  setRandomEachDraw(enabled: boolean): void {
    this.randomEachDraw = enabled;
    if (!enabled) {
      this.syncActiveTicketsToKernel();
    }
  }

  get costPerDraw(): number {
    return this.ticketCount * TICKET_COST_BASE + this.superStarCount * SUPER_STAR_COST;
  }

  get ticketCostPerLine(): number {
    return this.ticketCount > 0 ? this.costPerDraw / this.ticketCount : TICKET_COST_BASE;
  }

  getEffectiveTotalWonEM(): number {
    return this.applySwissTax
      ? this.totalWonEMGross - this.totalEmTax
      : this.totalWonEMGross;
  }

  getEffectiveTotalWon(): number {
    return this.getEffectiveTotalWonEM() + this.totalWonSC + this.totalWonSS;
  }

  getEffectiveEmTierWon(tierId: number): number {
    return this.applySwissTax
      ? this.emWonGross[tierId] - this.emTax[tierId]
      : this.emWonGross[tierId];
  }

  getEffectiveTicketWon(slotIdx: number): number {
    return this.applySwissTax
      ? this.tkWonGross[slotIdx] - this.tkTax[slotIdx]
      : this.tkWonGross[slotIdx];
  }

  getEffectiveJackpotPayout(): number {
    if (!this.lastJackpotMeta) return 0;
    return this.applySwissTax
      ? this.lastJackpotMeta.grossPayout - this.lastJackpotMeta.taxAmount
      : this.lastJackpotMeta.grossPayout;
  }

  getCalendarDrawsForTime(): number {
    return this.gameMode === 'sniper' ? this.sniper.calendarDraws : this.totalDraws;
  }

  getSimulatedYears(): number {
    return Math.floor(Math.floor(this.getCalendarDrawsForTime() / DRAWS_PER_DAY) / 365.2425);
  }

  getTargetDrawsPerSec(metric: SpeedMetric = this.speedMetric): number {
    if (metric === 'warp') return Infinity;
    const val = SPEED_METRICS[metric].steps[this.speedIndices[metric]];
    if (metric === 'draws') return val;
    if (metric === 'days') return val * DRAWS_PER_DAY;
    return val * DRAWS_PER_YEAR;
  }

  private reseedAuxStreams(): void {
    this.ticketRng.setSeed(deriveBlockSeed(this.masterSeed, 0, DOMAIN_TICKETS));
    this.localKernel.setSeed(deriveBlockSeed(this.masterSeed, 0, DOMAIN_DRAWS));
    this.currentBlockId = 0;
    this.drawsInCurrentBlock = 0;
  }

  setMasterSeed(newSeed: number, regenerateRandomTickets = true): void {
    this.masterSeed = (newSeed >>> 0) || 0x9e3779b9;
    this.reseedAuxStreams();
    if (regenerateRandomTickets) {
      this.generateTickets(false);
    } else {
      this.syncActiveTicketsToKernel();
    }
    this.resetRunState(false);
  }

  regenerateMasterSeed(preserveCustomTickets = true): void {
    this.masterSeed = makeRandomMasterSeed();
    this.reseedAuxStreams();
    this.generateTickets(preserveCustomTickets);
    this.resetRunState(false);
  }

  private createRandomUniqueTicket(usedKeys: Set<string>): Ticket {
    while (true) {
      let lo = 0;
      let hi = 0;
      let picked = 0;
      while (picked < 5) {
        const n = this.ticketRng.fastrange(50);
        if (n < 25) {
          const bit = 1 << n;
          if ((lo & bit) === 0) {
            lo |= bit;
            picked++;
          }
        } else {
          const bit = 1 << (n - 25);
          if ((hi & bit) === 0) {
            hi |= bit;
            picked++;
          }
        }
      }
      const s1 = this.ticketRng.fastrange(12);
      let s2 = this.ticketRng.fastrange(12);
      while (s2 === s1) s2 = this.ticketRng.fastrange(12);
      const starMask = (1 << s1) | (1 << s2);

      const key = `${lo}:${hi}:${starMask}`;
      if (usedKeys.has(key)) continue;
      usedKeys.add(key);
      return {
        main: masksToMainArray(lo, hi),
        stars: maskToStarArray(starMask),
        lo,
        hi,
        starMask,
        isCustom: false,
      };
    }
  }

  generateTickets(preserveCustom = true): void {
    this.ticketRng.setSeed(deriveBlockSeed(this.masterSeed, 0, DOMAIN_TICKETS));
    const usedKeys = new Set<string>();
    if (preserveCustom) {
      for (let i = 0; i < 12; i++) {
        const existing = this.ticketPool[i];
        if (existing && existing.isCustom) {
          usedKeys.add(ticketKey(existing));
        }
      }
    }
    for (let i = 0; i < 12; i++) {
      const existing = this.ticketPool[i];
      if (preserveCustom && existing && existing.isCustom) continue;
      this.ticketPool[i] = this.createRandomUniqueTicket(usedKeys);
      this.resetSingleTicketStats(i);
    }
    this.syncActiveTicketsToKernel();
  }

  applyCustomTickets(
    customList: Array<{ slot: number; main: number[]; stars: number[] }>
  ): void {
    for (const item of customList) {
      if (item.slot < 0 || item.slot >= 12) continue;
      if (item.main.length !== 5 || item.stars.length !== 2) continue;
      const sortedMain = [...item.main].sort((a, b) => a - b);
      const sortedStars = [...item.stars].sort((a, b) => a - b);
      const { lo, hi, starMask } = arraysToMasks(sortedMain, sortedStars);
      this.ticketPool[item.slot] = {
        main: sortedMain,
        stars: sortedStars,
        lo,
        hi,
        starMask,
        isCustom: true,
      };
    }
    this.syncActiveTicketsToKernel();
  }

  setTicketCount(nextCount: number): void {
    const clamped = Math.max(1, Math.min(12, Math.round(nextCount)));
    this.ticketCount = clamped;
    const seen = new Set<string>();
    for (let i = 0; i < clamped; i++) {
      const t = this.ticketPool[i];
      if (!t || seen.has(ticketKey(t))) {
        this.ticketPool[i] = this.createRandomUniqueTicket(seen);
        this.resetSingleTicketStats(i);
      } else {
        seen.add(ticketKey(t));
      }
    }
    this.syncActiveTicketsToKernel();
  }

  unpinTicketSlot(slotIdx: number): void {
    const usedKeys = new Set<string>();
    for (let i = 0; i < 12; i++) {
      if (i !== slotIdx && this.ticketPool[i]) {
        usedKeys.add(ticketKey(this.ticketPool[i]!));
      }
    }
    this.ticketPool[slotIdx] = this.createRandomUniqueTicket(usedKeys);
    this.resetSingleTicketStats(slotIdx);
    this.syncActiveTicketsToKernel();
  }

  syncActiveTicketsToKernel(): void {
    this.tickets = this.ticketPool
      .slice(0, this.ticketCount)
      .filter((t): t is Ticket => t !== null);

    for (let i = 0; i < this.tickets.length; i++) {
      const t = this.tickets[i];
      const prof = computeTicketCrowdProfile(t.main, t.stars);
      this.tkFullCrowd[i] = prof.fullCrowd;
      this.tkMainCrowd[i] = prof.mainCrowd;
      this.tkBallCrowd[i] = prof.ballCrowd;

      let sameMain = 0;
      for (let j = 0; j < this.tickets.length; j++) {
        if (j !== i && this.tickets[j].lo === t.lo && this.tickets[j].hi === t.hi) {
          sameMain++;
        }
      }
      this.tkSameMainExtra[i] = sameMain;
    }

    this.localKernel.setTickets(this.tickets);
  }

  resetSingleTicketStats(slotIdx: number): void {
    this.tkDraws[slotIdx] = 0;
    this.tkSpent[slotIdx] = 0;
    this.tkWonGross[slotIdx] = 0;
    this.tkTax[slotIdx] = 0;
    this.tkHits[slotIdx] = 0;
    this.tkBestEmTier[slotIdx] = 99;
    this.tkBestScTier[slotIdx] = 99;
  }

  resetRunState(
    newMasterSeed = false,
    regenerateRandomTickets = newMasterSeed
  ): void {
    if (newMasterSeed) {
      this.masterSeed = makeRandomMasterSeed();
    }
    this.reseedAuxStreams();
    if (regenerateRandomTickets) {
      this.generateTickets(true);
    } else {
      this.syncActiveTicketsToKernel();
    }

    this.totalDraws = 0;
    this.totalSpent = 0;
    this.totalWonEMGross = 0;
    this.totalEmTax = 0;
    this.totalWonSC = 0;
    this.totalWonSS = 0;

    this.emHits.fill(0);
    this.emWonGross.fill(0);
    this.emTax.fill(0);
    this.scHits.fill(0);
    this.scWon.fill(0);
    this.ssHits.fill(0);
    this.ssWon.fill(0);

    this.tkDraws.fill(0);
    this.tkSpent.fill(0);
    this.tkWonGross.fill(0);
    this.tkTax.fill(0);
    this.tkHits.fill(0);
    this.tkBestEmTier.fill(99);
    this.tkBestScTier.fill(99);

    this.hasLatestDraw = false;
    this.latestSuperStarCode = '—';
    this.completionReason = 'none';
    this.winningTicketIndex = -1;
    this.lastJackpotMeta = null;

    this.bankroll = createInitialBankrollState(this.bankrollStart);
    this.sniper = createInitialSniperState(this.sniperThreshold, this.masterSeed);
  }

  /**
   * Commits one batch result from either local kernel or WorkerPool.
   * Payouts depend only on the position within the block, never on the batch size.
   * Without a blockId the batch continues the local cursor.
   */
  commitBatchResult(params: {
    blockId?: number;
    drawsDone: number;
    hitTicket: number;
    mainLo: number;
    mainHi: number;
    starMask: number;
    scLo: number;
    scHi: number;
    emHits: ArrayLike<number>;
    scHits: ArrayLike<number>;
    emOffset?: number;
    scOffset?: number;
    randomTickets?: RandomTicketMask[];
  }): number {
    const {
      blockId,
      drawsDone,
      hitTicket,
      mainLo,
      mainHi,
      starMask,
      scLo,
      scHi,
      emHits: batchEmHits,
      scHits: batchScHits,
      emOffset = 0,
      scOffset = 0,
      randomTickets,
    } = params;

    if (drawsDone <= 0) return 0;

    const block = blockId ?? this.currentBlockId;
    const firstDraw = this.drawsInCurrentBlock;
    if (firstDraw === 0) this.blockHits.fill(0);

    const prevDraws = this.totalDraws;
    this.totalDraws += drawsDone;
    const ssCount = this.superStarCount;
    const batchSpend = drawsDone * this.costPerDraw;
    const lineSpend = batchSpend / this.ticketCount;
    this.totalSpent += batchSpend;

    const minPot = this.gameMode === 'sniper' ? this.sniper.thresholdChf : 0;
    const forceCapOverflow =
      this.gameMode === 'sniper' && this.sniper.thresholdChf >= 230_000_000;

    let batchNetWon = 0;

    for (let tIdx = 0; tIdx < this.ticketCount; tIdx++) {
      this.tkDraws[tIdx] += drawsDone;
      this.tkSpent[tIdx] += lineSpend;
      const fullCrowd = this.randomEachDraw ? 1.0 : this.tkFullCrowd[tIdx];
      const mainCrowd = this.randomEachDraw ? 1.0 : this.tkMainCrowd[tIdx];
      const ballCrowd = this.randomEachDraw ? 1.0 : this.tkBallCrowd[tIdx];
      const sameMainExtra = this.randomEachDraw ? 0 : this.tkSameMainExtra[tIdx];

      const emBase = emOffset + tIdx * 13;
      for (let t = 0; t < 13; t++) {
        const h = batchEmHits[emBase + t];
        if (h > 0) {
          this.emHits[t] += h;
          this.tkHits[tIdx] += h;
          if (t < this.tkBestEmTier[tIdx]) this.tkBestEmTier[tIdx] = t;

          const stream = tIdx * 16 + t;
          const key = { masterSeed: this.masterSeed, blockId: block, stream };
          const firstHit = this.blockHits[stream];
          this.blockHits[stream] += h;

          if (t === 0) {
            const jpMeta = sampleRealisticJackpotOutcome(
              seekPayoutRng(key, firstHit),
              fullCrowd,
              minPot
            );
            this.emWonGross[0] += jpMeta.grossPayout;
            this.emTax[0] += jpMeta.taxAmount;
            this.totalWonEMGross += jpMeta.grossPayout;
            this.totalEmTax += jpMeta.taxAmount;
            this.tkWonGross[tIdx] += jpMeta.grossPayout;
            this.tkTax[tIdx] += jpMeta.taxAmount;
            this.lastJackpotMeta = jpMeta;
            batchNetWon += this.applySwissTax
              ? jpMeta.grossPayout - jpMeta.taxAmount
              : jpMeta.grossPayout;
          } else {
            const { gross, tax } = sampleEmTierBatchGrossAndTax(
              key,
              t,
              firstHit,
              h,
              fullCrowd,
              ballCrowd,
              forceCapOverflow
            );
            this.emWonGross[t] += gross;
            this.emTax[t] += tax;
            this.totalWonEMGross += gross;
            this.totalEmTax += tax;
            this.tkWonGross[tIdx] += gross;
            this.tkTax[tIdx] += tax;
            batchNetWon += this.applySwissTax ? gross - tax : gross;
          }
        }
      }

      const scBase = scOffset + tIdx * 3;
      for (let s = 0; s < 3; s++) {
        const h = batchScHits[scBase + s];
        if (h > 0) {
          this.scHits[s] += h;
          this.tkHits[tIdx] += h;
          if (s < this.tkBestScTier[tIdx]) this.tkBestScTier[tIdx] = s;

          const stream = tIdx * 16 + 13 + s;
          const firstHit = this.blockHits[stream];
          this.blockHits[stream] += h;
          const won = sampleScTierBatchPayout(
            { masterSeed: this.masterSeed, blockId: block, stream },
            s,
            firstHit,
            h,
            mainCrowd,
            sameMainExtra
          );
          this.scWon[s] += won;
          this.totalWonSC += won;
          this.tkWonGross[tIdx] += won;
          batchNetWon += won;
        }
      }
    }

    if (ssCount > 0) {
      this.superStarBlock.select(this.masterSeed, block);
      const ss = sampleSuperStarBatch(this.superStarBlock, firstDraw, drawsDone, ssCount);
      this.latestSuperStarCode = ss.latestCode;
      for (let t = 0; t < ss.hitsByTier.length; t++) {
        const h = ss.hitsByTier[t];
        if (h > 0) {
          this.ssHits[t] += h;
        }
      }
      if (ss.totalWon > 0) {
        this.totalWonSS += ss.totalWon;
        batchNetWon += ss.totalWon;
        for (let i = 0; i < ssCount; i++) {
          this.tkWonGross[i % this.ticketCount] += ss.perTicketWon[i];
        }
      }
    }

    if (this.randomEachDraw && randomTickets && randomTickets.length === this.ticketCount) {
      for (let i = 0; i < this.ticketCount; i++) {
        const rt = randomTickets[i];
        const tk: Ticket = {
          main: masksToMainArray(rt.lo, rt.hi),
          stars: maskToStarArray(rt.starMask),
          lo: rt.lo,
          hi: rt.hi,
          starMask: rt.starMask,
          isCustom: false,
        };
        this.ticketPool[i] = tk;
        this.tickets[i] = tk;
      }
    }

    this.hasLatestDraw = true;
    this.latestDraw.mainLo = mainLo;
    this.latestDraw.mainHi = mainHi;
    this.latestDraw.starMask = starMask;
    this.latestDraw.scLo = scLo;
    this.latestDraw.scHi = scHi;

    if (this.gameMode === 'sniper') {
      advanceSniperCalendarForPlayedDraws(this.sniper, drawsDone);
    }

    if (this.gameMode === 'bankroll') {
      this.bankroll.drawsSurvived += drawsDone;
      this.bankroll.currentBankroll = Math.max(
        0,
        this.bankroll.currentBankroll - batchSpend + batchNetWon
      );
      if (this.bankroll.currentBankroll > this.bankroll.peakBankroll) {
        this.bankroll.peakBankroll = this.bankroll.currentBankroll;
        this.bankroll.peakDraw = this.bankroll.drawsSurvived;
      }
      if (drawsDone === 1 || this.bankroll.drawsSurvived % 8 === 0 || this.bankroll.currentBankroll < this.costPerDraw) {
        pushBankrollHistoryPoint(this.bankroll, this.bankroll.currentBankroll);
      }
      if (this.bankroll.currentBankroll + 1e-6 < this.costPerDraw) {
        this.bankroll.isBroke = true;
        this.completionReason = 'bankroll_broke';
      }
    }

    if (hitTicket !== -1) {
      this.winningTicketIndex = hitTicket;
      this.completionReason = 'jackpot';
    } else if (
      this.gameMode === 'lifetime' &&
      prevDraws + drawsDone >= LIFETIME_DRAWS
    ) {
      this.completionReason = 'lifetime_complete';
    }

    return drawsDone;
  }

  /**
   * Executes up to `requestedDraws` locally while respecting block boundaries
   * (`BLOCK_SIZE`) so local execution remains 100% identical to Warp multi-core execution.
   */
  runLocalDraws(requestedDraws: number): number {
    if (requestedDraws <= 0 || this.completionReason !== 'none') return 0;

    let remaining = requestedDraws;
    if (this.gameMode === 'lifetime') {
      remaining = Math.min(remaining, Math.max(0, LIFETIME_DRAWS - this.totalDraws));
    }
    if (this.gameMode === 'bankroll') {
      if (this.bankroll.currentBankroll + 1e-6 < this.costPerDraw) {
        this.bankroll.isBroke = true;
        this.completionReason = 'bankroll_broke';
        return 0;
      }
    }

    let executedTotal = 0;
    const stopOnJackpot = this.gameMode !== 'lifetime';

    while (remaining > 0 && this.completionReason === 'none') {
      if (this.drawsInCurrentBlock === 0) {
        this.localKernel.setSeed(
          deriveBlockSeed(this.masterSeed, this.currentBlockId, DOMAIN_DRAWS)
        );
      }

      const spaceInBlock = BLOCK_SIZE - this.drawsInCurrentBlock;
      const chunkCap =
        this.gameMode === 'bankroll'
          ? 1 // Exact single-draw accounting in Bankroll Survival mode
          : Math.min(remaining, spaceInBlock);

      const res = this.randomEachDraw
        ? this.localKernel.runBatchRandom(chunkCap, this.ticketCount, stopOnJackpot)
        : this.localKernel.runBatch(chunkCap, stopOnJackpot);
      this.commitBatchResult({
        drawsDone: res.drawsDone,
        hitTicket: res.hitTicket,
        mainLo: res.mainLo,
        mainHi: res.mainHi,
        starMask: res.starMask,
        scLo: res.scLo,
        scHi: res.scHi,
        emHits: res.emHits,
        scHits: res.scHits,
        randomTickets: res.randomTickets,
      });

      executedTotal += res.drawsDone;
      remaining -= res.drawsDone;
      this.drawsInCurrentBlock += res.drawsDone;

      if (this.drawsInCurrentBlock >= BLOCK_SIZE) {
        this.currentBlockId++;
        this.drawsInCurrentBlock = 0;
      }
    }

    return executedTotal;
  }
}
