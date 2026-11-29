import type { RandomTicketMask } from './types';

export const WORKER_HEADER_LEN = 9;
export const WORKER_EM_OFFSET = 9;
export const WORKER_SC_OFFSET = 165;
export const WORKER_RANDOM_TICKETS_OFFSET = 201;

export interface DecodedWorkerBlock {
  blockId: number;
  drawsDone: number;
  hitTicket: number;
  mainLo: number;
  mainHi: number;
  starMask: number;
  scLo: number;
  scHi: number;
  emHits: Int32Array;
  scHits: Int32Array;
  emOffset: number;
  scOffset: number;
  randomTickets?: RandomTicketMask[];
}

export function createRandomTicketScratchPool(): RandomTicketMask[] {
  const pool: RandomTicketMask[] = new Array(12);
  for (let i = 0; i < 12; i++) {
    pool[i] = { lo: 0, hi: 0, starMask: 0 };
  }
  return pool;
}

export function decodeWorkerBlock(
  blockId: number,
  data: Int32Array,
  randomEachDraw: boolean,
  ticketCount: number,
  scratchPool: RandomTicketMask[],
  scratchView: RandomTicketMask[]
): DecodedWorkerBlock {
  let randomTickets: RandomTicketMask[] | undefined;
  if (
    randomEachDraw &&
    data.length >= WORKER_RANDOM_TICKETS_OFFSET + ticketCount * 3
  ) {
    scratchView.length = ticketCount;
    for (let i = 0; i < ticketCount; i++) {
      const base = WORKER_RANDOM_TICKETS_OFFSET + i * 3;
      const slot = scratchPool[i];
      slot.lo = data[base];
      slot.hi = data[base + 1];
      slot.starMask = data[base + 2];
      scratchView[i] = slot;
    }
    randomTickets = scratchView;
  }

  return {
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
    emOffset: WORKER_EM_OFFSET,
    scOffset: WORKER_SC_OFFSET,
    randomTickets,
  };
}
