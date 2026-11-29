import './styles.css';
import { BLOCK_SIZE } from './engine/prng';
import type { RandomTicketMask } from './engine/types';
import { WorkerPool } from './engine/workerPool';
import { type Locale, detectInitialLocale, getLocale, setLocale, t } from './i18n/locales';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settings';
import { computeEtfPortfolioValue } from './model/opportunityCost';
import { EM_MEAN, SC_MEAN } from './model/payouts';
import { DRAWS_PER_YEAR, EM_TIERS, LIFETIME_DRAWS, LIFETIME_YEARS, SC_TIERS } from './model/tiers';
import type { GameModeId } from './modes/types';
import { buildReplayUrl, decodeReplayHash, encodeReplayHash, type ReplayConfig } from './share/urlCodec';
import { SimStore, SPEED_METRICS, type SpeedMetric } from './store';
import { ControlsUI } from './ui/controls';
import { EtfPanelUI } from './ui/etfPanel';
import { formatInt, formatSeedHex } from './ui/format';
import { HallOfFameUI } from './ui/hallOfFame';
import { MilestoneToastFeed, getHistoricalEquivalent } from './ui/milestoneToasts';
import { PrizeTablesUI } from './ui/prizeTables';
import { ReceiptModalUI } from './ui/receiptModal';
import { ScannerStageUI } from './ui/scannerStage';
import { SettingsModalUI } from './ui/settingsModal';
import { SetupWizardUI } from './ui/setupWizard';
import { SimpleModeUI } from './ui/simpleMode';
import {
  isSoundMuted,
  playBustTone,
  playJackpotFanfare,
  playLifetimeChime,
  playSmallWinChime,
  setSoundMuted,
} from './ui/soundEffects';
import { TelemetryUI } from './ui/telemetry';
import { TicketDrawerUI } from './ui/ticketDrawer';
import { TicketModalUI } from './ui/ticketModal';
import { TimelineModalUI } from './ui/timelineView';

detectInitialLocale();

const UI_MODE_STORAGE_KEY = 'em_sim_ui_mode_v1';
type UiMode = 'simple' | 'advanced';

const initialReplay =
  typeof window !== 'undefined'
    ? decodeReplayHash(window.location.hash || window.location.search)
    : null;

function loadInitialUiMode(): UiMode {
  if (
    initialReplay &&
    (initialReplay.mode === 'bankroll' || initialReplay.mode === 'sniper')
  ) {
    return 'advanced';
  }
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(UI_MODE_STORAGE_KEY);
      if (saved === 'simple' || saved === 'advanced') return saved;
    } catch {
      // ignore storage failure
    }
  }
  return 'simple';
}

let settings = loadSettings();
let uiMode: UiMode = loadInitialUiMode();
let inSetupStep = initialReplay === null && uiMode === 'simple';

const store = new SimStore(initialReplay?.seed);
store.etfAnnualReturn = settings.etfAnnualReturn;
if (initialReplay) {
  store.gameMode = initialReplay.mode;
  store.applySwissTax = initialReplay.applySwissTax;
  if (initialReplay.enableSuperStar && initialReplay.superStarCount) {
    store.setSuperStarCount(initialReplay.superStarCount);
  } else {
    store.enableSuperStar = initialReplay.enableSuperStar;
  }
  if (initialReplay.bankrollStart) store.bankrollStart = initialReplay.bankrollStart;
  if (initialReplay.sniperThreshold) store.sniperThreshold = initialReplay.sniperThreshold;
  store.setTicketCount(initialReplay.ticketCount);
  if (initialReplay.randomEachDraw) {
    store.setRandomEachDraw(true);
  } else if (initialReplay.customTickets) {
    store.applyCustomTickets(initialReplay.customTickets);
  }
  store.resetRunState(false);
} else {
  store.applySwissTax = settings.applySwissTax;
  store.setTicketCount(3);
}

const workerPool = new WorkerPool(store.tickets);

const elStatusBadge = document.getElementById('statusBadge')!;
const elStatusDot = document.getElementById('statusDot')!;
const elStatusText = document.getElementById('statusText')!;
const elSpeedBadgeWrap = document.getElementById('speedBadgeWrap')!;
const elSpeedReadout = document.getElementById('speedReadout')!;
const elSoundToggleBtn = document.getElementById('soundToggleBtn') as HTMLButtonElement;
const elSettingsToggleBtn = document.getElementById('settingsToggleBtn') as HTMLButtonElement;
const elLocaleBtns = document.querySelectorAll<HTMLButtonElement>('#localeSwitcher .locale-btn');
const elLocaleSelect = document.getElementById('localeSelect') as HTMLSelectElement;
const elUiModeBtns = document.querySelectorAll<HTMLButtonElement>('#uiModeSwitcher .ui-mode-btn');

const elTicketSetupSection = document.getElementById('ticketSetupSection')!;
const elSimpleSimSection = document.getElementById('simpleSimSection')!;
const elAdvancedTopGrid = document.getElementById('advancedTopGrid')!;
const elEtfPanelSection = document.getElementById('etfPanelSection')!;
const elTicketsSection = document.getElementById('ticketsSection')!;
const elSimpleFooterHint = document.getElementById('simpleFooterHint')!;
const elPrizeTablesGrid = document.getElementById('prizeTablesGrid')!;
const elHofSection = document.getElementById('hofSection')!;
const elOpenSetupFromTicketsBtn = document.getElementById('openSetupFromTicketsBtn') as HTMLButtonElement;

