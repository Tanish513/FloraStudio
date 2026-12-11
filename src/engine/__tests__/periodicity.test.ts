import { describe, expect, it } from 'vitest';
import { MOTION_PRESETS, PALETTES } from '../../constants/presets';
import { evaluateMotion } from '../motion';
import { loopNoise } from '../prng';
import { sampleAmbientParticles } from '../ambient';
import { adjustLightnessHex, contrastRatio, lerpPaletteOklab, relativeLuminance } from '../color';
import { PointerSpring } from '../pointerSpring';

describe('Loop Periodicity & Contrast Acceptance Checks', () => {
  const eps = 1e-6;
  const phase0 = 0;
  const phaseEnd = 1 - eps;

  it('loopNoise is periodic at phase 0 and 1 - eps', () => {
    const coords = [
      [0.1, 0.2],
      [0.5, 0.5],
      [0.9, 0.85],
    ];
    for (const [x, y] of coords) {
      const v0 = loopNoise(x, y, phase0, 1337);
      const v1 = loopNoise(x, y, phaseEnd, 1337);
      expect(Math.abs(v0 - v1)).toBeLessThan(1e-3);
    }
  });

  it('all 8 motion presets have matching getGrowth and getWindOffset at phase 0 and 1 - eps', () => {
    const samples = [
      [0.0, 0.5],
      [0.25, 0.25],
      [0.5, 0.5],
      [0.85, 0.75],
      [1.0, 0.5],
    ];

    for (const preset of MOTION_PRESETS) {
      const m0 = evaluateMotion(preset.id, phase0, false, 0.8, 1337);
      const m1 = evaluateMotion(preset.id, phaseEnd, false, 0.8, 1337);

      for (const normIdx of [0, 0.3, 0.75, 1]) {
        const g0 = m0.getGrowth(normIdx, 0.42);
        const g1 = m1.getGrowth(normIdx, 0.42);
        expect(Math.abs(g0 - g1)).toBeLessThan(1e-3);
      }

      for (const [nx, ny] of samples) {
        const w0 = m0.getWindOffset(nx, ny);
        const w1 = m1.getWindOffset(nx, ny);
        expect(Math.abs(w0.dx - w1.dx)).toBeLessThan(1e-3);
        expect(Math.abs(w0.dy - w1.dy)).toBeLessThan(1e-3);
      }
    }
  });

  it('ambient particles wrap seamlessly between phase 0 and 1 - eps', () => {
    const p0 = sampleAmbientParticles(1920, 1080, phase0, 1337, 0.5);
    const p1 = sampleAmbientParticles(1920, 1080, phaseEnd, 1337, 0.5);
    expect(p0.length).toBe(p1.length);
    for (let i = 0; i < p0.length; i++) {
      // Allow wrap boundary jump across canvas edge (0 vs 1920 or 0 vs 1080)
      const dx = Math.min(Math.abs(p0[i].x - p1[i].x), 1920 - Math.abs(p0[i].x - p1[i].x));
      const dy = Math.min(Math.abs(p0[i].y - p1[i].y), 1080 - Math.abs(p0[i].y - p1[i].y));
      expect(dx).toBeLessThan(2);
      expect(dy).toBeLessThan(2);
    }
  });

  it('all 16 built-in palettes meet >= 4.5:1 text-to-background contrast', () => {
    for (const pal of PALETTES) {
      expect(contrastRatio(pal.text, pal.bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('PointerSpring prevents instant jump when pointer activates', () => {
    const spring = new PointerSpring();
    // Idle frame before pointer enters
    spring.step(1 / 60);
    const mBefore = evaluateMotion('breathe', 0.25, false, 0.7, 1337, spring.step(1 / 60), 1.08);
    const wBefore = mBefore.getWindOffset(0.35, 0.5);

    // Pointer suddenly enters near (0.35, 0.5)
    spring.setTarget(0.32, 0.5, true);
    const pFirst = spring.step(1 / 60);
    const mAfter = evaluateMotion('breathe', 0.25, false, 0.7, 1337, pFirst, 1.08);
    const wAfter = mAfter.getWindOffset(0.35, 0.5);

    const jumpPx = Math.hypot(wAfter.dx - wBefore.dx, wAfter.dy - wBefore.dy);
    expect(jumpPx).toBeLessThan(3.0); // was ~24px before spring smoothing
  });

  it('OKLab palette interpolation produces valid midpoints with no flash', () => {
    const mid = lerpPaletteOklab(PALETTES[0], PALETTES[1], 0.5);
    expect(mid.bg).toMatch(/^#[0-9a-f]{6}$/);
    expect(mid.primary).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('relativeLuminance distinguishes dark and light palettes for HUD contrast', () => {
    const darkIds = ['rose-noir', 'espresso', 'cobalt', 'velvet', 'matcha', 'tomato'];
    const lightIds = ['paper', 'butter', 'sage', 'sandstone'];

    for (const id of darkIds) {
      const pal = PALETTES.find((p) => p.id === id);
      expect(pal, `palette ${id} missing`).toBeDefined();
      expect(relativeLuminance(pal!.bg)).toBeLessThan(0.36);
    }

    for (const id of lightIds) {
      const pal = PALETTES.find((p) => p.id === id);
      expect(pal, `palette ${id} missing`).toBeDefined();
      expect(relativeLuminance(pal!.bg)).toBeGreaterThanOrEqual(0.36);
    }
  });

  it('adjustLightnessHex produces valid hex colors for gradient auto-stop', () => {
    for (const pal of PALETTES) {
      const lighter = adjustLightnessHex(pal.bg, 0.08);
      const darker = adjustLightnessHex(pal.bg, -0.08);
      expect(lighter).toMatch(/^#[0-9a-f]{6}$/);
      expect(darker).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
