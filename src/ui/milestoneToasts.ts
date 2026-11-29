import { t } from '../i18n/locales';
import {
  TIMELINE_EVENTS,
  type TimelineEvent,
  formatYearsBadge,
  getHistoricalEquivalent,
} from '../model/timeline';

export { getHistoricalEquivalent };

const TOAST_MILESTONES: readonly TimelineEvent[] = TIMELINE_EVENTS.filter((e) => e.toast);

export class MilestoneToastFeed {
  private readonly container: HTMLElement;
  private triggered = new Set<string>();

  constructor(container: HTMLElement) {
    this.container = container;
  }

  reset(): void {
    this.triggered.clear();
    this.container.innerHTML = '';
  }

  checkYears(years: number): void {
    for (const m of TOAST_MILESTONES) {
      if (!this.triggered.has(m.id) && years >= m.yearsAgo) {
        this.triggered.add(m.id);
        this.pushToast(m);
      }
    }
  }

  private pushToast(m: TimelineEvent): void {
    const toast = document.createElement('div');
    toast.className =
      'pointer-events-auto toast-enter rounded-xl bg-navy-900/95 backdrop-blur-md border border-slate-700/90 shadow-2xl px-3.5 py-2.5 flex items-start gap-2.5 cursor-pointer';
    toast.innerHTML = `
      <span class="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${m.badgeColor}">${m.icon} ${formatYearsBadge(m.yearsAgo)}</span>
      <span class="text-xs text-slate-200 leading-snug">${t(m.descKey)}</span>
    `;
    const remove = () => {
      toast.remove();
    };
    toast.addEventListener('click', remove);
    this.container.appendChild(toast);

    // Keep stack tidy
    while (this.container.children.length > 3) {
      this.container.firstElementChild?.remove();
    }

    setTimeout(remove, 6200);
  }
}
