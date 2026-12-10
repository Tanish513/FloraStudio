import { AspectRatioOption, FontOption, MotionPreset, Palette } from '../types';

export const PALETTES: Palette[] = [
  { id: 'paper', name: 'Paper', bg: '#f3eee4', primary: '#ff3b1f', secondary: '#1c2b8f', text: '#111111' },
  { id: 'rose-noir', name: 'Rose Noir', bg: '#050505', primary: '#ff1400', secondary: '#3257ff', text: '#ffffff' },
  { id: 'midnight', name: 'Midnight', bg: '#0d1b4c', primary: '#ff5a4e', secondary: '#9fb4ff', text: '#ffffff' },
  { id: 'citrus', name: 'Citrus', bg: '#0e1a12', primary: '#ff8a00', secondary: '#1fa463', text: '#fff6e8' },
  { id: 'orchid', name: 'Orchid', bg: '#140a1f', primary: '#e63cff', secondary: '#2fb8a6', text: '#ffffff' },
  { id: 'moss', name: 'Moss', bg: '#133a2a', primary: '#ffb7c5', secondary: '#7fd18b', text: '#f6f1e7' },
  { id: 'tomato', name: 'Tomato', bg: '#ff1400', primary: '#fff1e0', secondary: '#0b0b0b', text: '#000000' },
  { id: 'butter', name: 'Butter', bg: '#ffe9a8', primary: '#e4002b', secondary: '#0f5132', text: '#1a1a1a' },
  { id: 'blush', name: 'Blush', bg: '#fad4d8', primary: '#c8102e', secondary: '#274690', text: '#1a1a1a' },
  { id: 'mono', name: 'Mono', bg: '#000000', primary: '#f2f2f2', secondary: '#6e6e6e', text: '#ffffff' },
  { id: 'sage', name: 'Sage', bg: '#e9efe6', primary: '#d94f3d', secondary: '#2e5c45', text: '#14241b' },
  { id: 'espresso', name: 'Espresso', bg: '#1b1411', primary: '#f2a65a', secondary: '#7fa884', text: '#f7efe6' },
  { id: 'cobalt', name: 'Cobalt', bg: '#10214b', primary: '#ffcf56', secondary: '#67b7dc', text: '#f8fafc' },
  { id: 'velvet', name: 'Velvet', bg: '#220f1c', primary: '#ff6b9d', secondary: '#74c69d', text: '#fdf2f8' },
  { id: 'sandstone', name: 'Sandstone', bg: '#ede4d5', primary: '#b53d28', secondary: '#355c7d', text: '#1c1917' },
  { id: 'matcha', name: 'Matcha', bg: '#19261b', primary: '#f4a261', secondary: '#95d5b2', text: '#f1f5f0' },
];

export const MOTION_PRESETS: MotionPreset[] = [
  { id: 'breathe', name: 'Breathe', subtitle: 'Slow sway · 3s', durationSec: 3 },
  { id: 'growWither', name: 'Grow & wither', subtitle: 'Bloom, then back · 6s', durationSec: 6 },
  { id: 'typed', name: 'Typed', subtitle: 'Type, cut, repeat · 5s', durationSec: 5 },
  { id: 'gust', name: 'Gust', subtitle: 'Wind sweeps through · 4s', durationSec: 4 },
  { id: 'reach', name: 'Reach', subtitle: 'Stems follow a light · 6s', durationSec: 6 },
  { id: 'scatter', name: 'Scatter', subtitle: 'Random bloom, fade · 6s', durationSec: 6 },
  { id: 'visitor', name: 'Visitor', subtitle: 'Butterfly / orb drops by · 7s', durationSec: 7 },
  { id: 'calm', name: 'Calm', subtitle: 'Gentle ambient · 12s', durationSec: 12 },
  { id: 'bloomCycle', name: 'Bloom cycle', subtitle: 'Seed, bloom, petals fall · 8s', durationSec: 8 },
  { id: 'sunrise', name: 'Sunrise', subtitle: 'Slow light sweep · 10s', durationSec: 10 },
  { id: 'pulse', name: 'Pulse', subtitle: 'Rhythmic 120 BPM · 4s', durationSec: 4 },
];

export const ASPECT_RATIOS: AspectRatioOption[] = [
  {
    id: '16:9',
    label: '16:9 Desktop',
    description: '1920×1080 (FHD) / 3840×2160 (4K)',
    width: 1920,
    height: 1080,
    hdWidth: 3840,
    hdHeight: 2160,
  },
  {
    id: '21:9',
    label: '21:9 Ultrawide',
    description: '2560×1080 Ultrawide',
    width: 2560,
    height: 1080,
    hdWidth: 3440,
    hdHeight: 1440,
  },
  {
    id: '9:16',
    label: '9:16 Mobile',
    description: '1080×1920 Phone',
    width: 1080,
    height: 1920,
    hdWidth: 1440,
    hdHeight: 2560,
  },
  {
    id: '9:19.5',
    label: '9:19.5 iPhone',
    description: '1080×2340 / 1290×2796',
    width: 1080,
    height: 2340,
    hdWidth: 1290,
    hdHeight: 2796,
  },
  {
    id: '9:20',
    label: '9:20 Android',
    description: '1080×2400 / 1440×3200',
    width: 1080,
    height: 2400,
    hdWidth: 1440,
    hdHeight: 3200,
  },
  {
    id: '1:1',
    label: '1:1 Poster',
    description: '1080×1080 Square Loop',
    width: 1080,
    height: 1080,
    hdWidth: 2160,
    hdHeight: 2160,
  },
];

export const BUILT_IN_FONTS: FontOption[] = [
  { id: 'playfair', name: 'Playfair Display', family: '"Playfair Display", Georgia, serif', weight: 700, category: 'serif' },
  { id: 'syne', name: 'Syne Bold', family: '"Syne", sans-serif', weight: 800, category: 'sans' },
  { id: 'space-grotesk', name: 'Space Grotesk', family: '"Space Grotesk", sans-serif', weight: 700, category: 'sans' },
  { id: 'inter', name: 'Inter Display', family: '"Inter", sans-serif', weight: 700, category: 'sans' },
  { id: 'dm-mono', name: 'DM Mono', family: '"DM Mono", monospace', weight: 500, category: 'mono' },
];
