import { getLocale, t } from '../i18n/locales';
import { computeEtfPortfolioValue } from '../model/opportunityCost';
import { getHistoricalEquivalent } from '../model/timeline';
import type { ReceiptData } from '../share/receiptCanvas';
import { buildReplayUrl, encodeReplayHash, type ReplayConfig } from '../share/urlCodec';
import type { SimStore } from '../store';
import { formatSeedHex } from '../ui/format';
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
      .catch(() => undefined);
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
        etfLabel: `Shadow ETF (${(this.store.etfAnnualReturn * 100).toFixed(1)}%)`,
        scanReplay: 'Scan to Replay Exact Seed',
      },
    };
    void this.getReceiptModal()
      .then((modal) => modal.open(data))
      .catch(() => undefined);
  }

  refreshTimelineLocale(): void {
    this.timelineModal?.refreshLocale();
  }
}
