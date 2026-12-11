import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronRight,
  Dices,
  Download,
  Film,
  Image as ImageIcon,
  Monitor,
  RefreshCw,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { ASPECT_RATIOS, BUILT_IN_FONTS, MOTION_PRESETS, PALETTES } from '../constants/presets';
import {
  AspectRatioId,
  ExportQuality,
  FontOption,
  MotionPresetId,
  Palette,
  QualityMode,
  RenderConfig,
  TextAlign,
  ThemeStyleId,
} from '../types';

interface StudioSidebarProps {
  config: RenderConfig;
  fonts: FontOption[];
  exportStatus: { active: boolean; pct: number; label: string };
  exportNote: string;
  presetFeedback: string;
  effectiveFps: 30 | 60;
  isPaused: boolean;
  exportQuality: ExportQuality;
  exportSupersample: 1 | 2;
  exportLoops: 1 | 2 | 3;
  exportFps: 30 | 60;
  onChangeExportQuality: (q: ExportQuality) => void;
  onChangeExportSupersample: (ss: 1 | 2) => void;
  onChangeExportLoops: (l: 1 | 2 | 3) => void;
  onChangeExportFps: (fps: 30 | 60) => void;
  onChangeText: (text: string) => void;
  onRegrow: () => void;
  onRandomize: () => void;
  onRandomizeWord: () => void;
  onSavePreset: () => void;
  onLoadPreset: () => void;
  onExportPresetJson: () => void;
  onImportPresetJson: (file: File) => void;
  onChangeStyle: (style: ThemeStyleId) => void;
  onChangeMotion: (motion: MotionPresetId) => void;
  onChangeSpeed: (speed: number) => void;
  onChangeIntensity: (intensity: number) => void;
  onChangeAmbient: (ambient: boolean) => void;
  onChangeAmbientAmount: (amount: number) => void;
  onChangeColorVariation: (v: number) => void;
  onChangeDepth: (d: boolean) => void;
  onChangeGrain: (g: number) => void;
  onChangeVignette: (v: number) => void;
  onChangeQualityMode: (q: QualityMode) => void;
  onChangeIdlePause: (mins: number) => void;
  onChangeIntroEnabled: (v: boolean) => void;
  onChangeLetterFloat: (v: boolean) => void;
  onChangeScenesEnabled: (v: boolean) => void;
  onChangeSceneInterval: (sec: number) => void;
  onChangeSceneShuffle: (v: boolean) => void;
  onChangeSceneTimeOfDay: (v: boolean) => void;
  onAddScene: () => void;
  onRemoveScene: (id: string) => void;
  onChangeBgGradient: (grad: RenderConfig['bgGradient']) => void;
  onChangePalette: (palette: Palette) => void;
  onChangeFont: (family: string) => void;
  onChangeTextAlign: (align: TextAlign) => void;
  onChangeAspectRatio: (ar: AspectRatioId) => void;
  onChangeTextScale: (ts: number) => void;
  onChangeDensity: (d: number) => void;
  onChangeScale: (s: number) => void;
  onApplyRatioPreset: (textScale: number, motifScale: number, density: number) => void;
  onChangeGrowthBias: (b: number) => void;
  onUploadMotifs: (files: FileList) => void;
  onRemoveMotif: (id: string) => void;
  onUploadBackground: (file: File) => void;
  onClearBackground: () => void;
  onChangeBgOpacity: (val: number) => void;
  onUploadFont: (file: File) => void;
  onExportMp4: (is4k: boolean) => void;
  onExportPreset: (w: number, h: number) => void;
  onExportApng: () => void;
  onExportWebp: () => void;
  onExportGif: () => void;
  onExportHtmlBundle: () => void;
  onExportPngZip: () => void;
  onExportPng: () => void;
}

const STYLE_OPTIONS: { id: ThemeStyleId; label: string; desc: string }[] = [
  { id: 'natural', label: 'Natural', desc: 'Rose vines & leaves' },
  { id: 'sakura', label: 'Sakura', desc: 'Cherry blossoms' },
  { id: 'modern', label: 'Modern', desc: 'Minimalist arcs & orbs' },
  { id: 'neon', label: 'Neon', desc: 'Glowing cyber flares' },
  { id: 'celestial', label: 'Celestial', desc: 'Stars & crescent moons' },
  { id: 'custom', label: 'Custom', desc: 'Your uploaded motifs' },
];

