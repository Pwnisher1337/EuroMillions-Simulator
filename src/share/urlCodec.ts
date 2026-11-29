import type { GameModeId } from '../modes/types';

export interface CustomTicketSpec {
  slot: number;
  main: number[];
  stars: number[];
}

export interface ReplayConfig {
  seed: number;
  ticketCount: number;
  mode: GameModeId;
  applySwissTax: boolean;
  enableSuperStar: boolean;
  superStarCount?: number;
  bankrollStart?: number;
  sniperThreshold?: number;
  randomEachDraw?: boolean;
  customTickets?: CustomTicketSpec[];
}

const VALID_MODES: ReadonlySet<string> = new Set([
  'classic',
  'lifetime',
  'bankroll',
  'sniper',
]);

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function validateCustomTicket(c: CustomTicketSpec): boolean {
  if (!Number.isInteger(c.slot) || c.slot < 0 || c.slot >= 12) return false;
  if (!Array.isArray(c.main) || c.main.length !== 5) return false;
  if (!Array.isArray(c.stars) || c.stars.length !== 2) return false;
  const mSet = new Set(c.main);
  const sSet = new Set(c.stars);
  if (mSet.size !== 5 || sSet.size !== 2) return false;
  if (c.main.some((n) => !Number.isInteger(n) || n < 1 || n > 50)) return false;
  if (c.stars.some((s) => !Number.isInteger(s) || s < 1 || s > 12)) return false;
  return true;
}

/**
 * Compact binary URL hash encoding (#s=...).
 * Layout:
 *   4B seed (uint32 BE)
 *   1B ticketCount (1..12)
 *   1B modeIndex (0=classic, 1=lifetime, 2=bankroll, 3=sniper)
 *   1B flags (bit 0 = applySwissTax, bit 1 = enableSuperStar, bit 2 = hasModeParam, bits 3..6 = customSuperStarCount 0..12)
 *   4B modeParam (uint32 BE: bankrollStart or sniperThreshold/1e6)
 *   1B customCount (0..12)
 *   N * 8B custom tickets: [slot, m0, m1, m2, m3, m4, s0, s1]
 */
export function encodeReplayHash(cfg: ReplayConfig): string {
  const customs = (cfg.customTickets ?? []).filter(validateCustomTicket);
  const bytes = new Uint8Array(12 + customs.length * 8);
  const view = new DataView(bytes.buffer);

  view.setUint32(0, cfg.seed >>> 0, false);
  bytes[4] = Math.max(1, Math.min(12, Math.round(cfg.ticketCount)));

  const modeMap: Record<GameModeId, number> = {
    classic: 0,
    lifetime: 1,
    bankroll: 2,
    sniper: 3,
  };
  bytes[5] = modeMap[cfg.mode] ?? 0;

  let flags = 0;
  if (cfg.applySwissTax) flags |= 1;
  if (cfg.enableSuperStar) flags |= 2;
  if (cfg.randomEachDraw) flags |= 0x80;
  let modeParam = 0;
  if (cfg.mode === 'bankroll' && cfg.bankrollStart) {
    flags |= 4;
    modeParam = Math.max(1, Math.round(cfg.bankrollStart));
  } else if (cfg.mode === 'sniper' && cfg.sniperThreshold) {
    flags |= 4;
    modeParam = Math.max(1, Math.round(cfg.sniperThreshold / 1_000_000));
  }
  if (
    cfg.enableSuperStar &&
    cfg.superStarCount &&
    cfg.superStarCount >= 1 &&
    cfg.superStarCount <= 12 &&
    cfg.superStarCount !== cfg.ticketCount
  ) {
    flags |= (cfg.superStarCount & 0x0f) << 3;
  }
  bytes[6] = flags;
  view.setUint32(7, modeParam >>> 0, false);
  bytes[11] = customs.length;

  let offset = 12;
  for (const c of customs) {
    const sm = [...c.main].sort((a, b) => a - b);
    const ss = [...c.stars].sort((a, b) => a - b);
    bytes[offset++] = c.slot;
    bytes[offset++] = sm[0];
    bytes[offset++] = sm[1];
    bytes[offset++] = sm[2];
    bytes[offset++] = sm[3];
    bytes[offset++] = sm[4];
    bytes[offset++] = ss[0];
    bytes[offset++] = ss[1];
  }

  return `#s=${toBase64Url(bytes)}`;
}

