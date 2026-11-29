import { BLOCK_SIZE } from '../engine/prng';
import type { RandomTicketMask } from '../engine/types';
import type { WorkerPool } from '../engine/workerPool';
import {
  createRandomTicketScratchPool,
  decodeWorkerBlock,
} from '../engine/workerProtocol';
import { LIFETIME_DRAWS } from '../model/tiers';
import type { SimStore, SpeedMetric } from '../store';
import { formatBestHitTier, formatInt } from '../ui/format';

export interface BatchOutcome {
  draws: number;
  spentDelta: number;
  wonDelta: number;
  bestHit: string | null;
}

export interface SimRunnerCallbacks {
  onStart(): void;
  onStop(completed: boolean, avgRate: number): void;
  onFrame(forceFullRedraw: boolean): void;
  onSpeedUpdate(displayText: string): void;
  onComplete(): void;
  onLifetimeInstantFinished(): void;
}

export class SimRunner {
  private readonly store: SimStore;
  private readonly workerPool: WorkerPool;
  private readonly cb: SimRunnerCallbacks;

  private rafId: number | null = null;
  private runStartTime = 0;
  private drawsAtRunStart = 0;
  private lastSpeedCheckTime = 0;
  private drawsSinceLastCheck = 0;
  private currentDrawsPerSec = 0;
  private lastFrameTime = 0;
  private speedCarryDraws = 0;
  private lastRenderedDraws = -1;

  private readonly prevEmHits = new Float64Array(13);
  private readonly prevScHits = new Float64Array(3);
  private readonly randomScratchPool = createRandomTicketScratchPool();
  private readonly randomScratchView: RandomTicketMask[] = [];

  constructor(store: SimStore, workerPool: WorkerPool, cb: SimRunnerCallbacks) {
    this.store = store;
    this.workerPool = workerPool;
    this.cb = cb;
  }

  canUseWorkersNow(): boolean {
    return (
      this.workerPool.available &&
      this.store.speedMetric === 'warp' &&
      // Bankroll needs per-draw accounting. Lifetime stops mid-block, and workers
      // only report hit totals for whole blocks, so both run locally.
      this.store.gameMode !== 'bankroll' &&
      this.store.gameMode !== 'lifetime' &&
      this.store.drawsInCurrentBlock === 0
    );
  }

  syncTickets(): void {
    this.workerPool.setTickets(this.store.tickets);
  }

  markUiDirty(): void {
    this.lastRenderedDraws = -1;
  }

