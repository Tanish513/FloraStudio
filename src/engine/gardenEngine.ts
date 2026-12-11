import { MotionPresetId, RenderConfig } from '../types';
import { computeTextLayoutAndAnchors } from './glyphAnchors';
import { blendMotionFrames, evaluateMotion, MotionPointerInput } from './motion';
import { renderAmbientParticles } from './ambient';
import { loopNoise, mulberry32 } from './prng';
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
  pointer?: MotionPointerInput;
  introProgress?: number;
  prevMotion?: { preset: MotionPresetId; blend: number };
  /** Governor overrides (ignored when undefined, e.g. exports always run at max) */
  dofScale?: number;
  ambientScale?: number;
  ambientCap?: number;
  grainScale?: number;
}

interface GlyphSprite {
  canvas: HTMLCanvasElement;
  pad: number;
  w: number;
  h: number;
}

interface TargetCaches {
  dofCanvas: HTMLCanvasElement;
  dofBlurCanvas: HTMLCanvasElement;
  neonCanvas: HTMLCanvasElement;
  neonBlurCanvas: HTMLCanvasElement;
  bgCacheCanvas: HTMLCanvasElement;
  bgCacheKey: string;
  textCacheCanvas: HTMLCanvasElement;
  textCacheKey: string;
  glyphSpriteCache: Map<string, GlyphSprite>;
  glyphSpriteKey: string;
}

const targetCacheMap = new WeakMap<HTMLCanvasElement, TargetCaches>();
let fallbackCache: TargetCaches | null = null;
let grainTiles: HTMLCanvasElement[] | null = null;

function createTargetCaches(): TargetCaches {
  return {
    dofCanvas: document.createElement('canvas'),
    dofBlurCanvas: document.createElement('canvas'),
    neonCanvas: document.createElement('canvas'),
    neonBlurCanvas: document.createElement('canvas'),
    bgCacheCanvas: document.createElement('canvas'),
    bgCacheKey: '',
    textCacheCanvas: document.createElement('canvas'),
    textCacheKey: '',
    glyphSpriteCache: new Map(),
    glyphSpriteKey: '',
  };
}

function getTargetCaches(canvas: HTMLCanvasElement | null | undefined): TargetCaches {
  if (!canvas) {
    if (!fallbackCache) fallbackCache = createTargetCaches();
    return fallbackCache;
  }
  let caches = targetCacheMap.get(canvas);
  if (!caches) {
    caches = createTargetCaches();
    targetCacheMap.set(canvas, caches);
  }
  return caches;
}

