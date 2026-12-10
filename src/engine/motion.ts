import { MotionPresetId } from '../types';
import { clamp, smoothstep } from './prng';

export interface MotionFrame {
  /** Normalized loop phase in [0, 1) */
  phase: number;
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
  /** Per-element wind push */
  getWindOffset: (normX: number, normY: number) => { dx: number; dy: number };
}

export function evaluateMotion(
  preset: MotionPresetId,
  phase: number,
  isInteractiveTypeMode = false
): MotionFrame {
  const tau = Math.PI * 2;
  const sin1 = Math.sin(phase * tau);
  const cos1 = Math.cos(phase * tau);

  // Subtle ambient sway present in all modes
  const baseSwayX = sin1 * 0.04;
  const baseSwayY = cos1 * 0.03;

  const lightX = Math.cos(phase * tau) * 0.7;
  const lightY = Math.sin(phase * tau) * 0.45 - 0.2;

  // Visitor path (smooth figure-8 across the canvas)
  const visitorVisible = preset === 'visitor';
  const visitorX = 0.5 + 0.36 * Math.sin(phase * tau);
  const visitorY = 0.48 + 0.18 * Math.sin(phase * tau * 2);

  const getGrowth = (normIndex: number, itemSeed: number, interactiveAge?: number): number => {
    if (isInteractiveTypeMode && interactiveAge !== undefined) {
      // Newly typed characters grow smoothly over 0.75s
      return smoothstep(0, 0.75, interactiveAge);
    }

    switch (preset) {
      case 'breathe': {
        return 0.92 + 0.08 * Math.sin(phase * tau + itemSeed * tau);
      }
      case 'growWither': {
        // 0 -> 0.45 grow, 0.45 -> 0.55 hold, 0.55 -> 0.95 wither, 0.95 -> 1.0 pause
        const stagger = normIndex * 0.15;
        const p = (phase - stagger + 1) % 1;
        if (p < 0.42) return smoothstep(0.02, 0.42, p);
        if (p < 0.58) return 1;
        if (p < 0.94) return 1 - smoothstep(0.58, 0.94, p);
        return 0;
      }
      case 'typed': {
        // Sequential reveal left-to-right then reset
        const revealEnd = 0.7;
        if (phase < revealEnd) {
          const local = (phase / revealEnd - normIndex * 0.85) / 0.18;
          return clamp(smoothstep(0, 1, local), 0, 1);
        }
        // Quick fade out at end of loop
        return 1 - smoothstep(0.78, 0.96, phase);
      }
      case 'gust': {
        return 0.9 + 0.1 * Math.sin(phase * tau + normIndex * 3);
      }
      case 'reach': {
        return 0.88 + 0.12 * Math.sin(phase * tau + itemSeed * 4);
      }
      case 'scatter': {
        const localPhase = (phase + itemSeed) % 1;
        return Math.sin(localPhase * Math.PI);
      }
      case 'visitor': {
        return 0.94 + 0.06 * Math.sin(phase * tau + itemSeed * tau);
      }
    }
  };

  const getWindOffset = (normX: number, normY: number): { dx: number; dy: number } => {
    if (preset === 'gust') {
      // Sweeping wind wave from -0.5 to 1.5 so edge strength at phase 0 and 1 is ~0 and equal
      const waveCenter = phase * 2.0 - 0.5;
      const dist = normX - waveCenter;
      const gustStrength = Math.exp(-(dist * dist) / 0.045);
      return {
        dx: gustStrength * 38 + sin1 * 6,
        dy: -gustStrength * 14 + Math.cos(phase * tau + normY * 4) * 4,
      };
    }
    if (preset === 'reach') {
      const dx = (lightX - (normX - 0.5)) * 22;
      const dy = (lightY - (normY - 0.5)) * 22;
      return { dx, dy };
    }
    return {
      dx: Math.sin(phase * tau + normX * 3 + normY * 2) * 5,
      dy: Math.cos(phase * tau + normY * 3) * 4,
    };
  };

  return {
    phase,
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
