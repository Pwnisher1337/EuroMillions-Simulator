# EuroMillions + Swiss 2nd Chance — Transition Plan

> **Status (November 2026): done.** All four phases below are built and live: the Vite + TypeScript app in `src/`, the readable WAT kernel, block-deterministic replay links, all four game modes, the receipt, the Hall of Fame, the PWA and `EN / DE / FR / IT`. The original single-file prototype (`euromillions_swiss_2nd_chance_simulator.html`) has been removed from the repository; it is still in the git history (`git show ea61077:euromillions_swiss_2nd_chance_simulator.html`). The rest of this document is kept as the original plan, so file lists and numbers describe the plan, not necessarily the current code. Notable differences: `main.ts` is now split into `src/app/` modules, there is a Simple mode next to the Advanced cockpit, and milestones live in `src/model/timeline.ts` with a timeline view instead of `milestoneToasts.ts`.

> **Core Requirement:** Every architectural decision, simulation feature, and social/game mechanic in this plan is **100% static and serverless**, engineered to run at zero cost on **GitHub Pages** (`https://<username>.github.io/<repo>/`) with automated deployment via **GitHub Actions**.

---

## 1. Current State vs. Target Vision

### Where We Are Today (Single-File Prototype)
The current simulator (`euromillions_swiss_2nd_chance_simulator.html`) is a fast, self-contained ~3,450-line HTML file featuring:
- Exact combinatorics (`5/50 + 2/12` EuroMillions + `5/50` Swiss 2nd Chance) powered by a 64-bit WebAssembly SWAR nibble kernel + multi-core Web Workers.
- Realistic post-2020 prize shares, `€17M–€250M` (`CHF 16M–235M`) Markov rollover & co-winner split modeling, birthday/pattern crowd dilution, and live Swiss `>CHF 1M` lottery taxation (`BGS`).

### Limitations of Staying in One File
1. **Runtime Tailwind CDN (`cdn.tailwindcss.com`):** Ships ~100 KB+ of compiler JS to every visitor's browser at load time instead of a tiny precompiled ~8 KB CSS stylesheet.
2. **Opaque Base64 WASM Blob:** Hard to inspect, modify, or extend (e.g., adding Swiss *Super-Star* or dynamic rollover filtering inside the kernel).
3. **Thread-Dependent PRNG Streams:** Each Web Worker currently seeds independently, meaning a 16-thread desktop and a 4-core phone cannot replay the exact same run from a shared URL seed.
4. **Desktop-Heavy Vertical Scroll on Mobile:** Stacking 12 ticket cards pushes the telemetry and prize tables below the fold on smartphones.
5. **Untapped "Game" Potential:** Numbers like `118,000 years` and `-CHF 4.8M` are mathematically accurate, but adding comparative visuals, historical milestones, strategy modes, and shareable receipts turns a calculator into a viral, Neal.fun-style interactive experience.

---

## 2. GitHub Pages Architectural Guardrails

GitHub Pages is a pure static file host over CDN/HTTPS. To guarantee everything works seamlessly without paid backends or external servers, the architecture follows four rules:

| Constraint on GitHub Pages | Architectural Solution |
| :--- | :--- |
| **No backend server / database** | Pure client-side SPA. Persistent stats/records live in `localStorage` / `IndexedDB`; shared runs are encoded directly into URL query/hash parameters. |
| **No custom HTTP headers (`COOP` / `COEP`)** | **Do not use `SharedArrayBuffer` or WASM `pthreads`** (which browsers block without custom headers). Keep our **Web Worker Pool + Transferable `ArrayBuffer`** message pipeline—it reaches the same 50M+ draws/sec multi-core speed on standard GitHub Pages. |
| **Repo subpath hosting (`/<repo-name>/`)** | Configure Vite with `base: './'` (relative asset resolution) and bundle workers via `new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' })` so assets resolve under both `/<repo>/` and custom domains. |
| **Zero-cost automated releases** | Use **GitHub Actions** (`actions/deploy-pages@v4`) to run statistical unit tests (`vitest`), compile TypeScript + WASM + Tailwind CSS, and publish `dist/` on every push to `main`. |