interface CollapsibleSectionProps {
  title: string;
  badge?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  badge,
  open,
  onToggle,
  children,
}) => (
  <div
    style={{
      background: '#131419',
      borderRadius: '12px',
      border: '1px solid rgba(255,255,255,0.09)',
      padding: '10px 12px',
    }}
  >
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        color: '#b4bac5',
        fontFamily: 'var(--ui-font)',
        fontSize: '11px',
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        {title}
      </span>
      {badge && (
        <span style={{ fontSize: '10px', color: '#9ca3af', textTransform: 'none', letterSpacing: 0 }}>
          {badge}
        </span>
      )}
    </button>
    {open && <div style={{ marginTop: '10px' }}>{children}</div>}
  </div>
);

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
  config,
  fonts,
  exportStatus,
  exportNote,
  presetFeedback,
  effectiveFps,
  isPaused,
  exportQuality,
  exportSupersample,
  exportLoops,
  exportFps,
  onChangeExportQuality,
  onChangeExportSupersample,
  onChangeExportLoops,
  onChangeExportFps,
  onChangeText,
  onRegrow,
  onRandomize,
  onRandomizeWord,
  onSavePreset,
  onLoadPreset,
  onExportPresetJson,
  onImportPresetJson,
  onChangeStyle,
  onChangeMotion,
  onChangeSpeed,
  onChangeIntensity,
  onChangeAmbient,
  onChangeAmbientAmount,
  onChangeColorVariation,
  onChangeDepth,
  onChangeGrain,
  onChangeVignette,
  onChangeQualityMode,
  onChangeIdlePause,
  onChangeIntroEnabled,
  onChangeLetterFloat,
  onChangeScenesEnabled,
  onChangeSceneInterval,
  onChangeSceneShuffle,
  onChangeSceneTimeOfDay,
  onAddScene,
  onRemoveScene,
  onChangeBgGradient,
  onChangePalette,
  onChangeFont,
  onChangeTextAlign,
  onChangeAspectRatio,
  onChangeTextScale,
  onChangeDensity,
  onChangeScale,
  onApplyRatioPreset,
  onChangeGrowthBias,
  onUploadMotifs,
  onRemoveMotif,
  onUploadBackground,
  onClearBackground,
  onChangeBgOpacity,
  onUploadFont,
  onExportMp4,
  onExportPreset,
  onExportApng,
  onExportWebp,
  onExportGif,
  onExportHtmlBundle,
  onExportPngZip,
  onExportPng,
}) => {
  const [openSections, setOpenSections] = useState({
    uploads: false,
    fontRatio: false,
    motion: false,
    finish: false,
    scenes: false,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const sectionLabel: React.CSSProperties = {
    fontFamily: 'var(--ui-font)',
    fontSize: '11px',
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#b4bac5',
    marginBottom: '8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  };

  const activeMotion = MOTION_PRESETS.find((m) => m.id === config.motion) ?? MOTION_PRESETS[0];

  return (
    <aside aria-label="Wallpaper Studio Controls" className="sidebar-scroll studio-sidebar">
      {/* Header matching Type Garden Poster style */}
      <div>
        <div
          style={{
            fontFamily: '"Playfair Display", Georgia, serif',
            fontSize: '26px',
            fontWeight: 700,
            lineHeight: 1.1,
            color: '#ffffff',
          }}
        >
          Wallpaper
        </div>
        <div className="mono" style={{ fontSize: '11px', color: isPaused ? '#fde68a' : '#9ca3af', marginTop: '5px' }}>
          {config.aspectRatio} · {(activeMotion.durationSec / Math.max(0.25, config.speed)).toFixed(1)}s loop ·{' '}
          {isPaused ? 'Paused' : `${effectiveFps} fps`}
        </div>
      </div>

      {/* Words (Always open) */}
      <div>
        <div style={sectionLabel}>
          <span>Words</span>
          <button
            type="button"
            className="pill-btn"
            onClick={onRandomizeWord}
            title="Pick a random curated word"
            style={{ padding: '3px 9px', minHeight: '24px', fontSize: '10px', background: '#1c1e26', color: '#e5e7eb' }}
          >
            <Dices size={11} /> Word
          </button>
        </div>
        <textarea
          value={config.text}
          onChange={(e) => onChangeText(e.target.value)}
          spellCheck={false}
          rows={1}
          placeholder="in bloom"
          style={{
            width: '100%',
            background: '#070709',
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.18)',
            borderRadius: '10px',
            padding: '9px 12px',
            fontFamily: '"Playfair Display", Georgia, serif',
            fontSize: '18px',
            resize: 'vertical',
            outline: 'none',
          }}
        />
        <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="pill-btn"
            onClick={onRegrow}
            style={{
              background: 'transparent',
              color: '#f3f4f6',
              border: '1px solid rgba(255,255,255,0.22)',
              padding: '6px 12px',
              fontSize: '11px',
            }}
          >
            <RefreshCw size={12} /> Regrow garden
          </button>
          <button
            type="button"
            className="pill-btn"
            onClick={onRandomize}
            title="Randomize seed, palette, motion, and theme"
            style={{
              background: '#1f222a',
              color: '#f3f4f6',
              border: '1px solid rgba(255,255,255,0.18)',
              padding: '6px 12px',
              fontSize: '11px',
            }}
          >
            <Sparkles size={12} /> Randomize
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '5px', marginTop: '8px' }}>
          <button
            type="button"
            className="pill-btn"
            onClick={onSavePreset}
            style={{ padding: '4px 6px', minHeight: '28px', fontSize: '10px', background: '#14151a', color: '#d1d5db' }}
          >
            Save
          </button>
          <button
            type="button"
            className="pill-btn"
            onClick={onLoadPreset}
            style={{ padding: '4px 6px', minHeight: '28px', fontSize: '10px', background: '#14151a', color: '#d1d5db' }}
          >
            Load
          </button>
          <button
            type="button"
            className="pill-btn"
            onClick={onExportPresetJson}
            style={{ padding: '4px 6px', minHeight: '28px', fontSize: '10px', background: '#14151a', color: '#d1d5db' }}
          >
            JSON
          </button>
          <label
            className="pill-btn"
            style={{ padding: '4px 6px', minHeight: '28px', fontSize: '10px', background: '#14151a', color: '#d1d5db' }}
          >
            Import
            <input
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => e.target.files?.[0] && onImportPresetJson(e.target.files[0])}
            />
          </label>
        </div>
        {presetFeedback && (
          <div className="mono" role="status" style={{ fontSize: '10px', color: '#86efac', marginTop: '6px' }}>
            {presetFeedback}
          </div>
        )}
      </div>

      {/* Theme Picker (Always open; no duplicate motion sliders) */}
      <div>
        <div style={sectionLabel}>
          <span>Theme Picker</span>
          <Sparkles size={12} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          {STYLE_OPTIONS.map((opt) => {
            const active = config.style === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                className="studio-card-btn"
                onClick={() => {
                  onChangeStyle(opt.id);
                  if (opt.id === 'custom' && config.customMotifs.length === 0) {
                    setOpenSections((prev) => ({ ...prev, uploads: true }));
                  }
                }}
                style={{
                  textAlign: 'left',
                  padding: '9px 11px',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  background: active ? '#141418' : '#09090b',
                  color: '#f8fafc',
                  border: active ? '1.5px solid #ffffff' : '1px solid rgba(255,255,255,0.16)',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 600, fontFamily: 'var(--ui-font)' }}>{opt.label}</div>
                <div style={{ fontSize: '11px', color: '#b4bac5', marginTop: '2px' }}>{opt.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Custom Theme Empty-State Guidance */}
        {config.style === 'custom' && config.customMotifs.length === 0 && (
          <div
            style={{
              marginTop: '8px',
              padding: '9px 10px',
              borderRadius: '9px',
              background: '#181b22',
              border: '1px dashed rgba(255,255,255,0.25)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              fontSize: '11px',
              color: '#e5e7eb',
            }}
          >
            <span>No motif uploaded yet.</span>
            <label
              className="pill-btn"
              style={{ padding: '4px 10px', minHeight: '26px', fontSize: '10px', background: '#2563eb', color: '#fff', border: 'none' }}
            >
              <Upload size={11} /> Upload Motif
              <input
                type="file"
                accept="image/png,image/svg+xml,image/webp"
                multiple
                hidden
                onChange={(e) => e.target.files && onUploadMotifs(e.target.files)}
              />
            </label>
          </div>
        )}
      </div>

      {/* Custom Uploads (Collapsible) */}
      <CollapsibleSection
        title="Upload Design"
        badge={config.customMotifs.length > 0 ? `${config.customMotifs.length} motif` : undefined}
        open={openSections.uploads}
        onToggle={() => toggleSection('uploads')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: '8px',
              border: '1px dashed rgba(255,255,255,0.22)',
              cursor: 'pointer',
              fontSize: '11px',
              fontFamily: 'var(--ui-font)',
              background: 'rgba(255,255,255,0.03)',
            }}
          >
            <ImageIcon size={14} /> Upload Motif (PNG / SVG)
            <input
              type="file"
              accept="image/png,image/svg+xml,image/webp"
              multiple
              hidden
              onChange={(e) => e.target.files && onUploadMotifs(e.target.files)}
            />
          </label>

          {config.customMotifs.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {config.customMotifs.map((m) => (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: '#09090b',
                    padding: '4px 7px',
                    borderRadius: '6px',
                    fontSize: '11px',
                  }}
                >
                  <img src={m.dataUrl} alt={m.name} style={{ width: 18, height: 18, objectFit: 'contain' }} />
                  <span style={{ maxWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveMotif(m.id)}
                    style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0 }}
                    title="Remove motif"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                padding: '7px 8px',
                borderRadius: '8px',
                background: '#23262f',
                cursor: 'pointer',
                fontSize: '11px',
                fontFamily: 'var(--ui-font)',
              }}
            >
              <ImageIcon size={12} /> BG Image
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => e.target.files?.[0] && onUploadBackground(e.target.files[0])}
              />
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                padding: '7px 8px',
                borderRadius: '8px',
                background: '#23262f',
                cursor: 'pointer',
                fontSize: '11px',
                fontFamily: 'var(--ui-font)',
              }}
            >
              <Type size={12} /> Custom Font
              <input
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                hidden
                onChange={(e) => e.target.files?.[0] && onUploadFont(e.target.files[0])}
              />
            </label>
          </div>

          {config.customBg && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px' }}>
              <span style={{ color: '#9ca3af' }}>BG Opacity</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={config.customBgOpacity}
                onChange={(e) => onChangeBgOpacity(parseFloat(e.target.value))}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                onClick={onClearBackground}
                style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer' }}
                title="Clear background image"
              >
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* Font & Ratio (Collapsible) */}
      <CollapsibleSection
        title="Font & Ratio"
        badge={`${config.textScale.toFixed(2)}x`}
        open={openSections.fontRatio}
        onToggle={() => toggleSection('fontRatio')}
      >
        <select
          value={config.fontFamily}
          onChange={(e) => onChangeFont(e.target.value)}
          style={{
            width: '100%',
            background: '#0f1014',
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: '8px',
            padding: '8px 10px',
            fontSize: '12px',
            fontFamily: 'var(--ui-font)',
            marginBottom: '10px',
          }}
        >
          {fonts.map((f) => (
            <option key={f.id} value={f.family}>
              {f.name}
            </option>
          ))}
        </select>

        {/* Text Alignment */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '10px' }}>
          {(
            [
              ['left', 'Left', AlignLeft],
              ['center', 'Center', AlignCenter],
              ['right', 'Right', AlignRight],
            ] as const
          ).map(([val, label, Icon]) => {
            const active = config.textAlign === val;
            return (
              <button
                key={val}
                type="button"
                aria-label={`Align ${label}`}
                aria-pressed={active}
                className="studio-card-btn"
                onClick={() => onChangeTextAlign(val)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  padding: '6px 8px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontFamily: 'var(--ui-font)',
                  background: active ? '#ffffff' : '#09090b',
                  color: active ? '#111111' : '#d1d5db',
                  border: active ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.14)',
                }}
              >
                <Icon size={12} /> {label}
              </button>
            );
          })}
        </div>

        {/* Text & Design Ratio Quick Presets (aligned with step=0.05) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '10px' }}>
          {(
            [
              ['Balanced', 1.0, 1.0, 1.0],
              ['Text Hero', 1.25, 0.75, 0.7],
              ['Garden Hero', 0.8, 1.25, 1.3],
            ] as const
          ).map(([label, ts, ms, den]) => {
            const active =
              Math.abs(config.textScale - ts) < 0.03 &&
              Math.abs(config.motifScale - ms) < 0.03 &&
              Math.abs(config.density - den) < 0.03;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                className="studio-card-btn"
                onClick={() => onApplyRatioPreset(ts, ms, den)}
                style={{
                  padding: '5px 6px',
                  borderRadius: '7px',
                  cursor: 'pointer',
                  fontSize: '10px',
                  fontFamily: 'var(--ui-font)',
                  background: active ? '#ffffff' : '#09090b',
                  color: active ? '#111111' : '#d1d5db',
                  border: active ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.14)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '11px' }}>
          <label
            style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}
            title="Scale typography size relative to the design"
          >
            Text Size ({config.textScale.toFixed(2)}x)
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={config.textScale}
              onChange={(e) => onChangeTextScale(parseFloat(e.target.value))}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
            Design Density ({config.density.toFixed(1)}x)
            <input
              type="range"
              min={0.4}
              max={1.8}
              step={0.1}
              value={config.density}
              onChange={(e) => onChangeDensity(parseFloat(e.target.value))}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
            Design Size ({config.motifScale.toFixed(1)}x)
            <input
              type="range"
              min={0.5}
              max={1.6}
              step={0.1}
              value={config.motifScale}
              onChange={(e) => onChangeScale(parseFloat(e.target.value))}
            />
          </label>
          <label
            style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}
            title="Biases stems toward upward-facing edges and stroke corners"
          >
            Upward & Corner Bias ({Math.round(config.growthBias * 100)}%)
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={config.growthBias}
              onChange={(e) => onChangeGrowthBias(parseFloat(e.target.value))}
            />
          </label>
          <label
            style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}
            title="Per-flower hue and lightness variation"
          >
            Color Variation ({Math.round(config.colorVariation * 100)}%)
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={config.colorVariation}
              onChange={(e) => onChangeColorVariation(parseFloat(e.target.value))}
            />
          </label>
        </div>
      </CollapsibleSection>

      {/* Motion Presets (Collapsible) */}
      <CollapsibleSection
        title="Motion"
        badge={activeMotion.name}
        open={openSections.motion}
        onToggle={() => toggleSection('motion')}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          {MOTION_PRESETS.map((m) => {
            const active = config.motion === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                className="studio-card-btn"
                onClick={() => onChangeMotion(m.id)}
                style={{
                  textAlign: 'left',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  padding: '9px 10px',
                  borderRadius: '10px',
                  cursor: 'pointer',
                  background: active ? '#141418' : '#09090b',
                  color: '#f8fafc',
                  border: active ? '1.5px solid #ffffff' : '1px solid rgba(255,255,255,0.16)',
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: 600, fontFamily: 'var(--ui-font)' }}>{m.name}</span>
                <span style={{ fontSize: '10px', color: '#b4bac5', lineHeight: 1.3 }}>{m.subtitle}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '10px', fontSize: '11px' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
            Speed ({config.speed.toFixed(2)}x)
            <input
              type="range"
              min={0.25}
              max={2}
              step={0.05}
              value={config.speed}
              onChange={(e) => onChangeSpeed(parseFloat(e.target.value))}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
            Intensity ({Math.round(config.intensity * 100)}%)
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={config.intensity}
              onChange={(e) => onChangeIntensity(parseFloat(e.target.value))}
            />
          </label>
          <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#e5e7eb', cursor: 'pointer' }}>
              <input type="checkbox" checked={config.ambient} onChange={(e) => onChangeAmbient(e.target.checked)} />
              Ambient Petals
            </label>
            {config.ambient && (
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={config.ambientAmount}
                onChange={(e) => onChangeAmbientAmount(parseFloat(e.target.value))}
                style={{ flex: 1 }}
                aria-label="Ambient particle amount"
              />
            )}
          </div>
        </div>
      </CollapsibleSection>

      {/* Finish & Depth (Collapsible) */}
      <CollapsibleSection
        title="Finish & Depth"
        badge={config.qualityMode}
        open={openSections.finish}
        onToggle={() => toggleSection('finish')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#e5e7eb', cursor: 'pointer' }}>
            <input type="checkbox" checked={config.depth} onChange={(e) => onChangeDepth(e.target.checked)} />
            Back-layer Depth of Field
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
              Film Grain ({Math.round(config.grain * 100)}%)
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={config.grain}
                onChange={(e) => onChangeGrain(parseFloat(e.target.value))}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
              Vignette ({Math.round(config.vignette * 100)}%)
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={config.vignette}
                onChange={(e) => onChangeVignette(parseFloat(e.target.value))}
              />
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
              Quality
              <select
                aria-label="Render quality mode"
                value={config.qualityMode}
                onChange={(e) => onChangeQualityMode(e.target.value as QualityMode)}
                style={{
                  background: '#0f1014',
                  color: '#fff',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: '6px',
                  padding: '5px',
                  fontSize: '11px',
                }}
              >
                <option value="auto">Auto</option>
                <option value="high">High</option>
                <option value="battery">Battery</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
              Calm Idle Pause
              <select
                aria-label="Idle pause in calm mode"
                value={config.idlePauseMinutes}
                onChange={(e) => onChangeIdlePause(Number(e.target.value))}
                style={{
                  background: '#0f1014',
                  color: '#fff',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: '6px',
                  padding: '5px',
                  fontSize: '11px',
                }}
              >
                <option value={0}>Off</option>
                <option value={2}>2 min</option>
                <option value={5}>5 min</option>
                <option value={10}>10 min</option>
              </select>
            </label>
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#e5e7eb', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.introEnabled}
                onChange={(e) => onChangeIntroEnabled(e.target.checked)}
              />
              Intro Grow-In
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#e5e7eb', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.letterFloat}
                onChange={(e) => onChangeLetterFloat(e.target.checked)}
              />
              Letter Float
            </label>
          </div>
        </div>
      </CollapsibleSection>

      {/* Scenes Playlist (Collapsible) */}
      <CollapsibleSection
        title="Scenes"
        badge={`${config.scenes.length}/8`}
        open={openSections.scenes}
        onToggle={() => toggleSection('scenes')}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="pill-btn"
              onClick={onAddScene}
              disabled={config.scenes.length >= 8}
              style={{ padding: '4px 10px', minHeight: '26px', fontSize: '10px', background: '#23262f', color: '#fff' }}
            >
              + Add Current
            </button>
          </div>

          {config.scenes.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {config.scenes.map((sc) => (
                <div
                  key={sc.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '6px',
                    background: '#09090b',
                    padding: '5px 8px',
                    borderRadius: '6px',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                    <span
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: '999px',
                        flexShrink: 0,
                        background: `linear-gradient(135deg, ${sc.palette.bg} 50%, ${sc.palette.primary} 50%)`,
                        border: '1px solid rgba(255,255,255,0.25)',
                      }}
                    />
                    <span className="mono" style={{ fontSize: '10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {sc.name} · {sc.style} · {sc.motion}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveScene(sc.id)}
                    style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0 }}
                    aria-label={`Remove scene ${sc.name}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#e5e7eb', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.scenesEnabled}
                onChange={(e) => onChangeScenesEnabled(e.target.checked)}
              />
              Cycle Playlist
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#e5e7eb', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.sceneShuffle}
                onChange={(e) => onChangeSceneShuffle(e.target.checked)}
              />
              Shuffle
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#e5e7eb', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={config.sceneTimeOfDay}
                onChange={(e) => onChangeSceneTimeOfDay(e.target.checked)}
              />
              Time-of-Day
            </label>
          </div>

          {config.scenesEnabled && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: '#b4bac5' }}>
              Scene Interval ({config.sceneIntervalSec}s)
              <input
                type="range"
                min={10}
                max={180}
                step={5}
                value={config.sceneIntervalSec}
                onChange={(e) => onChangeSceneInterval(parseInt(e.target.value, 10))}
              />
            </label>
          )}
        </div>
      </CollapsibleSection>

      {/* Palette (Always open) */}
      <div>
        <div style={sectionLabel}>
          <span>Palette</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', marginBottom: '10px' }}>
          {PALETTES.map((p) => {
            const active = config.palette.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-label={`Select ${p.name} color palette`}
                aria-pressed={active}
                onClick={() => onChangePalette(p)}
                title={p.name}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '999px',
                  padding: 0,
                  cursor: 'pointer',
                  border: active ? '2px solid #fff' : '1px solid rgba(255,255,255,0.28)',
                  background: `linear-gradient(135deg, ${p.bg} 50%, ${p.primary} 50%)`,
                  transform: active ? 'scale(1.1)' : 'scale(1)',
                  transition: 'transform 0.15s ease',
                }}
              />
            );
          })}
        </div>

        {/* Custom color pickers + optional Gradient Background */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', fontSize: '10px' }}>
          {(
            [
              ['bg', 'BG'],
              ['primary', 'Accent 1'],
              ['secondary', 'Accent 2'],
              ['text', 'Text'],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '4px',
                color: '#9ca3af',
                cursor: 'pointer',
              }}
            >
              <input
                type="color"
                value={config.palette[key]}
                onChange={(e) =>
                  onChangePalette({ ...config.palette, id: 'custom-colors', name: 'Custom', [key]: e.target.value })
                }
                style={{ width: '100%', height: 26, border: 'none', background: 'none', cursor: 'pointer' }}
              />
              {label}
            </label>
          ))}
        </div>

        <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#d1d5db', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={config.bgGradient.enabled}
              onChange={(e) => onChangeBgGradient({ ...config.bgGradient, enabled: e.target.checked })}
            />
            Gradient BG
          </label>
          {config.bgGradient.enabled && (
            <>
              <input
                type="color"
                aria-label="Gradient second color"
                value={config.bgGradient.color2}
                onChange={(e) => onChangeBgGradient({ ...config.bgGradient, color2: e.target.value })}
                style={{ width: 28, height: 22, border: 'none', background: 'none', cursor: 'pointer' }}
              />
              <input
                type="range"
                min={0}
                max={360}
                step={15}
                value={config.bgGradient.angle}
                onChange={(e) => onChangeBgGradient({ ...config.bgGradient, angle: parseInt(e.target.value, 10) })}
                style={{ flex: 1 }}
                aria-label="Gradient angle"
              />
            </>
          )}
        </div>
      </div>

      {/* Aspect Ratio & Live Wallpaper Export (Always open) */}
      <div
        style={{
          background: '#1c1e26',
          borderRadius: '12px',
          padding: '14px',
          border: '1px solid rgba(255,255,255,0.1)',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ ...sectionLabel, marginBottom: 0 }}>
          <span>Live Wallpaper Export</span>
          <Monitor size={12} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
          {ASPECT_RATIOS.map((ar) => {
            const active = config.aspectRatio === ar.id;
            return (
              <button
                key={ar.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeAspectRatio(ar.id)}
                style={{
                  padding: '6px 8px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontFamily: 'var(--ui-font)',
                  background: active ? '#fff' : '#111216',
                  color: active ? '#111' : '#d1d5db',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                {ar.label}
              </button>
            );
          })}
        </div>

        {exportStatus.active ? (
          <div style={{ padding: '10px', background: '#111216', borderRadius: '8px' }}>
            <div style={{ fontSize: '11px', fontFamily: 'var(--ui-font)', marginBottom: '6px' }}>
              {exportStatus.label} ({exportStatus.pct}%)
            </div>
            <div style={{ width: '100%', height: 6, background: '#262934', borderRadius: 999 }}>
              <div
                style={{
                  width: `${exportStatus.pct}%`,
                  height: '100%',
                  background: '#22c55e',
                  borderRadius: 999,
                  transition: 'width 0.15s ease',
                }}
              />
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '5px', fontSize: '11px' }}>
              <select
                aria-label="Export FPS"
                value={exportFps}
                onChange={(e) => onChangeExportFps(Number(e.target.value) as 30 | 60)}
                style={{ background: '#111216', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '6px', padding: '5px' }}
              >
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
              <select
                aria-label="Export quality"
                value={exportQuality}
                onChange={(e) => onChangeExportQuality(e.target.value as ExportQuality)}
                style={{ background: '#111216', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '6px', padding: '5px' }}
              >
                <option value="standard">Std</option>
                <option value="high">High</option>
                <option value="max">Max</option>
              </select>
              <select
                aria-label="Export supersampling"
                value={exportSupersample}
                onChange={(e) => onChangeExportSupersample(Number(e.target.value) as 1 | 2)}
                style={{ background: '#111216', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '6px', padding: '5px' }}
              >
                <option value={1}>High 1x</option>
                <option value={2}>Ultra 2x</option>
              </select>
              <select
                aria-label="Export loop count"
                value={exportLoops}
                onChange={(e) => onChangeExportLoops(Number(e.target.value) as 1 | 2 | 3)}
                style={{ background: '#111216', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '6px', padding: '5px' }}
              >
                <option value={1}>1 loop</option>
                <option value={2}>2 loops</option>
                <option value={3}>3 loops</option>
              </select>
            </div>

            <button
              type="button"
              className="pill-btn"
              onClick={() => onExportMp4(false)}
              style={{
                width: '100%',
                background: '#ffffff',
                color: '#111111',
                fontWeight: 600,
                padding: '10px 14px',
              }}
            >
              <Film size={14} /> Download MP4 Live Wallpaper
            </button>

            <button
              type="button"
              className="pill-btn"
              onClick={onExportHtmlBundle}
              style={{
                width: '100%',
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                padding: '9px 14px',
              }}
              title="Self-contained interactive HTML wallpaper for Lively Wallpaper (Windows) or Wallpaper Engine"
            >
              <Download size={14} /> Interactive Wallpaper (.zip)
            </button>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '5px' }}>
              <button
                type="button"
                className="pill-btn"
                onClick={onExportApng}
                style={{ background: '#262934', color: '#e5e7eb', fontSize: '10px', padding: '6px 4px' }}
              >
                APNG
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={onExportWebp}
                style={{ background: '#262934', color: '#e5e7eb', fontSize: '10px', padding: '6px 4px' }}
              >
                WebP
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={onExportGif}
                style={{ background: '#262934', color: '#e5e7eb', fontSize: '10px', padding: '6px 4px' }}
              >
                GIF
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={onExportPngZip}
                title="Download individual PNG frames (.zip)"
                style={{ background: '#262934', color: '#e5e7eb', fontSize: '10px', padding: '6px 3px' }}
              >
                PNG .zip
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={onExportPng}
                style={{ background: '#262934', color: '#e5e7eb', fontSize: '10px', padding: '6px 4px' }}
              >
                PNG
              </button>
            </div>

            {/* Quick Resolution Presets */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              <button
                type="button"
                className="pill-btn"
                onClick={() => onExportPreset(1080, 2400)}
                style={{ background: '#111216', color: '#cbd5e1', fontSize: '10px', padding: '6px' }}
              >
                Phone 1080×2400
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={() => onExportPreset(1440, 3200)}
                style={{ background: '#111216', color: '#cbd5e1', fontSize: '10px', padding: '6px' }}
              >
                Phone 1440×3200
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={() => onExportPreset(3440, 1440)}
                style={{ background: '#111216', color: '#cbd5e1', fontSize: '10px', padding: '6px' }}
              >
                Ultrawide 3440×1440
              </button>
              <button
                type="button"
                className="pill-btn"
                onClick={() => onExportPreset(3840, 2160)}
                style={{ background: '#111216', color: '#cbd5e1', fontSize: '10px', padding: '6px' }}
              >
                Desktop 3840×2160
              </button>
            </div>

            {exportNote && (
              <div className="mono" style={{ fontSize: '10px', color: '#86efac', lineHeight: 1.4 }}>
                {exportNote}
              </div>
            )}

            <div style={{ fontSize: '10px', color: '#9ca3af', lineHeight: 1.35 }}>
              Tip: On Android use MP4/APNG with a video wallpaper app; on iOS convert MP4 to Live Photo via intoLive.
            </div>
          </>
        )}
      </div>
    </aside>
  );
};

export { BUILT_IN_FONTS };
