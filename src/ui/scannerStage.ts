import { t } from '../i18n/locales';
import { EM_TIERS, JACKPOT_BASE_ODDS, LIFETIME_DRAWS, LIFETIME_YEARS } from '../model/tiers';
import type { SimStore } from '../store';
import { formatCHF, formatExactCHF, formatInt, formatOrdinal, formatTimePlayed } from './format';
import { playMilestoneChime } from './soundEffects';
import { CompactTimelineCard } from './timelineView';

const MILESTONE_TIERS = [6, 5, 4, 3, 2, 1]; // 4+0, 3+2★, 4+1★, 4+2★, 5+0, 5+1★

export class ScannerStageUI {
  private readonly store: SimStore;

  private readonly elWinStagePanel = document.getElementById('winStagePanel')!;
  private readonly elStageGlow = document.getElementById('stageGlow')!;
  private readonly elConfettiCanvas = document.getElementById('confettiCanvas') as HTMLCanvasElement;
  private readonly elCalcStageView = document.getElementById('calcStageView')!;
  private readonly elVictoryStageView = document.getElementById('victoryStageView')!;
  private readonly elScannerPingDot = document.getElementById('scannerPingDot')!;
  private readonly elScannerStateTitle = document.getElementById('scannerStateTitle')!;
  private readonly elScannerOddsRatio = document.getElementById('scannerOddsRatio')!;
  private readonly elReactorCorePod = document.getElementById('reactorCorePod')!;
  private readonly elReactorCoreSub = document.getElementById('reactorCoreSub')!;
  private readonly elReactorCoreMain = document.getElementById('reactorCoreMain')!;
  private readonly elReactorCoreTier = document.getElementById('reactorCoreTier')!;
  private readonly elNearMissCountNote = document.getElementById('nearMissCountNote')!;
  private readonly elProbBarHeadingText = document.getElementById('probBarHeadingText')!;
  private readonly elProbPctLabel = document.getElementById('probPctLabel')!;
  private readonly elProbFillBar = document.getElementById('probFillBar')!;
  private readonly elProbMedianNote = document.getElementById('probMedianNote')!;
  private readonly elScannerLiveStatus = document.getElementById('scannerLiveStatus')!;

  private readonly elVictoryBadgePill = document.getElementById('victoryBadgePill')!;
  private readonly elVictoryLuckBadge = document.getElementById('victoryLuckBadge')!;
  private readonly elVictoryTicketTitle = document.getElementById('victoryTicketTitle')!;
  private readonly elJackpotPayoutVal = document.getElementById('jackpotPayoutVal')!;
  private readonly elVictoryDrawMeta = document.getElementById('victoryDrawMeta')!;
  private readonly elVictoryBallsRow = document.getElementById('victoryBallsRow')!;
  private readonly elVictoryDrawsLabel = document.getElementById('victoryDrawsLabel')!;
  private readonly elVictoryDrawsVal = document.getElementById('victoryDrawsVal')!;
  private readonly elVictoryTimeLabel = document.getElementById('victoryTimeLabel')!;
  private readonly elVictoryTimeVal = document.getElementById('victoryTimeVal')!;
  private readonly elVictorySpent = document.getElementById('victorySpent')!;
  private readonly elVictoryTotalWon = document.getElementById('victoryTotalWon')!;
  private readonly elVictoryFinalNetLabel = document.getElementById('victoryFinalNetLabel')!;
  private readonly elVictoryNetBalance = document.getElementById('victoryNetBalance')!;
  private readonly elAdvancedTimelineBox = document.getElementById('advancedTimelineBox')!;
  private readonly elBannerResetBtn = document.getElementById('bannerResetBtn') as HTMLButtonElement;
  private readonly elOpenReceiptBtn = document.getElementById('openReceiptBtn') as HTMLButtonElement;
  private readonly timelineCard: CompactTimelineCard;

  private readonly elMilestonePips = Array.from(
    document.querySelectorAll<HTMLElement>('#milestoneGrid .ms-pip')
  );
  private readonly elMilestoneHitLabels = this.elMilestonePips.map(
    (el) => el.querySelector<HTMLElement>('.ms-hits')!
  );
  private readonly prevMilestoneHits = new Float64Array(6).fill(-1);
  private bestTierAchieved = 99;
  private payoutAnimRaf: number | null = null;
  private confettiRaf: number | null = null;
  private lastLuckLabel = '';

