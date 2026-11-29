import './styles.css';
import { AppController } from './app/appController';
import { bootstrapApp, registerServiceWorker } from './app/bootstrap';
import { I18nDomBinder } from './app/i18nDom';
import { LayoutManager, type UiViews } from './app/layoutManager';
import { ShareActions } from './app/shareActions';
import { SimRunner } from './app/simRunner';
import { WorkerPool } from './engine/workerPool';
import { ControlsUI } from './ui/controls';
import { EtfPanelUI } from './ui/etfPanel';
import { HallOfFameUI } from './ui/hallOfFame';
import { PrizeTablesUI } from './ui/prizeTables';
import { ScannerStageUI } from './ui/scannerStage';
import { SettingsModalUI } from './ui/settingsModal';
import { SetupWizardUI } from './ui/setupWizard';
import { SimpleModeUI } from './ui/simpleMode';
import { TelemetryUI } from './ui/telemetry';
import { TicketDrawerUI } from './ui/ticketDrawer';
import { TicketModalUI } from './ui/ticketModal';

const { settings, uiMode, inSetupStep, store } = bootstrapApp();
const workerPool = new WorkerPool(store.tickets);
const i18nDom = new I18nDomBinder();

let controller!: AppController;

const shareActions = new ShareActions(
  store,
  () => controller.getLuckBadgeText(),
  () => controller.flashCopiedLink()
);

const layout = new LayoutManager(store, uiMode, inSetupStep, i18nDom, shareActions);

const simRunner = new SimRunner(store, workerPool, {
  onStart: () => controller.onSimStart(),
  onStop: (completed, avgRate) => controller.onSimStop(completed, avgRate),
  onFrame: (forceFullRedraw) => layout.updateAllUI(forceFullRedraw),
  onSpeedUpdate: (text) => layout.setSpeedReadout(text),
  onComplete: () => controller.handleModeCompleted(),
  onLifetimeInstantFinished: () => controller.onLifetimeInstantFinished(),
});

controller = new AppController(store, settings, simRunner, layout, shareActions);

