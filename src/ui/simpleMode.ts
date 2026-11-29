import { decodeMainMasksInto, decodeStarMaskInto } from '../engine/prng';
import { t } from '../i18n/locales';
import type { SimStore } from '../store';
import { formatCHF, formatInt, formatTimePlayed } from './format';
import { SLIP_DRAW_OPTIONS } from './setupWizard';

export interface SimpleModeCallbacks {
  onChangeTickets(): void;
  onRandomizeTickets(): void;
  onReset(): void;
  onPlaySlipDraws(draws: number): void;
  onPlayOneYear(): void;
  onPlay80Years(): void;
  onToggleHuntJackpot(): void;
  onSelectSlipDraws(draws: number): void;
  onOpenReceipt(): void;
  onPlayAgain(): void;
  onSwitchToAdvanced(): void;
}

export class SimpleModeUI {
  private readonly store: SimStore;
  private readonly cb: SimpleModeCallbacks;

  private readonly elSlipSummary = document.getElementById('simpleSlipSummaryText')!;
  private readonly elChangeTicketsBtn = document.getElementById('simpleChangeTicketsBtn') as HTMLButtonElement;
  private readonly elRandomizeBtn = document.getElementById('simpleRandomizeBtn') as HTMLButtonElement;
  private readonly elResetBtn = document.getElementById('simpleResetBtn') as HTMLButtonElement;

  private readonly elSpentLabel = document.getElementById('simpleSpentLabel')!;
  private readonly elSpentVal = document.getElementById('simpleSpentVal')!;
  private readonly elDrawsSub = document.getElementById('simpleDrawsSub')!;
  private readonly elWonLabel = document.getElementById('simpleWonLabel')!;
  private readonly elWonVal = document.getElementById('simpleWonVal')!;
  private readonly elTimeSub = document.getElementById('simpleTimeSub')!;
  private readonly elProfitLabel = document.getElementById('simpleProfitLabel')!;
  private readonly elNetVal = document.getElementById('simpleNetVal')!;

  private readonly elPlaySlipBtn = document.getElementById('simplePlaySlipBtn') as HTMLButtonElement;
  private readonly elDrawsCountLabel = document.getElementById('simpleDrawsCountLabel')!;
  private readonly elSlipDrawsRow = document.getElementById('simpleSlipDrawsRow')!;
  private readonly elFastForwardLabel = document.getElementById('simpleFastForwardLabel')!;
  private readonly el1YearBtn = document.getElementById('simple1YearBtn') as HTMLButtonElement;
  private readonly el80YearsBtn = document.getElementById('simple80YearsBtn') as HTMLButtonElement;
  private readonly elHuntBtn = document.getElementById('simpleHuntBtn') as HTMLButtonElement;

  private readonly elJackpotBanner = document.getElementById('simpleJackpotBanner')!;
  private readonly elJackpotMeta = document.getElementById('simpleJackpotMeta')!;
  private readonly elJackpotAmount = document.getElementById('simpleJackpotAmount')!;
  private readonly elJackpotBalls = document.getElementById('simpleJackpotBalls')!;
  private readonly elReceiptBtn = document.getElementById('simpleReceiptBtn') as HTMLButtonElement;
  private readonly elPlayAgainBtn = document.getElementById('simplePlayAgainBtn') as HTMLButtonElement;

  private readonly elOutcomeBanner = document.getElementById('simpleLastOutcomeBanner')!;
  private readonly elLatestEmLabel = document.getElementById('simpleLatestEmLabel')!;
  private readonly elLatestMainBalls = document.getElementById('simpleLatestMainBalls')!;
  private readonly elLatestScLabel = document.getElementById('simpleLatestScLabel')!;
  private readonly elLatestScBalls = document.getElementById('simpleLatestScBalls')!;
  private readonly elLatestSsRow = document.getElementById('simpleLatestSsRow')!;
  private readonly elLatestSsLabel = document.getElementById('simpleLatestSsLabel')!;
  private readonly elLatestSsCode = document.getElementById('simpleLatestSsCode')!;

