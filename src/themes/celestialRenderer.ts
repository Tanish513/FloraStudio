import { ThemeRenderContext } from './naturalRenderer';
import { mulberry32 } from '../engine/prng';

function drawStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  points: number,
  color: string,
  rot: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : r * 0.28;
    const a = (i / (points * 2)) * Math.PI * 2;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderCelestialTheme(rc: ThemeRenderContext) {
  const { ctx, width, height, u, fontSize, anchors, palette, seed, motifScale, motion, charAges, layer } = rc;
  const prng = mulberry32(seed + 606);
  const maxCharIndex = anchors.reduce((m, a) => Math.max(m, a.charIndex), 1);
  const fontU = fontSize / 160;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const itemSeed = prng();
    const angle = Math.atan2(a.ny, a.nx) + (prng() - 0.5) * 1.0;
    const dist = (18 + prng() * 46) * fontU * motifScale;
    const size = (6 + prng() * 12) * fontU * motifScale;
    const isMoon = prng() > 0.78;

    if (a.layer !== layer) continue;

    const age = charAges?.get(a.charIndex);
    const growth = motion.getGrowth(a.charIndex / Math.max(1, maxCharIndex), itemSeed, age);
    if (growth <= 0.02) continue;

    const wind = motion.getWindOffset(a.x / width, a.y / height);
    const ex = a.x + Math.cos(angle) * dist * growth + wind.dx;
    const ey = a.y + Math.sin(angle) * dist * growth + wind.dy;

    // Fine constellation line
    ctx.save();
    ctx.strokeStyle = palette.secondary;
    ctx.globalAlpha = 0.45 * growth;
    ctx.lineWidth = Math.max(0.7 * u, fontSize * 0.008 * motifScale);
    ctx.setLineDash([3 * u, 4 * u]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.restore();

    if (isMoon) {
      // Crescent moon
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(angle + motion.swayX);
      ctx.fillStyle = palette.primary;
      ctx.beginPath();
      ctx.arc(0, 0, size * growth, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.bg;
      ctx.beginPath();
      ctx.arc(size * 0.36 * growth, -size * 0.16 * growth, size * 0.84 * growth, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const twinkle = 0.75 + 0.25 * Math.sin(motion.phase * Math.PI * 4 + itemSeed * 12);
      drawStar(ctx, ex, ey, size * growth * twinkle, 4, palette.primary, itemSeed * Math.PI + motion.swayX);
    }
  }

  if (layer === 'front' && motion.visitorVisible) {
    drawStar(
      ctx,
      motion.visitorX * width,
      motion.visitorY * height,
      16 * u * motifScale,
      8,
      palette.primary,
      motion.phase * Math.PI * 2
    );
  }
}
