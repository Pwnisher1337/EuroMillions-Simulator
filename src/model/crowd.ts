import { EM_EU_WINNERS } from './tiers';

export interface CrowdProfile {
  fullCrowd: number;
  mainCrowd: number;
  ballCrowd: number;
}

export function clampNum(val: number, lo: number, hi: number): number {
  return val < lo ? lo : val > hi ? hi : val;
}

// Empirical human number-popularity weights (~55% Quick-Pick floor + ~45% human choice bias)
export const BALL_HUMAN_WEIGHT = new Float32Array(51);
for (let n = 1; n <= 50; n++) {
  let w = n <= 12 ? 1.23 : n <= 31 ? 1.09 : 0.765;
  if (n === 7 || n === 11 || n === 13 || n === 17 || n === 23) w *= 1.07;
  BALL_HUMAN_WEIGHT[n] = w;
}

export function computeTicketCrowdProfile(
  mainArr: readonly number[],
  starsArr: readonly number[]
): CrowdProfile {
  let humanProd = 1.0;
  let ballSum = 0.0;
  for (let i = 0; i < 5; i++) {
    const w = BALL_HUMAN_WEIGHT[mainArr[i]];
    humanProd *= w;
    ballSum += w;
  }

  // Check human grid/sequence patterns (ascending order)
  const d0 = mainArr[1] - mainArr[0];
  const d1 = mainArr[2] - mainArr[1];
  const d2 = mainArr[3] - mainArr[2];
  const d3 = mainArr[4] - mainArr[3];

  let adjPairs = 0;
  if (d0 === 1) adjPairs++;
  if (d1 === 1) adjPairs++;
  if (d2 === 1) adjPairs++;
  if (d3 === 1) adjPairs++;

  if (adjPairs === 4) {
    humanProd *= mainArr[0] === 1 ? 36.0 : 18.0; // e.g. 1-2-3-4-5
  } else if (adjPairs === 3) {
    humanProd *= 4.8;
  } else if (d0 === d1 && d1 === d2 && d2 === d3) {
    humanProd *= 6.5; // Arithmetic progression (5-10-15-20-25 or 1-11-21-31-41)
  } else if (adjPairs === 2) {
    humanProd *= 1.55;
  }

  let starFactor = 1.0;
  if (starsArr[0] === 1 && starsArr[1] === 2) starFactor = 1.18;
  else if (starsArr[0] === 7 || starsArr[1] === 7) starFactor = 1.1;
  else if (starsArr[0] >= 9 && starsArr[1] >= 10) starFactor = 0.9;

  const mainCrowd = clampNum(0.55 + 0.45 * humanProd, 0.62, 22.0);
  const fullCrowd = clampNum(0.55 + 0.45 * humanProd * starFactor, 0.6, 25.0);
  const ballCrowd = clampNum(0.55 + 0.45 * (ballSum / 5.0), 0.85, 1.18);
  return { fullCrowd, mainCrowd, ballCrowd };
}

export function tierCrowdMultiplier(
  tierId: number,
  fullCrowd: number,
  ballCrowd: number
): number {
  if (tierId <= 6) {
    const euW = EM_EU_WINNERS[tierId];
    return (1.0 + euW) / (1.0 + euW * fullCrowd);
  }
  return 1.0 / ballCrowd;
}