let rafId: number | null = null;
let runStartTime = 0;
let drawsAtRunStart = 0;
let lastSpeedCheckTime = 0;
let drawsSinceLastCheck = 0;
let currentDrawsPerSec = 0;
let lastFrameTime = 0;
let speedCarryDraws = 0;
let lastTicketLiveRenderTime = 0;
let lastEtfLiveRenderTime = 0;

function currentReplayConfig(): ReplayConfig {
  const customs = store.randomEachDraw
    ? []
    : store.ticketPool
        .map((tk, slot) => (tk && tk.isCustom ? { slot, main: tk.main, stars: tk.stars } : null))
        .filter((x): x is { slot: number; main: number[]; stars: number[] } => x !== null);

  return {
    seed: store.masterSeed,
    ticketCount: store.ticketCount,
    mode: store.gameMode,
    applySwissTax: store.applySwissTax,
    enableSuperStar: store.enableSuperStar,
    superStarCount: store.hasCustomSuperStarCount ? store.superStarCount : undefined,
    bankrollStart: store.gameMode === 'bankroll' ? store.bankrollStart : undefined,
    sniperThreshold: store.gameMode === 'sniper' ? store.sniperThreshold : undefined,
    ...(store.randomEachDraw ? { randomEachDraw: true } : {}),
    customTickets: customs.length > 0 ? customs : undefined,
  };
}

function copyReplayLink(): void {
  const cfg = currentReplayConfig();
  const hash = encodeReplayHash(cfg);
  try {
    window.history.replaceState(null, '', hash);
  } catch {
    // ignore
  }
  const url = buildReplayUrl(cfg);
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(url).catch(() => undefined);
  }
  controlsUI.flashCopiedLink();
  settingsModalUI.flashCopiedLink();
}

const milestoneToasts = new MilestoneToastFeed(
  document.getElementById('milestoneToastContainer')!
);
const telemetryUI = new TelemetryUI(store);
const etfPanelUI = new EtfPanelUI(store, (rate) => changeEtfRate(rate));
const prizeTablesUI = new PrizeTablesUI(store);

const ticketDrawerUI = new TicketDrawerUI(
  store,
  (slotIdx) => ticketModalUI.open(slotIdx),
  () => {
    if (store.isRunning) return;
    if (store.completionReason !== 'none') resetSimulation(false);
    store.generateTickets(false);
    workerPool.setTickets(store.tickets);
    controlsUI.renderAll();
    updateAllUI(true);
  },
  () => {
    store.ticketSortMode = store.ticketSortMode === 'index' ? 'roi' : 'index';
    ticketDrawerUI.render();
  }
);

const ticketModalUI = new TicketModalUI(
  store,
  () => {
    workerPool.setTickets(store.tickets);
    controlsUI.renderAll();
    updateAllUI(true);
  },
  () => finishSetupFlow()
);

const receiptModalUI = new ReceiptModalUI(copyReplayLink);
const timelineModalUI = new TimelineModalUI();

function openTimelineModal(): void {
  timelineModalUI.open({
    draws: store.totalDraws,
    years: store.getSimulatedYears(),
    isSniperCalendar: store.gameMode === 'sniper',
    ticketCount: store.ticketCount,
  });
}

function openReceiptModal(): void {
  const years = store.getSimulatedYears();
  const etf = computeEtfPortfolioValue(
    store.totalDraws,
    store.costPerDraw,
    store.etfAnnualReturn,
    true
  );
  const totalWon = store.getEffectiveTotalWon();
  receiptModalUI.open({
    locale: getLocale(),
    mode: store.gameMode,
    seedHex: formatSeedHex(store.masterSeed),
    tickets: store.tickets,
    winningTicketIndex: store.winningTicketIndex,
    draws: store.totalDraws,
    calendarYears: years,
    historicalEquivalent: getHistoricalEquivalent(years),
    totalSpent: store.totalSpent,
    emWonNet: store.getEffectiveTotalWonEM(),
    scWon: store.totalWonSC,
    ssWon: store.totalWonSS,
    jackpotGross: store.lastJackpotMeta ? store.lastJackpotMeta.grossPayout : 0,
    swissTaxPaid: store.totalEmTax,
    netBalance: totalWon - store.totalSpent,
    etfValue: etf.etfValue,
    enableSuperStar: store.enableSuperStar,
    applySwissTax: store.applySwissTax,
    luckBadgeText: scannerStageUI.getLastLuckBadgeText(),
    replayUrl: buildReplayUrl(currentReplayConfig()),
    labels: {
      subtitle: 'SWISSLOS / LOTERIE ROMANDE SIMULATOR',
      modeLabel: t('gameModeLabel'),
      seedLabel: t('seedLabel'),
      drawsLabel: t('totalDrawsLabel'),
      yearsLabel: t('timePlayedLabel'),
      historyLabel: 'Timeline',
      ticketsHeader: t('ticketsSectionTitle'),
      spentLabel: t('totalSpentLabel'),
      emWonLabel: 'EuroMillions Won',
      scWonLabel: '2nd Chance Won',
      ssWonLabel: 'Super-Star Won',
      jackpotLabel: 'Gross Jackpot',
      taxLabel: 'Swiss Tax (BGS)',
      netLabel: t('victoryFinalNet'),
      etfLabel: `Shadow ETF (${(store.etfAnnualReturn * 100).toFixed(1)}%)`,
      scanReplay: 'Scan to Replay Exact Seed',
    },
  });
}

