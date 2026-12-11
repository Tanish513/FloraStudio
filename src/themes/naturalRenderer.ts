import { GlyphAnchor, Palette } from '../types';
import { MotionFrame } from '../engine/motion';
import { adjustLightness, jitterHexColor } from '../engine/color';
import { clamp, easeInOutCubic, easeOutBack, loopNoise, mulberry32, smoothstep } from '../engine/prng';

export interface ThemeRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  u: number;
  fontSize: number;
  anchors: GlyphAnchor[];
  palette: Palette;
  seed: number;
  motifScale: number;
  colorVariation: number;
  motion: MotionFrame;
  charAges?: Map<number, number>;
  layer: 'back' | 'front';
}

interface Pt {
  x: number;
  y: number;
}

/** Evaluates a cubic Bezier at t in [0, 1] */
function cubicPoint(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

/** Evaluates tangent angle of a cubic Bezier at t in [0, 1] */
function cubicAngle(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): number {
  const u = 1 - t;
  const dx =
    3 * u * u * (p1.x - p0.x) +
    6 * u * t * (p2.x - p1.x) +
    3 * t * t * (p3.x - p2.x);
  const dy =
    3 * u * u * (p1.y - p0.y) +
    6 * u * t * (p2.y - p1.y) +
    3 * t * t * (p3.y - p2.y);
  return Math.atan2(dy, dx);
}

/** Draws a lush, Type-Garden-style layered rose that buds and unfurls smoothly */
function drawLayeredRose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  maxRadius: number,
  rotation: number,
  palette: Palette,
  petalColor: string,
  bloomProgress: number
) {
  if (bloomProgress <= 0.02 || maxRadius <= 1) return;

  // Stage 1 (0..0.35): tight bud; Stage 2 (0.35..1.0): unfurling full rose
  const unfurl = smoothstep(0.15, 1.0, bloomProgress);
  const r = maxRadius * (0.28 + 0.72 * unfurl);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);

  // Subtle radial gradient shading (lighter center -> petalColor edge)
  const grad = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r * 1.1);
  grad.addColorStop(0, adjustLightness(palette.primary, 10));
  grad.addColorStop(1, petalColor);
  ctx.fillStyle = grad;
  const outerPetals = 6;
  ctx.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const wave1 = Math.sin(a * outerPetals) * 0.14 * unfurl;
    const wave2 = Math.cos(a * (outerPetals - 1) + 0.8) * 0.07 * unfurl;
    const squash = 0.88 + 0.12 * Math.sin(a * 2 + 0.5);
    const rad = r * (1 + wave1 + wave2) * squash;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad * 0.86;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // Delicate background-colored petal line-art (spiral + cupped outer petal arcs)
  if (unfurl > 0.2) {
    ctx.strokeStyle = palette.bg;
    ctx.lineWidth = Math.max(0.7 * (r / 15), r * 0.068);
    ctx.lineCap = 'round';

    // Inner continuous rose spiral
    ctx.beginPath();
    const turns = 1.6 + 1.15 * unfurl;
    const steps = 44;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = t * Math.PI * 2 * turns;
      const sr = t * r * 0.56;
      const sx = Math.cos(angle) * sr;
      const sy = Math.sin(angle) * sr * 0.84;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    // Cupped outer petal arcs
    const arcCount = 4;
    for (let p = 0; p < arcCount; p++) {
      const a0 = (p / arcCount) * Math.PI * 2 + 0.35;
      const span = 0.85 * unfurl;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.74, r * 0.64, 0, a0, a0 + span);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawPointedLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  palette: Palette,
  leafColor: string,
  leafDarkColor: string,
  leafProgress: number
) {
  if (leafProgress <= 0.04 || length <= 2) return;
  const len = length * smoothstep(0, 1, leafProgress);
  const wid = len * 0.34;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Two-tone split along the center vein
  ctx.fillStyle = leafColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.28, -wid, len * 0.72, -wid * 0.75, len, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = leafDarkColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.28, wid, len * 0.72, wid * 0.75, len, 0);
  ctx.closePath();
  ctx.fill();

  // Crisp center vein cut in background color
  ctx.strokeStyle = palette.bg;
  ctx.lineWidth = Math.max(0.6 * (len / 14), len * 0.055);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(len * 0.12, 0);
  ctx.lineTo(len * 0.78, 0);
  ctx.stroke();

  ctx.restore();
}

