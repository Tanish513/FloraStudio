import React, { useEffect, useRef, useState } from 'react';
import { ASPECT_RATIOS, MOTION_PRESETS } from '../constants/presets';
import { renderScene } from '../engine/gardenEngine';
import { QualityGovernor } from '../engine/governor';
import { AppMode, RenderConfig } from '../types';

interface CanvasStageProps {
  mode: AppMode;
  config: RenderConfig;
  charAgesRef: React.MutableRefObject<Map<number, number>>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  isPaused?: boolean;
  fontReadyKey?: string;
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  mode,
  config,
  charAgesRef,
  canvasRef,
  isPaused = false,
  fontReadyKey = 'ready',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<number>(0);

  // Latest-state refs so the rAF loop is never recreated on config changes
  const configRef = useRef(config);
  const modeRef = useRef(mode);
  const pausedRef = useRef(isPaused);
  const fontKeyRef = useRef(fontReadyKey);

  configRef.current = config;
  modeRef.current = mode;
  pausedRef.current = isPaused;
  fontKeyRef.current = fontReadyKey;

  const [showPerfHud, setShowPerfHud] = useState(false);
  const [perfStats, setPerfStats] = useState({ ms: 0, anchors: 0 });

  // Reset phase cleanly when motion preset changes
  useEffect(() => {
    phaseRef.current = 0;
  }, [config.motion]);

  // Dev-only Alt+P shortcut for perf HUD
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'p') {
        setShowPerfHud((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastRender = 0;
    let lastFrameRenderMs = 4;
    let lastPointerActivity = performance.now();
    let frameSum = 0;
    let frameCount = 0;
    let lastAnchorCount = 0;
    const governor = new QualityGovernor();

    const onActivity = () => {
      lastPointerActivity = performance.now();
    };
    window.addEventListener('pointermove', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });

    const startLoop = () => {
      if (rafId || document.hidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(loop);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        lastTime = performance.now();
        startLoop();
      }
    };

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;

      const cfg = configRef.current;
      const curMode = modeRef.current;
      const paused = pausedRef.current;

      // Optional idle pause when pointer is idle AND preset is 'calm'
      if (
        cfg.idlePauseMinutes > 0 &&
        cfg.motion === 'calm' &&
        now - lastPointerActivity > cfg.idlePauseMinutes * 60_000
      ) {
        rafId = requestAnimationFrame(loop);
        return;
      }

      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const gov = governor.step(cfg.qualityMode || 'auto', lastFrameRenderMs, dt, cfg.maxFps || 60);
      const effectiveFps = Math.min(cfg.maxFps || 60, gov.maxFpsCap);
      const minInterval = 1000 / Math.max(15, effectiveFps);
      if (now - lastRender < minInterval - 1) {
        rafId = requestAnimationFrame(loop);
        return;
      }
      lastRender = now;

      const preset = MOTION_PRESETS.find((m) => m.id === cfg.motion) ?? MOTION_PRESETS[0];
      const effectiveDuration = Math.max(0.5, preset.durationSec / Math.max(0.25, cfg.speed));

      if (!paused) {
        phaseRef.current = (phaseRef.current + dt / effectiveDuration) % 1;
      }

      if (curMode === 'type' && !paused) {
        for (const [idx, age] of charAgesRef.current.entries()) {
          if (age < 1.2) {
            charAgesRef.current.set(idx, age + dt);
          }
        }
      }

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const dpr = Math.min(window.devicePixelRatio || 1, gov.dprCap);
        let logicalW = container.clientWidth;
        let logicalH = container.clientHeight;

        if (curMode === 'studio') {
          const ar = ASPECT_RATIOS.find((a) => a.id === cfg.aspectRatio) ?? ASPECT_RATIOS[0];
          const ratio = ar.width / ar.height;
          const pad = 48;
          const availW = Math.max(200, container.clientWidth - pad);
          const availH = Math.max(200, container.clientHeight - pad);

          if (availW / availH > ratio) {
            logicalH = availH;
            logicalW = availH * ratio;
          } else {
            logicalW = availW;
            logicalH = availW / ratio;
          }
        }

        const targetW = Math.max(1, Math.round(logicalW * dpr));
        const targetH = Math.max(1, Math.round(logicalH * dpr));

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        canvas.style.width = `${Math.round(logicalW)}px`;
        canvas.style.height = `${Math.round(logicalH)}px`;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const t0 = performance.now();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const blinkOn = Math.floor(now / 530) % 2 === 0;

          lastAnchorCount = renderScene(ctx, cfg, {
            width: logicalW,
            height: logicalH,
            phase: phaseRef.current,
            isInteractiveTypeMode: curMode === 'type',
            charAges: charAgesRef.current,
            showCursor: curMode === 'type',
            cursorBlinkOn: blinkOn,
            fontReadyKey: fontKeyRef.current,
            dofScale: gov.dofScale,
            ambientScale: gov.ambientScale,
            ambientCap: gov.ambientCap,
            grainScale: gov.grainScale,
          });

          lastFrameRenderMs = performance.now() - t0;
          frameSum += lastFrameRenderMs;
          frameCount++;
          if (frameCount >= 20) {
            setPerfStats({ ms: +(frameSum / frameCount).toFixed(2), anchors: lastAnchorCount });
            frameSum = 0;
            frameCount = 0;
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    startLoop();
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onActivity);
      window.removeEventListener('keydown', onActivity);
      stopLoop();
    };
  }, [charAgesRef, canvasRef]);

  return (
    <div
      ref={containerRef}
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: mode === 'studio' ? '#111216' : config.palette.bg,
        position: 'relative',
        overflow: 'hidden',
        cursor: mode === 'type' ? 'text' : 'default',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          display: 'block',
          borderRadius: mode === 'studio' ? '14px' : '0px',
          boxShadow: mode === 'studio' ? '0 24px 70px rgba(0, 0, 0, 0.55)' : 'none',
          border: mode === 'studio' ? '1px solid rgba(255,255,255,0.12)' : 'none',
        }}
      />
      {import.meta.env.DEV && showPerfHud && (
        <div
          className="mono"
          style={{
            position: 'absolute',
            top: 64,
            right: 20,
            background: 'rgba(0,0,0,0.75)',
            color: '#4ade80',
            padding: '5px 10px',
            borderRadius: '8px',
            fontSize: '11px',
            pointerEvents: 'none',
          }}
        >
          {perfStats.ms} ms/frame · {perfStats.anchors} anchors
        </div>
      )}
    </div>
  );
};
