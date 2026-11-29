import { type I18nKey, t } from '../i18n/locales';

export type TimelineEra =
  | 'modern'
  | 'history'
  | 'ancient'
  | 'prehistory'
  | 'evolution'
  | 'deepTime';

export type TimelineScaleMode = 'linear' | 'log';

export interface TimelineEvent {
  id: string;
  yearsAgo: number;
  era: TimelineEra;
  icon: string;
  badgeColor: string;
  dotColor: string;
  titleKey: I18nKey;
  descKey: I18nKey;
  toast?: boolean;
}

export interface TimelineSnapshot {
  years: number;
  lifetimes: number;
  generations: number;
  recordedHistoryPct: number;
  humanLifetimePct: number;
  passedEvents: TimelineEvent[];
  olderEvents: TimelineEvent[];
  latestPassed: TimelineEvent | null;
  nextEvent: TimelineEvent | null;
}

export const RECORDED_HISTORY_YEARS = 5_200;
export const HUMAN_LIFETIME_YEARS = 80;
export const GENERATION_YEARS = 25;
export const REFERENCE_YEAR = 2026;

export const TIMELINE_EVENTS: readonly TimelineEvent[] = [
  {
    id: 'emLaunch',
    yearsAgo: 22,
    era: 'modern',
    icon: '🎟️',
    badgeColor: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15',
    dotColor: '#34d399',
    titleKey: 'tlTitle_emLaunch',
    descKey: 'tlDesc_emLaunch',
  },
  {
    id: 'moonLanding',
    yearsAgo: 57,
    era: 'modern',
    icon: '🌕',
    badgeColor: 'text-sky-300 border-sky-400/40 bg-sky-500/15',
    dotColor: '#38bdf8',
    titleKey: 'tlTitle_moonLanding',
    descKey: 'tlDesc_moonLanding',
  },
  {
    id: 'lifetime',
    yearsAgo: 80,
    era: 'modern',
    icon: '⏳',
    badgeColor: 'text-sky-300 border-sky-400/40 bg-sky-500/15',
    dotColor: '#38bdf8',
    titleKey: 'tlTitle_lifetime',
    descKey: 'ms80',
    toast: true,
  },
  {
    id: 'swissFed',
    yearsAgo: 178,
    era: 'history',
    icon: '🇨🇭',
    badgeColor: 'text-rose-300 border-rose-400/40 bg-rose-500/15',
    dotColor: '#fb7185',
    titleKey: 'tlTitle_swissFed',
    descKey: 'tlDesc_swissFed',
    toast: true,
  },
  {
    id: 'printing',
    yearsAgo: 580,
    era: 'history',
    icon: '📖',
    badgeColor: 'text-indigo-300 border-indigo-400/40 bg-indigo-500/15',
    dotColor: '#818cf8',
    titleKey: 'tlTitle_printing',
    descKey: 'tlDesc_printing',
  },
  {
    id: 'rutli',
    yearsAgo: 735,
    era: 'history',
    icon: '🏔️',
    badgeColor: 'text-rose-300 border-rose-400/40 bg-rose-500/15',
    dotColor: '#fb7185',
    titleKey: 'tlTitle_rutli',
    descKey: 'ms735',
    toast: true,
  },
  {
    id: 'roman',
    yearsAgo: 2_000,
    era: 'ancient',
    icon: '🏛️',
    badgeColor: 'text-indigo-300 border-indigo-400/40 bg-indigo-500/15',
    dotColor: '#818cf8',
    titleKey: 'tlTitle_roman',
    descKey: 'ms2000',
    toast: true,
  },
  {
    id: 'pyramid',
    yearsAgo: 4_500,
    era: 'ancient',
    icon: '🔺',
    badgeColor: 'text-amber-300 border-amber-400/40 bg-amber-500/15',
    dotColor: '#fbbf24',
    titleKey: 'tlTitle_pyramid',
    descKey: 'ms4500',
    toast: true,
  },
  {
    id: 'writing',
    yearsAgo: 5_200,
    era: 'ancient',
    icon: '📜',
    badgeColor: 'text-amber-300 border-amber-400/40 bg-amber-500/15',
    dotColor: '#fbbf24',
    titleKey: 'tlTitle_writing',
    descKey: 'tlDesc_writing',
  },
  {
    id: 'iceAge',
    yearsAgo: 11_700,
    era: 'prehistory',
    icon: '🧊',
    badgeColor: 'text-cyan-300 border-cyan-400/40 bg-cyan-500/15',
    dotColor: '#22d3ee',
    titleKey: 'tlTitle_iceAge',
    descKey: 'ms11700',
    toast: true,
  },
  {
    id: 'lascaux',
    yearsAgo: 17_000,
    era: 'prehistory',
    icon: '🎨',
    badgeColor: 'text-cyan-300 border-cyan-400/40 bg-cyan-500/15',
    dotColor: '#22d3ee',
    titleKey: 'tlTitle_lascaux',
    descKey: 'tlDesc_lascaux',
  },
  {
    id: 'neanderthals',
    yearsAgo: 40_000,
    era: 'prehistory',
    icon: '🦴',
    badgeColor: 'text-violet-300 border-violet-400/40 bg-violet-500/15',
    dotColor: '#a78bfa',
    titleKey: 'tlTitle_neanderthals',
    descKey: 'tlDesc_neanderthals',
    toast: true,
  },
  {
    id: 'outOfAfrica',
    yearsAgo: 70_000,
    era: 'prehistory',
    icon: '🧭',
    badgeColor: 'text-violet-300 border-violet-400/40 bg-violet-500/15',
    dotColor: '#a78bfa',
    titleKey: 'tlTitle_outOfAfrica',
    descKey: 'tlDesc_outOfAfrica',
  },
  {
    id: 'homoSapiens',
    yearsAgo: 300_000,
    era: 'evolution',
    icon: '🧬',
    badgeColor: 'text-fuchsia-300 border-fuchsia-400/40 bg-fuchsia-500/15',
    dotColor: '#e879f9',
    titleKey: 'tlTitle_homoSapiens',
    descKey: 'ms300000',
    toast: true,
  },
  {
    id: 'fire',
    yearsAgo: 1_000_000,
    era: 'evolution',
    icon: '🔥',
    badgeColor: 'text-orange-300 border-orange-400/40 bg-orange-500/15',
    dotColor: '#fb923c',
    titleKey: 'tlTitle_fire',
    descKey: 'tlDesc_fire',
    toast: true,
  },
  {
    id: 'homoErectus',
    yearsAgo: 2_000_000,
    era: 'evolution',
    icon: '🪨',
    badgeColor: 'text-orange-300 border-orange-400/40 bg-orange-500/15',
    dotColor: '#fb923c',
    titleKey: 'tlTitle_homoErectus',
    descKey: 'tlDesc_homoErectus',
    toast: true,
  },
  {
    id: 'lucy',
    yearsAgo: 3_200_000,
    era: 'evolution',
    icon: '👣',
    badgeColor: 'text-pink-300 border-pink-400/40 bg-pink-500/15',
    dotColor: '#f472b6',
    titleKey: 'tlTitle_lucy',
    descKey: 'tlDesc_lucy',
  },
  {
    id: 'homininSplit',
    yearsAgo: 6_000_000,
    era: 'deepTime',
    icon: '🌿',
    badgeColor: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15',
    dotColor: '#34d399',
    titleKey: 'tlTitle_homininSplit',
    descKey: 'tlDesc_homininSplit',
  },
  {
    id: 'alpsUplift',
    yearsAgo: 20_000_000,
    era: 'deepTime',
    icon: '⛰️',
    badgeColor: 'text-teal-300 border-teal-400/40 bg-teal-500/15',
    dotColor: '#2dd4bf',
    titleKey: 'tlTitle_alpsUplift',
    descKey: 'tlDesc_alpsUplift',
    toast: true,
  },
  {
    id: 'dinosaurs',
    yearsAgo: 66_000_000,
    era: 'deepTime',
    icon: '☄️',
    badgeColor: 'text-red-300 border-red-400/40 bg-red-500/15',
    dotColor: '#f87171',
    titleKey: 'tlTitle_dinosaurs',
    descKey: 'tlDesc_dinosaurs',
    toast: true,
  },
];

