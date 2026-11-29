import { DOMAIN_DRAWS, deriveBlockSeed } from './prng';
import { createSimKernel } from './wasmKernel';
import type { Ticket } from './types';
import {
  WORKER_EM_OFFSET,
  WORKER_RANDOM_TICKETS_OFFSET,
  WORKER_SC_OFFSET,
} from './workerProtocol';

export type WorkerInMessage =
  | { type: 'init'; tickets: Ticket[] }
  | { type: 'tickets'; tickets: Ticket[] }
  | { type: 'epoch'; epoch: number }
  | {
      type: 'batch';
      epoch: number;
      masterSeed: number;
      blockId: number;
      count: number;
      stopOnJackpot: boolean;
      randomEachDraw?: boolean;
      ticketCount?: number;
    };

const kernel = createSimKernel();
let activeEpoch = -1;

self.onmessage = (event: MessageEvent<WorkerInMessage>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    kernel.setTickets(msg.tickets);
  } else if (msg.type === 'tickets') {
    kernel.setTickets(msg.tickets);
  } else if (msg.type === 'epoch') {
    activeEpoch = msg.epoch;
  } else if (msg.type === 'batch') {
    if (msg.epoch !== activeEpoch) return;
    kernel.setSeed(deriveBlockSeed(msg.masterSeed, msg.blockId, DOMAIN_DRAWS));
    const tkCount = Math.max(1, Math.min(12, msg.ticketCount ?? 12));
    const res = msg.randomEachDraw
      ? kernel.runBatchRandom(msg.count, tkCount, msg.stopOnJackpot)
      : kernel.runBatch(msg.count, msg.stopOnJackpot);
    if (msg.epoch !== activeEpoch) return;

    const rTickets = msg.randomEachDraw && res.randomTickets ? res.randomTickets : null;
    const out = new Int32Array(
      WORKER_RANDOM_TICKETS_OFFSET + (rTickets ? rTickets.length * 3 : 0)
    ); // 9 header + 156 EM + 36 SC + optional randomTickets
    out[0] = msg.epoch;
    out[1] = msg.blockId;
    out[2] = res.drawsDone;
    out[3] = res.hitTicket;
    out[4] = res.mainLo;
    out[5] = res.mainHi;
    out[6] = res.starMask;
    out[7] = res.scLo;
    out[8] = res.scHi;
    out.set(res.emHits, WORKER_EM_OFFSET);
    out.set(res.scHits, WORKER_SC_OFFSET);
    if (rTickets) {
      for (let i = 0; i < rTickets.length; i++) {
        const base = WORKER_RANDOM_TICKETS_OFFSET + i * 3;
        out[base] = rTickets[i].lo;
        out[base + 1] = rTickets[i].hi;
        out[base + 2] = rTickets[i].starMask;
      }
    }
    self.postMessage(out, [out.buffer]);
  }
};