  constructor(
    store: SimStore,
    onRunAnother: () => void,
    onOpenReceipt: () => void,
    onOpenTimeline: () => void
  ) {
    this.store = store;
    this.timelineCard = new CompactTimelineCard(
      this.elAdvancedTimelineBox,
      onOpenTimeline
    );
    this.elBannerResetBtn.addEventListener('click', onRunAnother);
    this.elOpenReceiptBtn.addEventListener('click', onOpenReceipt);
  }

  refreshTimelineLocale(): void {
    this.timelineCard.refreshLocale();
  }

  showInstantLifetimeSummary(): void {
    this.setRunningState(false, '');
    this.elScannerStateTitle.textContent = `1 Lifetime (${LIFETIME_YEARS}y)`;
    this.elScannerLiveStatus.textContent = `${formatInt(LIFETIME_DRAWS)} draws simulated`;
  }

  getLastLuckBadgeText(): string {
    return this.lastLuckLabel || 'Run';
  }

  reset(): void {
    this.prevMilestoneHits.fill(-1);
    this.bestTierAchieved = 99;
    this.lastLuckLabel = '';

    if (this.payoutAnimRaf) {
      cancelAnimationFrame(this.payoutAnimRaf);
      this.payoutAnimRaf = null;
    }
    if (this.confettiRaf) {
      cancelAnimationFrame(this.confettiRaf);
      this.confettiRaf = null;
      const ctx = this.elConfettiCanvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, this.elConfettiCanvas.width, this.elConfettiCanvas.height);
    }

