import { PALETTES } from '../constants/presets';
import { MotionPresetId, Palette, RenderConfig } from '../types';
import { lerpColorOklab, lerpPaletteOklab } from './color';
import { renderScene, RenderOptions } from './gardenEngine';
import { smoothstep } from './prng';

export function getTimeOfDayPalette(hour: number): Palette {
  // Dawn (5..9): Blush/Paper, Day (9..17): Sage/Paper, Dusk (17..21): Velvet/Espresso, Night (21..5): Midnight/Rose Noir
  if (hour >= 5 && hour < 9) return PALETTES.find((p) => p.id === 'blush') ?? PALETTES[0];
  if (hour >= 9 && hour < 17) return PALETTES.find((p) => p.id === 'sage') ?? PALETTES[0];
  if (hour >= 17 && hour < 21) return PALETTES.find((p) => p.id === 'velvet') ?? PALETTES[2];
  return PALETTES.find((p) => p.id === 'midnight') ?? PALETTES[2];
}

function sceneKey(c: RenderConfig): string {
  return `${c.text}|${c.style}|${c.fontFamily}|${c.fontWeight}|${c.textAlign}|${c.seed}|${c.textScale.toFixed(2)}|${c.density.toFixed(2)}|${c.motifScale.toFixed(2)}|${c.growthBias.toFixed(2)}|${c.colorVariation.toFixed(2)}|${c.customMotifs.length}|${c.customBg?.id ?? ''}`;
}

function paletteKey(c: RenderConfig): string {
  return `${c.palette.bg}|${c.palette.primary}|${c.palette.secondary}|${c.palette.text}|${c.bgGradient.enabled}|${c.bgGradient.color2}|${c.bgGradient.angle}`;
}

/**
 * Manages smooth OKLab palette transitions, 600ms scene crossfades, 1s motion blends,
 * and the 2.5s intro grow-in animation for both Studio and Live Wallpaper.
 */
export class SceneTransitionController {
  private initialized = false;
  private introSec = 0;

  private prevSceneCfg: RenderConfig | null = null;
  private curSceneCfg: RenderConfig | null = null;
  private sceneFade = 1;

  private prevPal: Palette | null = null;
  private prevGradColor2 = '#1a1a2e';
  private palFade = 1;

  private prevMotion: MotionPresetId | null = null;
  private curMotion: MotionPresetId | null = null;
  private motionFade = 1;

  private offA: HTMLCanvasElement | null = null;
  private offB: HTMLCanvasElement | null = null;

  resetIntro(enabled: boolean) {
    this.introSec = enabled ? 0 : 10;
  }

  stepAndRender(
    ctx: CanvasRenderingContext2D,
    rawConfig: RenderConfig,
    dtSec: number,
    opts: Omit<RenderOptions, 'introProgress' | 'prevMotion'>
  ): number {
    const dt = Math.min(0.1, Math.max(0.001, dtSec));

    // Apply Time-of-Day palette if enabled
    const config: RenderConfig = rawConfig.sceneTimeOfDay
      ? { ...rawConfig, palette: getTimeOfDayPalette(new Date().getHours()) }
      : rawConfig;

    if (!this.initialized) {
      this.initialized = true;
      this.curSceneCfg = config;
      this.prevSceneCfg = config;
      this.curMotion = config.motion;
      this.prevMotion = config.motion;
      this.prevPal = config.palette;
      this.prevGradColor2 = config.bgGradient.color2;
      this.introSec = config.introEnabled ? 0 : 10;
    }

    // 1. Advance 2.5s Intro
    if (config.introEnabled && this.introSec < 2.5) {
      this.introSec = Math.min(2.5, this.introSec + dt);
    }
    const introProgress = config.introEnabled ? smoothstep(0, 2.5, this.introSec) : 1;

    // 2. Detect motion preset change -> 1.0s smooth blend
    if (this.curMotion !== config.motion) {
      this.prevMotion = this.curMotion;
      this.curMotion = config.motion;
      this.motionFade = 0;
    }
    if (this.motionFade < 1) {
      this.motionFade = Math.min(1, this.motionFade + dt / 1.0);
    }

    // 3. Detect palette change -> 600ms OKLab color interpolation (zero flash)
    if (this.curSceneCfg && paletteKey(this.curSceneCfg) !== paletteKey(config)) {
      this.prevPal = this.curSceneCfg.palette;
      this.prevGradColor2 = this.curSceneCfg.bgGradient.color2;
      this.palFade = 0;
    }
    if (this.palFade < 1) {
      this.palFade = Math.min(1, this.palFade + dt / 0.6);
    }

    const blendedPalette =
      this.palFade < 1 && this.prevPal
        ? lerpPaletteOklab(this.prevPal, config.palette, smoothstep(0, 1, this.palFade))
        : config.palette;

    const blendedGradColor2 =
      this.palFade < 1
        ? lerpColorOklab(this.prevGradColor2, config.bgGradient.color2, smoothstep(0, 1, this.palFade))
        : config.bgGradient.color2;

    const effectiveConfig: RenderConfig = {
      ...config,
      palette: blendedPalette,
      bgGradient: { ...config.bgGradient, color2: blendedGradColor2 },
    };

    // 4. Detect structural scene change (style/text/font/density/seed) -> 600ms crossfade
    if (this.curSceneCfg && sceneKey(this.curSceneCfg) !== sceneKey(config)) {
      this.prevSceneCfg = this.curSceneCfg;
      this.sceneFade = 0;
    }
    this.curSceneCfg = config;

    if (this.sceneFade < 1) {
      this.sceneFade = Math.min(1, this.sceneFade + dt / 0.6);
    }

    const prevMotionOpt =
      this.motionFade < 1 && this.prevMotion && this.prevMotion !== config.motion
        ? { preset: this.prevMotion, blend: this.motionFade }
        : undefined;

    if (this.sceneFade < 1 && this.prevSceneCfg && opts.width > 0 && opts.height > 0) {
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      const dprX = w / Math.max(1, opts.width);
      const dprY = h / Math.max(1, opts.height);

      if (!this.offA) this.offA = document.createElement('canvas');
      if (!this.offB) this.offB = document.createElement('canvas');
      if (this.offA.width !== w || this.offA.height !== h) {
        this.offA.width = w;
        this.offA.height = h;
        this.offB.width = w;
        this.offB.height = h;
      }

      const ctxA = this.offA.getContext('2d');
      const ctxB = this.offB.getContext('2d');
      if (ctxA && ctxB) {
        const prevEff: RenderConfig = {
          ...this.prevSceneCfg,
          palette: blendedPalette,
          bgGradient: { ...this.prevSceneCfg.bgGradient, color2: blendedGradColor2 },
        };
        const tCross = smoothstep(0, 1, this.sceneFade);
        ctxA.setTransform(dprX, 0, 0, dprY, 0, 0);
        renderScene(ctxA, prevEff, {
          ...opts,
          introProgress: 1 - tCross * 0.5,
          prevMotion: prevMotionOpt,
        });

        ctxB.setTransform(dprX, 0, 0, dprY, 0, 0);
        const anchors = renderScene(ctxB, effectiveConfig, {
          ...opts,
          introProgress: Math.min(introProgress, 0.2 + 0.8 * tCross),
          prevMotion: prevMotionOpt,
        });

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.drawImage(this.offA, 0, 0);
        ctx.globalAlpha = tCross;
        ctx.drawImage(this.offB, 0, 0);
        ctx.restore();
        return anchors;
      }
    }

    return renderScene(ctx, effectiveConfig, {
      ...opts,
      introProgress,
      prevMotion: prevMotionOpt,
    });
  }
}
