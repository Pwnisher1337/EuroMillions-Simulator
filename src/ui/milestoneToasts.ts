import { type I18nKey, t } from '../i18n/locales';

interface TimelineMilestone {
  years: number;
  label: string;
  key: I18nKey;
  badgeColor: string;
}

const MILESTONES: readonly TimelineMilestone[] = [
  { years: 80,     label: '80 yrs',      key: 'ms80',     badgeColor: 'text-sky-300 border-sky-400/40 bg-sky-500/15' },
  { years: 735,    label: '735 yrs',     key: 'ms735',    badgeColor: 'text-rose-300 border-rose-400/40 bg-rose-500/15' },
  { years: 2000,   label: '2,000 yrs',   key: 'ms2000',   badgeColor: 'text-indigo-300 border-indigo-400/40 bg-indigo-500/15' },
  { years: 4500,   label: '4,500 yrs',   key: 'ms4500',   badgeColor: 'text-amber-300 border-amber-400/40 bg-amber-500/15' },
  { years: 11700,  label: '11,700 yrs',  key: 'ms11700',  badgeColor: 'text-cyan-300 border-cyan-400/40 bg-cyan-500/15' },
  { years: 300000, label: '300,000 yrs', key: 'ms300000', badgeColor: 'text-fuchsia-300 border-fuchsia-400/40 bg-fuchsia-500/15' },
];

export function getHistoricalEquivalent(years: number): string {
  if (years < 1) return t('histLessThanYear');
  if (years < 80) return t('histYears', { n: Math.round(years).toLocaleString('en-US') });
  if (years < 735) return t('histLifetime', { x: (years / 80).toFixed(1) });
  if (years < 2000) return t('histRutli', { x: (years / 735).toFixed(1) });
  if (years < 4500) return t('histRoman', { x: (years / 2000).toFixed(1) });
  if (years < 11700) return t('histPyramid', { x: (years / 4500).toFixed(1) });
  if (years < 300000) return t('histIceAge', { x: (years / 11700).toFixed(1) });
  return t('histHumans', { x: (years / 300000).toFixed(1) });
}

export class MilestoneToastFeed {
  private readonly container: HTMLElement;
  private triggeredMask = 0;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  reset(): void {
    this.triggeredMask = 0;
    this.container.innerHTML = '';
  }

  checkYears(years: number): void {
    for (let i = 0; i < MILESTONES.length; i++) {
      const bit = 1 << i;
      if ((this.triggeredMask & bit) === 0 && years >= MILESTONES[i].years) {
        this.triggeredMask |= bit;
        this.pushToast(MILESTONES[i]);
      }
    }
  }

  private pushToast(m: TimelineMilestone): void {
    const toast = document.createElement('div');
    toast.className =
      'pointer-events-auto toast-enter rounded-xl bg-navy-900/95 backdrop-blur-md border border-slate-700/90 shadow-2xl px-3.5 py-2.5 flex items-start gap-2.5 cursor-pointer';
    toast.innerHTML = `
      <span class="shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${m.badgeColor}">${m.label}</span>
      <span class="text-xs text-slate-200 leading-snug">${t(m.key)}</span>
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
