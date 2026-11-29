import { EM_MEAN, SC_MEAN } from '../model/payouts';
import { DAYS_PER_YEAR, DRAWS_PER_DAY, EM_TIERS, SC_TIERS } from '../model/tiers';

const intFmt = new Intl.NumberFormat('en-US');

export function formatBestHitTier(emTier: number, scTier: number): string | null {
  if (emTier >= 99 && scTier >= 99) return null;
  if (emTier < 99 && scTier < 99) {
    if (SC_MEAN[scTier] > EM_MEAN[emTier]) {
      return `${SC_TIERS[scTier].main} (2nd)`;
    }
    return `${EM_TIERS[emTier].main}+${EM_TIERS[emTier].stars}★`;
  }
  if (emTier < 99) return `${EM_TIERS[emTier].main}+${EM_TIERS[emTier].stars}★`;
  return `${SC_TIERS[scTier].main} (2nd)`;
}

export function formatCHF(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 1e9) return `${sign}CHF ${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}CHF ${(abs / 1e6).toFixed(2)}M`;
  return `${sign}CHF ${intFmt.format(Math.round(abs))}`;
}

export function formatExactCHF(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  return `${sign}CHF ${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatInt(val: number): string {
  return intFmt.format(Math.round(val));
}

export function formatTimePlayed(draws: number): string {
  const totalDays = Math.floor(draws / DRAWS_PER_DAY);
  const years = Math.floor(totalDays / DAYS_PER_YEAR);
  const remDaysAfterYears = Math.floor(totalDays - years * DAYS_PER_YEAR);
  const months = Math.floor(remDaysAfterYears / (DAYS_PER_YEAR / 12));
  const days = Math.floor(remDaysAfterYears - months * (DAYS_PER_YEAR / 12));
  return `${intFmt.format(years)}y ${months}m ${days}d`;
}

export function formatCompactNumber(val: number): string {
  if (val >= 1e6) return `${(val / 1e6).toFixed(val % 1e6 === 0 ? 0 : 1)}M`;
  if (val >= 1e3) return `${(val / 1e3).toFixed(val % 1e3 === 0 ? 0 : 1)}k`;
  if (val >= 10) return intFmt.format(Math.round(val));
  if (val >= 1) return Number.isInteger(val) ? String(val) : val.toFixed(1);
  return val.toFixed(2);
}

export function formatSeedHex(seed: number): string {
  return (seed >>> 0).toString(16).padStart(8, '0');
}

export function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
