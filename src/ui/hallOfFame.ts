import { t } from '../i18n/locales';
import { JACKPOT_BASE_ODDS } from '../model/tiers';
import type { GameModeId } from '../modes/types';
import type { ReplayConfig } from '../share/urlCodec';
import { formatCHF, formatInt, formatOrdinal, formatSeedHex } from './format';

const HOF_STORAGE_KEY = 'em_sim_hof_v1';
/**
 * 2: Lifetime-mode results before this version could be inflated (a warp run
 * paid a whole 200,000-draw block instead of 8,348 draws), so they are dropped.
 */
const HOF_SCHEMA = 2;

export interface JackpotRecord {
  id: string;
  seed: number;
  ticketCount: number;
  draws: number;
  years: number;
  quantile: number; // 0..1 on exponential CDF
  jackpotNet: number;
  netBalance: number;
  mode: GameModeId;
  timestamp: number;
  /** Full run settings, so a replay reproduces the same run. Missing on old records. */
  replay?: ReplayConfig;
}

export interface HallOfFameData {
  schema: number;
  jackpotRuns: JackpotRecord[];
  lifetimesCount: number;
  lifetimeJackpots: number;
  bestBankrollDraws: number;
  bestBankrollSeed: number;
}

function defaultData(): HallOfFameData {
  return {
    schema: HOF_SCHEMA,
    jackpotRuns: [],
    lifetimesCount: 0,
    lifetimeJackpots: 0,
    bestBankrollDraws: 0,
    bestBankrollSeed: 0,
  };
}

/** Validates stored data and upgrades older versions. Exported for tests. */
export function parseHallOfFameData(raw: unknown): {
  data: HallOfFameData;
  migrated: boolean;
} {
  const parsed = (raw && typeof raw === 'object' ? raw : {}) as Partial<HallOfFameData>;
  const data: HallOfFameData = {
    schema: HOF_SCHEMA,
    jackpotRuns: Array.isArray(parsed.jackpotRuns) ? parsed.jackpotRuns : [],
    lifetimesCount: Number(parsed.lifetimesCount) || 0,
    lifetimeJackpots: Number(parsed.lifetimeJackpots) || 0,
    bestBankrollDraws: Number(parsed.bestBankrollDraws) || 0,
    bestBankrollSeed: Number(parsed.bestBankrollSeed) || 0,
  };
  const migrated = (Number(parsed.schema) || 1) < HOF_SCHEMA;
  if (migrated) {
    const kept = data.jackpotRuns.filter((r) => r.mode !== 'lifetime');
    data.lifetimeJackpots = Math.max(
      0,
      data.lifetimeJackpots - (data.jackpotRuns.length - kept.length)
    );
    data.jackpotRuns = kept;
  }
  return { data, migrated };
}

export class HallOfFameUI {
  private data: HallOfFameData;
  private readonly onReplay: (rec: JackpotRecord) => void;

  private readonly elLuckiestVal = document.getElementById('hofLuckiestVal')!;
  private readonly elCursedVal = document.getElementById('hofCursedVal')!;
  private readonly elLifetimesVal = document.getElementById('hofLifetimesVal')!;
  private readonly elBestBankrollVal = document.getElementById('hofBestBankrollVal')!;
  private readonly elCurveSvg = document.getElementById('hofCurveSvg')!;
  private readonly elRunsList = document.getElementById('hofRunsList')!;
  private readonly elClearBtn = document.getElementById('hofClearBtn')!;

