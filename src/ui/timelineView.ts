import { getLocale, t } from '../i18n/locales';
import {
  HUMAN_LIFETIME_YEARS,
  RECORDED_HISTORY_YEARS,
  TIMELINE_EVENTS,
  type TimelineEvent,
  type TimelineScaleMode,
  computeLinearPosition,
  computeLogPosition,
  computeTimelineSnapshot,
  formatPctSharp,
  formatStartDateText,
  formatYearsBadge,
  getHistoricalEquivalent,
  getLinearDomainMax,
  getLogDomainMax,
} from '../model/timeline';
import { formatInt } from './format';

export interface TimelineModalParams {
  draws: number;
  years: number;
  isSniperCalendar: boolean;
  ticketCount: number;
  isJackpot: boolean;
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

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

export class TimelineModalUI {
  private readonly elModal = document.getElementById('timelineModal')!;
  private readonly elTitle = document.getElementById('timelineModalTitle')!;
  private readonly elSubtitle = document.getElementById('timelineModalSubtitle')!;
  private readonly elCloseBtn = document.getElementById('timelineCloseBtn') as HTMLButtonElement;
  private readonly elFooterCloseBtn = document.getElementById('timelineFooterCloseBtn') as HTMLButtonElement;

  private readonly elKpiStartedLabel = document.getElementById('tlKpiStartedLabel')!;
  private readonly elKpiStartedVal = document.getElementById('tlKpiStartedVal')!;
  private readonly elKpiStartedSub = document.getElementById('tlKpiStartedSub')!;
  private readonly elKpiLifetimesLabel = document.getElementById('tlKpiLifetimesLabel')!;
  private readonly elKpiLifetimesVal = document.getElementById('tlKpiLifetimesVal')!;
  private readonly elKpiLifetimesSub = document.getElementById('tlKpiLifetimesSub')!;
  private readonly elKpiHistoryLabel = document.getElementById('tlKpiHistoryLabel')!;
  private readonly elKpiHistoryVal = document.getElementById('tlKpiHistoryVal')!;
  private readonly elKpiHistorySub = document.getElementById('tlKpiHistorySub')!;

  private readonly elScaleLinearBtn = document.getElementById('tlScaleLinearBtn') as HTMLButtonElement;
  private readonly elScaleLogBtn = document.getElementById('tlScaleLogBtn') as HTMLButtonElement;
  private readonly elScaleNote = document.getElementById('tlScaleNote')!;
  private readonly elChartWrap = document.getElementById('timelineChartWrap')!;
  private readonly elLedgerTitle = document.getElementById('tlLedgerTitle')!;
  private readonly elLedger = document.getElementById('timelineLedger')!;

  private openState = false;
  private scaleMode: TimelineScaleMode = 'linear';
  private activeParams: TimelineModalParams | null = null;
  private highlightedEventId: string | null = null;

