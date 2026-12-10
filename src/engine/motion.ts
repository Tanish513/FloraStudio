import { MotionPresetId } from '../types';
import { clamp, loopNoise, smoothstep } from './prng';

export interface MotionFrame {
  /** Normalized loop phase in [0, 1) */
  phase: number;
  /** Motion intensity 0..1 */
  intensity: number;
  /** Global sway angle in radians */
  swayX: number;
  swayY: number;
  /** Light target offset (-1 to 1) for 'reach' */
  lightX: number;
  lightY: number;
  /** Visitor normalized position [0..1] */
  visitorX: number;
  visitorY: number;
  visitorVisible: boolean;
  /** Per-element growth [0..1] given its normalized index and random phase */
  getGrowth: (normIndex: number, itemSeed: number, interactiveAge?: number) => number;
  /** Per-element wind push (supports phaseOffset for follow-through) */
  getWindOffset: (normX: number, normY: number, phaseOffset?: number) => { dx: number; dy: number };
}

export function evaluateMotion(
  preset: MotionPresetId,
  phase: number,
  isInteractiveTypeMode = false,
  intensity = 0.7,
  seed = 1337,
  pointer?: { x: number; y: number; active: boolean },
  u = 1.08
): MotionFrame {
  const tau = Math.PI * 2;
  const sin1 = Math.sin(phase * tau);
  const cos1 = Math.cos(phase * tau);
  const amp = preset === 'calm' ? intensity * 0.35 : intensity;

  const baseSwayX = sin1 * 0.05 * Math.max(0.2, amp);
  const baseSwayY = cos1 * 0.035 * Math.max(0.2, amp);

  const lightX = Math.cos(phase * tau) * 0.7;
  const lightY = Math.sin(phase * tau) * 0.45 - 0.2;

  const visitorVisible = preset === 'visitor';
  const visitorX = 0.5 + 0.36 * Math.sin(phase * tau);
  const visitorY = 0.48 + 0.18 * Math.sin(phase * tau * 2);

  const getGrowth = (normIndex: number, itemSeed: number, interactiveAge?: number): number => {
    if (isInteractiveTypeMode && interactiveAge !== undefined) {
      return smoothstep(0, 0.75, interactiveAge);
    }

    switch (preset) {
      case 'calm': {
        const mod = 0.04 * intensity;
        return 1 - mod + mod * Math.sin(phase * tau + itemSeed * tau);
      }
      case 'breathe': {
        const mod = 0.12 * intensity;
        return 1 - mod + mod * Math.sin(phase * tau + itemSeed * tau);
      }
      case 'growWither': {
        const stagger = normIndex * 0.15;
        const p = (phase - stagger + 1) % 1;
        if (p < 0.42) return smoothstep(0.02, 0.42, p);
        if (p < 0.58) return 1;
        if (p < 0.94) return 1 - smoothstep(0.58, 0.94, p);
        return 0;
      }
      case 'typed': {
        const revealEnd = 0.7;
        if (phase < revealEnd) {
          const local = (phase / revealEnd - normIndex * 0.85) / 0.18;
          return clamp(smoothstep(0, 1, local), 0, 1);
        }
        return 1 - smoothstep(0.78, 0.96, phase);
      }
      case 'gust': {
        const mod = 0.11 * intensity;
        return 1 - mod + mod * Math.sin(phase * tau + normIndex * 3);
      }
      case 'reach': {
        const mod = 0.14 * intensity;
        return 1 - mod + mod * Math.sin(phase * tau + itemSeed * 4);
      }
      case 'scatter': {
        const localPhase = (phase + itemSeed) % 1;
        return Math.sin(localPhase * Math.PI);
      }
      case 'visitor': {
        const mod = 0.1 * intensity;
        return 1 - mod + mod * Math.sin(phase * tau + itemSeed * tau);
      }
    }
  };

  const getWindOffset = (normX: number, normY: number, phaseOffset = 0): { dx: number; dy: number } => {
    const p = ((phase + phaseOffset) % 1 + 1) % 1;
    // Two-octave seamless periodic noise wind
    const n1x = loopNoise(normX * 2.0, normY * 2.0, p, seed + 11);
    const n2x = loopNoise(normX * 0.8, normY * 0.8, p, seed + 23);
    const n1y = loopNoise(normX * 2.0 + 4.3, normY * 2.0 + 1.7, p, seed + 37);
    const n2y = loopNoise(normX * 0.8 + 2.1, normY * 0.8 + 5.9, p, seed + 53);

    const noiseDx = (n1x * 0.65 + n2x * 0.35) * 7.0 * u * amp;
    const noiseDy = (n1y * 0.65 + n2y * 0.35) * 5.5 * u * amp;

    if (preset === 'gust') {
      // Sweeping wind wave from -0.5 to 1.5 with smooth edge envelope so phase 0 and 1 match identically
      const waveCenter = p * 2.0 - 0.5;
      const dist = normX - waveCenter;
      const envelope = smoothstep(0, 0.06, p) * (1 - smoothstep(0.94, 1.0, p));
      const gustStrength = Math.exp(-(dist * dist) / 0.045) * envelope;
      return {
        dx: gustStrength * 35 * u * Math.max(0.25, intensity) + noiseDx,
        dy: -gustStrength * 13 * u * Math.max(0.25, intensity) + noiseDy,
      };
    }
    if (preset === 'reach') {
      const lx = pointer?.active ? pointer.x - 0.5 : Math.cos(p * tau) * 0.7;
      const ly = pointer?.active ? pointer.y - 0.5 : Math.sin(p * tau) * 0.45 - 0.2;
      const dx = (lx - (normX - 0.5)) * 22 * u * Math.max(0.25, intensity) + noiseDx * 0.6;
      const dy = (ly - (normY - 0.5)) * 22 * u * Math.max(0.25, intensity) + noiseDy * 0.6;
      return { dx, dy };
    }
    let dx = noiseDx;
    let dy = noiseDy;
    if (pointer?.active) {
      const pdx = normX - pointer.x;
      const pdy = normY - pointer.y;
      const dist = Math.hypot(pdx, pdy);
      if (dist < 0.25 && dist > 1e-4) {
        const push = (1 - dist / 0.25) * 24 * u;
        dx += (pdx / dist) * push;
        dy += (pdy / dist) * push;
      }
    }
    return { dx, dy };
  };

  return {
    phase,
    intensity: amp,
    swayX: baseSwayX,
    swayY: baseSwayY,
    lightX,
    lightY,
    visitorX,
    visitorY,
    visitorVisible,
    getGrowth,
    getWindOffset,
  };
}
