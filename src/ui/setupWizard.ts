import { t } from '../i18n/locales';
import type { SimStore } from '../store';

export const SLIP_DRAW_OPTIONS = [1, 2, 4, 6, 8, 10] as const;

export interface SetupWizardCallbacks {
  onSlipChanged(): void;
  onPickNumbers(): void;
  onConfirmPlay(): void;
  onCancel(): void;
}

export class SetupWizardUI {
  private readonly store: SimStore;
  private readonly cb: SetupWizardCallbacks;

  private readonly elHeading = document.getElementById('setupHeadingText')!;
  private readonly elSubheading = document.getElementById('setupSubheadingText')!;
  private readonly elPicksHeader = document.getElementById('setupPicksHeaderText')!;
  private readonly elPicksGrid = document.getElementById('setupPicksGrid')!;
  private readonly elSsHeader = document.getElementById('setupSsHeaderText')!;
  private readonly elSsGrid = document.getElementById('setupSsGrid')!;
  private readonly elSsNoneBtn = document.getElementById('setupSsNoneBtn') as HTMLButtonElement;
  private readonly elDrawsHeader = document.getElementById('setupDrawsHeaderText')!;
  private readonly elDrawsGrid = document.getElementById('setupDrawsGrid')!;
  private readonly elTotalLabel = document.getElementById('setupTotalLabelText')!;
  private readonly elTotalDisplay = document.getElementById('setupTotalDisplay')!;
  private readonly elBackBtn = document.getElementById('setupBackBtn') as HTMLButtonElement;
  private readonly elCancelBtn = document.getElementById('setupCancelBtn') as HTMLButtonElement;
  private readonly elPickNumbersBtn = document.getElementById('setupPickNumbersBtn') as HTMLButtonElement;
  private readonly elConfirmBtn = document.getElementById('setupConfirmBtn') as HTMLButtonElement;

  private readonly pickBtns: HTMLButtonElement[] = new Array(12);
  private readonly ssBtns: HTMLButtonElement[] = new Array(4);
  private readonly drawBtns: HTMLButtonElement[] = new Array(SLIP_DRAW_OPTIONS.length);

  private canCancel = false;

  constructor(store: SimStore, cb: SetupWizardCallbacks) {
    this.store = store;
    this.cb = cb;

    const picksFrag = document.createDocumentFragment();
    for (let i = 1; i <= 12; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(i);
      btn.addEventListener('click', () => {
        if (this.store.isRunning) return;
        this.store.setTicketCount(i);
        this.render();
        this.cb.onSlipChanged();
      });
      this.pickBtns[i - 1] = btn;
      picksFrag.appendChild(btn);
    }
    this.elPicksGrid.appendChild(picksFrag);

    const ssFrag = document.createDocumentFragment();
    for (let i = 1; i <= 4; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(i);
      btn.addEventListener('click', () => {
        if (this.store.isRunning) return;
        this.store.setSuperStarCount(i);
        this.render();
        this.cb.onSlipChanged();
      });
      this.ssBtns[i - 1] = btn;
      ssFrag.appendChild(btn);
    }
    this.elSsGrid.appendChild(ssFrag);

    this.elSsNoneBtn.addEventListener('click', () => {
      if (this.store.isRunning) return;
      this.store.setSuperStarCount(0);
      this.render();
      this.cb.onSlipChanged();
    });

    const drawsFrag = document.createDocumentFragment();
    SLIP_DRAW_OPTIONS.forEach((d, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(d);
      btn.addEventListener('click', () => {
        this.store.slipDraws = d;
        this.render();
        this.cb.onSlipChanged();
      });
      this.drawBtns[idx] = btn;
      drawsFrag.appendChild(btn);
    });
    this.elDrawsGrid.appendChild(drawsFrag);

    this.elBackBtn.addEventListener('click', () => this.cb.onCancel());
    this.elCancelBtn.addEventListener('click', () => this.cb.onCancel());
    this.elPickNumbersBtn.addEventListener('click', () => this.cb.onPickNumbers());
    this.elConfirmBtn.addEventListener('click', () => this.cb.onConfirmPlay());
  }

  setCanCancel(canCancel: boolean): void {
    this.canCancel = canCancel;
    this.elBackBtn.classList.toggle('hidden', !canCancel);
    this.elCancelBtn.classList.toggle('hidden', !canCancel);
  }

  render(): void {
    const picks = this.store.ticketCount;
    const ssCount = this.store.superStarCount;
    const draws = this.store.slipDraws;
    const costPerDraw = this.store.costPerDraw;
    const totalCost = costPerDraw * draws;

    this.elHeading.textContent = t('setupHeading');
    this.elSubheading.textContent = t('setupSubheading');
    this.elPicksHeader.textContent = t('setupPicksHeader', { n: picks });
    this.elSsHeader.textContent = t('setupSuperStarHeader', { n: ssCount });
    this.elDrawsHeader.textContent = t('setupDrawsHeader', {
      n: draws,
      cost: costPerDraw.toFixed(2),
    });
    this.elSsNoneBtn.textContent = t('setupSelectNone');
    this.elTotalLabel.textContent = t('setupTotalLabel');
    this.elTotalDisplay.textContent = `CHF ${totalCost.toFixed(2)}`;
    this.elPickNumbersBtn.textContent = t('setupPickNumbersBtn');
    this.elConfirmBtn.textContent = t('setupStartBtn');
    this.elCancelBtn.textContent = t('setupCancelBtn');

    this.elBackBtn.classList.toggle('hidden', !this.canCancel);
    this.elCancelBtn.classList.toggle('hidden', !this.canCancel);

    const activeCls =
      'min-h-[42px] rounded-xl border text-sm font-extrabold font-mono transition cursor-pointer swisslos-choice-active';
    const inactiveCls =
      'min-h-[42px] rounded-xl border text-sm font-bold font-mono transition cursor-pointer swisslos-choice';

    for (let i = 0; i < 12; i++) {
      this.pickBtns[i].className = i + 1 === picks ? activeCls : inactiveCls;
    }
    for (let i = 0; i < 4; i++) {
      this.ssBtns[i].className = i + 1 === ssCount ? activeCls : inactiveCls;
    }

    this.elSsNoneBtn.className =
      ssCount === 0
        ? 'w-full py-2.5 px-4 rounded-xl text-sm font-extrabold border transition cursor-pointer swisslos-choice-active'
        : 'w-full py-2.5 px-4 rounded-xl text-sm font-bold border transition cursor-pointer swisslos-choice';

    SLIP_DRAW_OPTIONS.forEach((d, idx) => {
      this.drawBtns[idx].className = d === draws ? activeCls : inactiveCls;
    });
  }
}
