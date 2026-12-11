import { CharLayout, GlyphAnchor, TextAlign } from '../types';
import { hashString, mulberry32 } from './prng';

export interface LineLayout {
  text: string;
  x: number;
  y: number;
  width: number;
}

export interface TextLayoutResult {
  lines: LineLayout[];
  chars: CharLayout[];
  anchors: GlyphAnchor[];
  fontSize: number;
  fontWeight: number;
  totalWidth: number;
}

interface NormalizedAnchor {
  emX: number; // relative to char x in multiples of fontSize
  emY: number; // relative to char baseline y in multiples of fontSize
  nx: number;
  ny: number;
  charIndex: number;
  wordIndex: number;
  layer: 'back' | 'front';
}

const normAnchorCache = new Map<string, NormalizedAnchor[]>();
const layoutCache = new Map<string, TextLayoutResult>();

export function clearAnchorCache() {
  normAnchorCache.clear();
  layoutCache.clear();
}

const REF_EM = 256;
const REF_CANVAS_SIZE = 400;
const REF_PAD = 64;
const REF_BASELINE = REF_PAD + REF_EM * 0.85;

/**
 * Samples normalized glyph anchors in a fixed 256px em space so any output resolution
 * (e.g. 960x540 vs 3840x2160) produces the exact same proportional anchor layout.
 */
