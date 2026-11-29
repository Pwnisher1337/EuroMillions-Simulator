import { BLOCK_SIZE } from './prng';
import type { Ticket } from './types';

export type CommitBlockCallback = (blockId: number, data: Int32Array) => boolean;

/**
 * Pure block reorder & sequential commit buffer.
 * Ensures out-of-order multi-core blocks are committed identically to single-thread execution.
 */
export class OrderedBlockCommitter {
  private nextCommitBlock = 0;
  private winningBlockId = Infinity;
  private readonly pending = new Map<number, Int32Array>();

  reset(startBlockId = 0): void {
    this.nextCommitBlock = startBlockId;
    this.winningBlockId = Infinity;
    this.pending.clear();
  }

  get hasWinner(): boolean {
    return this.winningBlockId !== Infinity;
  }

  push(data: Int32Array, onCommit: CommitBlockCallback): { halted: boolean; canDispatchMore: boolean } {
    const blockId = data[1];
    if (blockId > this.winningBlockId || blockId < this.nextCommitBlock) {
      return { halted: false, canDispatchMore: this.winningBlockId === Infinity };
    }

    const hitTicket = data[3];
    if (hitTicket !== -1 && blockId < this.winningBlockId) {
      this.winningBlockId = blockId;
    }

    this.pending.set(blockId, data);

    while (this.pending.has(this.nextCommitBlock) && this.nextCommitBlock <= this.winningBlockId) {
      const blk = this.pending.get(this.nextCommitBlock)!;
      this.pending.delete(this.nextCommitBlock);
      const committedId = this.nextCommitBlock;
      this.nextCommitBlock++;

      const keepGoing = onCommit(committedId, blk);
      if (!keepGoing) {
        return { halted: true, canDispatchMore: false };
      }
    }

    return { halted: false, canDispatchMore: this.winningBlockId === Infinity };
  }
}

export class WorkerPool {
  readonly threadCount: number;
  readonly available: boolean;
  private readonly workers: Worker[] = [];
  private readonly committer = new OrderedBlockCommitter();
  private runEpoch = 0;
  private nextDispatchBlock = 0;
  private activeMasterSeed = 1;
  private activeBlockSize = BLOCK_SIZE;
  private activeEndBlockExclusive = Infinity;
  private activeStopOnJackpot = true;
  private activeRandomEachDraw = false;
  private activeTicketCount = 12;
  private onCommit: CommitBlockCallback | null = null;

  constructor(initialTickets: Ticket[]) {
    let threads = 1;
    try {
      threads = Math.max(1, Math.min(navigator.hardwareConcurrency || 4, 24));
      for (let i = 0; i < threads; i++) {
        const w = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<Int32Array>) => this.handleWorkerResult(w, e.data);
        w.onerror = () => {
          // If worker creation or module loading fails in a restricted host, fall back gracefully
          this.halt();
        };
        w.postMessage({ type: 'init', tickets: initialTickets });
        this.workers.push(w);
      }
    } catch {
      this.workers.length = 0;
    }
    this.threadCount = this.workers.length;
    this.available = this.workers.length > 0;
  }

  setTickets(tickets: Ticket[]): void {
    for (const w of this.workers) {
      w.postMessage({ type: 'tickets', tickets });
    }
  }

  start(opts: {
    masterSeed: number;
    startBlockId: number;
    blockSize?: number;
    maxBlocks?: number;
    stopOnJackpot?: boolean;
    randomEachDraw?: boolean;
    ticketCount?: number;
    onCommit: CommitBlockCallback;
  }): void {
    if (!this.available) return;
    this.runEpoch++;
    this.activeMasterSeed = opts.masterSeed >>> 0;
    this.nextDispatchBlock = opts.startBlockId;
    this.activeBlockSize = opts.blockSize ?? BLOCK_SIZE;
    this.activeEndBlockExclusive =
      opts.maxBlocks === undefined || opts.maxBlocks === Infinity
        ? Infinity
        : opts.startBlockId + opts.maxBlocks;
    this.activeStopOnJackpot = opts.stopOnJackpot ?? true;
    this.activeRandomEachDraw = opts.randomEachDraw ?? false;
    this.activeTicketCount = opts.ticketCount ?? 12;
    this.onCommit = opts.onCommit;
    this.committer.reset(opts.startBlockId);

    for (const w of this.workers) {
      w.postMessage({ type: 'epoch', epoch: this.runEpoch });
      // Double-buffer 2 sequential blocks per worker to eliminate postMessage idle gaps
      for (let slot = 0; slot < 2; slot++) {
        if (this.nextDispatchBlock < this.activeEndBlockExclusive) {
          w.postMessage({
            type: 'batch',
            epoch: this.runEpoch,
            masterSeed: this.activeMasterSeed,
            blockId: this.nextDispatchBlock++,
            count: this.activeBlockSize,
            stopOnJackpot: this.activeStopOnJackpot,
            randomEachDraw: this.activeRandomEachDraw,
            ticketCount: this.activeTicketCount,
          });
        }
      }
    }
  }

  halt(): void {
    this.runEpoch++;
    this.committer.reset(0);
    this.onCommit = null;
    for (const w of this.workers) {
      w.postMessage({ type: 'epoch', epoch: this.runEpoch });
    }
  }

  dispose(): void {
    this.halt();
    for (const w of this.workers) {
      w.terminate();
    }
    this.workers.length = 0;
  }

  private handleWorkerResult(worker: Worker, data: Int32Array): void {
    if (data[0] !== this.runEpoch || !this.onCommit) return;

    const { halted, canDispatchMore } = this.committer.push(data, this.onCommit);
    if (halted) {
      this.halt();
      return;
    }

    if (canDispatchMore && this.nextDispatchBlock < this.activeEndBlockExclusive) {
      worker.postMessage({
        type: 'batch',
        epoch: this.runEpoch,
        masterSeed: this.activeMasterSeed,
        blockId: this.nextDispatchBlock++,
        count: this.activeBlockSize,
        stopOnJackpot: this.activeStopOnJackpot,
        randomEachDraw: this.activeRandomEachDraw,
        ticketCount: this.activeTicketCount,
      });
    }
  }
}
