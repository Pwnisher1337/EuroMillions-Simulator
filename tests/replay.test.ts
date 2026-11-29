import { describe, expect, it } from 'vitest';
import { BLOCK_SIZE, DOMAIN_DRAWS, deriveBlockSeed } from '../src/engine/prng';
import type { GameModeId } from '../src/modes/types';
import { SimStore } from '../src/store';

function makeStore(mode: GameModeId, randomEachDraw = false): SimStore {
  const store = new SimStore(12345);
  store.setTicketCount(12);
  store.enableSuperStar = true;
  store.gameMode = mode;
  store.setRandomEachDraw(randomEachDraw);
  store.resetRunState(false);
  return store;
}

function runInChunks(store: SimStore, total: number, chunk: number): SimStore {
  for (let done = 0; done < total; done += chunk) {
    store.runLocalDraws(Math.min(chunk, total - done));
  }
  return store;
}

function expectSameMoney(a: SimStore, b: SimStore): void {
  expect(a.totalDraws).toBe(b.totalDraws);
  expect(a.totalWonEMGross).toBeCloseTo(b.totalWonEMGross, 4);
  expect(a.totalEmTax).toBeCloseTo(b.totalEmTax, 4);
  expect(a.totalWonSC).toBeCloseTo(b.totalWonSC, 4);
  expect(a.totalWonSS).toBe(b.totalWonSS);
  expect(Array.from(a.ssHits)).toEqual(Array.from(b.ssHits));
  for (let i = 0; i < 12; i++) expect(a.tkWonGross[i]).toBeCloseTo(b.tkWonGross[i], 4);
}

describe('Replay payouts do not depend on simulation speed', () => {
  const total = BLOCK_SIZE + 30_000; // crosses a block boundary

  for (const mode of ['classic', 'sniper'] as const) {
    for (const randomEachDraw of [false, true]) {
      it(`${mode}, random each draw ${randomEachDraw}: same winnings for any chunk size`, () => {
        const whole = runInChunks(makeStore(mode, randomEachDraw), total, total);
        for (const chunk of [77_777, 1_000, 97]) {
          expectSameMoney(runInChunks(makeStore(mode, randomEachDraw), total, chunk), whole);
        }
      });
    }
  }

  it('single-draw steps match one large step', () => {
    const whole = runInChunks(makeStore('classic'), 3_000, 3_000);
    expectSameMoney(runInChunks(makeStore('classic'), 3_000, 1), whole);
  });

  it('a warp worker block matches the same block run locally', () => {
    const local = runInChunks(makeStore('classic'), BLOCK_SIZE, 5_000);
    const warp = makeStore('classic');
    warp.localKernel.setSeed(deriveBlockSeed(warp.masterSeed, 0, DOMAIN_DRAWS));
    warp.commitBatchResult({ blockId: 0, ...warp.localKernel.runBatch(BLOCK_SIZE, true) });
    expectSameMoney(warp, local);
  });
});