export function decodeReplayHash(hashOrSearch: string): ReplayConfig | null {
  if (!hashOrSearch) return null;
  const trimmed = hashOrSearch.trim();

  // 1) Compact #s=... binary hash
  const hashMatch = trimmed.match(/(?:^#|&)s=([A-Za-z0-9\-_]+)/);
  if (hashMatch) {
    const bytes = fromBase64Url(hashMatch[1]);
    if (!bytes || bytes.length < 12) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const seed = view.getUint32(0, false) >>> 0;
    const ticketCount = Math.max(1, Math.min(12, bytes[4] || 12));
    const modes: GameModeId[] = ['classic', 'lifetime', 'bankroll', 'sniper'];
    const mode = modes[bytes[5]] ?? 'classic';
    const flags = bytes[6];
    const applySwissTax = (flags & 1) !== 0;
    const enableSuperStar = (flags & 2) !== 0;
    const hasModeParam = (flags & 4) !== 0;
    const rawSsCount = (flags >> 3) & 0x0f;
    const randomEachDraw = (flags & 0x80) !== 0;
    const modeParam = view.getUint32(7, false);
    const customCount = bytes[11];

    const customTickets: CustomTicketSpec[] = [];
    let offset = 12;
    for (let i = 0; i < customCount && offset + 8 <= bytes.length; i++) {
      const spec: CustomTicketSpec = {
        slot: bytes[offset],
        main: [
          bytes[offset + 1],
          bytes[offset + 2],
          bytes[offset + 3],
          bytes[offset + 4],
          bytes[offset + 5],
        ],
        stars: [bytes[offset + 6], bytes[offset + 7]],
      };
      offset += 8;
      if (validateCustomTicket(spec)) {
        customTickets.push(spec);
      }
    }

    return {
      seed: seed || 0x9e3779b9,
      ticketCount,
      mode,
      applySwissTax,
      enableSuperStar,
      ...(enableSuperStar && rawSsCount > 0 ? { superStarCount: rawSsCount } : {}),
      ...(randomEachDraw ? { randomEachDraw: true } : {}),
      bankrollStart: mode === 'bankroll' && hasModeParam ? modeParam : undefined,
      sniperThreshold: mode === 'sniper' && hasModeParam ? modeParam * 1_000_000 : undefined,
      customTickets: customTickets.length > 0 ? customTickets : undefined,
    };
  }

  // 2) Friendly query-string fallback: ?seed=7f92a1c4&t=12&mode=classic
  const queryPart = trimmed.startsWith('?') ? trimmed.slice(1) : trimmed.split('?')[1];
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    const rawSeed = params.get('seed');
    if (rawSeed) {
      const parsedSeed = /^[0-9a-fA-F]+$/.test(rawSeed)
        ? parseInt(rawSeed, 16) >>> 0
        : parseInt(rawSeed, 10) >>> 0;
      const rawT = parseInt(params.get('t') || '12', 10);
      const ticketCount = Number.isFinite(rawT) ? Math.max(1, Math.min(12, rawT)) : 12;
      const rawMode = params.get('mode') || 'classic';
      const mode: GameModeId = VALID_MODES.has(rawMode)
        ? (rawMode as GameModeId)
        : 'classic';
      const tax = params.get('tax') !== '0';
      const ss = params.get('ss') === '1';
      const rand = params.get('rand') === '1';

      return {
        seed: parsedSeed || 0x9e3779b9,
        ticketCount,
        mode,
        applySwissTax: tax,
        enableSuperStar: ss,
        ...(rand ? { randomEachDraw: true } : {}),
      };
    }
  }

  return null;
}

export function buildReplayUrl(cfg: ReplayConfig): string {
  const hash = encodeReplayHash(cfg);
  if (typeof window === 'undefined') return hash;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}${hash}`;
}