  constructor() {
    this.elCloseBtn.addEventListener('click', () => this.close());
    this.elFooterCloseBtn.addEventListener('click', () => this.close());
    this.elModal.addEventListener('click', (e) => {
      if (e.target === this.elModal) this.close();
    });
    document.addEventListener('keydown', (e) => {
      if (this.openState && e.key === 'Escape') {
        this.close();
      }
    });

    this.elScaleLinearBtn.addEventListener('click', () => {
      if (this.scaleMode === 'linear') return;
      this.scaleMode = 'linear';
      this.render();
    });
    this.elScaleLogBtn.addEventListener('click', () => {
      if (this.scaleMode === 'log') return;
      this.scaleMode = 'log';
      this.render();
    });
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(params: TimelineModalParams): void {
    this.activeParams = params;
    this.scaleMode = 'linear';
    this.highlightedEventId = null;
    this.openState = true;
    this.render();
    this.elModal.classList.remove('hidden');
    this.elModal.classList.add('flex');

    requestAnimationFrame(() => {
      const marker = document.getElementById('tlYouStartedMarker');
      if (marker) {
        marker.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  close(): void {
    this.openState = false;
    this.elModal.classList.add('hidden');
    this.elModal.classList.remove('flex');
  }

  refreshLocale(): void {
    if (this.openState && this.activeParams) {
      this.render();
    }
  }

  private render(): void {
    if (!this.activeParams) return;
    const { draws, years, isSniperCalendar, isJackpot } = this.activeParams;
    const snap = computeTimelineSnapshot(years);

    this.elTitle.textContent = t('tlModalTitle');
    const baseSub = `${t('tlDrawsCount', { draws: formatInt(draws) })} • ${formatYearsBadge(snap.years)}`;
    this.elSubtitle.textContent = isSniperCalendar
      ? `${baseSub} ${t('tlSniperCalendarNote')}`
      : baseSub;
    this.elFooterCloseBtn.textContent = t('tlCloseBtn');

    // KPI 1: If You Started Backward
    this.elKpiStartedLabel.textContent = t('tlModalKpiStarted');
    this.elKpiStartedVal.textContent = formatStartDateText(snap.years);
    this.elKpiStartedSub.textContent = t('tlDrawsCount', { draws: formatInt(draws) });

    // KPI 2: Human Lifetimes
    this.elKpiLifetimesLabel.textContent = t('tlModalKpiLifetimes');
    this.elKpiLifetimesVal.textContent =
      snap.lifetimes >= 100
        ? `${formatInt(snap.lifetimes)}×`
        : `${snap.lifetimes.toFixed(1)}×`;
    this.elKpiLifetimesSub.textContent = t('tlModalKpiGenerations', {
      n: formatInt(snap.generations),
    });

    // KPI 3: Recorded History Share
    this.elKpiHistoryLabel.textContent = t('tlModalKpiHistoryShare');
    if (snap.years >= RECORDED_HISTORY_YEARS) {
      this.elKpiHistoryVal.textContent = t('tlModalKpiShareWait', {
        pct: formatPctSharp(snap.recordedHistoryPct),
      });
    } else {
      const shareOfHistory = (snap.years / RECORDED_HISTORY_YEARS) * 100;
      this.elKpiHistoryVal.textContent = t('tlModalKpiShareHistory', {
        pct: formatPctSharp(shareOfHistory),
      });
    }
    this.elKpiHistorySub.textContent = t('tlModalKpiHistorySub');

    // Scale toggle buttons
    this.elScaleLinearBtn.textContent = t('tlScaleLinear');
    this.elScaleLogBtn.textContent = t('tlScaleLog');
    const linearActive = this.scaleMode === 'linear';
    this.elScaleLinearBtn.className = linearActive
      ? 'px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer bg-amber-400/20 border-amber-400/60 text-amber-200'
      : 'px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-white';
    this.elScaleLogBtn.className = !linearActive
      ? 'px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer bg-sky-500/20 border-sky-400/60 text-sky-200'
      : 'px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-white';
    this.elScaleNote.textContent = linearActive
      ? t('tlModalLinearNote')
      : t('tlModalLogNote');

    this.renderSvgRuler(snap.years, snap.passedEvents);
    this.renderLedger(snap.years, draws, isJackpot, snap.passedEvents, snap.olderEvents);
  }

  private renderSvgRuler(
    years: number,
    passedEvents: TimelineEvent[]
  ): void {
    const W = 640;
    const x0 = 28;
    const x1 = 612;
    const barW = x1 - x0;
    const barY = 64;
    const barH = 12;
    const barCenterY = barY + barH / 2;

    const isLinear = this.scaleMode === 'linear';
    const domainMax = isLinear ? getLinearDomainMax(years) : getLogDomainMax(years);
    const posFn = isLinear ? computeLinearPosition : computeLogPosition;

    const startPos = posFn(years, domainMax);
    const startX = x0 + startPos * barW;
    const waitW = Math.max(4, x1 - startX);
    const waitRectX = Math.min(x1 - waitW, startX);

    const defs = `
      <defs>
        <linearGradient id="tlBarGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#f59e0b" />
          <stop offset="65%" stop-color="#fbbf24" />
          <stop offset="100%" stop-color="#38bdf8" />
        </linearGradient>
      </defs>
    `;

    let overlays = '';
    const dots: string[] = [];
    const labels: string[] = [];
    let clusterHintHtml = '';

    if (isLinear) {
      // Optional Recorded History / Lifetime sliver on right
      if (years > RECORDED_HISTORY_YEARS) {
        const histPos = computeLinearPosition(RECORDED_HISTORY_YEARS, domainMax);
        const histX = x0 + histPos * barW;
        const histW = Math.max(4, x1 - histX);
        const sliverLeft = x1 - histW;
        overlays += `<rect x="${sliverLeft.toFixed(1)}" y="${barY - 2}" width="${histW.toFixed(1)}" height="${barH + 4}" rx="2" fill="#22d3ee" />`;
        overlays += `<line x1="${(x1 - histW / 2).toFixed(1)}" y1="${barY - 3}" x2="${(x1 - histW / 2).toFixed(1)}" y2="${barY - 16}" stroke="#22d3ee" stroke-width="1.2" stroke-dasharray="2 2" />`;
        overlays += `<text x="${x1}" y="${barY - 20}" text-anchor="end" fill="#67e8f9" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700">${escapeHtml(t('tlRecordedHistoryLabel'))} (${escapeHtml(formatPctSharp((RECORDED_HISTORY_YEARS / domainMax) * 100))}%)</text>`;
      } else if (years > HUMAN_LIFETIME_YEARS) {
        const lifePos = computeLinearPosition(HUMAN_LIFETIME_YEARS, domainMax);
        const lifeX = x0 + lifePos * barW;
        const lifeW = Math.max(4, x1 - lifeX);
        const sliverLeft = x1 - lifeW;
        overlays += `<rect x="${sliverLeft.toFixed(1)}" y="${barY - 2}" width="${lifeW.toFixed(1)}" height="${barH + 4}" rx="2" fill="#38bdf8" />`;
        overlays += `<line x1="${(x1 - lifeW / 2).toFixed(1)}" y1="${barY - 3}" x2="${(x1 - lifeW / 2).toFixed(1)}" y2="${barY - 16}" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="2 2" />`;
        overlays += `<text x="${x1}" y="${barY - 20}" text-anchor="end" fill="#7dd3fc" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700">${escapeHtml(t('tlHumanLifetimeLabel'))}</text>`;
      }

      // Plot passed events along the linear bar with greedy collision filtering on labels
      const ordered = [...passedEvents].reverse(); // oldest (left) -> newest (right)
      let lastLabelX = -100;
      for (const ev of ordered) {
        const pos = computeLinearPosition(ev.yearsAgo, domainMax);
        const cx = x0 + pos * barW;
        const isHi = ev.id === this.highlightedEventId;
        const r = isHi ? 6.5 : 4.5;
        dots.push(
          `<circle class="tl-svg-dot cursor-pointer" data-event-id="${ev.id}" cx="${cx.toFixed(1)}" cy="${barCenterY}" r="${r}" fill="${ev.dotColor}" stroke="${isHi ? '#ffffff' : '#070b14'}" stroke-width="${isHi ? 2 : 1.5}"><title>${escapeHtml(ev.icon + ' ' + t(ev.titleKey) + ' (' + formatYearsBadge(ev.yearsAgo) + ')')}</title></circle>`
        );

        if (cx - lastLabelX >= 84 && cx > startX + 36 && cx < x1 - 44) {
          labels.push(
            `<line x1="${cx.toFixed(1)}" y1="${barCenterY + 6}" x2="${cx.toFixed(1)}" y2="${barY + barH + 15}" stroke="${ev.dotColor}" stroke-opacity="0.6" stroke-width="1" />`
          );
          labels.push(
            `<text x="${cx.toFixed(1)}" y="${barY + barH + 26}" text-anchor="middle" fill="#cbd5e1" font-size="9.5" font-family="JetBrains Mono, monospace">${escapeHtml(ev.icon + ' ' + formatYearsBadge(ev.yearsAgo))}</text>`
          );
          lastLabelX = cx;
        }
      }

      const packedEvents = passedEvents.filter(
        (ev) => 1 - computeLinearPosition(ev.yearsAgo, domainMax) <= 0.02
      );
      if (packedEvents.length >= 2) {
        const maxPackedYears = Math.max(...packedEvents.map((e) => e.yearsAgo));
        const clusterPct = formatPctSharp((maxPackedYears / domainMax) * 100);
        clusterHintHtml = `<div class="text-[11px] font-mono text-cyan-300/90 text-right">${escapeHtml(t('tlModalClusterHint', { n: packedEvents.length, pct: clusterPct }))}</div>`;
      }
    } else {
      // Log mode: plot all events within domainMax, alternating labels above/below without collision
      const visible = TIMELINE_EVENTS.filter((e) => e.yearsAgo <= domainMax).reverse();
      let lastTopX = -100;
      let lastBotX = -100;
      visible.forEach((ev, idx) => {
        const pos = computeLogPosition(ev.yearsAgo, domainMax);
        const cx = x0 + pos * barW;
        const isPassed = ev.yearsAgo <= years;
        const isHi = ev.id === this.highlightedEventId;
        const r = isHi ? 6.5 : isPassed ? 4.8 : 3.8;
        const opacity = isPassed ? 1 : 0.42;
        dots.push(
          `<circle class="tl-svg-dot cursor-pointer" data-event-id="${ev.id}" cx="${cx.toFixed(1)}" cy="${barCenterY}" r="${r}" fill="${ev.dotColor}" fill-opacity="${opacity}" stroke="${isHi ? '#ffffff' : '#070b14'}" stroke-width="${isHi ? 2 : 1.5}"><title>${escapeHtml(ev.icon + ' ' + t(ev.titleKey) + ' (' + formatYearsBadge(ev.yearsAgo) + ')')}</title></circle>`
        );

        const tryTop = idx % 2 === 0;
        const anchor =
          cx < x0 + 38 ? 'start' : cx > x1 - 38 ? 'end' : 'middle';
        if (tryTop && cx - lastTopX >= 74 && Math.abs(cx - startX) >= 38) {
          labels.push(
            `<line x1="${cx.toFixed(1)}" y1="${barCenterY - 6}" x2="${cx.toFixed(1)}" y2="${barY - 14}" stroke="${ev.dotColor}" stroke-opacity="${isPassed ? 0.7 : 0.35}" stroke-width="1" />`
          );
          labels.push(
            `<text x="${cx.toFixed(1)}" y="${barY - 18}" text-anchor="${anchor}" fill="${isPassed ? '#e2e8f0' : '#64748b'}" font-size="9.5" font-family="JetBrains Mono, monospace">${escapeHtml(ev.icon + ' ' + formatYearsBadge(ev.yearsAgo))}</text>`
          );
          lastTopX = cx;
        } else if (cx - lastBotX >= 74) {
          labels.push(
            `<line x1="${cx.toFixed(1)}" y1="${barCenterY + 6}" x2="${cx.toFixed(1)}" y2="${barY + barH + 15}" stroke="${ev.dotColor}" stroke-opacity="${isPassed ? 0.7 : 0.35}" stroke-width="1" />`
          );
          labels.push(
            `<text x="${cx.toFixed(1)}" y="${barY + barH + 26}" text-anchor="${anchor}" fill="${isPassed ? '#cbd5e1' : '#64748b'}" font-size="9.5" font-family="JetBrains Mono, monospace">${escapeHtml(ev.icon + ' ' + formatYearsBadge(ev.yearsAgo))}</text>`
          );
          lastBotX = cx;
        }
      });
    }

    // Ticket #1 pin
    const pinAnchor = startX < x0 + 55 ? 'start' : startX > x1 - 55 ? 'end' : 'middle';
    const ticketPin = `
      <line x1="${startX.toFixed(1)}" y1="${barY - 36}" x2="${startX.toFixed(1)}" y2="${barY + barH + 4}" stroke="#fbbf24" stroke-width="2" stroke-dasharray="3 2" />
      <circle cx="${startX.toFixed(1)}" cy="${barCenterY}" r="5.5" fill="#fbbf24" stroke="#070b14" stroke-width="1.8" />
      <text x="${startX.toFixed(1)}" y="${barY - 40}" text-anchor="${pinAnchor}" fill="#fde047" font-size="10.5" font-family="JetBrains Mono, monospace" font-weight="800">★ ${escapeHtml(t('tlTicket1Label'))} (${escapeHtml(formatYearsBadge(years))})</text>
    `;

    // Left / Right axis end labels
    const leftAxisLabel = isLinear
      ? formatStartDateText(years)
      : formatYearsBadge(domainMax);

    const axisEndLabels = `
      <text x="${x0}" y="118" text-anchor="start" fill="#94a3b8" font-size="10" font-family="JetBrains Mono, monospace">${escapeHtml(leftAxisLabel)}</text>
      <text x="${x1}" y="118" text-anchor="end" fill="#7dd3fc" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700">${escapeHtml(t('tlTodayLabel'))}</text>
    `;

    this.elChartWrap.innerHTML = `
      <svg class="w-full h-auto select-none" viewBox="0 0 ${W} 128" role="img" aria-label="${escapeHtml(t('tlHeading'))}">
        ${defs}
        <rect x="${x0}" y="${barY}" width="${barW}" height="${barH}" rx="6" fill="#0f172a" stroke="#334155" stroke-width="1" />
        <rect x="${waitRectX.toFixed(1)}" y="${barY}" width="${waitW.toFixed(1)}" height="${barH}" rx="6" fill="url(#tlBarGrad)" />
        ${overlays}
        ${labels.join('')}
        ${dots.join('')}
        ${ticketPin}
        ${axisEndLabels}
      </svg>
      ${clusterHintHtml}
    `;

    this.elChartWrap.querySelectorAll<SVGCircleElement>('.tl-svg-dot').forEach((circle) => {
      circle.addEventListener('click', () => {
        const id = circle.dataset.eventId;
        if (!id) return;
        this.highlightedEventId = id;
        this.render();
        const row = this.elLedger.querySelector<HTMLElement>(`[data-ledger-id="${id}"]`);
        if (row) {
          row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    });
  }

  private renderLedger(
    years: number,
    draws: number,
    isJackpot: boolean,
    passedEvents: TimelineEvent[],
    olderEvents: TimelineEvent[]
  ): void {
    this.elLedgerTitle.textContent = t('tlLedgerTitle');

    const olderCards = [...olderEvents]
      .reverse()
      .map((ev) => this.buildEventCard(ev, false))
      .join('');

    const startMarker = `
      <div id="tlYouStartedMarker" class="rounded-xl bg-amber-500/20 border-2 border-amber-400/80 px-3.5 py-2.5 shadow-lg shadow-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
        <div class="flex items-center gap-2">
          <span class="text-base">🎟️</span>
          <div>
            <div class="text-xs font-black tracking-wide text-amber-300 uppercase">${escapeHtml(t('tlLedgerYouStarted'))}</div>
            <div class="text-[11px] font-mono text-amber-100/90">${escapeHtml(formatStartDateText(years))}</div>
          </div>
        </div>
        <span class="text-[11px] font-mono font-bold text-amber-200">${escapeHtml(t('tlLedgerStartMeta', { years: formatInt(years), draws: formatInt(draws) }))}</span>
      </div>
    `;

    const passedCards = [...passedEvents]
      .reverse()
      .map((ev) => this.buildEventCard(ev, true))
      .join('');

    const todayCard = isJackpot
      ? `
        <div class="rounded-xl bg-sky-500/15 border border-sky-400/50 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-base">🏆</span>
            <span class="text-xs font-extrabold text-sky-200">${escapeHtml(t('tlLedgerTodayTitle'))}</span>
          </div>
          <span class="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/50 text-[10px] font-mono font-extrabold text-amber-200">5+2★</span>
        </div>
      `
      : `
        <div class="rounded-xl bg-navy-950/90 border border-slate-700/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-base">⏳</span>
            <span class="text-xs font-extrabold text-slate-200">${escapeHtml(t('tlLedgerTodayHunting'))}</span>
          </div>
          <span class="px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-700/80 text-[10px] font-mono font-bold text-slate-300">5+2★</span>
        </div>
      `;

    this.elLedger.innerHTML = `${olderCards}${startMarker}${passedCards}${todayCard}`;
  }

  private buildEventCard(ev: TimelineEvent, passed: boolean): string {
    const isHi = ev.id === this.highlightedEventId;
    const baseCls = passed
      ? 'rounded-xl bg-navy-950/85 border border-slate-700/90 px-3 py-2.5 flex items-start justify-between gap-2.5 transition'
      : 'rounded-xl bg-navy-950/45 border border-slate-800/70 px-3 py-2 flex items-start justify-between gap-2.5 opacity-55 transition';
    const hiRing = isHi ? ' ring-2 ring-amber-400/80 border-amber-400/70' : '';
    const statusBadge = passed
      ? `<span class="shrink-0 text-[10px] font-mono font-bold text-emerald-300">✓ ${escapeHtml(t('tlLedgerPassedTag'))}</span>`
      : `<span class="shrink-0 text-[10px] font-mono text-slate-500">${escapeHtml(t('tlLedgerOlderTag'))}</span>`;

    return `
      <div data-ledger-id="${ev.id}" class="${baseCls}${hiRing}">
        <div class="flex items-start gap-2.5 min-w-0">
          <span class="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${ev.badgeColor}">${ev.icon} ${escapeHtml(formatYearsBadge(ev.yearsAgo))}</span>
          <div class="min-w-0">
            <div class="text-xs font-bold text-white leading-snug">${escapeHtml(t(ev.titleKey))}</div>
            <div class="text-[11px] text-slate-400 leading-snug mt-0.5">${escapeHtml(t(ev.descKey))}</div>
          </div>
        </div>
        ${statusBadge}
      </div>
    `;
  }
}
