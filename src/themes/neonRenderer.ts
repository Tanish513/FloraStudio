import { ThemeRenderContext } from './naturalRenderer';
import { mulberry32 } from '../engine/prng';

export function renderNeonTheme(rc: ThemeRenderContext) {
  const { ctx, width, height, fontSize, anchors, palette, seed, motifScale, motion, charAges, layer } = rc;
  const prng = mulberry32(seed + 303);
  const total = Math.max(1, anchors.length);

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const itemSeed = prng();
    const angle = Math.atan2(a.ny, a.nx) + (prng() - 0.5) * 1.1;
    const len = (28 + prng() * 52) * (fontSize / 160) * motifScale;
    const isStar = prng() > 0.5;

    if (a.layer !== layer) continue;

    const age = charAges?.get(a.charIndex);
    const growth = motion.getGrowth(i / total, itemSeed, age);
    if (growth <= 0.02) continue;

    const wind = motion.getWindOffset(a.x / width, a.y / height);
    const ex = a.x + Math.cos(angle) * len * growth + wind.dx;
    const ey = a.y + Math.sin(angle) * len * growth + wind.dy;

    ctx.save();
    ctx.strokeStyle = palette.secondary;
    ctx.shadowColor = palette.secondary;
    ctx.shadowBlur = 14 * motifScale;
    ctx.lineWidth = Math.max(1.8, fontSize * 0.015 * motifScale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Glowing node or 4-point star flare
    ctx.translate(ex, ey);
    ctx.fillStyle = palette.primary;
    ctx.shadowColor = palette.primary;
    ctx.shadowBlur = 18 * motifScale;

    if (isStar) {
      const s = 11 * (fontSize / 160) * motifScale * growth;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(0, 0, s, 0);
      ctx.quadraticCurveTo(0, 0, 0, s);
      ctx.quadraticCurveTo(0, 0, -s, 0);
      ctx.quadraticCurveTo(0, 0, 0, -s);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 4.5 * motifScale * growth, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  if (layer === 'front' && motion.visitorVisible) {
    const vx = motion.visitorX * width;
    const vy = motion.visitorY * height;
    ctx.save();
    ctx.fillStyle = palette.primary;
    ctx.shadowColor = palette.primary;
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(vx, vy, 8 * motifScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
