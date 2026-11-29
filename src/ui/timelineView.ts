import { getLocale, t } from '../i18n/locales';
import {
  HUMAN_LIFETIME_YEARS,
  RECORDED_HISTORY_YEARS,
  TIMELINE_EVENTS,
  computeLinearPosition,
  computeTimelineSnapshot,
  formatPctSharp,
  formatStartDateText,
  formatYearsBadge,
  getHistoricalEquivalent,
  getLinearDomainMax,
} from '../model/timeline';
import { formatInt } from './format';

export class CompactTimelineCard {
  private readonly elIcon: HTMLElement;
  private readonly elEq: HTMLElement;
  private readonly elEras: HTMLElement;
  private readonly elMsBadge: HTMLElement;
  private readonly elMsText: HTMLElement;
  private readonly elWaitBar: HTMLElement;
  private readonly elTicks: HTMLElement;
  private readonly elSliver: HTMLElement;
  private readonly elStartLabel: HTMLElement;
  private readonly elSliverBadge: HTMLElement;
  private readonly elTodayLabel: HTMLElement;
  private readonly elShock: HTMLElement;
  private readonly elExploreBtn: HTMLButtonElement;
  private readonly elExploreLabel: HTMLElement;
  private readonly elExplorePill: HTMLElement;

  private lastRenderKey = '';
  private lastYears = 0;
  private lastIsJackpot = false;
  private lastMilestoneId: string | null = null;
  private popTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(container: HTMLElement, onExplore: () => void) {
    container.innerHTML = `
      <div class="rounded-xl bg-navy-950/85 border border-amber-400/25 p-2.5 sm:p-3 space-y-2 text-left">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0">
            <span data-tl-icon class="text-sm shrink-0">⏳</span>
            <span data-tl-eq class="text-xs font-bold text-slate-200 truncate"></span>
          </div>
          <span data-tl-eras class="shrink-0 px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/30 text-[10px] font-mono font-bold text-amber-200"></span>
        </div>

        <div class="min-h-[38px] rounded-lg bg-navy-900/90 border border-slate-800/90 px-2.5 py-1.5 flex items-start gap-2">
          <span data-tl-ms-badge class="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold text-slate-300 border-slate-700 bg-navy-950/90"></span>
          <span data-tl-ms-text class="text-[11px] text-slate-400 leading-snug"></span>
        </div>

        <div class="space-y-1">
          <div class="relative h-2.5 w-full rounded-full bg-navy-900 border border-slate-700/80 overflow-hidden">
            <div data-tl-wait-bar class="absolute inset-y-0 rounded-full bg-gradient-to-r from-amber-500/85 via-amber-400 to-sky-400 transition-[left,width] duration-100" style="left:100%;width:0%"></div>
            <div data-tl-ticks class="pointer-events-none absolute inset-0"></div>
            <div data-tl-sliver class="hidden absolute inset-y-0 right-0"></div>
          </div>
          <div class="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
            <span data-tl-start-label class="truncate text-amber-200/90"></span>
            <span data-tl-sliver-badge class="hidden text-[10px] font-mono font-semibold truncate"></span>
            <span data-tl-today-label class="shrink-0 text-sky-300 font-semibold"></span>
          </div>
        </div>

        <p data-tl-shock class="text-[11px] text-slate-300 leading-snug min-h-[1rem]"></p>

        <button type="button" data-tl-explore-btn="true" class="w-full py-1.5 px-3 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 text-xs font-bold transition cursor-pointer flex items-center justify-between gap-2">
          <span data-tl-explore-label></span>
          <span data-tl-explore-pill class="font-mono text-[11px] text-amber-300/90"></span>
        </button>
      </div>
    `;

    this.elIcon = container.querySelector('[data-tl-icon]')!;
    this.elEq = container.querySelector('[data-tl-eq]')!;
    this.elEras = container.querySelector('[data-tl-eras]')!;
    this.elMsBadge = container.querySelector('[data-tl-ms-badge]')!;
    this.elMsText = container.querySelector('[data-tl-ms-text]')!;
    this.elWaitBar = container.querySelector('[data-tl-wait-bar]')!;
    this.elTicks = container.querySelector('[data-tl-ticks]')!;
    this.elSliver = container.querySelector('[data-tl-sliver]')!;
    this.elStartLabel = container.querySelector('[data-tl-start-label]')!;
    this.elSliverBadge = container.querySelector('[data-tl-sliver-badge]')!;
    this.elTodayLabel = container.querySelector('[data-tl-today-label]')!;
    this.elShock = container.querySelector('[data-tl-shock]')!;
    this.elExploreBtn = container.querySelector('[data-tl-explore-btn="true"]')!;
    this.elExploreLabel = container.querySelector('[data-tl-explore-label]')!;
    this.elExplorePill = container.querySelector('[data-tl-explore-pill]')!;

    this.elExploreBtn.addEventListener('click', onExplore);
    this.update(0, false);
  }

