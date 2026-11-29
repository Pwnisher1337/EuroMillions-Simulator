export interface SimSettings {
  autoNewSeed: boolean;
  keepTicketsOnNewSeed: boolean;
  applySwissTax: boolean;
  etfAnnualReturn: number;
  showMilestoneToasts: boolean;
  showSimpleEtfInsight: boolean;
}

const SETTINGS_STORAGE_KEY = 'em_sim_settings_v1';
const ALLOWED_ETF_RATES: readonly number[] = [0.05, 0.065, 0.08];

export const DEFAULT_SETTINGS: SimSettings = {
  autoNewSeed: true,
  keepTicketsOnNewSeed: true,
  applySwissTax: true,
  etfAnnualReturn: 0.065,
  showMilestoneToasts: true,
  showSimpleEtfInsight: true,
};

export function loadSettings(): SimSettings {
  const base: SimSettings = { ...DEFAULT_SETTINGS };
  if (typeof window === 'undefined') return base;
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return base;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return base;
    const rec = parsed as Record<string, unknown>;

    if (typeof rec.autoNewSeed === 'boolean') base.autoNewSeed = rec.autoNewSeed;
    if (typeof rec.keepTicketsOnNewSeed === 'boolean') {
      base.keepTicketsOnNewSeed = rec.keepTicketsOnNewSeed;
    }
    if (typeof rec.applySwissTax === 'boolean') base.applySwissTax = rec.applySwissTax;
    if (typeof rec.etfAnnualReturn === 'number' && ALLOWED_ETF_RATES.includes(rec.etfAnnualReturn)) {
      base.etfAnnualReturn = rec.etfAnnualReturn;
    }
    if (typeof rec.showMilestoneToasts === 'boolean') {
      base.showMilestoneToasts = rec.showMilestoneToasts;
    }
    if (typeof rec.showSimpleEtfInsight === 'boolean') {
      base.showSimpleEtfInsight = rec.showSimpleEtfInsight;
    }
  } catch {
    // ignore storage failure
  }
  return base;
}

export function saveSettings(settings: SimSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage failure
  }
}

export function parseSeedInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/^0[xX]/, '');
  if (!/^[0-9a-fA-F]{1,8}$/.test(cleaned)) return null;
  const parsed = parseInt(cleaned, 16) >>> 0;
  return parsed === 0 ? null : parsed;
}
