import { DRAWS_PER_YEAR, LIFETIME_DRAWS, LIFETIME_YEARS } from './tiers';

export const DEFAULT_ETF_ANNUAL_RETURN = 0.065; // ~6.5% real annual return (SMI / Global Index)
export const ETF_HORIZON_YEARS = LIFETIME_YEARS; // Cap shadow compounding at 80-yr human horizon
export const ETF_HORIZON_DRAWS = LIFETIME_DRAWS;

export interface EtfComparisonResult {
  etfValue: number;
  invested: number;
  effectiveDraws: number;
  effectiveYears: number;
  capped: boolean;
}

export interface EtfSeriesPoint {
  year: number;
  invested: number;
  etfValue: number;
  lotteryWon: number;
}

/**
 * Computes compound future value of investing `costPerDraw` twice a week
 * into a Swiss/Global equity index ETF over up to 80 years (human horizon).
 */
export function computeEtfPortfolioValue(
  draws: number,
  costPerDraw: number,
  annualReturn = DEFAULT_ETF_ANNUAL_RETURN,
  capAtHorizon = true
): EtfComparisonResult {
  if (draws <= 0 || costPerDraw <= 0) {
    return {
      etfValue: 0,
      invested: 0,
      effectiveDraws: 0,
      effectiveYears: 0,
      capped: false,
    };
  }

  const capped = capAtHorizon && draws > ETF_HORIZON_DRAWS;
  const effectiveDraws = capped ? ETF_HORIZON_DRAWS : draws;
  const effectiveYears = effectiveDraws / DRAWS_PER_YEAR;
  const invested = effectiveDraws * costPerDraw;

  if (annualReturn <= 0) {
    return {
      etfValue: invested,
      invested,
      effectiveDraws,
      effectiveYears,
      capped,
    };
  }

  // Per-draw geometric compounding factor: (1 + r)^(1 / DRAWS_PER_YEAR) - 1
  const rDraw = Math.pow(1 + annualReturn, 1 / DRAWS_PER_YEAR) - 1;
  // End-of-period annuity future value
  const etfValue = costPerDraw * ((Math.pow(1 + rDraw, effectiveDraws) - 1) / rDraw);

  return {
    etfValue,
    invested,
    effectiveDraws,
    effectiveYears,
    capped,
  };
}

export function buildEtfSeries(
  draws: number,
  costPerDraw: number,
  lotteryWon: number,
  annualReturn = DEFAULT_ETF_ANNUAL_RETURN,
  points = 32
): EtfSeriesPoint[] {
  const effectiveDraws = Math.min(Math.max(1, draws), ETF_HORIZON_DRAWS);
  const totalSpent = Math.max(1, draws * costPerDraw);
  const ratioWonPerSpent = lotteryWon / totalSpent;
  const series: EtfSeriesPoint[] = [];

  for (let i = 0; i <= points; i++) {
    const frac = i / points;
    const d = Math.round(effectiveDraws * frac);
    const snap = computeEtfPortfolioValue(d, costPerDraw, annualReturn, true);
    series.push({
      year: snap.effectiveYears,
      invested: snap.invested,
      etfValue: snap.etfValue,
      lotteryWon: snap.invested * ratioWonPerSpent,
    });
  }
  return series;
}