---

## 3. Target Modular Architecture

```mermaid
flowchart LR
  URL["URL Hash / Query\n(?seed=...&t=...&mode=...)"] --> Store["State Store\n(TypeScript)"]
  Local["localStorage\n(Hall of Fame & Settings)"] <--> Store
  Store --> Scheduler["Deterministic Block Scheduler\n(Sequential blockId Commit)"]
  Scheduler <-->|"Transferable Int32Array"| Pool["Web Worker Pool\n(1..N Cores)"]
  Pool --> WASM["64-Bit WASM SWAR Kernel\n(Counter-Keyed PRNG per blockId)"]
  Store --> Payouts["Actuarial Payout Engine\n(Rollover + Crowd + Swiss Tax)"]
  Payouts --> UI["Responsive Cockpit UI\n+ ETF Chart + Receipt Canvas"]
```

### Proposed Repository Layout

```text
euromillions-simulator/
├── .github/
│   └── workflows/
│       └── deploy.yml              # Auto-test, build & deploy to GitHub Pages
├── public/
│   ├── favicon.svg
│   ├── og-preview.png              # Social preview image for WhatsApp / Discord / X
│   └── manifest.webmanifest        # Installable offline PWA manifest
├── src/
│   ├── engine/
│   │   ├── kernel.wat              # Readable WebAssembly Text source (64-bit SWAR)
│   │   ├── jsFallbackKernel.ts     # 32-bit JS SWAR fallback
│   │   ├── prng.ts                 # Block-deterministic sfc32 / SplitMix32 seeding
│   │   ├── sim.worker.ts           # Dedicated Worker entry point
│   │   └── workerPool.ts           # Ordered block dispatcher & commit queue
│   ├── model/
│   │   ├── tiers.ts                # Official EuroMillions (13) + Swiss 2nd Chance (3)
│   │   ├── rollover.ts             # €17M–€250M Markov rollover & Superdraw model
│   │   ├── crowd.ts                # Birthday / sequence pari-mutuel split model
│   │   ├── payouts.ts              # Log-normal + CLT batch sampler & 0.05 CHF rounding
│   │   └── opportunityCost.ts      # SMI / S&P 500 compound ETF shadow calculator
│   ├── modes/
│   │   ├── classicUntilJackpot.ts  # Default mode: draw until 5+2 hit
│   │   ├── humanLifetime.ts        # 80-year (8,348 draws) life simulation
│   │   ├── bankrollSurvival.ts     # Start with CHF X, reinvest winnings until broke
│   │   └── jackpotSniper.ts        # Only buy tickets when pot >= threshold (e.g. CHF 180M)
│   ├── share/
│   │   ├── urlCodec.ts             # Compact URL encoder/decoder for tickets + seed
│   │   └── receiptCanvas.ts        # Generates downloadable Swisslos-style kiosk receipt PNG
│   ├── i18n/
│   │   └── locales.ts              # EN, DE, FR, IT (Swiss national languages + English)
│   ├── ui/
│   │   ├── controls.ts
│   │   ├── telemetry.ts
│   │   ├── scannerStage.ts
│   │   ├── milestoneToasts.ts      # Historical / cosmic timeline popups
│   │   ├── ticketDrawer.ts         # Responsive grid (desktop) / swipeable drawer (mobile)
│   │   ├── ticketModal.ts
│   │   └── hallOfFame.ts           # Local personal records & luck percentile curve
│   ├── styles.css                  # Tailwind CSS entry (compiled at build time)
│   └── main.ts
├── tests/
│   ├── combinatorics.test.ts       # Chi-square verification of WASM & JS kernels
│   ├── determinism.test.ts         # Ensures 1-thread == 16-thread replay for any seed
│   └── payouts.test.ts             # Verifies RTP, CHF 950 cap, and Swiss BGS >1M tax
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 4. Key Upgrade Pillars (Engine, Game Design & Virality)

### Pillar A: Block-Deterministic Multi-Core Seeding (Serverless Replay)
Currently, workers generate independent random streams, so run outcomes depend on thread arrival order across blocks.
- **Upgrade:** Derive a deterministic 128-bit `sfc32` state at the start of every `200,000`-draw block directly from `hash(masterSeed, blockId)`.
- **Why it matters on GitHub Pages:** A tiny URL like `https://<user>.github.io/euromillions/?seed=7f92a1c4&t=12` will produce the **exact same draw count, exact same near-misses, and exact same jackpot payout** whether opened on a 24-thread PC or an iPhone—enabling **100% serverless Challenge Links**.