function getNormalizedAnchors(
  cleanText: string,
  charsMeta: { char: string; index: number; wordIndex: number }[],
  fontFamily: string,
  fontWeight: number,
  seed: number,
  density: number,
  growthBias: number,
  fontReadyKey: string
): NormalizedAnchor[] {
  const normKey = `${cleanText}|${fontFamily}|${fontWeight}|${seed}|${density.toFixed(2)}|${growthBias.toFixed(2)}|${fontReadyKey}`;
  const cached = normAnchorCache.get(normKey);
  if (cached) return cached;

  if (normAnchorCache.size > 32) {
    const firstKey = normAnchorCache.keys().next().value;
    if (firstKey) normAnchorCache.delete(firstKey);
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = REF_CANVAS_SIZE;
  offscreen.height = REF_CANVAS_SIZE;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  const anchors: NormalizedAnchor[] = [];
  const prng = mulberry32(seed ^ hashString(cleanText));
  const charCount = Math.max(1, charsMeta.length);
  const rawPerChar = Math.round(5.5 * density);
  const maxTotalAnchors = Math.round(75 * density);
  const targetPerChar = Math.max(1, Math.min(rawPerChar, Math.floor(maxTotalAnchors / charCount)));
  const frontProbability = charCount > 22 ? 0.2 : 0.34;

  const sw = REF_CANVAS_SIZE;
  const sh = REF_CANVAS_SIZE;

  for (const chMeta of charsMeta) {
    ctx.clearRect(0, 0, sw, sh);
    ctx.font = `${fontWeight} ${REF_EM}px ${fontFamily}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(chMeta.char, REF_PAD, REF_BASELINE);

    const imgData = ctx.getImageData(0, 0, sw, sh).data;
    const alphaRaw = new Float32Array(sw * sh);
    for (let i = 0; i < sw * sh; i++) {
      alphaRaw[i] = imgData[i * 4 + 3];
    }

    const alphaH = new Float32Array(sw * sh);
    const alphaBlur = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++) {
      const row = y * sw;
      for (let x = 0; x < sw; x++) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(sw - 1, x + 1);
        alphaH[row + x] = (alphaRaw[row + xm] + alphaRaw[row + x] + alphaRaw[row + xp]) / 3;
      }
    }
    for (let y = 0; y < sh; y++) {
      const ym = Math.max(0, y - 1) * sw;
      const y0 = y * sw;
      const yp = Math.min(sh - 1, y + 1) * sw;
      for (let x = 0; x < sw; x++) {
        alphaBlur[y0 + x] = (alphaH[ym + x] + alphaH[y0 + x] + alphaH[yp + x]) / 3;
      }
    }

    interface EdgeCand {
      emX: number;
      emY: number;
      nx: number;
      ny: number;
      score: number;
    }
    const edgeCandidates: EdgeCand[] = [];

    for (let y = 2; y < sh - 2; y += 2) {
      for (let x = 2; x < sw - 2; x += 2) {
        const a0 = alphaRaw[y * sw + x];
        if (a0 <= 110) continue;
        const isEdge =
          alphaRaw[y * sw + (x - 1)] < 128 ||
          alphaRaw[y * sw + (x + 1)] < 128 ||
          alphaRaw[(y - 1) * sw + x] < 128 ||
          alphaRaw[(y + 1) * sw + x] < 128;
        if (!isEdge) continue;

        const tl = alphaBlur[(y - 1) * sw + (x - 1)];
        const tc = alphaBlur[(y - 1) * sw + x];
        const tr = alphaBlur[(y - 1) * sw + (x + 1)];
        const ml = alphaBlur[y * sw + (x - 1)];
        const mr = alphaBlur[y * sw + (x + 1)];
        const bl = alphaBlur[(y + 1) * sw + (x - 1)];
        const bc = alphaBlur[(y + 1) * sw + x];
        const br = alphaBlur[(y + 1) * sw + (x + 1)];

        const gx = tr + 2 * mr + br - (tl + 2 * ml + bl);
        const gy = bl + 2 * bc + br - (tl + 2 * tc + tr);
        const mag = Math.hypot(gx, gy);
        if (mag < 1e-2) continue;

        const nx = -gx / mag;
        const ny = -gy / mag;

        const gx2 = alphaBlur[y * sw + (x + 2)] - alphaBlur[y * sw + (x - 2)];
        const gy2 = alphaBlur[(y + 2) * sw + x] - alphaBlur[(y - 2) * sw + x];
        const mag2 = Math.hypot(gx2, gy2) + 1e-3;
        const dot = nx * (-gx2 / mag2) + ny * (-gy2 / mag2);
        const curvature = Math.max(0, 1 - dot);

        const upwardFactor = ny < 0 ? 1 + growthBias : 1 - growthBias * 0.45;
        const cornerFactor = 1 + curvature * growthBias * 1.4;
        const score = upwardFactor * cornerFactor * (0.7 + 0.6 * prng());

        edgeCandidates.push({
          emX: (x - REF_PAD) / REF_EM,
          emY: (y - REF_BASELINE) / REF_EM,
          nx,
          ny,
          score,
        });
      }
    }

    if (edgeCandidates.length > 0) {
      const skipChance = charCount > 35 && targetPerChar === 1 ? 0.35 : 0;
      if (prng() < skipChance) continue;

      const minSpacingEm = 0.14;
      const minSpacingSq = minSpacingEm * minSpacingEm;
      const chosen: EdgeCand[] = [];

      let bestIdx = 0;
      for (let c = 1; c < edgeCandidates.length; c++) {
        if (edgeCandidates[c].score > edgeCandidates[bestIdx].score) bestIdx = c;
      }
      chosen.push(edgeCandidates[bestIdx]);

      while (chosen.length < targetPerChar && chosen.length < edgeCandidates.length) {
        let nextIdx = -1;
        let nextWeightedDist = -1;
        for (let c = 0; c < edgeCandidates.length; c++) {
          const cand = edgeCandidates[c];
          let minDistSq = Infinity;
          for (let j = 0; j < chosen.length; j++) {
            const dx = cand.emX - chosen[j].emX;
            const dy = cand.emY - chosen[j].emY;
            const d2 = dx * dx + dy * dy;
            if (d2 < minDistSq) minDistSq = d2;
          }
          const spacingBoost = minDistSq >= minSpacingSq ? 1.0 : (minDistSq / minSpacingSq) * 0.25;
          const val = Math.sqrt(minDistSq) * cand.score * spacingBoost;
          if (val > nextWeightedDist) {
            nextWeightedDist = val;
            nextIdx = c;
          }
        }
        if (nextIdx === -1) break;
        chosen.push(edgeCandidates[nextIdx]);
      }

      for (const pick of chosen) {
        anchors.push({
          emX: pick.emX,
          emY: pick.emY,
          nx: pick.nx,
          ny: pick.ny,
          charIndex: chMeta.index,
          wordIndex: chMeta.wordIndex,
          layer: prng() > 1 - frontProbability ? 'front' : 'back',
        });
      }
    }
  }

  normAnchorCache.set(normKey, anchors);
  return anchors;
}

/**
 * Computes responsive typography layout and transforms the resolution-independent
 * 256px em anchors into the exact target canvas coordinate space.
 */
export function computeTextLayoutAndAnchors(
  text: string,
  fontFamily: string,
  fontWeight: number,
  textAlign: TextAlign,
  canvasWidth: number,
  canvasHeight: number,
  seed: number,
  density: number,
  fontReadyKey = 'ready',
  growthBias = 0.6,
  textScale = 1.0,
  safeHeightRatio = 0.76
): TextLayoutResult {
  const cleanText = text.length > 0 ? text : ' ';
  const cacheKey = `${cleanText}|${fontFamily}|${fontWeight}|${textAlign}|${canvasWidth}x${canvasHeight}|${seed}|${density.toFixed(2)}|${growthBias.toFixed(2)}|${textScale.toFixed(2)}|${safeHeightRatio.toFixed(2)}|${fontReadyKey}`;
  const cached = layoutCache.get(cacheKey);
  if (cached) return cached;

  if (layoutCache.size > 40) {
    const firstKey = layoutCache.keys().next().value;
    if (firstKey) layoutCache.delete(firstKey);
  }

  const offscreen = document.createElement('canvas');
  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    return { lines: [], chars: [], anchors: [], fontSize: 120, fontWeight, totalWidth: 0 };
  }

  const rawLines = cleanText.split('\n');
  const lines: string[] = [];
  const totalLen = cleanText.replace(/\s+/g, ' ').trim().length;
  const isPortrait = canvasWidth < canvasHeight;
  const maxCharsPerLine =
    totalLen <= 16
      ? isPortrait ? 8 : 14
      : totalLen <= 50
      ? isPortrait ? 14 : 24
      : isPortrait ? 20 : 34;

  for (const raw of rawLines) {
    if (raw.length <= maxCharsPerLine) {
      lines.push(raw);
    } else {
      const words = raw.split(' ');
      let current = '';
      for (const word of words) {
        if ((current + ' ' + word).trim().length <= maxCharsPerLine) {
          current = (current + ' ' + word).trim();
        } else {
          if (current) lines.push(current);
          current = word;
        }
      }
      if (current) lines.push(current);
    }
  }

  let fontSize = Math.min(canvasWidth * 0.34, canvasHeight * Math.min(0.44, safeHeightRatio * 0.62)) * textScale;
  if (lines.length > 1) {
    fontSize = Math.min(fontSize, ((canvasHeight * Math.min(0.7, safeHeightRatio)) / (lines.length * 1.24)) * textScale);
  }

  const maxTargetWidth = canvasWidth * Math.min(0.88, 0.78 * Math.max(0.85, textScale));
  const maxTargetHeight = canvasHeight * safeHeightRatio;
  const minFont = canvasHeight * 0.03;
  for (let attempt = 0; attempt < 14; attempt++) {
    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    let widest = 0;
    for (const line of lines) {
      widest = Math.max(widest, ctx.measureText(line).width);
    }
    const blockH = lines.length * fontSize * (lines.length > 2 ? 1.28 : 1.08);
    if ((widest <= maxTargetWidth && blockH <= maxTargetHeight) || fontSize <= minFont) break;
    const wScale = widest > maxTargetWidth ? maxTargetWidth / widest : 1;
    const hScale = blockH > maxTargetHeight ? maxTargetHeight / blockH : 1;
    fontSize *= Math.min(wScale, hScale);
  }

  const lineHeight = fontSize * (lines.length > 2 ? 1.28 : 1.08);
  const totalBlockHeight = lines.length * lineHeight;
  const startY = canvasHeight / 2 - totalBlockHeight / 2 + lineHeight * 0.76;

  const lineLayouts: LineLayout[] = [];
  const chars: CharLayout[] = [];
  const charsByIndex = new Map<number, CharLayout>();
  let globalIndex = 0;
  let wordIndex = 0;
  let maxLineWidth = 0;

  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  const lineWidths = lines.map((l) => ctx.measureText(l).width);
  for (const lw of lineWidths) maxLineWidth = Math.max(maxLineWidth, lw);
  const blockLeft = canvasWidth / 2 - maxLineWidth / 2;

  lines.forEach((line, lineIdx) => {
    const lineWidth = lineWidths[lineIdx];
    let lineX = canvasWidth / 2 - lineWidth / 2;
    if (textAlign === 'left') lineX = blockLeft;
    else if (textAlign === 'right') lineX = blockLeft + (maxLineWidth - lineWidth);

    const baselineY = startY + lineIdx * lineHeight;
    lineLayouts.push({ text: line, x: lineX, y: baselineY, width: lineWidth });

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const prefixW = i === 0 ? 0 : ctx.measureText(line.slice(0, i)).width;
      const nextPrefixW = ctx.measureText(line.slice(0, i + 1)).width;
      const charW = Math.max(1, nextPrefixW - prefixW);

      if (ch === ' ') {
        wordIndex++;
      } else {
        const cl: CharLayout = {
          char: ch,
          index: globalIndex,
          wordIndex,
          x: lineX + prefixW,
          y: baselineY,
          width: charW,
          height: fontSize * 0.78,
          fontSize,
        };
        chars.push(cl);
        charsByIndex.set(cl.index, cl);
      }
      globalIndex++;
    }
    wordIndex++;
  });

  const normAnchors = getNormalizedAnchors(
    cleanText,
    chars.map((c) => ({ char: c.char, index: c.index, wordIndex: c.wordIndex })),
    fontFamily,
    fontWeight,
    seed,
    density,
    growthBias,
    fontReadyKey
  );

  const anchors: GlyphAnchor[] = [];
  for (const na of normAnchors) {
    const ch = charsByIndex.get(na.charIndex);
    if (!ch) continue;
    anchors.push({
      x: ch.x + na.emX * ch.fontSize,
      y: ch.y + na.emY * ch.fontSize,
      nx: na.nx,
      ny: na.ny,
      charIndex: na.charIndex,
      wordIndex: na.wordIndex,
      layer: na.layer,
    });
  }

  const result: TextLayoutResult = {
    lines: lineLayouts,
    chars,
    anchors,
    fontSize,
    fontWeight,
    totalWidth: maxLineWidth,
  };
  layoutCache.set(cacheKey, result);
  return result;
}
