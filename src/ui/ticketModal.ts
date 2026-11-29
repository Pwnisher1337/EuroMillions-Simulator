import { arraysToMasks } from '../engine/prng';
import { t } from '../i18n/locales';
import { computeTicketCrowdProfile } from '../model/crowd';
import type { SimStore } from '../store';

export class TicketModalUI {
  private readonly store: SimStore;
  private readonly onTicketUpdated: () => void;
  private readonly onFinishSetup: () => void;

  private readonly elModal = document.getElementById('ticketModal')!;
  private readonly elTitle = document.getElementById('modalTitle')!;
  private readonly elCustomBadge = document.getElementById('modalCustomBadge')!;
  private readonly elCloseBtn = document.getElementById('modalCloseBtn')!;
  private readonly elTabs = document.getElementById('modalTicketTabs')!;
  private readonly elPrevBtn = document.getElementById('modalPrevBtn') as HTMLButtonElement;
  private readonly elNextBtn = document.getElementById('modalNextBtn') as HTMLButtonElement;
  private readonly elClearBtn = document.getElementById('modalClearBtn')!;
  private readonly elQuickPickBtn = document.getElementById('modalQuickPickBtn')!;
  private readonly elMainCount = document.getElementById('modalMainCount')!;
  private readonly elMainGrid = document.getElementById('modalMainGrid')!;
  private readonly elStarCount = document.getElementById('modalStarCount')!;
  private readonly elStarGrid = document.getElementById('modalStarGrid')!;
  private readonly elValidationMsg = document.getElementById('modalValidationMsg')!;
  private readonly elCrowdBadge = document.getElementById('modalCrowdBadge')!;
  private readonly elPicksSummary = document.getElementById('modalPicksSummary')!;
  private readonly elTotalCostSummary = document.getElementById('modalTotalCostSummary')!;
  private readonly elUnpinBtn = document.getElementById('modalUnpinBtn')!;
  private readonly elCancelBtn = document.getElementById('modalCancelBtn')!;
  private readonly elSaveBtn = document.getElementById('modalSaveBtn') as HTMLButtonElement;

  private editingTicketIdx = -1;
  private draftMain = new Set<number>();
  private draftStars = new Set<number>();
  private modalDirty = false;
  private fromSetupWizard = false;
  private uiMode: 'simple' | 'advanced' = 'simple';
  private readonly mainBtns: HTMLButtonElement[] = new Array(50);
  private readonly starBtns: HTMLButtonElement[] = new Array(12);
  private readonly starSvgs: SVGSVGElement[] = new Array(12);
  private readonly starLabels: HTMLSpanElement[] = new Array(12);

  constructor(
    store: SimStore,
    onTicketUpdated: () => void,
    onFinishSetup: () => void = () => undefined
  ) {
    this.store = store;
    this.onTicketUpdated = onTicketUpdated;
    this.onFinishSetup = onFinishSetup;

    const mainFrag = document.createDocumentFragment();
    for (let n = 1; n <= 50; n++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(n);
      btn.addEventListener('click', () => this.toggleMain(n));
      this.mainBtns[n - 1] = btn;
      mainFrag.appendChild(btn);
    }
    this.elMainGrid.appendChild(mainFrag);

    const starFrag = document.createDocumentFragment();
    const SVG_NS = 'http://www.w3.org/2000/svg';
    for (let s = 1; s <= 12; s++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const stagger = s % 2 === 0 ? 'translate-y-2.5' : '';
      btn.className = `relative h-10 w-full flex items-center justify-center transition cursor-pointer ${stagger}`;

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('class', 'w-9 h-9 sm:w-10 sm:h-10 transition-all');
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute(
        'd',
        'M12 2.2l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.1l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.2z'
      );
      path.setAttribute('stroke-width', '1.4');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);

      const label = document.createElement('span');
      label.textContent = String(s);
      label.className =
        'relative z-10 text-xs font-extrabold font-mono pointer-events-none select-none';

      btn.appendChild(svg);
      btn.appendChild(label);
      btn.addEventListener('click', () => this.toggleStar(s));

      this.starBtns[s - 1] = btn;
      this.starSvgs[s - 1] = svg;
      this.starLabels[s - 1] = label;
      starFrag.appendChild(btn);
    }
    this.elStarGrid.appendChild(starFrag);

