import { arraysToMasks } from '../engine/prng';
import { computeTicketCrowdProfile } from '../model/crowd';
import type { SimStore } from '../store';

export class TicketModalUI {
  private readonly store: SimStore;
  private readonly onTicketUpdated: () => void;

  private readonly elModal = document.getElementById('ticketModal')!;
  private readonly elTicketNum = document.getElementById('modalTicketNum')!;
  private readonly elCustomBadge = document.getElementById('modalCustomBadge')!;
  private readonly elCloseBtn = document.getElementById('modalCloseBtn')!;
  private readonly elTabs = document.getElementById('modalTicketTabs')!;
  private readonly elPreviewBalls = document.getElementById('modalPreviewBalls')!;
  private readonly elClearBtn = document.getElementById('modalClearBtn')!;
  private readonly elQuickPickBtn = document.getElementById('modalQuickPickBtn')!;
  private readonly elMainCount = document.getElementById('modalMainCount')!;
  private readonly elMainGrid = document.getElementById('modalMainGrid')!;
  private readonly elStarCount = document.getElementById('modalStarCount')!;
  private readonly elStarGrid = document.getElementById('modalStarGrid')!;
  private readonly elValidationMsg = document.getElementById('modalValidationMsg')!;
  private readonly elCrowdBadge = document.getElementById('modalCrowdBadge')!;
  private readonly elUnpinBtn = document.getElementById('modalUnpinBtn')!;
  private readonly elCancelBtn = document.getElementById('modalCancelBtn')!;
  private readonly elSaveBtn = document.getElementById('modalSaveBtn') as HTMLButtonElement;

  private editingTicketIdx = -1;
  private draftMain = new Set<number>();
  private draftStars = new Set<number>();
  private modalDirty = false;
  private readonly mainBtns: HTMLButtonElement[] = new Array(50);
  private readonly starBtns: HTMLButtonElement[] = new Array(12);

