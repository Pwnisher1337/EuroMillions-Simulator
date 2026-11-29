export const BLOCK_SIZE = 200_000;

export const DOMAIN_DRAWS = 1;
export const DOMAIN_TICKETS = 2;
export const DOMAIN_PAYOUTS = 3;
export const DOMAIN_SUPERSTAR = 4;
export const DOMAIN_ROLLOVER = 5;

const INV_2_32 = 2.3283064365386963e-10;
const INV_2_31 = 4.656612873077393e-10;

// 66 unordered Lucky Star pairs (12 choose 2), sorted lexicographically (i < j)
export const STAR_MASKS = new Uint16Array(66);
{
  let idx = 0;
  for (let i = 0; i < 12; i++) {
    for (let j = i + 1; j < 12; j++) {
      STAR_MASKS[idx++] = (1 << i) | (1 << j);
    }
  }
}

// Official 13 EuroMillions tiers indexed by (mainMatches * 3 + starMatches)
export const EM_TIER_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [5, 2], [5, 1], [5, 0], [4, 2], [4, 1], [3, 2], [4, 0],
  [2, 2], [3, 1], [3, 0], [1, 2], [2, 1], [2, 0],
];

export const MATCH_TO_EM_TIER = new Int8Array(18).fill(-1);
for (let id = 0; id < 13; id++) {
  MATCH_TO_EM_TIER[EM_TIER_PAIRS[id][0] * 3 + EM_TIER_PAIRS[id][1]] = id;
}

/**
 * Generates a fresh 32-bit unsigned non-zero master seed using Web Crypto.
 */
export function makeRandomMasterSeed(): number {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    arr[0] = ((Math.random() * 0x100000000) ^ Date.now()) >>> 0;
  }
  return arr[0] === 0 ? 0x9e3779b9 : arr[0] >>> 0;
}

export function splitMix32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

/**
 * Deterministically derives a warmed 128-bit sfc32 seed from (masterSeed, blockId, domain).
 * Guarantees identical PRNG streams on 1-core phones and 24-thread desktops.
 */
export function deriveBlockSeed(masterSeed: number, blockId: number, domain = DOMAIN_DRAWS): Uint32Array {
  const mixed =
    ((masterSeed >>> 0) ^
      Math.imul(blockId >>> 0, 0x9e3779b1) ^
      Math.imul(domain >>> 0, 0x85ebca77)) >>>
    0;
  const sm = splitMix32(mixed);
  let a = (sm() ^ (masterSeed >>> 0)) >>> 0;
  let b = (sm() ^ (blockId >>> 0)) >>> 0;
  let c = (sm() ^ (domain >>> 0)) >>> 0;
  let d = (sm() | 1) >>> 0;

  // Warm up sfc32 for 16 rounds to avalanche initial state
  for (let i = 0; i < 16; i++) {
    const t = (a + b + d) >>> 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (((c << 21) | (c >>> 11)) + t) | 0;
  }

  return new Uint32Array([a >>> 0, b >>> 0, c >>> 0, d >>> 0]);
}

