import { QualityMode } from '../types';

export interface GovernorOutput {
  tier: number;
  dofScale: number;
  ambientScale: number;
  grainScale: number;
  dprCap: number;
  maxFpsCap: 30 | 60;
  ambientCap: number;
  emaMs: number;
}

const TIERS = [
  { dofScale: 0.5, ambientScale: 1.0, grainScale: 1.0, dprCap: 2.0 },
  { dofScale: 0.35, ambientScale: 1.0, grainScale: 1.0, dprCap: 2.0 },
  { dofScale: 0.3, ambientScale: 0.45, grainScale: 1.0, dprCap: 2.0 },
  { dofScale: 0.3, ambientScale: 0.45, grainScale: 0.0, dprCap: 2.0 },
  { dofScale: 0.3, ambientScale: 0.45, grainScale: 0.0, dprCap: 1.5 },
  { dofScale: 0.25, ambientScale: 0.3, grainScale: 0.0, dprCap: 1.0 },
];

/**
 * Adaptive quality governor with hysteresis (~1s down, ~5s up) and 0.5s smooth fading.
 */
export class QualityGovernor {
  private tier = 0;
  private emaMs = 4;
  private overBudgetSec = 0;
  private underBudgetSec = 0;
  private smoothAmbient = 1.0;
  private smoothGrain = 1.0;

  reset() {
    this.tier = 0;
    this.emaMs = 4;
    this.overBudgetSec = 0;
    this.underBudgetSec = 0;
    this.smoothAmbient = 1.0;
    this.smoothGrain = 1.0;
  }

  step(mode: QualityMode, frameMs: number, dtSec: number, targetFps: 30 | 60): GovernorOutput {
    const dt = Math.min(0.2, Math.max(0.001, dtSec));
    this.emaMs = this.emaMs * 0.85 + frameMs * 0.15;

    if (mode === 'battery') {
      return {
        tier: 3,
        dofScale: 0.35,
        ambientScale: 1.0,
        grainScale: 0.0,
        dprCap: 1.5,
        maxFpsCap: 30,
        ambientCap: 20,
        emaMs: this.emaMs,
      };
    }

    if (mode === 'high') {
      const fadeStep = Math.min(1, dt / 0.5);
      this.smoothAmbient += (1 - this.smoothAmbient) * fadeStep;
      this.smoothGrain += (1 - this.smoothGrain) * fadeStep;
      return {
        tier: 0,
        dofScale: 0.5,
        ambientScale: this.smoothAmbient,
        grainScale: this.smoothGrain,
        dprCap: 2.0,
        maxFpsCap: targetFps,
        ambientCap: 60,
        emaMs: this.emaMs,
      };
    }

    // Auto mode
    const budgetMs = 1000 / targetFps;
    if (this.emaMs > budgetMs * 0.7) {
      this.overBudgetSec += dt;
      this.underBudgetSec = 0;
      if (this.overBudgetSec >= 1.0 && this.tier < TIERS.length - 1) {
        this.tier++;
        this.overBudgetSec = 0;
      }
    } else if (this.emaMs < budgetMs * 0.45) {
      this.underBudgetSec += dt;
      this.overBudgetSec = 0;
      if (this.underBudgetSec >= 5.0 && this.tier > 0) {
        this.tier--;
        this.underBudgetSec = 0;
      }
    } else {
      this.overBudgetSec = Math.max(0, this.overBudgetSec - dt * 0.5);
      this.underBudgetSec = Math.max(0, this.underBudgetSec - dt * 0.5);
    }

    const tCfg = TIERS[this.tier];
    const fadeStep = Math.min(1, dt / 0.5);
    this.smoothAmbient += (tCfg.ambientScale - this.smoothAmbient) * fadeStep;
    this.smoothGrain += (tCfg.grainScale - this.smoothGrain) * fadeStep;

    return {
      tier: this.tier,
      dofScale: tCfg.dofScale,
      ambientScale: this.smoothAmbient,
      grainScale: this.smoothGrain,
      dprCap: tCfg.dprCap,
      maxFpsCap: targetFps,
      ambientCap: 60,
      emaMs: this.emaMs,
    };
  }
}
