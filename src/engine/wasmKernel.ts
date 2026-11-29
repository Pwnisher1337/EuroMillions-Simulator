import { KERNEL_WASM_BYTES } from './kernelBytes';
import { createJsFallbackKernel } from './jsFallbackKernel';
import { MATCH_TO_EM_TIER, STAR_MASKS } from './prng';
import type { BatchResult, RandomTicketMask, SimKernel, Ticket } from './types';

interface WasmKernelExports {
  memory: WebAssembly.Memory;
  runBatch(maxDraws: number, stopOnJackpot: number): number;
  runBatchRandom(maxDraws: number, ticketCount: number, stopOnJackpot: number): number;
}

export function createWasmKernel(initialSeed?: Uint32Array): SimKernel {
  const mod = new WebAssembly.Module(KERNEL_WASM_BYTES);
  const inst = new WebAssembly.Instance(mod);
  const exports = inst.exports as unknown as WasmKernelExports;
  const buf = exports.memory.buffer;

  const ballNib64 = new BigUint64Array(buf, 0, 50);
  const starCount64 = new BigUint64Array(buf, 400, 66);
  const starTwo64 = new BigUint64Array(buf, 928, 66);
  const matchTier = new Int8Array(buf, 1456, 18);
  const rngState = new Uint32Array(buf, 1488, 4);
  const emHits = new Uint32Array(buf, 1504, 156);
  const scHits = new Uint32Array(buf, 2128, 36);
  const out64 = new BigUint64Array(buf, 2272, 2);
  const out32 = new Int32Array(buf, 2288, 2);
  const starMaskLut = new Uint16Array(buf, 2304, 66);
  const outTkMask = new BigUint64Array(buf, 2440, 12);
  const outTkStar = new Int32Array(buf, 2536, 12);

  matchTier.set(MATCH_TO_EM_TIER);
  starMaskLut.set(STAR_MASKS);
  if (initialSeed) {
    setSeed(initialSeed);
  }

  function setSeed(seed4: Uint32Array): void {
    rngState[0] = seed4[0] >>> 0;
    rngState[1] = seed4[1] >>> 0;
    rngState[2] = seed4[2] >>> 0;
    rngState[3] = (seed4[3] || 1) >>> 0;
  }

  function setTickets(tickets: Ticket[]): void {
    ballNib64.fill(0n);
    const tStars = new Uint16Array(tickets.length);

    for (let i = 0; i < tickets.length; i++) {
      const t = tickets[i];
      const bit = 1n << BigInt(i * 4);
      for (let k = 0; k < t.main.length; k++) {
        ballNib64[t.main[k] - 1] |= bit;
      }
      tStars[i] = (1 << (t.stars[0] - 1)) | (1 << (t.stars[1] - 1));
    }

    for (let p = 0; p < 66; p++) {
      const pm = STAR_MASKS[p];
      let c64 = 0n;
      let b64 = 0n;
      for (let i = 0; i < tickets.length; i++) {
        const m = pm & tStars[i];
        const cnt = m === 0 ? 0n : (m & (m - 1)) === 0 ? 1n : 2n;
        const sh = BigInt(i * 4);
        c64 |= cnt << sh;
        if (cnt === 2n) b64 |= 1n << sh;
      }
      starCount64[p] = c64;
      starTwo64[p] = b64;
    }
  }

  function runBatch(maxDraws: number, stopOnJackpot: boolean): BatchResult {
    emHits.fill(0);
    scHits.fill(0);
    const drawsDone = exports.runBatch(maxDraws, stopOnJackpot ? 1 : 0);
    const mMask = out64[0];
    const sMask = out64[1];
    return {
      drawsDone,
      hitTicket: out32[1],
      emHits,
      scHits,
      mainLo: Number(mMask & 0x1ffffffn),
      mainHi: Number((mMask >> 25n) & 0x1ffffffn),
      starMask: STAR_MASKS[out32[0]],
      scLo: Number(sMask & 0x1ffffffn),
      scHi: Number((sMask >> 25n) & 0x1ffffffn),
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
    const drawsDone = exports.runBatchRandom(maxDraws, count, stopOnJackpot ? 1 : 0);
    const mMask = out64[0];
    const sMask = out64[1];
    const randomTickets: RandomTicketMask[] = new Array(count);
    for (let i = 0; i < count; i++) {
      const tm = outTkMask[i];
      randomTickets[i] = {
        lo: Number(tm & 0x1ffffffn),
        hi: Number((tm >> 25n) & 0x1ffffffn),
        starMask: STAR_MASKS[outTkStar[i]],
      };
    }
    return {
      drawsDone,
      hitTicket: out32[1],
      emHits,
      scHits,
      mainLo: Number(mMask & 0x1ffffffn),
      mainHi: Number((mMask >> 25n) & 0x1ffffffn),
      starMask: STAR_MASKS[out32[0]],
      scLo: Number(sMask & 0x1ffffffn),
      scHi: Number((sMask >> 25n) & 0x1ffffffn),
      randomTickets,
    };
  }

  return { backend: 'wasm', setSeed, setTickets, runBatch, runBatchRandom };
}

export function createSimKernel(initialSeed?: Uint32Array): SimKernel {
  try {
    return createWasmKernel(initialSeed);
  } catch {
    return createJsFallbackKernel(initialSeed);
  }
}