/** MurmurHash3 finalizer: avalanches a 32-bit word. */
export function mix32(v: number): number {
  let z = Math.imul(v ^ (v >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return (z ^ (z >>> 16)) >>> 0;
}

export class Sfc32Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  private spareNormal = 0;
  private hasSpareNormal = false;

  constructor(seed4?: Uint32Array) {
    if (seed4 && seed4.length >= 4) {
      this.a = seed4[0] >>> 0;
      this.b = seed4[1] >>> 0;
      this.c = seed4[2] >>> 0;
      this.d = (seed4[3] || 1) >>> 0;
    } else {
      const s = deriveBlockSeed(makeRandomMasterSeed(), 0, DOMAIN_DRAWS);
      this.a = s[0];
      this.b = s[1];
      this.c = s[2];
      this.d = s[3];
    }
  }

  setSeed(seed4: Uint32Array): void {
    this.a = seed4[0] >>> 0;
    this.b = seed4[1] >>> 0;
    this.c = seed4[2] >>> 0;
    this.d = (seed4[3] || 1) >>> 0;
    this.hasSpareNormal = false;
    this.spareNormal = 0;
  }

  /** Cheap, allocation-free reseed from one hashed key, for random access by position. */
  setKey(key: number): void {
    this.a = mix32(key + 0x9e3779b9);
    this.b = mix32(key + 0x3c6ef372);
    this.c = mix32(key + 0xdaa66d2b);
    this.d = 1;
    this.hasSpareNormal = false;
    for (let i = 0; i < 4; i++) this.nextUint32();
  }

  nextUint32(): number {
    const t = (this.a + this.b + this.d) >>> 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (((this.c << 21) | (this.c >>> 11)) + t) | 0;
    return t;
  }

  nextUniform01(): number {
    return this.nextUint32() * INV_2_32;
  }

  /**
   * Unbiased Lemire-equivalent 32-bit fastrange: floor((u * range) / 2^32).
   * Exact match to (i64.extend_i32_u(t) * range) >> 32 in WebAssembly.
   */
  fastrange(range: number): number {
    return (this.nextUint32() * range * INV_2_32) | 0;
  }

  nextNormal(): number {
    if (this.hasSpareNormal) {
      this.hasSpareNormal = false;
      return this.spareNormal;
    }
    let u = 0;
    let v = 0;
    let s = 0;
    do {
      u = this.nextUint32() * INV_2_31 - 1.0;
      v = this.nextUint32() * INV_2_31 - 1.0;
      s = u * u + v * v;
    } while (s >= 1.0 || s === 0.0);
    const mul = Math.sqrt((-2.0 * Math.log(s)) / s);
    this.spareNormal = v * mul;
    this.hasSpareNormal = true;
    return u * mul;
  }

  samplePoisson(lambda: number): number {
    if (lambda <= 0) return 0;
    if (lambda > 30) {
      return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * this.nextNormal()));
    }
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1.0;
    do {
      k++;
      p *= Math.max(1e-12, this.nextUniform01());
    } while (p > L);
    return k - 1;
  }

  sampleBinomial(n: number, p: number): number {
    if (n <= 0 || p <= 0) return 0;
    if (p >= 1) return n;
    if (n <= 48) {
      let hits = 0;
      for (let i = 0; i < n; i++) {
        if (this.nextUniform01() < p) hits++;
      }
      return hits;
    }
    const mean = n * p;
    if (mean < 25) {
      return Math.min(n, this.samplePoisson(mean));
    }
    const std = Math.sqrt(mean * (1 - p));
    return Math.max(0, Math.min(n, Math.round(mean + std * this.nextNormal())));
  }
}

export function arraysToMasks(
  mainArr: readonly number[],
  starsArr: readonly number[]
): { lo: number; hi: number; starMask: number } {
  let lo = 0;
  let hi = 0;
  let starMask = 0;
  for (let i = 0; i < mainArr.length; i++) {
    const idx = mainArr[i] - 1;
    if (idx < 25) lo |= 1 << idx;
    else hi |= 1 << (idx - 25);
  }
  for (let i = 0; i < starsArr.length; i++) {
    starMask |= 1 << (starsArr[i] - 1);
  }
  return { lo, hi, starMask };
}

export function decodeMainMasksInto(lo: number, hi: number, out5: Uint8Array | number[]): void {
  let idx = 0;
  let remLo = lo;
  let remHi = hi;
  while (remLo !== 0) {
    const lsb = remLo & -remLo;
    out5[idx++] = 31 - Math.clz32(lsb) + 1;
    remLo ^= lsb;
  }
  while (remHi !== 0) {
    const lsb = remHi & -remHi;
    out5[idx++] = 31 - Math.clz32(lsb) + 26;
    remHi ^= lsb;
  }
}

export function decodeStarMaskInto(mask: number, out2: Uint8Array | number[]): void {
  let idx = 0;
  let rem = mask;
  while (rem !== 0) {
    const lsb = rem & -rem;
    out2[idx++] = 31 - Math.clz32(lsb) + 1;
    rem ^= lsb;
  }
}

export function masksToMainArray(lo: number, hi: number): number[] {
  const arr = [0, 0, 0, 0, 0];
  decodeMainMasksInto(lo, hi, arr);
  return arr;
}

export function maskToStarArray(mask: number): number[] {
  const arr = [0, 0];
  decodeStarMaskInto(mask, arr);
  return arr;
}
