import { RenderConfig } from '../types';
import { computeTextLayoutAndAnchors } from './glyphAnchors';
import { evaluateMotion } from './motion';
import { renderNaturalTheme, ThemeRenderContext } from '../themes/naturalRenderer';
import { renderSakuraTheme } from '../themes/sakuraRenderer';
import { renderModernTheme } from '../themes/modernRenderer';
import { renderNeonTheme } from '../themes/neonRenderer';
import { renderCelestialTheme } from '../themes/celestialRenderer';
import { renderCustomTheme } from '../themes/customRenderer';

export interface RenderOptions {
  width: number;
  height: number;
  phase: number;
  isInteractiveTypeMode?: boolean;
  charAges?: Map<number, number>;
  showCursor?: boolean;
  cursorBlinkOn?: boolean;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  opacity: number
) {
  if (!img.complete || img.naturalWidth === 0) return;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = 0;
  let offsetY = 0;

  if (imgRatio > canvasRatio) {
    drawW = h * imgRatio;
    offsetX = (w - drawW) / 2;
  } else {
    drawH = w / imgRatio;
    offsetY = (h - drawH) / 2;
  }

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  config: RenderConfig,
  opts: RenderOptions
) {
  const { width, height, phase, isInteractiveTypeMode, charAges, showCursor, cursorBlinkOn } = opts;
  const { palette, fontFamily, fontWeight, textAlign, seed, density, motifScale, style, customBg, customBgOpacity, customMotifs } = config;

  // 1. Background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  if (customBg?.image) {
    drawCoverImage(ctx, customBg.image, width, height, customBgOpacity);
  }

  // 2. Layout & Anchors
  const layout = computeTextLayoutAndAnchors(
    config.text,
    fontFamily,
    fontWeight,
    textAlign,
    width,
    height,
    seed,
    density
  );

  // 3. Motion
  const motion = evaluateMotion(config.motion, phase, isInteractiveTypeMode);

  const baseCtx: Omit<ThemeRenderContext, 'layer'> = {
    ctx,
    width,
    height,
    fontSize: layout.fontSize,
    anchors: layout.anchors,
    palette,
    seed,
    motifScale,
    motion,
    charAges,
  };

  const drawLayer = (layer: 'back' | 'front') => {
    const rc: ThemeRenderContext = { ...baseCtx, layer };
    switch (style) {
      case 'natural':
        renderNaturalTheme(rc);
        break;
      case 'sakura':
        renderSakuraTheme(rc);
        break;
      case 'modern':
        renderModernTheme(rc);
        break;
      case 'neon':
        renderNeonTheme(rc);
        break;
      case 'celestial':
        renderCelestialTheme(rc);
        break;
      case 'custom':
        renderCustomTheme(rc, customMotifs);
        break;
    }
  };

  // 4. Back Layer (behind letters)
  drawLayer('back');

  // 5. Typography (render whole lines to preserve native kerning & ligatures)
  ctx.save();
  ctx.fillStyle = palette.text;
  ctx.font = `${layout.fontWeight} ${layout.fontSize}px ${fontFamily}`;
  if (style === 'neon') {
    ctx.shadowColor = palette.secondary + '66';
    ctx.shadowBlur = 18;
  }

  for (const line of layout.lines) {
    ctx.fillText(line.text, line.x, line.y);
  }

  // Optional blinking cursor in Type mode
  if (showCursor && cursorBlinkOn) {
    const lastChar = layout.chars[layout.chars.length - 1];
    const cursorX = lastChar ? lastChar.x + lastChar.width + 6 : width / 2;
    const cursorY = lastChar ? lastChar.y - layout.fontSize * 0.78 : height / 2 - layout.fontSize * 0.42;
    const cursorH = layout.fontSize * 0.85;
    ctx.fillStyle = palette.primary;
    ctx.fillRect(cursorX, cursorY, Math.max(2.5, layout.fontSize * 0.022), cursorH);
  }
  ctx.restore();

  // 6. Front Layer (weaving over letters)
  drawLayer('front');
}

export function triggerDownloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportPngSnapshot(canvas: HTMLCanvasElement, filename = 'floratype-wallpaper.png') {
  canvas.toBlob((blob) => {
    if (blob) triggerDownloadBlob(blob, filename);
  }, 'image/png');
}

export function exportSvgSnapshot(canvas: HTMLCanvasElement, filename = 'floratype-wallpaper.svg') {
  const dataUrl = canvas.toDataURL('image/png');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">
  <image href="${dataUrl}" width="${canvas.width}" height="${canvas.height}" />
</svg>`;
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownloadBlob(blob, filename);
}
