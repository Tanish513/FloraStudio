import { clamp } from './prng';

export interface SmoothedPointer {
  x: number;
  y: number;
  weight: number; // 0..1 smooth influence weight
  active: boolean;
}

/**
 * Critically damped spring (~0.25s settle) for pointer coordinates and influence weight.
 * Prevents instant displacement jumps when pointer enters or leaves.
 */
export class PointerSpring {
  private x = 0.5;
  private y = 0.5;
  private vx = 0;
  private vy = 0;
  private targetX = 0.5;
  private targetY = 0.5;
  private weight = 0;
  private isInside = false;
  private idleSec = 0;

  setTarget(nx: number, ny: number, inside: boolean) {
    if (inside && !this.isInside && this.weight < 0.02) {
      // Snap initial coordinate silently while weight is ~0 so entry starts at pointer with zero jump
      this.x = nx;
      this.y = ny;
      this.vx = 0;
      this.vy = 0;
    }
    this.targetX = clamp(nx, 0, 1);
    this.targetY = clamp(ny, 0, 1);
    this.isInside = inside;
    if (inside) this.idleSec = 0;
  }

  step(dtSec: number): SmoothedPointer {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    if (this.isInside) {
      this.idleSec += dt;
    }

    const wantActive = this.isInside && this.idleSec < 2.0;
    const targetWeight = wantActive ? 1 : 0;
    // Ease weight smoothly over ~0.25s
    const rate = 1 / 0.25;
    this.weight = clamp(this.weight + (targetWeight - this.weight) * Math.min(1, dt * rate), 0, 1);

    // Critically damped spring: x'' = omega^2 (target - x) - 2*omega*x'
    const omega = 16; // ~0.25s settle time
    const ax = omega * omega * (this.targetX - this.x) - 2 * omega * this.vx;
    const ay = omega * omega * (this.targetY - this.y) - 2 * omega * this.vy;
    this.vx += ax * dt;
    this.vy += ay * dt;
    this.x = clamp(this.x + this.vx * dt, 0, 1);
    this.y = clamp(this.y + this.vy * dt, 0, 1);

    return {
      x: this.x,
      y: this.y,
      weight: this.weight,
      active: this.weight > 0.005,
    };
  }
}
