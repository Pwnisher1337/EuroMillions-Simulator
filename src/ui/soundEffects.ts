const MUTE_KEY = 'em_sim_muted_v1';

let audioCtx: AudioContext | null = null;
let muted = false;

if (typeof window !== 'undefined') {
  try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }
}

function getContext(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

function playTone(freq: number, delaySec: number, durationSec: number, gainPeak = 0.08, type: OscillatorType = 'triangle'): void {
  const ctx = getContext();
  if (!ctx) return;
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

export function isSoundMuted(): boolean {
  return muted;
}

export function setSoundMuted(nextMuted: boolean): void {
  muted = nextMuted;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(MUTE_KEY, nextMuted ? '1' : '0');
    } catch {
      // ignore
    }
  }
}

export function playMilestoneChime(tierId: number): void {
  const freqs: Record<number, number> = {
    6: 440,   // 4+0
    5: 523.25,// 3+2
    4: 587.33,// 4+1
    3: 659.25,// 4+2
    2: 783.99,// 5+0
    1: 880,   // 5+1
  };
  const f = freqs[tierId] ?? 523.25;
  playTone(f, 0, 0.16, 0.055, 'sine');
}

export function playJackpotFanfare(): void {
  playTone(523.25, 0.0, 0.18, 0.08, 'triangle');
  playTone(659.25, 0.1, 0.18, 0.08, 'triangle');
  playTone(783.99, 0.2, 0.22, 0.085, 'triangle');
  playTone(1046.5, 0.32, 0.45, 0.1, 'triangle');
}

export function playSmallWinChime(): void {
  playTone(587.33, 0.0, 0.09, 0.045, 'sine');
  playTone(783.99, 0.07, 0.14, 0.05, 'sine');
}

export function playLifetimeChime(): void {
  playTone(392.0, 0.0, 0.16, 0.05, 'sine');
  playTone(493.88, 0.12, 0.22, 0.055, 'sine');
}

export function playBustTone(): void {
  playTone(261.63, 0.0, 0.18, 0.06, 'sawtooth');
  playTone(196.0, 0.15, 0.28, 0.05, 'sawtooth');
}
