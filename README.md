# FloraType Studio

An interactive generative typography playground and **Live Wallpaper Studio** built with React, TypeScript, Vite, and HTML5 Canvas 2D.

## Features
- **Two Modes:** Full-bleed **Type** mode (`type to grow`, `space cuts`, `backspace withers`, `enter clears`) and split-screen **Wallpaper Studio**.
- **6 Visual Themes:** `Natural` (rose vines & leaves), `Sakura` (cherry blossoms), `Modern` (minimalist arcs & orbs), `Neon` (offscreen additive glow), `Celestial` (stars & crescent moons), and `Custom` (upload your own PNG/SVG motifs, background image, and `.ttf`/`.otf`/`.woff2` fonts).
- **Deterministic Seamless Loops:** 8 motion presets (`Breathe`, `Grow & wither`, `Typed`, `Gust`, `Reach`, `Scatter`, `Visitor`, `Calm`) powered by 4D circular `loopNoise`, base-pivot stem sway, follow-through lag, and periodic ambient petals/pollen.
- **Visual Depth & Finishing:** Sobel outward normals with Poisson-disc anchor sampling, per-flower HSL color jitter, radial petal shading, two-tone leaves, optional back-layer Depth of Field, film grain, vignette, and 16 curated high-contrast palettes + custom gradient backgrounds.
- **Save/Load & Randomize:** One-click Randomize, localStorage preset save/load, and JSON preset import/export.

## Exporter Behaviour
- **MP4 Live Wallpaper:** Uses `WebCodecs` (`VideoEncoder.isConfigSupported` probing High/Main/Baseline AVC profiles for 1080p/4K) + `mp4-muxer` with queue backpressure and `latencyMode: 'quality'`. Automatically falls back to `MediaRecorder` (`WebM`) when `WebCodecs` is unavailable, and displays the exact codec/path used.
- **Interactive Wallpaper (`.zip`):** Bundles the **exact** studio render engine (`src/wallpaper/dist.iife.js`) with inline base64 `@font-face` fonts, serialized config, pointer/touch/gyro interaction, `visibilitychange` auto-pause, `LivelyInfo.json`, `LivelyProperties.json`, and `project.json` for **Lively Wallpaper** and **Wallpaper Engine**.
- **APNG & PNG Frames (`.zip`) / PNG:** Lossless Animated PNG for short loops, streamed PNG frame sequences, and static PNG snapshots.

## Scripts
- `npm run dev` — Start local dev server
- `npm run build` — Build standalone wallpaper IIFE + TypeScript check + production Vite bundle
- `npm test` — Run Vitest unit & periodicity tests
