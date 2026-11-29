import { t } from '../i18n/locales';
import {
  downloadReceiptPng,
  renderReceiptCanvas,
  shareReceipt,
  type ReceiptData,
} from '../share/receiptCanvas';

export class ReceiptModalUI {
  private readonly elModal = document.getElementById('receiptModal')!;
  private readonly elMount = document.getElementById('receiptCanvasMount')!;
  private readonly elCloseBtn = document.getElementById('receiptCloseBtn')!;
  private readonly elCopyLinkBtn = document.getElementById('receiptCopyLinkBtn') as HTMLButtonElement;
  private readonly elDownloadBtn = document.getElementById('receiptDownloadBtn') as HTMLButtonElement;
  private readonly elShareBtn = document.getElementById('receiptShareBtn') as HTMLButtonElement;

  private activeCanvas: HTMLCanvasElement | null = null;
  private activeUrl = '';

  constructor(onCopyLink: () => void) {
    this.elCloseBtn.addEventListener('click', () => this.close());
    this.elModal.addEventListener('click', (e) => {
      if (e.target === this.elModal) this.close();
    });

    this.elCopyLinkBtn.addEventListener('click', () => {
      onCopyLink();
      this.elCopyLinkBtn.textContent = t('copiedLinkBtn');
      setTimeout(() => {
        this.elCopyLinkBtn.textContent = t('copyLinkBtn');
      }, 1600);
    });

    this.elDownloadBtn.addEventListener('click', () => {
      if (!this.activeCanvas) return;
      downloadReceiptPng(this.activeCanvas);
    });

    this.elShareBtn.addEventListener('click', async () => {
      if (!this.activeCanvas) return;
      await shareReceipt(
        this.activeCanvas,
        'EuroMillions + Swiss 2nd Chance Receipt',
        'Replay my exact deterministic EuroMillions simulation!',
        this.activeUrl
      );
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.elModal.classList.contains('hidden')) {
        this.close();
      }
    });
  }

  open(data: ReceiptData): void {
    this.activeUrl = data.replayUrl;
    this.activeCanvas = renderReceiptCanvas(data);
    this.activeCanvas.className = 'w-full h-auto block';
    this.elMount.innerHTML = '';
    this.elMount.appendChild(this.activeCanvas);
    this.elCopyLinkBtn.textContent = t('copyLinkBtn');
    this.elDownloadBtn.textContent = t('receiptDownloadBtn');
    this.elShareBtn.textContent = t('receiptShareNativeBtn');
    this.elModal.classList.remove('hidden');
    this.elModal.classList.add('flex');
  }

  close(): void {
    this.elModal.classList.add('hidden');
    this.elModal.classList.remove('flex');
  }
}
