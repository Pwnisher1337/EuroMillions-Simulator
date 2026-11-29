import { t } from '../i18n/locales';
import {
  DRAWS_PER_DAY,
  DRAWS_PER_YEAR,
  JACKPOT_BASE_ODDS,
  TICKET_COST_BASE,
} from '../model/tiers';
import { BANKROLL_PRESETS } from '../modes/bankrollSurvival';
import { SNIPER_THRESHOLDS } from '../modes/jackpotSniper';
import type { GameModeId } from '../modes/types';
import { SPEED_METRICS, type SimStore, type SpeedMetric } from '../store';
import { formatCompactNumber, formatInt, formatSeedHex } from './format';

export interface ControlsCallbacks {
  onModeChange(mode: GameModeId): void;
  onBankrollChange(amount: number): void;
  onSniperThresholdChange(threshold: number): void;
  onTicketCountChange(count: number): void;
  onSpeedChange(metric: SpeedMetric, presetVal?: number): void;
  onSliderInput(valIndex: number): void;
  onToggleSwissTax(): void;
  onToggleSuperStar(): void;
  onToggleRandomEachDraw(): void;
  onToggleAutoNewSeed(): void;
  onRollSeedOnly(): void;
  onStartPause(): void;
  onStepOne(): void;
  onRunLifetimeInstant(): void;
  onNewTickets(): void;
  onReset(): void;
  onCopyReplayLink(): void;
}

export class ControlsUI {
  private readonly store: SimStore;
  private readonly workerThreadCount: number;
  private readonly workersAvailable: boolean;

  private readonly elEngineSubtitle = document.getElementById('engineSubtitle')!;
  private readonly elTicketSlider = document.getElementById('ticketCountSlider') as HTMLInputElement;
  private readonly elTicketCountLabel = document.getElementById('ticketCountLabel')!;
  private readonly elTicketScaleHints = document.getElementById('ticketScaleHints')!;
  private readonly elCostPerDraw = document.getElementById('costPerDrawDisplay')!;
  private readonly elStartPauseBtn = document.getElementById('startPauseBtn') as HTMLButtonElement;
  private readonly elStartPauseLabel = document.getElementById('startPauseLabel')!;
  private readonly elPlayIcon = document.getElementById('playIcon')!;
  private readonly elPauseIcon = document.getElementById('pauseIcon')!;
  private readonly elStepBtn = document.getElementById('stepBtn') as HTMLButtonElement;
  private readonly elLifetimeBtn = document.getElementById('lifetimeBtn') as HTMLButtonElement;
  private readonly elNewTicketsBtn = document.getElementById('newTicketsBtn') as HTMLButtonElement;
  private readonly elResetBtn = document.getElementById('resetBtn') as HTMLButtonElement;

  private readonly elModeBtns = document.querySelectorAll<HTMLButtonElement>('#gameModeTabs .mode-btn');
  private readonly elModeDesc = document.getElementById('modeDescText')!;
  private readonly elBankrollConfigRow = document.getElementById('bankrollConfigRow')!;
  private readonly elBankrollBtns = document.querySelectorAll<HTMLButtonElement>('.bankroll-preset');
  private readonly elSniperConfigRow = document.getElementById('sniperConfigRow')!;
  private readonly elSniperBtns = document.querySelectorAll<HTMLButtonElement>('.sniper-preset');

  private readonly elMetricBtns = document.querySelectorAll<HTMLButtonElement>('.metric-btn');
  private readonly elSpeedSlider = document.getElementById('speedSlider') as HTMLInputElement;
  private readonly elSpeedSummaryLabel = document.getElementById('speedSummaryLabel')!;
  private readonly elSpeedEquivLabel = document.getElementById('speedEquivLabel')!;
  private readonly elSpeedSliderHint = document.getElementById('speedSliderHint')!;
  private readonly elSpeedPresets = document.getElementById('speedPresets')!;

