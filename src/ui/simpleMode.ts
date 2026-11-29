import { decodeMainMasksInto, decodeStarMaskInto } from '../engine/prng';
import { getLocale, t } from '../i18n/locales';
import { computeEtfPortfolioValue } from '../model/opportunityCost';
import { EM_MEAN, SC_MEAN } from '../model/payouts';
import { EM_TIERS, JACKPOT_BASE_ODDS, SC_TIERS } from '../model/tiers';
import type { SimStore } from '../store';
import { formatCHF, formatExactCHF, formatInt, formatTimePlayed } from './format';
import { getHistoricalEquivalent } from './milestoneToasts';
import { SLIP_DRAW_OPTIONS } from './setupWizard';
import { renderCompactTimeline } from './timelineView';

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
  onOpenTimeline(): void;
  onPlayAgain(): void;
  onSwitchToAdvanced(): void;
  onOpenEtfChart(): void;
  onToggleRandomEachDraw(): void;
  onOpenSettings(): void;
}

interface BatchOutcomeSnapshot {
  draws: number;
  spentDelta: number;
  wonDelta: number;
  bestHit: string | null;
  playSeq: number;
}

export class SimpleModeUI {
  private readonly store: SimStore;
  private readonly cb: SimpleModeCallbacks;

  private readonly elSlipSummary = document.getElementById('simpleSlipSummaryText')!;
  private readonly elSeedLockedBtn = document.getElementById('simpleSeedLockedBtn') as HTMLButtonElement;
  private readonly elChangeTicketsBtn = document.getElementById('simpleChangeTicketsBtn') as HTMLButtonElement;
  private readonly elRandomizeBtn = document.getElementById('simpleRandomizeBtn') as HTMLButtonElement;
  private readonly elHeaderReceiptBtn = document.getElementById('simpleHeaderReceiptBtn') as HTMLButtonElement;
  private readonly elHeaderReceiptText = document.getElementById('simpleHeaderReceiptText')!;
  private readonly elResetBtn = document.getElementById('simpleResetBtn') as HTMLButtonElement;

  private readonly elSpentLabel = document.getElementById('simpleSpentLabel')!;
  private readonly elSpentVal = document.getElementById('simpleSpentVal')!;
  private readonly elDrawsSub = document.getElementById('simpleDrawsSub')!;
  private readonly elWonLabel = document.getElementById('simpleWonLabel')!;
  private readonly elWonVal = document.getElementById('simpleWonVal')!;
  private readonly elWonSub = document.getElementById('simpleWonSub')!;
  private readonly elProfitLabel = document.getElementById('simpleProfitLabel')!;
  private readonly elNetVal = document.getElementById('simpleNetVal')!;
  private readonly elReturnSub = document.getElementById('simpleReturnSub')!;

  private readonly elPlaySlipBtn = document.getElementById('simplePlaySlipBtn') as HTMLButtonElement;
  private readonly elDrawsCountLabel = document.getElementById('simpleDrawsCountLabel')!;
  private readonly elSlipDrawsRow = document.getElementById('simpleSlipDrawsRow')!;
  private readonly elRandomEachTitle = document.getElementById('simpleRandomEachTitle')!;
  private readonly elRandomEachSub = document.getElementById('simpleRandomEachSub')!;
  private readonly elRandomEachBtn = document.getElementById('simpleRandomEachBtn') as HTMLButtonElement;
  private readonly elFastForwardLabel = document.getElementById('simpleFastForwardLabel')!;
  private readonly el1YearBtn = document.getElementById('simple1YearBtn') as HTMLButtonElement;
  private readonly el80YearsBtn = document.getElementById('simple80YearsBtn') as HTMLButtonElement;
  private readonly elHuntBtn = document.getElementById('simpleHuntBtn') as HTMLButtonElement;

