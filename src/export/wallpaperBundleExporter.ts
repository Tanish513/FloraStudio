import JSZip from 'jszip';
import { RenderConfig } from '../types';
import { triggerDownloadBlob } from '../engine/gardenEngine';
import wallpaperScript from '../wallpaper/dist.iife.js?raw';

const GOOGLE_FONT_SLUG_MAP: Record<string, string> = {
  'Playfair Display': 'Playfair+Display',
  Syne: 'Syne',
  'Space Grotesk': 'Space+Grotesk',
  Inter: 'Inter',
  'DM Mono': 'DM+Mono',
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
): Promise<{ css: string; warning?: string }> {
  const cleanName = fontFamily.split(',')[0].replace(/["']/g, '').trim();
  if (customFontDataUrl) {
    return {
      css: `@font-face {
  font-family: '${cleanName}';
  src: url('${customFontDataUrl}');
  font-weight: ${fontWeight};
  font-style: normal;
  font-display: block;
}`,
    };
  }

  const matchedKey = Object.keys(GOOGLE_FONT_SLUG_MAP).find((k) => fontFamily.includes(k));
  if (!matchedKey) {
    return {
      css: '',
      warning: `Font "${cleanName}" is a system font; bundled fallback stack will be used if missing on target device.`,
    };
  }

  const cssUrl = `https://fonts.googleapis.com/css2?family=${GOOGLE_FONT_SLUG_MAP[matchedKey]}:wght@${fontWeight}&display=swap`;
  try {
    const cssResp = await fetch(cssUrl, { signal: AbortSignal.timeout(5000) });
    if (!cssResp.ok) throw new Error(`HTTP ${cssResp.status}`);
    let cssText = await cssResp.text();

    const urlMatches = Array.from(cssText.matchAll(/url\((https:\/\/[^)]+)\)/g));
    let embeddedCount = 0;
    for (const match of urlMatches) {
      const fontUrl = match[1];
      try {
        const fontResp = await fetch(fontUrl, { signal: AbortSignal.timeout(5000) });
        if (fontResp.ok) {
          const blob = await fontResp.blob();
          const dataUrl = await blobToBase64DataUrl(blob);
          cssText = cssText.split(fontUrl).join(dataUrl);
          embeddedCount++;
        }
      } catch {
        // continue
      }
    }
    if (embeddedCount === 0) {
      throw new Error('Could not embed any font binary');
    }
    return { css: cssText };
  } catch {
    return {
      css: `/* Offline fallback font rule for ${cleanName} */`,
      warning: `Could not fetch Google Font "${cleanName}" (weight ${fontWeight}) for offline embedding; exported wallpaper will use local/fallback serif/sans fonts.`,
    };
  }
}

export async function buildLiveWallpaperHtml(
  config: RenderConfig,
  customFontDataUrl?: string
): Promise<{ html: string; fontWarning?: string }> {
  const { css: fontCss, warning: fontWarning } = await buildEmbeddedFontCss(
    config.fontFamily,
    config.fontWeight,
    customFontDataUrl
  );

  // Append universal offline fallback family when font embedding failed
  const safeFontFamily = fontWarning
    ? `${config.fontFamily}, Georgia, system-ui, sans-serif`
    : config.fontFamily;

  const serializedConfig = {
    ...config,
    fontFamily: safeFontFamily,
    maxFps: 30 as const,
    customMotifs: config.customMotifs.map((m) => m.dataUrl),
    customBg: config.customBg?.dataUrl ?? null,
  };

  const safeConfigJson = JSON.stringify(serializedConfig).replace(/<\//g, '<\\/');
  const safeScript = wallpaperScript.replace(/<\/script>/gi, '<\\/script>');

  const html = `<!doctype html>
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
  return { html, fontWarning };
}

/**
 * Packages a self-contained HTML5 Live Wallpaper bundle (.zip)
 * using the exact studio render engine, embedded offline fonts, and Lively/Wallpaper Engine metadata.
 */
export async function exportLiveWallpaperBundle(
  config: RenderConfig,
  onProgress: (pct: number, label: string) => void,
  customFontDataUrl?: string
): Promise<{ fontWarning?: string }> {
  onProgress(20, 'Embedding fonts & studio engine...');
  const { html, fontWarning } = await buildLiveWallpaperHtml(config, customFontDataUrl);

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
    general: {
      properties: {
        speed: { text: 'Animation Speed', type: 'slider', min: 0.25, max: 2.0, value: config.speed },
        intensity: { text: 'Motion Intensity', type: 'slider', min: 0, max: 1, value: config.intensity },
        ambientamount: {
          text: 'Ambient Petals',
          type: 'slider',
          min: 0,
          max: 1,
          value: config.ambient ? config.ambientAmount : 0,
        },
        quality: {
          text: 'Quality Mode',
          type: 'combo',
          value: config.qualityMode || 'auto',
          options: [
            { label: 'Auto', value: 'auto' },
            { label: 'High', value: 'high' },
            { label: 'Battery', value: 'battery' },
          ],
        },
      },
    },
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
- Supports pointer/touch interaction & Lively/Wallpaper Engine live sliders (Speed, Intensity, Ambient Petals, Quality).

How to use:
1. Windows (Lively Wallpaper - Free): Drag and drop this .zip file directly into Lively Wallpaper.
2. Wallpaper Engine: Extract and open index.html as a Web Wallpaper.
3. Browser / Kiosk: Open index.html and press F11 for fullscreen.
`
  );

  onProgress(85, 'Compressing live wallpaper bundle...');
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownloadBlob(blob, 'floratype-live-wallpaper.zip');
  onProgress(100, fontWarning ? `Bundle downloaded (${fontWarning})` : 'Live Wallpaper bundle downloaded!');
  return { fontWarning };
}
