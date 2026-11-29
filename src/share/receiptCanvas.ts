import QRCode from 'qrcode';
import type { Ticket } from '../engine/types';
import type { GameModeId } from '../modes/types';

export interface ReceiptData {
  locale: 'en' | 'de' | 'fr' | 'it';
  mode: GameModeId;
  seedHex: string;
  tickets: Ticket[];
  winningTicketIndex: number;
  draws: number;
  calendarYears: number;
  historicalEquivalent: string;
  totalSpent: number;
  emWonNet: number;
  scWon: number;
  ssWon: number;
  jackpotGross: number;
  swissTaxPaid: number;
  netBalance: number;
  etfValue: number;
  enableSuperStar: boolean;
  applySwissTax: boolean;
  luckBadgeText: string;
  replayUrl: string;
  labels: {
    subtitle: string;
    modeLabel: string;
    modeValue: string;
    seedLabel: string;
    drawsLabel: string;
    yearsLabel: string;
    historyLabel: string;
    ticketsHeader: string;
    spentLabel: string;
    emWonLabel: string;
    scWonLabel: string;
    ssWonLabel: string;
    jackpotLabel: string;
    taxLabel: string;
    netLabel: string;
    etfLabel: string;
    scanReplay: string;
    yearsValue: string;
    taxOff: string;
    deterministicLine: string;
    editionLine: string;
  };
}

