import { DRAWS_PER_YEAR, LIFETIME_DRAWS } from '../model/tiers';
import type { GameModeId } from '../modes/types';
import { DEFAULT_SETTINGS, type SimSettings, saveSettings } from '../settings';
import { SPEED_METRICS, type SimStore, type SpeedMetric } from '../store';
import {
  isSoundMuted,
  playBustTone,
  playJackpotFanfare,
  playLifetimeChime,
  playSmallWinChime,
  setSoundMuted,
} from '../ui/soundEffects';
import type { JackpotRecord } from '../ui/hallOfFame';
import { applyReplayConfig } from './bootstrap';
import type { LayoutManager, UiViews } from './layoutManager';
import { type ShareActions, buildCurrentReplayConfig } from './shareActions';
import type { SimRunner } from './simRunner';

export class AppController {
  private readonly store: SimStore;
  private settings: SimSettings;
  private readonly simRunner: SimRunner;
  private readonly layout: LayoutManager;
  private readonly shareActions: ShareActions;
  private views: UiViews | null = null;

  constructor(
    store: SimStore,
    initialSettings: SimSettings,
    simRunner: SimRunner,
    layout: LayoutManager,
    shareActions: ShareActions
  ) {
    this.store = store;
    this.settings = initialSettings;
    this.simRunner = simRunner;
    this.layout = layout;
    this.shareActions = shareActions;
  }

  attachViews(views: UiViews): void {
    this.views = views;
  }

  getSettings(): SimSettings {
    return this.settings;
  }

  getLuckBadgeText(): string {
    return this.views?.scannerStageUI.getLastLuckBadgeText() ?? 'Run';
  }

  flashCopiedLink(): void {
    this.views?.controlsUI.flashCopiedLink();
    this.views?.settingsModalUI.flashCopiedLink();
  }

  startSimulation(): void {
    this.views!.ticketModalUI.close();
    if (this.store.completionReason !== 'none') {
      this.resetForNewRun();
    }
    this.simRunner.start();
  }

  resetForNewRun(): void {
    if (this.settings.autoNewSeed) {
      this.resetSimulation(true, !this.settings.keepTicketsOnNewSeed);
    } else {
      this.resetSimulation(false, false);
    }
  }

  resetSimulation(
    newMasterSeed = false,
    regenerateRandomTickets = newMasterSeed
  ): void {
    this.simRunner.stop(false);
    this.store.resetRunState(newMasterSeed, regenerateRandomTickets);
    this.simRunner.syncTickets();
    this.layout.resetUiCaches();
    this.layout.applyUiModeLayout();
    this.views!.controlsUI.renderAll();
    if (this.layout.inSetupStep) {
      this.views!.setupWizardUI.render();
    }
    this.layout.renderSettingsIfOpen();
    this.layout.updateAllUI(true, false);
  }

  handleModeCompleted(): void {
    const v = this.views!;
    this.simRunner.stop(true);
    this.layout.updateAllUI(true);
    v.scannerStageUI.showCompletionStage(true);

    if (this.store.completionReason === 'jackpot') {
      playJackpotFanfare();
      if (this.layout.uiMode === 'simple') {
        v.simpleModeUI.launchJackpotConfetti();
      }
      v.hallOfFameUI.recordJackpotRun({
        seed: this.store.masterSeed,
        ticketCount: this.store.ticketCount,
        draws: this.store.totalDraws,
        years: this.store.getSimulatedYears(),
        jackpotNet: this.store.getEffectiveJackpotPayout(),
        netBalance: this.store.getEffectiveTotalWon() - this.store.totalSpent,
        mode: this.store.gameMode,
        replay: buildCurrentReplayConfig(this.store),
      });
      if (this.store.gameMode === 'lifetime') {
        v.hallOfFameUI.recordLifetimeCompleted(true);
      }
    } else if (this.store.completionReason === 'lifetime_complete') {
      playLifetimeChime();
      v.hallOfFameUI.recordLifetimeCompleted(false);
    } else if (this.store.completionReason === 'bankroll_broke') {
      playBustTone();
      v.hallOfFameUI.recordBankrollSurvived(
        this.store.bankroll.drawsSurvived,
        this.store.masterSeed
      );
    }
  }

  // --- Shared Settings & Rule Actions ---

  toggleRandomEachDraw(): void {
    if (this.store.isRunning) return;
    const v = this.views!;
    this.store.setRandomEachDraw(!this.store.randomEachDraw);
    this.simRunner.syncTickets();
    v.controlsUI.renderAll();
    if (this.layout.inSetupStep) {
      v.setupWizardUI.render();
    }
    this.layout.renderSettingsIfOpen();
    this.layout.updateAllUI(true);
  }

