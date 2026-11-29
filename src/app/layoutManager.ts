import { t } from '../i18n/locales';
import type { SimStore } from '../store';
import type { ControlsUI } from '../ui/controls';
import type { EtfPanelUI } from '../ui/etfPanel';
import { formatInt } from '../ui/format';
import type { HallOfFameUI } from '../ui/hallOfFame';
import type { PrizeTablesUI } from '../ui/prizeTables';
import type { ScannerStageUI } from '../ui/scannerStage';
import type { SettingsModalUI } from '../ui/settingsModal';
import type { SetupWizardUI } from '../ui/setupWizard';
import type { SimpleModeUI } from '../ui/simpleMode';
import { isSoundMuted } from '../ui/soundEffects';
import type { TelemetryUI } from '../ui/telemetry';
import type { TicketDrawerUI } from '../ui/ticketDrawer';
import type { TicketModalUI } from '../ui/ticketModal';
import { type UiMode, saveUiMode } from './bootstrap';
import type { I18nDomBinder } from './i18nDom';
import type { ShareActions } from './shareActions';

export interface UiViews {
  controlsUI: ControlsUI;
  telemetryUI: TelemetryUI;
  etfPanelUI: EtfPanelUI;
  prizeTablesUI: PrizeTablesUI;
  ticketDrawerUI: TicketDrawerUI;
  ticketModalUI: TicketModalUI;
  setupWizardUI: SetupWizardUI;
  simpleModeUI: SimpleModeUI;
  hallOfFameUI: HallOfFameUI;
  scannerStageUI: ScannerStageUI;
  settingsModalUI: SettingsModalUI;
}

export class LayoutManager {
  private readonly store: SimStore;
  private readonly i18nDom: I18nDomBinder;
  private readonly shareActions: ShareActions;

  private _uiMode: UiMode;
  private _inSetupStep: boolean;
  private views: UiViews | null = null;

  private lastTicketLiveRenderTime = 0;
  private lastEtfLiveRenderTime = 0;

  private readonly elStatusBadge = document.getElementById('statusBadge')!;
  private readonly elStatusDot = document.getElementById('statusDot')!;
  private readonly elStatusText = document.getElementById('statusText')!;
  private readonly elSpeedBadgeWrap = document.getElementById('speedBadgeWrap')!;
  private readonly elSpeedReadout = document.getElementById('speedReadout')!;
  private readonly elSoundToggleBtn = document.getElementById(
    'soundToggleBtn'
  ) as HTMLButtonElement;
  private readonly elSettingsToggleBtn = document.getElementById(
    'settingsToggleBtn'
  ) as HTMLButtonElement;
  private readonly elUiModeBtns = document.querySelectorAll<HTMLButtonElement>(
    '#uiModeSwitcher .ui-mode-btn'
  );

  private readonly elTicketSetupSection = document.getElementById('ticketSetupSection')!;
  private readonly elSimpleSimSection = document.getElementById('simpleSimSection')!;
  private readonly elAdvancedTopGrid = document.getElementById('advancedTopGrid')!;
  private readonly elEtfPanelSection = document.getElementById('etfPanelSection')!;
  private readonly elTicketsSection = document.getElementById('ticketsSection')!;
  private readonly elSimpleFooterHint = document.getElementById('simpleFooterHint')!;
  private readonly elPrizeTablesGrid = document.getElementById('prizeTablesGrid')!;
  private readonly elHofSection = document.getElementById('hofSection')!;
  private readonly elOpenSetupFromTicketsBtn = document.getElementById(
    'openSetupFromTicketsBtn'
  ) as HTMLButtonElement;

  constructor(
    store: SimStore,
    initialUiMode: UiMode,
    initialInSetupStep: boolean,
    i18nDom: I18nDomBinder,
    shareActions: ShareActions
  ) {
    this.store = store;
    this._uiMode = initialUiMode;
    this._inSetupStep = initialInSetupStep;
    this.i18nDom = i18nDom;
    this.shareActions = shareActions;
  }