  start(): void {
    this.store.isRunning = true;
    const now = performance.now();
    this.runStartTime = now;
    this.drawsAtRunStart = this.store.totalDraws;
    this.lastSpeedCheckTime = now;
    this.lastFrameTime = now;
    this.drawsSinceLastCheck = 0;
    this.speedCarryDraws = 0;
    this.lastRenderedDraws = this.store.totalDraws;

    this.cb.onStart();

    if (this.canUseWorkersNow()) {
      this.startWorkerWarp();
    }

    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(completed = false): void {
    const finishTime = performance.now();
    this.store.isRunning = false;
    this.workerPool.halt();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const runDraws = this.store.totalDraws - this.drawsAtRunStart;
    const elapsedSec = Math.max(0.001, (finishTime - this.runStartTime) / 1000);
    const avgRate =
      runDraws > 0 ? Math.round(runDraws / elapsedSec) : this.currentDrawsPerSec;

    this.cb.onStop(completed, avgRate);
  }

  handleSpeedChanged(prevMetric: SpeedMetric, nextMetric: SpeedMetric): void {
    if (!this.store.isRunning) return;
    if (prevMetric === 'warp' && nextMetric !== 'warp') {
      this.workerPool.halt();
    } else if (
      prevMetric !== 'warp' &&
      nextMetric === 'warp' &&
      this.canUseWorkersNow()
    ) {
      this.startWorkerWarp();
    }
    this.lastSpeedCheckTime = performance.now();
    this.drawsSinceLastCheck = 0;
    this.speedCarryDraws = 0;
  }

  stepOne(): void {
    if (this.store.isRunning || this.store.completionReason !== 'none') return;
    this.runStartTime = performance.now() - 1;
    this.drawsAtRunStart = this.store.totalDraws;
    this.store.runLocalDraws(1);
    this.lastRenderedDraws = this.store.totalDraws;
    this.cb.onFrame(true);
    if (this.store.completionReason !== 'none') {
      this.cb.onComplete();
    }
  }

  runSimpleBatch(draws: number): BatchOutcome | null {
    if (this.store.isRunning) return null;
    this.runStartTime = performance.now() - 1;
    this.drawsAtRunStart = this.store.totalDraws;
    const prevSpent = this.store.totalSpent;
    const prevWon = this.store.getEffectiveTotalWon();
    const prevDraws = this.store.totalDraws;
    this.prevEmHits.set(this.store.emHits);
    this.prevScHits.set(this.store.scHits);
    this.store.runLocalDraws(draws);
    const done = this.store.totalDraws - prevDraws;
    const spentDelta = this.store.totalSpent - prevSpent;
    const wonDelta = this.store.getEffectiveTotalWon() - prevWon;
    const bestHit = this.computeBatchBestHit();
    this.lastRenderedDraws = this.store.totalDraws;
    return { draws: done, spentDelta, wonDelta, bestHit };
  }

  runLifetimeInstant(): void {
    this.runStartTime = performance.now() - 1;
    this.drawsAtRunStart = 0;
    this.store.runLocalDraws(LIFETIME_DRAWS);
    this.lastRenderedDraws = this.store.totalDraws;
    this.cb.onFrame(true);
    if (this.store.completionReason === 'jackpot') {
      this.cb.onComplete();
      return;
    }
    if (
      this.store.gameMode === 'lifetime' &&
      this.store.totalDraws >= LIFETIME_DRAWS
    ) {
      this.store.completionReason = 'lifetime_complete';
      this.cb.onComplete();
      return;
    }
    this.cb.onLifetimeInstantFinished();
  }

  private computeBatchBestHit(): string | null {
    let bestEm = 99;
    for (let i = 0; i < this.store.emHits.length; i++) {
      if (this.store.emHits[i] > this.prevEmHits[i]) {
        bestEm = i;
        break;
      }
    }
    let bestSc = 99;
    for (let i = 0; i < this.store.scHits.length; i++) {
      if (this.store.scHits[i] > this.prevScHits[i]) {
        bestSc = i;
        break;
      }
    }
    return formatBestHitTier(bestEm, bestSc);
  }

  private startWorkerWarp(): void {
    if (!this.workerPool.available) return;
    this.workerPool.start({
      masterSeed: this.store.masterSeed,
      startBlockId: this.store.currentBlockId,
      blockSize: BLOCK_SIZE,
      stopOnJackpot: true,
      randomEachDraw: this.store.randomEachDraw,
      ticketCount: this.store.ticketCount,
      onCommit: (blockId, data) => {
        if (!this.store.isRunning || this.store.speedMetric !== 'warp') return false;
        const decoded = decodeWorkerBlock(
          blockId,
          data,
          this.store.randomEachDraw,
          this.store.ticketCount,
          this.randomScratchPool,
          this.randomScratchView
        );
        this.store.commitBatchResult(decoded);
        this.drawsSinceLastCheck += decoded.drawsDone;
        this.store.currentBlockId = blockId + 1;
        this.store.drawsInCurrentBlock = 0;

        if (this.store.completionReason !== 'none') {
          this.cb.onComplete();
          return false;
        }
        return true;
      },
    });
  }

  private readonly tick = (now: number): void => {
    if (!this.store.isRunning) return;

    const dt =
      this.lastFrameTime > 0
        ? Math.min(100, Math.max(1, now - this.lastFrameTime))
        : 16.67;
    this.lastFrameTime = now;

    if (this.store.speedMetric === 'warp') {
      if (this.canUseWorkersNow()) {
        if (this.store.totalDraws !== this.lastRenderedDraws) {
          this.lastRenderedDraws = this.store.totalDraws;
          this.cb.onFrame(false);
        }
      } else {
        // Bankroll mode or partial block alignment runs frame-budgeted locally
        const budgetMs = Math.max(3, Math.min(12, dt * 0.72));
        const deadline = performance.now() + budgetMs;
        while (this.store.completionReason === 'none' && performance.now() < deadline) {
          const chunk =
            this.store.gameMode === 'bankroll'
              ? 250
              : Math.min(50_000, BLOCK_SIZE - this.store.drawsInCurrentBlock);
          const done = this.store.runLocalDraws(chunk);
          this.drawsSinceLastCheck += done;
          if (done === 0) break;
          if (this.canUseWorkersNow()) {
            this.startWorkerWarp();
            break;
          }
        }
        if (this.store.totalDraws !== this.lastRenderedDraws) {
          this.lastRenderedDraws = this.store.totalDraws;
          this.cb.onFrame(false);
        }
      }
    } else {
      const targetDps = this.store.getTargetDrawsPerSec();
      this.speedCarryDraws += (dt / 1000) * targetDps;
      let toRun = Math.floor(this.speedCarryDraws);
      if (toRun > 0) {
        this.speedCarryDraws -= toRun;
        if (toRun <= 20_000) {
          this.drawsSinceLastCheck += this.store.runLocalDraws(toRun);
        } else {
          const deadline = performance.now() + 12;
          while (toRun > 0 && this.store.completionReason === 'none') {
            const chunk = Math.min(toRun, 20_000);
            const done = this.store.runLocalDraws(chunk);
            this.drawsSinceLastCheck += done;
            toRun -= chunk;
            if (done === 0 || (toRun > 0 && performance.now() >= deadline)) {
              this.speedCarryDraws = 0;
              break;
            }
          }
        }
        if (this.store.totalDraws !== this.lastRenderedDraws) {
          this.lastRenderedDraws = this.store.totalDraws;
          this.cb.onFrame(targetDps <= 12);
        }
      }
    }

    const elapsed = now - this.lastSpeedCheckTime;
    if (elapsed >= 120) {
      const targetDps = this.store.getTargetDrawsPerSec();
      if (this.store.speedMetric !== 'warp' && targetDps < 20) {
        this.cb.onSpeedUpdate(
          targetDps < 10 ? targetDps.toFixed(1) : String(Math.round(targetDps))
        );
      } else {
        this.currentDrawsPerSec = Math.round((this.drawsSinceLastCheck / elapsed) * 1000);
        this.cb.onSpeedUpdate(formatInt(this.currentDrawsPerSec));
      }
      this.drawsSinceLastCheck = 0;
      this.lastSpeedCheckTime = now;
    }

    if (this.store.completionReason !== 'none') {
      this.cb.onComplete();
      return;
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
