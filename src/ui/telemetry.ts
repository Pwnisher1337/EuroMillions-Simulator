import { decodeMainMasksInto, decodeStarMaskInto } from '../engine/prng';
import { t } from '../i18n/locales';
import type { SimStore } from '../store';
import { formatCHF, formatInt, formatTimePlayed } from './format';

export class TelemetryUI {
  private readonly store: SimStore;

  private readonly elStatDrawsLabel = document.getElementById('statDrawsLabel')!;
  private readonly elStatDraws = document.getElementById('statDraws')!;
  private readonly elStatTimeLabel = document.getElementById('statTimeLabel')!;
  private readonly elStatTime = document.getElementById('statTime')!;
  private readonly elStatTimeSub = document.getElementById('statTimeSub')!;
  private readonly elStatSpent = document.getElementById('statSpent')!;
  private readonly elStatWon = document.getElementById('statWon')!;
  private readonly elStatBalance = document.getElementById('statBalance')!;
  private readonly elTelemetryRoiPill = document.getElementById('telemetryRoiPill')!;
  private readonly elNetReturnBar = document.getElementById('netReturnBar')!;

  private readonly elBankrollLiveCard = document.getElementById('bankrollLiveCard')!;
  private readonly elBankrollPeak = document.getElementById('bankrollPeakDisplay')!;
  private readonly elBankrollBalance = document.getElementById('bankrollBalanceDisplay')!;
  private readonly elBankrollDraws = document.getElementById('bankrollDrawsDisplay')!;
  private readonly elBankrollSparkline = document.getElementById('bankrollSparkline')!;

  private readonly elSniperLiveCard = document.getElementById('sniperLiveCard')!;
  private readonly elSniperQualifying = document.getElementById('sniperQualifyingText')!;
  private readonly elSniperSkipped = document.getElementById('sniperSkippedDisplay')!;
  private readonly elSniperCurrentPot = document.getElementById('sniperCurrentPotDisplay')!;

  private readonly elLatestMainBalls = document.getElementById('latestMainBalls')!;
  private readonly elLatestSCBalls = document.getElementById('latestSecondChanceBalls')!;
  private readonly elLatestSuperStarRow = document.getElementById('latestSuperStarRow')!;
  private readonly elLatestSuperStarCode = document.getElementById('latestSuperStarCode')!;

  private ballDomMounted = false;
  private readonly elMainBallSpans: HTMLSpanElement[] = new Array(5);
  private readonly elStarBallSpans: HTMLSpanElement[] = new Array(2);
  private readonly elScBallSpans: HTMLSpanElement[] = new Array(5);
  private readonly tmpMain5 = new Uint8Array(5);
  private readonly tmpStars2 = new Uint8Array(2);
  private readonly tmpSc5 = new Uint8Array(5);
  private prevBalanceSign = 99;

  constructor(store: SimStore) {
    this.store = store;
  }

  resetCache(): void {
    this.prevBalanceSign = 99;
    this.ballDomMounted = false;
  }

  private ensureBallDomMounted(): void {
    if (this.ballDomMounted) return;
    this.elLatestMainBalls.textContent = '';
    this.elLatestSCBalls.textContent = '';

    for (let i = 0; i < 5; i++) {
      const sp = document.createElement('span');
      sp.className =
        'w-7 h-7 rounded-full bg-blue-600 text-white border border-blue-400/60 text-xs font-bold font-mono flex items-center justify-center shadow-sm';
      this.elMainBallSpans[i] = sp;
      this.elLatestMainBalls.appendChild(sp);
    }

    const plus = document.createElement('span');
    plus.className = 'text-slate-600 mx-0.5';
    plus.textContent = '+';
    this.elLatestMainBalls.appendChild(plus);

    for (let i = 0; i < 2; i++) {
      const sp = document.createElement('span');
      sp.className =
        'w-7 h-7 rounded-lg bg-amber-400 text-navy-950 border border-amber-200 text-xs font-extrabold font-mono flex items-center justify-center shadow-sm';
      this.elStarBallSpans[i] = sp;
      this.elLatestMainBalls.appendChild(sp);
    }

    for (let i = 0; i < 5; i++) {
      const sp = document.createElement('span');
      sp.className =
        'w-7 h-7 rounded-full bg-rose-600 text-white border border-rose-400/60 text-xs font-bold font-mono flex items-center justify-center shadow-sm';
      this.elScBallSpans[i] = sp;
      this.elLatestSCBalls.appendChild(sp);
    }

    this.ballDomMounted = true;
  }

