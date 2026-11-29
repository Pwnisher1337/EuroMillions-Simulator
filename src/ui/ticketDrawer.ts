import { t } from '../i18n/locales';
import { EM_TIERS, SC_TIERS } from '../model/tiers';
import { EM_MEAN, SC_MEAN } from '../model/payouts';
import type { SimStore } from '../store';
import { formatCHF, formatInt } from './format';

export class TicketDrawerUI {
  private readonly store: SimStore;
  private readonly elGrid = document.getElementById('ticketsGrid')!;
  private readonly elSectionSub = document.getElementById('ticketsSectionSubText')!;
  private readonly elRandomEachBadge = document.getElementById('randomEachDrawBadge')!;
  private readonly elClearCustomBtn = document.getElementById('clearCustomBtn') as HTMLButtonElement;
  private readonly elSortBtn = document.getElementById('sortTicketsBtn') as HTMLButtonElement;
  private readonly elDrawerModeBtn = document.getElementById('drawerModeBtn') as HTMLButtonElement;
  private readonly elReturnRateBadge = document.getElementById('returnRateBadge')!;
  private readonly elSimpleExpandBtn = document.getElementById('simpleTicketsExpandBtn') as HTMLButtonElement;

  private mobileGridExpanded = false;
  private simpleTicketsExpanded = false;
  private uiMode: 'simple' | 'advanced' = 'simple';

  constructor(
    store: SimStore,
    onEditTicket: (slotIdx: number) => void,
    onClearCustom: () => void,
    onToggleSort: () => void
  ) {
    this.store = store;

    this.elGrid.addEventListener('click', (e) => {
      if (this.store.isRunning) return;
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-ticket-idx]');
      if (!card) return;
      onEditTicket(parseInt(card.dataset.ticketIdx || '0', 10));
    });

    this.elClearCustomBtn.addEventListener('click', onClearCustom);
    this.elSortBtn.addEventListener('click', onToggleSort);

    this.elDrawerModeBtn.addEventListener('click', () => {
      this.mobileGridExpanded = !this.mobileGridExpanded;
      this.applyContainerLayoutClass();
      this.render();
    });

    this.elSimpleExpandBtn.addEventListener('click', () => {
      this.simpleTicketsExpanded = !this.simpleTicketsExpanded;
      this.render();
    });