function getGrainTiles(): HTMLCanvasElement[] {
  if (grainTiles) return grainTiles;
  const tiles: HTMLCanvasElement[] = [];
  for (let tIdx = 0; tIdx < 4; tIdx++) {
    const tile = document.createElement('canvas');
    tile.width = 128;
    tile.height = 128;
    const tctx = tile.getContext('2d');
    if (tctx) {
      const img = tctx.createImageData(128, 128);
      const prng = mulberry32(424242 + tIdx * 9973);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(prng() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      tctx.putImageData(img, 0, 0);
    }
    tiles.push(tile);
  }
  grainTiles = tiles;
  return tiles;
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
): number {
  const {
    width,
    height,
    phase,
    isInteractiveTypeMode,
    charAges,
    showCursor,
    cursorBlinkOn,
    fontReadyKey,
    dofScale = 0.5,
    ambientScale = 1,
    ambientCap = 60,
    grainScale = 1,
  } = opts;
  const {
    palette,
    fontFamily,
    fontWeight,
    textAlign,
    seed,
    textScale,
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

  const caches = getTargetCaches(ctx.canvas);
  const u = height / 1000;

  // 1. Background (cached per render target)
  const wInt = Math.max(1, Math.round(width));
  const hInt = Math.max(1, Math.round(height));
  const nextBgKey = `${palette.bg}|${config.bgGradient?.enabled}|${config.bgGradient?.color2}|${config.bgGradient?.angle}|${config.customBg?.id ?? ''}|${config.customBgOpacity}|${wInt}x${hInt}`;
  if (caches.bgCacheKey !== nextBgKey) {
    caches.bgCacheCanvas.width = wInt;
    caches.bgCacheCanvas.height = hInt;
    const bctx = caches.bgCacheCanvas.getContext('2d');
    if (bctx) {
      drawBackground(bctx, config, wInt, hInt);
      caches.bgCacheKey = nextBgKey;
    }
  }
  ctx.drawImage(caches.bgCacheCanvas, 0, 0, width, height);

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
    growthBias,
    textScale,
    isInteractiveTypeMode ? 0.56 : 0.76
  );

  // 3. Motion (with optional intro grow-in and smooth preset crossfade)
  const introP = opts.introProgress ?? 1;
  const curMotion = evaluateMotion(
    config.motion,
    phase,
    isInteractiveTypeMode,
    config.intensity,
    seed,
    opts.pointer,
    u,
    introP
  );
  const motion = opts.prevMotion
    ? blendMotionFrames(
        evaluateMotion(
          opts.prevMotion.preset,
          phase,
          isInteractiveTypeMode,
          config.intensity,
          seed,
          opts.pointer,
          u,
          introP
        ),
        curMotion,
        opts.prevMotion.blend
      )
    : curMotion;

  const drawLayer = (targetCtx: CanvasRenderingContext2D, layer: 'back' | 'front') => {
    const rc: ThemeRenderContext = {
      ctx: targetCtx,
      width,
      height,
      u,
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

  // Pointer/tilt parallax offset (<= 1.5% of width)
  const pWeight = opts.pointer?.active ? (opts.pointer.weight ?? 1) : 0;
  const parX = opts.pointer ? (opts.pointer.x - 0.5) * 0.015 * width * pWeight : 0;
  const parY = opts.pointer ? (opts.pointer.y - 0.5) * 0.015 * height * pWeight : 0;

  // 4. Back Layer (filter-free 2-pass downsample/upsample DOF + reused soft contact shadow + parallax)
  if (depth && width > 0 && height > 0) {
    const scale1 = Math.max(0.2, Math.min(0.6, dofScale));
    const dw = Math.max(1, Math.round(width * scale1));
    const dh = Math.max(1, Math.round(height * scale1));
    if (caches.dofCanvas.width !== dw || caches.dofCanvas.height !== dh) {
      caches.dofCanvas.width = dw;
      caches.dofCanvas.height = dh;
    }
    const bw = Math.max(1, Math.round(dw * 0.5));
    const bh = Math.max(1, Math.round(dh * 0.5));
    if (caches.dofBlurCanvas.width !== bw || caches.dofBlurCanvas.height !== bh) {
      caches.dofBlurCanvas.width = bw;
      caches.dofBlurCanvas.height = bh;
    }

    const dctx = caches.dofCanvas.getContext('2d');
    const bctx = caches.dofBlurCanvas.getContext('2d');
    if (dctx && bctx) {
      dctx.setTransform(scale1, 0, 0, scale1, 0, 0);
      dctx.clearRect(0, 0, width, height);
      drawLayer(dctx, 'back');

      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, bw, bh);
      bctx.imageSmoothingEnabled = true;
      bctx.imageSmoothingQuality = 'high';
      bctx.drawImage(caches.dofCanvas, 0, 0, bw, bh);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(width / 2 - parX * 0.7, height / 2 - parY * 0.7);
      ctx.scale(0.97, 0.97);
      ctx.translate(-width / 2, -height / 2);

      // Soft contact shadow reusing the downsampled layer (zero extra blur pass)
      ctx.globalAlpha = 0.12;
      ctx.drawImage(caches.dofBlurCanvas, 2 * u, 4 * u, width, height);

      // Soft DOF back layer
      ctx.globalAlpha = 0.85;
      ctx.drawImage(caches.dofCanvas, 0, 0, width, height);
      ctx.restore();
    } else {
      drawLayer(ctx, 'back');
    }
  } else {
    ctx.save();
    ctx.translate(-parX * 0.7, -parY * 0.7);
    drawLayer(ctx, 'back');
    ctx.restore();
  }

  // 4b. Ambient particles + extra wither-detached petals during bloomCycle/growWither
  const isWitheringMotion = config.motion === 'bloomCycle' || config.motion === 'growWither';
  const witherBurst = isWitheringMotion && phase > 0.68 && phase < 0.95 ? 0.25 : 0;
  const effectiveAmbient = Math.min(ambientCap / 60, (config.ambientAmount + witherBurst) * ambientScale);
  if ((config.ambient || witherBurst > 0) && effectiveAmbient > 0.01) {
    renderAmbientParticles(ctx, width, height, phase, seed, effectiveAmbient, palette);
  }

  // 4c. Subtle moving light highlight for Natural / Celestial / Sunrise
  if (style === 'natural' || style === 'celestial' || config.motion === 'sunrise') {
    const rayX = width * (0.5 + 0.35 * Math.cos(phase * Math.PI * 2));
    const rayY = height * (0.28 + 0.12 * Math.sin(phase * Math.PI * 2));
    const rayR = Math.max(width, height) * 0.55;
    ctx.save();
    const rayGrad = ctx.createRadialGradient(rayX, rayY, 0, rayX, rayY, rayR);
    rayGrad.addColorStop(0, palette.primary + '14');
    rayGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rayGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 5. Typography (cached offscreen or per-glyph sprite when Letter Float is enabled)
  if (config.letterFloat) {
    const spriteBaseKey = `${fontFamily}|${layout.fontWeight}|${layout.fontSize.toFixed(1)}|${palette.text}`;
    if (caches.glyphSpriteKey !== spriteBaseKey) {
      caches.glyphSpriteCache.clear();
      caches.glyphSpriteKey = spriteBaseKey;
    }
    const pad = Math.ceil(layout.fontSize * 0.25);
    const maxOffset = layout.fontSize * 0.015;
    for (const ch of layout.chars) {
      let sprite = caches.glyphSpriteCache.get(ch.char);
      if (!sprite) {
        const sc = document.createElement('canvas');
        const sw = Math.max(4, Math.ceil(ch.width + pad * 2));
        const sh = Math.max(4, Math.ceil(layout.fontSize * 1.3 + pad * 2));
        sc.width = sw;
        sc.height = sh;
        const sctx = sc.getContext('2d');
        if (sctx) {
          sctx.fillStyle = palette.text;
          sctx.font = `${layout.fontWeight} ${layout.fontSize}px ${fontFamily}`;
          sctx.fillText(ch.char, pad, layout.fontSize * 0.95 + pad);
        }
        sprite = { canvas: sc, pad, w: sw, h: sh };
        caches.glyphSpriteCache.set(ch.char, sprite);
      }
      const nx = loopNoise(ch.index * 0.7, 0.3, phase, seed + 801);
      const ny = loopNoise(ch.index * 0.7, 1.9, phase, seed + 802);
      const rot = loopNoise(ch.index * 0.7, 3.1, phase, seed + 803) * 0.025;
      ctx.save();
      ctx.translate(ch.x + ch.width / 2 + nx * maxOffset, ch.y - layout.fontSize * 0.4 + ny * maxOffset);
      ctx.rotate(rot);
      ctx.drawImage(
        sprite.canvas,
        -ch.width / 2 - sprite.pad,
        -layout.fontSize * 0.55 - sprite.pad,
        sprite.w,
        sprite.h
      );
      ctx.restore();
    }
  } else {
    const nextTextKey = `${config.text}|${fontFamily}|${layout.fontWeight}|${textAlign}|${palette.text}|${textScale.toFixed(2)}|${wInt}x${hInt}|${fontReadyKey ?? ''}`;
    if (caches.textCacheKey !== nextTextKey) {
      caches.textCacheCanvas.width = wInt;
      caches.textCacheCanvas.height = hInt;
      const tctx = caches.textCacheCanvas.getContext('2d');
      if (tctx) {
        tctx.clearRect(0, 0, wInt, hInt);
        tctx.fillStyle = palette.text;
        tctx.font = `${layout.fontWeight} ${layout.fontSize}px ${fontFamily}`;
        for (const line of layout.lines) {
          tctx.fillText(line.text, line.x, line.y);
        }
        caches.textCacheKey = nextTextKey;
      }
    }
    ctx.drawImage(caches.textCacheCanvas, 0, 0, width, height);
  }

  // Optional blinking cursor & empty prompt in Type mode
  if (showCursor) {
    const isEmpty = config.text.length === 0;
    const lastLine = layout.lines[layout.lines.length - 1];
    const cursorX = isEmpty
      ? width / 2
      : lastLine
      ? lastLine.x + lastLine.width + Math.max(4, layout.fontSize * 0.03)
      : width / 2;
    const cursorY = isEmpty
      ? height / 2 - layout.fontSize * 0.42
      : lastLine
      ? lastLine.y - layout.fontSize * 0.78
      : height / 2 - layout.fontSize * 0.42;
    const cursorH = layout.fontSize * 0.85;

    if (cursorBlinkOn) {
      ctx.save();
      ctx.fillStyle = palette.primary;
      ctx.fillRect(cursorX, cursorY, Math.max(2.5, layout.fontSize * 0.022), cursorH);
      ctx.restore();
    }

    if (isEmpty) {
      ctx.save();
      ctx.fillStyle = palette.text;
      ctx.globalAlpha = 0.36;
      ctx.font = `500 ${Math.max(14, Math.round(16 * u))}px "DM Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('type to grow...', width / 2, height / 2 + cursorH * 0.75);
      ctx.restore();
    }
  }

  // 6. Front Layer (weaving over letters with subtle opposite parallax <= 1.5% of width)
  ctx.save();
  ctx.translate(parX, parY);
  drawLayer(ctx, 'front');
  ctx.restore();

  // 6b. Neon filter-free 2-pass glow (0.5x -> 0.2x downsample + additive upscale)
  if (style === 'neon' && width > 0 && height > 0) {
    const gw = Math.max(1, Math.round(width * 0.5));
    const gh = Math.max(1, Math.round(height * 0.5));
    if (caches.neonCanvas.width !== gw || caches.neonCanvas.height !== gh) {
      caches.neonCanvas.width = gw;
      caches.neonCanvas.height = gh;
    }
    const bw = Math.max(1, Math.round(width * 0.2));
    const bh = Math.max(1, Math.round(height * 0.2));
    if (caches.neonBlurCanvas.width !== bw || caches.neonBlurCanvas.height !== bh) {
      caches.neonBlurCanvas.width = bw;
      caches.neonBlurCanvas.height = bh;
    }

    const gctx = caches.neonCanvas.getContext('2d');
    const nbctx = caches.neonBlurCanvas.getContext('2d');
    if (gctx && nbctx) {
      gctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      gctx.clearRect(0, 0, width, height);
      drawLayer(gctx, 'front');

      nbctx.setTransform(1, 0, 0, 1, 0, 0);
      nbctx.clearRect(0, 0, bw, bh);
      nbctx.imageSmoothingEnabled = true;
      nbctx.imageSmoothingQuality = 'high';
      nbctx.drawImage(caches.neonCanvas, 0, 0, bw, bh);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.52;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(caches.neonBlurCanvas, 0, 0, width, height);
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

  const effGrain = grain * grainScale;
  const ditherFloor = config.bgGradient?.enabled || vignette > 0.01 ? 0.035 : 0;
  const finalGrainAlpha = Math.max(effGrain * 0.08, ditherFloor);
  if (finalGrainAlpha > 0.005) {
    ctx.save();
    const tiles = getGrainTiles();
    // Periodic animated film grain (cycles 4 pre-generated tiles cleanly across phase)
    const tile = tiles[Math.floor(((phase % 1) + 1) % 1 * 4) % 4];
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern) {
      if (typeof DOMMatrix !== 'undefined' && typeof pattern.setTransform === 'function') {
        const shiftX = Math.round(Math.sin(phase * Math.PI * 2) * 16) * u;
        const shiftY = Math.round(Math.cos(phase * Math.PI * 2) * 16) * u;
        pattern.setTransform(new DOMMatrix().translate(shiftX, shiftY).scale(u, u));
      }
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = finalGrainAlpha;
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
