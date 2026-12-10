import { CustomAsset } from '../types';
import { ThemeRenderContext } from './naturalRenderer';
import { renderModernTheme } from './modernRenderer';
import { mulberry32 } from '../engine/prng';

export function renderCustomTheme(
  rc: ThemeRenderContext,
  customMotifs: CustomAsset[]
) {
  const loadedMotifs = customMotifs.filter((m) => m.image && m.image.complete && m.image.naturalWidth > 0);
  if (loadedMotifs.length === 0) {
    // Graceful fallback if user selected Custom before uploading a motif
    renderModernTheme(rc);
    return;
  }

  const { ctx, width, height, u, fontSize, anchors, palette, seed, motifScale, motion, charAges, layer } = rc;
  const prng = mulberry32(seed + 404);
  const maxCharIndex = anchors.reduce((m, a) => Math.max(m, a.charIndex), 1);

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const itemSeed = prng();
    const angle = Math.atan2(a.ny, a.nx) + (prng() - 0.5) * 1.0;
    const dist = (16 + prng() * 48) * (fontSize / 160) * motifScale;
    const size = (28 + prng() * 30) * (fontSize / 160) * motifScale;
    const rotOffset = (prng() - 0.5) * 0.9;
    const motif = loadedMotifs[Math.floor(prng() * loadedMotifs.length)];

    if (a.layer !== layer || !motif.image) continue;

    const age = charAges?.get(a.charIndex);
    const growth = motion.getGrowth(a.charIndex / Math.max(1, maxCharIndex), itemSeed, age);
    if (growth <= 0.02) continue;

    const wind = motion.getWindOffset(a.x / width, a.y / height);
    const px = a.x + Math.cos(angle) * dist * growth + wind.dx;
    const py = a.y + Math.sin(angle) * dist * growth + wind.dy;

    const aspect = motif.image.naturalWidth / Math.max(1, motif.image.naturalHeight);
    const drawW = size * growth * (aspect >= 1 ? 1 : aspect);
    const drawH = size * growth * (aspect >= 1 ? 1 / aspect : 1);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rotOffset + motion.swayX * 2.2);
    ctx.globalAlpha = Math.min(1, growth * 1.1);
    ctx.drawImage(motif.image, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  if (layer === 'front' && motion.visitorVisible) {
    const motif = loadedMotifs[0];
    if (motif.image) {
      const size = fontSize * 0.2 * motifScale;
      ctx.save();
      ctx.translate(motion.visitorX * width, motion.visitorY * height);
      ctx.rotate(Math.sin(motion.phase * Math.PI * 2) * 0.2);
      ctx.drawImage(motif.image, -size / 2, -size / 2, size, size);
      ctx.restore();
    } else {
      ctx.fillStyle = palette.primary;
      ctx.beginPath();
      ctx.arc(motion.visitorX * width, motion.visitorY * height, 8 * u * motifScale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
