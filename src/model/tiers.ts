import type { Sfc32Rng } from '../engine/prng';

export const TICKET_COST_BASE = 3.5; // CHF 3.00 EuroMillions + CHF 0.50 mandatory Swiss 2nd Chance
export const SUPER_STAR_COST = 2.0;  // Optional Swiss Super-Star (+CHF 2.00 per line)
export const JACKPOT_BASE_ODDS = 139_838_160;
export const FX_CHF_PER_EUR = 0.94;
export const SWISS_TAX_THRESHOLD = 1_000_000;
export const SWISS_EFFECTIVE_TAX_RATE = 0.30;

export const DAYS_PER_YEAR = 365.2425;
export const DRAWS_PER_DAY = 2 / 7;
export const DRAWS_PER_YEAR = DAYS_PER_YEAR * DRAWS_PER_DAY;
export const LIFETIME_YEARS = 80;
export const LIFETIME_DRAWS = Math.round(LIFETIME_YEARS * DRAWS_PER_YEAR); // 8,348 draws

export interface EmTierDef {
  id: number;
  label: string;
  main: number;
  stars: number;
  oddsText: string;
  min: number;
  max: number;
  typical: number;
  sigma: number;
  euWinners: number;
  rangeText: string;
}

export interface ScTierDef {
  id: number;
  label: string;
  main: number;
  oddsText: string;
  min: number;
  max: number;
  typical: number;
  sigma: number;
  rangeText: string;
}

export interface SuperStarTierDef {
  id: number;
  pattern: string;
  example: string;
  combinations: number; // Out of 676,000 total codes
  probability: number;
  oddsText: string;
  payoutChf: number;
}

export const EM_TIERS: readonly EmTierDef[] = [
  { id: 0,  label: '1st',  main: 5, stars: 2, oddsText: '1 : 139,838,160', min: 15980000, max: 235000000, typical: 56700000, sigma: 0.55, euWinners: 0.30,    rangeText: '16M – 235M (med ~57M)' },
  { id: 1,  label: '2nd',  main: 5, stars: 1, oddsText: '1 : 6,991,908',   min: 80000,    max: 2200000,   typical: 185000,   sigma: 0.48, euWinners: 4.5,     rangeText: '80k – 2.2M (avg ~235k)' },
  { id: 2,  label: '3rd',  main: 5, stars: 0, oddsText: '1 : 3,107,515',   min: 8500,     max: 75000,     typical: 19500,    sigma: 0.44, euWinners: 10.2,    rangeText: '8.5k – 75k (avg ~21k)' },
  { id: 3,  label: '4th',  main: 4, stars: 2, oddsText: '1 : 621,503',     min: 550,      max: 4200,      typical: 1250,     sigma: 0.38, euWinners: 51,      rangeText: '550 – 4,200 (avg ~1.3k)' },
  { id: 4,  label: '5th',  main: 4, stars: 1, oddsText: '1 : 31,075',      min: 60,       max: 250,       typical: 112,      sigma: 0.28, euWinners: 1020,    rangeText: '60 – 250 (avg ~117)' },
  { id: 5,  label: '6th',  main: 3, stars: 2, oddsText: '1 : 14,125',      min: 30,       max: 115,       typical: 54,       sigma: 0.26, euWinners: 2250,    rangeText: '30 – 115 (avg ~56)' },
  { id: 6,  label: '7th',  main: 4, stars: 0, oddsText: '1 : 13,811',      min: 20,       max: 80,        typical: 37,       sigma: 0.25, euWinners: 2300,    rangeText: '20 – 80 (avg ~38)' },
  { id: 7,  label: '8th',  main: 2, stars: 2, oddsText: '1 : 985',         min: 8.50,     max: 25,        typical: 13.10,    sigma: 0.22, euWinners: 32000,   rangeText: '8.50 – 25 (avg ~13.40)' },
  { id: 8,  label: '9th',  main: 3, stars: 1, oddsText: '1 : 706',         min: 7.00,     max: 18,        typical: 10.50,    sigma: 0.20, euWinners: 45000,   rangeText: '7 – 18 (avg ~10.70)' },
  { id: 9,  label: '10th', main: 3, stars: 0, oddsText: '1 : 314',         min: 6.00,     max: 14,        typical: 8.70,     sigma: 0.17, euWinners: 101000,  rangeText: '6 – 14 (avg ~8.85)' },
  { id: 10, label: '11th', main: 1, stars: 2, oddsText: '1 : 188',         min: 4.50,     max: 11.50,     typical: 6.30,     sigma: 0.18, euWinners: 169000,  rangeText: '4.50 – 11.50 (avg ~6.45)' },
  { id: 11, label: '12th', main: 2, stars: 1, oddsText: '1 : 49',          min: 4.00,     max: 8.00,      typical: 5.25,     sigma: 0.14, euWinners: 645000,  rangeText: '4.00 – 8.00 (avg ~5.30)' },
  { id: 12, label: '13th', main: 2, stars: 0, oddsText: '1 : 22',          min: 3.10,     max: 5.40,      typical: 3.80,     sigma: 0.11, euWinners: 1450000, rangeText: '3.10 – 5.40 (avg ~3.85)' },
];

