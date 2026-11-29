import { type I18nKey, getLocale, t } from '../i18n/locales';
import { computeEtfPortfolioValue } from '../model/opportunityCost';
import { getHistoricalEquivalent } from '../model/timeline';
import type { ReceiptData } from '../share/receiptCanvas';
import { buildReplayUrl, encodeReplayHash, type ReplayConfig } from '../share/urlCodec';
import type { SimStore } from '../store';
import { formatSeedHex } from '../ui/format';
import type { GameModeId } from '../modes/types';

const MODE_LABEL_KEYS: Record<GameModeId, I18nKey> = {
  classic: 'modeClassic',
  lifetime: 'modeLifetime',
  bankroll: 'modeBankroll',
  sniper: 'modeSniper',
};
import type { ReceiptModalUI } from '../ui/receiptModal';
import type { TimelineModalParams, TimelineModalUI } from '../ui/timelineModal';

export function buildCurrentReplayConfig(store: SimStore): ReplayConfig {
  const customs = store.randomEachDraw
    ? []
    : store.ticketPool
        .map((tk, slot) =>
          tk && tk.isCustom ? { slot, main: tk.main, stars: tk.stars } : null
        )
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

let loadNoticeTimer: number | undefined;

/**
 * Lazy chunks can fail to load offline, or after a deploy replaced the files an
 * open page still points to. Tell the user instead of silently doing nothing.
 */
function showLoadFailedNotice(): void {
  let el = document.getElementById('loadFailedNotice');
  if (!el) {
    el = document.createElement('div');
    el.id = 'loadFailedNotice';
    el.setAttribute('role', 'alert');
    el.className =
      'fixed left-1/2 bottom-6 -translate-x-1/2 z-[100] max-w-[calc(100vw-2rem)] px-4 py-3 rounded-xl bg-rose-950/95 border border-rose-500/50 text-rose-100 text-sm font-semibold shadow-xl flex items-center gap-3';
    const text = document.createElement('span');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'shrink-0 px-3 py-1 rounded-lg bg-rose-500/30 hover:bg-rose-500/50 border border-rose-400/50 text-xs font-bold cursor-pointer';
    btn.addEventListener('click', () => window.location.reload());
    el.append(text, btn);
    document.body.appendChild(el);
  }
  const [text, btn] = el.children as unknown as [HTMLElement, HTMLElement];
  text.textContent = t('loadFailedNotice');
  btn.textContent = t('loadFailedReload');
  el.classList.remove('hidden');
  window.clearTimeout(loadNoticeTimer);
  loadNoticeTimer = window.setTimeout(() => el?.classList.add('hidden'), 8000);
}

export class ShareActions {
  private readonly store: SimStore;
  private readonly getLuckBadgeText: () => string;
  private readonly onLinkCopied: () => void;

  private receiptModal: ReceiptModalUI | null = null;
  private receiptModalPromise: Promise<ReceiptModalUI> | null = null;
  private timelineModal: TimelineModalUI | null = null;
  private timelineModalPromise: Promise<TimelineModalUI> | null = null;

  constructor(
    store: SimStore,
    getLuckBadgeText: () => string,
    onLinkCopied: () => void
  ) {
    this.store = store;
    this.getLuckBadgeText = getLuckBadgeText;
    this.onLinkCopied = onLinkCopied;
  }

  private getReceiptModal(): Promise<ReceiptModalUI> {
    if (this.receiptModal) return Promise.resolve(this.receiptModal);
    if (!this.receiptModalPromise) {
      this.receiptModalPromise = import('../ui/receiptModal')
        .then(({ ReceiptModalUI }) => {
          this.receiptModal = new ReceiptModalUI(() => this.copyReplayLink());
          return this.receiptModal;
        })
        .catch((err) => {
          this.receiptModalPromise = null;
          throw err;
        });
    }
    return this.receiptModalPromise;
  }

  private getTimelineModal(): Promise<TimelineModalUI> {
    if (this.timelineModal) return Promise.resolve(this.timelineModal);
    if (!this.timelineModalPromise) {
      this.timelineModalPromise = import('../ui/timelineModal')
        .then(({ TimelineModalUI }) => {
          this.timelineModal = new TimelineModalUI();
          return this.timelineModal;
        })
        .catch((err) => {
          this.timelineModalPromise = null;
          throw err;
        });
    }
    return this.timelineModalPromise;
  }

  copyReplayLink(): void {
    const cfg = buildCurrentReplayConfig(this.store);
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
    this.onLinkCopied();
  }

  openTimelineModal(): void {
    const params: TimelineModalParams = {
      draws: this.store.totalDraws,
      years: this.store.getSimulatedYears(),
      isSniperCalendar: this.store.gameMode === 'sniper',
      ticketCount: this.store.ticketCount,
      isJackpot: this.store.completionReason === 'jackpot',
    };
    void this.getTimelineModal()
      .then((modal) => modal.open(params))
      .catch(() => showLoadFailedNotice());
  }

  openReceiptModal(): void {
    const years = this.store.getSimulatedYears();
    const etf = computeEtfPortfolioValue(
      this.store.totalDraws,
      this.store.costPerDraw,
      this.store.etfAnnualReturn,
      true
    );
    const totalWon = this.store.getEffectiveTotalWon();
    const data: ReceiptData = {
      locale: getLocale(),
      mode: this.store.gameMode,
      seedHex: formatSeedHex(this.store.masterSeed),
      tickets: this.store.tickets,
      winningTicketIndex: this.store.winningTicketIndex,
      draws: this.store.totalDraws,
      calendarYears: years,
      historicalEquivalent: getHistoricalEquivalent(years),
      totalSpent: this.store.totalSpent,
      emWonNet: this.store.getEffectiveTotalWonEM(),
      scWon: this.store.totalWonSC,
      ssWon: this.store.totalWonSS,
      jackpotGross: this.store.lastJackpotMeta ? this.store.lastJackpotMeta.grossPayout : 0,
      swissTaxPaid: this.store.totalEmTax,
      netBalance: totalWon - this.store.totalSpent,
      etfValue: etf.etfValue,
      enableSuperStar: this.store.enableSuperStar,
      applySwissTax: this.store.applySwissTax,
      luckBadgeText: this.getLuckBadgeText(),
      replayUrl: buildReplayUrl(buildCurrentReplayConfig(this.store)),
      labels: {
        subtitle: 'SWISSLOS / LOTERIE ROMANDE SIMULATOR',
        modeLabel: t('gameModeLabel'),
        modeValue: t(MODE_LABEL_KEYS[this.store.gameMode]),
        seedLabel: t('seedLabel'),
        drawsLabel: t('totalDrawsLabel'),
        yearsLabel: t('timePlayedLabel'),
        historyLabel: t('receiptTimelineLabel'),
        ticketsHeader: t('ticketsSectionTitle'),
        spentLabel: t('totalSpentLabel'),
        emWonLabel: t('receiptEmWonLabel'),
        scWonLabel: t('receiptScWonLabel'),
        ssWonLabel: t('receiptSsWonLabel'),
        jackpotLabel: t('receiptJackpotGrossLabel'),
        taxLabel: t('receiptSwissTaxLabel'),
        netLabel: t('victoryFinalNet'),
        etfLabel: t('receiptEtfLabel', {
          rate: (this.store.etfAnnualReturn * 100).toFixed(1),
        }),
        scanReplay: t('receiptScanReplay'),
        yearsValue: t('receiptYears', { years: years.toLocaleString('en-US') }),
        taxOff: t('receiptTaxOff'),
        deterministicLine: t('receiptDeterministic'),
        editionLine: t('receiptEdition'),
      },
    };
    void this.getReceiptModal()
      .then((modal) => modal.open(data))
      .catch(() => showLoadFailedNotice());
  }

  refreshTimelineLocale(): void {
    this.timelineModal?.refreshLocale();
  }
}
