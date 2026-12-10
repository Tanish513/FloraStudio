import { MotionPresetId } from '../types';
import { clamp, lerp, loopNoise, smoothstep } from './prng';

export interface MotionPointerInput {
  x: number;
  y: number;
  active: boolean;
  weight?: number;
}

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
  pointer?: MotionPointerInput,
  u = 1.08,
  introProgress = 1
): MotionFrame {
  const tau = Math.PI * 2;
  const sin1 = Math.sin(phase * tau);
  const cos1 = Math.cos(phase * tau);
  const amp = preset === 'calm' ? intensity * 0.35 : intensity;

  const baseSwayX = sin1 * 0.05 * Math.max(0.2, amp);
  const baseSwayY = cos1 * 0.035 * Math.max(0.2, amp);

  const pWeight = pointer?.active ? (pointer.weight ?? 1) : 0;
  const loopLightX = Math.cos(phase * tau) * 0.7;
  const loopLightY = Math.sin(phase * tau) * 0.45 - 0.2;
  const lightX = pointer ? lerp(loopLightX, pointer.x - 0.5, pWeight) : loopLightX;
  const lightY = pointer ? lerp(loopLightY, pointer.y - 0.5, pWeight) : loopLightY;

  const visitorVisible = preset === 'visitor';
  const visitorX = 0.5 + 0.36 * Math.sin(phase * tau);
  const visitorY = 0.48 + 0.18 * Math.sin(phase * tau * 2);

  const getGrowth = (normIndex: number, itemSeed: number, interactiveAge?: number): number => {
    let base = 1;
    if (isInteractiveTypeMode && interactiveAge !== undefined) {
      base = smoothstep(0, 0.75, interactiveAge);
    } else {
      switch (preset) {
        case 'calm': {
          const mod = 0.04 * intensity;
          base = 1 - mod + mod * Math.sin(phase * tau + itemSeed * tau);
          break;
        }
        case 'breathe': {
          const mod = 0.12 * intensity;
          base = 1 - mod + mod * Math.sin(phase * tau + itemSeed * tau);
          break;
        }
        case 'growWither': {
          const stagger = normIndex * 0.15;
          const p = (phase - stagger + 1) % 1;
          if (p < 0.42) base = smoothstep(0.02, 0.42, p);
          else if (p < 0.58) base = 1;
          else if (p < 0.94) base = 1 - smoothstep(0.58, 0.94, p);
          else base = 0;
          break;
        }
        case 'typed': {
          const revealEnd = 0.7;
          if (phase < revealEnd) {
            const local = (phase / revealEnd - normIndex * 0.85) / 0.18;
            base = clamp(smoothstep(0, 1, local), 0, 1);
          } else {
            base = 1 - smoothstep(0.78, 0.96, phase);
          }
          break;
        }
        case 'gust': {
          const mod = 0.11 * intensity;
          base = 1 - mod + mod * Math.sin(phase * tau + normIndex * 3);
          break;
        }
        case 'reach': {
          const mod = 0.14 * intensity;
          base = 1 - mod + mod * Math.sin(phase * tau + itemSeed * 4);
          break;
        }
        case 'scatter': {
          const localPhase = (phase + itemSeed) % 1;
          base = Math.sin(localPhase * Math.PI);
          break;
        }
        case 'visitor': {
          const mod = 0.1 * intensity;
          base = 1 - mod + mod * Math.sin(phase * tau + itemSeed * tau);
          break;
        }
      }
    }

    if (introProgress < 1) {
      const introWindow = smoothstep(normIndex * 0.45, Math.min(1, normIndex * 0.45 + 0.55), introProgress);
      return base * introWindow;
    }
    return base;
  };

  const getWindOffset = (normX: number, normY: number, phaseOffset = 0): { dx: number; dy: number } => {
    const p = ((phase + phaseOffset) % 1 + 1) % 1;
    const n1x = loopNoise(normX * 2.0, normY * 2.0, p, seed + 11);
    const n2x = loopNoise(normX * 0.8, normY * 0.8, p, seed + 23);
    const n1y = loopNoise(normX * 2.0 + 4.3, normY * 2.0 + 1.7, p, seed + 37);
    const n2y = loopNoise(normX * 0.8 + 2.1, normY * 0.8 + 5.9, p, seed + 53);

    const noiseDx = (n1x * 0.65 + n2x * 0.35) * 7.0 * u * amp;
    const noiseDy = (n1y * 0.65 + n2y * 0.35) * 5.5 * u * amp;

    if (preset === 'gust') {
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
      const baseLx = Math.cos(p * tau) * 0.7;
      const baseLy = Math.sin(p * tau) * 0.45 - 0.2;
      const lx = pointer ? lerp(baseLx, pointer.x - 0.5, pWeight) : baseLx;
      const ly = pointer ? lerp(baseLy, pointer.y - 0.5, pWeight) : baseLy;
      const dx = (lx - (normX - 0.5)) * 22 * u * Math.max(0.25, intensity) + noiseDx * 0.6;
      const dy = (ly - (normY - 0.5)) * 22 * u * Math.max(0.25, intensity) + noiseDy * 0.6;
      return { dx, dy };
    }
    let dx = noiseDx;
    let dy = noiseDy;
    if (pointer && pWeight > 0.005) {
      const pdx = normX - pointer.x;
      const pdy = normY - pointer.y;
      const dist = Math.hypot(pdx, pdy);
      if (dist < 0.25 && dist > 1e-4) {
        const push = (1 - dist / 0.25) * 24 * u * pWeight;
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

export function blendMotionFrames(a: MotionFrame, b: MotionFrame, weight: number): MotionFrame {
  const w = smoothstep(0, 1, weight);
  if (w <= 0.001) return a;
  if (w >= 0.999) return b;
  return {
    phase: b.phase,
    intensity: lerp(a.intensity, b.intensity, w),
    swayX: lerp(a.swayX, b.swayX, w),
    swayY: lerp(a.swayY, b.swayY, w),
    lightX: lerp(a.lightX, b.lightX, w),
    lightY: lerp(a.lightY, b.lightY, w),
    visitorX: lerp(a.visitorX, b.visitorX, w),
    visitorY: lerp(a.visitorY, b.visitorY, w),
    visitorVisible: w > 0.5 ? b.visitorVisible : a.visitorVisible,
    getGrowth: (normIndex, itemSeed, interactiveAge) =>
      lerp(a.getGrowth(normIndex, itemSeed, interactiveAge), b.getGrowth(normIndex, itemSeed, interactiveAge), w),
    getWindOffset: (normX, normY, phaseOffset) => {
      const wa = a.getWindOffset(normX, normY, phaseOffset);
      const wb = b.getWindOffset(normX, normY, phaseOffset);
      return { dx: lerp(wa.dx, wb.dx, w), dy: lerp(wa.dy, wb.dy, w) };
    },
  };
}
