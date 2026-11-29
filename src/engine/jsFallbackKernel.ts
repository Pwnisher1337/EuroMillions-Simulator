import { MATCH_TO_EM_TIER, STAR_MASKS } from './prng';
import type { BatchResult, RandomTicketMask, SimKernel, Ticket } from './types';

const INV_2_32 = 2.3283064365386963e-10;

function popcnt32(v: number): number {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/**
 * Pure-JS 32-bit 2D Per-Ticket SWAR Nibble Fallback Kernel.
 * Maintains bit-for-bit parity with kernel.wat (Lemire fastrange + ascending LSB scan).
 */
export function createJsFallbackKernel(initialSeed?: Uint32Array): SimKernel {
  const ballNibLo = new Uint32Array(50);
  const ballNibHi = new Uint32Array(50);
  const starCountLo = new Uint32Array(66);
  const starCountHi = new Uint32Array(66);
  const starTwoLo = new Uint32Array(66);
  const starTwoHi = new Uint32Array(66);
  const emHits = new Uint32Array(156); // 12 tickets * 13 EM tiers
  const scHits = new Uint32Array(36);  // 12 tickets * 3 SC tiers
  const outTkLo = new Uint32Array(12);
  const outTkHi = new Uint32Array(12);
  const outTkStar = new Uint16Array(12);

  let hasHi = false;
  let sA = initialSeed ? initialSeed[0] >>> 0 : 1;
  let sB = initialSeed ? initialSeed[1] >>> 0 : 2;
  let sC = initialSeed ? initialSeed[2] >>> 0 : 3;
  let sD = initialSeed ? (initialSeed[3] || 1) >>> 0 : 4;

  function setSeed(seed4: Uint32Array): void {
    sA = seed4[0] >>> 0;
    sB = seed4[1] >>> 0;
    sC = seed4[2] >>> 0;
    sD = (seed4[3] || 1) >>> 0;
  }

  function setTickets(tickets: Ticket[]): void {
    ballNibLo.fill(0);
    ballNibHi.fill(0);
    hasHi = tickets.length > 8;
    const tStars = new Uint16Array(tickets.length);

    for (let i = 0; i < tickets.length; i++) {
      const t = tickets[i];
      const isHi = i >= 8;
      const shift = (isHi ? i - 8 : i) << 2;
      const bit = 1 << shift;
      for (let k = 0; k < t.main.length; k++) {
        const n = t.main[k] - 1;
        if (isHi) ballNibHi[n] |= bit;
        else ballNibLo[n] |= bit;
      }
      tStars[i] = (1 << (t.stars[0] - 1)) | (1 << (t.stars[1] - 1));
    }

    for (let p = 0; p < 66; p++) {
      const pm = STAR_MASKS[p];
      let cLo = 0;
      let cHi = 0;
      let bLo = 0;
      let bHi = 0;
      for (let i = 0; i < tickets.length; i++) {
        const m = pm & tStars[i];
        const cnt = m === 0 ? 0 : (m & (m - 1)) === 0 ? 1 : 2;
        const shift = (i >= 8 ? i - 8 : i) << 2;
        if (i >= 8) {
          cHi |= cnt << shift;
          if (cnt === 2) bHi |= 1 << shift;
        } else {
          cLo |= cnt << shift;
          if (cnt === 2) bLo |= 1 << shift;
        }
      }
      starCountLo[p] = cLo >>> 0;
      starCountHi[p] = cHi >>> 0;
      starTwoLo[p] = bLo >>> 0;
      starTwoHi[p] = bHi >>> 0;
    }
  }

  function runBatch(maxDraws: number, stopOnJackpot: boolean): BatchResult {
    emHits.fill(0);
    scHits.fill(0);

    let a = sA;
    let b = sB;
    let c = sC;
    let d = sD;
    let mLo = 0;
    let mHi = 0;
    let starIdx = 0;
    let sLo = 0;
    let sHi = 0;
    let drawsDone = 0;
    let hitTicket = -1;

    for (; drawsDone < maxDraws; ) {
      // 1. EuroMillions 5 from 50 (Lemire fastrange)
      let t = (a + b + d) >>> 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (((c << 21) | (c >>> 11)) + t) | 0;

      let n = (t * 50 * INV_2_32) | 0;
      let bit = 1 << n;
      let hm = -(n >>> 5);
      mLo = bit & ~hm;
      mHi = bit & hm;
      let em0 = ballNibLo[n];
      let em1 = ballNibHi[n];

      let picked = 1;
      while (picked < 5) {
        t = (a + b + d) >>> 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (((c << 21) | (c >>> 11)) + t) | 0;

        n = (t * 50 * INV_2_32) | 0;
        bit = 1 << n;
        hm = -(n >>> 5);
        if ((((mLo & ~hm) | (mHi & hm)) & bit) === 0) {
          mLo |= bit & ~hm;
          mHi |= bit & hm;
          em0 = (em0 + ballNibLo[n]) | 0;
          em1 = (em1 + ballNibHi[n]) | 0;
          picked++;
        }
      }

      // 2. Lucky Stars via 66-entry LUT
      t = (a + b + d) >>> 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (((c << 21) | (c >>> 11)) + t) | 0;
      starIdx = (t * 66 * INV_2_32) | 0;

      let win0 = (em0 + starTwoLo[starIdx]) & 0x66666666;
      if (win0 !== 0) {
        const scCount = starCountLo[starIdx];
        do {
          const lsb = win0 & -win0;
          const nib = (31 - Math.clz32(lsb)) & ~3;
          const tIdx = nib >>> 2;
          const tier = MATCH_TO_EM_TIER[((em0 >>> nib) & 0xf) * 3 + ((scCount >>> nib) & 0xf)];
          emHits[tIdx * 13 + tier]++;
          if (tier === 0 && stopOnJackpot && hitTicket === -1) hitTicket = tIdx;
          win0 &= ~(0xf << nib);
        } while (win0 !== 0);
      }

      if (hasHi) {
        let win1 = (em1 + starTwoHi[starIdx]) & 0x00006666;
        if (win1 !== 0) {
          const scCount = starCountHi[starIdx];
          do {
            const lsb = win1 & -win1;
            const nib = (31 - Math.clz32(lsb)) & ~3;
            const tIdx = 8 + (nib >>> 2);
            const tier = MATCH_TO_EM_TIER[((em1 >>> nib) & 0xf) * 3 + ((scCount >>> nib) & 0xf)];
            emHits[tIdx * 13 + tier]++;
            if (tier === 0 && stopOnJackpot && hitTicket === -1) hitTicket = tIdx;
            win1 &= ~(0xf << nib);
          } while (win1 !== 0);
        }
      }

      // 3. Swiss 2nd Chance 5 from 50
      t = (a + b + d) >>> 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (((c << 21) | (c >>> 11)) + t) | 0;

      n = (t * 50 * INV_2_32) | 0;
      bit = 1 << n;
      hm = -(n >>> 5);
      sLo = bit & ~hm;
      sHi = bit & hm;
      let sc0 = ballNibLo[n];
      let sc1 = ballNibHi[n];

      picked = 1;
      while (picked < 5) {
        t = (a + b + d) >>> 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (((c << 21) | (c >>> 11)) + t) | 0;

        n = (t * 50 * INV_2_32) | 0;
        bit = 1 << n;
        hm = -(n >>> 5);
        if ((((sLo & ~hm) | (sHi & hm)) & bit) === 0) {
          sLo |= bit & ~hm;
          sHi |= bit & hm;
          sc0 = (sc0 + ballNibLo[n]) | 0;
          sc1 = (sc1 + ballNibHi[n]) | 0;
          picked++;
        }
      }

      let scWin0 = (sc0 + 0x11111111) & 0x44444444;
      if (scWin0 !== 0) {
        do {
          const lsb = scWin0 & -scWin0;
          const nib = (31 - Math.clz32(lsb)) & ~3;
          scHits[(nib >>> 2) * 3 + (5 - ((sc0 >>> nib) & 0xf))]++;
          scWin0 &= scWin0 - 1;
        } while (scWin0 !== 0);
      }

      if (hasHi) {
        let scWin1 = (sc1 + 0x00001111) & 0x00004444;
        if (scWin1 !== 0) {
          do {
            const lsb = scWin1 & -scWin1;
            const nib = (31 - Math.clz32(lsb)) & ~3;
            scHits[(8 + (nib >>> 2)) * 3 + (5 - ((sc1 >>> nib) & 0xf))]++;
            scWin1 &= scWin1 - 1;
          } while (scWin1 !== 0);
        }
      }

      drawsDone++;
      if (hitTicket !== -1) break;
    }

    sA = a >>> 0;
    sB = b >>> 0;
    sC = c >>> 0;
    sD = d >>> 0;

    return {
      drawsDone,
      hitTicket,
      emHits,
      scHits,
      mainLo: mLo & 0x1ffffff,
      mainHi: ((mLo >>> 25) | (mHi << 7)) & 0x1ffffff,
      starMask: STAR_MASKS[starIdx],
      scLo: sLo & 0x1ffffff,
      scHi: ((sLo >>> 25) | (sHi << 7)) & 0x1ffffff,
    };
  }

  function runBatchRandom(
    maxDraws: number,
    ticketCount: number,
    stopOnJackpot: boolean
  ): BatchResult {
    const count = Math.max(0, Math.min(12, ticketCount | 0));
    emHits.fill(0);
    scHits.fill(0);

    let a = sA;
    let b = sB;
    let c = sC;
    let d = sD;
    let mLo = 0;
    let mHi = 0;
    let starIdx = 0;
    let sLo = 0;
    let sHi = 0;
    let drawsDone = 0;
    let hitTicket = -1;

    for (; drawsDone < maxDraws; ) {
      // 1. EuroMillions 5 from 50
      let t = (a + b + d) >>> 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (((c << 21) | (c >>> 11)) + t) | 0;

      let n = (t * 50 * INV_2_32) | 0;
      let bit = 1 << n;
      let hm = -(n >>> 5);
      mLo = bit & ~hm;
      mHi = bit & hm;

      let picked = 1;
      while (picked < 5) {
        t = (a + b + d) >>> 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (((c << 21) | (c >>> 11)) + t) | 0;

        n = (t * 50 * INV_2_32) | 0;
        bit = 1 << n;
        hm = -(n >>> 5);
        if ((((mLo & ~hm) | (mHi & hm)) & bit) === 0) {
          mLo |= bit & ~hm;
          mHi |= bit & hm;
          picked++;
        }
      }

      // 2. Lucky Stars via 66-entry LUT
      t = (a + b + d) >>> 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (((c << 21) | (c >>> 11)) + t) | 0;
      starIdx = (t * 66 * INV_2_32) | 0;
      const emStarMask = STAR_MASKS[starIdx];

      // 3. Swiss 2nd Chance 5 from 50
      t = (a + b + d) >>> 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (((c << 21) | (c >>> 11)) + t) | 0;

      n = (t * 50 * INV_2_32) | 0;
      bit = 1 << n;
      hm = -(n >>> 5);
      sLo = bit & ~hm;
      sHi = bit & hm;

      picked = 1;
      while (picked < 5) {
        t = (a + b + d) >>> 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (((c << 21) | (c >>> 11)) + t) | 0;

        n = (t * 50 * INV_2_32) | 0;
        bit = 1 << n;
        hm = -(n >>> 5);
        if ((((sLo & ~hm) | (sHi & hm)) & bit) === 0) {
          sLo |= bit & ~hm;
          sHi |= bit & hm;
          picked++;
        }
      }

      // 4. Generate and score fresh Quick Pick tickets for this draw
      for (let tIdx = 0; tIdx < count; tIdx++) {
        t = (a + b + d) >>> 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (((c << 21) | (c >>> 11)) + t) | 0;

        n = (t * 50 * INV_2_32) | 0;
        bit = 1 << n;
        hm = -(n >>> 5);
        let tkLo = bit & ~hm;
        let tkHi = bit & hm;

        picked = 1;
        while (picked < 5) {
          t = (a + b + d) >>> 0;
          d = (d + 1) | 0;
          a = b ^ (b >>> 9);
          b = (c + (c << 3)) | 0;
          c = (((c << 21) | (c >>> 11)) + t) | 0;

          n = (t * 50 * INV_2_32) | 0;
          bit = 1 << n;
          hm = -(n >>> 5);
          if ((((tkLo & ~hm) | (tkHi & hm)) & bit) === 0) {
            tkLo |= bit & ~hm;
            tkHi |= bit & hm;
            picked++;
          }
        }

        t = (a + b + d) >>> 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (((c << 21) | (c >>> 11)) + t) | 0;
        const tkStarIdx = (t * 66 * INV_2_32) | 0;
        const tkStarMask = STAR_MASKS[tkStarIdx];

        outTkLo[tIdx] = tkLo;
        outTkHi[tIdx] = tkHi;
        outTkStar[tIdx] = tkStarIdx;

        const mMatch = popcnt32(mLo & tkLo) + popcnt32(mHi & tkHi);
        const sMatch = popcnt32(emStarMask & tkStarMask);
        const tier = MATCH_TO_EM_TIER[mMatch * 3 + sMatch];
        if (tier >= 0) {
          emHits[tIdx * 13 + tier]++;
          if (tier === 0 && stopOnJackpot && hitTicket === -1) {
            hitTicket = tIdx;
          }
        }

        const scMatch = popcnt32(sLo & tkLo) + popcnt32(sHi & tkHi);
        if (scMatch >= 3) {
          scHits[tIdx * 3 + (5 - scMatch)]++;
        }
      }

      drawsDone++;
      if (hitTicket !== -1) break;
    }

    sA = a >>> 0;
    sB = b >>> 0;
    sC = c >>> 0;
    sD = d >>> 0;

    const randomTickets: RandomTicketMask[] = new Array(count);
    for (let i = 0; i < count; i++) {
      const rawLo = outTkLo[i];
      const rawHi = outTkHi[i];
      randomTickets[i] = {
        lo: rawLo & 0x1ffffff,
        hi: ((rawLo >>> 25) | (rawHi << 7)) & 0x1ffffff,
        starMask: STAR_MASKS[outTkStar[i]],
      };
    }

    return {
      drawsDone,
      hitTicket,
      emHits,
      scHits,
      mainLo: mLo & 0x1ffffff,
      mainHi: ((mLo >>> 25) | (mHi << 7)) & 0x1ffffff,
      starMask: STAR_MASKS[starIdx],
      scLo: sLo & 0x1ffffff,
      scHi: ((sLo >>> 25) | (sHi << 7)) & 0x1ffffff,
      randomTickets,
    };
  }

  return { backend: 'js-swar', setSeed, setTickets, runBatch, runBatchRandom };
}
