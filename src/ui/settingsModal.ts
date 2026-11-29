import { t } from '../i18n/locales';
import { type SimSettings, parseSeedInput } from '../settings';
import type { SimStore } from '../store';
import { formatSeedHex } from './format';
import { isSoundMuted } from './soundEffects';

export interface SettingsModalCallbacks {
  onToggleAutoNewSeed(): void;
  onToggleKeepTicketsOnNewSeed(): void;
  onApplySeed(seed: number): void;
  onRollSeedOnly(): void;
  onCopyReplayLink(): void;
  onToggleRandomEachDraw(): void;
  onToggleSwissTax(): void;
  onChangeEtfRate(rate: number): void;
  onToggleSound(): void;
  onToggleMilestoneToasts(): void;
  onToggleSimpleEtfInsight(): void;
  onResetDefaults(): void;
}

export class SettingsModalUI {
  private readonly store: SimStore;
  private readonly getSettings: () => SimSettings;
  private readonly cb: SettingsModalCallbacks;

  private readonly elModal = document.getElementById('settingsModal')!;
  private readonly elTitle = document.getElementById('settingsModalTitleText')!;
  private readonly elCloseBtn = document.getElementById('settingsCloseBtn') as HTMLButtonElement;
  private readonly elDoneBtn = document.getElementById('settingsDoneBtn') as HTMLButtonElement;
  private readonly elResetDefaultsBtn = document.getElementById('settingsResetDefaultsBtn') as HTMLButtonElement;

  private readonly elSectionSeed = document.getElementById('settingsSectionSeedText')!;
  private readonly elAutoSeedTitle = document.getElementById('settingsAutoSeedTitleText')!;
  private readonly elAutoSeedSub = document.getElementById('settingsAutoSeedSubText')!;
  private readonly elAutoSeedBtn = document.getElementById('settingsAutoSeedBtn') as HTMLButtonElement;

  private readonly elKeepTicketsTitle = document.getElementById('settingsKeepTicketsTitleText')!;
  private readonly elKeepTicketsSub = document.getElementById('settingsKeepTicketsSubText')!;
  private readonly elKeepTicketsBtn = document.getElementById('settingsKeepTicketsBtn') as HTMLButtonElement;

  private readonly elCustomSeedLabel = document.getElementById('settingsCustomSeedLabelText')!;
  private readonly elSeedInput = document.getElementById('settingsSeedInput') as HTMLInputElement;
  private readonly elApplySeedBtn = document.getElementById('settingsApplySeedBtn') as HTMLButtonElement;
  private readonly elRollSeedBtn = document.getElementById('settingsRollSeedBtn') as HTMLButtonElement;
  private readonly elCopyLinkBtn = document.getElementById('settingsCopyLinkBtn') as HTMLButtonElement;
  private readonly elSeedFeedback = document.getElementById('settingsSeedFeedback')!;

  private readonly elSectionRules = document.getElementById('settingsSectionRulesText')!;
  private readonly elRandomEachTitle = document.getElementById('settingsRandomEachTitleText')!;
  private readonly elRandomEachSub = document.getElementById('settingsRandomEachSubText')!;
  private readonly elRandomEachBtn = document.getElementById('settingsRandomEachBtn') as HTMLButtonElement;

  private readonly elSwissTaxTitle = document.getElementById('settingsSwissTaxTitleText')!;
  private readonly elSwissTaxSub = document.getElementById('settingsSwissTaxSubText')!;
  private readonly elSwissTaxBtn = document.getElementById('settingsSwissTaxBtn') as HTMLButtonElement;

  private readonly elEtfRateTitle = document.getElementById('settingsEtfRateTitleText')!;
  private readonly elEtfRateSub = document.getElementById('settingsEtfRateSubText')!;
  private readonly elEtfRateBtns = document.querySelectorAll<HTMLButtonElement>('#settingsEtfRateBtns .settings-etf-btn');

  private readonly elSectionUi = document.getElementById('settingsSectionUiText')!;
  private readonly elSoundTitle = document.getElementById('settingsSoundTitleText')!;
  private readonly elSoundSub = document.getElementById('settingsSoundSubText')!;
  private readonly elSoundBtn = document.getElementById('settingsSoundBtn') as HTMLButtonElement;

  private readonly elToastsTitle = document.getElementById('settingsToastsTitleText')!;
  private readonly elToastsSub = document.getElementById('settingsToastsSubText')!;
  private readonly elToastsBtn = document.getElementById('settingsToastsBtn') as HTMLButtonElement;

  private readonly elSimpleEtfTitle = document.getElementById('settingsSimpleEtfTitleText')!;
  private readonly elSimpleEtfSub = document.getElementById('settingsSimpleEtfSubText')!;
  private readonly elSimpleEtfBtn = document.getElementById('settingsSimpleEtfBtn') as HTMLButtonElement;

