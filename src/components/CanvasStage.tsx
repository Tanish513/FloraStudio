import React, { useEffect, useRef } from 'react';
import { ASPECT_RATIOS, MOTION_PRESETS } from '../constants/presets';
import { renderScene } from '../engine/gardenEngine';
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

  // Reset phase cleanly when motion preset changes
  useEffect(() => {
    phaseRef.current = 0;
  }, [config.motion]);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const preset = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];
    const effectiveDuration = Math.max(0.5, preset.durationSec / Math.max(0.25, config.speed));

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPaused) {
        phaseRef.current = (phaseRef.current + dt / effectiveDuration) % 1;
      }

      // Advance per-character growth ages in Type mode
      if (mode === 'type' && !isPaused) {
        for (const [idx, age] of charAgesRef.current.entries()) {
          if (age < 1.2) {
            charAgesRef.current.set(idx, age + dt);
          }
        }
      }

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let logicalW = container.clientWidth;
        let logicalH = container.clientHeight;

        if (mode === 'studio') {
          const ar = ASPECT_RATIOS.find((a) => a.id === config.aspectRatio) ?? ASPECT_RATIOS[0];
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
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const blinkOn = Math.floor(now / 530) % 2 === 0;

          renderScene(ctx, config, {
            width: logicalW,
            height: logicalH,
            phase: phaseRef.current,
            isInteractiveTypeMode: mode === 'type',
            charAges: charAgesRef.current,
            showCursor: mode === 'type',
            cursorBlinkOn: blinkOn,
            fontReadyKey,
          });
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [mode, config, charAgesRef, canvasRef, isPaused, fontReadyKey]);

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
    </div>
  );
};
