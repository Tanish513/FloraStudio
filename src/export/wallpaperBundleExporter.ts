import JSZip from 'jszip';
import { MOTION_PRESETS } from '../constants/presets';
import { RenderConfig } from '../types';
import { triggerDownloadBlob } from '../engine/gardenEngine';

/**
 * Packages a self-contained HTML5 Live Wallpaper bundle (.zip)
 * compatible with Lively Wallpaper (Windows), Wallpaper Engine, and fullscreen browsers.
 */
export async function exportLiveWallpaperBundle(
  config: RenderConfig,
  onProgress: (pct: number, label: string) => void
) {
  onProgress(20, 'Bundling live wallpaper engine...');

  const preset = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];
  const serializedConfig = {
    text: config.text,
    style: config.style,
    motion: config.motion,
    durationSec: preset.durationSec,
    palette: config.palette,
    fontFamily: config.fontFamily,
    seed: config.seed,
    density: config.density,
    motifScale: config.motifScale,
    customMotifs: config.customMotifs.map((m) => m.dataUrl),
    customBg: config.customBg?.dataUrl ?? null,
    customBgOpacity: config.customBgOpacity,
  };

  const livelyInfo = {
    AppVersion: '1.0.0',
    Title: `FloraType — ${config.text || 'Live Wallpaper'}`,
    Desc: 'Interactive generative typography live wallpaper created with FloraType Studio.',
    Author: 'FloraType Studio',
    License: 'Personal Use',
    Type: 1,
    FileName: 'index.html',
  };

  const wallpaperEngineProject = {
    title: `FloraType — ${config.text || 'Live Wallpaper'}`,
    type: 'web',
    file: 'index.html',
  };

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>FloraType Live Wallpaper</title>
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@500&family=Inter:wght@700;900&family=Playfair+Display:wght@700;900&family=Space+Grotesk:wght@700&family=Syne:wght@800&display=swap" rel="stylesheet" />
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: ${config.palette.bg}; }
    canvas { display: block; width: 100vw; height: 100vh; }
  </style>