  private readonly elAdvancedPrompt = document.getElementById('simpleAdvancedPromptText')!;
  private readonly elSwitchAdvancedBtn = document.getElementById('simpleSwitchAdvancedBtn') as HTMLButtonElement;

  private readonly drawCountBtns: HTMLButtonElement[] = new Array(SLIP_DRAW_OPTIONS.length);
  private lastOutcome: { draws: number; wonDelta: number } | null = null;
  private readonly tmpMain5 = new Uint8Array(5);
  private readonly tmpStars2 = new Uint8Array(2);
  private readonly tmpSc5 = new Uint8Array(5);

  constructor(store: SimStore, cb: SimpleModeCallbacks) {
    this.store = store;
    this.cb = cb;

    const frag = document.createDocumentFragment();
    SLIP_DRAW_OPTIONS.forEach((d, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(d);
      btn.addEventListener('click', () => {
        if (this.store.isRunning) return;
        this.cb.onSelectSlipDraws(d);
      });
      this.drawCountBtns[idx] = btn;
      frag.appendChild(btn);
    });
    this.elSlipDrawsRow.appendChild(frag);

    this.elChangeTicketsBtn.addEventListener('click', () => this.cb.onChangeTickets());
    this.elRandomizeBtn.addEventListener('click', () => this.cb.onRandomizeTickets());
    this.elResetBtn.addEventListener('click', () => this.cb.onReset());
    this.elPlaySlipBtn.addEventListener('click', () => this.cb.onPlaySlipDraws(this.store.slipDraws));
    this.el1YearBtn.addEventListener('click', () => this.cb.onPlayOneYear());
    this.el80YearsBtn.addEventListener('click', () => this.cb.onPlay80Years());
    this.elHuntBtn.addEventListener('click', () => this.cb.onToggleHuntJackpot());
    this.elReceiptBtn.addEventListener('click', () => this.cb.onOpenReceipt());
    this.elPlayAgainBtn.addEventListener('click', () => this.cb.onPlayAgain());
    this.elSwitchAdvancedBtn.addEventListener('click', () => this.cb.onSwitchToAdvanced());
  }

  setLastOutcome(draws: number, wonDelta: number): void {
    this.lastOutcome = { draws, wonDelta };
  }

  clearLastOutcome(): void {
    this.lastOutcome = null;
  }

