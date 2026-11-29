import { detectInitialLocale } from '../i18n/locales';
import { type SimSettings, loadSettings } from '../settings';
import { type ReplayConfig, decodeReplayHash } from '../share/urlCodec';
import { SimStore } from '../store';

export const UI_MODE_STORAGE_KEY = 'em_sim_ui_mode_v1';
export type UiMode = 'simple' | 'advanced';

export interface BootstrapResult {
  settings: SimSettings;
  uiMode: UiMode;
  inSetupStep: boolean;
  store: SimStore;
}

export function loadInitialUiMode(initialReplay: ReplayConfig | null): UiMode {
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

export function saveUiMode(mode: UiMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage failure
  }
}

export function hydrateStore(
  settings: SimSettings,
  initialReplay: ReplayConfig | null
): SimStore {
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
    if (initialReplay.sniperThreshold) {
      store.sniperThreshold = initialReplay.sniperThreshold;
    }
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
  return store;
}

export function bootstrapApp(): BootstrapResult {
  detectInitialLocale();
  const initialReplay =
    typeof window !== 'undefined'
      ? decodeReplayHash(window.location.hash || window.location.search)
      : null;
  const settings = loadSettings();
  const uiMode = loadInitialUiMode(initialReplay);
  const inSetupStep = initialReplay === null && uiMode === 'simple';
  const store = hydrateStore(settings, initialReplay);
  return { settings, uiMode, inSetupStep, store };
}

export function registerServiceWorker(): void {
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
}
