# EuroMillions + Swiss 2nd Chance Simulator

**Live Demo:** https://pwnisher1337.github.io/EuroMillions-Simulator/

A 100% static, serverless **EuroMillions + Swiss 2nd Chance & Super-Star** Monte Carlo simulator powered by a hand-written **64-bit WebAssembly SWAR nibble kernel** (`src/engine/kernel.wat`) and a multi-core **Web Worker pool**.

## Features

- **64-Bit WebAssembly SWAR Engine (`kernel.wat`) + Multi-Core Web Workers:** Evaluates up to 12 tickets in parallel inside 64-bit integer registers at **100M+ draws/sec** with zero `SharedArrayBuffer` / COOP-COEP dependency. Includes a bit-for-bit identical 32-bit JS SWAR fallback.
- **Block-Deterministic Seeded Replay (`#s=...`):** Every `200,000`-draw block derives its 128-bit `sfc32` state from `(masterSeed, blockId)`, guaranteeing identical draws, near-misses, and jackpot payouts across 1-core phones and 24-thread desktops.
- **Official Swisslos / Loterie Romande Mechanics:**
  - All 13 EuroMillions tiers (`5/50 + 2/12`), 3 Swiss 2nd Chance tiers (`5/50`, `CHF 950` 4-match cap), and optional **Swiss Super-Star** (`+CHF 2.00`, 9 tiers, `CHF 250,000` top prize).
  - Stationary `€17M–€250M` (`CHF 16M–235M`) Markov rollover & `€130M` Superdraw model, birthday/pattern crowd-dilution pari-mutuel splits, and live Swiss BGS lottery tax (`>CHF 1M` tax-free threshold, ~30% on excess).
- **4 Game Modes:**
  1. **5+2★ Hunt:** Draw until hitting the EuroMillions jackpot.
  2. **80-Yr Lifetime:** Simulate 80 calendar years (`8,348` draws at 2/week).
  3. **Bankroll Survival:** Start with `CHF 100`, `1,000`, or `10,000` and reinvest wins until broke.
  4. **Jackpot Sniper:** Only buy tickets when the rollover jackpot meets or exceeds your threshold (`CHF 100M+` to `€250M Cap`).
- **Shadow ETF Opportunity Cost:** Live comparison & SVG compounding chart showing what the exact same twice-weekly stake invested at `6.5%` real annual return (`5% / 6.5% / 8%`) becomes over up to 80 years.
- **Historical & Cosmic Milestone Toasts:** Tracks real-world history equivalents (`80 yrs`, `1291 Rütlischwur`, `Augusta Raurica`, `Great Pyramid`, `Ice Age`, `300,000 yrs`).
- **Swiss Kiosk Thermal Receipt & QR Export:** Renders a downloadable high-DPI PNG kiosk slip with a scannable deterministic replay QR code and Web Share API integration.
- **Personal Hall of Fame & Survival Curve:** `localStorage` personal records plotted along the theoretical exponential CDF $P(T \le D) = 1 - (1 - p)^D$ with 1-click seed replay.
- **Multilingual & Audio:** `EN / DE / FR / IT` interface, mobile swipeable ticket strip, and muteable Web Audio milestone chimes.

## Local Development

```bash
npm install
npm run dev
```

### Scripts

- `npm run build:wasm` — Compile `src/engine/kernel.wat` via `wabt` into `kernel.wasm` and `kernelBytes.ts`.
- `npm run typecheck` — Run strict TypeScript checking (`tsc --noEmit`).
- `npm test` — Run statistical combinatorics, bit-exact determinism, and actuarial payout tests via `vitest`.
- `npm run build` — Compile WASM + bundle production static assets into `dist/`.
