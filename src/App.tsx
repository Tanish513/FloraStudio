import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, RefreshCw, Sparkles, Upload } from 'lucide-react';
import { ASPECT_RATIOS, BUILT_IN_FONTS, MOTION_PRESETS, PALETTES } from './constants/presets';
import { CanvasStage } from './components/CanvasStage';
import { StudioSidebar } from './components/StudioSidebar';
import { renderScene, exportPngSnapshot } from './engine/gardenEngine';
import { ensureFontLoaded, getFontKey } from './engine/fontLoader';
import { SceneTransitionController } from './engine/transitions';
import { PointerSpring } from './engine/pointerSpring';
import { clearAnchorCache } from './engine/glyphAnchors';
import { exportLoopVideo, exportPngFramesZip } from './export/videoExporter';
import { exportApngLoop } from './export/apngExporter';
import { exportAnimatedGif, exportAnimatedWebp } from './export/gifWebpExporter';
import { buildLiveWallpaperHtml, exportLiveWallpaperBundle } from './export/wallpaperBundleExporter';
import {
  AppMode,
  AspectRatioId,
  CustomAsset,
  ExportQuality,
  FontOption,
  MotionPresetId,
  Palette,
  QualityMode,
  RenderConfig,
  SceneItem,
  TextAlign,
  ThemeStyleId,
} from './types';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.src = dataUrl;
  });
}

