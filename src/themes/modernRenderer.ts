import { ThemeRenderContext } from './naturalRenderer';
import { mulberry32 } from '../engine/prng';

export function renderModernTheme(rc: ThemeRenderContext) {
  const { ctx, width, height, u, fontSize, anchors, palette, seed, motifScale, colorVariation, motion, charAges, layer } = rc;
  const prng = mulberry32(seed + 202);
  const maxCharIndex = anchors.reduce((m, a) => Math.max(m, a.charIndex), 1);

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const itemSeed = prng();
    const shapeKind = Math.floor(prng() * 4); // 0: orb, 1: arc, 2: pill, 3: diamond/cross
    const dist = (18 + prng() * 54) * (fontSize / 160) * motifScale;
    const size = (8 + prng() * 22) * (fontSize / 160) * motifScale;
    const angle = Math.atan2(a.ny, a.nx) + (prng() - 0.5) * 0.9;

    if (a.layer !== layer) continue;

    const age = charAges?.get(a.charIndex);
    const growth = motion.getGrowth(a.charIndex / Math.max(1, maxCharIndex), itemSeed, age);
    if (growth <= 0.02) continue;

    const wind = motion.getWindOffset(a.x / width, a.y / height);
    const px = a.x + Math.cos(angle) * dist * growth + wind.dx;
    const py = a.y + Math.sin(angle) * dist * growth + wind.dy;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle + motion.swayX * 1.5);

    if (shapeKind === 0) {
      // Minimalist Orb + subtle ring
      ctx.fillStyle = itemSeed > 0.5 ? palette.primary : palette.secondary;
      ctx.globalAlpha = 0.88 * growth;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.55 * growth, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = palette.bg;
      ctx.lineWidth = Math.max(0.8 * u, size * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.3 * growth, 0, Math.PI * 1.3);
      ctx.stroke();
    } else if (shapeKind === 1) {
      // Architectural Kinetic Arc
      ctx.strokeStyle = palette.secondary;
      ctx.lineWidth = Math.max(1.1 * u, size * 0.16);
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.85 * growth;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.95 * growth, -0.8, 1.4);
      ctx.stroke();
    } else if (shapeKind === 2) {
      // Sleek Pill Capsule
      const w = size * 1.5 * growth;
      const h = size * 0.48 * growth;
      ctx.fillStyle = palette.primary;
      ctx.globalAlpha = 0.9 * growth;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      ctx.fill();
    } else {
      // Swiss Geometric Crosshair / Diamond
      const s = size * 0.55 * growth;
      ctx.strokeStyle = palette.primary;
      ctx.lineWidth = Math.max(1.0 * u, size * 0.12);
      ctx.globalAlpha = 0.9 * growth;
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.lineTo(s, 0);
      ctx.moveTo(0, -s);
      ctx.lineTo(0, s);
      ctx.stroke();
    }

    ctx.restore();
  }
  void colorVariation;

  // Modern floating light orb for 'visitor' preset
  if (layer === 'front' && motion.visitorVisible) {
    const vx = motion.visitorX * width;
    const vy = motion.visitorY * height;
    const r = fontSize * 0.11 * motifScale;
    ctx.save();
    const grad = ctx.createRadialGradient(vx, vy, 2 * u, vx, vy, r * 2.4);
    grad.addColorStop(0, palette.primary);
    grad.addColorStop(0.5, palette.secondary + '88');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(vx, vy, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