  get uiMode(): UiMode {
    return this._uiMode;
  }

  get inSetupStep(): boolean {
    return this._inSetupStep;
  }

  attachViews(views: UiViews): void {
    this.views = views;
  }

  bindHeaderEvents(handlers: {
    onToggleSound(): void;
    onOpenSettings(): void;
    onOpenSetup(): void;
    onLocaleChanged(): void;
  }): void {
    this.elSoundToggleBtn.addEventListener('click', handlers.onToggleSound);
    this.elSettingsToggleBtn.addEventListener('click', handlers.onOpenSettings);

    this.elUiModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.uiMode as UiMode;
        if (next && (next !== this._uiMode || this._inSetupStep)) {
          this.setUiMode(next);
        }
      });
    });

    this.elOpenSetupFromTicketsBtn.addEventListener('click', handlers.onOpenSetup);
    this.i18nDom.bindLocaleControls(handlers.onLocaleChanged);
  }

  applyUiModeLayout(): void {
    const showSetup = this._inSetupStep;
    const showSimple = !this._inSetupStep && this._uiMode === 'simple';
    const showAdvanced = !this._inSetupStep && this._uiMode === 'advanced';

    this.elUiModeBtns.forEach((btn) => {
      const mode = btn.dataset.uiMode as UiMode | undefined;
      const active = mode === this._uiMode;
      btn.textContent = mode === 'advanced' ? t('uiModeAdvanced') : t('uiModeSimple');
      btn.className = active
        ? 'ui-mode-btn px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer swisslos-choice-active'
        : 'ui-mode-btn px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer text-slate-400 hover:text-white';
    });

    this.elTicketSetupSection.classList.toggle('hidden', !showSetup);
    this.elSimpleSimSection.classList.toggle('hidden', !showSimple);
    this.elSimpleFooterHint.classList.toggle('hidden', !showSimple);

    this.elAdvancedTopGrid.classList.toggle('hidden', !showAdvanced);
    this.elEtfPanelSection.classList.toggle('hidden', !showAdvanced);
    this.elPrizeTablesGrid.classList.toggle('hidden', !showAdvanced);
    this.elHofSection.classList.toggle('hidden', !showAdvanced);
    this.views?.prizeTablesUI.setHideSuperStar(!showAdvanced);

    this.elTicketsSection.classList.toggle('hidden', showSetup);
    this.elTicketsSection.classList.toggle('max-w-3xl', showSimple);
    this.elTicketsSection.classList.toggle('mx-auto', showSimple);
    this.elOpenSetupFromTicketsBtn.classList.toggle('hidden', showSimple);
    this.elOpenSetupFromTicketsBtn.disabled = this.store.isRunning;

    this.elStatusBadge.classList.toggle(
      'hidden',
      showSetup ||
        (showSimple && !this.store.isRunning && this.store.completionReason === 'none')
    );
    this.elSpeedBadgeWrap.classList.toggle(
      'hidden',
      showSetup || (showSimple && !this.store.isRunning)
    );
  }

  setUiMode(mode: UiMode): void {
    this._uiMode = mode;
    if (mode === 'advanced') {
      this._inSetupStep = false;
    }
    saveUiMode(mode);
    const v = this.views!;
    v.controlsUI.setUiMode(mode);
    v.ticketDrawerUI.setUiMode(mode);
    v.ticketModalUI.setUiMode(mode);
    this.applyUiModeLayout();
    v.controlsUI.renderAll();
    if (mode === 'advanced') {
      v.hallOfFameUI.render();
    }
    this.updateAllUI(true, false);
  }

  openSetupFlow(canCancel: boolean): void {
    if (this.store.isRunning) return;
    this._inSetupStep = true;
    const v = this.views!;
    v.setupWizardUI.setCanCancel(canCancel);
    v.setupWizardUI.render();
    this.applyUiModeLayout();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  finishSetupFlow(): void {
    this._inSetupStep = false;
    this.applyUiModeLayout();
    this.updateAllUI(true, false);
  }

  resetUiCaches(): void {
    const v = this.views!;
    v.prizeTablesUI.invalidateCache();
    v.telemetryUI.resetCache();
    v.scannerStageUI.reset();
    v.simpleModeUI.stopConfetti();
  }

  renderSettingsIfOpen(): void {
    const v = this.views!;
    if (v.settingsModalUI.isOpen()) {
      v.settingsModalUI.render();
    }
  }

  updateAllUI(fullRedraw = false, allowMilestoneSound = true): void {
    if (this._inSetupStep) return;
    const v = this.views!;
    if (this._uiMode === 'simple') {
      v.simpleModeUI.render();
    }
    if (this._uiMode === 'advanced' || this.store.completionReason !== 'none') {
      v.telemetryUI.render();
      v.prizeTablesUI.render();
      v.scannerStageUI.updateScanner(allowMilestoneSound);
    }

    const now = performance.now();
    if (
      fullRedraw ||
      this.store.completionReason !== 'none' ||
      now - this.lastTicketLiveRenderTime >= 140
    ) {
      this.lastTicketLiveRenderTime = now;
      v.ticketDrawerUI.render();
    }
    if (
      this._uiMode === 'advanced' &&
      (fullRedraw ||
        this.store.completionReason !== 'none' ||
        now - this.lastEtfLiveRenderTime >= 180)
    ) {
      this.lastEtfLiveRenderTime = now;
      v.etfPanelUI.render();
    }
  }

  applyLocaleAndRender(): void {
    const v = this.views!;
    this.i18nDom.applyStaticTexts();
    this.applyUiModeLayout();
    v.controlsUI.renderAll();
    v.simpleModeUI.refreshTimelineLocale();
    v.scannerStageUI.refreshTimelineLocale();
    this.shareActions.refreshTimelineLocale();

    if (this._inSetupStep) {
      v.setupWizardUI.render();
    }
    if (this._uiMode === 'advanced') {
      v.hallOfFameUI.render();
    }
    this.renderSettingsIfOpen();
    this.updateAllUI(true, false);

    if (this.store.completionReason !== 'none') {
      v.scannerStageUI.refreshVictoryTaxView();
    }
  }

  setSpeedReadout(text: string): void {
    this.elSpeedReadout.textContent = text;
  }

  setRunningStatus(): void {
    this.elStatusDot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse';
    this.elStatusText.textContent = t('statusRunning');
  }

  setCompletedStatus(avgRate: number): void {
    this.elSpeedReadout.textContent = formatInt(avgRate);
    this.elStatusDot.className =
      this.store.completionReason === 'bankroll_broke'
        ? 'w-2 h-2 rounded-full bg-rose-400'
        : 'w-2 h-2 rounded-full bg-amber-400';
    this.elStatusText.textContent =
      this.store.completionReason === 'jackpot'
        ? t('statusJackpot')
        : this.store.completionReason === 'lifetime_complete'
          ? t('statusLifetimeDone')
          : t('statusBroke');
  }

  setPausedOrReadyStatus(): void {
    this.elSpeedReadout.textContent = '0';
    this.elStatusDot.className =
      this.store.totalDraws > 0
        ? 'w-2 h-2 rounded-full bg-amber-500'
        : 'w-2 h-2 rounded-full bg-slate-500';
    this.elStatusText.textContent =
      this.store.totalDraws > 0 ? t('statusPaused') : t('statusReady');
  }

  setLifetimeInstantStatus(): void {
    this.elStatusDot.className = 'w-2 h-2 rounded-full bg-indigo-400';
    this.elStatusText.textContent = t('statusLifetimeDone');
  }

  updateSoundButton(): void {
    const m = isSoundMuted();
    this.elSoundToggleBtn.textContent = m ? '🔇' : '🔊';
    this.elSoundToggleBtn.title = m ? 'Sound muted' : 'Sound on';
  }
}