### Pillar B: Game Modes That Make Odds Visceral
1. **Historical & Cosmic Timeline Milestones (Toast Feed):**
   As simulated years pass without a `5+2` hit, surface witty, non-blocking milestones anchored to real history:
   - `80 yrs` — *"1 human lifetime over. Still waiting."*
   - `735 yrs` — *"You've been playing every Tuesday & Friday since the Rütlischwur (1291)."*
   - `2,000 yrs` — *"Playing since the Roman Empire founded Augusta Raurica."*
   - `4,500 yrs` — *"Great Pyramid of Giza was just built."*
   - `11,700 yrs` — *"The last Ice Age ended when you bought your first ticket."*
   - `300,000 yrs` — *"Anatomically modern humans evolved this long ago."*
2. **The "ETF Shadow Portfolio" (Opportunity Cost Meter):**
   - Optional live comparison bar/chart showing what investing your `CHF 3.50 – CHF 42.00` per draw into a Swiss/Global index ETF (`~6.5%` real annual return, capped to realistic human horizons like 1–80 years) would be worth alongside your lottery net balance.
   - Watching an **80-Year Lifetime** turn `CHF 350,616` of tickets into `~CHF 69,000` (`-CHF 281k` loss) while the same `CHF 42/draw` in an index fund compounds to **`CHF 10M+`** delivers an unforgettable "aha" moment.
3. **Bankroll Survival Mode ("Play Until Broke"):**
   - Start with a chosen wallet (`CHF 100`, `CHF 1,000`, or `CHF 10,000`) and automatically reinvest every EuroMillions + 2nd Chance win into future draws until your balance cannot afford the next draw. Tracks how many months/years your bankroll survived and peak balance reached.
4. **Strategy & Myth-Buster Mode ("Jackpot Sniper" & "Super-Star"):**
   - **Jackpot Sniper:** Let players set a rule: *"Only buy tickets when the rollover jackpot exceeds CHF 160M (or hits the €250M Cap roll-down)."* Simulates real calendar years waiting on the sidelines and demonstrates how cap overflow improves mathematical EV while still requiring millennia of real calendar time to realize.
   - **Optional Swiss Super-Star (`+CHF 2.00`):** Toggle Swisslos's 5-character alphanumeric side game (`CHF 250,000` top prize) for complete Swiss ticket parity.

### Pillar C: Viral Sharing & Retention (Zero Backend)
1. **Swisslos Kiosk Thermal Receipt Generator (`<canvas>`):**
   - One-click **"Save / Share Receipt"** button on the Victory or Lifetime Summary card.
   - Renders a crisp, high-DPI PNG styled like an authentic Swiss kiosk thermal paper slip showing:
     - Active ticket numbers & custom badges
     - Draws & Years elapsed (plus real-world historical equivalent, e.g. *"4.2× Ice Ages"*)
     - Total Spent, 2nd Chance Won, Gross Jackpot, Swiss `Verrechnungssteuer` / Income Tax, and Final Net Profit/Loss
     - QR code / short URL with the deterministic seed so friends can replay the run.
   - Uses the native mobile **Web Share API** (`navigator.share`) on iOS/Android and 1-click PNG download on desktop.