</head>
<body>
  <canvas id="wallpaper"></canvas>
  <script>
    const CFG = ${JSON.stringify(serializedConfig)};
    const canvas = document.getElementById('wallpaper');
    const ctx = canvas.getContext('2d');

    function mulberry32(seed) {
      let a = seed >>> 0;
      return function() {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    const motifImages = CFG.customMotifs.map((src) => {
      const img = new Image();
      img.src = src;
      return img;
    });

    let bgImage = null;
    if (CFG.customBg) {
      bgImage = new Image();
      bgImage.src = CFG.customBg;
    }

    let cachedKey = '';
    let cachedLayout = null;

    function computeLayout(w, h) {
      const key = w + 'x' + h;
      if (cachedKey === key && cachedLayout) return cachedLayout;
      const off = document.createElement('canvas');
      const octx = off.getContext('2d');
      const lines = (CFG.text || ' ').split('\\n');
      let fontSize = Math.min(w * 0.22, h * 0.32);
      octx.font = '900 ' + fontSize + 'px ' + CFG.fontFamily;
      let widest = 0;
      for (const l of lines) widest = Math.max(widest, octx.measureText(l).width);
      if (widest > w * 0.78) fontSize *= (w * 0.78) / widest;
      octx.font = '900 ' + fontSize + 'px ' + CFG.fontFamily;

      const lineH = fontSize * 1.12;
      const startY = h / 2 - (lines.length * lineH) / 2 + lineH * 0.76;
      const chars = [];
      const anchors = [];
      const prng = mulberry32(CFG.seed);

      lines.forEach((line, li) => {
        const lw = octx.measureText(line).width;
        let cx = w / 2 - lw / 2;
        const by = startY + li * lineH;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          const cw = octx.measureText(ch).width;
          if (ch !== ' ') {
            chars.push({ ch, x: cx, y: by, w: cw });
            const count = Math.max(4, Math.round(9 * CFG.density));
            for (let k = 0; k < count; k++) {
              const ang = prng() * Math.PI * 2;
              anchors.push({
                x: cx + prng() * cw,
                y: by - fontSize * 0.75 + prng() * fontSize * 0.85,
                nx: Math.cos(ang),
                ny: Math.sin(ang),
                layer: prng() > 0.48 ? 'front' : 'back',
                seed: prng(),
                angleJitter: (prng() - 0.5) * 1.3,
                lenFactor: 0.65 + prng() * 0.9,
                hasFlower: prng() > 0.58,
                size: (12 + prng() * 18) * (fontSize / 160) * CFG.motifScale,
              });
            }
          }
          cx += cw;
        }
      });

      cachedKey = key;
      cachedLayout = { chars, anchors, fontSize };
      return cachedLayout;
    }

    function drawRose(x, y, r, rot, g) {
      if (g <= 0.03) return;
      const rad = r * g;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = CFG.palette.primary;
      ctx.beginPath();
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const sc = 1 + 0.15 * Math.sin(a * 7);
        const px = Math.cos(a) * rad * sc;
        const py = Math.sin(a) * rad * sc * 0.88;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = CFG.palette.bg;
      ctx.lineWidth = Math.max(1.2, rad * 0.08);
      ctx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const t = i / 32;
        const a = t * Math.PI * 2 * 2.5;
        const sx = Math.cos(a) * t * rad * 0.68;
        const sy = Math.sin(a) * t * rad * 0.68 * 0.86;
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawLayer(layout, w, h, phase, layer) {
      const tau = Math.PI * 2;
      const sway = Math.sin(phase * tau) * 0.05;
      const baseLen = Math.max(36, layout.fontSize * 0.56) * CFG.motifScale;

      for (let i = 0; i < layout.anchors.length; i++) {
        const a = layout.anchors[i];
        if (a.layer !== layer) continue;
        const g = 0.9 + 0.1 * Math.sin(phase * tau + a.seed * tau);
        const windX = Math.sin(phase * tau + a.x / w * 3) * 6;
        const windY = Math.cos(phase * tau + a.y / h * 3) * 5;
        const ang = Math.atan2(a.ny, a.nx) + a.angleJitter;
        const len = baseLen * a.lenFactor * g;
        const ex = a.x + Math.cos(ang) * len + windX;
        const ey = a.y + Math.sin(ang) * len + windY;

        if (CFG.style === 'natural') {
          ctx.save();
          ctx.strokeStyle = CFG.palette.secondary;
          ctx.lineWidth = Math.max(2, layout.fontSize * 0.02 * CFG.motifScale);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo((a.x + ex) / 2 + windX, (a.y + ey) / 2 + windY, ex, ey);
          ctx.stroke();
          ctx.restore();
          if (a.hasFlower) drawRose(ex, ey, a.size, a.seed * tau + sway, g);
        } else if (CFG.style === 'custom' && motifImages.length > 0 && motifImages[0].complete) {
          const img = motifImages[i % motifImages.length];
          const sz = a.size * 2.1 * g;
          ctx.save();
          ctx.translate(ex, ey);
          ctx.rotate(a.angleJitter + sway * 2);
          ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
          ctx.restore();
        } else {
          ctx.save();
          ctx.fillStyle = a.hasFlower ? CFG.palette.primary : CFG.palette.secondary;
          ctx.globalAlpha = 0.88;
          ctx.beginPath();
          ctx.arc(ex, ey, a.size * 0.55 * g, 0, tau);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    function frame(now) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = CFG.palette.bg;
      ctx.fillRect(0, 0, w, h);

      if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = CFG.customBgOpacity;
        ctx.drawImage(bgImage, 0, 0, w, h);
        ctx.restore();
      }

      const phase = ((now / 1000) % CFG.durationSec) / CFG.durationSec;
      const layout = computeLayout(w, h);
      drawLayer(layout, w, h, phase, 'back');

      ctx.fillStyle = CFG.palette.text;
      ctx.font = '900 ' + layout.fontSize + 'px ' + CFG.fontFamily;
      for (const ch of layout.chars) ctx.fillText(ch.ch, ch.x, ch.y);

      drawLayer(layout, w, h, phase, 'front');
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  </script>
</body>
</html>`;

  const zip = new JSZip();
  zip.file('index.html', html);
  zip.file('LivelyInfo.json', JSON.stringify(livelyInfo, null, 2));
  zip.file('project.json', JSON.stringify(wallpaperEngineProject, null, 2));
  zip.file(
    'README.txt',
    `FloraType Live Wallpaper Bundle\n===============================\n1. Windows (Lively Wallpaper - Free): Drag and drop this .zip file directly into Lively Wallpaper.\n2. Wallpaper Engine: Extract and open index.html as a Web Wallpaper.\n3. Browser: Open index.html and press F11 for fullscreen.\n`
  );

  onProgress(85, 'Compressing live wallpaper bundle...');
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownloadBlob(blob, 'floratype-live-wallpaper.zip');
  onProgress(100, 'Live Wallpaper bundle downloaded!');
}
