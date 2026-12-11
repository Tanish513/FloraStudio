export type ThemeStyleId = 'natural' | 'sakura' | 'modern' | 'neon' | 'celestial' | 'custom';

export type MotionPresetId =
  | 'breathe'
  | 'growWither'
  | 'typed'
  | 'gust'
  | 'reach'
  | 'scatter'
  | 'visitor'
  | 'calm'
  | 'bloomCycle'
  | 'sunrise'
  | 'pulse';

export type AspectRatioId = '16:9' | '21:9' | '9:16' | '9:19.5' | '9:20' | '1:1';

export type ExportQuality = 'standard' | 'high' | 'max';

export type QualityMode = 'auto' | 'high' | 'battery';

export type AppMode = 'type' | 'studio';

export interface Palette {
  id: string;
  name: string;
  bg: string;
  primary: string;   // Flower / Primary Accent
  secondary: string; // Vine / Secondary Accent
  text: string;
}

export interface MotionPreset {
  id: MotionPresetId;
  name: string;
  subtitle: string;
  durationSec: number;
}

export interface AspectRatioOption {
  id: AspectRatioId;
  label: string;
  description: string;
  width: number;
  height: number;
  hdWidth: number;
  hdHeight: number;
}

export interface CustomAsset {
  id: string;
  name: string;
  dataUrl: string;
  kind: 'motif' | 'background';
  image?: HTMLImageElement;
}

export interface FontOption {
  id: string;
  name: string;
  family: string;
  weight: number;
  category: 'serif' | 'sans' | 'mono' | 'custom';
  dataUrl?: string;
}

export type TextAlign = 'left' | 'center' | 'right';

export interface SceneItem {
  id: string;
  name: string;
  text: string;
  style: ThemeStyleId;
  palette: Palette;
  motion: MotionPresetId;
}

export interface RenderConfig {
  text: string;
  style: ThemeStyleId;
  motion: MotionPresetId;
  speed: number; // 0.25 to 2.0
  intensity: number; // 0 to 1.0
  ambient: boolean;
  ambientAmount: number; // 0 to 1.0
  colorVariation: number; // 0 to 1.0
  depth: boolean;
  grain: number; // 0 to 1.0
  vignette: number; // 0 to 1.0
  maxFps: 30 | 60;
  qualityMode: QualityMode;
  idlePauseMinutes: number; // 0 = off, >0 = pause when idle in calm mode
  introEnabled: boolean;
  letterFloat: boolean;
  interactive: boolean;
  scenesEnabled: boolean;
  sceneIntervalSec: number;
  sceneShuffle: boolean;
  sceneTimeOfDay: boolean;
  scenes: SceneItem[];
  bgGradient: {
    enabled: boolean;
    color2: string;
    angle: number;
  };
  palette: Palette;
  fontFamily: string;
  fontWeight: number;
  textAlign: TextAlign;
  seed: number;
  textScale: number; // 0.5 to 1.5
  density: number; // 0.4 to 1.8
  motifScale: number; // 0.5 to 1.6
  growthBias: number; // 0 to 1 (upward + corner preference)
  aspectRatio: AspectRatioId;
  customMotifs: CustomAsset[];
  customBg: CustomAsset | null;
  customBgOpacity: number; // 0.1 to 1.0
}

export interface GlyphAnchor {
  x: number;
  y: number;
  nx: number; // outward normal x
  ny: number; // outward normal y
  charIndex: number;
  wordIndex: number;
  layer: 'back' | 'front';
}

export interface CharLayout {
  char: string;
  index: number;
  wordIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}