2. **Personal Hall of Fame & Survival Curve (`localStorage`):**
   - Stores the player's local history of completed jackpot runs:
     - **Luckiest Run** (fewest draws / lowest percentile)
     - **Most Cursed Run** (longest drought—e.g. `99.4th %ile` / `60M+` draws)
     - **Lifetime Attempts Counter** (e.g. *"0 Jackpots in 47 simulated 80-year lifetimes"*)
   - Plots each of the player's past wins as glowing dots along the theoretical exponential CDF curve $P(T \le D) = 1 - (1 - p)^D$.
3. **Mobile Cockpit & Swiss Multilingual Polish (`EN / DE / FR / IT`):**
   - Collapsible/swipeable ticket strip on mobile screens (`< 640px`) so Controls, Live Telemetry, and the Warp Scanner stay visible above the fold without scrolling.
   - Lightweight dictionary toggle for **English, Deutsch, Français, and Italiano**, making it immediately relatable across all regions of Switzerland.
   - Subtle, muteable Web Audio synthesizer clicks/chimes when unlocking a new near-miss milestone (`4+2★`, `5+0`, `5+1★`) and a jackpot fanfare.

---

## 5. Phased Implementation Roadmap

### Phase 0: Immediate Live Hosting (Today — 5 Minutes, Zero Refactor)
You can publish the current single-file simulator immediately while building v2 on a branch:
1. Copy or rename `euromillions_swiss_2nd_chance_simulator.html` to `index.html`.
2. Push to a public GitHub repository (`main` branch).
3. Enable **Settings → Pages → Deploy from a branch (`main` / `root`)**.
4. Your live link is immediately shareable at `https://<username>.github.io/<repo>/`.

---

### Phase 1: Modular Scaffold, Precompiled Tailwind & GitHub Actions CI/CD
- Initialize `package.json` with **Vite**, **TypeScript**, **Tailwind CSS**, and **Vitest**.
- Split the existing HTML/CSS/JS cleanly into `src/engine/`, `src/model/`, and `src/ui/` with `base: './'` in `vite.config.ts`.
- Add statistical regression tests (`npm test`) verifying:
  - WASM & JS fallback match theoretical combinatorics across all 13 EM + 3 SC tiers.
  - Payout means, `CHF 950` 4-match cap, and Swiss `>CHF 1M` tax math stay within bounds.
- Add `.github/workflows/deploy.yml` so every push to `main` runs tests and deploys automatically:

```yaml
name: Build and Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: true

jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist
      - id: deployment
        uses: actions/deploy-pages@v4
```

---

### Phase 2: Readable WAT Kernel & Deterministic Seeded URLs
- Convert the Base64 WASM kernel into documented WebAssembly Text (`src/engine/kernel.wat`) compiled via `wat2wasm` / `wabt` in an npm script (`npm run build:wasm`).
- Upgrade `prng.ts` + `kernel.wat` to **block-indexed deterministic seeding** (`seedBlock(masterSeed, blockId)`).
- Build `urlCodec.ts` to serialize/deserialize `(seed, ticketCount, customTickets, gameMode, taxToggle)` into a short URL hash (`#s=...`) with a **"Copy Replay Link"** button.

---

### Phase 3: New Game Modes & Visual Comparisons
- Implement **Historical/Cosmic Milestone Toasts** (`milestoneToasts.ts`).
- Add the **SMI / S&P 500 Shadow ETF Opportunity Cost** panel on 1-Lifetime and manual-speed runs.
- Add **Bankroll Survival Mode** and **Jackpot Sniper Mode** selector tabs.

---

### Phase 4: Viral Share Receipt, Hall of Fame, Mobile UX & Swiss Languages
- Build the `<canvas>` **Swisslos Thermal Kiosk Receipt** exporter + Web Share API integration.
- Build the `localStorage` **Personal Hall of Fame** & interactive Luck Percentile distribution curve.
- Implement the mobile swipeable ticket drawer, optional Web Audio milestone sound effects, PWA offline caching, and `EN / DE / FR / IT` translations.