  private openState = false;
  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    store: SimStore,
    getSettings: () => SimSettings,
    cb: SettingsModalCallbacks
  ) {
    this.store = store;
    this.getSettings = getSettings;
    this.cb = cb;

    this.elCloseBtn.addEventListener('click', () => this.close());
    this.elDoneBtn.addEventListener('click', () => this.close());
    this.elModal.addEventListener('click', (e) => {
      if (e.target === this.elModal) this.close();
    });
    document.addEventListener('keydown', (e) => {
      if (this.openState && e.key === 'Escape') {
        this.close();
      }
    });

    this.elAutoSeedBtn.addEventListener('click', () => this.cb.onToggleAutoNewSeed());
    this.elKeepTicketsBtn.addEventListener('click', () =>
      this.cb.onToggleKeepTicketsOnNewSeed()
    );

    const submitSeed = () => {
      if (this.store.isRunning) return;
      const parsed = parseSeedInput(this.elSeedInput.value);
      if (parsed === null) {
        this.showSeedFeedback(t('settingsInvalidSeed'), true);
        return;
      }
      this.cb.onApplySeed(parsed);
      this.elSeedInput.value = `0x${formatSeedHex(this.store.masterSeed)}`;
      this.showSeedFeedback(t('settingsAppliedSeed'), false);
    };

    this.elApplySeedBtn.addEventListener('click', submitSeed);
    this.elSeedInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitSeed();
      }
    });

    this.elRollSeedBtn.addEventListener('click', () => {
      if (this.store.isRunning) return;
      this.cb.onRollSeedOnly();
      this.elSeedInput.value = `0x${formatSeedHex(this.store.masterSeed)}`;
      this.showSeedFeedback(t('settingsAppliedSeed'), false);
    });

    this.elCopyLinkBtn.addEventListener('click', () => this.cb.onCopyReplayLink());
    this.elRandomEachBtn.addEventListener('click', () => {
      if (this.store.isRunning) return;
      this.cb.onToggleRandomEachDraw();
    });
    this.elSwissTaxBtn.addEventListener('click', () => this.cb.onToggleSwissTax());
    this.elEtfRateBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const rate = parseFloat(btn.dataset.rate || '0.065');
        if (Number.isFinite(rate)) this.cb.onChangeEtfRate(rate);
      });
    });
    this.elSoundBtn.addEventListener('click', () => this.cb.onToggleSound());
    this.elToastsBtn.addEventListener('click', () => this.cb.onToggleMilestoneToasts());
    this.elSimpleEtfBtn.addEventListener('click', () =>
      this.cb.onToggleSimpleEtfInsight()
    );
    this.elResetDefaultsBtn.addEventListener('click', () => {
      this.cb.onResetDefaults();
      this.elSeedFeedback.classList.add('hidden');
    });
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.elSeedFeedback.classList.add('hidden');
    this.elSeedInput.value = `0x${formatSeedHex(this.store.masterSeed)}`;
    this.render();
    this.elModal.classList.remove('hidden');
    this.elModal.classList.add('flex');
  }

  close(): void {
    this.openState = false;
    this.elModal.classList.add('hidden');
    this.elModal.classList.remove('flex');
  }

  flashCopiedLink(): void {
    if (this.copyResetTimer) clearTimeout(this.copyResetTimer);
    this.elCopyLinkBtn.textContent = t('copiedLinkBtn');
    this.elCopyLinkBtn.className =
      'px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 text-[11px] font-semibold text-emerald-300 transition cursor-pointer';
    this.copyResetTimer = setTimeout(() => {
      this.elCopyLinkBtn.textContent = t('copyLinkBtn');
      this.elCopyLinkBtn.className =
        'px-2 py-0.5 rounded-md bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/35 text-[11px] font-semibold text-blue-300 transition cursor-pointer';
    }, 1800);
  }

  private showSeedFeedback(msg: string, isError: boolean): void {
    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.elSeedFeedback.textContent = msg;
    this.elSeedFeedback.className = isError
      ? 'text-[11px] font-medium text-rose-300'
      : 'text-[11px] font-medium text-emerald-300';
    this.elSeedFeedback.classList.remove('hidden');
    if (!isError) {
      this.feedbackTimer = setTimeout(() => {
        this.elSeedFeedback.classList.add('hidden');
      }, 2000);
    }
  }

  private renderSwitch(
    btn: HTMLButtonElement,
    on: boolean,
    disabled = false,
    activeTone: 'sky' | 'emerald' | 'amber' = 'emerald'
  ): void {
    btn.disabled = disabled;
    btn.setAttribute('aria-checked', String(on));
    btn.textContent = on ? t('toggleOn') : t('toggleOff');
    const activeCls =
      activeTone === 'sky'
        ? 'bg-sky-500/20 border-sky-400/50 text-sky-300 hover:bg-sky-500/30'
        : activeTone === 'amber'
          ? 'bg-amber-500/20 border-amber-400/50 text-amber-300 hover:bg-amber-500/30'
          : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300 hover:bg-emerald-500/30';
    btn.className = on
      ? `shrink-0 px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${activeCls}`
      : 'shrink-0 px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-slate-200 disabled:opacity-45 disabled:cursor-not-allowed';
  }

  render(): void {
    const s = this.getSettings();
    const running = this.store.isRunning;

    this.elTitle.textContent = t('settingsModalTitle');
    this.elSectionSeed.textContent = t('settingsSectionSeed');
    this.elAutoSeedTitle.textContent = t('settingsAutoSeedTitle');
    this.elAutoSeedSub.textContent = t('settingsAutoSeedSub');
    this.elKeepTicketsTitle.textContent = t('settingsKeepTicketsTitle');
    this.elKeepTicketsSub.textContent = t('settingsKeepTicketsSub');
    this.elCustomSeedLabel.textContent = t('settingsCustomSeedLabel');
    this.elApplySeedBtn.textContent = t('settingsApplySeedBtn');
    this.elRollSeedBtn.textContent = t('settingsRollSeedBtn');
    if (!this.copyResetTimer) {
      this.elCopyLinkBtn.textContent = t('copyLinkBtn');
    }

    this.elSectionRules.textContent = t('settingsSectionRules');
    this.elRandomEachTitle.textContent = t('randomEachDrawTitle');
    this.elRandomEachSub.textContent = t('randomEachDrawSub');
    this.elSwissTaxTitle.textContent = t('swissTaxTitle');
    this.elSwissTaxSub.textContent = this.store.applySwissTax
      ? t('swissTaxOnSub')
      : t('swissTaxOffSub');
    this.elEtfRateTitle.textContent = t('settingsEtfRateTitle');
    this.elEtfRateSub.textContent = t('settingsEtfRateSub');

    this.elSectionUi.textContent = t('settingsSectionUi');
    this.elSoundTitle.textContent = t('settingsSoundTitle');
    this.elSoundSub.textContent = t('settingsSoundSub');
    this.elToastsTitle.textContent = t('settingsToastsTitle');
    this.elToastsSub.textContent = t('settingsToastsSub');
    this.elSimpleEtfTitle.textContent = t('settingsSimpleEtfTitle');
    this.elSimpleEtfSub.textContent = t('settingsSimpleEtfSub');

    this.elResetDefaultsBtn.textContent = t('settingsResetDefaultsBtn');
    this.elDoneBtn.textContent = t('settingsDoneBtn');

    this.renderSwitch(this.elAutoSeedBtn, s.autoNewSeed, false, 'sky');
    this.renderSwitch(
      this.elKeepTicketsBtn,
      s.keepTicketsOnNewSeed,
      !s.autoNewSeed,
      'emerald'
    );
    this.elKeepTicketsTitle.className = s.autoNewSeed
      ? 'text-xs sm:text-sm font-bold text-slate-100'
      : 'text-xs sm:text-sm font-bold text-slate-500';
    this.elKeepTicketsSub.className = s.autoNewSeed
      ? 'text-[11px] text-slate-400 leading-snug'
      : 'text-[11px] text-slate-600 leading-snug';

    this.elSeedInput.disabled = running;
    this.elApplySeedBtn.disabled = running;
    this.elRollSeedBtn.disabled = running;
    if (document.activeElement !== this.elSeedInput) {
      this.elSeedInput.value = `0x${formatSeedHex(this.store.masterSeed)}`;
    }

    this.renderSwitch(this.elRandomEachBtn, this.store.randomEachDraw, running, 'amber');
    this.renderSwitch(this.elSwissTaxBtn, this.store.applySwissTax, false, 'emerald');

    this.elEtfRateBtns.forEach((btn) => {
      const rate = parseFloat(btn.dataset.rate || '0.065');
      const active = Math.abs(rate - this.store.etfAnnualReturn) < 1e-4;
      btn.className = active
        ? 'settings-etf-btn px-2 py-1 rounded-lg border text-[11px] font-mono font-bold transition cursor-pointer bg-sky-500/20 border-sky-400 text-sky-300'
        : 'settings-etf-btn px-2 py-1 rounded-lg border text-[11px] font-mono font-bold transition cursor-pointer bg-navy-900 border-slate-700 text-slate-400 hover:text-slate-200';
    });

    this.renderSwitch(this.elSoundBtn, !isSoundMuted(), false, 'emerald');
    this.renderSwitch(this.elToastsBtn, s.showMilestoneToasts, false, 'emerald');
    this.renderSwitch(this.elSimpleEtfBtn, s.showSimpleEtfInsight, false, 'sky');
  }
}