function trimZero(s: string): string {
  return s.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}

export function formatYearsBadge(years: number): string {
  const safe = Number.isFinite(years) ? Math.max(0, years) : 0;
  if (safe < 1) return t('tlLessThanOneYr');
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000;
    return `${trimZero(m.toFixed(m >= 10 ? 1 : 2))}M yrs`;
  }
  if (safe >= 10_000) {
    const k = safe / 1_000;
    return `${trimZero(k.toFixed(k >= 100 ? 0 : 1))}k yrs`;
  }
  return `${Math.round(safe).toLocaleString('en-US')} yrs`;
}

export function formatPctSharp(pct: number): string {
  if (!Number.isFinite(pct) || pct <= 0) return '0';
  if (pct < 0.01) return '< 0.01';
  if (pct < 1) return pct.toFixed(2);
  if (pct < 10) return pct.toFixed(1);
  return String(Math.min(100, Math.round(pct)));
}

export function formatStartDateText(years: number): string {
  const safe = Number.isFinite(years) ? Math.max(0, years) : 0;
  if (safe < 1) {
    return t('tlStartedCe', { year: REFERENCE_YEAR });
  }
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000;
    const compact = `~${trimZero(m.toFixed(m >= 10 ? 1 : 2))}M`;
    return t('tlYearAgoShort', { n: compact });
  }
  const ceYear = REFERENCE_YEAR - Math.round(safe);
  if (ceYear >= 1) {
    return t('tlStartedCe', { year: ceYear });
  }
  const rawBce = Math.abs(ceYear) + 1;
  const roundedBce =
    rawBce >= 20_000
      ? Math.round(rawBce / 1_000) * 1_000
      : rawBce >= 5_000
        ? Math.round(rawBce / 100) * 100
        : rawBce;
  return t('tlStartedBce', { year: roundedBce.toLocaleString('en-US') });
}