  toggleSwissTax(): void {
    const v = this.views!;
    this.store.applySwissTax = !this.store.applySwissTax;
    this.settings.applySwissTax = this.store.applySwissTax;
    saveSettings(this.settings);
    v.controlsUI.renderToggles();
    v.prizeTablesUI.invalidateCache();
    v.telemetryUI.resetCache();
    this.layout.renderSettingsIfOpen();
    this.layout.updateAllUI(true);
    v.scannerStageUI.refreshVictoryTaxView();
  }

  changeEtfRate(rate: number): void {
    const v = this.views!;
    this.store.etfAnnualReturn = rate;
    this.settings.etfAnnualReturn = rate;
    saveSettings(this.settings);
    if (this.layout.uiMode === 'advanced' && !this.layout.inSetupStep) {
      v.etfPanelUI.render();
    }
    this.layout.renderSettingsIfOpen();
    if (this.layout.uiMode === 'simple' && !this.layout.inSetupStep) {
      v.simpleModeUI.render();
    }
  }

  toggleSound(): void {
    setSoundMuted(!isSoundMuted());
    this.layout.updateSoundButton();
    this.layout.renderSettingsIfOpen();
  }

  toggleAutoNewSeed(): void {
    const v = this.views!;
    this.settings.autoNewSeed = !this.settings.autoNewSeed;
    saveSettings(this.settings);
    v.controlsUI.setAutoNewSeed(this.settings.autoNewSeed);
    v.simpleModeUI.setAutoNewSeed(this.settings.autoNewSeed);
    if (this.layout.uiMode === 'simple' && !this.layout.inSetupStep) {
      v.simpleModeUI.render();
    }
    this.layout.renderSettingsIfOpen();
  }

  toggleKeepTicketsOnNewSeed(): void {
    this.settings.keepTicketsOnNewSeed = !this.settings.keepTicketsOnNewSeed;
    saveSettings(this.settings);
    this.layout.renderSettingsIfOpen();
  }

  applySeed(seed: number): void {
    if (this.store.isRunning) return;
    const v = this.views!;
    v.simpleModeUI.clearLastOutcome();
    this.store.setMasterSeed(seed, false);
    this.simRunner.syncTickets();
    this.layout.resetUiCaches();
    this.layout.applyUiModeLayout();
    v.controlsUI.renderAll();
    if (this.layout.inSetupStep) {
      v.setupWizardUI.render();
    }
    this.layout.renderSettingsIfOpen();
    this.layout.updateAllUI(true);
  }

  rollSeedOnly(): void {
    if (this.store.isRunning) return;
    this.views!.simpleModeUI.clearLastOutcome();
    this.resetSimulation(true, false);
  }

  toggleSimpleEtfInsight(): void {
    const v = this.views!;
    this.settings.showSimpleEtfInsight = !this.settings.showSimpleEtfInsight;
    saveSettings(this.settings);
    v.simpleModeUI.setEtfInsightAllowed(this.settings.showSimpleEtfInsight);
    if (this.layout.uiMode === 'simple' && !this.layout.inSetupStep) {
      v.simpleModeUI.render();
    }
    this.layout.renderSettingsIfOpen();
  }

  resetSettingsDefaults(): void {
    const v = this.views!;
    this.settings = { ...DEFAULT_SETTINGS };
    saveSettings(this.settings);
    setSoundMuted(false);
    this.layout.updateSoundButton();
    this.store.applySwissTax = this.settings.applySwissTax;
    this.store.etfAnnualReturn = this.settings.etfAnnualReturn;
    if (this.store.randomEachDraw && !this.store.isRunning) {
      this.store.setRandomEachDraw(false);
      this.simRunner.syncTickets();
    }
    v.controlsUI.setAutoNewSeed(this.settings.autoNewSeed);
    v.simpleModeUI.setAutoNewSeed(this.settings.autoNewSeed);
    v.simpleModeUI.setEtfInsightAllowed(this.settings.showSimpleEtfInsight);
    v.prizeTablesUI.invalidateCache();
    v.telemetryUI.resetCache();
    v.controlsUI.renderAll();
    if (this.layout.uiMode === 'advanced' && !this.layout.inSetupStep) {
      v.etfPanelUI.render();
    }
    if (this.layout.inSetupStep) {
      v.setupWizardUI.render();
    }
    this.layout.renderSettingsIfOpen();
    this.layout.updateAllUI(true);
    v.scannerStageUI.refreshVictoryTaxView();
  }