  private readonly elSwissTaxBtn = document.getElementById('swissTaxBtn') as HTMLButtonElement;
  private readonly elTaxRuleSubtext = document.getElementById('taxRuleSubtext')!;
  private readonly elSuperStarBtn = document.getElementById('superStarBtn') as HTMLButtonElement;
  private readonly elRandomEachDrawBtn = document.getElementById('randomEachDrawBtn') as HTMLButtonElement;
  private readonly elSeedHexDisplay = document.getElementById('seedHexDisplay')!;
  private readonly elSeedAutoToggleBtn = document.getElementById('seedAutoToggleBtn') as HTMLButtonElement;
  private readonly elRollSeedOnlyBtn = document.getElementById('rollSeedOnlyBtn') as HTMLButtonElement;
  private readonly elCopyReplayBtn = document.getElementById('copyReplayBtn') as HTMLButtonElement;

  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private uiMode: 'simple' | 'advanced' = 'simple';
  private autoNewSeed = true;

  constructor(
    store: SimStore,
    workersAvailable: boolean,
    workerThreadCount: number,
    cb: ControlsCallbacks
  ) {
    this.store = store;
    this.workersAvailable = workersAvailable;
    this.workerThreadCount = workerThreadCount;

    this.elModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.store.isRunning) return;
        const m = btn.dataset.mode as GameModeId;
        if (m && m !== this.store.gameMode) cb.onModeChange(m);
      });
    });

    this.elBankrollBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.store.isRunning) return;
        const amt = Number(btn.dataset.bankroll);
        if (BANKROLL_PRESETS.includes(amt as 100 | 1000 | 10000)) {
          cb.onBankrollChange(amt);
        }
      });
    });

    this.elSniperBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.store.isRunning) return;
        const val = Number(btn.dataset.sniper);
        if (SNIPER_THRESHOLDS.some((x) => x.value === val)) {
          cb.onSniperThresholdChange(val);
        }
      });
    });

    this.elTicketSlider.addEventListener('input', () => {
      if (this.store.isRunning) return;
      cb.onTicketCountChange(parseInt(this.elTicketSlider.value, 10));
    });

    this.elMetricBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMetric = btn.dataset.metric as SpeedMetric;
        if (nextMetric && nextMetric !== this.store.speedMetric) {
          cb.onSpeedChange(nextMetric);
        }
      });
    });

    this.elSpeedSlider.addEventListener('input', () => {
      cb.onSliderInput(parseInt(this.elSpeedSlider.value, 10));
    });

    this.elSpeedPresets.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-preset-val]');
      if (!btn) return;
      const metric =
        this.store.speedMetric === 'warp'
          ? this.store.lastSliderMetric
          : this.store.speedMetric;
      cb.onSpeedChange(metric, Number(btn.dataset.presetVal));
    });

    this.elSwissTaxBtn.addEventListener('click', cb.onToggleSwissTax);
    this.elSuperStarBtn.addEventListener('click', cb.onToggleSuperStar);
    this.elRandomEachDrawBtn.addEventListener('click', cb.onToggleRandomEachDraw);
    this.elStartPauseBtn.addEventListener('click', cb.onStartPause);
    this.elStepBtn.addEventListener('click', cb.onStepOne);
    this.elLifetimeBtn.addEventListener('click', cb.onRunLifetimeInstant);
    this.elNewTicketsBtn.addEventListener('click', cb.onNewTickets);
    this.elResetBtn.addEventListener('click', cb.onReset);
    this.elSeedAutoToggleBtn.addEventListener('click', cb.onToggleAutoNewSeed);
    this.elRollSeedOnlyBtn.addEventListener('click', cb.onRollSeedOnly);
    this.elCopyReplayBtn.addEventListener('click', cb.onCopyReplayLink);
  }

  setAutoNewSeed(enabled: boolean): void {
    this.autoNewSeed = enabled;
    this.renderButtonsAndSeed();
  }

  getSpeedSummaryText(): string {
    return this.elSpeedSummaryLabel.textContent || '⚡ Warp';
  }

  flashCopiedLink(): void {
    if (this.copyResetTimer) clearTimeout(this.copyResetTimer);
    this.elCopyReplayBtn.textContent = t('copiedLinkBtn');
    this.elCopyReplayBtn.className =
      'px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-sans font-semibold transition cursor-pointer';
    this.copyResetTimer = setTimeout(() => {
      this.elCopyReplayBtn.textContent = t('copyLinkBtn');
      this.elCopyReplayBtn.className =
        'px-2 py-0.5 rounded-md bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/35 text-blue-300 font-sans font-semibold transition cursor-pointer';
    }, 1800);
  }

  setUiMode(mode: 'simple' | 'advanced'): void {
    this.uiMode = mode;
    this.renderSubtitle();
  }

  renderSubtitle(): void {
    if (this.uiMode === 'simple') {
      this.elEngineSubtitle.textContent = t('simpleSubtitle');
      return;
    }
    const backend =
      this.store.localKernel.backend === 'wasm' ? '64-Bit WASM SWAR' : '32-Bit SWAR';
    const threadNote = this.workersAvailable
      ? `${backend} (${this.workerThreadCount} Threads)`
      : backend;
    const perLineCost = this.store.hasCustomSuperStarCount
      ? TICKET_COST_BASE
      : this.store.ticketCostPerLine;
    this.elEngineSubtitle.textContent = t('subtitleBase', {
      cost: perLineCost.toFixed(2),
      backend: threadNote,
    });
  }

  renderAll(): void {
    this.renderSubtitle();

    this.renderModeControls();
    this.renderTicketSlider();
    this.renderSpeedControls();
    this.renderToggles();
    this.renderButtonsAndSeed();
  }

  renderModeControls(): void {
    const m = this.store.gameMode;
    this.elModeBtns.forEach((btn) => {
      const active = btn.dataset.mode === m;
      btn.className = active
        ? 'mode-btn px-1.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer bg-blue-600/25 border-blue-400 text-blue-200 shadow-sm shadow-blue-500/20'
        : 'mode-btn px-1.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer bg-navy-800 border-slate-700 text-slate-300 hover:bg-navy-700';
      if (this.store.isRunning) btn.disabled = true;
      else btn.disabled = false;
    });

    const descKey =
      m === 'classic'
        ? 'modeDescClassic'
        : m === 'lifetime'
          ? 'modeDescLifetime'
          : m === 'bankroll'
            ? 'modeDescBankroll'
            : 'modeDescSniper';
    this.elModeDesc.textContent = t(descKey);

    this.elBankrollConfigRow.classList.toggle('hidden', m !== 'bankroll');
    this.elSniperConfigRow.classList.toggle('hidden', m !== 'sniper');

    this.elBankrollBtns.forEach((btn) => {
      const active = Number(btn.dataset.bankroll) === this.store.bankrollStart;
      btn.disabled = this.store.isRunning;
      btn.className = active
        ? 'bankroll-preset px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold transition cursor-pointer bg-emerald-500/20 border-emerald-400 text-emerald-200'
        : 'bankroll-preset px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-slate-200';
    });

    this.elSniperBtns.forEach((btn) => {
      const active = Number(btn.dataset.sniper) === this.store.sniperThreshold;
      btn.disabled = this.store.isRunning;
      btn.className = active
        ? 'sniper-preset px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold transition cursor-pointer bg-amber-500/20 border-amber-400 text-amber-200'
        : 'sniper-preset px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-slate-200';
    });
  }

  renderTicketSlider(): void {
    const count = this.store.ticketCount;
    const perLine = this.store.hasCustomSuperStarCount
      ? TICKET_COST_BASE
      : this.store.ticketCostPerLine;
    this.elTicketSlider.value = String(count);
    this.elTicketSlider.disabled = this.store.isRunning;
    this.elTicketCountLabel.textContent = `${count} ${count === 1 ? t('ticketSingular') : t('ticketsPlural')}`;
    this.elCostPerDraw.textContent = `CHF ${this.store.costPerDraw.toFixed(2)}`;
    const spans = this.elTicketScaleHints.querySelectorAll('span');
    if (spans.length === 3) {
      spans[0].textContent = `1 (CHF ${perLine.toFixed(2)})`;
      spans[1].textContent = `6 (CHF ${(6 * perLine).toFixed(2)})`;
      spans[2].textContent = `12 (CHF ${(12 * perLine).toFixed(2)})`;
    }
    const odds = Math.round(JACKPOT_BASE_ODDS / count);
    const oddsStr = odds >= 1e6 ? `${(odds / 1e6).toFixed(2)}M` : formatInt(odds);
    const elOddsNote = document.getElementById('statOddsNote');
    if (elOddsNote) elOddsNote.textContent = `1 in ${oddsStr} / draw`;
  }

  renderSpeedControls(): void {
    const sliderMetric =
      this.store.speedMetric === 'warp'
        ? this.store.lastSliderMetric
        : this.store.speedMetric;
    const cfg = SPEED_METRICS[sliderMetric];
    const idx = this.store.speedIndices[sliderMetric];
    const val = cfg.steps[idx];

    this.elMetricBtns.forEach((btn) => {
      const active = btn.dataset.metric === this.store.speedMetric;
      const isWarp = btn.dataset.metric === 'warp';
      if (active) {
        btn.className = isWarp
          ? 'metric-btn px-2 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer bg-amber-500/20 border-amber-400 text-amber-300 shadow-sm shadow-amber-500/20'
          : 'metric-btn px-2 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer bg-blue-600/20 border-blue-500 text-blue-300 shadow-sm shadow-blue-500/20';
      } else {
        btn.className =
          'metric-btn px-2 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer bg-navy-800 border-slate-700 text-slate-300 hover:bg-navy-700';
      }
    });

    this.elSpeedSlider.min = '0';
    this.elSpeedSlider.max = String(cfg.steps.length - 1);
    this.elSpeedSlider.value = String(idx);
    this.elSpeedSlider.classList.toggle('opacity-50', this.store.speedMetric === 'warp');

    if (this.store.speedMetric === 'warp') {
      this.elSpeedSummaryLabel.textContent = t('warpSummary');
      this.elSpeedSummaryLabel.className = 'text-xs font-mono font-bold text-amber-300 truncate';
      this.elSpeedEquivLabel.textContent = this.workersAvailable
        ? t('warpUncapped')
        : t('mainThreadUncapped');
      this.elSpeedSliderHint.textContent = t('dragToCap');
    } else {
      const dps = this.store.getTargetDrawsPerSec(sliderMetric);
      const yrsPerSec = dps / DRAWS_PER_YEAR;
      this.elSpeedSummaryLabel.textContent = `${formatInt(val)} ${cfg.unitShort}`;
      this.elSpeedSummaryLabel.className = 'text-xs font-mono font-bold text-blue-300 truncate';
      this.elSpeedEquivLabel.textContent =
        sliderMetric === 'draws'
          ? yrsPerSec >= 0.1
            ? `≈ ${formatCompactNumber(yrsPerSec)} yrs/s`
            : `≈ ${formatCompactNumber(dps / DRAWS_PER_DAY)} days/s`
          : `≈ ${formatCompactNumber(dps)} draws/s`;
      this.elSpeedSliderHint.textContent =
        dps <= 12 ? t('liveHighlights') : t('highSpeedBatch');
    }

    this.elSpeedPresets.innerHTML = cfg.presets
      .map((p) => {
        const isCurrent = this.store.speedMetric !== 'warp' && p.value === val;
        const cls = isCurrent
          ? 'bg-blue-600/25 border-blue-400/70 text-blue-200'
          : 'bg-navy-900/90 border-slate-700/80 text-slate-400 hover:text-slate-200 hover:border-slate-600';
        return `<button type="button" data-preset-val="${p.value}" class="px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold transition cursor-pointer ${cls}">${p.label}</button>`;
      })
      .join('');
  }

  renderToggles(): void {
    const taxOn = this.store.applySwissTax;
    this.elSwissTaxBtn.textContent = taxOn ? t('swissTaxOnBtn') : t('swissTaxOffBtn');
    this.elSwissTaxBtn.className = taxOn
      ? 'shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer bg-emerald-500/15 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/25'
      : 'shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-slate-200';
    this.elTaxRuleSubtext.textContent = taxOn ? t('swissTaxOnSub') : t('swissTaxOffSub');

    const ssOn = this.store.enableSuperStar;
    this.elSuperStarBtn.disabled = this.store.isRunning;
    this.elSuperStarBtn.textContent = ssOn
      ? this.store.hasCustomSuperStarCount
        ? `ON (${this.store.superStarCount}× CHF 2)`
        : t('superStarOnBtn')
      : t('superStarOffBtn');
    this.elSuperStarBtn.className = ssOn
      ? 'shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer bg-amber-500/20 border-amber-400/50 text-amber-300 hover:bg-amber-500/30 disabled:opacity-45'
      : 'shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-slate-200 disabled:opacity-45';

    const randOn = this.store.randomEachDraw;
    this.elRandomEachDrawBtn.disabled = this.store.isRunning;
    this.elRandomEachDrawBtn.setAttribute('aria-checked', String(randOn));
    this.elRandomEachDrawBtn.textContent = randOn
      ? t('randomEachDrawOnBtn')
      : t('randomEachDrawOffBtn');
    this.elRandomEachDrawBtn.className = randOn
      ? 'shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer bg-sky-500/20 border-sky-400/50 text-sky-300 hover:bg-sky-500/30 disabled:opacity-45'
      : 'shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-slate-200 disabled:opacity-45';
  }

  renderButtonsAndSeed(): void {
    this.elSeedHexDisplay.textContent = `0x${formatSeedHex(this.store.masterSeed)}`;

    const running = this.store.isRunning;
    const completed = this.store.completionReason !== 'none';

    this.elSeedAutoToggleBtn.textContent = this.autoNewSeed
      ? t('seedAutoPill')
      : t('seedLockedPill');
    this.elSeedAutoToggleBtn.title = this.autoNewSeed
      ? t('seedAutoTitle')
      : t('seedLockedTitle');
    this.elSeedAutoToggleBtn.className = this.autoNewSeed
      ? 'px-2 py-0.5 rounded-md border font-sans font-bold text-[10px] transition cursor-pointer bg-sky-500/15 border-sky-400/40 text-sky-300 hover:bg-sky-500/25'
      : 'px-2 py-0.5 rounded-md border font-sans font-bold text-[10px] transition cursor-pointer bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25';

    this.elRollSeedOnlyBtn.disabled = running;
    this.elRollSeedOnlyBtn.title = t('seedRollOnlyTitle');

    this.elNewTicketsBtn.disabled = running;
    this.elStepBtn.disabled = running || completed;
    this.elLifetimeBtn.disabled = running || this.store.gameMode === 'bankroll';

    this.elPlayIcon.classList.toggle('hidden', running);
    this.elPauseIcon.classList.toggle('hidden', !running);

    if (running) {
      this.elStartPauseLabel.textContent = t('pauseRunBtn');
    } else if (completed) {
      this.elStartPauseLabel.textContent = t('startNewRunBtn');
    } else if (this.store.totalDraws > 0) {
      this.elStartPauseLabel.textContent = t('continueRunBtn');
    } else {
      this.elStartPauseLabel.textContent = t('startRunBtn');
    }
  }
}