  constructor(store: SimStore, onTicketUpdated: () => void) {
    this.store = store;
    this.onTicketUpdated = onTicketUpdated;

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
    for (let s = 1; s <= 12; s++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `★${s}`;
      btn.addEventListener('click', () => this.toggleStar(s));
      this.starBtns[s - 1] = btn;
      starFrag.appendChild(btn);
    }
    this.elStarGrid.appendChild(starFrag);

    this.elTabs.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-modal-tab]');
      if (!tab) return;
      const nextIdx = parseInt(tab.dataset.modalTab || '0', 10);
      if (nextIdx === this.editingTicketIdx) return;
      if (this.modalDirty && this.draftMain.size === 5 && this.draftStars.size === 2) {
        this.commitDraft(this.editingTicketIdx);
      }
      this.loadSlot(nextIdx);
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
        this.close();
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
        if (this.commitDraft(this.editingTicketIdx)) this.close();
      }
    });
  }

  open(slotIdx: number): void {
    if (this.store.isRunning || slotIdx < 0 || slotIdx >= this.store.ticketCount) return;
    this.loadSlot(slotIdx);
    this.elModal.classList.remove('hidden');
    this.elModal.classList.add('flex');
  }

  close(): void {
    this.editingTicketIdx = -1;
    this.elModal.classList.add('hidden');
    this.elModal.classList.remove('flex');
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
    this.store.syncActiveTicketsToKernel();
    this.modalDirty = false;
    this.onTicketUpdated();
    return true;
  }

  private render(): void {
    if (this.editingTicketIdx < 0) return;
    const cur = this.store.ticketPool[this.editingTicketIdx]!;
    this.elTicketNum.textContent = String(this.editingTicketIdx + 1);
    this.elCustomBadge.classList.toggle('hidden', !cur.isCustom);
    this.elUnpinBtn.classList.toggle('hidden', !cur.isCustom);

    let tabsHtml = '';
    for (let i = 0; i < this.store.ticketCount; i++) {
      const active = i === this.editingTicketIdx;
      const isCust = this.store.ticketPool[i]?.isCustom ?? false;
      const cls = active
        ? 'bg-blue-600 text-white border-blue-400 shadow-sm shadow-blue-500/30'
        : isCust
          ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35 hover:bg-indigo-500/25'
          : 'bg-navy-800 text-slate-400 border-slate-700 hover:bg-navy-700 hover:text-slate-200';
      tabsHtml += `<button type="button" data-modal-tab="${i}" class="px-2.5 py-1 rounded-lg border text-xs font-mono font-bold transition cursor-pointer ${cls}">#${i + 1}${isCust ? '•' : ''}</button>`;
    }
    this.elTabs.innerHTML = tabsHtml;

    const sortedMain = Array.from(this.draftMain).sort((a, b) => a - b);
    const sortedStars = Array.from(this.draftStars).sort((a, b) => a - b);

    let previewHtml = '';
    for (let i = 0; i < 5; i++) {
      previewHtml +=
        i < sortedMain.length
          ? `<span class="w-8 h-8 rounded-full bg-blue-600 text-white border border-blue-300 text-xs font-bold font-mono flex items-center justify-center shadow-sm">${sortedMain[i]}</span>`
          : `<span class="w-8 h-8 rounded-full bg-navy-900 text-slate-600 border border-dashed border-slate-700 text-xs font-mono flex items-center justify-center">?</span>`;
    }
    previewHtml += '<span class="text-slate-600 mx-1 font-bold">+</span>';
    for (let i = 0; i < 2; i++) {
      previewHtml +=
        i < sortedStars.length
          ? `<span class="w-8 h-8 rounded-lg bg-amber-400 text-navy-950 border border-amber-200 text-xs font-extrabold font-mono flex items-center justify-center shadow-sm">★${sortedStars[i]}</span>`
          : `<span class="w-8 h-8 rounded-lg bg-navy-900 text-slate-600 border border-dashed border-amber-500/30 text-xs font-mono flex items-center justify-center">★</span>`;
    }
    this.elPreviewBalls.innerHTML = previewHtml;

    const isPartial =
      (this.draftMain.size > 0 || this.draftStars.size > 0) &&
      (this.draftMain.size < 5 || this.draftStars.size < 2);
    this.elQuickPickBtn.textContent = isPartial ? 'Complete Random' : 'Quick Pick';
    this.elMainCount.textContent = `${this.draftMain.size} / 5`;
    this.elStarCount.textContent = `${this.draftStars.size} / 2`;

    const mainFull = this.draftMain.size === 5;
    for (let n = 1; n <= 50; n++) {
      const sel = this.draftMain.has(n);
      this.mainBtns[n - 1].className = sel
        ? 'h-8 rounded-lg border text-xs font-bold font-mono transition cursor-pointer bg-blue-600 text-white border-blue-300 shadow-sm shadow-blue-500/40'
        : mainFull
          ? 'h-8 rounded-lg border text-xs font-mono transition bg-navy-950/60 text-slate-600 border-slate-800/70 cursor-not-allowed'
          : 'h-8 rounded-lg border text-xs font-semibold font-mono transition cursor-pointer bg-navy-800 hover:bg-navy-700 text-slate-200 border-slate-700';
    }

    const starsFull = this.draftStars.size === 2;
    for (let s = 1; s <= 12; s++) {
      const sel = this.draftStars.has(s);
      this.starBtns[s - 1].className = sel
        ? 'h-8 rounded-lg border text-xs font-extrabold font-mono transition cursor-pointer bg-amber-400 text-navy-950 border-amber-200 shadow-sm shadow-amber-400/40'
        : starsFull
          ? 'h-8 rounded-lg border text-xs font-mono transition bg-navy-950/60 text-slate-600 border-slate-800/70 cursor-not-allowed'
          : 'h-8 rounded-lg border text-xs font-bold font-mono transition cursor-pointer bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30';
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
      if (remM > 0) parts.push(`${remM} more main`);
      if (remS > 0) parts.push(`${remS} more Star${remS === 1 ? '' : 's'}`);
      this.elValidationMsg.className = 'text-xs text-slate-400';
      this.elValidationMsg.textContent = `Select ${parts.join(' and ')}.`;
      this.elCrowdBadge.classList.add('hidden');
      this.elSaveBtn.disabled = true;
    } else if (dupIdx !== -1) {
      this.elValidationMsg.className = 'text-xs font-semibold text-rose-400';
      this.elValidationMsg.textContent = `Identical to Ticket #${dupIdx + 1} — each ticket must be distinct.`;
      this.elCrowdBadge.classList.add('hidden');
      this.elSaveBtn.disabled = true;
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
