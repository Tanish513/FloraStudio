import { MOTION_PRESETS } from '../constants/presets';
import { ensureFontLoaded, getFontKey } from '../engine/fontLoader';
import { renderScene } from '../engine/gardenEngine';
import { QualityGovernor } from '../engine/governor';
import { clearAnchorCache } from '../engine/glyphAnchors';
import { PointerSpring } from '../engine/pointerSpring';
import { SceneTransitionController } from '../engine/transitions';
import { CustomAsset, RenderConfig } from '../types';

export interface SerializedWallpaperConfig extends Omit<RenderConfig, 'customMotifs' | 'customBg'> {
  customMotifs: string[];
  customBg: string | null;
}

declare global {
  interface Window {
    __FLORA_CONFIG__?: SerializedWallpaperConfig;
    __FLORA_WALLPAPER_API__?: {
      ready: boolean;
      pause: () => void;
      resume: () => void;
      renderPhase: (p: number) => void;
    };
    livelyPropertyListener?: (name: string, val: unknown) => void;
    wallpaperPropertyListener?: {
      applyUserProperties?: (props: Record<string, { value?: unknown }>) => void;
    };
  }
}

function hydrateAssets(raw: SerializedWallpaperConfig): RenderConfig {
  const customMotifs: CustomAsset[] = (raw.customMotifs || []).map((dataUrl, i) => {
    const img = new Image();
    img.src = dataUrl;
    return { id: `motif-${i}`, name: `motif-${i}`, dataUrl, kind: 'motif', image: img };
  });

  let customBg: CustomAsset | null = null;
  if (raw.customBg) {
    const img = new Image();
    img.src = raw.customBg;
    customBg = { id: 'custom-bg', name: 'background', dataUrl: raw.customBg, kind: 'background', image: img };
  }

  return {
    ...raw,
    customMotifs,
    customBg,
  };
}

