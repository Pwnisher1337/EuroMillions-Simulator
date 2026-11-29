import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const WIDTH = 1200;
const HEIGHT = 630;

// Simple 5x7 uppercase bitmap font for clean crisp raster text on the OG card
const FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

const rgba = new Uint8Array(WIDTH * HEIGHT * 4);

function blendPixel(x, y, r, g, b, a = 1) {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT || a <= 0) return;
  const idx = (y * WIDTH + x) * 4;
  if (a >= 1) {
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = 255;
  } else {
    const inv = 1 - a;
    rgba[idx] = Math.round(rgba[idx] * inv + r * a);
    rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + g * a);
    rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + b * a);
    rgba[idx + 3] = 255;
  }
}

function fillRect(x0, y0, w, h, r, g, b, a = 1) {
  for (let y = Math.max(0, y0); y < Math.min(HEIGHT, y0 + h); y++) {
    for (let x = Math.max(0, x0); x < Math.min(WIDTH, x0 + w); x++) {
      blendPixel(x, y, r, g, b, a);
    }
  }
}

function fillCircle(cx, cy, radius, r, g, b, a = 1) {
  const r2 = radius * radius;
  const xMin = Math.floor(cx - radius);
  const xMax = Math.ceil(cx + radius);
  const yMin = Math.floor(cy - radius);
  const yMax = Math.ceil(cy + radius);
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) blendPixel(x, y, r, g, b, a);
    }
  }
}

function drawText(str, startX, startY, scale, r, g, b, letterGap = 2) {
  let x = startX;
  for (const ch of str.toUpperCase()) {
    const glyph = FONT[ch] || FONT[' '];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] === '1') {
          fillRect(x + col * scale, startY + row * scale, scale, scale, r, g, b);
        }
      }
    }
    x += (5 + letterGap) * scale;
  }
}

// 1. Background gradient + subtle radial glow
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    const t = (x / WIDTH) * 0.4 + (y / HEIGHT) * 0.6;
    let r = 7 + t * 10;
    let g = 11 + t * 14;
    let b = 20 + t * 24;

    const dx1 = (x - 950) / 360;
    const dy1 = (y - 250) / 300;
    const glowGold = Math.max(0, 1 - Math.sqrt(dx1 * dx1 + dy1 * dy1));
    r += glowGold * 45;
    g += glowGold * 30;
    b += glowGold * 6;

    const dx2 = (x - 240) / 420;
    const dy2 = (y - 160) / 340;
    const glowBlue = Math.max(0, 1 - Math.sqrt(dx2 * dx2 + dy2 * dy2));
    r += glowBlue * 12;
    g += glowBlue * 28;
    b += glowBlue * 64;

    blendPixel(x, y, Math.min(255, Math.round(r)), Math.min(255, Math.round(g)), Math.min(255, Math.round(b)));
  }
}

// 2. Card border + Swiss top accent bar
fillRect(44, 44, WIDTH - 88, HEIGHT - 88, 13, 20, 36, 0.85);
fillRect(44, 44, WIDTH - 88, 8, 225, 29, 72, 1);

// 3. Gold star + Swiss badge on right
fillCircle(955, 285, 118, 245, 158, 11, 0.14);
fillCircle(955, 285, 86, 251, 191, 36, 0.22);
fillCircle(955, 285, 58, 251, 191, 36, 1);
fillCircle(1018, 348, 36, 225, 29, 72, 1);
fillRect(1012, 326, 12, 44, 255, 255, 255, 1);
fillRect(996, 342, 44, 12, 255, 255, 255, 1);

// 4. Lottery balls along bottom
const balls = [
  { x: 132, label: '07', bg: [37, 99, 235], fg: [255, 255, 255] },
  { x: 212, label: '19', bg: [37, 99, 235], fg: [255, 255, 255] },
  { x: 292, label: '28', bg: [37, 99, 235], fg: [255, 255, 255] },
  { x: 372, label: '36', bg: [37, 99, 235], fg: [255, 255, 255] },
  { x: 452, label: '44', bg: [37, 99, 235], fg: [255, 255, 255] },
  { x: 548, label: '03', bg: [251, 191, 36], fg: [13, 20, 36] },
  { x: 628, label: '11', bg: [251, 191, 36], fg: [13, 20, 36] },
];
for (const ball of balls) {
  fillCircle(ball.x, 470, 31, ball.bg[0], ball.bg[1], ball.bg[2], 1);
  drawText(ball.label, ball.x - 19, 456, 4, ball.fg[0], ball.fg[1], ball.fg[2], 1);
}

// 5. Typography
drawText('EUROMILLIONS', 96, 120, 9, 248, 250, 252, 2);
drawText('+ SWISS 2ND CHANCE', 96, 210, 6, 251, 113, 133, 2);
drawText('64-BIT WASM SIMULATOR', 96, 286, 4, 56, 189, 248, 2);
drawText('SEEDED REPLAY . SHADOW ETF . KIOSK RECEIPT', 96, 336, 3, 148, 163, 184, 2);

// 6. Encode PNG
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

const rawRows = Buffer.alloc(HEIGHT * (1 + WIDTH * 4));
for (let y = 0; y < HEIGHT; y++) {
  const rowStart = y * (1 + WIDTH * 4);
  rawRows[rowStart] = 0;
  rgba.copy ? null : null;
  Buffer.from(rgba.buffer, y * WIDTH * 4, WIDTH * 4).copy(rawRows, rowStart + 1);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(WIDTH, 0);
ihdr.writeUInt32BE(HEIGHT, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(rawRows, { level: 9 });
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const png = Buffer.concat([
  signature,
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', idat),
  pngChunk('IEND', Buffer.alloc(0)),
]);

const outPath = path.resolve('public/og-preview.png');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, png);
console.log(`Generated ${outPath} (${png.length} bytes)`);