const CUSTOM_PALETTE_KEY = 'floratype_custom_palette_v1';
const SAVED_PRESET_KEY = 'floratype_saved_preset_v1';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function loadSavedCustomPalette(): Palette | null {
  try {
    const raw = localStorage.getItem(CUSTOM_PALETTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.bg && parsed.primary && parsed.secondary && parsed.text) return parsed;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function App() {
  const [mode, setMode] = useState<AppMode>('type');
  const [fonts, setFonts] = useState<FontOption[]>(BUILT_IN_FONTS);
  const reducedMotionOnMount = useRef(prefersReducedMotion()).current;
  const [reducedMotionNotice, setReducedMotionNotice] = useState(reducedMotionOnMount);
  const [config, setConfig] = useState<RenderConfig>(() => ({
    text: 'bloom',
    style: 'natural',
    motion: reducedMotionOnMount ? 'calm' : 'breathe',
    speed: reducedMotionOnMount ? 0.6 : 1.0,
    intensity: reducedMotionOnMount ? 0.35 : 0.7,
    ambient: true,
    ambientAmount: 0.35,
    colorVariation: 0.5,
    depth: true,
    grain: 0.2,
    vignette: 0.25,
    maxFps: 60,
    qualityMode: 'auto',
    idlePauseMinutes: 0,
    introEnabled: false,
    letterFloat: false,
    interactive: true,
    scenesEnabled: false,
    sceneIntervalSec: 30,
    sceneShuffle: false,
    sceneTimeOfDay: false,
    scenes: [],
    bgGradient: { enabled: false, color2: '#1a1a2e', angle: 135 },
    palette: loadSavedCustomPalette() ?? PALETTES[0],
    fontFamily: BUILT_IN_FONTS[0].family,
    fontWeight: BUILT_IN_FONTS[0].weight,
    textAlign: 'center',
    seed: 1337,
    textScale: 1.0,
    density: 1.0,
    motifScale: 1.0,
    growthBias: 0.6,
    aspectRatio: '16:9',
    customMotifs: [],
    customBg: null,
    customBgOpacity: 0.35,
  }));

  const [exportStatus, setExportStatus] = useState({ active: false, pct: 0, label: '' });
  const [exportNote, setExportNote] = useState('');
  const [exportQuality, setExportQuality] = useState<ExportQuality>('high');
  const [exportSupersample, setExportSupersample] = useState<1 | 2>(2);
  const [exportLoops, setExportLoops] = useState<1 | 2 | 3>(1);
  const [exportFps, setExportFps] = useState<30 | 60>(30);
  const [isPaused, setIsPaused] = useState(false);
  const [fontsReady, setFontsReady] = useState<Record<string, boolean>>({});
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const charAgesRef = useRef<Map<number, number>>(new Map());

  const activeFontKey = getFontKey(config.fontFamily, config.fontWeight);
  const isCurrentFontReady = Boolean(fontsReady[activeFontKey]);

  // Expose deterministic test/benchmark helper for Playwright acceptance checks
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__FLORA_TEST_API__ = {
      renderScene,
      SceneTransitionController,
      PointerSpring,
      buildLiveWallpaperHtml,
      getConfig: () => config,
      setConfig: (patch: Partial<RenderConfig>) => setConfig((c) => ({ ...c, ...patch })),
    };
  }, [config]);

  useEffect(() => {
    let cancelled = false;
    const key = getFontKey(config.fontFamily, config.fontWeight);
    if (fontsReady[key]) return;
    ensureFontLoaded(config.fontFamily, config.fontWeight).then(() => {
      if (cancelled) return;
      clearAnchorCache();
      setFontsReady((prev) => ({ ...prev, [key]: true }));
    });
    return () => {
      cancelled = true;
    };
  }, [config.fontFamily, config.fontWeight, fontsReady]);

  // Initialize ages for initial word
  // Expose deterministic test/benchmark helper for Playwright acceptance checks
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__FLORA_TEST_API__ = {
      renderScene,
      SceneTransitionController,
      PointerSpring,
      buildLiveWallpaperHtml,
      getConfig: () => config,
      setConfig: (patch: Partial<RenderConfig>) => setConfig((c) => ({ ...c, ...patch })),
    };
  }, [config]);

  useEffect(() => {
    for (let i = 0; i < config.text.length; i++) {
      if (!charAgesRef.current.has(i)) charAgesRef.current.set(i, 1.2);
    }
  }, []);

  // Direct keyboard typing in Type mode
  // Expose deterministic test/benchmark helper for Playwright acceptance checks
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__FLORA_TEST_API__ = {
      renderScene,
      SceneTransitionController,
      PointerSpring,
      buildLiveWallpaperHtml,
      getConfig: () => config,
      setConfig: (patch: Partial<RenderConfig>) => setConfig((c) => ({ ...c, ...patch })),
    };
  }, [config]);

  useEffect(() => {
    if (mode !== 'type') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        charAgesRef.current.clear();
        setConfig((c) => ({ ...c, text: '' }));
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setConfig((c) => {
          const next = c.text.slice(0, -1);
          charAgesRef.current.delete(next.length);
          return { ...c, text: next };
        });
      } else if (e.key.length === 1) {
        e.preventDefault();
        setConfig((c) => {
          const idx = c.text.length;
          charAgesRef.current.set(idx, 0);
          return { ...c, text: c.text + e.key };
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode]);

  const handleUploadMotifs = useCallback(async (files: FileList) => {
    const added: CustomAsset[] = [];
    for (const file of Array.from(files)) {
      const dataUrl = await readFileAsDataUrl(file);
      const image = await loadImage(dataUrl);
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        dataUrl,
        kind: 'motif',
        image,
      });
    }
    setConfig((c) => ({
      ...c,
      style: 'custom',
      customMotifs: [...c.customMotifs, ...added],
    }));
  }, []);

  const handleUploadBackground = useCallback(async (file: File) => {
    const dataUrl = await readFileAsDataUrl(file);
    const image = await loadImage(dataUrl);
    setConfig((c) => ({
      ...c,
      customBg: {
        id: `bg-${Date.now()}`,
        name: file.name,
        dataUrl,
        kind: 'background',
        image,
      },
    }));
  }, []);

  const handleUploadFont = useCallback(async (file: File) => {
    const familyName = `CustomFont_${Date.now()}`;
    const dataUrl = await readFileAsDataUrl(file);
    const buffer = await file.arrayBuffer();
    const fontFace = new FontFace(familyName, buffer);
    await fontFace.load();
    document.fonts.add(fontFace);
    const newFont: FontOption = {
      id: familyName,
      name: file.name.replace(/\.[^/.]+$/, ''),
      family: `"${familyName}", sans-serif`,
      weight: 700,
      category: 'custom',
      dataUrl,
    };
    await ensureFontLoaded(newFont.family, newFont.weight);
    clearAnchorCache();
    setFontsReady((prev) => ({ ...prev, [getFontKey(newFont.family, newFont.weight)]: true }));
    setFonts((prev) => [...prev, newFont]);
    setConfig((c) => ({ ...c, fontFamily: newFont.family, fontWeight: 700 }));
  }, []);

  const runExport = async (fn: () => Promise<void>) => {
    try {
      setExportStatus({ active: true, pct: 5, label: 'Preparing...' });
      await fn();
    } catch (err) {
      console.error('Export failed:', err);
      alert('Export failed: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setTimeout(() => setExportStatus({ active: false, pct: 0, label: '' }), 900);
    }
  };

  const handleExportMp4 = (customW?: number, customH?: number, is4k = false) => {
    const ar = ASPECT_RATIOS.find((a) => a.id === config.aspectRatio) ?? ASPECT_RATIOS[0];
    const preset = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];
    const effDur = preset.durationSec / Math.max(0.25, config.speed);
    const w = customW ?? (is4k ? ar.hdWidth : ar.width);
    const h = customH ?? (is4k ? ar.hdHeight : ar.height);
    const ss: 1 | 2 = w <= 1440 ? exportSupersample : 1;
    runExport(async () => {
      const res = await exportLoopVideo(config, w, h, exportFps, effDur, exportLoops, exportQuality, ss, (pct, label) => {
        setExportStatus({ active: true, pct, label });
      });
      setExportNote(res.note);
    });
  };

  const handleExportPngZip = () => {
    const ar = ASPECT_RATIOS.find((a) => a.id === config.aspectRatio) ?? ASPECT_RATIOS[0];
    const preset = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];
    const effDur = preset.durationSec / Math.max(0.25, config.speed);
    runExport(async () => {
      await exportPngFramesZip(config, ar.width, ar.height, exportFps, effDur, (pct, label) => {
        setExportStatus({ active: true, pct, label });
      });
    });
  };

  const handleExportApng = () => {
    const ar = ASPECT_RATIOS.find((a) => a.id === config.aspectRatio) ?? ASPECT_RATIOS[0];
    const preset = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];
    const effDur = preset.durationSec / Math.max(0.25, config.speed);
    runExport(async () => {
      await exportApngLoop(config, Math.min(1080, ar.width), Math.min(1080, ar.height), exportFps, effDur, (pct, label) => {
        setExportStatus({ active: true, pct, label });
      });
    });
  };

  const handleExportWebp = () => {
    const ar = ASPECT_RATIOS.find((a) => a.id === config.aspectRatio) ?? ASPECT_RATIOS[0];
    const preset = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];
    const effDur = preset.durationSec / Math.max(0.25, config.speed);
    runExport(async () => {
      await exportAnimatedWebp(config, Math.min(1080, ar.width), Math.min(1080, ar.height), exportFps, effDur, (pct, label) => {
        setExportStatus({ active: true, pct, label });
      });
    });
  };

  const handleExportGif = () => {
    const ar = ASPECT_RATIOS.find((a) => a.id === config.aspectRatio) ?? ASPECT_RATIOS[0];
    const preset = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];
    const effDur = preset.durationSec / Math.max(0.25, config.speed);
    runExport(async () => {
      await exportAnimatedGif(config, ar.width, ar.height, exportFps, effDur, (pct, label) => {
        setExportStatus({ active: true, pct, label });
      });
    });
  };

  const handleAddScene = () => {
    setConfig((c) => {
      if (c.scenes.length >= 8) return c;
      const item: SceneItem = {
        id: `scene-${Date.now()}`,
        name: c.text.slice(0, 14) || `Scene ${c.scenes.length + 1}`,
        text: c.text,
        style: c.style,
        palette: c.palette,
        motion: c.motion,
      };
      return { ...c, scenes: [...c.scenes, item] };
    });
  };

  const handleRemoveScene = (id: string) => {
    setConfig((c) => ({ ...c, scenes: c.scenes.filter((s) => s.id !== id) }));
  };

  const handleExportHtmlBundle = () => {
    const activeFont = fonts.find((f) => f.family === config.fontFamily);
    runExport(async () => {
      const exportCfg: RenderConfig = { ...config, introEnabled: true };
      const { fontWarning } = await exportLiveWallpaperBundle(
        exportCfg,
        (pct, label) => {
          setExportStatus({ active: true, pct, label });
        },
        activeFont?.dataUrl
      );
      if (fontWarning) setExportNote(fontWarning);
    });
  };

  const isDarkBg =
    config.palette.bg.toLowerCase() === '#050505' ||
    config.palette.bg.toLowerCase() === '#000000' ||
    config.palette.bg.toLowerCase() === '#0d1b4c' ||
    config.palette.bg.toLowerCase() === '#0e1a12' ||
    config.palette.bg.toLowerCase() === '#140a1f' ||
    config.palette.bg.toLowerCase() === '#133a2a';

  const hudTextColor = mode === 'type' ? (isDarkBg ? '#f3f4f6' : '#111111') : '#f3f4f6';
  const hudPillBg = mode === 'type' ? (isDarkBg ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)') : '#23262f';

  const handleRandomize = () => {
    const styles: ThemeStyleId[] = ['natural', 'sakura', 'modern', 'neon', 'celestial'];
    const motions: MotionPresetId[] = ['breathe', 'growWither', 'gust', 'reach', 'scatter', 'visitor', 'calm'];
    setConfig((c) => ({
      ...c,
      seed: Math.floor(Math.random() * 999999),
      style: styles[Math.floor(Math.random() * styles.length)],
      motion: motions[Math.floor(Math.random() * motions.length)],
      palette: PALETTES[Math.floor(Math.random() * PALETTES.length)],
    }));
  };

  const handleSavePreset = () => {
    try {
      const { customMotifs: _m, customBg: _b, ...serializable } = config;
      localStorage.setItem(SAVED_PRESET_KEY, JSON.stringify(serializable));
      setExportNote('Preset saved to browser storage.');
    } catch {
      // ignore storage errors
    }
  };

  const handleLoadPreset = () => {
    try {
      const raw = localStorage.getItem(SAVED_PRESET_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      setConfig((c) => ({ ...c, ...parsed }));
      setExportNote('Saved preset loaded.');
    } catch {
      // ignore storage errors
    }
  };

  const handleExportPresetJson = () => {
    const { customMotifs: _m, customBg: _b, ...serializable } = config;
    const blob = new Blob([JSON.stringify(serializable, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'floratype-preset.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleImportPresetJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setConfig((c) => ({ ...c, ...parsed }));
      setExportNote(`Imported ${file.name}`);
    } catch {
      alert('Invalid preset JSON file.');
    }
  };

  const activeAr = ASPECT_RATIOS.find((a) => a.id === config.aspectRatio) ?? ASPECT_RATIOS[0];

  return (
    <div className={`studio-shell ${mode === 'studio' ? 'is-studio' : ''}`}>
      {mode === 'studio' && (
        <StudioSidebar
          config={config}
          fonts={fonts}
          exportStatus={exportStatus}
          exportNote={exportNote}
          exportQuality={exportQuality}
          exportSupersample={exportSupersample}
          exportLoops={exportLoops}
          exportFps={exportFps}
          onChangeExportQuality={setExportQuality}
          onChangeExportSupersample={setExportSupersample}
          onChangeExportLoops={setExportLoops}
          onChangeExportFps={setExportFps}
          onChangeText={(text) => setConfig((c) => ({ ...c, text }))}
          onRegrow={() => setConfig((c) => ({ ...c, seed: Math.floor(Math.random() * 999999) }))}
          onRandomize={handleRandomize}
          onSavePreset={handleSavePreset}
          onLoadPreset={handleLoadPreset}
          onExportPresetJson={handleExportPresetJson}
          onImportPresetJson={handleImportPresetJson}
          onChangeStyle={(style: ThemeStyleId) => setConfig((c) => ({ ...c, style }))}
          onChangeMotion={(motion: MotionPresetId) => setConfig((c) => ({ ...c, motion }))}
          onChangeSpeed={(speed: number) => setConfig((c) => ({ ...c, speed }))}
          onChangeIntensity={(intensity: number) => setConfig((c) => ({ ...c, intensity }))}
          onChangeAmbient={(ambient: boolean) => setConfig((c) => ({ ...c, ambient }))}
          onChangeAmbientAmount={(ambientAmount: number) => setConfig((c) => ({ ...c, ambientAmount }))}
          onChangeColorVariation={(colorVariation: number) => setConfig((c) => ({ ...c, colorVariation }))}
          onChangeDepth={(depth: boolean) => setConfig((c) => ({ ...c, depth }))}
          onChangeGrain={(grain: number) => setConfig((c) => ({ ...c, grain }))}
          onChangeVignette={(vignette: number) => setConfig((c) => ({ ...c, vignette }))}
          onChangeQualityMode={(qualityMode: QualityMode) => setConfig((c) => ({ ...c, qualityMode }))}
          onChangeIdlePause={(idlePauseMinutes: number) => setConfig((c) => ({ ...c, idlePauseMinutes }))}
          onChangeIntroEnabled={(introEnabled: boolean) => setConfig((c) => ({ ...c, introEnabled }))}
          onChangeLetterFloat={(letterFloat: boolean) => setConfig((c) => ({ ...c, letterFloat }))}
          onChangeScenesEnabled={(scenesEnabled: boolean) => setConfig((c) => ({ ...c, scenesEnabled }))}
          onChangeSceneInterval={(sceneIntervalSec: number) => setConfig((c) => ({ ...c, sceneIntervalSec }))}
          onChangeSceneShuffle={(sceneShuffle: boolean) => setConfig((c) => ({ ...c, sceneShuffle }))}
          onChangeSceneTimeOfDay={(sceneTimeOfDay: boolean) => setConfig((c) => ({ ...c, sceneTimeOfDay }))}
          onAddScene={handleAddScene}
          onRemoveScene={handleRemoveScene}
          onChangeBgGradient={(bgGradient) => setConfig((c) => ({ ...c, bgGradient }))}
          onChangePalette={(palette: Palette) => {
            if (palette.id === 'custom-colors') {
              try {
                localStorage.setItem(CUSTOM_PALETTE_KEY, JSON.stringify(palette));
              } catch {
                // ignore storage errors
              }
            }
            setConfig((c) => ({ ...c, palette }));
          }}
          onChangeFont={(fontFamily: string) => {
            const matched = fonts.find((f) => f.family === fontFamily);
            setConfig((c) => ({ ...c, fontFamily, fontWeight: matched?.weight ?? 700 }));
          }}
          onChangeTextAlign={(textAlign: TextAlign) => setConfig((c) => ({ ...c, textAlign }))}
          onChangeAspectRatio={(aspectRatio: AspectRatioId) => setConfig((c) => ({ ...c, aspectRatio }))}
          onChangeTextScale={(textScale: number) => setConfig((c) => ({ ...c, textScale }))}
          onChangeDensity={(density: number) => setConfig((c) => ({ ...c, density }))}
          onChangeScale={(motifScale: number) => setConfig((c) => ({ ...c, motifScale }))}
          onApplyRatioPreset={(textScale: number, motifScale: number, density: number) =>
            setConfig((c) => ({ ...c, textScale, motifScale, density }))
          }
          onChangeGrowthBias={(growthBias: number) => setConfig((c) => ({ ...c, growthBias }))}
          onUploadMotifs={handleUploadMotifs}
          onRemoveMotif={(id) =>
            setConfig((c) => ({ ...c, customMotifs: c.customMotifs.filter((m) => m.id !== id) }))
          }
          onUploadBackground={handleUploadBackground}
          onClearBackground={() => setConfig((c) => ({ ...c, customBg: null }))}
          onChangeBgOpacity={(customBgOpacity) => setConfig((c) => ({ ...c, customBgOpacity }))}
          onUploadFont={handleUploadFont}
          onExportMp4={(is4k) => handleExportMp4(undefined, undefined, is4k)}
          onExportPreset={(w, h) => handleExportMp4(w, h, false)}
          onExportApng={handleExportApng}
          onExportWebp={handleExportWebp}
          onExportGif={handleExportGif}
          onExportHtmlBundle={handleExportHtmlBundle}
          onExportPngZip={handleExportPngZip}
          onExportPng={() => canvasRef.current && exportPngSnapshot(canvasRef.current)}
        />
      )}

      {/* Main Canvas Area */}
      <div className="studio-stage">
        <CanvasStage
          mode={mode}
          config={config}
          charAgesRef={charAgesRef}
          canvasRef={canvasRef}
          isPaused={isPaused}
          fontReadyKey={isCurrentFontReady ? activeFontKey : 'loading'}
        />

        {!isCurrentFontReady && (
          <div
            className="mono"
            role="status"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: config.palette.bg,
              color: config.palette.text,
              fontSize: '13px',
              zIndex: 30,
            }}
          >
            Loading font...
          </div>
        )}

        {reducedMotionNotice && mode === 'studio' && (
          <div
            className="mono"
            style={{
              position: 'absolute',
              top: 18,
              left: 20,
              background: 'rgba(12,12,14,0.88)',
              color: '#e5e7eb',
              border: '1px solid rgba(255,255,255,0.16)',
              borderRadius: '999px',
              padding: '5px 12px',
              fontSize: '11px',
              zIndex: 25,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <span>Reduced motion detected — defaulted to Calm</span>
            <button
              type="button"
              onClick={() => setReducedMotionNotice(false)}
              style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', fontSize: '11px' }}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Studio Bottom-Right Playback & Resolution Pill */}
        {mode === 'studio' && (
          <div
            style={{
              position: 'absolute',
              bottom: 16,
              right: 20,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(12, 12, 14, 0.85)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: '999px',
              padding: '5px 12px',
              zIndex: 20,
            }}
          >
            <span className="mono" style={{ fontSize: '11px', color: '#cbd5e1' }}>
              {activeAr.width}×{activeAr.height} · 30fps
            </span>
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              aria-label={isPaused ? 'Resume animation' : 'Pause animation'}
              className="pill-btn"
              style={{
                padding: '4px 10px',
                minHeight: '28px',
                fontSize: '11px',
                background: '#23262f',
                color: '#f8fafc',
                border: '1px solid rgba(255,255,255,0.16)',
              }}
            >
              {isPaused ? <Play size={11} /> : <Pause size={11} />}
              {isPaused ? 'Play' : 'Pause'}
            </button>
          </div>
        )}

        {/* Responsive Top HUD Bar (prevents overlap at any viewport width) */}
        <div
          style={{
            position: 'absolute',
            top: 18,
            left: 20,
            right: 20,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            justifyContent: mode === 'type' ? 'space-between' : 'flex-end',
            gap: '10px',
            zIndex: 20,
            pointerEvents: 'none',
          }}
        >
          {mode === 'type' && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '8px',
                pointerEvents: 'auto',
              }}
            >
              {(['natural', 'sakura', 'modern', 'neon', 'celestial'] as ThemeStyleId[]).map((st) => (
                <button
                  key={st}
                  className="pill-btn"
                  onClick={() => setConfig((c) => ({ ...c, style: st }))}
                  style={{
                    background: config.style === st ? hudTextColor : hudPillBg,
                    color: config.style === st ? config.palette.bg : hudTextColor,
                  }}
                >
                  <Sparkles size={12} /> {st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}

              <label
                className="pill-btn"
                style={{ background: hudPillBg, color: hudTextColor }}
                title="Upload your own PNG/SVG design motif"
              >
                <Upload size={12} /> Upload Design
                <input
                  type="file"
                  accept="image/png,image/svg+xml,image/webp"
                  multiple
                  hidden
                  onChange={(e) => e.target.files && handleUploadMotifs(e.target.files)}
                />
              </label>

              <button
                className="pill-btn"
                onClick={() => setConfig((c) => ({ ...c, seed: Math.floor(Math.random() * 999999) }))}
                style={{ background: hudPillBg, color: hudTextColor }}
              >
                <RefreshCw size={12} /> Regrow
              </button>
            </div>
          )}

          <div
            style={{
              display: 'inline-flex',
              background: mode === 'type' ? '#111111' : '#23262f',
              padding: '4px',
              borderRadius: '999px',
              border: '1px solid rgba(255,255,255,0.14)',
              pointerEvents: 'auto',
              marginLeft: 'auto',
            }}
          >
            <button
              onClick={() => setMode('type')}
              className="mono"
              style={{
                border: 'none',
                borderRadius: '999px',
                padding: '6px 14px',
                fontSize: '12px',
                cursor: 'pointer',
                background: mode === 'type' ? '#ffffff' : 'transparent',
                color: mode === 'type' ? '#111111' : '#d1d5db',
                fontWeight: 600,
              }}
            >
              Type
            </button>
            <button
              onClick={() => setMode('studio')}
              className="mono"
              style={{
                border: 'none',
                borderRadius: '999px',
                padding: '6px 14px',
                fontSize: '12px',
                cursor: 'pointer',
                background: mode === 'studio' ? '#ffffff' : 'transparent',
                color: mode === 'studio' ? '#111111' : '#d1d5db',
                fontWeight: 600,
              }}
            >
              Wallpaper Studio
            </button>
          </div>
        </div>

        {/* Type Mode Bottom HUD */}
        {mode === 'type' && (
          <>

            {/* Bottom HUD */}
            <div
              style={{
                position: 'absolute',
                bottom: 18,
                left: 20,
                right: 20,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                zIndex: 20,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div
                  className="mono"
                  style={{ fontSize: '11px', color: hudTextColor, opacity: 0.68 }}
                >
                  type to grow · space cuts · backspace withers · enter clears
                </div>

                {/* Palette Swatches */}
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '6px 10px',
                    borderRadius: '999px',
                    background: hudPillBg,
                    border: '1px solid rgba(128,128,128,0.2)',
                  }}
                >
                  {PALETTES.map((p) => {
                    const active = config.palette.id === p.id;
                    return (
                      <button
                        key={p.id}
                        onClick={() => setConfig((c) => ({ ...c, palette: p }))}
                        title={p.name}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: '999px',
                          padding: 0,
                          cursor: 'pointer',
                          border: active ? `2px solid ${hudTextColor}` : '1px solid rgba(128,128,128,0.35)',
                          background: `linear-gradient(135deg, ${p.bg} 50%, ${p.primary} 50%)`,
                          transform: active ? 'scale(1.15)' : 'scale(1)',
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Quick Export Buttons */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  className="pill-btn"
                  onClick={() => canvasRef.current && exportPngSnapshot(canvasRef.current)}
                  style={{ background: hudPillBg, color: hudTextColor }}
                >
                  PNG
                </button>
                <button
                  className="pill-btn"
                  onClick={() => setMode('studio')}
                  style={{
                    background: hudTextColor,
                    color: config.palette.bg,
                    fontWeight: 600,
                  }}
                >
                  <Download size={13} /> Download Live Wallpaper
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default App;
