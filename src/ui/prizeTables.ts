import { EM_TIERS, SC_TIERS, SS_TIERS } from '../model/tiers';
import type { SimStore } from '../store';
import { formatCHF, formatInt } from './format';

export class PrizeTablesUI {
  private readonly store: SimStore;
  private readonly elEmBody = document.getElementById('emTierTableBody')!;
  private readonly elScBody = document.getElementById('scTierTableBody')!;
  private readonly elScTotalWon = document.getElementById('scTotalWonDisplay')!;
  private readonly elSuperStarSection = document.getElementById('superStarSection')!;
  private readonly elSsBody = document.getElementById('ssTierTableBody')!;
  private readonly elSsTotalWon = document.getElementById('ssTotalWonDisplay')!;

  private readonly elEmHits: HTMLElement[] = new Array(13);
  private readonly elEmWon: HTMLElement[] = new Array(13);
  private readonly elScHits: HTMLElement[] = new Array(3);
  private readonly elScWon: HTMLElement[] = new Array(3);
  private readonly elSsHits: HTMLElement[] = new Array(9);
  private readonly elSsWon: HTMLElement[] = new Array(9);

  private readonly prevEmHits = new Float64Array(13).fill(-1);
  private readonly prevScHits = new Float64Array(3).fill(-1);
  private readonly prevSsHits = new Float64Array(9).fill(-1);
  private prevScTotal = -1;
  private prevSsTotal = -1;
  private hideSuperStar = false;

  constructor(store: SimStore) {
    this.store = store;
    this.initDom();
  }

  private initDom(): void {
    this.elEmBody.innerHTML = EM_TIERS.map(
      (t) => `
      <tr class="hover:bg-navy-800/40 transition">
        <td class="py-2 pr-3 font-sans font-bold ${t.id === 0 ? 'text-amber-300' : 'text-slate-300'}">${t.label}</td>
        <td class="py-2 px-3">
          <span class="inline-flex items-center gap-1">
            <span class="text-blue-300 font-bold">${t.main}</span>
            <span class="text-slate-500">+</span>
            <span class="text-amber-400 font-bold">${t.stars}★</span>
          </span>
        </td>
        <td class="py-2 px-3 text-slate-500 text-xs hidden md:table-cell">${t.oddsText}</td>
        <td class="py-2 px-3 text-slate-400 hidden sm:table-cell">${t.rangeText}</td>
        <td id="emHits-${t.id}" class="py-2 px-3 text-right text-slate-300">0</td>
        <td id="emWon-${t.id}" class="py-2 pl-3 text-right text-emerald-400/90">CHF 0</td>
      </tr>`
    ).join('');

    this.elScBody.innerHTML = SC_TIERS.map(
      (t) => `
      <tr class="hover:bg-navy-800/40 transition">
        <td class="py-2.5 pr-2 font-sans font-semibold text-slate-200">${t.label}</td>
        <td class="py-2.5 px-2 text-slate-500 text-xs hidden xl:table-cell">${t.oddsText}</td>
        <td class="py-2.5 px-2 text-slate-400">${t.rangeText}</td>
        <td id="scHits-${t.id}" class="py-2.5 px-2 text-right text-slate-300">0</td>
        <td id="scWon-${t.id}" class="py-2.5 pl-2 text-right text-rose-300">CHF 0</td>
      </tr>`
    ).join('');

    this.elSsBody.innerHTML = SS_TIERS.map(
      (t) => `
      <tr class="hover:bg-navy-800/40 transition">
        <td class="py-2 pr-3 font-sans font-semibold ${t.id === 0 ? 'text-amber-300' : 'text-slate-200'}">${t.pattern}</td>
        <td class="py-2 px-3 text-slate-400 hidden sm:table-cell">${t.example}</td>
        <td class="py-2 px-3 text-slate-500 text-xs">${t.oddsText}</td>
        <td class="py-2 px-3 text-slate-300">CHF ${formatInt(t.payoutChf)}</td>
        <td id="ssHits-${t.id}" class="py-2 px-3 text-right text-slate-300">0</td>
        <td id="ssWon-${t.id}" class="py-2 pl-3 text-right text-amber-300">CHF 0</td>
      </tr>`
    ).join('');

    for (let i = 0; i < 13; i++) {
      this.elEmHits[i] = document.getElementById(`emHits-${i}`)!;
      this.elEmWon[i] = document.getElementById(`emWon-${i}`)!;
    }
    for (let i = 0; i < 3; i++) {
      this.elScHits[i] = document.getElementById(`scHits-${i}`)!;
      this.elScWon[i] = document.getElementById(`scWon-${i}`)!;
    }
    for (let i = 0; i < 9; i++) {
      this.elSsHits[i] = document.getElementById(`ssHits-${i}`)!;
      this.elSsWon[i] = document.getElementById(`ssWon-${i}`)!;
    }
  }

  setHideSuperStar(hide: boolean): void {
    this.hideSuperStar = hide;
    this.elSuperStarSection.classList.toggle('hidden', hide || !this.store.enableSuperStar);
  }

  invalidateCache(): void {
    this.prevEmHits.fill(-1);
    this.prevScHits.fill(-1);
    this.prevSsHits.fill(-1);
    this.prevScTotal = -1;
    this.prevSsTotal = -1;
  }

  render(): void {
    for (let i = 0; i < 13; i++) {
      const h = this.store.emHits[i];
      if (h !== this.prevEmHits[i]) {
        this.prevEmHits[i] = h;
        this.elEmHits[i].textContent = formatInt(h);
        this.elEmWon[i].textContent = formatCHF(this.store.getEffectiveEmTierWon(i));
      }
    }

    for (let i = 0; i < 3; i++) {
      const h = this.store.scHits[i];
      if (h !== this.prevScHits[i]) {
        this.prevScHits[i] = h;
        this.elScHits[i].textContent = formatInt(h);
        this.elScWon[i].textContent = formatCHF(this.store.scWon[i]);
      }
    }
    if (this.store.totalWonSC !== this.prevScTotal) {
      this.prevScTotal = this.store.totalWonSC;
      this.elScTotalWon.textContent = formatCHF(this.store.totalWonSC);
    }

    this.elSuperStarSection.classList.toggle(
      'hidden',
      this.hideSuperStar || !this.store.enableSuperStar
    );
    if (this.store.enableSuperStar) {
      for (let i = 0; i < 9; i++) {
        const h = this.store.ssHits[i];
        if (h !== this.prevSsHits[i]) {
          this.prevSsHits[i] = h;
          this.elSsHits[i].textContent = formatInt(h);
          this.elSsWon[i].textContent = formatCHF(h * SS_TIERS[i].payoutChf);
        }
      }
      if (this.store.totalWonSS !== this.prevSsTotal) {
        this.prevSsTotal = this.store.totalWonSS;
        this.elSsTotalWon.textContent = formatCHF(this.store.totalWonSS);
      }
    }
  }
}
