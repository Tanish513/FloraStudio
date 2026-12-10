# FloraType Studio

An interactive generative typography playground and **Live Wallpaper Studio** built with React, TypeScript, Vite, and HTML5 Canvas 2D.

## Features
- **Two Modes:** Full-bleed **Type** mode (`type to grow`, `space cuts`, `backspace withers`, `enter clears`) and split-screen **Wallpaper Studio**.
- **6 Visual Themes:** `Natural` (rose vines & leaves), `Sakura` (cherry blossoms), `Modern` (minimalist arcs & orbs), `Neon` (filter-free 2-pass additive glow), `Celestial` (stars & crescent moons), and `Custom` (upload PNG/SVG motifs, background image, and `.ttf`/`.otf`/`.woff2` fonts).
- **11 Loop-Seamless Motion Presets:** `Breathe`, `Grow & wither`, `Typed`, `Gust`, `Reach`, `Scatter`, `Visitor`, `Calm` (12s ambient), `Bloom cycle` (8s seed-to-petal fall), `Sunrise` (10s light sweep), and `Pulse` (120 BPM 4s loop) driven by 4D circular `loopNoise`, base-pivot stem sway, follow-through lag, and periodic ambient particles.
- **Smooth Transitions & Pointer Spring:** 600ms OKLab palette interpolation, 600ms scene cross-dissolves, 1s motion-frame blends, 2.5s staggered intro grow-in, critically damped `PointerSpring`, and **Scenes** playlist (up to 8 scenes with shuffle and Time-of-Day Dawn/Day/Dusk/Night palettes).
- **Resolution Independence & Depth:** Fixed `256px` em Sobel + Poisson-disc glyph anchors, `u`-scaled strokes/wind/particles, radial petal shading, two-tone leaves, filter-free downsample/upsample Depth of Field + contact shadow, 4-tile animated film grain with gradient dithering, optional `Letter Float` glyph sprites, and 2-layer pointer/tilt parallax.
- **Performance & Quality Governor:** Per-target `WeakMap` offscreen caches, static background/text caching, `Auto / High / Battery` quality modes with adaptive hysteresis governor, `visibilitychange` auto-pause, and optional Calm Idle Pause.

## Exporter Behaviour
- **MP4 Live Wallpaper:** Uses `WebCodecs` (`VideoEncoder.isConfigSupported` probing AVC High/Main/Baseline, HEVC `hvc1`, and AV1 `av01`) + `mp4-muxer` with queue backpressure, `bitrateMode: 'variable'`, `latencyMode: 'quality'`, BT.709 color tagging, `1/2/3` exact loop counts, and optional `2x` supersampling for widths `<= 1920px`. Automatically falls back to `MediaRecorder` (`WebM`) when hardware/WebCodecs encoders are unavailable and reports the exact codec/resolution path used.
- **Interactive Wallpaper (`.zip`):** Bundles the unified studio render engine (`src/wallpaper/dist.iife.js`) with inline base64 `@font-face` fonts (or visible fallback warning if offline), pointer/touch/gyro interaction, `LivelyInfo.json`, `LivelyProperties.json`, and Wallpaper Engine `project.json` (`general.properties`).
- **Short-Loop Image Formats:** Lossless **APNG**, **Animated WebP**, palette-optimised **GIF89a**, streamed **PNG Frames (`.zip`)**, and static **PNG**.
- **Phone / Desktop Presets:** Quick export targets for Phone (`1080×2400`, `1440×3200`), Ultrawide (`3440×1440`), and Desktop 4K (`3840×2160`).

## Scripts
- `npm run dev` — Start local dev server
- `npm run build` — Build standalone wallpaper IIFE + TypeScript check + production Vite bundle
- `npm test` — Run Vitest unit & periodicity/spring/contrast tests
- `npm run perf` — Benchmark 1920×1080 (`DOF=true`) GPU & CPU-raster ms/frame across all 6 styles
- `npm run test:res` — Verify `960×540` vs `3840×2160` downscaled RGB diff `< 4`
- `npm run test:e2e` — Run Playwright pixel seam (`6×11` presets), transition, and offline export parity tests