  refreshLocale(): void {
    this.lastRenderKey = '';
    this.update(this.lastYears, this.lastIsJackpot);
  }

  update(years: number, isJackpot: boolean): void {
    const safeYears = Number.isFinite(years) ? Math.max(0, years) : 0;
    const renderKey = `${safeYears}:${isJackpot}:${getLocale()}`;
    if (renderKey === this.lastRenderKey) return;

    const prevYears = this.lastYears;
    const prevMilestoneId = this.lastMilestoneId;
    this.lastRenderKey = renderKey;
    this.lastYears = safeYears;
    this.lastIsJackpot = isJackpot;

    const snap = computeTimelineSnapshot(safeYears);
    const domainMax = getLinearDomainMax(snap.years);

    // Row 1: Header
    if (snap.years > 0) {
      this.elIcon.textContent = snap.latestPassed ? snap.latestPassed.icon : '⏳';
      this.elEq.textContent = getHistoricalEquivalent(snap.years);
      this.elEq.className = 'text-xs font-bold text-amber-200 truncate';
    } else {
      this.elIcon.textContent = '⏳';
      this.elEq.textContent = t('tlHeading');
      this.elEq.className = 'text-xs font-bold text-slate-200 truncate';
    }
    this.elEras.textContent = t('tlErasPassed', {
      passed: snap.passedEvents.length,
      total: TIMELINE_EVENTS.length,
    });

    // Row 2: Live Milestone Callout
    if (snap.latestPassed !== null) {
      const ev = snap.latestPassed;
      this.lastMilestoneId = ev.id;
      this.elMsBadge.className = `shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold ${ev.badgeColor}`;
      this.elMsBadge.textContent = `${ev.icon} ${formatYearsBadge(ev.yearsAgo)}`;
      this.elMsText.className = 'text-[11px] text-slate-200 leading-snug';
      this.elMsText.textContent = t(ev.descKey);

      if (prevMilestoneId !== ev.id && snap.years > prevYears) {
        if (this.popTimer) clearTimeout(this.popTimer);
        this.elMsBadge.classList.remove('milestone-pop');
        void this.elMsBadge.offsetWidth;
        this.elMsBadge.classList.add('milestone-pop');
        this.popTimer = setTimeout(() => {
          this.elMsBadge.classList.remove('milestone-pop');
          this.popTimer = null;
        }, 360);
      }
    } else {
      this.lastMilestoneId = null;
      this.elMsBadge.className =
        'shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold text-slate-300 border-slate-700 bg-navy-950/90';
      if (snap.years > 0 && snap.nextEvent) {
        this.elMsBadge.textContent = `⏳ ${formatYearsBadge(snap.years)}`;
        this.elMsText.className = 'text-[11px] text-slate-300 leading-snug';
        this.elMsText.textContent = t('tlNextMilestoneHint', {
          title: t(snap.nextEvent.titleKey),
          years: formatYearsBadge(snap.nextEvent.yearsAgo),
        });
      } else {
        this.elMsBadge.textContent = '⏳ 0 yrs';
        this.elMsText.className = 'text-[11px] text-slate-400 leading-snug';
        this.elMsText.textContent = t('tlStandbyCallout');
      }
    }

    // Row 3: True-Scale Bar + Axis Labels
    if (snap.years <= 0) {
      this.elWaitBar.style.left = '100%';
      this.elWaitBar.style.width = '0%';
      this.elTicks.innerHTML = '';
    } else {
      const startPct = computeLinearPosition(snap.years, domainMax) * 100;
      const waitWidthPct = Math.max(0.5, 100 - startPct);
      this.elWaitBar.style.left = `${startPct.toFixed(3)}%`;
      this.elWaitBar.style.width = `${waitWidthPct.toFixed(3)}%`;

      const ticks: string[] = [];
      let lastTickPct = -100;
      for (const ev of snap.passedEvents) {
        const posPct = computeLinearPosition(ev.yearsAgo, domainMax) * 100;
        if (posPct >= 2 && posPct <= 97 && posPct - lastTickPct >= 7) {
          ticks.push(
            `<span class="absolute inset-y-0 w-px bg-white/40" style="left:${posPct.toFixed(2)}%"></span>`
          );
          lastTickPct = posPct;
        }
      }
      this.elTicks.innerHTML = ticks.join('');
    }

    if (snap.years > RECORDED_HISTORY_YEARS) {
      const pctStr = formatPctSharp(snap.recordedHistoryPct);
      this.elSliver.className =
        'absolute inset-y-0 right-0 bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.85)]';
      this.elSliver.style.width = `max(3px, ${snap.recordedHistoryPct.toFixed(4)}%)`;
      this.elSliver.title = t('tlRecordedHistoryLabel');

      this.elSliverBadge.className =
        'text-[10px] font-mono font-semibold text-cyan-300 truncate';
      this.elSliverBadge.textContent = t('tlCompactHistoryBadge', { pct: pctStr });
    } else if (snap.years > HUMAN_LIFETIME_YEARS) {
      const pctStr = formatPctSharp(snap.humanLifetimePct);
      this.elSliver.className =
        'absolute inset-y-0 right-0 bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.85)]';
      this.elSliver.style.width = `max(3px, ${snap.humanLifetimePct.toFixed(4)}%)`;
      this.elSliver.title = t('tlHumanLifetimeLabel');

      this.elSliverBadge.className =
        'text-[10px] font-mono font-semibold text-sky-300 truncate';
      this.elSliverBadge.textContent = t('tlCompactLifetimeBadge', { pct: pctStr });
    } else {
      this.elSliver.className = 'hidden';
      this.elSliverBadge.className = 'hidden';
    }

    this.elStartLabel.textContent =
      snap.years > 0 ? formatStartDateText(snap.years) : t('tlTicket1Label');
    this.elTodayLabel.textContent = t('tlTodayLabel');

    // Row 4: Scale-Shock Caption + Explore Button
    if (snap.years >= RECORDED_HISTORY_YEARS) {
      this.elShock.textContent = t('tlShockRecordedHistory', {
        pct: formatPctSharp(snap.recordedHistoryPct),
      });
    } else if (snap.years >= HUMAN_LIFETIME_YEARS) {
      this.elShock.textContent = t('tlShockLifetimes', {
        x:
          snap.lifetimes >= 10
            ? formatInt(snap.lifetimes)
            : snap.lifetimes.toFixed(1),
      });
    } else if (isJackpot) {
      this.elShock.textContent = t('tlShockLucky');
    } else if (snap.years === 0 && snap.nextEvent) {
      this.elShock.textContent = t('tlNextMilestoneHint', {
        title: t(snap.nextEvent.titleKey),
        years: formatYearsBadge(snap.nextEvent.yearsAgo),
      });
    } else if (snap.latestPassed !== null && snap.nextEvent) {
      this.elShock.textContent = t('tlNextMilestoneHint', {
        title: t(snap.nextEvent.titleKey),
        years: formatYearsBadge(snap.nextEvent.yearsAgo),
      });
    } else {
      this.elShock.textContent = t('tlShockLifetimes', {
        x: snap.lifetimes.toFixed(1),
      });
    }

    const lifetimesPill =
      snap.lifetimes >= 100
        ? `${formatInt(snap.lifetimes)}×`
        : `${snap.lifetimes.toFixed(1)}×`;
    this.elExploreLabel.textContent = t('tlExploreBtn');
    this.elExplorePill.textContent = `${lifetimesPill} ⏳`;
  }
}
