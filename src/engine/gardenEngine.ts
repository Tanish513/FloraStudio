import { RenderConfig } from '../types';
import { computeTextLayoutAndAnchors } from './glyphAnchors';
import { evaluateMotion } from './motion';
import { renderAmbientParticles } from './ambient';
import { mulberry32 } from './prng';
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
  fontReadyKey?: string;
  pointer?: { x: number; y: number; active: boolean };
}

// Reusable offscreen canvases for DOF, Neon glow, film grain, and static bg/text caching
let dofCanvas: HTMLCanvasElement | null = null;
let neonGlowCanvas: HTMLCanvasElement | null = null;
let grainTileCanvas: HTMLCanvasElement | null = null;
let bgCacheCanvas: HTMLCanvasElement | null = null;
let bgCacheKey = '';
let textCacheCanvas: HTMLCanvasElement | null = null;
let textCacheKey = '';
let filterSupported: boolean | null = null;

function supportsCanvasFilter(ctx: CanvasRenderingContext2D): boolean {
  if (filterSupported !== null) return filterSupported;
  filterSupported = 'filter' in ctx;
  return filterSupported;
}

function getGrainTile(): HTMLCanvasElement {
  if (grainTileCanvas) return grainTileCanvas;
  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  if (tctx) {
    const img = tctx.createImageData(128, 128);
    const prng = mulberry32(424242);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(prng() * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);
  }
  grainTileCanvas = tile;
  return tile;
}