  private readonly elHuntLiveBox = document.getElementById('simpleHuntLiveBox')!;
  private readonly elHuntEraText = document.getElementById('simpleHuntEraText')!;
  private readonly elHuntClosestText = document.getElementById('simpleHuntClosestText')!;
  private readonly elHuntProgressBar = document.getElementById('simpleHuntProgressBar')!;
  private readonly elHuntStatsText = document.getElementById('simpleHuntStatsText')!;
  private readonly elHuntProbText = document.getElementById('simpleHuntProbText')!;

  private readonly elJackpotBanner = document.getElementById('simpleJackpotBanner')!;
  private readonly elConfettiCanvas = document.getElementById('simpleConfettiCanvas') as HTMLCanvasElement;
  private readonly elJackpotMeta = document.getElementById('simpleJackpotMeta')!;
  private readonly elJackpotAmount = document.getElementById('simpleJackpotAmount')!;
  private readonly elJackpotTaxNote = document.getElementById('simpleJackpotTaxNote')!;
  private readonly elJackpotBalls = document.getElementById('simpleJackpotBalls')!;
  private readonly elJackpotTimelineBox = document.getElementById('simpleJackpotTimelineBox')!;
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

  private readonly elEtfInsightRow = document.getElementById('simpleEtfInsightRow')!;
  private readonly elEtfInsightText = document.getElementById('simpleEtfInsightText')!;
  private readonly elEtfChartBtn = document.getElementById('simpleEtfChartBtn') as HTMLButtonElement;
  private readonly elEtfDismissBtn = document.getElementById('simpleEtfDismissBtn') as HTMLButtonElement;

  private readonly elAdvancedPrompt = document.getElementById('simpleAdvancedPromptText')!;
  private readonly elSwitchAdvancedBtn = document.getElementById('simpleSwitchAdvancedBtn') as HTMLButtonElement;