function fmtCHF(val: number): string {
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  return `${sign}CHF ${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function drawDashedRule(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  y: number
): void {
  ctx.save();
  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
  ctx.restore();
}

function drawRow(
  ctx: CanvasRenderingContext2D,
  left: string,
  right: string,
  y: number,
  leftColor = '#3f3f46',
  rightColor = '#18181b',
  bold = false
): void {
  ctx.font = `${bold ? '700' : '500'} 21px "JetBrains Mono", monospace`;
  ctx.fillStyle = leftColor;
  ctx.textAlign = 'left';
  ctx.fillText(left, 44, y);
  ctx.fillStyle = rightColor;
  ctx.textAlign = 'right';
  ctx.fillText(right, 716, y);
  ctx.textAlign = 'left';
}

export function renderReceiptCanvas(data: ReceiptData): HTMLCanvasElement {
  const W = 760;
  const ticketLines = data.tickets.length;
  const extraSsRow = data.enableSuperStar ? 34 : 0;
  const H = 910 + ticketLines * 32 + extraSsRow;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // 1. Warm Swiss kiosk thermal paper background + subtle grain
  ctx.fillStyle = '#faf7f0';
  ctx.fillRect(0, 0, W, H);

  // Subtle top/bottom zig-zag tear edge
  ctx.fillStyle = '#0d1424';
  const toothW = 19;
  for (let x = 0; x < W; x += toothW) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + toothW / 2, 10);
    ctx.lineTo(x + toothW, 0);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + toothW / 2, H - 10);
    ctx.lineTo(x + toothW, H);
    ctx.closePath();
    ctx.fill();
  }

  // 2. Swiss red kiosk header band
  ctx.fillStyle = '#d91e36';
  ctx.fillRect(28, 24, W - 56, 94);

  // White Swiss cross badge
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(54, 43, 18, 56);
  ctx.fillRect(35, 62, 56, 18);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px "Inter", system-ui, sans-serif';
  ctx.fillText('EUROMILLIONS + 2ND CHANCE', 112, 66);
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ffe4e6';
  ctx.fillText(data.labels.subtitle, 112, 96);

  let y = 154;
  drawRow(ctx, data.labels.modeLabel, data.labels.modeValue.toUpperCase(), y, '#52525b', '#18181b', true);
  y += 32;
  drawRow(ctx, data.labels.seedLabel, `#${data.seedHex} (${data.luckBadgeText})`, y, '#52525b', '#18181b');
  y += 32;
  drawRow(ctx, data.labels.drawsLabel, data.draws.toLocaleString('en-US'), y, '#52525b', '#18181b', true);
  y += 32;
  drawRow(ctx, data.labels.yearsLabel, data.labels.yearsValue, y, '#52525b', '#18181b');
  y += 32;
  drawRow(ctx, data.labels.historyLabel, data.historicalEquivalent, y, '#52525b', '#b45309', true);

  y += 22;
  drawDashedRule(ctx, 40, W - 40, y);
  y += 34;

  // 3. Tickets Block
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.fillStyle = '#18181b';
  ctx.fillText(`${data.labels.ticketsHeader} (${data.tickets.length})`, 44, y);
  y += 32;

  ctx.font = '600 20px "JetBrains Mono", monospace';
  for (let i = 0; i < data.tickets.length; i++) {
    const t = data.tickets[i];
    const mainStr = t.main.map((n) => String(n).padStart(2, '0')).join(' ');
    const starStr = t.stars.map((s) => String(s).padStart(2, '0')).join(' ');
    const isWinner = i === data.winningTicketIndex;
    const prefix = isWinner ? '★' : ' ';
    const tag = isWinner ? ' [WIN!]' : t.isCustom ? ' [CUST]' : '';
    ctx.fillStyle = isWinner ? '#b45309' : '#27272a';
    ctx.fillText(`${prefix}${String(i + 1).padStart(2, '0')}: ${mainStr}  +  *${starStr}${tag}`, 44, y);
    y += 32;
  }

  y += 10;
  drawDashedRule(ctx, 40, W - 40, y);
  y += 36;

  // 4. Financial Ledger
  drawRow(ctx, data.labels.spentLabel, fmtCHF(-data.totalSpent), y, '#52525b', '#be123c');
  y += 34;
  drawRow(ctx, data.labels.emWonLabel, fmtCHF(data.emWonNet), y, '#52525b', '#15803d');
  y += 34;
  drawRow(ctx, data.labels.scWonLabel, fmtCHF(data.scWon), y, '#52525b', '#15803d');
  y += 34;
  if (data.enableSuperStar) {
    drawRow(ctx, data.labels.ssWonLabel, fmtCHF(data.ssWon), y, '#52525b', '#15803d');
    y += 34;
  }
  if (data.jackpotGross > 0) {
    drawRow(ctx, data.labels.jackpotLabel, fmtCHF(data.jackpotGross), y, '#52525b', '#b45309', true);
    y += 34;
  }
  drawRow(
    ctx,
    data.labels.taxLabel,
    data.applySwissTax ? fmtCHF(-data.swissTaxPaid) : data.labels.taxOff,
    y,
    '#52525b',
    data.applySwissTax && data.swissTaxPaid > 0 ? '#be123c' : '#52525b'
  );
  y += 22;
  drawDashedRule(ctx, 40, W - 40, y);
  y += 42;

  ctx.fillStyle = data.netBalance >= 0 ? '#ecfdf5' : '#fff1f2';
  ctx.fillRect(36, y - 30, W - 72, 46);
  drawRow(
    ctx,
    data.labels.netLabel,
    `${data.netBalance >= 0 ? '+' : ''}${fmtCHF(data.netBalance)}`,
    y,
    '#18181b',
    data.netBalance >= 0 ? '#047857' : '#be123c',
    true
  );
  y += 48;

  drawRow(ctx, data.labels.etfLabel, fmtCHF(data.etfValue), y, '#3b82f6', '#1d4ed8', true);
  y += 26;
  drawDashedRule(ctx, 40, W - 40, y);
  y += 32;

  // 5. QR Code + Replay Footer
  const qr = QRCode.create(data.replayUrl, { errorCorrectionLevel: 'M' });
  const modules = qr.modules;
  const qrCount = modules.size;
  const qrPx = 152;
  const cell = qrPx / qrCount;
  const qrX = 48;
  const qrY = y;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrX - 6, qrY - 6, qrPx + 12, qrPx + 12);
  ctx.fillStyle = '#18181b';
  for (let r = 0; r < qrCount; r++) {
    for (let c = 0; c < qrCount; c++) {
      if (modules.get(r, c)) {
        ctx.fillRect(
          Math.floor(qrX + c * cell),
          Math.floor(qrY + r * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }

  ctx.fillStyle = '#18181b';
  ctx.font = '700 21px "Inter", system-ui, sans-serif';
  // Translated labels can be longer; squeeze them to fit next to the QR code.
  ctx.fillText(data.labels.scanReplay, qrX + qrPx + 28, qrY + 42, 716 - (qrX + qrPx + 28));
  ctx.font = '500 17px "JetBrains Mono", monospace';
  ctx.fillStyle = '#52525b';
  ctx.fillText(`Seed: 0x${data.seedHex}`, qrX + qrPx + 28, qrY + 78);
  ctx.fillText(data.labels.deterministicLine, qrX + qrPx + 28, qrY + 106);
  ctx.fillText(data.labels.editionLine, qrX + qrPx + 28, qrY + 134);

  return canvas;
}

export function downloadReceiptPng(
  canvas: HTMLCanvasElement,
  filename = 'euromillions-swiss-receipt.png'
): void {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export async function shareReceipt(
  canvas: HTMLCanvasElement,
  title: string,
  text: string,
  url: string
): Promise<'shared' | 'downloaded'> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], 'euromillions-receipt.png', { type: 'image/png' });
    const shareData: ShareData = { title, text, url, files: [file] };
    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
      try {
        await navigator.share(shareData);
        return 'shared';
      } catch {
        // Fallback to download if share sheet canceled or rejected
      }
    }
  }
  downloadReceiptPng(canvas);
  return 'downloaded';
}