  render(): void {
    const picks = this.store.ticketCount;
    const pickWord = picks === 1 ? t('ticketSingular') : t('ticketsPlural');
    const ssTag =
      this.store.superStarCount > 0 ? ` + ${this.store.superStarCount}× Super-Star` : '';

    this.elSlipSummary.textContent =
      t('simpleSlipSummary', {
        n: picks,
        picks: pickWord,
        cost: this.store.costPerDraw.toFixed(2),
      }) + ssTag;

    this.elChangeTicketsBtn.textContent = t('simpleChangeTicketsBtn');
    this.elRandomizeBtn.textContent = t('simpleRandomizeBtn');
    this.elResetBtn.textContent = t('resetBtn');

    const running = this.store.isRunning;
    this.elChangeTicketsBtn.disabled = running;
    this.elRandomizeBtn.disabled = running;
    this.elPlaySlipBtn.disabled = running;
    this.el1YearBtn.disabled = running;
    this.el80YearsBtn.disabled = running;

    const totalWon = this.store.getEffectiveTotalWon();
    const balance = totalWon - this.store.totalSpent;

    this.elSpentLabel.textContent = t('simpleSpentLabel');
    this.elWonLabel.textContent = t('simpleWonLabel');
    this.elProfitLabel.textContent = t('simpleProfitLabel');

    this.elSpentVal.textContent = formatCHF(this.store.totalSpent);
    this.elWonVal.textContent = formatCHF(totalWon);
    this.elNetVal.textContent = `${balance > 0 ? '+' : ''}${formatCHF(balance)}`;
    this.elNetVal.className =
      balance > 0
        ? 'text-base sm:text-xl font-extrabold font-mono text-emerald-400 mt-1 truncate'
        : balance < 0
          ? 'text-base sm:text-xl font-extrabold font-mono text-rose-400 mt-1 truncate'
          : 'text-base sm:text-xl font-extrabold font-mono text-slate-200 mt-1 truncate';

    this.elDrawsSub.textContent =
      this.store.totalDraws > 0
        ? t('simpleDrawsPlayedSub', { n: formatInt(this.store.totalDraws) })
        : t('simpleNoDrawsSub');
    this.elTimeSub.textContent = formatTimePlayed(this.store.getCalendarDrawsForTime());

    const slipDraws = this.store.slipDraws;
    const drawWord = slipDraws === 1 ? t('simpleDrawSingular') : t('simpleDrawsPlural');
    const slipCost = (this.store.costPerDraw * slipDraws).toFixed(2);
    this.elPlaySlipBtn.textContent = t('simplePlaySlipBtn', {
      n: slipDraws,
      draws: drawWord,
      cost: slipCost,
    });
    this.elDrawsCountLabel.textContent = t('simpleDrawsCountLabel');

    SLIP_DRAW_OPTIONS.forEach((d, idx) => {
      const active = d === slipDraws;
      this.drawCountBtns[idx].disabled = running;
      this.drawCountBtns[idx].className = active
        ? 'px-2.5 py-1 rounded-lg border text-xs font-extrabold font-mono transition cursor-pointer swisslos-choice-active'
        : 'px-2.5 py-1 rounded-lg border text-xs font-bold font-mono transition cursor-pointer swisslos-choice';
    });

    this.elFastForwardLabel.textContent = t('simpleFastForwardLabel');
    this.el1YearBtn.textContent = t('simplePlus1Year');
    this.el80YearsBtn.textContent = t('simplePlus80Years');

    if (running) {
      this.elHuntBtn.textContent = t('simplePauseHunt');
      this.elHuntBtn.className =
        'py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 border border-amber-300 text-navy-950 text-xs sm:text-sm font-extrabold shadow-lg transition cursor-pointer';
    } else {
      this.elHuntBtn.textContent = t('simpleUntilJackpot');
      this.elHuntBtn.className =
        'py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 border border-blue-400/50 text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-blue-900/40 transition cursor-pointer';
    }

    // Outcome Banner
    if (running) {
      this.elOutcomeBanner.className =
        'px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold bg-blue-500/15 border-blue-400/40 text-blue-200';
      this.elOutcomeBanner.textContent = t('simpleHuntingLive', {
        draws: formatInt(this.store.totalDraws),
        years: formatInt(this.store.getSimulatedYears()),
      });
      this.elOutcomeBanner.classList.remove('hidden');
    } else if (this.lastOutcome && this.store.completionReason !== 'jackpot') {
      const won = this.lastOutcome.wonDelta;
      const d = this.lastOutcome.draws;
      const dWord = d === 1 ? t('simpleDrawSingular') : t('simpleDrawsPlural');
      if (won > 0) {
        this.elOutcomeBanner.className =
          'px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold bg-emerald-500/15 border-emerald-400/40 text-emerald-300';
        this.elOutcomeBanner.textContent = t('simpleLastPlayWon', {
          amount: formatCHF(won),
          n: formatInt(d),
          draws: dWord,
        });
      } else {
        this.elOutcomeBanner.className =
          'px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold bg-navy-950 border-slate-800 text-slate-400';
        this.elOutcomeBanner.textContent = t('simpleLastPlayZero');
      }
      this.elOutcomeBanner.classList.remove('hidden');
    } else {
      this.elOutcomeBanner.classList.add('hidden');
    }

    // Jackpot Banner
    const isJackpot = this.store.completionReason === 'jackpot';
    this.elJackpotBanner.classList.toggle('hidden', !isJackpot);
    if (isJackpot) {
      const effJackpot = this.store.getEffectiveJackpotPayout();
      const years = this.store.getSimulatedYears();
      this.elJackpotAmount.textContent = formatCHF(effJackpot);
      this.elJackpotMeta.textContent = `${formatInt(this.store.totalDraws)} draws (${formatInt(years)} yrs)`;
      this.elReceiptBtn.textContent = `🧾 ${t('receiptShareBtn')}`;
      this.elPlayAgainBtn.textContent = t('runAnotherBtn');

      const winTicket = this.store.tickets[this.store.winningTicketIndex];
      if (winTicket) {
        this.elJackpotBalls.innerHTML =
          winTicket.main
            .map(
              (n) =>
                `<span class="w-7 h-7 rounded-full bg-blue-600 text-white border border-blue-300 text-xs font-bold font-mono flex items-center justify-center shadow-sm">${n}</span>`
            )
            .join('') +
          `<span class="text-amber-300 mx-0.5 font-bold">+</span>` +
          winTicket.stars
            .map(
              (s) =>
                `<span class="w-7 h-7 rounded-lg bg-amber-400 text-navy-950 border border-amber-200 text-xs font-extrabold font-mono flex items-center justify-center shadow-sm">★${s}</span>`
            )
            .join('');
      }
    }

    // Latest Winning Balls
    this.elLatestEmLabel.textContent = t('latestEmDraw');
    this.elLatestScLabel.textContent = t('latestScDraw');
    this.elLatestSsLabel.textContent = t('latestSsDraw');

    if (this.store.hasLatestDraw) {
      decodeMainMasksInto(
        this.store.latestDraw.mainLo,
        this.store.latestDraw.mainHi,
        this.tmpMain5
      );
      decodeStarMaskInto(this.store.latestDraw.starMask, this.tmpStars2);
      decodeMainMasksInto(
        this.store.latestDraw.scLo,
        this.store.latestDraw.scHi,
        this.tmpSc5
      );

      this.elLatestMainBalls.innerHTML =
        Array.from(this.tmpMain5)
          .map(
            (n) =>
              `<span class="w-7 h-7 rounded-full bg-blue-600 text-white border border-blue-400/60 text-xs font-bold font-mono flex items-center justify-center shadow-sm">${n}</span>`
          )
          .join('') +
        `<span class="text-slate-500 mx-0.5">+</span>` +
        Array.from(this.tmpStars2)
          .map(
            (s) =>
              `<span class="w-7 h-7 rounded-lg bg-amber-400 text-navy-950 border border-amber-200 text-xs font-extrabold font-mono flex items-center justify-center shadow-sm">★${s}</span>`
          )
          .join('');

      this.elLatestScBalls.innerHTML = Array.from(this.tmpSc5)
        .map(
          (n) =>
            `<span class="w-7 h-7 rounded-full bg-rose-600 text-white border border-rose-400/60 text-xs font-bold font-mono flex items-center justify-center shadow-sm">${n}</span>`
        )
        .join('');
    } else {
      this.elLatestMainBalls.innerHTML = `<span class="text-xs text-slate-500 italic">${t('noDrawsYet')}</span>`;
      this.elLatestScBalls.innerHTML = `<span class="text-xs text-slate-500 italic">${t('noDrawsYet')}</span>`;
    }

    const showSs = this.store.superStarCount > 0;
    this.elLatestSsRow.classList.toggle('hidden', !showSs);
    if (showSs) {
      this.elLatestSsCode.textContent = this.store.hasLatestDraw
        ? this.store.latestSuperStarCode.split('').join(' ')
        : '—';
    }

    this.elAdvancedPrompt.textContent = t('simpleAdvancedPrompt');
    this.elSwitchAdvancedBtn.textContent = t('simpleAdvancedCta');
  }
}
