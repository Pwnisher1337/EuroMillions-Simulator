import { type I18nKey, type Locale, getLocale, setLocale, t } from '../i18n/locales';
import type { GameModeId } from '../modes/types';
import type { SpeedMetric } from '../store';

const MODE_LABEL_MAP: Record<GameModeId, I18nKey> = {
  classic: 'modeClassic',
  lifetime: 'modeLifetime',
  bankroll: 'modeBankroll',
  sniper: 'modeSniper',
};

const METRIC_LABEL_MAP: Record<SpeedMetric, I18nKey> = {
  draws: 'metricDraws',
  days: 'metricDays',
  years: 'metricYears',
  warp: 'warpLabel',
};

export class I18nDomBinder {
  private readonly staticNodes: Array<[HTMLElement, I18nKey]> = [];
  private readonly elLocaleBtns = document.querySelectorAll<HTMLButtonElement>(
    '#localeSwitcher .locale-btn'
  );
  private readonly elLocaleSelect = document.getElementById('localeSelect') as HTMLSelectElement;
  private readonly elSettingsToggleBtn = document.getElementById(
    'settingsToggleBtn'
  ) as HTMLButtonElement;
  private readonly elModeBtns = document.querySelectorAll<HTMLButtonElement>(
    '#gameModeTabs .mode-btn'
  );
  private readonly elMetricBtns = document.querySelectorAll<HTMLButtonElement>(
    '#speedMetricSelector .metric-btn'
  );

  constructor() {
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n as I18nKey | undefined;
      if (key) {
        this.staticNodes.push([el, key]);
      }
    });
  }

  bindLocaleControls(onLocaleChanged: () => void): void {
    this.elLocaleBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.locale as Locale;
        if (next) {
          setLocale(next);
          onLocaleChanged();
        }
      });
    });

    this.elLocaleSelect.addEventListener('change', () => {
      const next = this.elLocaleSelect.value as Locale;
      if (next) {
        setLocale(next);
        onLocaleChanged();
      }
    });
  }

  applyStaticTexts(): void {
    const loc = getLocale();
    this.elLocaleSelect.value = loc;
    this.elLocaleBtns.forEach((btn) => {
      const active = btn.dataset.locale === loc;
      btn.className = active
        ? 'locale-btn px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer bg-blue-600 text-white'
        : 'locale-btn px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer text-slate-400 hover:text-white';
    });

    for (const [el, key] of this.staticNodes) {
      el.textContent = t(key);
    }

    this.elModeBtns.forEach((btn) => {
      const m = btn.dataset.mode as GameModeId;
      if (m && MODE_LABEL_MAP[m]) btn.textContent = t(MODE_LABEL_MAP[m]);
    });

    this.elMetricBtns.forEach((btn) => {
      const m = btn.dataset.metric as SpeedMetric;
      if (m && METRIC_LABEL_MAP[m]) btn.textContent = t(METRIC_LABEL_MAP[m]);
    });

    const settingsTitle = t('settingsBtnTitle');
    this.elSettingsToggleBtn.title = settingsTitle;
    this.elSettingsToggleBtn.setAttribute('aria-label', settingsTitle);
  }
}