async function boot() {
  const raw = window.__FLORA_CONFIG__;
  if (!raw) return;

  const config = hydrateAssets(raw);
  const canvas = document.getElementById('wallpaper') as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  await ensureFontLoaded(config.fontFamily, config.fontWeight);
  clearAnchorCache();
  const fontKey = getFontKey(config.fontFamily, config.fontWeight);

  const pointerSpring = new PointerSpring();
  let lastPointerMove = performance.now();
  if (config.interactive) {
    const onMove = (clientX: number, clientY: number) => {
      const nx = clientX / Math.max(1, window.innerWidth);
      const ny = clientY / Math.max(1, window.innerHeight);
      pointerSpring.setTarget(nx, ny, true);
      lastPointerMove = performance.now();
    };
    window.addEventListener('pointermove', (e) => onMove(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
    window.addEventListener('pointerleave', () => pointerSpring.setTarget(0.5, 0.5, false));
    window.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma !== null && e.beta !== null) {
        const nx = Math.max(0, Math.min(1, 0.5 + e.gamma / 90));
        const ny = Math.max(0, Math.min(1, 0.5 + (e.beta - 30) / 90));
        pointerSpring.setTarget(nx, ny, true);
        lastPointerMove = performance.now();
      }
    });
  }

  // Lively Wallpaper live property updates
  window.livelyPropertyListener = (name: string, val: unknown) => {
    if (name === 'speed' && typeof val === 'number') config.speed = Math.max(0.25, Math.min(2, val));
    if (name === 'intensity' && typeof val === 'number') config.intensity = Math.max(0, Math.min(1, val));
    if (name === 'ambientAmount' && typeof val === 'number') {
      config.ambientAmount = Math.max(0, Math.min(1, val));
      config.ambient = config.ambientAmount > 0;
    }
    if (name === 'sceneIntervalSec' && typeof val === 'number') {
      config.sceneIntervalSec = Math.max(5, Math.min(600, val));
    }
    if (name === 'sceneShuffle' && typeof val === 'boolean') {
      config.sceneShuffle = val;
    }
  };

  // Wallpaper Engine live property updates
  window.wallpaperPropertyListener = {
    applyUserProperties(props) {
      if (props.speed && typeof props.speed.value === 'number') {
        config.speed = Math.max(0.25, Math.min(2, props.speed.value));
      }
      if (props.intensity && typeof props.intensity.value === 'number') {
        config.intensity = Math.max(0, Math.min(1, props.intensity.value));
      }
      if (props.ambientamount && typeof props.ambientamount.value === 'number') {
        config.ambientAmount = Math.max(0, Math.min(1, props.ambientamount.value));
        config.ambient = config.ambientAmount > 0;
      }
      if (props.quality && typeof props.quality.value === 'string') {
        const q = props.quality.value;
        if (q === 'auto' || q === 'high' || q === 'battery') config.qualityMode = q;
      }
    },
  };

  let phase = 0;
  let rafId = 0;
  let frozen = false;
  let lastTime = performance.now();
  let lastRender = 0;
  let lastFrameMs = 4;
  let sceneElapsedSec = 0;
  let sceneIdx = 0;
  const governor = new QualityGovernor();
  const transitioner = new SceneTransitionController();

  const drawFrame = (now: number) => {
    rafId = 0;
    if (document.hidden || frozen) return;

    if (
      config.idlePauseMinutes > 0 &&
      config.motion === 'calm' &&
      now - lastPointerMove > config.idlePauseMinutes * 60_000
    ) {
      rafId = requestAnimationFrame(drawFrame);
      return;
    }

    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    const gov = governor.step(config.qualityMode || 'auto', lastFrameMs, dt, config.maxFps || 30);
    const maxFps = Math.min(config.maxFps || 30, gov.maxFpsCap);
    const minInterval = 1000 / maxFps;
    if (now - lastRender < minInterval - 1) {
      rafId = requestAnimationFrame(drawFrame);
      return;
    }
    lastRender = now;

    const preset = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];
    const effectiveDuration = Math.max(0.5, preset.durationSec / Math.max(0.25, config.speed || 1));
    phase = (phase + dt / effectiveDuration) % 1;

    let activeCfg: RenderConfig = config;
    if (config.scenesEnabled && config.scenes && config.scenes.length > 0) {
      sceneElapsedSec += dt;
      if (sceneElapsedSec >= Math.max(5, config.sceneIntervalSec || 30)) {
        sceneElapsedSec = 0;
        sceneIdx = config.sceneShuffle
          ? (sceneIdx + 1 + (Math.floor(now) % config.scenes.length)) % config.scenes.length
          : (sceneIdx + 1) % config.scenes.length;
      }
      const sc = config.scenes[sceneIdx % config.scenes.length];
      if (sc) {
        activeCfg = { ...config, text: sc.text, style: sc.style, palette: sc.palette, motion: sc.motion };
      }
    }

    const smoothedPointer = config.interactive ? pointerSpring.step(dt) : undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, gov.dprCap);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const t0 = performance.now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    transitioner.stepAndRender(ctx, activeCfg, dt, {
      width: w,
      height: h,
      phase,
      fontReadyKey: fontKey,
      pointer: smoothedPointer,
      dofScale: gov.dofScale,
      ambientScale: gov.ambientScale,
      ambientCap: gov.ambientCap,
      grainScale: gov.grainScale,
    });
    lastFrameMs = performance.now() - t0;

    rafId = requestAnimationFrame(drawFrame);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else {
      lastTime = performance.now();
      if (!rafId) rafId = requestAnimationFrame(drawFrame);
    }
  });

  // Render phase-0 frame cleanly on boot
  const renderPhaseImmediate = (p: number) => {
    const dpr0 = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr0));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr0));
    ctx.setTransform(dpr0, 0, 0, dpr0, 0, 0);
    renderScene(ctx, config, {
      width: window.innerWidth,
      height: window.innerHeight,
      phase: p,
      fontReadyKey: fontKey,
      introProgress: config.introEnabled ? 0 : 1,
    });
  };

  window.__FLORA_WALLPAPER_API__ = {
    ready: true,
    pause: () => {
      frozen = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    resume: () => {
      frozen = false;
      lastTime = performance.now();
      if (!rafId && !document.hidden) rafId = requestAnimationFrame(drawFrame);
    },
    renderPhase: (p: number) => renderPhaseImmediate(p),
  };

  renderPhaseImmediate(0);
  rafId = requestAnimationFrame(drawFrame);
}

boot();