    this.elTabs.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-modal-tab]');
      if (!tab) return;
      const nextIdx = parseInt(tab.dataset.modalTab || '0', 10);
      this.switchSlot(nextIdx);
    });

    this.elPrevBtn.addEventListener('click', () => {
      if (this.editingTicketIdx < 0) return;
      const count = this.store.ticketCount;
      this.switchSlot((this.editingTicketIdx - 1 + count) % count);
    });

    this.elNextBtn.addEventListener('click', () => {
      if (this.editingTicketIdx < 0) return;
      const count = this.store.ticketCount;
      this.switchSlot((this.editingTicketIdx + 1) % count);
    });

    this.elClearBtn.addEventListener('click', () => {
      this.draftMain.clear();
      this.draftStars.clear();
      this.modalDirty = true;
      this.render();
    });

    this.elQuickPickBtn.addEventListener('click', () => {
      const isPartial =
        (this.draftMain.size > 0 || this.draftStars.size > 0) &&
        (this.draftMain.size < 5 || this.draftStars.size < 2);
      if (!isPartial) {
        this.draftMain.clear();
        this.draftStars.clear();
      }
      while (true) {
        const cm = new Set(this.draftMain);
        const cs = new Set(this.draftStars);
        while (cm.size < 5) cm.add(Math.floor(Math.random() * 50) + 1);
        while (cs.size < 2) cs.add(Math.floor(Math.random() * 12) + 1);
        const sm = Array.from(cm).sort((a, b) => a - b);
        const ss = Array.from(cs).sort((a, b) => a - b);
        const { lo, hi, starMask } = arraysToMasks(sm, ss);
        if (this.findDuplicate(lo, hi, starMask, this.editingTicketIdx) === -1) {
          this.draftMain = cm;
          this.draftStars = cs;
          break;
        }
        if (isPartial) break;
      }
      this.modalDirty = true;
      this.render();
    });

    this.elUnpinBtn.addEventListener('click', () => {
      if (this.editingTicketIdx < 0) return;
      if (this.store.completionReason !== 'none') {
        this.store.resetRunState(false);
      }
      this.store.unpinTicketSlot(this.editingTicketIdx);
      this.onTicketUpdated();
      this.loadSlot(this.editingTicketIdx);
    });

    this.elSaveBtn.addEventListener('click', () => {
      if (this.editingTicketIdx < 0) return;
      if (this.commitDraft(this.editingTicketIdx)) {
        const wasSetup = this.fromSetupWizard;
        this.close();
        if (wasSetup) this.onFinishSetup();
      }
    });

    this.elCloseBtn.addEventListener('click', () => this.close());
    this.elCancelBtn.addEventListener('click', () => this.close());
    this.elModal.addEventListener('click', (e) => {
      if (e.target === this.elModal) this.close();
    });

    document.addEventListener('keydown', (e) => {
      if (this.editingTicketIdx < 0) return;
      if (e.key === 'Escape') {
        this.close();
      } else if (e.key === 'Enter' && !this.elSaveBtn.disabled) {
        e.preventDefault();
        if (this.commitDraft(this.editingTicketIdx)) {
          const wasSetup = this.fromSetupWizard;
          this.close();
          if (wasSetup) this.onFinishSetup();
        }
      }
    });
  }

  setUiMode(mode: 'simple' | 'advanced'): void {
    this.uiMode = mode;
    if (this.editingTicketIdx >= 0) this.render();
  }

  open(slotIdx: number, fromSetupWizard = false): void {
    if (this.store.isRunning || slotIdx < 0 || slotIdx >= this.store.ticketCount) return;
    this.fromSetupWizard = fromSetupWizard;
    this.loadSlot(slotIdx);
    this.elModal.classList.remove('hidden');
    this.elModal.classList.add('flex');
  }

  close(): void {
    this.editingTicketIdx = -1;
    this.fromSetupWizard = false;
    this.elModal.classList.add('hidden');
    this.elModal.classList.remove('flex');
  }

  private switchSlot(nextIdx: number): void {
    if (nextIdx === this.editingTicketIdx) return;
    if (this.modalDirty && this.draftMain.size === 5 && this.draftStars.size === 2) {
      this.commitDraft(this.editingTicketIdx);
    }
    this.loadSlot(nextIdx);
  }

  private loadSlot(idx: number): void {
    this.editingTicketIdx = idx;
    const tk = this.store.ticketPool[idx]!;
    this.draftMain = new Set(tk.main);
    this.draftStars = new Set(tk.stars);
    this.modalDirty = false;
    this.render();
  }

  private toggleMain(n: number): void {
    if (this.draftMain.has(n)) {
      this.draftMain.delete(n);
      this.modalDirty = true;
    } else if (this.draftMain.size < 5) {
      this.draftMain.add(n);
      this.modalDirty = true;
    }
    this.render();
  }

  private toggleStar(s: number): void {
    if (this.draftStars.has(s)) {
      this.draftStars.delete(s);
      this.modalDirty = true;
    } else if (this.draftStars.size < 2) {
      this.draftStars.add(s);
      this.modalDirty = true;
    }
    this.render();
  }

  private findDuplicate(lo: number, hi: number, starMask: number, ignoreIdx: number): number {
    for (let i = 0; i < this.store.ticketCount; i++) {
      if (i === ignoreIdx) continue;
      const other = this.store.ticketPool[i];
      if (other && other.lo === lo && other.hi === hi && other.starMask === starMask) {
        return i;
      }
    }
    return -1;
  }

  private commitDraft(slotIdx: number): boolean {
    if (this.draftMain.size !== 5 || this.draftStars.size !== 2) return false;
    const sortedMain = Array.from(this.draftMain).sort((a, b) => a - b);
    const sortedStars = Array.from(this.draftStars).sort((a, b) => a - b);
    const { lo, hi, starMask } = arraysToMasks(sortedMain, sortedStars);
    if (this.findDuplicate(lo, hi, starMask, slotIdx) !== -1) return false;

    if (this.store.completionReason !== 'none') {
      this.store.resetRunState(false);
    }
    const prev = this.store.ticketPool[slotIdx];
    const changed = !prev || prev.lo !== lo || prev.hi !== hi || prev.starMask !== starMask;
    this.store.ticketPool[slotIdx] = {
      main: sortedMain,
      stars: sortedStars,
      lo,
      hi,
      starMask,
      isCustom: true,
    };
    if (changed) this.store.resetSingleTicketStats(slotIdx);
    if (this.store.randomEachDraw) {
      this.store.setRandomEachDraw(false);
    } else {
      this.store.syncActiveTicketsToKernel();
    }
    this.modalDirty = false;
    this.onTicketUpdated();
    return true;
  }

  private render(): void {
    if (this.editingTicketIdx < 0) return;
    const cur = this.store.ticketPool[this.editingTicketIdx]!;
    this.elTitle.textContent = t('ticketCardTitle', { n: this.editingTicketIdx + 1 });
    this.elCustomBadge.textContent = t('ticketCustomBadge');
    this.elCustomBadge.classList.toggle('hidden', !cur.isCustom);
    this.elUnpinBtn.textContent = t('pickerResetRandomBtn');
    this.elUnpinBtn.classList.toggle('hidden', !cur.isCustom);

    const count = this.store.ticketCount;
    this.elPrevBtn.disabled = count <= 1;
    this.elNextBtn.disabled = count <= 1;

    // Top Swisslos progress dash bars
    let tabsHtml = '';
    for (let i = 0; i < count; i++) {
      const active = i === this.editingTicketIdx;
      const isCust = this.store.ticketPool[i]?.isCustom ?? false;
      const cls = active
        ? 'bg-[#e7c97e] shadow-sm shadow-amber-300/40'
        : isCust
          ? 'bg-sky-300/60 hover:bg-sky-200/80'
          : 'bg-white/25 hover:bg-white/45';
      tabsHtml += `<button type="button" data-modal-tab="${i}" title="${t('ticketCardTitle', { n: i + 1 })}" class="h-1.5 flex-1 rounded-full transition cursor-pointer ${cls}"></button>`;
    }
    this.elTabs.innerHTML = tabsHtml;

    const sortedMain = Array.from(this.draftMain).sort((a, b) => a - b);
    const sortedStars = Array.from(this.draftStars).sort((a, b) => a - b);

    this.elQuickPickBtn.textContent = t('pickerRandomBtn');
    this.elMainCount.textContent = t('pickerNumbersCount', { n: this.draftMain.size });
    this.elStarCount.textContent = t('pickerStarsCount', { n: this.draftStars.size });

    const pickWord = count === 1 ? t('ticketSingular') : t('ticketsPlural');
    this.elPicksSummary.textContent =
      this.store.superStarCount > 0
        ? t('pickerSummaryWithSs', {
            n: count,
            picks: pickWord,
            ss: this.store.superStarCount,
          })
        : t('pickerSummaryLine', { n: count, picks: pickWord });
    this.elTotalCostSummary.textContent = `CHF ${this.store.costPerDraw.toFixed(2)}`;

    this.elCancelBtn.textContent = t('setupCancelBtn');
    this.elSaveBtn.textContent = this.fromSetupWizard
      ? t('pickerStartPlayBtn')
      : t('pickerNextSaveBtn');

    const mainFull = this.draftMain.size === 5;
    for (let n = 1; n <= 50; n++) {
      const sel = this.draftMain.has(n);
      this.mainBtns[n - 1].className = sel
        ? 'w-full aspect-square max-w-[40px] mx-auto rounded-full border text-xs sm:text-sm font-extrabold font-mono transition cursor-pointer swisslos-choice-active flex items-center justify-center'
        : mainFull
          ? 'w-full aspect-square max-w-[40px] mx-auto rounded-full border text-xs sm:text-sm font-mono transition bg-navy-950/50 text-slate-500 border-blue-400/15 cursor-not-allowed flex items-center justify-center'
          : 'w-full aspect-square max-w-[40px] mx-auto rounded-full border text-xs sm:text-sm font-bold font-mono transition cursor-pointer swisslos-choice flex items-center justify-center';
    }

    const starsFull = this.draftStars.size === 2;
    for (let s = 1; s <= 12; s++) {
      const sel = this.draftStars.has(s);
      const stagger = s % 2 === 0 ? 'translate-y-2.5' : '';
      const path = this.starSvgs[s - 1].firstElementChild as SVGPathElement;
      if (sel) {
        this.starBtns[s - 1].className = `relative h-10 w-full flex items-center justify-center transition cursor-pointer ${stagger}`;
        path.setAttribute('fill', '#e7c97e');
        path.setAttribute('stroke', '#f5e4b8');
        this.starLabels[s - 1].className =
          'relative z-10 text-xs font-extrabold font-mono text-[#071033] pointer-events-none select-none';
      } else if (starsFull) {
        this.starBtns[s - 1].className = `relative h-10 w-full flex items-center justify-center transition cursor-not-allowed opacity-50 ${stagger}`;
        path.setAttribute('fill', 'rgba(6, 18, 62, 0.55)');
        path.setAttribute('stroke', 'rgba(148, 163, 184, 0.28)');
        this.starLabels[s - 1].className =
          'relative z-10 text-xs font-bold font-mono text-slate-400 pointer-events-none select-none';
      } else {
        this.starBtns[s - 1].className = `relative h-10 w-full flex items-center justify-center transition cursor-pointer hover:scale-105 ${stagger}`;
        path.setAttribute('fill', 'rgba(6, 18, 62, 0.85)');
        path.setAttribute('stroke', 'rgba(148, 163, 184, 0.4)');
        this.starLabels[s - 1].className =
          'relative z-10 text-xs font-bold font-mono text-white pointer-events-none select-none';
      }
    }

    let dupIdx = -1;
    if (mainFull && starsFull) {
      const { lo, hi, starMask } = arraysToMasks(sortedMain, sortedStars);
      dupIdx = this.findDuplicate(lo, hi, starMask, this.editingTicketIdx);
    }

    if (!mainFull || !starsFull) {
      const remM = 5 - this.draftMain.size;
      const remS = 2 - this.draftStars.size;
      const parts: string[] = [];
      if (remM > 0) parts.push(t('pickerSelectMoreMain', { n: remM }));
      if (remS > 0) {
        parts.push(
          remS === 1
            ? t('pickerSelectMoreStar', { n: remS })
            : t('pickerSelectMoreStars', { n: remS })
        );
      }
      this.elValidationMsg.className = 'text-xs text-blue-200/80';
      this.elValidationMsg.textContent = t('pickerSelectPrompt', {
        parts: parts.join(' + '),
      });
      this.elCrowdBadge.classList.add('hidden');
      this.elSaveBtn.disabled = true;
    } else if (dupIdx !== -1) {
      this.elValidationMsg.className = 'text-xs font-semibold text-rose-300';
      this.elValidationMsg.textContent = t('pickerDuplicateErr', { n: dupIdx + 1 });
      this.elCrowdBadge.classList.add('hidden');
      this.elSaveBtn.disabled = true;
    } else if (this.uiMode === 'simple') {
      this.elCrowdBadge.classList.add('hidden');
      this.elValidationMsg.className = 'text-xs text-emerald-300';
      this.elValidationMsg.textContent = t('pickerReadyMsg');
      this.elSaveBtn.disabled = false;
    } else {
      const { fullCrowd } = computeTicketCrowdProfile(sortedMain, sortedStars);
      this.elCrowdBadge.classList.remove('hidden');
      if (fullCrowd >= 2.2) {
        this.elCrowdBadge.className =
          'px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold bg-rose-500/15 border-rose-500/40 text-rose-300';
        this.elCrowdBadge.textContent = `Crowd Split: ${fullCrowd.toFixed(1)}× High`;
        this.elValidationMsg.className = 'text-xs text-amber-300/95';
        this.elValidationMsg.textContent =
          'Same 1-in-139.8M hit odds, but popular pattern heavily splits pari-mutuel pools.';
      } else if (fullCrowd >= 1.32) {
        this.elCrowdBadge.className =
          'px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold bg-amber-500/15 border-amber-400/40 text-amber-300';
        this.elCrowdBadge.textContent = `Birthday Crowd: ${fullCrowd.toFixed(2)}×`;
        this.elValidationMsg.className = 'text-xs text-slate-300';
        this.elValidationMsg.textContent =
          'Date numbers (1–31) share pools with slightly more co-winners.';
      } else if (fullCrowd <= 0.86) {
        this.elCrowdBadge.className =
          'px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold bg-emerald-500/15 border-emerald-400/40 text-emerald-300';
        this.elCrowdBadge.textContent = `Low Crowd: ${fullCrowd.toFixed(2)}× Solo+`;
        this.elValidationMsg.className = 'text-xs text-emerald-400/90';
        this.elValidationMsg.textContent =
          'Uncommon high numbers (32–50) — fewer co-winners if a top pool hits.';
      } else {
        this.elCrowdBadge.className =
          'px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold bg-navy-950 border-slate-700 text-slate-300';
        this.elCrowdBadge.textContent = `Crowd: ${fullCrowd.toFixed(2)}× Typical`;
        this.elValidationMsg.className = 'text-xs text-emerald-400/90';
        this.elValidationMsg.textContent = 'Ticket ready — 5 numbers + 2 Lucky Stars.';
      }
      this.elSaveBtn.disabled = false;
    }
  }
}