function drawThorn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string
) {
  if (size <= 0.5) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-size * 0.32, 0);
  ctx.quadraticCurveTo(0, -size * 0.4, size * 0.15, -size);
  ctx.quadraticCurveTo(size * 0.25, -size * 0.3, size * 0.35, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawButterfly(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  phase: number,
  size: number,
  palette: Palette
) {
  const flap = 0.42 + 0.58 * Math.abs(Math.sin(phase * Math.PI * 24));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(phase * Math.PI * 4) * 0.25 - 0.3);

  ctx.fillStyle = palette.primary;
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.scale(dir * flap, 1);
    ctx.beginPath();
    ctx.ellipse(size * 0.48, -size * 0.22, size * 0.52, size * 0.36, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(size * 0.34, size * 0.25, size * 0.34, size * 0.24, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = palette.text;
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.09, size * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function renderNaturalTheme(rc: ThemeRenderContext) {
  const { ctx, width, height, u, fontSize, anchors, palette, seed, motifScale, colorVariation, motion, charAges, layer } = rc;
  const prng = mulberry32(seed + 101);
  const fontU = fontSize / 160;
  const baseVineLen = fontSize * 0.56 * motifScale;
  const maxCharIndex = anchors.reduce((m, a) => Math.max(m, a.charIndex), 1);

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const itemSeed = prng();
    const wrapSign = prng() > 0.5 ? 1 : -1;
    const isTangential = prng() > 0.65;
    const angleJitter = isTangential
      ? wrapSign * (0.85 + prng() * 0.5)
      : (prng() - 0.5) * 1.25;
    const curveSign1 = prng() > 0.5 ? 1 : -1;
    const curveAmp1 = (0.3 + prng() * 0.42) * curveSign1;
    const curveAmp2 = -(0.22 + prng() * 0.36) * curveSign1;
    const lenFactor = 0.55 + prng() * 0.72;
    const flowerRoll = prng();
    const isHeroFlower = flowerRoll > 0.80;
    const hasFlower = flowerRoll > 0.56;
    const hasSecondaryBud = prng() > 0.72;
    const hasTendril = prng() > 0.38;
    const flowerSize = (isHeroFlower ? 22 + prng() * 12 : 11 + prng() * 9) * fontU * motifScale;
    const leafSize = (11 + prng() * 10) * fontU * motifScale;

    if (a.layer !== layer) continue;

    const age = charAges?.get(a.charIndex);
    const charNorm = a.charIndex / Math.max(1, maxCharIndex);
    const growth = motion.getGrowth(charNorm, itemSeed, age);
    if (growth <= 0.01) continue;

    // Staged botanical growth with smooth easing:
    const stemP = easeInOutCubic(clamp(growth / 0.58, 0, 1));
    const leafP = easeInOutCubic(clamp((growth - 0.22) / 0.52, 0, 1));
    const bloomRaw = clamp((growth - 0.42) / 0.58, 0, 1);
    const bloomP = bloomRaw > 0 ? easeOutBack(bloomRaw) : 0;

    const wind = motion.getWindOffset(a.x / width, a.y / height, 0);
    const tipWind = motion.getWindOffset(a.x / width, a.y / height, -0.03);
    const pivotAngle = loopNoise((a.x / width) * 1.5, (a.y / height) * 1.5, motion.phase, seed + 77) * 0.11 * motion.intensity;

    const baseAngle = Math.atan2(a.ny, a.nx) + angleJitter + pivotAngle;
    const perpAngle = baseAngle + Math.PI / 2;
    const len = baseVineLen * lenFactor;

    // Graceful S-curve cubic Bezier control points
    const p0: Pt = { x: a.x, y: a.y };
    const p1: Pt = {
      x: a.x + Math.cos(baseAngle) * len * 0.35 + Math.cos(perpAngle) * len * curveAmp1 + wind.dx * 0.25,
      y: a.y + Math.sin(baseAngle) * len * 0.35 + Math.sin(perpAngle) * len * curveAmp1 + wind.dy * 0.25,
    };
    const p2: Pt = {
      x: a.x + Math.cos(baseAngle) * len * 0.72 + Math.cos(perpAngle) * len * curveAmp2 + wind.dx * 0.65,
      y: a.y + Math.sin(baseAngle) * len * 0.72 + Math.sin(perpAngle) * len * curveAmp2 + wind.dy * 0.65,
    };
    const p3: Pt = {
      x: a.x + Math.cos(baseAngle) * len + tipWind.dx,
      y: a.y + Math.sin(baseAngle) * len + tipWind.dy,
    };

    // Draw progressive tapered vine stem up to stemP using 3 quadratic/polyline segments (6x fewer stroke calls)
    const tipPt = cubicPoint(p0, p1, p2, p3, stemP);
    const tipAngle = cubicAngle(p0, p1, p2, p3, stemP);

    ctx.save();
    ctx.strokeStyle = palette.secondary;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const baseStroke = Math.max(0.9 * u, fontSize * 0.022 * motifScale);
    const segs = 3;
    const subSteps = 4;

    for (let s = 0; s < segs; s++) {
      const tStart = (s / segs) * stemP;
      const tEnd = ((s + 1) / segs) * stemP;
      ctx.lineWidth = baseStroke * (1 - tStart * 0.45);
      ctx.beginPath();
      const pStart = cubicPoint(p0, p1, p2, p3, tStart);
      ctx.moveTo(pStart.x, pStart.y);
      for (let k = 1; k <= subSteps; k++) {
        const tk = tStart + ((tEnd - tStart) * k) / subSteps;
        const ptk = cubicPoint(p0, p1, p2, p3, tk);
        ctx.lineTo(ptk.x, ptk.y);
      }
      ctx.stroke();
    }

    // Thorns along stem
    if (stemP > 0.35) {
      const thPt = cubicPoint(p0, p1, p2, p3, 0.32);
      const thAng = cubicAngle(p0, p1, p2, p3, 0.32);
      drawThorn(ctx, thPt.x, thPt.y, thAng + Math.PI * 0.5, 4.5 * fontU * motifScale * leafP, palette.secondary);
    }

    // Paired pointed leaves along stem
    const leafCol = jitterHexColor(palette.secondary, itemSeed, colorVariation);
    const leafDarkCol = adjustLightness(palette.secondary, -8);
    if (leafP > 0.05) {
      const lf1 = cubicPoint(p0, p1, p2, p3, 0.48);
      const ang1 = cubicAngle(p0, p1, p2, p3, 0.48);
      drawPointedLeaf(ctx, lf1.x, lf1.y, ang1 + 0.72, leafSize, palette, leafCol, leafDarkCol, leafP);
      drawPointedLeaf(ctx, lf1.x, lf1.y, ang1 - 0.78, leafSize * 0.85, palette, leafCol, leafDarkCol, leafP);

      if (hasSecondaryBud) {
        const lf2 = cubicPoint(p0, p1, p2, p3, 0.76);
        const ang2 = cubicAngle(p0, p1, p2, p3, 0.76);
        drawPointedLeaf(ctx, lf2.x, lf2.y, ang2 + 0.65, leafSize * 0.78, palette, leafCol, leafDarkCol, leafP);
      }
    }

    // Blooming rose or curling tendril at stem tip
    if (hasFlower && bloomP > 0.02) {
      const petalCol = jitterHexColor(palette.primary, itemSeed, colorVariation);
      drawLayeredRose(
        ctx,
        tipPt.x,
        tipPt.y,
        flowerSize,
        itemSeed * Math.PI * 2 + motion.swayX * 1.5,
        palette,
        petalCol,
        bloomP
      );
    } else if (hasTendril && stemP > 0.75) {
      const tendrilP = clamp((stemP - 0.75) / 0.25, 0, 1);
      ctx.strokeStyle = palette.secondary;
      ctx.lineWidth = Math.max(0.8 * u, fontSize * 0.012 * motifScale);
      ctx.beginPath();
      const curlR = 6.5 * fontU * motifScale * tendrilP;
      ctx.arc(
        tipPt.x + Math.cos(tipAngle) * curlR,
        tipPt.y + Math.sin(tipAngle) * curlR,
        curlR,
        tipAngle + Math.PI,
        tipAngle + Math.PI + Math.PI * 1.75 * tendrilP
      );
      ctx.stroke();
    }

    ctx.restore();
  }

  // Visitor butterfly on front layer
  if (layer === 'front' && motion.visitorVisible) {
    drawButterfly(
      ctx,
      motion.visitorX * width,
      motion.visitorY * height,
      motion.phase,
      fontSize * 0.14 * motifScale,
      palette
    );
  }
}