function openSetupFlow(canCancel: boolean): void {
  if (store.isRunning) return;
  inSetupStep = true;
  setupWizardUI.setCanCancel(canCancel);
  setupWizardUI.render();
  applyUiModeLayout();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function finishSetupFlow(): void {
  inSetupStep = false;
  applyUiModeLayout();
  updateAllUI(true);
}

function computeBatchBestHit(
  prevEmHits: Float64Array,
  prevScHits: Float64Array
): string | null {
  let bestEm = 99;
  for (let i = 0; i < store.emHits.length; i++) {
    if (store.emHits[i] > prevEmHits[i]) {
      bestEm = i;
      break;
    }
  }
  let bestSc = 99;
  for (let i = 0; i < store.scHits.length; i++) {
    if (store.scHits[i] > prevScHits[i]) {
      bestSc = i;
      break;
    }
  }
  if (bestEm >= 99 && bestSc >= 99) return null;
  if (bestEm < 99 && bestSc < 99) {
    if (SC_MEAN[bestSc] > EM_MEAN[bestEm]) {
      return `${SC_TIERS[bestSc].main} (2nd)`;
    }
    return `${EM_TIERS[bestEm].main}+${EM_TIERS[bestEm].stars}★`;
  }
  if (bestEm < 99) return `${EM_TIERS[bestEm].main}+${EM_TIERS[bestEm].stars}★`;
  return `${SC_TIERS[bestSc].main} (2nd)`;
}

function runSimpleBatch(draws: number): void {
  if (store.isRunning) return;
  if (store.completionReason !== 'none' || store.gameMode !== 'classic') {
    store.gameMode = 'classic';
    resetForNewRun();
  }
  runStartTime = performance.now() - 1;
  drawsAtRunStart = store.totalDraws;
  const prevSpent = store.totalSpent;
  const prevWon = store.getEffectiveTotalWon();
  const prevDraws = store.totalDraws;
  const prevEmHits = store.emHits.slice();
  const prevScHits = store.scHits.slice();
  store.runLocalDraws(draws);
  const done = store.totalDraws - prevDraws;
  const spentDelta = store.totalSpent - prevSpent;
  const wonDelta = store.getEffectiveTotalWon() - prevWon;
  const bestHit = computeBatchBestHit(prevEmHits, prevScHits);
  simpleModeUI.setLastOutcome(done, spentDelta, wonDelta, bestHit);
  updateAllUI(true);
  if (store.completionReason !== 'none') {
    handleModeCompleted();
  } else if (wonDelta > 0) {
    playSmallWinChime();
  }
}

function toggleRandomEachDraw(): void {
  if (store.isRunning) return;
  store.setRandomEachDraw(!store.randomEachDraw);
  workerPool.setTickets(store.tickets);
  controlsUI.renderAll();
  setupWizardUI.render();
  settingsModalUI.render();
  updateAllUI(true);
}

function toggleSwissTax(): void {
  store.applySwissTax = !store.applySwissTax;
  settings.applySwissTax = store.applySwissTax;
  saveSettings(settings);
  controlsUI.renderToggles();
  prizeTablesUI.invalidateCache();
  telemetryUI.resetCache();
  settingsModalUI.render();
  updateAllUI(true);
  scannerStageUI.refreshVictoryTaxView();
}

function changeEtfRate(rate: number): void {
  store.etfAnnualReturn = rate;
  settings.etfAnnualReturn = rate;
  saveSettings(settings);
  etfPanelUI.render();
  settingsModalUI.render();
  if (uiMode === 'simple') simpleModeUI.render();
}

function toggleSound(): void {
  setSoundMuted(!isSoundMuted());
  updateSoundButton();
  settingsModalUI.render();
}

function toggleAutoNewSeed(): void {
  settings.autoNewSeed = !settings.autoNewSeed;
  saveSettings(settings);
  controlsUI.setAutoNewSeed(settings.autoNewSeed);
  simpleModeUI.setAutoNewSeed(settings.autoNewSeed);
  simpleModeUI.render();
  settingsModalUI.render();
}

function rollSeedOnly(): void {
  if (store.isRunning) return;
  simpleModeUI.clearLastOutcome();
  resetSimulation(true, false);
}

function resetForNewRun(): void {
  if (settings.autoNewSeed) {
    resetSimulation(true, !settings.keepTicketsOnNewSeed);
  } else {
    resetSimulation(false, false);
  }
}

const setupWizardUI = new SetupWizardUI(store, {
  onSlipConfigChanged() {
    if (store.totalDraws > 0 || store.completionReason !== 'none') {
      simpleModeUI.clearLastOutcome();
      store.resetRunState(false);
      resetUiCaches();
    }
    workerPool.setTickets(store.tickets);
    controlsUI.renderAll();
    updateAllUI(true);
  },
  onSlipDrawsChanged() {
    simpleModeUI.render();
    setupWizardUI.render();
  },
  onToggleRandomEachDraw: toggleRandomEachDraw,
  onPickNumbers() {
    ticketModalUI.open(0, true);
  },
  onConfirmPlay() {
    finishSetupFlow();
  },
  onCancel() {
    finishSetupFlow();
  },
});

const simpleModeUI = new SimpleModeUI(store, {
  onChangeTickets() {
    openSetupFlow(true);
  },
  onRandomizeTickets() {
    if (store.isRunning) return;
    simpleModeUI.clearLastOutcome();
    resetSimulation(true);
  },
  onReset() {
    simpleModeUI.resetEtfDismissed();
    simpleModeUI.clearLastOutcome();
    resetForNewRun();
  },
  onPlaySlipDraws(draws: number) {
    runSimpleBatch(draws);
  },
  onPlayOneYear() {
    runSimpleBatch(Math.round(DRAWS_PER_YEAR));
  },
  onPlay80Years() {
    runSimpleBatch(LIFETIME_DRAWS);
  },
  onToggleHuntJackpot() {
    if (store.isRunning) {
      stopSimulation(false);
      return;
    }
    if (store.completionReason !== 'none' || store.gameMode !== 'classic') {
      store.gameMode = 'classic';
      resetForNewRun();
    }
    store.speedMetric = 'warp';
    simpleModeUI.clearLastOutcome();
    startSimulation();
  },
  onSelectSlipDraws(draws: number) {
    store.slipDraws = draws;
    simpleModeUI.render();
    setupWizardUI.render();
  },
  onOpenReceipt: openReceiptModal,
  onOpenTimeline: openTimelineModal,
  onPlayAgain() {
    simpleModeUI.clearLastOutcome();
    resetForNewRun();
  },
  onSwitchToAdvanced() {
    setUiMode('advanced');
  },
  onOpenEtfChart() {
    setUiMode('advanced');
    requestAnimationFrame(() => {
      document
        .getElementById('etfPanelSection')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  },
  onToggleRandomEachDraw: toggleRandomEachDraw,
  onOpenSettings() {
    settingsModalUI.open();
  },
});

const hallOfFameUI = new HallOfFameUI((seed, ticketCount, mode) => {
  stopSimulation(false);
  store.gameMode = mode;
  store.setTicketCount(ticketCount);
  store.setMasterSeed(seed, true);
  workerPool.setTickets(store.tickets);
  resetUiCaches();
  controlsUI.renderAll();
  updateAllUI(true);
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

const scannerStageUI = new ScannerStageUI(
  store,
  () => {
    resetForNewRun();
    startSimulation();
  },
  openReceiptModal,
  openTimelineModal
);

const settingsModalUI = new SettingsModalUI(
  store,
  () => settings,
  {
    onToggleAutoNewSeed: toggleAutoNewSeed,
    onToggleKeepTicketsOnNewSeed() {
      settings.keepTicketsOnNewSeed = !settings.keepTicketsOnNewSeed;
      saveSettings(settings);
      settingsModalUI.render();
    },
    onApplySeed(seed: number) {
      if (store.isRunning) return;
      simpleModeUI.clearLastOutcome();
      store.setMasterSeed(seed, false);
      workerPool.setTickets(store.tickets);
      resetUiCaches();
      applyUiModeLayout();
      controlsUI.renderAll();
      setupWizardUI.render();
      settingsModalUI.render();
      updateAllUI(true);
    },
    onRollSeedOnly: rollSeedOnly,
    onCopyReplayLink: copyReplayLink,
    onToggleRandomEachDraw: toggleRandomEachDraw,
    onToggleSwissTax: toggleSwissTax,
    onChangeEtfRate: changeEtfRate,
    onToggleSound: toggleSound,
    onToggleMilestoneToasts() {
      settings.showMilestoneToasts = !settings.showMilestoneToasts;
      saveSettings(settings);
      if (!settings.showMilestoneToasts) milestoneToasts.reset();
      settingsModalUI.render();
    },
    onToggleSimpleEtfInsight() {
      settings.showSimpleEtfInsight = !settings.showSimpleEtfInsight;
      saveSettings(settings);
      simpleModeUI.setEtfInsightAllowed(settings.showSimpleEtfInsight);
      simpleModeUI.render();
      settingsModalUI.render();
    },
    onResetDefaults() {
      settings = { ...DEFAULT_SETTINGS };
      saveSettings(settings);
      setSoundMuted(false);
      updateSoundButton();
      store.applySwissTax = settings.applySwissTax;
      store.etfAnnualReturn = settings.etfAnnualReturn;
      if (store.randomEachDraw && !store.isRunning) {
        store.setRandomEachDraw(false);
      }
      controlsUI.setAutoNewSeed(settings.autoNewSeed);
      simpleModeUI.setAutoNewSeed(settings.autoNewSeed);
      simpleModeUI.setEtfInsightAllowed(settings.showSimpleEtfInsight);
      prizeTablesUI.invalidateCache();
      telemetryUI.resetCache();
      controlsUI.renderAll();
      etfPanelUI.render();
      setupWizardUI.render();
      settingsModalUI.render();
      updateAllUI(true);
      scannerStageUI.refreshVictoryTaxView();
    },
  }
);

const controlsUI = new ControlsUI(
  store,
  workerPool.available,
  workerPool.threadCount,
  {
    onModeChange(mode: GameModeId) {
      store.gameMode = mode;
      resetSimulation(false);
    },
    onBankrollChange(amount: number) {
      store.bankrollStart = amount;
      resetSimulation(false);
    },
    onSniperThresholdChange(threshold: number) {
      store.sniperThreshold = threshold;
      resetSimulation(false);
    },
    onTicketCountChange(count: number) {
      if (store.completionReason !== 'none') resetSimulation(false);
      store.setTicketCount(count);
      workerPool.setTickets(store.tickets);
      controlsUI.renderAll();
      scannerStageUI.updateScanner(false);
      ticketDrawerUI.render();
      etfPanelUI.render();
    },
    onSpeedChange(metric: SpeedMetric, presetVal?: number) {
      const prevMetric = store.speedMetric;
      store.speedMetric = metric;
      if (metric !== 'warp') {
        store.lastSliderMetric = metric;
        if (presetVal !== undefined) {
          const idx = SPEED_METRICS[metric].steps.indexOf(presetVal);
          if (idx !== -1) store.speedIndices[metric] = idx;
        }
      }
      controlsUI.renderSpeedControls();
      if (store.isRunning) {
        if (prevMetric === 'warp' && metric !== 'warp') {
          workerPool.halt();
        } else if (prevMetric !== 'warp' && metric === 'warp' && canUseWorkersNow()) {
          startWorkerWarp();
        }
        lastSpeedCheckTime = performance.now();
        drawsSinceLastCheck = 0;
        speedCarryDraws = 0;
        scannerStageUI.setRunningState(true, controlsUI.getSpeedSummaryText());
      }
    },
    onSliderInput(valIndex: number) {
      const m =
        store.speedMetric === 'warp' ? store.lastSliderMetric : store.speedMetric;
      store.speedIndices[m] = valIndex;
      this.onSpeedChange(m);
    },
    onToggleSwissTax: toggleSwissTax,
    onToggleSuperStar() {
      if (store.isRunning) return;
      store.enableSuperStar = !store.enableSuperStar;
      resetSimulation(false);
    },
    onToggleRandomEachDraw: toggleRandomEachDraw,
    onToggleAutoNewSeed: toggleAutoNewSeed,
    onRollSeedOnly: rollSeedOnly,
    onStartPause() {
      if (store.isRunning) stopSimulation(false);
      else startSimulation();
    },
    onStepOne() {
      if (store.isRunning || store.completionReason !== 'none') return;
      runStartTime = performance.now() - 1;
      drawsAtRunStart = store.totalDraws;
      store.runLocalDraws(1);
      updateAllUI(true);
      if (store.completionReason !== 'none') {
        handleModeCompleted();
      }
    },
    onRunLifetimeInstant() {
      if (store.isRunning || store.gameMode === 'bankroll') return;
      ticketModalUI.close();
      if (store.totalDraws > 0 || store.completionReason !== 'none') {
        resetForNewRun();
      }
      runStartTime = performance.now() - 1;
      drawsAtRunStart = 0;
      store.runLocalDraws(LIFETIME_DRAWS);
      updateAllUI(true);
      if (store.completionReason === 'jackpot') {
        handleModeCompleted();
        return;
      }
      if (store.gameMode === 'lifetime' && store.totalDraws >= LIFETIME_DRAWS) {
        store.completionReason = 'lifetime_complete';
        handleModeCompleted();
        return;
      }
      controlsUI.renderButtonsAndSeed();
      elStatusDot.className = 'w-2 h-2 rounded-full bg-indigo-400';
      elStatusText.textContent = t('statusLifetimeDone');
      scannerStageUI.setRunningState(false, '');
      document.getElementById('scannerStateTitle')!.textContent = `1 Lifetime (${LIFETIME_YEARS}y)`;
      document.getElementById('scannerLiveStatus')!.textContent = `${formatInt(LIFETIME_DRAWS)} draws simulated`;
    },
    onNewTickets() {
      if (store.isRunning) return;
      resetSimulation(true, true);
    },
    onReset() {
      resetForNewRun();
    },
    onCopyReplayLink: copyReplayLink,
  }
);

function canUseWorkersNow(): boolean {
  return (
    workerPool.available &&
    store.speedMetric === 'warp' &&
    // Bankroll needs per-draw accounting. Lifetime stops mid-block, and workers
    // only report hit totals for whole blocks, so both run locally.
    store.gameMode !== 'bankroll' &&
    store.gameMode !== 'lifetime' &&
    store.drawsInCurrentBlock === 0
  );
}

function resetUiCaches(): void {
  prizeTablesUI.invalidateCache();
  telemetryUI.resetCache();
  milestoneToasts.reset();
  scannerStageUI.reset();
  simpleModeUI.stopConfetti();
}

function applyUiModeLayout(): void {
  const showSetup = inSetupStep;
  const showSimple = !inSetupStep && uiMode === 'simple';
  const showAdvanced = !inSetupStep && uiMode === 'advanced';

  elUiModeBtns.forEach((btn) => {
    const mode = btn.dataset.uiMode as UiMode | undefined;
    const active = mode === uiMode;
    btn.textContent = mode === 'advanced' ? t('uiModeAdvanced') : t('uiModeSimple');
    btn.className = active
      ? 'ui-mode-btn px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer swisslos-choice-active'
      : 'ui-mode-btn px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer text-slate-400 hover:text-white';
  });

  elTicketSetupSection.classList.toggle('hidden', !showSetup);
  elSimpleSimSection.classList.toggle('hidden', !showSimple);
  elSimpleFooterHint.classList.toggle('hidden', !showSimple);

  elAdvancedTopGrid.classList.toggle('hidden', !showAdvanced);
  elEtfPanelSection.classList.toggle('hidden', !showAdvanced);
  elPrizeTablesGrid.classList.toggle('hidden', !showAdvanced);
  elHofSection.classList.toggle('hidden', !showAdvanced);
  prizeTablesUI.setHideSuperStar(!showAdvanced);

  elTicketsSection.classList.toggle('hidden', showSetup);
  elTicketsSection.classList.toggle('max-w-3xl', showSimple);
  elTicketsSection.classList.toggle('mx-auto', showSimple);
  elOpenSetupFromTicketsBtn.classList.toggle('hidden', showSimple);
  elOpenSetupFromTicketsBtn.disabled = store.isRunning;

  elStatusBadge.classList.toggle(
    'hidden',
    showSetup || (showSimple && !store.isRunning && store.completionReason === 'none')
  );
  elSpeedBadgeWrap.classList.toggle(
    'hidden',
    showSetup || (showSimple && !store.isRunning)
  );
}

function setUiMode(mode: UiMode): void {
  uiMode = mode;
  if (mode === 'advanced') {
    inSetupStep = false;
  }
  try {
    localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage failure
  }
  controlsUI.setUiMode(mode);
  ticketDrawerUI.setUiMode(mode);
  ticketModalUI.setUiMode(mode);
  applyUiModeLayout();
  controlsUI.renderAll();
  updateAllUI(true);
}

function resetSimulation(
  newMasterSeed = false,
  regenerateRandomTickets = newMasterSeed
): void {
  stopSimulation(false);
  store.resetRunState(newMasterSeed, regenerateRandomTickets);
  workerPool.setTickets(store.tickets);
  resetUiCaches();
  applyUiModeLayout();
  controlsUI.renderAll();
  setupWizardUI.render();
  settingsModalUI.render();
  updateAllUI(true);
}

function startWorkerWarp(): void {
  if (!workerPool.available) return;
  workerPool.start({
    masterSeed: store.masterSeed,
    startBlockId: store.currentBlockId,
    blockSize: BLOCK_SIZE,
    stopOnJackpot: true,
    randomEachDraw: store.randomEachDraw,
    ticketCount: store.ticketCount,
    onCommit(blockId, data) {
      if (!store.isRunning || store.speedMetric !== 'warp') return false;
      const count = data[2];
      let randomTickets: RandomTicketMask[] | undefined;
      if (store.randomEachDraw && data.length >= 201 + store.ticketCount * 3) {
        randomTickets = new Array(store.ticketCount);
        for (let i = 0; i < store.ticketCount; i++) {
          const base = 201 + i * 3;
          randomTickets[i] = {
            lo: data[base],
            hi: data[base + 1],
            starMask: data[base + 2],
          };
        }
      }
      store.commitBatchResult({
        blockId,
        drawsDone: count,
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
        randomTickets,
      });
      drawsSinceLastCheck += count;
      store.currentBlockId = blockId + 1;
      store.drawsInCurrentBlock = 0;

      if (store.completionReason !== 'none') {
        handleModeCompleted();
        return false;
      }
      return true;
    },
  });
}

function handleModeCompleted(): void {
  stopSimulation(true);
  updateAllUI(true);
  scannerStageUI.showCompletionStage(true);

  if (store.completionReason === 'jackpot') {
    playJackpotFanfare();
    if (uiMode === 'simple') {
      simpleModeUI.launchJackpotConfetti();
    }
    hallOfFameUI.recordJackpotRun({
      seed: store.masterSeed,
      ticketCount: store.ticketCount,
      draws: store.totalDraws,
      years: store.getSimulatedYears(),
      jackpotNet: store.getEffectiveJackpotPayout(),
      netBalance: store.getEffectiveTotalWon() - store.totalSpent,
      mode: store.gameMode,
    });
    if (store.gameMode === 'lifetime') {
      hallOfFameUI.recordLifetimeCompleted(true);
    }
  } else if (store.completionReason === 'lifetime_complete') {
    playLifetimeChime();
    hallOfFameUI.recordLifetimeCompleted(false);
  } else if (store.completionReason === 'bankroll_broke') {
    playBustTone();
    hallOfFameUI.recordBankrollSurvived(store.bankroll.drawsSurvived, store.masterSeed);
  }
}

function startSimulation(): void {
  ticketModalUI.close();
  if (store.completionReason !== 'none') {
    resetForNewRun();
  }
  store.isRunning = true;
  const now = performance.now();
  runStartTime = now;
  drawsAtRunStart = store.totalDraws;
  lastSpeedCheckTime = now;
  lastFrameTime = now;
  drawsSinceLastCheck = 0;
  speedCarryDraws = 0;

  controlsUI.renderAll();
  applyUiModeLayout();
  elStatusDot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse';
  elStatusText.textContent = t('statusRunning');
  scannerStageUI.setRunningState(true, controlsUI.getSpeedSummaryText());
  simpleModeUI.render();
  ticketDrawerUI.render();
  settingsModalUI.render();

  if (canUseWorkersNow()) {
    startWorkerWarp();
  }

  rafId = requestAnimationFrame(tick);
}

function stopSimulation(completed = false): void {
  const finishTime = performance.now();
  store.isRunning = false;
  workerPool.halt();
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  controlsUI.renderAll();
  applyUiModeLayout();

  if (completed) {
    const runDraws = store.totalDraws - drawsAtRunStart;
    const elapsedSec = Math.max(0.001, (finishTime - runStartTime) / 1000);
    const avgRate = runDraws > 0 ? Math.round(runDraws / elapsedSec) : currentDrawsPerSec;
    elSpeedReadout.textContent = formatInt(avgRate);
    elStatusDot.className =
      store.completionReason === 'bankroll_broke'
        ? 'w-2 h-2 rounded-full bg-rose-400'
        : 'w-2 h-2 rounded-full bg-amber-400';
    elStatusText.textContent =
      store.completionReason === 'jackpot'
        ? t('statusJackpot')
        : store.completionReason === 'lifetime_complete'
          ? t('statusLifetimeDone')
          : t('statusBroke');
  } else {
    elSpeedReadout.textContent = '0';
    elStatusDot.className =
      store.totalDraws > 0
        ? 'w-2 h-2 rounded-full bg-amber-500'
        : 'w-2 h-2 rounded-full bg-slate-500';
    elStatusText.textContent = store.totalDraws > 0 ? t('statusPaused') : t('statusReady');
    scannerStageUI.setRunningState(false, '');
    simpleModeUI.render();
    ticketDrawerUI.render();
  }
  settingsModalUI.render();
}

function tick(now: number): void {
  if (!store.isRunning) return;

  const dt = lastFrameTime > 0 ? Math.min(100, Math.max(1, now - lastFrameTime)) : 16.67;
  lastFrameTime = now;

  if (store.speedMetric === 'warp') {
    if (canUseWorkersNow()) {
      updateAllUI(false);
    } else {
      // Bankroll mode or partial block alignment runs frame-budgeted locally
      const budgetMs = Math.max(3, Math.min(12, dt * 0.72));
      const deadline = performance.now() + budgetMs;
      while (store.completionReason === 'none' && performance.now() < deadline) {
        const chunk =
          store.gameMode === 'bankroll'
            ? 250
            : Math.min(50_000, BLOCK_SIZE - store.drawsInCurrentBlock);
        const done = store.runLocalDraws(chunk);
        drawsSinceLastCheck += done;
        if (done === 0) break;
        if (canUseWorkersNow()) {
          startWorkerWarp();
          break;
        }
      }
      updateAllUI(false);
    }
  } else {
    const targetDps = store.getTargetDrawsPerSec();
    speedCarryDraws += (dt / 1000) * targetDps;
    let toRun = Math.floor(speedCarryDraws);
    if (toRun > 0) {
      speedCarryDraws -= toRun;
      if (toRun <= 20_000) {
        drawsSinceLastCheck += store.runLocalDraws(toRun);
      } else {
        const deadline = performance.now() + 12;
        while (toRun > 0 && store.completionReason === 'none') {
          const chunk = Math.min(toRun, 20_000);
          const done = store.runLocalDraws(chunk);
          drawsSinceLastCheck += done;
          toRun -= chunk;
          if (done === 0 || (toRun > 0 && performance.now() >= deadline)) {
            speedCarryDraws = 0;
            break;
          }
        }
      }
      updateAllUI(targetDps <= 12);
    }
  }

  const elapsed = now - lastSpeedCheckTime;
  if (elapsed >= 120) {
    const targetDps = store.getTargetDrawsPerSec();
    if (store.speedMetric !== 'warp' && targetDps < 20) {
      elSpeedReadout.textContent =
        targetDps < 10 ? targetDps.toFixed(1) : String(Math.round(targetDps));
    } else {
      currentDrawsPerSec = Math.round((drawsSinceLastCheck / elapsed) * 1000);
      elSpeedReadout.textContent = formatInt(currentDrawsPerSec);
    }
    drawsSinceLastCheck = 0;
    lastSpeedCheckTime = now;
  }

  if (store.completionReason !== 'none') {
    handleModeCompleted();
    return;
  }

  rafId = requestAnimationFrame(tick);
}

function updateAllUI(fullRedraw = false): void {
  if (uiMode === 'simple') {
    simpleModeUI.render();
  }
  if (uiMode === 'advanced' || store.completionReason !== 'none') {
    telemetryUI.render();
    prizeTablesUI.render();
    scannerStageUI.updateScanner(true);
  }

  if (settings.showMilestoneToasts && store.totalDraws > 0) {
    milestoneToasts.checkYears(store.getSimulatedYears());
  }

  const now = performance.now();
  if (fullRedraw || store.completionReason !== 'none' || now - lastTicketLiveRenderTime >= 140) {
    lastTicketLiveRenderTime = now;
    ticketDrawerUI.render();
  }
  if (
    uiMode === 'advanced' &&
    (fullRedraw || store.completionReason !== 'none' || now - lastEtfLiveRenderTime >= 180)
  ) {
    lastEtfLiveRenderTime = now;
    etfPanelUI.render();
  }
}

function applyLocaleTexts(): void {
  const loc = getLocale();
  elLocaleSelect.value = loc;
  elLocaleBtns.forEach((btn) => {
    const active = btn.dataset.locale === loc;
    btn.className = active
      ? 'locale-btn px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer bg-blue-600 text-white'
      : 'locale-btn px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer text-slate-400 hover:text-white';
  });

  const map: Array<[string, Parameters<typeof t>[0]]> = [
    ['appTitleText', 'appTitle'],
    ['swissBadgeText', 'swissBadge'],
    ['speedUnitReadout', 'drawsPerSecUnit'],
    ['controlsTitleText', 'controlsTitle'],
    ['costPerDrawLabel', 'costPerDraw'],
    ['gameModeLabelText', 'gameModeLabel'],
    ['startingWalletLabelText', 'startingWalletLabel'],
    ['sniperThresholdLabelText', 'sniperThresholdLabel'],
    ['activeTicketsLabelText', 'activeTicketsLabel'],
    ['simSpeedLabelText', 'simSpeedLabel'],
    ['swissTaxTitleText', 'swissTaxTitle'],
    ['superStarTitleText', 'superStarTitle'],
    ['superStarSubText', 'superStarSub'],
    ['randomEachDrawTitleText', 'randomEachDrawTitle'],
    ['randomEachDrawSubText', 'randomEachDrawSub'],
    ['seedLabelText', 'seedLabel'],
    ['copyReplayBtn', 'copyLinkBtn'],
    ['stepBtnTitle', 'step1Draw'],
    ['stepBtnSub', 'step1DrawSub'],
    ['lifetimeBtnTitle', 'run1Lifetime'],
    ['lifetimeBtnSub', 'run1LifetimeSub'],
    ['newTicketsBtn', 'newTicketsBtn'],
    ['resetBtn', 'resetBtn'],
    ['telemetryTitleText', 'telemetryTitle'],
    ['statSpentLabel', 'totalSpentLabel'],
    ['statWonLabel', 'totalWonLabel'],
    ['statBalanceLabel', 'netBalanceLabel'],
    ['walletRemainingLabelText', 'walletRemainingLabel'],
    ['latestEmDrawLabel', 'latestEmDraw'],
    ['latestScDrawLabel', 'latestScDraw'],
    ['latestSsDrawLabel', 'latestSsDraw'],
    ['nearMissHeadingText', 'nearMissHeading'],
    ['openReceiptBtnText', 'receiptShareBtn'],
    ['bannerResetBtn', 'runAnotherBtn'],
    ['etfTitleText', 'etfTitle'],
    ['etfSpentLabelText', 'etfLotterySpent'],
    ['etfLotteryWonLabelText', 'etfLotteryWon'],
    ['etfShadowLabelText', 'etfShadowValue'],
    ['etfGapLabelText', 'etfGapLabel'],
    ['ticketsSectionTitleText', 'ticketsSectionTitle'],
    ['ticketsSectionSubText', 'ticketsSectionSub'],
    ['openSetupFromTicketsBtn', 'setupSlipBtn'],
    ['clearCustomBtn', 'resetCustomBtn'],
    ['emTableTitleText', 'emTableTitle'],
    ['emTableSubText', 'emTableSub'],
    ['scTableTitleText', 'scTableTitle'],
    ['scTableSubText', 'scTableSub'],
    ['scTotalWonLabelText', 'scTotalWonLabel'],
    ['ssTableTitleText', 'ssTableTitle'],
    ['ssTableSubText', 'ssTableSub'],
    ['ssTotalWonLabelText', 'ssTotalWonLabel'],
    ['hofTitleText', 'hofTitle'],
    ['hofSubText', 'hofSub'],
    ['hofClearBtn', 'hofClearBtn'],
    ['hofLuckiestLabel', 'hofLuckiest'],
    ['hofCursedLabel', 'hofCursed'],
    ['hofLifetimesLabel', 'hofLifetimes'],
    ['hofBestBankrollLabel', 'hofBestBankroll'],
    ['receiptModalTitleText', 'receiptModalTitle'],
  ];

  for (const [id, key] of map) {
    const el = document.getElementById(id);
    if (el) el.textContent = t(key);
  }

  // Mode buttons
  const modeMap: Record<GameModeId, Parameters<typeof t>[0]> = {
    classic: 'modeClassic',
    lifetime: 'modeLifetime',
    bankroll: 'modeBankroll',
    sniper: 'modeSniper',
  };
  document.querySelectorAll<HTMLButtonElement>('#gameModeTabs .mode-btn').forEach((btn) => {
    const m = btn.dataset.mode as GameModeId;
    if (m && modeMap[m]) btn.textContent = t(modeMap[m]);
  });

  // Speed metric buttons
  const metricMap: Record<SpeedMetric, Parameters<typeof t>[0]> = {
    draws: 'metricDraws',
    days: 'metricDays',
    years: 'metricYears',
    warp: 'warpLabel',
  };
  document.querySelectorAll<HTMLButtonElement>('#speedMetricSelector .metric-btn').forEach((btn) => {
    const m = btn.dataset.metric as SpeedMetric;
    if (m && metricMap[m]) btn.textContent = t(metricMap[m]);
  });

  elSettingsToggleBtn.title = t('settingsBtnTitle');
  elSettingsToggleBtn.setAttribute('aria-label', t('settingsBtnTitle'));
  applyUiModeLayout();
  controlsUI.renderAll();
  setupWizardUI.render();
  simpleModeUI.render();
  telemetryUI.render();
  scannerStageUI.updateScanner(false);
  etfPanelUI.render();
  ticketDrawerUI.render();
  hallOfFameUI.render();
  settingsModalUI.render();
  timelineModalUI.refreshLocale();
  if (store.completionReason !== 'none') {
    scannerStageUI.refreshVictoryTaxView();
  }
}

function updateSoundButton(): void {
  const m = isSoundMuted();
  elSoundToggleBtn.textContent = m ? '🔇' : '🔊';
  elSoundToggleBtn.title = m ? 'Sound muted' : 'Sound on';
}

elSoundToggleBtn.addEventListener('click', toggleSound);

elSettingsToggleBtn.addEventListener('click', () => {
  settingsModalUI.open();
});

elUiModeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.uiMode as UiMode;
    if (next && (next !== uiMode || inSetupStep)) {
      setUiMode(next);
    }
  });
});

elOpenSetupFromTicketsBtn.addEventListener('click', () => {
  openSetupFlow(true);
});

elLocaleBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const next = btn.dataset.locale as Locale;
    if (next) {
      setLocale(next);
      applyLocaleTexts();
    }
  });
});

elLocaleSelect.addEventListener('change', () => {
  const next = elLocaleSelect.value as Locale;
  if (next) {
    setLocale(next);
    applyLocaleTexts();
  }
});

// Register lightweight PWA Service Worker (relative path for GitHub Pages subpath safety)
if (
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.location.protocol !== 'file:' &&
  !window.location.hostname.includes('localhost')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

controlsUI.setUiMode(uiMode);
controlsUI.setAutoNewSeed(settings.autoNewSeed);
simpleModeUI.setAutoNewSeed(settings.autoNewSeed);
simpleModeUI.setEtfInsightAllowed(settings.showSimpleEtfInsight);
ticketDrawerUI.setUiMode(uiMode);
ticketModalUI.setUiMode(uiMode);
setupWizardUI.setCanCancel(false);
updateSoundButton();
applyLocaleTexts();
updateAllUI(true);