const views: UiViews = {
  telemetryUI: new TelemetryUI(store),
  etfPanelUI: new EtfPanelUI(store, (rate) => controller.changeEtfRate(rate)),
  prizeTablesUI: new PrizeTablesUI(store),
  ticketDrawerUI: new TicketDrawerUI(
    store,
    (slotIdx) => views.ticketModalUI.open(slotIdx),
    () => controller.onClearCustomTickets(),
    () => controller.onToggleTicketSort()
  ),
  ticketModalUI: new TicketModalUI(
    store,
    () => controller.onTicketModalUpdated(),
    () => layout.finishSetupFlow()
  ),
  setupWizardUI: new SetupWizardUI(store, {
    onSlipConfigChanged: () => controller.onSlipConfigChanged(),
    onSlipDrawsChanged: () => controller.onSlipDrawsChanged(),
    onToggleRandomEachDraw: () => controller.toggleRandomEachDraw(),
    onPickNumbers: () => views.ticketModalUI.open(0, true),
    onConfirmPlay: () => layout.finishSetupFlow(),
    onCancel: () => layout.finishSetupFlow(),
  }),
  simpleModeUI: new SimpleModeUI(store, {
    onChangeTickets: () => layout.openSetupFlow(true),
    onRandomizeTickets: () => controller.onSimpleRandomizeTickets(),
    onReset: () => controller.onSimpleReset(),
    onPlaySlipDraws: (draws) => controller.onSimpleBatch(draws),
    onPlayOneYear: () => controller.onSimpleOneYear(),
    onPlay80Years: () => controller.onSimple80Years(),
    onToggleHuntJackpot: () => controller.onToggleHuntJackpot(),
    onSelectSlipDraws: (draws) => controller.onSelectSlipDraws(draws),
    onOpenReceipt: () => controller.onOpenReceipt(),
    onOpenTimeline: () => controller.onOpenTimeline(),
    onPlayAgain: () => controller.onSimplePlayAgain(),
    onSwitchToAdvanced: () => layout.setUiMode('advanced'),
    onOpenEtfChart: () => controller.onOpenEtfChart(),
    onToggleRandomEachDraw: () => controller.toggleRandomEachDraw(),
    onOpenSettings: () => views.settingsModalUI.open(),
  }),
  hallOfFameUI: new HallOfFameUI((seed, ticketCount, mode) =>
    controller.onReplayHallOfFame(seed, ticketCount, mode)
  ),
  scannerStageUI: new ScannerStageUI(
    store,
    () => {
      controller.resetForNewRun();
      controller.startSimulation();
    },
    () => controller.onOpenReceipt(),
    () => controller.onOpenTimeline()
  ),
  settingsModalUI: new SettingsModalUI(
    store,
    () => controller.getSettings(),
    {
      onToggleAutoNewSeed: () => controller.toggleAutoNewSeed(),
      onToggleKeepTicketsOnNewSeed: () => controller.toggleKeepTicketsOnNewSeed(),
      onApplySeed: (seed) => controller.applySeed(seed),
      onRollSeedOnly: () => controller.rollSeedOnly(),
      onCopyReplayLink: () => controller.onCopyReplayLink(),
      onToggleRandomEachDraw: () => controller.toggleRandomEachDraw(),
      onToggleSwissTax: () => controller.toggleSwissTax(),
      onChangeEtfRate: (rate) => controller.changeEtfRate(rate),
      onToggleSound: () => controller.toggleSound(),
      onToggleSimpleEtfInsight: () => controller.toggleSimpleEtfInsight(),
      onResetDefaults: () => controller.resetSettingsDefaults(),
    }
  ),
  controlsUI: new ControlsUI(
    store,
    workerPool.available,
    workerPool.threadCount,
    {
      onModeChange: (mode) => controller.onModeChange(mode),
      onBankrollChange: (amount) => controller.onBankrollChange(amount),
      onSniperThresholdChange: (threshold) =>
        controller.onSniperThresholdChange(threshold),
      onTicketCountChange: (count) => controller.onTicketCountChange(count),
      onSpeedChange: (metric, presetVal) => controller.onSpeedChange(metric, presetVal),
      onSliderInput: (valIndex) => controller.onSliderInput(valIndex),
      onToggleSwissTax: () => controller.toggleSwissTax(),
      onToggleSuperStar: () => controller.onToggleSuperStar(),
      onToggleRandomEachDraw: () => controller.toggleRandomEachDraw(),
      onToggleAutoNewSeed: () => controller.toggleAutoNewSeed(),
      onRollSeedOnly: () => controller.rollSeedOnly(),
      onStartPause: () => controller.onStartPause(),
      onStepOne: () => simRunner.stepOne(),
      onRunLifetimeInstant: () => controller.onRunLifetimeInstant(),
      onNewTickets: () => controller.onNewTickets(),
      onReset: () => controller.resetForNewRun(),
      onCopyReplayLink: () => controller.onCopyReplayLink(),
    }
  ),
};

layout.attachViews(views);
controller.attachViews(views);

layout.bindHeaderEvents({
  onToggleSound: () => controller.toggleSound(),
  onOpenSettings: () => views.settingsModalUI.open(),
  onOpenSetup: () => layout.openSetupFlow(true),
  onLocaleChanged: () => layout.applyLocaleAndRender(),
});

views.controlsUI.setUiMode(uiMode);
views.controlsUI.setAutoNewSeed(settings.autoNewSeed);
views.simpleModeUI.setAutoNewSeed(settings.autoNewSeed);
views.simpleModeUI.setEtfInsightAllowed(settings.showSimpleEtfInsight);
views.ticketDrawerUI.setUiMode(uiMode);
views.ticketModalUI.setUiMode(uiMode);
views.setupWizardUI.setCanCancel(false);

layout.updateSoundButton();
layout.applyLocaleAndRender();
registerServiceWorker();