export const SC_TIERS: readonly ScTierDef[] = [
  { id: 0, label: '5 numbers', main: 5, oddsText: '1 : 2,118,760', min: 37500, max: 150000, typical: 150000, sigma: 0,    rangeText: '50k – 150k (150k pool)' },
  { id: 1, label: '4 numbers', main: 4, oddsText: '1 : 9,417',     min: 450,   max: 950,    typical: 790,    sigma: 0.18, rangeText: '450 – 950 (cap 950)' },
  { id: 2, label: '3 numbers', main: 3, oddsText: '1 : 214',       min: 19,    max: 44,     typical: 26.20,  sigma: 0.16, rangeText: '19 – 44 (avg ~26.50)' },
];

// Official Swisslos Super-Star space: 26 * 10 * 10 * 10 * 26 = 676,000 codes (L-D-D-D-L)
// Exact mutually exclusive counts sum to 51,000 winning codes (1 in 13.25 overall, 50.98% RTP on CHF 2.00)
export const SUPER_STAR_SPACE = 676_000;
export const SS_TIERS: readonly SuperStarTierDef[] = [
  { id: 0, pattern: 'All 5 (L-D-D-D-L)', example: 'C 5 9 0 Y', combinations: 1,     probability: 1 / SUPER_STAR_SPACE,     oddsText: '1 : 676,000', payoutChf: 250000 },
  { id: 1, pattern: 'First 2 + Last 2',  example: 'C 5 _ 0 Y', combinations: 9,     probability: 9 / SUPER_STAR_SPACE,     oddsText: '1 : 75,111',  payoutChf: 5000 },
  { id: 2, pattern: '3+1 or 1+3 ends',   example: 'C 5 9 _ Y', combinations: 18,    probability: 18 / SUPER_STAR_SPACE,    oddsText: '1 : 37,556',  payoutChf: 2000 },
  { id: 3, pattern: 'First 4 or Last 4', example: 'C 5 9 0 _', combinations: 50,    probability: 50 / SUPER_STAR_SPACE,    oddsText: '1 : 13,520',  payoutChf: 1000 },
  { id: 4, pattern: '2+1 or 1+2 ends',   example: 'C 5 _ _ Y', combinations: 162,   probability: 162 / SUPER_STAR_SPACE,   oddsText: '1 : 4,173',   payoutChf: 275 },
  { id: 5, pattern: 'First 3 or Last 3', example: 'C 5 9 _ _', combinations: 450,   probability: 450 / SUPER_STAR_SPACE,   oddsText: '1 : 1,502',   payoutChf: 50 },
  { id: 6, pattern: 'First 1 + Last 1',  example: 'C _ _ _ Y', combinations: 810,   probability: 810 / SUPER_STAR_SPACE,   oddsText: '1 : 835',     payoutChf: 20 },
  { id: 7, pattern: 'First 2 or Last 2', example: 'C 5 _ _ _', combinations: 4500,  probability: 4500 / SUPER_STAR_SPACE,  oddsText: '1 : 150',     payoutChf: 10 },
  { id: 8, pattern: 'First 1 or Last 1', example: 'C _ _ _ _', combinations: 45000, probability: 45000 / SUPER_STAR_SPACE, oddsText: '1 : 15.0',    payoutChf: 4 },
];

export const EM_MIN = new Float64Array(13);
export const EM_MAX = new Float64Array(13);
export const EM_TYPICAL = new Float64Array(13);
export const EM_SIGMA = new Float64Array(13);
export const EM_EU_WINNERS = new Float64Array(13);

EM_TIERS.forEach((t, i) => {
  EM_MIN[i] = t.min;
  EM_MAX[i] = t.max;
  EM_TYPICAL[i] = t.typical;
  EM_SIGMA[i] = t.sigma;
  EM_EU_WINNERS[i] = t.euWinners;
});

export const SC_MIN = new Float64Array(3);
export const SC_MAX = new Float64Array(3);
export const SC_TYPICAL = new Float64Array(3);
export const SC_SIGMA = new Float64Array(3);

SC_TIERS.forEach((t, i) => {
  SC_MIN[i] = t.min;
  SC_MAX[i] = t.max;
  SC_TYPICAL[i] = t.typical;
  SC_SIGMA[i] = t.sigma;
});

export function generateSuperStarCode(rng: Sfc32Rng): string {
  const c0 = String.fromCharCode(65 + rng.fastrange(26));
  const d1 = rng.fastrange(10);
  const d2 = rng.fastrange(10);
  const d3 = rng.fastrange(10);
  const c4 = String.fromCharCode(65 + rng.fastrange(26));
  return `${c0}${d1}${d2}${d3}${c4}`;
}
