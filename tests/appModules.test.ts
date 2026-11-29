import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hydrateStore, loadInitialUiMode } from '../src/app/bootstrap';
import type { RandomTicketMask } from '../src/engine/types';
import { WorkerPool } from '../src/engine/workerPool';
import {
  WORKER_EM_OFFSET,
  WORKER_RANDOM_TICKETS_OFFSET,
  WORKER_SC_OFFSET,
  createRandomTicketScratchPool,
  decodeWorkerBlock,
} from '../src/engine/workerProtocol';
import { getAllLocaleKeys } from '../src/i18n/locales';
import { DEFAULT_SETTINGS } from '../src/settings';
import type { ReplayConfig } from '../src/share/urlCodec';
import { formatBestHitTier } from '../src/ui/format';

describe('workerProtocol decoding & scratch reuse', () => {
  it('decodes header, offsets, and omits randomTickets when randomEachDraw is false', () => {
    const buf = new Int32Array(WORKER_RANDOM_TICKETS_OFFSET);
    buf[2] = 25_000;
    buf[3] = 2;
    buf[4] = 111;
    buf[5] = 222;
    buf[6] = 33;
    buf[7] = 444;
    buf[8] = 555;

    const pool = createRandomTicketScratchPool();
    const view: RandomTicketMask[] = [];
    const decoded = decodeWorkerBlock(7, buf, false, 3, pool, view);

    expect(decoded.blockId).toBe(7);
    expect(decoded.drawsDone).toBe(25_000);
    expect(decoded.hitTicket).toBe(2);
    expect(decoded.mainLo).toBe(111);
    expect(decoded.mainHi).toBe(222);
    expect(decoded.starMask).toBe(33);
    expect(decoded.scLo).toBe(444);
    expect(decoded.scHi).toBe(555);
    expect(decoded.emOffset).toBe(WORKER_EM_OFFSET);
    expect(decoded.scOffset).toBe(WORKER_SC_OFFSET);
    expect(decoded.randomTickets).toBeUndefined();
  });

  it('reuses scratch pool and adjusts view length to exact ticketCount when randomEachDraw is true', () => {
    const pool = createRandomTicketScratchPool();
    const view: RandomTicketMask[] = [];

    const buf4 = new Int32Array(WORKER_RANDOM_TICKETS_OFFSET + 4 * 3);
    buf4[2] = 1000;
    buf4[3] = -1;
    for (let i = 0; i < 4; i++) {
      const base = WORKER_RANDOM_TICKETS_OFFSET + i * 3;
      buf4[base] = 10 + i;
      buf4[base + 1] = 20 + i;
      buf4[base + 2] = 30 + i;
    }

    const decoded4 = decodeWorkerBlock(1, buf4, true, 4, pool, view);
    expect(decoded4.randomTickets).toBe(view);
    expect(decoded4.randomTickets).toHaveLength(4);
    expect(decoded4.randomTickets![3]).toEqual({ lo: 13, hi: 23, starMask: 33 });

    const buf2 = new Int32Array(WORKER_RANDOM_TICKETS_OFFSET + 2 * 3);
    buf2[2] = 500;
    buf2[3] = -1;
    buf2[WORKER_RANDOM_TICKETS_OFFSET] = 99;
    buf2[WORKER_RANDOM_TICKETS_OFFSET + 1] = 88;
    buf2[WORKER_RANDOM_TICKETS_OFFSET + 2] = 77;
    buf2[WORKER_RANDOM_TICKETS_OFFSET + 3] = 66;
    buf2[WORKER_RANDOM_TICKETS_OFFSET + 4] = 55;
    buf2[WORKER_RANDOM_TICKETS_OFFSET + 5] = 44;

    const decoded2 = decodeWorkerBlock(2, buf2, true, 2, pool, view);
    expect(decoded2.randomTickets).toBe(view);
    expect(decoded2.randomTickets).toHaveLength(2);
    expect(decoded2.randomTickets![0]).toBe(pool[0]);
    expect(decoded2.randomTickets![0]).toEqual({ lo: 99, hi: 88, starMask: 77 });
    expect(decoded2.randomTickets![1]).toEqual({ lo: 66, hi: 55, starMask: 44 });
  });
});