    this.applyContainerLayoutClass();
  }

  setUiMode(mode: 'simple' | 'advanced'): void {
    this.uiMode = mode;
    this.applyContainerLayoutClass();
    this.render();
  }

  private applyContainerLayoutClass(): void {
    if (this.uiMode === 'simple') {
      this.elGrid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
      return;
    }
    if (this.mobileGridExpanded) {
      this.elGrid.className =
        'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3';
      this.elDrawerModeBtn.textContent = t('drawerCarouselBtn');
    } else {
      this.elGrid.className =
        'flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
      this.elDrawerModeBtn.textContent = t('drawerGridBtn');
    }
  }

  private formatTicketBestHit(slotIdx: number): string {
    const emT = this.store.tkBestEmTier[slotIdx];
    const scT = this.store.tkBestScTier[slotIdx];
    if (emT >= 99 && scT >= 99) return '—';
    if (emT < 99 && scT < 99) {
      if (SC_MEAN[scT] > EM_MEAN[emT]) {
        return `${SC_TIERS[scT].main} (2nd)`;
      }
      return `${EM_TIERS[emT].main}+${EM_TIERS[emT].stars}★`;
    }
    if (emT < 99) return `${EM_TIERS[emT].main}+${EM_TIERS[emT].stars}★`;
    return `${SC_TIERS[scT].main} (2nd)`;
  }

  render(): void {
    const isSimple = this.uiMode === 'simple';
    const anyCustom = this.store.tickets.some((tk) => tk.isCustom);
    this.elRandomEachBadge.textContent = t('randomEachDrawBadge');
    this.elRandomEachBadge.classList.toggle('hidden', !this.store.randomEachDraw);
    this.elSectionSub.textContent = this.store.randomEachDraw
      ? t('ticketsSubRandomEach')
      : t('ticketsSectionSub');
    this.elClearCustomBtn.classList.toggle('hidden', !anyCustom || this.store.randomEachDraw);
    this.elSortBtn.classList.toggle('hidden', isSimple);
    this.elReturnRateBadge.classList.toggle('hidden', isSimple);
    this.elDrawerModeBtn.classList.toggle('hidden', isSimple);

    const byRoi = this.store.ticketSortMode === 'roi';
    this.elSortBtn.textContent = byRoi ? t('sortBestRoiBtn') : t('sortTicketBtn');
    this.elSortBtn.className = byRoi
      ? 'text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 transition cursor-pointer'
      : 'text-xs font-semibold px-2.5 py-1 rounded-lg bg-navy-950 hover:bg-navy-800 border border-slate-800 text-slate-300 transition cursor-pointer';

    const totalWon = this.store.getEffectiveTotalWon();
    const roiAll =
      this.store.totalSpent > 0 ? (totalWon / this.store.totalSpent) * 100 : 0;
    this.elReturnRateBadge.textContent = `ROI: ${roiAll.toFixed(1)}%`;

    const dMainLo = this.store.hasLatestDraw ? this.store.latestDraw.mainLo : 0;
    const dMainHi = this.store.hasLatestDraw ? this.store.latestDraw.mainHi : 0;
    const dStar = this.store.hasLatestDraw ? this.store.latestDraw.starMask : 0;
    const dScLo = this.store.hasLatestDraw ? this.store.latestDraw.scLo : 0;
    const dScHi = this.store.hasLatestDraw ? this.store.latestDraw.scHi : 0;
    const canEdit = !this.store.isRunning;
    const count = this.store.tickets.length;
    const hasStats = this.store.totalDraws > 0;
    const jackpotHit = this.store.completionReason === 'jackpot';

    const wonArr = new Float64Array(count);
    const rois = new Float64Array(count);
    const order: number[] = new Array(count);
    for (let i = 0; i < count; i++) {
      wonArr[i] = this.store.getEffectiveTicketWon(i);
      rois[i] = this.store.tkSpent[i] > 0 ? (wonArr[i] / this.store.tkSpent[i]) * 100 : 0;
      order[i] = i;
    }

    const ranked = order.slice().sort((a, b) => {
      if (rois[b] !== rois[a]) return rois[b] - rois[a];
      if (wonArr[b] !== wonArr[a]) return wonArr[b] - wonArr[a];
      if (this.store.tkHits[b] !== this.store.tkHits[a]) {
        return this.store.tkHits[b] - this.store.tkHits[a];
      }
      return a - b;
    });

    const rankOf = new Uint8Array(count);
    for (let r = 0; r < count; r++) rankOf[ranked[r]] = r;

    const bestIdx = count > 0 ? ranked[0] : -1;
    const worstIdx =
      count >= 3 && hasStats && rois[ranked[count - 1]] < rois[bestIdx]
        ? ranked[count - 1]
        : -1;

    let refBarRoi = 0;
    for (let i = 0; i < count; i++) {
      if (rois[i] < 100 && rois[i] > refBarRoi) refBarRoi = rois[i];
    }
    if (refBarRoi <= 0) {
      refBarRoi = bestIdx >= 0 ? Math.max(1, rois[bestIdx]) : 100;
    }

    const displayOrder = !isSimple && byRoi && hasStats ? ranked : order;
    const mobileWidthClass =
      isSimple || this.mobileGridExpanded
        ? ''
        : 'min-w-[275px] sm:min-w-0 snap-start';

    const effectiveExpanded = jackpotHit || this.simpleTicketsExpanded;
    const visibleCount = isSimple && count > 4 && !effectiveExpanded ? 4 : count;
    const showExpandBtn = isSimple && count > 4 && !jackpotHit;
    this.elSimpleExpandBtn.classList.toggle('hidden', !showExpandBtn);
    if (showExpandBtn) {
      this.elSimpleExpandBtn.textContent = this.simpleTicketsExpanded
        ? t('ticketShowLessBtn')
        : t('ticketShowAllBtn', { n: count });
    }

    const wonPrefix = t('ticketWonPrefix');
    const customBadgeLabel = t('ticketCustomBadge');
    const editLabel = t('ticketEditBtn');
    const bestPrefix = t('ticketBestPrefix');

    let html = '';
    for (let pos = 0; pos < visibleCount; pos++) {
      const i = displayOrder[pos];
      const tk = this.store.tickets[i];
      const wonVal = wonArr[i];
      const isWinner = jackpotHit && i === this.store.winningTicketIndex;
      const rank = rankOf[i];
      const isBest = !isSimple && hasStats && count >= 2 && rank === 0 && wonVal > 0;
      const isColdest = !isSimple && hasStats && i === worstIdx;
      const roi = rois[i];
      const crowd = this.store.tkFullCrowd[i];

      const baseCard = isWinner
        ? 'bg-amber-500/15 border-amber-400 shadow-lg shadow-amber-500/20'
        : isBest
          ? 'bg-emerald-950/20 border-emerald-500/45 hover:border-emerald-400/80'
          : tk.isCustom
            ? 'bg-indigo-950/25 border-indigo-500/40 hover:border-indigo-400/80'
            : 'bg-navy-950/70 border-slate-800/90 hover:border-slate-700';

      let mCount = 0;
      let sCount = 0;
      let scCount = 0;
      const mainBallsHtml = tk.main
        .map((num) => {
          const idx = num - 1;
          const bit = idx < 25 ? 1 << idx : 1 << (idx - 25);
          const matchEM = idx < 25 ? (dMainLo & bit) !== 0 : (dMainHi & bit) !== 0;
          const matchSC = idx < 25 ? (dScLo & bit) !== 0 : (dScHi & bit) !== 0;
          if (matchEM) mCount++;
          if (matchSC) scCount++;
          const bg = matchEM
            ? 'bg-blue-500 text-white border-blue-300 shadow-sm shadow-blue-500/50'
            : 'bg-slate-800/90 text-slate-200 border-slate-700';
          const ring = matchSC
            ? 'ring-2 ring-rose-500 ring-offset-1 ring-offset-navy-950'
            : '';
          return `<span class="w-7 h-7 rounded-full border text-xs font-bold font-mono flex items-center justify-center ${bg} ${ring}">${num}</span>`;
        })
        .join('');

      const starBallsHtml = tk.stars
        .map((st) => {
          const matchSt = (dStar & (1 << (st - 1))) !== 0;
          if (matchSt) sCount++;
          const bg = matchSt
            ? 'bg-amber-400 text-navy-950 border-amber-200 shadow-sm shadow-amber-400/50'
            : 'bg-amber-500/15 text-amber-300 border-amber-500/35';
          return `<span class="w-7 h-7 rounded-lg border text-xs font-extrabold font-mono flex items-center justify-center ${bg}">★${st}</span>`;
        })
        .join('');

      let rankBadge = '';
      if (isWinner) {
        rankBadge =
          '<span class="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-[9px] font-extrabold uppercase tracking-wider text-amber-300">★ Jackpot</span>';
      } else if (!isSimple && isBest) {
        rankBadge =
          '<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-[9px] font-extrabold uppercase tracking-wider text-emerald-300">#1 Best</span>';
      } else if (!isSimple && isColdest) {
        rankBadge = `<span class="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-[9px] font-bold uppercase tracking-wider text-slate-400">#${rank + 1} Cold</span>`;
      } else if (!isSimple && hasStats && count >= 2) {
        rankBadge = `<span class="px-1.5 py-0.5 rounded bg-navy-900 border border-slate-800 text-[9px] font-mono font-bold text-slate-400">#${rank + 1}</span>`;
      }

      let simpleLatestMatchBadges = '';
      if (isSimple && this.store.hasLatestDraw && !this.store.isRunning) {
        if (!isWinner && (mCount >= 2 || (mCount === 1 && sCount === 2))) {
          simpleLatestMatchBadges += `<span class="px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-400/45 text-[9px] font-extrabold font-mono text-blue-200">${mCount}+${sCount}★</span>`;
        }
        if (scCount >= 3) {
          simpleLatestMatchBadges += `<span class="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/45 text-[9px] font-extrabold font-mono text-rose-200">2nd ${scCount}/5</span>`;
        }
      }

      let crowdPill = '';
      if (!isSimple && tk.isCustom && crowd >= 1.45) {
        crowdPill = `<span class="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[9px] font-mono font-bold text-rose-300">${crowd.toFixed(1)}× Split</span>`;
      } else if (!isSimple && tk.isCustom && crowd <= 0.85) {
        crowdPill = `<span class="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-[9px] font-mono font-bold text-sky-300">${crowd.toFixed(2)}× Solo</span>`;
      }

      const barWidth =
        !hasStats || wonVal <= 0
          ? 0
          : roi >= 100
            ? 100
            : Math.min(100, Math.max(4, (roi / refBarRoi) * 100));
      const barColor = isWinner
        ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
        : isBest || roi >= 100
          ? 'bg-gradient-to-r from-emerald-500 to-teal-300'
          : isColdest
            ? 'bg-slate-600'
            : 'bg-gradient-to-r from-blue-600 to-sky-400';

      const roiTextCls =
        roi >= 100
          ? 'text-emerald-300'
          : isBest
            ? 'text-emerald-400'
            : isColdest
              ? 'text-rose-300/90'
              : 'text-slate-300';

      const hitsCount = this.store.tkHits[i];
      const winWord = hitsCount === 1 ? t('ticketWinSingular') : t('ticketWinPlural');
      const bestHitStr = this.formatTicketBestHit(i);

      const statsHtml = isSimple
        ? hasStats
          ? `<div class="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 font-mono text-[11px]">
              <span class="text-slate-400">${wonPrefix} <strong class="text-emerald-400">${formatCHF(wonVal)}</strong></span>
              <span class="text-slate-500 truncate">${formatInt(hitsCount)} ${winWord} • ${bestPrefix} <strong class="text-slate-300">${bestHitStr}</strong></span>
            </div>`
          : ''
        : `<div class="mt-2.5 pt-2 border-t border-slate-800/80 space-y-1.5 font-mono text-[11px]">
            <div class="flex items-center justify-between gap-2">
              <span class="text-slate-400">${wonPrefix} <strong class="text-emerald-400">${formatCHF(wonVal)}</strong></span>
              <span class="text-slate-500">ROI <strong class="${roiTextCls}">${roi.toFixed(1)}%</strong></span>
            </div>
            <div class="h-1 w-full rounded-full bg-navy-900 overflow-hidden">
              <div class="h-full rounded-full ${barColor}" style="width:${barWidth.toFixed(1)}%"></div>
            </div>
            <div class="flex items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>${formatInt(hitsCount)} ${winWord}</span>
              <span>${bestPrefix} <strong class="text-slate-300">${bestHitStr}</strong></span>
            </div>
          </div>`;

      html += `
        <div data-ticket-idx="${i}" class="rounded-xl border p-3 transition ${mobileWidthClass} ${baseCard} ${canEdit ? 'cursor-pointer group' : ''}">
          <div class="flex items-center justify-between mb-2 gap-1">
            <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
              <span class="text-[11px] font-bold uppercase tracking-wider ${isWinner ? 'text-amber-300' : isBest ? 'text-emerald-300' : 'text-slate-300'}">${t('ticketCardTitle', { n: i + 1 })}</span>
              ${tk.isCustom ? `<span class="px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/35 text-[9px] font-bold uppercase tracking-wider text-indigo-300">${customBadgeLabel}</span>` : ''}
              ${crowdPill}
              ${rankBadge}
              ${simpleLatestMatchBadges}
            </div>
            ${canEdit ? `<span class="text-[10px] font-semibold text-slate-500 group-hover:text-blue-400 transition shrink-0">${editLabel}</span>` : ''}
          </div>
          <div class="flex items-center justify-between gap-1">
            <div class="flex items-center gap-1">
              ${mainBallsHtml}
            </div>
            <div class="flex items-center gap-1 pl-1 border-l border-slate-800">
              ${starBallsHtml}
            </div>
          </div>
          ${statsHtml}
        </div>
      `;
    }

    this.elGrid.innerHTML = html;
  }
}