    this.elWinStagePanel.classList.remove(
      'scanner-active',
      'border-sky-500/40',
      'border-amber-400/75',
      'border-rose-500/50',
      'border-indigo-400/50',
      'jackpot-glow'
    );
    this.elWinStagePanel.classList.add('border-slate-800/90');
    this.elStageGlow.className =
      'pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(59,130,246,0.10),transparent_70%)] transition-all duration-500';
    this.elCalcStageView.classList.remove('opacity-0', 'scale-95', 'pointer-events-none');
    this.elVictoryStageView.classList.add('opacity-0', 'scale-95', 'pointer-events-none');
    this.elScannerPingDot.className = 'w-2 h-2 rounded-full bg-slate-500';
    this.elScannerStateTitle.textContent = t('scannerTitle');
    this.elScannerLiveStatus.textContent = t('scannerReady');
    this.timelineCard.update(0, false);
    this.updateScanner();
  }

  setRunningState(running: boolean, speedSummaryText: string): void {
    if (running) {
      this.elWinStagePanel.classList.remove(
        'border-slate-800/90',
        'border-amber-400/75',
        'border-rose-500/50',
        'border-indigo-400/50',
        'jackpot-glow'
      );
      this.elWinStagePanel.classList.add('scanner-active', 'border-sky-500/40');
      this.elStageGlow.className =
        'pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(56,189,248,0.18),transparent_72%)] transition-all duration-500';
      this.elScannerPingDot.className = 'w-2 h-2 rounded-full bg-sky-400 animate-ping';
      this.elScannerStateTitle.textContent =
        this.store.speedMetric === 'warp'
          ? t('scannerHunting')
          : t('scannerScanning', { speed: speedSummaryText });
      this.elScannerLiveStatus.textContent = t('scannerLive');
      this.elCalcStageView.classList.remove('opacity-0', 'scale-95', 'pointer-events-none');
      this.elVictoryStageView.classList.add('opacity-0', 'scale-95', 'pointer-events-none');
    } else if (this.store.completionReason === 'none') {
      this.elWinStagePanel.classList.remove('scanner-active', 'border-sky-500/40');
      this.elWinStagePanel.classList.add('border-slate-800/90');
      this.elStageGlow.className =
        'pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(59,130,246,0.10),transparent_70%)] transition-all duration-500';
      this.elScannerPingDot.className =
        this.store.totalDraws > 0
          ? 'w-2 h-2 rounded-full bg-amber-400'
          : 'w-2 h-2 rounded-full bg-slate-500';
      this.elScannerStateTitle.textContent =
        this.store.totalDraws > 0 ? t('scannerPaused') : t('scannerTitle');
      this.elScannerLiveStatus.textContent =
        this.store.totalDraws > 0 ? t('statusPaused') : t('scannerReady');
    }
  }

  updateScanner(playSoundOnUnlock = true): void {
    const pPerDraw = this.store.ticketCount / JACKPOT_BASE_ODDS;
    const expectedDraws = JACKPOT_BASE_ODDS / this.store.ticketCount;
    const oddsRatio = this.store.totalDraws / expectedDraws;
    this.elScannerOddsRatio.textContent = `${oddsRatio.toFixed(2)}× odds`;

    const medianDraws = Math.round(-Math.LN2 / Math.log1p(-pPerDraw));
    const medStr =
      medianDraws >= 1e6 ? `${(medianDraws / 1e6).toFixed(2)}M` : formatInt(medianDraws);
    const firstSpan = this.elProbMedianNote.firstElementChild;
    if (this.store.gameMode === 'lifetime') {
      this.elProbBarHeadingText.textContent = `${LIFETIME_YEARS}-Year Lifetime Progress`;
      const pct = Math.min(100, (this.store.totalDraws / LIFETIME_DRAWS) * 100);
      this.elProbPctLabel.textContent = `${pct.toFixed(1)}%`;
      this.elProbFillBar.style.width = `${pct}%`;
      if (firstSpan) {
        firstSpan.textContent = `${formatInt(this.store.totalDraws)} / ${formatInt(LIFETIME_DRAWS)} draws`;
      }
    } else {
      this.elProbBarHeadingText.textContent = t('cumProbHeading');
      const cumProb =
        this.store.totalDraws > 0
          ? -Math.expm1(this.store.totalDraws * Math.log1p(-pPerDraw))
          : 0;
      const pct = Math.min(99.9, cumProb * 100);
      this.elProbPctLabel.textContent = `${pct.toFixed(1)}%`;
      this.elProbFillBar.style.width = `${pct}%`;
      if (firstSpan) {
        firstSpan.textContent = t('medianAtDraws', { draws: medStr });
      }
    }

    let unlockedCount = 0;
    for (let m = 0; m < 6; m++) {
      const tierId = MILESTONE_TIERS[m];
      const hits = this.store.emHits[tierId];
      if (hits > 0) unlockedCount++;
      if (hits !== this.prevMilestoneHits[m]) {
        const wasZero = this.prevMilestoneHits[m] <= 0 && hits > 0;
        this.prevMilestoneHits[m] = hits;
        const pip = this.elMilestonePips[m];
        const hitEl = this.elMilestoneHitLabels[m];
        hitEl.textContent =
          hits >= 1000 ? `${(hits / 1000).toFixed(1)}k` : formatInt(hits);

        if (hits > 0) {
          const isFiveMain = tierId <= 2;
          pip.className = isFiveMain
            ? 'ms-pip rounded-lg bg-amber-500/15 border border-amber-400/60 py-1.5 px-1 text-center shadow-sm shadow-amber-500/20 transition-all'
            : 'ms-pip rounded-lg bg-sky-500/15 border border-sky-400/50 py-1.5 px-1 text-center shadow-sm shadow-sky-500/15 transition-all';
          if (pip.firstElementChild) {
            pip.firstElementChild.className = isFiveMain
              ? 'text-[10px] font-extrabold font-mono text-amber-300'
              : 'text-[10px] font-bold font-mono text-sky-300';
          }
          hitEl.className = isFiveMain
            ? 'ms-hits text-[9px] font-mono text-amber-200/90'
            : 'ms-hits text-[9px] font-mono text-sky-200/80';
          if (wasZero) {
            pip.classList.add('milestone-pop');
            setTimeout(() => pip.classList.remove('milestone-pop'), 350);
            if (playSoundOnUnlock && this.store.totalDraws > 0) {
              playMilestoneChime(tierId);
            }
          }
        } else {
          pip.className =
            'ms-pip rounded-lg bg-navy-950/80 border border-slate-800/90 py-1.5 px-1 text-center transition-all';
          if (pip.firstElementChild) {
            pip.firstElementChild.className =
              'text-[10px] font-bold font-mono text-slate-500';
          }
          hitEl.className = 'ms-hits text-[9px] font-mono text-slate-600';
        }
      }
    }
    this.elNearMissCountNote.textContent = t('unlockedCount', { n: unlockedCount });

    let currentBest = 99;
    for (let i = 0; i < 13; i++) {
      if (this.store.emHits[i] > 0) {
        currentBest = i;
        break;
      }
    }

    if (this.store.totalDraws === 0) {
      this.bestTierAchieved = 99;
      this.elReactorCoreSub.textContent = 'Target';
      this.elReactorCoreMain.textContent = '5+2★';
      this.elReactorCoreMain.className =
        'text-base font-black font-mono text-white tracking-tight mt-0.5';
      this.elReactorCoreTier.textContent = 'Standby';
      this.elReactorCorePod.className =
        'relative z-10 w-20 h-20 rounded-full bg-navy-950/95 border border-slate-700/90 flex flex-col items-center justify-center shadow-inner transition-colors duration-300';
    } else if (currentBest < 99 && currentBest !== this.bestTierAchieved) {
      this.bestTierAchieved = currentBest;
      const bt = EM_TIERS[currentBest];
      this.elReactorCoreSub.textContent = 'Best Hit';
      this.elReactorCoreMain.textContent = `${bt.main}+${bt.stars}★`;
      this.elReactorCoreTier.textContent = `${bt.label} Tier`;
      const isHigh = currentBest <= 2;
      this.elReactorCoreMain.className = isHigh
        ? 'text-base font-black font-mono text-amber-300 tracking-tight mt-0.5'
        : 'text-base font-black font-mono text-sky-300 tracking-tight mt-0.5';
      this.elReactorCorePod.className = isHigh
        ? 'relative z-10 w-20 h-20 rounded-full bg-navy-950/95 border border-amber-400/70 flex flex-col items-center justify-center shadow-md shadow-amber-500/20 milestone-pop transition-colors duration-300'
        : 'relative z-10 w-20 h-20 rounded-full bg-navy-950/95 border border-sky-400/60 flex flex-col items-center justify-center shadow-md shadow-sky-500/15 milestone-pop transition-colors duration-300';
    }

    this.timelineCard.update(
      this.store.getSimulatedYears(),
      this.store.completionReason === 'jackpot'
    );
  }

  showCompletionStage(animateCounter = true): void {
    const reason = this.store.completionReason;
    if (reason === 'none') return;

    this.elWinStagePanel.classList.remove(
      'scanner-active',
      'border-slate-800/90',
      'border-sky-500/40',
      'border-amber-400/75',
      'border-rose-500/50',
      'border-indigo-400/50',
      'jackpot-glow'
    );

    if (reason === 'jackpot') {
      this.elWinStagePanel.classList.add('border-amber-400/75', 'jackpot-glow');
      this.elStageGlow.className =
        'pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_28%,rgba(251,191,36,0.22),transparent_72%)] transition-all duration-500';
      this.elVictoryBadgePill.textContent = t('victoryJackpotBadge');
      this.elVictoryBadgePill.className =
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-300 text-[11px] font-extrabold uppercase tracking-wider';
      this.renderJackpotHero(animateCounter);
      if (animateCounter) this.launchVictoryConfetti();
    } else if (reason === 'lifetime_complete') {
      this.elWinStagePanel.classList.add('border-indigo-400/50');
      this.elStageGlow.className =
        'pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_28%,rgba(99,102,241,0.20),transparent_72%)] transition-all duration-500';
      this.elVictoryBadgePill.textContent = t('victoryLifetimeBadge');
      this.elVictoryBadgePill.className =
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 text-[11px] font-extrabold uppercase tracking-wider';
      this.renderNonJackpotHero(
        '80 Years • 8,348 Draws',
        this.store.getEffectiveTotalWon() - this.store.totalSpent,
        `ROI: ${this.store.totalSpent > 0 ? ((this.store.getEffectiveTotalWon() / this.store.totalSpent) * 100).toFixed(1) : '0.0'}%`,
        '0 Jackpots (Typical)'
      );
    } else if (reason === 'bankroll_broke') {
      this.elWinStagePanel.classList.add('border-rose-500/50');
      this.elStageGlow.className =
        'pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_28%,rgba(244,63,94,0.18),transparent_72%)] transition-all duration-500';
      this.elVictoryBadgePill.textContent = t('victoryBrokeBadge');
      this.elVictoryBadgePill.className =
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-200 text-[11px] font-extrabold uppercase tracking-wider';
      const br = this.store.bankroll;
      this.renderNonJackpotHero(
        `Survived ${formatInt(br.drawsSurvived)} Draws`,
        br.peakBankroll,
        `Peak @ draw #${formatInt(br.peakDraw)} • Start ${formatCHF(br.startingBankroll)}`,
        `${(br.drawsSurvived / 104.355).toFixed(1)} yrs`
      );
    }

    this.elCalcStageView.classList.add('opacity-0', 'scale-95', 'pointer-events-none');
    this.elVictoryStageView.classList.remove('opacity-0', 'scale-95', 'pointer-events-none');
    this.timelineCard.update(this.store.getSimulatedYears(), reason === 'jackpot');
  }

  refreshVictoryTaxView(): void {
    if (this.store.completionReason === 'none') return;
    this.showCompletionStage(false);
  }

  private renderJackpotHero(animateCounter: boolean): void {
    const totalWon = this.store.getEffectiveTotalWon();
    const balance = totalWon - this.store.totalSpent;
    const effJackpot = this.store.getEffectiveJackpotPayout();

    const pPerDraw = this.store.ticketCount / JACKPOT_BASE_ODDS;
    const q =
      this.store.totalDraws > 0
        ? -Math.expm1(this.store.totalDraws * Math.log1p(-pPerDraw))
        : 0;
    const pct = Math.max(1, Math.min(99, Math.round(q * 100)));

    if (q <= 0.1) {
      this.lastLuckLabel = `Top ${pct}% Luck!`;
      this.elVictoryLuckBadge.className =
        'px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-[11px] font-mono font-bold text-emerald-300';
    } else if (q <= 0.35) {
      this.lastLuckLabel = `Lucky (${formatOrdinal(pct)} %ile)`;
      this.elVictoryLuckBadge.className =
        'px-2 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-[11px] font-mono font-bold text-sky-300';
    } else if (q <= 0.7) {
      this.lastLuckLabel = `Typical (${formatOrdinal(pct)} %ile)`;
      this.elVictoryLuckBadge.className =
        'px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-[11px] font-mono font-bold text-amber-300';
    } else {
      this.lastLuckLabel = `Brutal (${formatOrdinal(pct)} %ile)`;
      this.elVictoryLuckBadge.className =
        'px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-[11px] font-mono font-bold text-rose-300';
    }
    this.elVictoryLuckBadge.textContent = this.lastLuckLabel;

    const winTicket = this.store.tickets[this.store.winningTicketIndex];
    const taxSuffix = this.store.applySwissTax ? 'Net Jackpot' : 'Gross Jackpot';
    this.elVictoryTicketTitle.textContent = `Ticket #${this.store.winningTicketIndex + 1}${winTicket && winTicket.isCustom ? ' (Custom)' : ''} ${taxSuffix}`;

    const meta = this.store.lastJackpotMeta;
    if (meta) {
      const cycleLabel = meta.isCap
        ? '€250M Cap Draw'
        : meta.isSuper
          ? `€130M Superdraw (#${meta.cycleDraw})`
          : `Rollover #${meta.cycleDraw}`;
      const splitLabel =
        meta.coWinners === 0
          ? 'Solo Winner'
          : `Split 1/${1 + meta.coWinners} (${formatCHF(meta.potChf)} pot)`;
      const taxLabel =
        this.store.applySwissTax && meta.taxAmount > 0
          ? `-${formatCHF(meta.taxAmount)} Swiss tax`
          : 'Gross (no tax)';
      this.elVictoryDrawMeta.textContent = `${cycleLabel} • ${splitLabel} • ${taxLabel}`;
    }

    if (winTicket) {
      this.elVictoryBallsRow.innerHTML =
        winTicket.main
          .map(
            (n) =>
              `<span class="w-6 h-6 rounded-full bg-blue-600 text-white border border-blue-300 text-[11px] font-bold font-mono flex items-center justify-center shadow-sm">${n}</span>`
          )
          .join('') +
        `<span class="text-slate-500 mx-0.5 text-xs font-bold">+</span>` +
        winTicket.stars
          .map(
            (s) =>
              `<span class="w-6 h-6 rounded-md bg-amber-400 text-navy-950 border border-amber-200 text-[11px] font-extrabold font-mono flex items-center justify-center shadow-sm">★${s}</span>`
          )
          .join('');
    }

    const isSniper = this.store.gameMode === 'sniper';
    this.elVictoryDrawsLabel.textContent = isSniper
      ? t('playedDrawsLabel')
      : t('totalDrawsLabel');
    this.elVictoryDrawsVal.textContent = formatInt(this.store.totalDraws);
    this.elVictoryTimeLabel.textContent = isSniper
      ? t('calendarWaitedLabel')
      : t('timePlayedLabel');
    this.elVictoryTimeVal.textContent = formatTimePlayed(
      this.store.getCalendarDrawsForTime()
    );

    this.elVictorySpent.textContent = formatExactCHF(this.store.totalSpent);
    this.elVictoryTotalWon.textContent = formatExactCHF(totalWon);
    this.elVictoryFinalNetLabel.textContent = t('victoryFinalNet');
    this.elVictoryNetBalance.textContent = `${balance >= 0 ? '+' : ''}${formatExactCHF(balance)}`;
    this.elVictoryNetBalance.className =
      balance >= 0
        ? 'font-extrabold text-emerald-300 truncate'
        : 'font-extrabold text-rose-400 truncate';

    if (animateCounter) {
      this.animateCounter(effJackpot);
    } else {
      this.elJackpotPayoutVal.textContent = formatCHF(effJackpot);
    }
  }

  private renderNonJackpotHero(
    title: string,
    heroAmount: number,
    metaLine: string,
    badgeText: string
  ): void {
    this.lastLuckLabel = badgeText;
    this.elVictoryLuckBadge.textContent = badgeText;
    this.elVictoryLuckBadge.className =
      'px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-mono font-bold text-slate-300';
    this.elVictoryTicketTitle.textContent = title;
    this.elJackpotPayoutVal.textContent = formatCHF(heroAmount);
    this.elVictoryDrawMeta.textContent = metaLine;

    const totalWon = this.store.getEffectiveTotalWon();
    const balance = totalWon - this.store.totalSpent;

    // Show best achieved EuroMillions tier badge inside ball row
    let bestEm = 99;
    for (let i = 0; i < 13; i++) {
      if (this.store.emHits[i] > 0) {
        bestEm = i;
        break;
      }
    }
    const bestText =
      bestEm < 99
        ? `Best Match: ${EM_TIERS[bestEm].main}+${EM_TIERS[bestEm].stars}★ (${EM_TIERS[bestEm].label})`
        : 'No Tier Matches';
    this.elVictoryBallsRow.innerHTML = `<span class="text-xs font-mono text-sky-300 font-bold">${bestText}</span>`;

    this.elVictoryDrawsLabel.textContent = t('totalDrawsLabel');
    this.elVictoryDrawsVal.textContent = formatInt(this.store.totalDraws);
    this.elVictoryTimeLabel.textContent = t('timePlayedLabel');
    this.elVictoryTimeVal.textContent = formatTimePlayed(
      this.store.getCalendarDrawsForTime()
    );
    this.elVictorySpent.textContent = formatExactCHF(this.store.totalSpent);
    this.elVictoryTotalWon.textContent = formatExactCHF(totalWon);
    this.elVictoryFinalNetLabel.textContent = t('victoryFinalNet');
    this.elVictoryNetBalance.textContent = `${balance >= 0 ? '+' : ''}${formatExactCHF(balance)}`;
    this.elVictoryNetBalance.className =
      balance >= 0
        ? 'font-extrabold text-emerald-300 truncate'
        : 'font-extrabold text-rose-400 truncate';
  }

  private animateCounter(targetPayout: number): void {
    if (this.payoutAnimRaf) cancelAnimationFrame(this.payoutAnimRaf);
    const start = performance.now();
    const duration = 560;
    const frame = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      this.elJackpotPayoutVal.textContent = formatCHF(targetPayout * eased);
      if (progress < 1) {
        this.payoutAnimRaf = requestAnimationFrame(frame);
      } else {
        this.elJackpotPayoutVal.textContent = formatCHF(targetPayout);
        this.payoutAnimRaf = null;
      }
    };
    this.payoutAnimRaf = requestAnimationFrame(frame);
  }

  private launchVictoryConfetti(): void {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    if (this.confettiRaf) cancelAnimationFrame(this.confettiRaf);
    const rect = this.elWinStagePanel.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.elConfettiCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.elConfettiCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
    const ctx = this.elConfettiCanvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const palette = ['#fbbf24', '#fde047', '#38bdf8', '#34d399', '#fb7185', '#ffffff'];
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.34;
    const particles = Array.from({ length: 68 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 68 + (Math.random() - 0.5) * 0.35;
      const speed = 2.2 + Math.random() * 5.2;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.8,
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
}