  // --- Setup & Simple Mode Actions ---

  onSlipConfigChanged(): void {
    const v = this.views!;
    if (this.store.totalDraws > 0 || this.store.completionReason !== 'none') {
      v.simpleModeUI.clearLastOutcome();
      this.store.resetRunState(false);
      this.layout.resetUiCaches();
    }
    this.simRunner.syncTickets();
    v.controlsUI.renderAll();
    this.layout.updateAllUI(true);
  }

  onSlipDrawsChanged(): void {
    const v = this.views!;
    if (!this.layout.inSetupStep && this.layout.uiMode === 'simple') {
      v.simpleModeUI.render();
    }
    v.setupWizardUI.render();
  }

  onSelectSlipDraws(draws: number): void {
    const v = this.views!;
    this.store.slipDraws = draws;
    if (!this.layout.inSetupStep && this.layout.uiMode === 'simple') {
      v.simpleModeUI.render();
    }
    if (this.layout.inSetupStep) {
      v.setupWizardUI.render();
    }
  }

  onSimpleRandomizeTickets(): void {
    if (this.store.isRunning) return;
    this.views!.simpleModeUI.clearLastOutcome();
    this.resetSimulation(true);
  }

  onSimpleReset(): void {
    const v = this.views!;
    v.simpleModeUI.resetEtfDismissed();
    v.simpleModeUI.clearLastOutcome();
    this.resetForNewRun();
  }

  onSimpleBatch(draws: number): void {
    if (this.store.isRunning) return;
    if (this.store.completionReason !== 'none' || this.store.gameMode !== 'classic') {
      this.store.gameMode = 'classic';
      this.resetForNewRun();
    }
    const outcome = this.simRunner.runSimpleBatch(draws);
    if (!outcome) return;
    this.views!.simpleModeUI.setLastOutcome(
      outcome.draws,
      outcome.spentDelta,
      outcome.wonDelta,
      outcome.bestHit
    );
    this.layout.updateAllUI(true);
    if (this.store.completionReason !== 'none') {
      this.handleModeCompleted();
    } else if (outcome.wonDelta > 0) {
      playSmallWinChime();
    }
  }

  onSimpleOneYear(): void {
    this.onSimpleBatch(Math.round(DRAWS_PER_YEAR));
  }

  onSimple80Years(): void {
    this.onSimpleBatch(LIFETIME_DRAWS);
  }

  onToggleHuntJackpot(): void {
    if (this.store.isRunning) {
      this.simRunner.stop(false);
      return;
    }
    if (this.store.completionReason !== 'none' || this.store.gameMode !== 'classic') {
      this.store.gameMode = 'classic';
      this.resetForNewRun();
    }
    this.store.speedMetric = 'warp';
    this.views!.simpleModeUI.clearLastOutcome();
    this.startSimulation();
  }

  onSimplePlayAgain(): void {
    this.store.gameMode = 'classic';
    this.store.speedMetric = 'warp';
    this.views!.simpleModeUI.clearLastOutcome();
    this.resetForNewRun();
    this.startSimulation();
  }

