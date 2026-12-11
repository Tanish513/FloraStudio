import { ThemeRenderContext } from './naturalRenderer';
import { adjustLightness, jitterHexColor } from '../engine/color';
import { clamp, easeInOutCubic, easeOutBack, mulberry32, smoothstep } from '../engine/prng';

function drawSakuraBlossom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rotation: number,
  primary: string,
  bg: string,
  text: string,
  bloom: number
) {
  if (bloom <= 0.03 || radius <= 1) return;
  const r = radius * smoothstep(0.1, 1.0, bloom);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);

  // 5 notched cherry blossom petals with radial gradient shading
  const grad = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
  grad.addColorStop(0, adjustLightness(primary, 12));
  grad.addColorStop(1, primary);
  ctx.fillStyle = grad;
  for (let p = 0; p < 5; p++) {
    ctx.save();
    ctx.rotate((p / 5) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-r * 0.42, -r * 0.38, -r * 0.36, -r * 0.96, -r * 0.1, -r);
    ctx.lineTo(0, -r * 0.84); // characteristic sakura notch
    ctx.lineTo(r * 0.1, -r);
    ctx.bezierCurveTo(r * 0.36, -r * 0.96, r * 0.42, -r * 0.38, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Delicate center stamens (fade in smoothly instead of popping at 0.4)
  if (bloom > 0.35) {
    const stamenAlpha = smoothstep(0.35, 0.65, bloom);
    ctx.save();
    ctx.globalAlpha *= stamenAlpha;
    ctx.strokeStyle = bg;
    ctx.lineWidth = Math.max(0.5 * (r / 12), r * 0.06);
    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34);
      ctx.stroke();
    }
    ctx.fillStyle = text;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export function renderSakuraTheme(rc: ThemeRenderContext) {
  const { ctx, width, height, u, fontSize, anchors, palette, seed, motifScale, colorVariation, motion, charAges, layer } = rc;
  const prng = mulberry32(seed + 505);
  const maxCharIndex = anchors.reduce((m, a) => Math.max(m, a.charIndex), 1);
  const fontU = fontSize / 160;
  const baseLen = fontSize * 0.54 * motifScale;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const itemSeed = prng();
    const angle = Math.atan2(a.ny, a.nx) + (prng() - 0.5) * 1.2;
    const len = baseLen * (0.55 + prng() * 0.7);
    const blossomRoll = prng();
    const hasBlossom = blossomRoll > 0.36;
    const blossomR = (blossomRoll > 0.8 ? 16 + prng() * 9 : 8 + prng() * 7) * fontU * motifScale;

    if (a.layer !== layer) continue;

    const age = charAges?.get(a.charIndex);
    const growth = motion.getGrowth(a.charIndex / Math.max(1, maxCharIndex), itemSeed, age);
    if (growth <= 0.02) continue;

    const branchP = easeInOutCubic(clamp(growth / 0.55, 0, 1));
    const bloomRaw = clamp((growth - 0.35) / 0.65, 0, 1);
    const bloomP = bloomRaw > 0 ? easeOutBack(bloomRaw) : 0;

    const wind = motion.getWindOffset(a.x / width, a.y / height, -0.03);
    const ex = a.x + Math.cos(angle) * len * branchP + wind.dx;
    const ey = a.y + Math.sin(angle) * len * branchP + wind.dy;
    const mx = (a.x + ex) / 2 + Math.sin(angle) * 12 * fontU;
    const my = (a.y + ey) / 2 - Math.cos(angle) * 12 * fontU;

    // Slender twig
    ctx.save();
    ctx.strokeStyle = palette.secondary;
    ctx.lineWidth = Math.max(0.9 * u, fontSize * 0.016 * motifScale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();
    ctx.restore();

    if (hasBlossom && bloomP > 0.03) {
      drawSakuraBlossom(
        ctx,
        ex,
        ey,
        blossomR,
        itemSeed * Math.PI * 2 + motion.swayX * 2,
        jitterHexColor(palette.primary, itemSeed, colorVariation),
        palette.bg,
        palette.text,
        bloomP
      );
    }
  }

  // Drifting petal visitor
  if (layer === 'front' && motion.visitorVisible) {
    const vx = motion.visitorX * width;
    const vy = motion.visitorY * height;
    drawSakuraBlossom(ctx, vx, vy, 14 * u * motifScale, motion.phase * Math.PI * 4, palette.primary, palette.bg, palette.text, 1);
  }
}