  render(): void {
    const totalWon = this.store.getEffectiveTotalWon();
    const balance = totalWon - this.store.totalSpent;

    const isSniper = this.store.gameMode === 'sniper';
    const isBankroll = this.store.gameMode === 'bankroll';

    this.elStatDrawsLabel.textContent = isSniper
      ? t('playedDrawsLabel')
      : t('totalDrawsLabel');
    this.elStatTimeLabel.textContent = isSniper
      ? t('calendarWaitedLabel')
      : t('timePlayedLabel');

    this.elStatDraws.textContent = formatInt(this.store.totalDraws);
    const calDraws = this.store.getCalendarDrawsForTime();
    this.elStatTime.textContent = formatTimePlayed(calDraws);
    this.elStatTimeSub.textContent = isSniper
      ? `${formatInt(calDraws)} cal. draws`
      : '104.4 draws / year';

    this.elStatSpent.textContent = formatCHF(this.store.totalSpent);
    this.elStatWon.textContent = formatCHF(totalWon);
    this.elStatBalance.textContent = formatCHF(balance);

    const balSign = balance > 0 ? 1 : balance < 0 ? -1 : 0;
    if (balSign !== this.prevBalanceSign) {
      this.prevBalanceSign = balSign;
      if (balSign > 0) {
        this.elStatBalance.className =
          'text-lg sm:text-xl font-extrabold font-mono text-emerald-400';
        this.elNetReturnBar.className =
          'h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-[width] duration-150';
        this.elTelemetryRoiPill.className =
          'text-xs font-mono font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1 rounded-lg';
      } else if (balSign < 0) {
        this.elStatBalance.className =
          'text-lg sm:text-xl font-extrabold font-mono text-rose-400';
        this.elNetReturnBar.className =
          'h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-[width] duration-150';
        this.elTelemetryRoiPill.className =
          'text-xs font-mono font-semibold text-slate-300 bg-navy-950/90 border border-slate-800 px-2.5 py-1 rounded-lg';
      } else {
        this.elStatBalance.className =
          'text-lg sm:text-xl font-extrabold font-mono text-slate-300';
        this.elNetReturnBar.className =
          'h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 transition-[width] duration-150';
        this.elTelemetryRoiPill.className =
          'text-xs font-mono font-semibold text-slate-300 bg-navy-950/90 border border-slate-800 px-2.5 py-1 rounded-lg';
      }
    }

    const rawReturnPct =
      this.store.totalSpent > 0 ? (totalWon / this.store.totalSpent) * 100 : 0;
    this.elTelemetryRoiPill.textContent = `ROI: ${rawReturnPct.toFixed(1)}%`;
    this.elNetReturnBar.style.width = `${Math.min(100, rawReturnPct).toFixed(1)}%`;

    // Bankroll live wallet & sparkline
    this.elBankrollLiveCard.classList.toggle('hidden', !isBankroll);
    if (isBankroll) {
      const br = this.store.bankroll;
      this.elBankrollBalance.textContent = formatCHF(br.currentBankroll);
      this.elBankrollBalance.className = br.isBroke
        ? 'text-lg font-extrabold font-mono text-rose-400'
        : 'text-lg font-extrabold font-mono text-emerald-300';
      this.elBankrollPeak.textContent = `Peak: ${formatCHF(br.peakBankroll)}`;
      this.elBankrollDraws.textContent = `${formatInt(br.drawsSurvived)} draws`;
      this.renderBankrollSparkline(br.history);
    }

    // Sniper live readout
    this.elSniperLiveCard.classList.toggle('hidden', !isSniper);
    if (isSniper) {
      const sn = this.store.sniper;
      this.elSniperQualifying.textContent = `Pot ≥ ${formatCHF(sn.thresholdChf)}`;
      this.elSniperSkipped.textContent = `Skipped: ${formatInt(sn.skippedDraws)}`;
      const capTag = sn.currentIsCap ? ' (€250M Cap)' : sn.currentIsSuper ? ' (Superdraw)' : '';
      this.elSniperCurrentPot.textContent = `Last qualifying pot: ${formatCHF(sn.currentPotChf)}${capTag}`;
    }

    // Super-Star code row
    this.elLatestSuperStarRow.classList.toggle('hidden', !this.store.enableSuperStar);
    if (this.store.enableSuperStar) {
      this.elLatestSuperStarCode.textContent = this.store.hasLatestDraw
        ? this.store.latestSuperStarCode.split('').join(' ')
        : '—';
    }

    // Latest draw balls
    if (this.store.hasLatestDraw) {
      this.ensureBallDomMounted();
      decodeMainMasksInto(
        this.store.latestDraw.mainLo,
        this.store.latestDraw.mainHi,
        this.tmpMain5
      );
      decodeStarMaskInto(this.store.latestDraw.starMask, this.tmpStars2);
      decodeMainMasksInto(
        this.store.latestDraw.scLo,
        this.store.latestDraw.scHi,
        this.tmpSc5
      );

      for (let i = 0; i < 5; i++) {
        this.elMainBallSpans[i].textContent = String(this.tmpMain5[i]);
        this.elScBallSpans[i].textContent = String(this.tmpSc5[i]);
      }
      this.elStarBallSpans[0].textContent = `★${this.tmpStars2[0]}`;
      this.elStarBallSpans[1].textContent = `★${this.tmpStars2[1]}`;
    } else if (this.ballDomMounted || this.store.totalDraws === 0) {
      this.ballDomMounted = false;
      this.elLatestMainBalls.innerHTML = `<span class="text-xs text-slate-500 italic">${t('noDrawsYet')}</span>`;
      this.elLatestSCBalls.innerHTML = `<span class="text-xs text-slate-500 italic">${t('noDrawsYet')}</span>`;
    }
  }

  private renderBankrollSparkline(history: number[]): void {
    if (history.length < 2) {
      this.elBankrollSparkline.innerHTML =
        '<line x1="0" y1="20" x2="240" y2="20" stroke="#334155" stroke-width="1.5" stroke-dasharray="3 3" />';
      return;
    }
    let maxV = 1;
    for (const v of history) if (v > maxV) maxV = v;
    const pts = history
      .map((v, idx) => {
        const x = (idx / (history.length - 1)) * 240;
        const y = 36 - (v / maxV) * 32;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const lastY = (36 - (history[history.length - 1] / maxV) * 32).toFixed(1);
    this.elBankrollSparkline.innerHTML = `
      <polyline fill="none" stroke="#34d399" stroke-width="2" points="${pts}" />
      <circle cx="240" cy="${lastY}" r="3" fill="#fbbf24" />
    `;
  }
}