export function drawCoverImage(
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

function drawBackground(ctx: CanvasRenderingContext2D, config: RenderConfig, width: number, height: number) {
  const { palette, bgGradient, customBg, customBgOpacity } = config;

  if (bgGradient?.enabled) {
    const rad = (bgGradient.angle * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const halfDiag = Math.hypot(width, height) / 2;
    const dx = Math.cos(rad) * halfDiag;
    const dy = Math.sin(rad) * halfDiag;
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    grad.addColorStop(0, palette.bg);
    grad.addColorStop(1, bgGradient.color2);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = palette.bg;
  }
  ctx.fillRect(0, 0, width, height);

  if (customBg?.image) {
    drawCoverImage(ctx, customBg.image, width, height, customBgOpacity);
  }
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  config: RenderConfig,
  opts: RenderOptions
) {
  const { width, height, phase, isInteractiveTypeMode, charAges, showCursor, cursorBlinkOn, fontReadyKey } = opts;
  const {
    palette,
    fontFamily,
    fontWeight,
    textAlign,
    seed,
    density,
    motifScale,
    growthBias,
    colorVariation,
    depth,
    grain,
    vignette,
    style,
    customMotifs,
  } = config;

  // 1. Background (cached offscreen by bg config + dimensions)
  const wInt = Math.max(1, Math.round(width));
  const hInt = Math.max(1, Math.round(height));
  const nextBgKey = `${palette.bg}|${config.bgGradient?.enabled}|${config.bgGradient?.color2}|${config.bgGradient?.angle}|${config.customBg?.id ?? ''}|${config.customBgOpacity}|${wInt}x${hInt}`;
  if (!bgCacheCanvas) bgCacheCanvas = document.createElement('canvas');
  if (bgCacheKey !== nextBgKey) {
    bgCacheCanvas.width = wInt;
    bgCacheCanvas.height = hInt;
    const bctx = bgCacheCanvas.getContext('2d');
    if (bctx) {
      drawBackground(bctx, config, wInt, hInt);
      bgCacheKey = nextBgKey;
    }
  }
  ctx.drawImage(bgCacheCanvas, 0, 0, width, height);

  // 2. Layout & Anchors
  const layout = computeTextLayoutAndAnchors(
    config.text,
    fontFamily,
    fontWeight,
    textAlign,
    width,
    height,
    seed,
    density,
    fontReadyKey,
    growthBias
  );

  // 3. Motion
  const motion = evaluateMotion(config.motion, phase, isInteractiveTypeMode, config.intensity, seed, opts.pointer);

  const drawLayer = (targetCtx: CanvasRenderingContext2D, layer: 'back' | 'front') => {
    const rc: ThemeRenderContext = {
      ctx: targetCtx,
      width,
      height,
      fontSize: layout.fontSize,
      anchors: layout.anchors,
      palette,
      seed,
      motifScale,
      colorVariation,
      motion,
      charAges,
      layer,
    };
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

  // 4. Back Layer (with optional Depth-of-Field blur + scale-down + soft contact shadow)
  if (depth && width > 0 && height > 0) {
    if (!dofCanvas) dofCanvas = document.createElement('canvas');
    const dw = Math.max(1, Math.round(width));
    const dh = Math.max(1, Math.round(height));
    if (dofCanvas.width !== dw || dofCanvas.height !== dh) {
      dofCanvas.width = dw;
      dofCanvas.height = dh;
    }
    const dctx = dofCanvas.getContext('2d');
    if (dctx) {
      dctx.clearRect(0, 0, dw, dh);
      drawLayer(dctx, 'back');

      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(0.97, 0.97);
      ctx.translate(-width / 2, -height / 2);

      // Soft contact shadow under back layer
      ctx.globalAlpha = 0.12;
      if (supportsCanvasFilter(ctx)) {
        ctx.filter = 'blur(3px)';
      }
      ctx.drawImage(dofCanvas, 2, 4, width, height);

      // Back layer at 0.85 alpha with subtle 1.5px DOF blur
      ctx.globalAlpha = 0.85;
      if (supportsCanvasFilter(ctx)) {
        ctx.filter = 'blur(1.5px)';
      }
      ctx.drawImage(dofCanvas, 0, 0, width, height);
      ctx.restore();
    } else {
      drawLayer(ctx, 'back');
    }
  } else {
    drawLayer(ctx, 'back');
  }

  // 4b. Ambient particles (between back layer and text)
  if (config.ambient && config.ambientAmount > 0) {
    renderAmbientParticles(ctx, width, height, phase, seed, config.ambientAmount, palette);
  }

  // 5. Typography (cached offscreen by text/font/palette/size; blitted each frame)
  const nextTextKey = `${config.text}|${fontFamily}|${layout.fontWeight}|${textAlign}|${palette.text}|${wInt}x${hInt}|${fontReadyKey ?? ''}`;
  if (!textCacheCanvas) textCacheCanvas = document.createElement('canvas');
  if (textCacheKey !== nextTextKey) {
    textCacheCanvas.width = wInt;
    textCacheCanvas.height = hInt;
    const tctx = textCacheCanvas.getContext('2d');
    if (tctx) {
      tctx.clearRect(0, 0, wInt, hInt);
      tctx.fillStyle = palette.text;
      tctx.font = `${layout.fontWeight} ${layout.fontSize}px ${fontFamily}`;
      for (const line of layout.lines) {
        tctx.fillText(line.text, line.x, line.y);
      }
      textCacheKey = nextTextKey;
    }
  }
  ctx.drawImage(textCacheCanvas, 0, 0, width, height);

  // Optional blinking cursor in Type mode
  if (showCursor && cursorBlinkOn) {
    ctx.save();
    const lastChar = layout.chars[layout.chars.length - 1];
    const cursorX = lastChar ? lastChar.x + lastChar.width + 6 : width / 2;
    const cursorY = lastChar ? lastChar.y - layout.fontSize * 0.78 : height / 2 - layout.fontSize * 0.42;
    const cursorH = layout.fontSize * 0.85;
    ctx.fillStyle = palette.primary;
    ctx.fillRect(cursorX, cursorY, Math.max(2.5, layout.fontSize * 0.022), cursorH);
    ctx.restore();
  }

  // 6. Front Layer (weaving over letters)
  drawLayer(ctx, 'front');

  // 6b. Neon offscreen glow pass (replaces per-frame shadowBlur with fast half-res additive composite)
  if (style === 'neon' && width > 0 && height > 0) {
    if (!neonGlowCanvas) neonGlowCanvas = document.createElement('canvas');
    const gw = Math.max(1, Math.round(width * 0.5));
    const gh = Math.max(1, Math.round(height * 0.5));
    if (neonGlowCanvas.width !== gw || neonGlowCanvas.height !== gh) {
      neonGlowCanvas.width = gw;
      neonGlowCanvas.height = gh;
    }
    const gctx = neonGlowCanvas.getContext('2d');
    if (gctx) {
      gctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      gctx.clearRect(0, 0, width, height);
      drawLayer(gctx, 'front');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.42;
      if (supportsCanvasFilter(ctx)) {
        ctx.filter = 'blur(6px)';
      }
      ctx.drawImage(neonGlowCanvas, 0, 0, width, height);
      ctx.restore();
    }
  }

  // 7. Finishing: Vignette & Film Grain
  if (vignette > 0.01) {
    ctx.save();
    const rOuter = Math.hypot(width, height) * 0.58;
    const vGrad = ctx.createRadialGradient(width / 2, height / 2, rOuter * 0.35, width / 2, height / 2, rOuter);
    vGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vGrad.addColorStop(1, `rgba(0,0,0,${(vignette * 0.48).toFixed(3)})`);
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (grain > 0.01) {
    ctx.save();
    const tile = getGrainTile();
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = grain * 0.22;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  return layout.anchors.length;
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
