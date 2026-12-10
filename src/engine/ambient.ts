import { Palette } from '../types';
import { mulberry32 } from './prng';

export interface AmbientParticle {
  x: number;
  y: number;
  size: number;
  rot: number;
  kind: 'petal' | 'pollen';
}

/**
 * Generates deterministic, loop-seamless ambient particles at normalized phase in [0, 1).
 * Velocities are integer wrap cycles so position(0) === position(1).
 */
export function sampleAmbientParticles(
  width: number,
  height: number,
  phase: number,
  seed: number,
  amount: number
): AmbientParticle[] {
  const count = Math.min(60, Math.round(amount * 60));
  if (count <= 0) return [];

  const prng = mulberry32(seed + 909);
  const particles: AmbientParticle[] = [];
  const tau = Math.PI * 2;
  const u = height / 1000;

  for (let i = 0; i < count; i++) {
    const startX = prng();
    const startY = prng();
    // Integer wrap cycles ensure exact periodicity at phase 0 and 1
    const vxCycles = prng() > 0.5 ? 1 : -1;
    const vyCycles = prng() > 0.35 ? 1 : 2;
    const wobbleAmp = 0.015 + prng() * 0.02;
    const wobblePhase = prng() * tau;
    const kind: 'petal' | 'pollen' = prng() > 0.45 ? 'petal' : 'pollen';
    const size = (kind === 'petal' ? 4 + prng() * 5 : 1.6 + prng() * 2.4) * u;
    const baseRot = prng() * tau;

    const nx = (((startX + vxCycles * phase * 0.25 * 4 + Math.sin(phase * tau + wobblePhase) * wobbleAmp) % 1) + 1) % 1;
    const ny = (((startY + vyCycles * phase) % 1) + 1) % 1;

    particles.push({
      x: nx * width,
      y: ny * height,
      size,
      rot: baseRot + phase * tau * (kind === 'petal' ? 1 : 0),
      kind,
    });
  }

  return particles;
}

export function renderAmbientParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  phase: number,
  seed: number,
  amount: number,
  palette: Palette
) {
  const particles = sampleAmbientParticles(width, height, phase, seed, amount);
  if (particles.length === 0) return;

  // Batch pollen (circles) in a single path
  ctx.save();
  ctx.fillStyle = palette.text;
  ctx.globalAlpha = 0.32;
  ctx.beginPath();
  for (const p of particles) {
    if (p.kind !== 'pollen') continue;
    ctx.moveTo(p.x + p.size, p.y);
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
  }
  ctx.fill();

  // Batch petals
  ctx.fillStyle = palette.primary;
  ctx.globalAlpha = 0.42;
  ctx.beginPath();
  for (const p of particles) {
    if (p.kind !== 'petal') continue;
    ctx.moveTo(p.x, p.y);
    ctx.ellipse(p.x, p.y, p.size * 1.3, p.size * 0.65, p.rot, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}