describe('formatBestHitTier', () => {
  it('formats null, EM-only, SC-only, and higher-mean wins consistently', () => {
    expect(formatBestHitTier(99, 99)).toBeNull();
    expect(formatBestHitTier(12, 99)).toBe('2+0★');
    expect(formatBestHitTier(99, 2)).toBe('3 (2nd)');
    // SC 3-match (~26.5 CHF) beats EM 2+0 (~3.85 CHF)
    expect(formatBestHitTier(12, 2)).toBe('3 (2nd)');
    // EM 4+2★ (~1,300 CHF) beats SC 4-match (~790 CHF)
    expect(formatBestHitTier(3, 1)).toBe('4+2★');
  });
});

describe('bootstrap hydration & UI mode selection', () => {
  it('hydrates defaults with 3 tickets and settings Swiss tax when replay is null', () => {
    const store = hydrateStore({ ...DEFAULT_SETTINGS, applySwissTax: false, etfAnnualReturn: 0.08 }, null);
    expect(store.ticketCount).toBe(3);
    expect(store.applySwissTax).toBe(false);
    expect(store.etfAnnualReturn).toBe(0.08);
    expect(loadInitialUiMode(null)).toBe('simple');
  });

  it('hydrates replay config accurately and selects advanced UI mode for bankroll/sniper', () => {
    const replay: ReplayConfig = {
      seed: 0x1234abcd,
      ticketCount: 5,
      mode: 'sniper',
      applySwissTax: false,
      enableSuperStar: true,
      superStarCount: 2,
      sniperThreshold: 200_000_000,
      customTickets: [{ slot: 0, main: [1, 2, 3, 4, 5], stars: [1, 2] }],
    };

    expect(loadInitialUiMode(replay)).toBe('advanced');

    const store = hydrateStore(DEFAULT_SETTINGS, replay);
    expect(store.masterSeed).toBe(0x1234abcd);
    expect(store.gameMode).toBe('sniper');
    expect(store.applySwissTax).toBe(false);
    expect(store.enableSuperStar).toBe(true);
    expect(store.superStarCount).toBe(2);
    expect(store.sniperThreshold).toBe(200_000_000);
    expect(store.ticketCount).toBe(5);
    expect(store.tickets[0].main).toEqual([1, 2, 3, 4, 5]);
    expect(store.tickets[0].stars).toEqual([1, 2]);
    expect(store.tickets[0].isCustom).toBe(true);
  });

  it('hydrates randomEachDraw replay flag', () => {
    const replay: ReplayConfig = {
      seed: 0x99887766,
      ticketCount: 4,
      mode: 'bankroll',
      applySwissTax: true,
      enableSuperStar: false,
      bankrollStart: 10000,
      randomEachDraw: true,
    };

    expect(loadInitialUiMode(replay)).toBe('advanced');

    const store = hydrateStore(DEFAULT_SETTINGS, replay);
    expect(store.gameMode).toBe('bankroll');
    expect(store.bankrollStart).toBe(10000);
    expect(store.randomEachDraw).toBe(true);
    expect(store.ticketCount).toBe(4);
  });
});

describe('WorkerPool lazy initialization in non-Worker environments', () => {
  it('safely reports unavailable and rejects start without throwing when Worker is absent', () => {
    const pool = new WorkerPool([]);
    expect(pool.available).toBe(false);
    expect(pool.threadCount).toBe(0);
    pool.setTickets([]);
    const started = pool.start({
      masterSeed: 1,
      startBlockId: 0,
      onCommit: () => true,
    });
    expect(started).toBe(false);
    pool.dispose();
  });
});

describe('index.html data-i18n attributes', () => {
  it('references only valid locale keys', () => {
    const htmlPath = path.resolve(process.cwd(), 'index.html');
    const html = fs.readFileSync(htmlPath, 'utf8');
    const validKeys = new Set<string>(getAllLocaleKeys());
    const matches = Array.from(html.matchAll(/data-i18n="([^"]+)"/g));

    expect(matches.length).toBeGreaterThanOrEqual(58);
    for (const m of matches) {
      expect(validKeys.has(m[1]), `Invalid data-i18n key: ${m[1]}`).toBe(true);
    }
  });
});
