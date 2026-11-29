import { LIFETIME_DRAWS, LIFETIME_YEARS } from '../model/tiers';

export const HUMAN_LIFETIME_CONFIG = {
  id: 'lifetime' as const,
  years: LIFETIME_YEARS,
  targetDraws: LIFETIME_DRAWS, // 8,348 draws (2/wk for 80 years)
};

export function getLifetimeProgressPct(draws: number): number {
  return Math.min(100, (draws / LIFETIME_DRAWS) * 100);
}