  onOpenEtfChart(): void {
    this.layout.setUiMode('advanced');
    requestAnimationFrame(() => {
      document
        .getElementById('etfPanelSection')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // --- Advanced Controls Actions ---

  onModeChange(mode: GameModeId): void {
    this.store.gameMode = mode;
    this.resetSimulation(false);
  }

  onBankrollChange(amount: number): void {
    this.store.bankrollStart = amount;
    this.resetSimulation(false);
  }

  onSniperThresholdChange(threshold: number): void {
    this.store.sniperThreshold = threshold;
    this.resetSimulation(false);
  }

  onTicketCountChange(count: number): void {
    const v = this.views!;
    if (this.store.completionReason !== 'none') this.resetSimulation(false);
    this.store.setTicketCount(count);
    this.simRunner.syncTickets();
    v.controlsUI.renderAll();
    v.scannerStageUI.updateScanner(false);
    v.ticketDrawerUI.render();
    v.etfPanelUI.render();
  }

  onSpeedChange(metric: SpeedMetric, presetVal?: number): void {
    const v = this.views!;
    const prevMetric = this.store.speedMetric;
    this.store.speedMetric = metric;
    if (metric !== 'warp') {
      this.store.lastSliderMetric = metric;
      if (presetVal !== undefined) {
        const idx = SPEED_METRICS[metric].steps.indexOf(presetVal);
        if (idx !== -1) this.store.speedIndices[metric] = idx;
      }
    }
    v.controlsUI.renderSpeedControls();
    if (this.store.isRunning) {
      this.simRunner.handleSpeedChanged(prevMetric, metric);
      v.scannerStageUI.setRunningState(true, v.controlsUI.getSpeedSummaryText());
    }
  }

  onSliderInput(valIndex: number): void {
    const m =
      this.store.speedMetric === 'warp'
        ? this.store.lastSliderMetric
        : this.store.speedMetric;
    this.store.speedIndices[m] = valIndex;
    this.onSpeedChange(m);
  }

  onToggleSuperStar(): void {
    if (this.store.isRunning) return;
    this.store.enableSuperStar = !this.store.enableSuperStar;
    this.resetSimulation(false);
  }

  onStartPause(): void {
    if (this.store.isRunning) this.simRunner.stop(false);
    else this.startSimulation();
  }

  onRunLifetimeInstant(): void {
    if (this.store.isRunning || this.store.gameMode === 'bankroll') return;
    this.views!.ticketModalUI.close();
    if (this.store.totalDraws > 0 || this.store.completionReason !== 'none') {
      this.resetForNewRun();
    }
    this.simRunner.runLifetimeInstant();
  }

  onNewTickets(): void {
    if (this.store.isRunning) return;
    this.resetSimulation(true, true);
  }

  // --- Ticket & Hall of Fame Actions ---

  onClearCustomTickets(): void {
    if (this.store.isRunning) return;
    if (this.store.completionReason !== 'none') this.resetSimulation(false);
    this.store.generateTickets(false);
    this.simRunner.syncTickets();
    this.views!.controlsUI.renderAll();
    this.layout.updateAllUI(true);
  }

  onToggleTicketSort(): void {
    this.store.ticketSortMode =
      this.store.ticketSortMode === 'index' ? 'roi' : 'index';
    this.views!.ticketDrawerUI.render();
  }

  onTicketModalUpdated(): void {
    this.simRunner.syncTickets();
    this.views!.controlsUI.renderAll();
    this.layout.updateAllUI(true);
  }

  onReplayHallOfFame(rec: JackpotRecord): void {
    this.simRunner.stop(false);
    applyReplayConfig(
      this.store,
      rec.replay ?? {
        // Old records only kept these; the rest comes from the current settings.
        seed: rec.seed,
        ticketCount: rec.ticketCount,
        mode: rec.mode,
        applySwissTax: this.store.applySwissTax,
        enableSuperStar: this.store.enableSuperStar,
      }
    );
    this.simRunner.syncTickets();
    this.layout.renderSettingsIfOpen();
    this.layout.resetUiCaches();
    this.views!.controlsUI.renderAll();
    this.layout.updateAllUI(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // --- SimRunner Lifecycle Hooks ---

  onSimStart(): void {
    const v = this.views!;
    v.controlsUI.renderAll();
    this.layout.applyUiModeLayout();
    this.layout.setRunningStatus();
    v.scannerStageUI.setRunningState(true, v.controlsUI.getSpeedSummaryText());
    if (this.layout.uiMode === 'simple' && !this.layout.inSetupStep) {
      v.simpleModeUI.render();
    }
    if (!this.layout.inSetupStep) {
      v.ticketDrawerUI.render();
    }
    this.layout.renderSettingsIfOpen();
  }

  onSimStop(completed: boolean, avgRate: number): void {
    const v = this.views!;
    v.controlsUI.renderAll();
    this.layout.applyUiModeLayout();
    if (completed) {
      this.layout.setCompletedStatus(avgRate);
    } else {
      this.layout.setPausedOrReadyStatus();
      v.scannerStageUI.setRunningState(false, '');
      if (this.layout.uiMode === 'simple' && !this.layout.inSetupStep) {
        v.simpleModeUI.render();
      }
      if (!this.layout.inSetupStep) {
        v.ticketDrawerUI.render();
      }
    }
    this.layout.renderSettingsIfOpen();
  }

  onLifetimeInstantFinished(): void {
    const v = this.views!;
    v.controlsUI.renderButtonsAndSeed();
    this.layout.setLifetimeInstantStatus();
    v.scannerStageUI.showInstantLifetimeSummary();
  }

  onOpenReceipt(): void {
    this.shareActions.openReceiptModal();
  }

  onOpenTimeline(): void {
    this.shareActions.openTimelineModal();
  }

  onCopyReplayLink(): void {
    this.shareActions.copyReplayLink();
  }
}