  private readonly drawCountBtns: HTMLButtonElement[] = new Array(SLIP_DRAW_OPTIONS.length);
  private lastOutcome: BatchOutcomeSnapshot | null = null;
  private playSeq = 0;
  private lastAnimatedSeq = 0;
  private etfDismissed = false;
  private autoNewSeed = true;
  private etfInsightAllowed = true;
  private lastTimelineRenderKey = '';
  private confettiRaf: number | null = null;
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
    this.elSeedLockedBtn.addEventListener('click', () => this.cb.onOpenSettings());
    this.elRandomizeBtn.addEventListener('click', () => this.cb.onRandomizeTickets());
    this.elHeaderReceiptBtn.addEventListener('click', () => this.cb.onOpenReceipt());
    this.elResetBtn.addEventListener('click', () => this.cb.onReset());
    this.elPlaySlipBtn.addEventListener('click', () => this.cb.onPlaySlipDraws(this.store.slipDraws));
    this.elRandomEachBtn.addEventListener('click', () => this.cb.onToggleRandomEachDraw());
    this.el1YearBtn.addEventListener('click', () => this.cb.onPlayOneYear());
    this.el80YearsBtn.addEventListener('click', () => this.cb.onPlay80Years());
    this.elHuntBtn.addEventListener('click', () => this.cb.onToggleHuntJackpot());
    this.elReceiptBtn.addEventListener('click', () => this.cb.onOpenReceipt());
    this.elPlayAgainBtn.addEventListener('click', () => this.cb.onPlayAgain());
    this.elSwitchAdvancedBtn.addEventListener('click', () => this.cb.onSwitchToAdvanced());
    this.elEtfChartBtn.addEventListener('click', () => this.cb.onOpenEtfChart());
    this.elEtfDismissBtn.addEventListener('click', () => {
      this.etfDismissed = true;
      this.render();
    });
  }

  setLastOutcome(
    draws: number,
    spentDelta: number,
    wonDelta: number,
    bestHit: string | null
  ): void {
    this.playSeq += 1;
    this.lastOutcome = {
      draws,
      spentDelta,
      wonDelta,
      bestHit,
      playSeq: this.playSeq,
    };
  }

  clearLastOutcome(): void {
    this.lastOutcome = null;
  }

  resetEtfDismissed(): void {
    this.etfDismissed = false;
  }

  setAutoNewSeed(enabled: boolean): void {
    this.autoNewSeed = enabled;
  }

  setEtfInsightAllowed(enabled: boolean): void {
    if (enabled && !this.etfInsightAllowed) {
      this.etfDismissed = false;
    }
    this.etfInsightAllowed = enabled;
  }

  stopConfetti(): void {
    if (this.confettiRaf !== null) {
      cancelAnimationFrame(this.confettiRaf);
      this.confettiRaf = null;
    }
    const ctx = this.elConfettiCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, this.elConfettiCanvas.width, this.elConfettiCanvas.height);
    }
  }

  launchJackpotConfetti(): void {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    this.stopConfetti();
    const rect = this.elJackpotBanner.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.elConfettiCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.elConfettiCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = this.elConfettiCanvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const palette = ['#fbbf24', '#fde047', '#38bdf8', '#34d399', '#fb7185', '#ffffff'];
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.36;
    const particles = Array.from({ length: 64 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 64 + (Math.random() - 0.5) * 0.35;
      const speed = 2.1 + Math.random() * 5.0;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.6,
        w: 4 + Math.random() * 4,
        h: 2.5 + Math.random() * 3,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.28,
        color: palette[i % palette.length],
        alpha: 1,
      };
    });

    const start = performance.now();
    const step = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, rect.width, rect.height);
      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.14;
        p.vx *= 0.985;
        p.rot += p.vRot;
        p.alpha = Math.max(0, 1 - elapsed / 1550);
        if (p.alpha > 0.01 && p.y < rect.height + 12) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
          ctx.restore();
        }
      }
      if (alive) {
        this.confettiRaf = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, rect.width, rect.height);
        this.confettiRaf = null;
      }
    };
    this.confettiRaf = requestAnimationFrame(step);
  }

  private getOverallBestHit(): string | null {
    let emBest = 99;
    for (let i = 0; i < this.store.emHits.length; i++) {
      if (this.store.emHits[i] > 0) {
        emBest = i;
        break;
      }
    }
    let scBest = 99;
    for (let i = 0; i < this.store.scHits.length; i++) {
      if (this.store.scHits[i] > 0) {
        scBest = i;
        break;
      }
    }
    if (emBest >= 99 && scBest >= 99) return null;
    if (emBest < 99 && scBest < 99) {
      if (SC_MEAN[scBest] > EM_MEAN[emBest]) {
        return `${SC_TIERS[scBest].main} (2nd)`;
      }
      return `${EM_TIERS[emBest].main}+${EM_TIERS[emBest].stars}★`;
    }
    if (emBest < 99) return `${EM_TIERS[emBest].main}+${EM_TIERS[emBest].stars}★`;
    return `${SC_TIERS[scBest].main} (2nd)`;
  }

  private getTotalWinsCount(): number {
    let sum = 0;
    for (let i = 0; i < this.store.ticketCount; i++) {
      sum += this.store.tkHits[i];
    }
    return sum;
  }

  private formatSmartAmount(val: number): string {
    const abs = Math.abs(val);
    return abs > 0 && abs < 100 ? formatExactCHF(val) : formatCHF(val);
  }

  render(): void {
    const picks = this.store.ticketCount;
    const pickWord = picks === 1 ? t('ticketSingular') : t('ticketsPlural');
    const ssTag =
      this.store.superStarCount > 0 ? ` + ${this.store.superStarCount}× Super-Star` : '';
    const randTag = this.store.randomEachDraw ? t('simpleSlipRandomTag') : '';

    this.elSlipSummary.textContent =
      t('simpleSlipSummary', {
        n: picks,
        picks: pickWord,
        cost: this.store.costPerDraw.toFixed(2),
      }) +
      ssTag +
      randTag;

    this.elChangeTicketsBtn.textContent = t('simpleChangeTicketsBtn');
    this.elSeedLockedBtn.textContent = t('simpleSeedLockedPill');
    this.elSeedLockedBtn.classList.toggle('hidden', this.autoNewSeed);
    this.elRandomizeBtn.textContent = t('simpleRandomizeBtn');
    this.elRandomizeBtn.classList.toggle('hidden', this.store.randomEachDraw);
    this.elHeaderReceiptText.textContent = t('simpleReceiptShortBtn');
    this.elResetBtn.textContent = t('resetBtn');

    const running = this.store.isRunning;
    const isJackpot = this.store.completionReason === 'jackpot';

    this.elChangeTicketsBtn.disabled = running;
    this.elRandomizeBtn.disabled = running;
    this.elRandomEachBtn.disabled = running;
    this.elRandomEachTitle.textContent = t('randomEachDrawTitle');
    this.elRandomEachSub.textContent = t('randomEachDrawSub');
    this.elRandomEachBtn.setAttribute('aria-checked', String(this.store.randomEachDraw));
    this.elRandomEachBtn.textContent = this.store.randomEachDraw
      ? t('randomEachDrawOnBtn')
      : t('randomEachDrawOffBtn');
    this.elRandomEachBtn.className = this.store.randomEachDraw
      ? 'shrink-0 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition cursor-pointer swisslos-choice-active disabled:opacity-45'
      : 'shrink-0 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition cursor-pointer swisslos-choice disabled:opacity-45';
    this.elHeaderReceiptBtn.disabled = running;
    this.elHeaderReceiptBtn.classList.toggle(
      'hidden',
      this.store.totalDraws <= 0 || isJackpot
    );
    this.elPlaySlipBtn.disabled = running;
    this.el1YearBtn.disabled = running;
    this.el80YearsBtn.disabled = running;

    const totalWon = this.store.getEffectiveTotalWon();
    const balance = totalWon - this.store.totalSpent;
    const totalWins = this.getTotalWinsCount();
    const overallBest = this.getOverallBestHit();

    this.elSpentLabel.textContent = t('simpleSpentLabel');
    this.elWonLabel.textContent = t('simpleWonLabel');
    this.elProfitLabel.textContent = t('simpleProfitLabel');

    this.elSpentVal.textContent = formatCHF(this.store.totalSpent);
    this.elWonVal.textContent = formatCHF(totalWon);
    this.elNetVal.textContent = `${balance > 0 ? '+' : ''}${formatCHF(balance)}`;
    this.elNetVal.className =
      balance > 0
        ? 'text-base sm:text-xl font-extrabold font-mono tabular-nums text-emerald-400 mt-1 truncate'
        : balance < 0
          ? 'text-base sm:text-xl font-extrabold font-mono tabular-nums text-rose-400 mt-1 truncate'
          : 'text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-200 mt-1 truncate';

    this.elDrawsSub.textContent =
      this.store.totalDraws > 0
        ? t('simpleTimeDrawsSub', {
            draws: formatInt(this.store.totalDraws),
            time: formatTimePlayed(this.store.getCalendarDrawsForTime()),
          })
        : t('simpleNoDrawsSub');

    this.elWonSub.textContent =
      totalWins > 0
        ? t('simpleWonStatsSub', {
            wins: formatInt(totalWins),
            winWord: totalWins === 1 ? t('ticketWinSingular') : t('ticketWinPlural'),
            best: overallBest ?? '—',
          })
        : t('simpleWonNoHitsSub');

    if (this.store.totalSpent > 0) {
      const pct = (totalWon / this.store.totalSpent) * 100;
      this.elReturnSub.textContent =
        Math.abs(pct - 100) < 0.05
          ? t('simpleBreakEvenSub')
          : t('simpleReturnPctSub', {
              pct: pct >= 100 ? pct.toFixed(0) : pct.toFixed(1),
            });
    } else {
      this.elReturnSub.textContent = '';
    }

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
      this.drawCountBtns[idx].setAttribute('aria-pressed', String(active));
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

    // Live Hunt Inline Progress
    this.elHuntLiveBox.classList.toggle('hidden', !running);
    if (running) {
      const pPerDraw = this.store.ticketCount / JACKPOT_BASE_ODDS;
      const cumProb =
        this.store.totalDraws > 0
          ? -Math.expm1(this.store.totalDraws * Math.log1p(-pPerDraw))
          : 0;
      const pct = Math.min(99.9, cumProb * 100);
      this.elHuntEraText.textContent = getHistoricalEquivalent(
        this.store.getSimulatedYears()
      );
      this.elHuntClosestText.textContent = overallBest
        ? t('simpleHuntClosest', { best: overallBest })
        : t('simpleHuntNoneYet');
      this.elHuntStatsText.textContent = t('simpleJackpotDrawsMeta', {
        draws: formatInt(this.store.totalDraws),
        years: formatInt(this.store.getSimulatedYears()),
      });
      this.elHuntProbText.textContent = `${pct.toFixed(1)}%`;
      this.elHuntProgressBar.style.width = `${pct}%`;
    }

    const shouldAnimateOutcome =
      !running &&
      this.lastOutcome !== null &&
      this.lastOutcome.playSeq !== this.lastAnimatedSeq;
    const flashCls = shouldAnimateOutcome ? ' outcome-flash' : '';
    const ballPopCls = shouldAnimateOutcome ? ' ball-pop' : '';

    // Outcome Banner
    if (running) {
      this.elOutcomeBanner.className =
        'px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold bg-blue-500/15 border-blue-400/40 text-blue-200';
      this.elOutcomeBanner.textContent = t('simpleHuntingLive', {
        draws: formatInt(this.store.totalDraws),
        years: formatInt(this.store.getSimulatedYears()),
      });
      this.elOutcomeBanner.classList.remove('hidden');
    } else if (this.lastOutcome && !isJackpot) {
      const { draws: d, spentDelta, wonDelta, bestHit } = this.lastOutcome;
      const dWord = d === 1 ? t('simpleDrawSingular') : t('simpleDrawsPlural');
      const spentStr = this.formatSmartAmount(spentDelta);
      if (wonDelta > 0) {
        const wonStr = this.formatSmartAmount(wonDelta);
        const net = wonDelta - spentDelta;
        const netAbsStr = this.formatSmartAmount(Math.abs(net));
        const netStr =
          net > 0 ? `+${netAbsStr}` : net < 0 ? `−${netAbsStr}` : netAbsStr;
        const baseMsg = t('simpleBatchOutcomeWon', {
          won: wonStr,
          spent: spentStr,
          net: netStr,
          n: formatInt(d),
          draws: dWord,
        });
        const bestSuffix = bestHit
          ? t('simpleBatchOutcomeBestSuffix', { best: bestHit })
          : '';
        this.elOutcomeBanner.className =
          net >= 0
            ? `px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold bg-emerald-500/15 border-emerald-400/40 text-emerald-300${flashCls}`
            : `px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold bg-sky-500/15 border-sky-400/35 text-sky-200${flashCls}`;
        this.elOutcomeBanner.textContent = `${baseMsg}${bestSuffix}`;
      } else {
        this.elOutcomeBanner.className = `px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold bg-navy-950 border-slate-800 text-slate-400${flashCls}`;
        this.elOutcomeBanner.textContent = t('simpleBatchOutcomeZero', {
          n: formatInt(d),
          draws: dWord,
          spent: spentStr,
        });
      }
      this.elOutcomeBanner.classList.remove('hidden');
    } else {
      this.elOutcomeBanner.classList.add('hidden');
    }

    // Jackpot Banner
    this.elJackpotBanner.classList.toggle('hidden', !isJackpot);
    if (isJackpot) {
      const effJackpot = this.store.getEffectiveJackpotPayout();
      const years = this.store.getSimulatedYears();
      this.elJackpotAmount.textContent = formatCHF(effJackpot);
      this.elJackpotTaxNote.textContent = this.store.applySwissTax
        ? t('simpleJackpotTaxNote')
        : t('simpleJackpotGrossNote');
      this.elJackpotMeta.textContent = t('simpleJackpotDrawsMeta', {
        draws: formatInt(this.store.totalDraws),
        years: formatInt(years),
      });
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

      const tlKey = `${years}:${getLocale()}`;
      if (tlKey !== this.lastTimelineRenderKey) {
        this.lastTimelineRenderKey = tlKey;
        renderCompactTimeline(this.elJackpotTimelineBox, years, () =>
          this.cb.onOpenTimeline()
        );
      }
    } else if (this.lastTimelineRenderKey !== '') {
      this.lastTimelineRenderKey = '';
      this.elJackpotTimelineBox.innerHTML = '';
    }

    // Latest Winning Balls
    this.elLatestEmLabel.textContent = this.store.hasLatestDraw
      ? t('simpleLatestEmDrawNum', { n: formatInt(this.store.totalDraws) })
      : t('latestEmDraw');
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
              `<span class="w-7 h-7 rounded-full bg-blue-600 text-white border border-blue-400/60 text-xs font-bold font-mono flex items-center justify-center shadow-sm${ballPopCls}">${n}</span>`
          )
          .join('') +
        `<span class="text-slate-500 mx-0.5">+</span>` +
        Array.from(this.tmpStars2)
          .map(
            (s) =>
              `<span class="w-7 h-7 rounded-lg bg-amber-400 text-navy-950 border border-amber-200 text-xs font-extrabold font-mono flex items-center justify-center shadow-sm${ballPopCls}">★${s}</span>`
          )
          .join('');

      this.elLatestScBalls.innerHTML = Array.from(this.tmpSc5)
        .map(
          (n) =>
            `<span class="w-7 h-7 rounded-full bg-rose-600 text-white border border-rose-400/60 text-xs font-bold font-mono flex items-center justify-center shadow-sm${ballPopCls}">${n}</span>`
        )
        .join('');
    } else {
      this.elLatestMainBalls.innerHTML = `<span class="text-xs text-slate-500 italic">${t('noDrawsYet')}</span>`;
      this.elLatestScBalls.innerHTML = `<span class="text-xs text-slate-500 italic">${t('noDrawsYet')}</span>`;
    }

    if (shouldAnimateOutcome && this.lastOutcome) {
      this.lastAnimatedSeq = this.lastOutcome.playSeq;
    }

    const showSs = this.store.superStarCount > 0;
    this.elLatestSsRow.classList.toggle('hidden', !showSs);
    if (showSs) {
      this.elLatestSsCode.textContent = this.store.hasLatestDraw
        ? this.store.latestSuperStarCode.split('').join(' ')
        : '—';
    }

    // Shadow ETF Reality Check Insight
    const showEtf =
      this.etfInsightAllowed &&
      !running &&
      !this.etfDismissed &&
      this.store.getSimulatedYears() >= 1 &&
      this.store.totalSpent > 0;
    this.elEtfInsightRow.classList.toggle('hidden', !showEtf);
    if (showEtf) {
      const etf = computeEtfPortfolioValue(
        this.store.totalDraws,
        this.store.costPerDraw,
        this.store.etfAnnualReturn,
        true
      );
      this.elEtfInsightText.textContent = t('simpleEtfInsight', {
        rate: (this.store.etfAnnualReturn * 100).toFixed(1),
        spent: formatCHF(etf.invested),
        etf: formatCHF(etf.etfValue),
      });
      this.elEtfChartBtn.textContent = t('simpleEtfSeeChart');
    }

    this.elAdvancedPrompt.textContent = t('simpleAdvancedPrompt');
    this.elSwitchAdvancedBtn.textContent = t('simpleAdvancedCta');
  }
}
