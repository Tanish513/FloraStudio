import JSZip from 'jszip';
import { RenderConfig } from '../types';
import { triggerDownloadBlob } from '../engine/gardenEngine';
import wallpaperScript from '../wallpaper/dist.iife.js?raw';

const GOOGLE_FONT_CSS_MAP: Record<string, string> = {
  'Playfair Display': 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&display=swap',
  Syne: 'https://fonts.googleapis.com/css2?family=Syne:wght@800&display=swap',
  'Space Grotesk': 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@700&display=swap',
  Inter: 'https://fonts.googleapis.com/css2?family=Inter:wght@700&display=swap',
  'DM Mono': 'https://fonts.googleapis.com/css2?family=DM+Mono:wght@500&display=swap',
};

async function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function buildEmbeddedFontCss(
  fontFamily: string,
  fontWeight: number,
  customFontDataUrl?: string
): Promise<string> {
  if (customFontDataUrl) {
    const cleanName = fontFamily.split(',')[0].replace(/["']/g, '').trim();
    return `@font-face {
  font-family: '${cleanName}';
  src: url('${customFontDataUrl}');
  font-weight: ${fontWeight};
  font-style: normal;
  font-display: block;
}`;
  }

  const matchedKey = Object.keys(GOOGLE_FONT_CSS_MAP).find((k) => fontFamily.includes(k));
  if (!matchedKey) return '';

  try {
    const cssResp = await fetch(GOOGLE_FONT_CSS_MAP[matchedKey]);
    if (!cssResp.ok) return '';
    let cssText = await cssResp.text();

    // Replace remote url(...) font files with inline base64 data URLs for offline use
    const urlMatches = Array.from(cssText.matchAll(/url\((https:\/\/[^)]+)\)/g));
    for (const match of urlMatches) {
      const fontUrl = match[1];
      try {
        const fontResp = await fetch(fontUrl);
        if (fontResp.ok) {
          const blob = await fontResp.blob();
          const dataUrl = await blobToBase64DataUrl(blob);
          cssText = cssText.replace(fontUrl, dataUrl);
        }
      } catch {
        // Keep remote URL if individual font fetch fails
      }
    }
    return cssText;
  } catch {
    return '';
  }
}

export async function buildLiveWallpaperHtml(
  config: RenderConfig,
  customFontDataUrl?: string
): Promise<string> {
  const fontCss = await buildEmbeddedFontCss(config.fontFamily, config.fontWeight, customFontDataUrl);

  const serializedConfig = {
    ...config,
    maxFps: 30 as const,
    customMotifs: config.customMotifs.map((m) => m.dataUrl),
    customBg: config.customBg?.dataUrl ?? null,
  };

  // Escape </script> sequences inside inline JSON/script safely
  const safeConfigJson = JSON.stringify(serializedConfig).replace(/<\//g, '<\\/');
  const safeScript = wallpaperScript.replace(/<\/script>/gi, '<\\/script>');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>FloraType Live Wallpaper</title>
  <style>
    ${fontCss}
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: ${config.palette.bg};
    }
    canvas {
      display: block;
      width: 100vw;
      height: 100vh;
    }
  </style>
</head>
<body>
  <canvas id="wallpaper"></canvas>
  <script>window.__FLORA_CONFIG__ = ${safeConfigJson};</script>
  <script>${safeScript}</script>
</body>
</html>`;
}

/**
 * Packages a self-contained HTML5 Live Wallpaper bundle (.zip)
 * using the exact studio render engine, embedded offline fonts, and Lively/Wallpaper Engine metadata.
 */
export async function exportLiveWallpaperBundle(
  config: RenderConfig,
  onProgress: (pct: number, label: string) => void,
  customFontDataUrl?: string
) {
  onProgress(20, 'Embedding fonts & studio engine...');
  const html = await buildLiveWallpaperHtml(config, customFontDataUrl);

  const livelyInfo = {
    AppVersion: '1.0.0',
    Title: `FloraType — ${config.text || 'Live Wallpaper'}`,
    Desc: 'Interactive generative typography live wallpaper created with FloraType Studio.',
    Author: 'FloraType Studio',
    License: 'Personal Use',
    Type: 1,
    FileName: 'index.html',
  };

  const livelyProperties = {
    speed: {
      type: 'slider',
      min: 0.25,
      max: 2.0,
      step: 0.05,
      value: config.speed,
      text: 'Animation Speed',
    },
    intensity: {
      type: 'slider',
      min: 0,
      max: 1,
      step: 0.05,
      value: config.intensity,
      text: 'Motion Intensity',
    },
    ambientAmount: {
      type: 'slider',
      min: 0,
      max: 1,
      step: 0.05,
      value: config.ambient ? config.ambientAmount : 0,
      text: 'Ambient Petals',
    },
    sceneIntervalSec: {
      type: 'slider',
      min: 10,
      max: 180,
      step: 5,
      value: config.sceneIntervalSec,
      text: 'Scene Interval (s)',
    },
    sceneShuffle: {
      type: 'checkbox',
      value: config.sceneShuffle,
      text: 'Shuffle Scenes',
    },
  };

  const wallpaperEngineProject = {
    title: `FloraType — ${config.text || 'Live Wallpaper'}`,
    type: 'web',
    file: 'index.html',
  };

  const zip = new JSZip();
  zip.file('index.html', html);
  zip.file('LivelyInfo.json', JSON.stringify(livelyInfo, null, 2));
  zip.file('LivelyProperties.json', JSON.stringify(livelyProperties, null, 2));
  zip.file('project.json', JSON.stringify(wallpaperEngineProject, null, 2));
  zip.file(
    'README.txt',
    `FloraType Live Wallpaper Bundle (Unified Studio Engine)
=======================================================
- Works 100% offline with embedded fonts and custom assets.
- Automatically pauses when hidden/minimized to save battery/GPU.
- Supports pointer/touch interaction & Lively live sliders (Speed, Intensity, Ambient Petals).

How to use:
1. Windows (Lively Wallpaper - Free): Drag and drop this .zip file directly into Lively Wallpaper.
2. Wallpaper Engine: Extract and open index.html as a Web Wallpaper.
3. Browser / Kiosk: Open index.html and press F11 for fullscreen.
`
  );

  onProgress(85, 'Compressing live wallpaper bundle...');
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownloadBlob(blob, 'floratype-live-wallpaper.zip');
  onProgress(100, 'Live Wallpaper bundle downloaded!');
}
