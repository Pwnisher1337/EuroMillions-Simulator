import { describe, expect, it } from 'vitest';
import { createJsFallbackKernel } from '../src/engine/jsFallbackKernel';
import { BLOCK_SIZE, DOMAIN_DRAWS, arraysToMasks, deriveBlockSeed } from '../src/engine/prng';
import type { Ticket } from '../src/engine/types';
import { createWasmKernel } from '../src/engine/wasmKernel';
import { OrderedBlockCommitter } from '../src/engine/workerPool';
import { decodeReplayHash, encodeReplayHash } from '../src/share/urlCodec';
import { SimStore } from '../src/store';

function makeSampleTickets(): Ticket[] {
  const defs = [
    { main: [3, 12, 24, 37, 48], stars: [2, 9] },
    { main: [1, 7, 19, 31, 44], stars: [4, 11] },
    { main: [5, 14, 22, 35, 49], stars: [1, 7] },
    { main: [8, 16, 28, 39, 50], stars: [6, 12] },
  ];
  return defs.map((d) => {
    const { lo, hi, starMask } = arraysToMasks(d.main, d.stars);
    return { ...d, lo, hi, starMask, isCustom: true };
  });
}

describe('Determinism & Replay Verification', () => {
  it('guarantees bit-for-bit parity between 64-bit WASM kernel and JS fallback kernel', () => {
    const tickets = makeSampleTickets();
    const seeds = [0x11223344, 0xdeadbeef, 0x7f92a1c4];

    for (const masterSeed of seeds) {
      for (const blockId of [0, 1, 17]) {
        const seed4 = deriveBlockSeed(masterSeed, blockId, DOMAIN_DRAWS);
        const wasm = createWasmKernel(seed4);
        const js = createJsFallbackKernel(seed4);
        wasm.setTickets(tickets);
        js.setTickets(tickets);

        const rWasm = wasm.runBatch(50_000, true);
        const rJs = js.runBatch(50_000, true);

        expect(rWasm.drawsDone).toBe(rJs.drawsDone);
        expect(rWasm.hitTicket).toBe(rJs.hitTicket);
        expect(rWasm.mainLo).toBe(rJs.mainLo);
        expect(rWasm.mainHi).toBe(rJs.mainHi);
        expect(rWasm.starMask).toBe(rJs.starMask);
        expect(rWasm.scLo).toBe(rJs.scLo);
        expect(rWasm.scHi).toBe(rJs.scHi);
        expect(Array.from(rWasm.emHits)).toEqual(Array.from(rJs.emHits));
        expect(Array.from(rWasm.scHits)).toEqual(Array.from(rJs.scHits));
      }
    }
  });

  it('produces identical outcomes whether run sequentially on 1 thread or out-of-order across 16 workers', () => {
    const masterSeed = 0x7f92a1c4;
    const totalBlocks = 16;
    const blockCount = 10_000;

    // 1. Sequential 1-thread store execution (with custom smaller block check via committer)
    const seqStore = new SimStore(masterSeed);
    seqStore.enableSuperStar = true;
    seqStore.setTicketCount(12);
    seqStore.resetRunState(false);

    const workerKernel = createWasmKernel();
    workerKernel.setTickets(seqStore.tickets);

    // Produce 16 blocks out-of-order (simulating 16 threads finishing in reverse/shuffled order)
    const packets: Int32Array[] = [];
    for (let b = 0; b < totalBlocks; b++) {
      workerKernel.setSeed(deriveBlockSeed(masterSeed, b, DOMAIN_DRAWS));
      const res = workerKernel.runBatch(blockCount, true);
      const out = new Int32Array(201);
      out[0] = 1;
      out[1] = b;
      out[2] = res.drawsDone;
      out[3] = res.hitTicket;
      out[4] = res.mainLo;
      out[5] = res.mainHi;
      out[6] = res.starMask;
      out[7] = res.scLo;
      out[8] = res.scHi;
      out.set(res.emHits, 9);
      out.set(res.scHits, 165);
      packets.push(out);

      seqStore.commitBatchResult({
        blockId: b,
        drawsDone: res.drawsDone,
        hitTicket: res.hitTicket,
        mainLo: res.mainLo,
        mainHi: res.mainHi,
        starMask: res.starMask,
        scLo: res.scLo,
        scHi: res.scHi,
        emHits: res.emHits,
        scHits: res.scHits,
      });
    }

    // 2. Shuffle packets completely to simulate out-of-order 16-core arrival
    const shuffled = [
      packets[5], packets[15], packets[2], packets[9],
      packets[0], packets[14], packets[7], packets[1],
      packets[12], packets[3], packets[10], packets[6],
      packets[13], packets[4], packets[11], packets[8],
    ];

    const mtStore = new SimStore(masterSeed);
    mtStore.enableSuperStar = true;
    mtStore.setTicketCount(12);
    mtStore.resetRunState(false);

    const committer = new OrderedBlockCommitter();
    committer.reset(0);

    for (const pkt of shuffled) {
      committer.push(pkt, (blockId, data) => {
        mtStore.commitBatchResult({
          blockId,
          drawsDone: data[2],
          hitTicket: data[3],
          mainLo: data[4],
          mainHi: data[5],
          starMask: data[6],
          scLo: data[7],
          scHi: data[8],
          emHits: data,
          scHits: data,
          emOffset: 9,
          scOffset: 165,
        });
        return true;
      });
    }

    expect(mtStore.totalDraws).toBe(seqStore.totalDraws);
    expect(mtStore.totalSpent).toBe(seqStore.totalSpent);
    expect(mtStore.getEffectiveTotalWon()).toBe(seqStore.getEffectiveTotalWon());
    expect(mtStore.totalWonSC).toBe(seqStore.totalWonSC);
    expect(mtStore.totalWonSS).toBe(seqStore.totalWonSS);
    expect(Array.from(mtStore.emHits)).toEqual(Array.from(seqStore.emHits));
    expect(Array.from(mtStore.scHits)).toEqual(Array.from(seqStore.scHits));
    expect(Array.from(mtStore.ssHits)).toEqual(Array.from(seqStore.ssHits));
    expect(mtStore.tickets).toEqual(seqStore.tickets);
  });

  it('matches local step-by-step execution across block boundaries with full-block execution', () => {
    const seed = 0x42424242;
    const storeA = new SimStore(seed);
    const storeB = new SimStore(seed);

    // Run 1 block at once on A vs 200k steps in small uneven chunks on B
    storeA.runLocalDraws(BLOCK_SIZE);
    storeB.runLocalDraws(12_345);
    storeB.runLocalDraws(87_655);
    storeB.runLocalDraws(100_000);

    expect(storeB.totalDraws).toBe(storeA.totalDraws);
    expect(Array.from(storeB.emHits)).toEqual(Array.from(storeA.emHits));
    expect(Array.from(storeB.scHits)).toEqual(Array.from(storeA.scHits));
    expect(storeB.latestDraw).toEqual(storeA.latestDraw);
  });

  it('round-trips replay configuration through URL hash and supports query parameters', () => {
    const cfg = {
      seed: 0x7f92a1c4,
      ticketCount: 8,
      mode: 'sniper' as const,
      applySwissTax: true,
      enableSuperStar: true,
      sniperThreshold: 200_000_000,
      customTickets: [
        { slot: 0, main: [3, 11, 25, 39, 47], stars: [2, 10] },
        { slot: 4, main: [1, 2, 3, 4, 5], stars: [1, 2] },
      ],
    };

    const hash = encodeReplayHash(cfg);
    const decoded = decodeReplayHash(hash);
    expect(decoded).toEqual(cfg);

    const queryDecoded = decodeReplayHash('?seed=7f92a1c4&t=12&mode=classic');
    expect(queryDecoded).toEqual({
      seed: 0x7f92a1c4,
      ticketCount: 12,
      mode: 'classic',
      applySwissTax: true,
      enableSuperStar: false,
    });
  });

  it('guarantees bit-for-bit parity between WASM and JS fallback for runBatchRandom', () => {
    const seeds = [0x11223344, 0xdeadbeef, 0x7f92a1c4];
    for (const masterSeed of seeds) {
      for (const blockId of [0, 2]) {
        for (const ticketCount of [1, 3, 12]) {
          const seed4 = deriveBlockSeed(masterSeed, blockId, DOMAIN_DRAWS);
          const wasm = createWasmKernel(seed4);
          const js = createJsFallbackKernel(seed4);

          const rWasm = wasm.runBatchRandom(5_000, ticketCount, true);
          const rJs = js.runBatchRandom(5_000, ticketCount, true);

          expect(rWasm.drawsDone).toBe(rJs.drawsDone);
          expect(rWasm.hitTicket).toBe(rJs.hitTicket);
          expect(rWasm.mainLo).toBe(rJs.mainLo);
          expect(rWasm.mainHi).toBe(rJs.mainHi);
          expect(rWasm.starMask).toBe(rJs.starMask);
          expect(rWasm.scLo).toBe(rJs.scLo);
          expect(rWasm.scHi).toBe(rJs.scHi);
          expect(Array.from(rWasm.emHits)).toEqual(Array.from(rJs.emHits));
          expect(Array.from(rWasm.scHits)).toEqual(Array.from(rJs.scHits));
          expect(rWasm.randomTickets).toEqual(rJs.randomTickets);
        }
      }
    }
  });

  it('regenerates tickets on every draw and keeps block vs chunked execution identical when randomEachDraw is enabled', () => {
    const seed = 0x5150cafe;
    const storeA = new SimStore(seed);
    storeA.setTicketCount(4);
    storeA.setRandomEachDraw(true);

    storeA.runLocalDraws(1);
    const snap1 = storeA.tickets.map((t) => `${t.lo}:${t.hi}:${t.starMask}`);
    storeA.runLocalDraws(1);
    const snap2 = storeA.tickets.map((t) => `${t.lo}:${t.hi}:${t.starMask}`);
    expect(snap2).not.toEqual(snap1);

    const storeFull = new SimStore(seed);
    storeFull.setTicketCount(4);
    storeFull.setRandomEachDraw(true);
    storeFull.runLocalDraws(20_000);

    const storeChunked = new SimStore(seed);
    storeChunked.setTicketCount(4);
    storeChunked.setRandomEachDraw(true);
    storeChunked.runLocalDraws(3_456);
    storeChunked.runLocalDraws(6_544);
    storeChunked.runLocalDraws(10_000);

    expect(storeChunked.totalDraws).toBe(storeFull.totalDraws);
    expect(Array.from(storeChunked.emHits)).toEqual(Array.from(storeFull.emHits));
    expect(Array.from(storeChunked.scHits)).toEqual(Array.from(storeFull.scHits));
    expect(storeChunked.latestDraw).toEqual(storeFull.latestDraw);
    expect(storeChunked.tickets).toEqual(storeFull.tickets);
  });
});
