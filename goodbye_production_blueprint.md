# Blueprint: Goodbye Production (`rm -rf`)

## 1. Overview
A comedic, interactive Pinoy New Year *paputok* web app built for a developer giveaway contest. Users land on a fake "Production Server Dashboard" with a giant firecracker strapped to `prod-db-01`. Igniting it triggers an HTML5 Canvas fireworks show, procedural Web Audio sound effects, and chaotic DOM destruction.

- **Stack:** Vite + React + TypeScript + Tailwind CSS (zero external media/audio dependencies).
- **Target:** 60fps on desktop and mobile (specifically optimized for Facebook's in-app browser).
- **Deployment:** Vercel.

---

## 2. Core Architecture
```text
src/
├── engine/
│   ├── audio.ts              # Procedural Web Audio API synthesizer
│   ├── fireworks.ts          # 2D Canvas particle engine & burst patterns
│   └── types.ts              # Shared types & state definitions
├── components/
│   ├── FireworksCanvas.tsx   # DPR-scaled full-viewport canvas
│   ├── PaputokBundle.tsx     # SVG/CSS firecracker + animated burning fuse
│   ├── DraggableLighter.tsx  # Mouse/touch draggable lighter/match
│   ├── FakeProdDashboard.tsx # Victim UI cards & live panic terminal
│   └── CrackOverlay.tsx      # Brief flashbang + cracked glass SVG
├── App.tsx                   # State machine & interactive sky handler
└── index.css                 # Shake, shatter, and flame keyframes
```

---

## 3. Key Features

### Procedural Audio (`src/engine/audio.ts`)
- **Mobile Unlock:** Unlock `AudioContext` on first `pointerdown` / `touchstart`, plus a Mute toggle.
- **Sounds:**
  - `startFuseSizzle()` / `stopFuseSizzle()`: Bandpass white noise + micro-pops.
  - `playLaunchWhistle()`: Rising sine/triangle sweep.
  - `playBoom(intensity)`: Sub-bass sine drop + distorted low-pass noise blast.
  - `playCrackleCluster()`: Staggered high-pass micro-bursts.
  - `playCarAlarm()`: Delayed Pinoy New Year dual-tone car alarm chirps (~1.2s post-blast).
  - `playErrorBeep()`: Retro terminal crash buzz.

### HTML5 Canvas Fireworks (`src/engine/fireworks.ts`)
- DPR-aware (capped at `2`), trail fade (`rgba(9, 9, 11, 0.22)`), `lighter` blending, max ~700 active particles.
- **Weighted Burst Types:**
  - **Chrysanthemum (35%):** Classic neon spherical burst.
  - **Willow Crackle (25%):** Slow golden trails with secondary mini-crackles.
  - **Claude Starburst (25% — *some bursts, not all*):** 11–12 radiating spokes with particles spawned along each ray (`#D97757`, `#E8926C`, `#F6C8A8`, `#FFF5EB`) holding a crisp starburst silhouette before drooping.
  - **Terminal Shrapnel (15%):** Spinning glowing text (`rm -rf`, `500`, `NaN`, `segfault`, `git push -f`).

### Interactive UI & Chaos Flow (`App.tsx`)
1. **`IDLE`:** Fake DevOps dashboard (`PROD-CLUSTER-PH-01`, `Backups: None (YOLO)`) + chunky red **GOODBYE PRODUCTION** firecracker (*"Bawal sa intern. Huwag itapon sa staging."*).
   - **Ignition:** Drag the virtual lighter (`touch-action: none`) to the fuse tip OR tap the fallback **"IGNITE / PUSH TO PROD"** button.
2. **`LIT` (2.2s):** Fuse shortens with canvas sparks, sizzle audio, escalating screen tremor, and panicked terminal logs.
3. **`DUD_WAIT` (20% chance on repeat tries only):** Fuse fizzles (`[INFO] Whew... supot pala.`), pauses 1.4s, then detonates unexpectedly.
4. **`DETONATED`:**
   - **VFX:** 150ms white flashbang, 500ms heavy screen shake, 2s cracked-screen overlay.
   - **DOM Shatter:** Dashboard cards and headers blast off-screen via randomized CSS transforms.
   - **Barrage & Interactive Sky:** 6–8 staggered rockets (guaranteeing 1–2 Claude starbursts), followed by tap-anywhere-to-fire mode.
   - **Recovery Bar:** Fades in after 2.5s with `Prod Crashes` & `Claude Starbursts` counters and a **`git revert --hard` (Magpaputok Ulit)** reset button.

---

## 4. Build & Deploy Checklist
1. Scaffold Vite + React + TS + Tailwind and add custom shake/flame animations in `src/index.css`.
2. Implement `audio.ts` and `fireworks.ts` (verify `claude_starburst` geometry).
3. Build UI components and wire the state machine in `App.tsx`.
4. Add Open Graph meta tags (`og:title`, `og:description`) to `index.html` for Facebook link previews.
5. Verify `npm run build`, test touch-dragging and audio unlock on mobile, and deploy to Vercel.