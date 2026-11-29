import { t } from '../i18n/locales';
import { buildEtfSeries, computeEtfPortfolioValue } from '../model/opportunityCost';
import type { SimStore } from '../store';
import { formatCHF } from './format';

export class EtfPanelUI {
  private readonly store: SimStore;
  private readonly elSubtitle = document.getElementById('etfSubtitleText')!;
  private readonly elSpentVal = document.getElementById('etfSpentVal')!;
  private readonly elLotteryWonVal = document.getElementById('etfLotteryWonVal')!;
  private readonly elShadowVal = document.getElementById('etfShadowVal')!;
  private readonly elGapVal = document.getElementById('etfGapVal')!;
  private readonly elHorizonNote = document.getElementById('etfHorizonNote')!;
  private readonly elChartSvg = document.getElementById('etfChartSvg')!;
  private readonly elRateBtns = document.querySelectorAll<HTMLButtonElement>('.etf-rate-btn');

  constructor(store: SimStore, onRateChange: (rate: number) => void) {
    this.store = store;
    this.elRateBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const rate = Number(btn.dataset.rate);
        if (Number.isFinite(rate)) onRateChange(rate);
      });
    });
  }

  render(): void {
    const rate = this.store.etfAnnualReturn;
    this.elSubtitle.textContent = t('etfSubtitle', { rate: (rate * 100).toFixed(1) });

    this.elRateBtns.forEach((btn) => {
      const active = Math.abs(Number(btn.dataset.rate) - rate) < 0.0001;
      btn.className = active
        ? 'etf-rate-btn px-2 py-1 rounded-lg border text-[11px] font-mono font-bold transition cursor-pointer bg-sky-500/20 border-sky-400 text-sky-200'
        : 'etf-rate-btn px-2 py-1 rounded-lg border text-[11px] font-mono font-bold transition cursor-pointer bg-navy-800 border-slate-700 text-slate-400 hover:text-slate-200';
    });

    const draws = this.store.totalDraws;
    const costPerDraw = this.store.costPerDraw;
    const res = computeEtfPortfolioValue(draws, costPerDraw, rate, true);
    const totalWon = this.store.getEffectiveTotalWon();
    const scaleWon =
      this.store.totalSpent > 0
        ? totalWon * (res.invested / this.store.totalSpent)
        : 0;
    const gap = scaleWon - res.etfValue;

    this.elSpentVal.textContent = formatCHF(res.invested);
    this.elLotteryWonVal.textContent = formatCHF(scaleWon);
    this.elShadowVal.textContent = formatCHF(res.etfValue);
    this.elGapVal.textContent = `${gap >= 0 ? '+' : ''}${formatCHF(gap)}`;
    this.elGapVal.className =
      gap >= 0
        ? 'text-base sm:text-lg font-extrabold font-mono text-emerald-400 mt-0.5'
        : 'text-base sm:text-lg font-extrabold font-mono text-rose-300 mt-0.5';

    this.elHorizonNote.classList.toggle('hidden', !res.capped);
    this.elHorizonNote.textContent = t('etfCappedNote');

    this.renderSvgChart(draws, costPerDraw, scaleWon, rate);
  }

  private renderSvgChart(
    draws: number,
    costPerDraw: number,
    horizonLotteryWon: number,
    rate: number
  ): void {
    const W = 600;
    const H = 155;
    const padL = 12;
    const padR = 12;
    const padT = 16;
    const padB = 24;

    if (draws <= 0) {
      this.elChartSvg.innerHTML = `
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#1e2c4a" stroke-width="1.5" />
        <text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#64748b" font-size="12" font-family="JetBrains Mono, monospace">Run simulation to plot Shadow ETF vs Lottery</text>
      `;
      return;
    }

    const series = buildEtfSeries(draws, costPerDraw, horizonLotteryWon, rate, 30);
    let maxVal = 1;
    for (const p of series) {
      if (p.etfValue > maxVal) maxVal = p.etfValue;
      if (p.invested > maxVal) maxVal = p.invested;
      if (p.lotteryWon > maxVal) maxVal = p.lotteryWon;
    }

    const xOf = (i: number) => padL + (i / (series.length - 1)) * (W - padL - padR);
    const yOf = (v: number) => H - padB - (v / maxVal) * (H - padT - padB);

    const etfPts = series.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.etfValue).toFixed(1)}`).join(' ');
    const spentPts = series.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.invested).toFixed(1)}`).join(' ');
    const wonPts = series.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.lotteryWon).toFixed(1)}`).join(' ');

    const last = series[series.length - 1];
    const areaPts = `${padL},${H - padB} ${etfPts} ${W - padR},${H - padB}`;

    this.elChartSvg.innerHTML = `
      <defs>
        <linearGradient id="etfGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.32" />
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#1e2c4a" stroke-width="1" />
      <polygon points="${areaPts}" fill="url(#etfGrad)" />
      <polyline fill="none" stroke="#64748b" stroke-width="1.5" stroke-dasharray="4 4" points="${spentPts}" />
      <polyline fill="none" stroke="#34d399" stroke-width="2" points="${wonPts}" />
      <polyline fill="none" stroke="#38bdf8" stroke-width="2.5" points="${etfPts}" />
      <circle cx="${xOf(series.length - 1).toFixed(1)}" cy="${yOf(last.etfValue).toFixed(1)}" r="3.5" fill="#38bdf8" />
      <text x="${padL}" y="12" fill="#38bdf8" font-size="10" font-family="JetBrains Mono, monospace">■ ETF ${formatCHF(last.etfValue)}</text>
      <text x="195" y="12" fill="#34d399" font-size="10" font-family="JetBrains Mono, monospace">■ Lottery ${formatCHF(last.lotteryWon)}</text>
      <text x="385" y="12" fill="#94a3b8" font-size="10" font-family="JetBrains Mono, monospace">-- Spent ${formatCHF(last.invested)}</text>
      <text x="${padL}" y="${H - 6}" fill="#64748b" font-size="10" font-family="JetBrains Mono, monospace">0y</text>
      <text x="${W - padR}" y="${H - 6}" text-anchor="end" fill="#64748b" font-size="10" font-family="JetBrains Mono, monospace">${last.year.toFixed(1)}y</text>
    `;
  }
}