  constructor(onReplay: (rec: JackpotRecord) => void) {
    this.onReplay = onReplay;
    this.data = this.load();

    this.elClearBtn.addEventListener('click', () => {
      this.data = defaultData();
      this.save();
      this.render();
    });

    this.elRunsList.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-replay-id]');
      if (!btn) return;
      const rec = this.data.jackpotRuns.find((r) => r.id === btn.dataset.replayId);
      if (rec) this.onReplay(rec);
    });

    this.elCurveSvg.addEventListener('click', (e) => {
      const dot = (e.target as HTMLElement).closest<HTMLElement>('[data-replay-id]');
      if (!dot) return;
      const rec = this.data.jackpotRuns.find((r) => r.id === dot.dataset.replayId);
      if (rec) this.onReplay(rec);
    });
  }

  private load(): HallOfFameData {
    try {
      const raw = localStorage.getItem(HOF_STORAGE_KEY);
      if (!raw) return defaultData();
      const { data, migrated } = parseHallOfFameData(JSON.parse(raw));
      if (migrated) {
        this.data = data;
        this.save();
      }
      return data;
    } catch {
      return defaultData();
    }
  }

  private save(): void {
    try {
      localStorage.setItem(HOF_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore storage quota errors
    }
  }

  recordJackpotRun(params: {
    seed: number;
    ticketCount: number;
    draws: number;
    years: number;
    jackpotNet: number;
    netBalance: number;
    mode: GameModeId;
    replay: ReplayConfig;
  }): void {
    const p = params.ticketCount / JACKPOT_BASE_ODDS;
    const quantile = params.draws > 0 ? -Math.expm1(params.draws * Math.log1p(-p)) : 0;

    // Avoid duplicate entry if same seed + draws replayed
    const exists = this.data.jackpotRuns.some(
      (r) => r.seed === params.seed && r.draws === params.draws && r.ticketCount === params.ticketCount
    );
    if (!exists) {
      this.data.jackpotRuns.unshift({
        id: `${params.seed}-${params.draws}-${Date.now()}`,
        seed: params.seed >>> 0,
        ticketCount: params.ticketCount,
        draws: params.draws,
        years: params.years,
        quantile,
        jackpotNet: params.jackpotNet,
        netBalance: params.netBalance,
        mode: params.mode,
        timestamp: Date.now(),
        replay: params.replay,
      });
      if (this.data.jackpotRuns.length > 30) {
        this.data.jackpotRuns.length = 30;
      }
      this.save();
    }
    this.render();
  }

  recordLifetimeCompleted(hadJackpot: boolean): void {
    this.data.lifetimesCount++;
    if (hadJackpot) this.data.lifetimeJackpots++;
    this.save();
    this.render();
  }

  recordBankrollSurvived(draws: number, seed: number): void {
    if (draws > this.data.bestBankrollDraws) {
      this.data.bestBankrollDraws = draws;
      this.data.bestBankrollSeed = seed >>> 0;
      this.save();
    }
    this.render();
  }

  render(): void {
    const runs = this.data.jackpotRuns;
    if (runs.length === 0) {
      this.elLuckiestVal.textContent = '—';
      this.elCursedVal.textContent = '—';
      this.elRunsList.innerHTML = `<p class="text-slate-500 italic">${t('hofNoRuns')}</p>`;
    } else {
      let luckiest = runs[0];
      let cursed = runs[0];
      for (const r of runs) {
        if (r.quantile < luckiest.quantile) luckiest = r;
        if (r.quantile > cursed.quantile) cursed = r;
      }
      const lPct = Math.max(1, Math.min(99, Math.round(luckiest.quantile * 100)));
      const cPct = Math.max(1, Math.min(99, Math.round(cursed.quantile * 100)));
      this.elLuckiestVal.textContent = `${formatInt(luckiest.draws)} (${formatOrdinal(lPct)} %ile)`;
      this.elCursedVal.textContent = `${formatInt(cursed.draws)} (${formatOrdinal(cPct)} %ile)`;

      this.elRunsList.innerHTML = runs
        .map((r) => {
          const pct = Math.max(1, Math.min(99, Math.round(r.quantile * 100)));
          const color =
            r.quantile <= 0.2
              ? 'text-emerald-300'
              : r.quantile >= 0.8
                ? 'text-rose-300'
                : 'text-amber-300';
          return `
            <div class="rounded-lg bg-navy-900/90 border border-slate-800 px-2.5 py-2 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="font-mono font-bold text-white truncate">
                  ${formatInt(r.draws)} draws <span class="${color}">(${formatOrdinal(pct)} %ile)</span>
                </div>
                <div class="text-[10px] font-mono text-slate-400 truncate">
                  0x${formatSeedHex(r.seed)} • ${r.ticketCount}L • Net ${formatCHF(r.netBalance)}
                </div>
              </div>
              <button type="button" data-replay-id="${r.id}" class="shrink-0 px-2 py-1 rounded-md bg-blue-500/15 hover:bg-blue-500/30 border border-blue-400/35 text-[10px] font-bold text-blue-300 transition cursor-pointer">
                ${t('hofReplayBtn')}
              </button>
            </div>
          `;
        })
        .join('');
    }

    this.elLifetimesVal.textContent = `${this.data.lifetimesCount} (${this.data.lifetimeJackpots} jackpots)`;
    this.elBestBankrollVal.textContent =
      this.data.bestBankrollDraws > 0
        ? `${formatInt(this.data.bestBankrollDraws)} draws`
        : '—';

    this.renderSurvivalCurve(runs);
  }

  private renderSurvivalCurve(runs: JackpotRecord[]): void {
    const W = 600;
    const H = 170;
    const padL = 34;
    const padR = 14;
    const padT = 16;
    const padB = 26;

    // X axis is normalized multiples of expected mean E[T] = 1/p, from 0 to 4.5*E[T]
    const maxMult = 4.5;
    const curvePoints: string[] = [];
    for (let i = 0; i <= 45; i++) {
      const m = (i / 45) * maxMult;
      const cdf = 1 - Math.exp(-m);
      const x = padL + (m / maxMult) * (W - padL - padR);
      const y = H - padB - cdf * (H - padT - padB);
      curvePoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    const medianX = padL + (Math.LN2 / maxMult) * (W - padL - padR);
    const medianY = H - padB - 0.5 * (H - padT - padB);

    const dotsHtml = runs
      .map((r) => {
        const expected = JACKPOT_BASE_ODDS / r.ticketCount;
        const mult = Math.min(maxMult, r.draws / expected);
        const cdf = Math.min(0.995, r.quantile);
        const x = padL + (mult / maxMult) * (W - padL - padR);
        const y = H - padB - cdf * (H - padT - padB);
        const fill = r.quantile <= 0.25 ? '#34d399' : r.quantile >= 0.75 ? '#fb7185' : '#fbbf24';
        return `<circle data-replay-id="${r.id}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${fill}" stroke="#070b14" stroke-width="1.5" class="cursor-pointer"><title>${formatInt(r.draws)} draws (0x${formatSeedHex(r.seed)})</title></circle>`;
      })
      .join('');

    this.elCurveSvg.innerHTML = `
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#1e2c4a" stroke-width="1.2" />
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#1e2c4a" stroke-width="1.2" />
      <line x1="${medianX.toFixed(1)}" y1="${medianY.toFixed(1)}" x2="${medianX.toFixed(1)}" y2="${H - padB}" stroke="#334155" stroke-dasharray="3 3" />
      <line x1="${padL}" y1="${medianY.toFixed(1)}" x2="${medianX.toFixed(1)}" y2="${medianY.toFixed(1)}" stroke="#334155" stroke-dasharray="3 3" />
      <polyline fill="none" stroke="#38bdf8" stroke-width="2.2" points="${curvePoints.join(' ')}" />
      ${dotsHtml}
      <text x="4" y="${padT + 4}" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">100%</text>
      <text x="6" y="${medianY.toFixed(1)}" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">50%</text>
      <text x="${medianX.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">0.69× E[T]</text>
      <text x="${W - padR}" y="${H - 8}" text-anchor="end" fill="#64748b" font-size="9" font-family="JetBrains Mono, monospace">4.5× E[T]</text>
    `;
  }
}
