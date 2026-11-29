import { DOMAIN_DRAWS, deriveBlockSeed } from './prng';
import { createSimKernel } from './wasmKernel';
import type { Ticket } from './types';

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
    const res = kernel.runBatch(msg.count, msg.stopOnJackpot);
    if (msg.epoch !== activeEpoch) return;

    const out = new Int32Array(201); // 9 header + 156 EM + 36 SC
    out[0] = msg.epoch;
    out[1] = msg.blockId;
    out[2] = res.drawsDone;
    out[3] = res.hitTicket;
    out[4] = res.mainLo;
    out[5] = res.mainHi;
    out[6] = res.starMask;
    out[7] = res.scLo;
    out[8] = res.scHi;
    out.set(res.emHits, 9);
    out.set(res.scHits, 165);
    self.postMessage(out, [out.buffer]);
  }
};