export function computeTimelineSnapshot(years: number): TimelineSnapshot {
  const safeYears = Number.isFinite(years) ? Math.max(0, years) : 0;
  const lifetimes = safeYears / HUMAN_LIFETIME_YEARS;
  const generations = Math.round(safeYears / GENERATION_YEARS);
  const recordedHistoryPct =
    safeYears > 0 ? Math.min(100, (RECORDED_HISTORY_YEARS / safeYears) * 100) : 100;
  const humanLifetimePct =
    safeYears > 0 ? Math.min(100, (HUMAN_LIFETIME_YEARS / safeYears) * 100) : 100;

  const passedEvents: TimelineEvent[] = [];
  const olderEvents: TimelineEvent[] = [];
  for (const ev of TIMELINE_EVENTS) {
    if (ev.yearsAgo <= safeYears) {
      passedEvents.push(ev);
    } else {
      olderEvents.push(ev);
    }
  }

  return {
    years: safeYears,
    lifetimes,
    generations,
    recordedHistoryPct,
    humanLifetimePct,
    passedEvents,
    olderEvents,
    latestPassed:
      passedEvents.length > 0 ? passedEvents[passedEvents.length - 1] : null,
    nextEvent: olderEvents.length > 0 ? olderEvents[0] : null,
  };
}

export function getLinearDomainMax(years: number): number {
  const safe = Number.isFinite(years) ? Math.max(0, years) : 0;
  return Math.max(safe, HUMAN_LIFETIME_YEARS);
}

export function getLogDomainMax(years: number): number {
  const safe = Number.isFinite(years) ? Math.max(0, years) : 0;
  const next = TIMELINE_EVENTS.find((e) => e.yearsAgo > safe);
  const candidate = next ? next.yearsAgo : safe * 1.4;
  return Math.max(candidate, safe * 1.35, 100);
}

export function computeLinearPosition(yearsAgo: number, domainMax: number): number {
  const safeDom = Math.max(1, Number.isFinite(domainMax) ? domainMax : 1);
  const safeYears = Number.isFinite(yearsAgo) ? Math.max(0, yearsAgo) : 0;
  const clamped = Math.min(safeYears, safeDom);
  return Math.max(0, Math.min(1, 1 - clamped / safeDom));
}

export function computeLogPosition(yearsAgo: number, domainMax: number): number {
  const safeDom = Math.max(1, Number.isFinite(domainMax) ? domainMax : 1);
  const safeYears = Number.isFinite(yearsAgo) ? Math.max(0, yearsAgo) : 0;
  const clamped = Math.min(safeYears, safeDom);
  const pos = 1 - Math.log10(1 + clamped) / Math.log10(1 + safeDom);
  return Math.max(0, Math.min(1, pos));
}

export function getHistoricalEquivalent(years: number): string {
  const safe = Number.isFinite(years) ? Math.max(0, years) : 0;
  if (safe < 1) return t('histLessThanYear');
  if (safe < 80) return t('histYears', { n: Math.round(safe).toLocaleString('en-US') });
  if (safe < 735) return t('histLifetime', { x: (safe / 80).toFixed(1) });
  if (safe < 2_000) return t('histRutli', { x: (safe / 735).toFixed(1) });
  if (safe < 4_500) return t('histRoman', { x: (safe / 2_000).toFixed(1) });
  if (safe < 11_700) return t('histPyramid', { x: (safe / 4_500).toFixed(1) });
  if (safe < 40_000) return t('histIceAge', { x: (safe / 11_700).toFixed(1) });
  if (safe < 300_000) return t('histNeanderthals', { x: (safe / 40_000).toFixed(1) });
  if (safe < 1_000_000) return t('histHumans', { x: (safe / 300_000).toFixed(1) });
  if (safe < 20_000_000) return t('histFire', { x: (safe / 1_000_000).toFixed(1) });
  if (safe < 66_000_000) return t('histAlps', { x: (safe / 20_000_000).toFixed(1) });
  return t('histDinosaurs', { x: (safe / 66_000_000).toFixed(1) });
}
