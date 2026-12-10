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

const anchorCache = new Map<string, TextLayoutResult>();

export function clearAnchorCache() {
  anchorCache.clear();
}

/**
 * Computes responsive typography layout and samples edge/stroke anchor points
 * from an offscreen canvas so any Google Font or custom uploaded FontFace works seamlessly.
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
  growthBias = 0.6
): TextLayoutResult {
  const cleanText = text.length > 0 ? text : ' ';
  const cacheKey = `${cleanText}|${fontFamily}|${fontWeight}|${textAlign}|${canvasWidth}x${canvasHeight}|${seed}|${density.toFixed(2)}|${growthBias.toFixed(2)}|${fontReadyKey}`;
  const cached = anchorCache.get(cacheKey);
  if (cached) return cached;

  // Keep cache bounded
  if (anchorCache.size > 40) {
    const firstKey = anchorCache.keys().next().value;
    if (firstKey) anchorCache.delete(firstKey);
  }

  const offscreen = document.createElement('canvas');
  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    return { lines: [], chars: [], anchors: [], fontSize: 120, fontWeight, totalWidth: 0 };
  }

  // Split into lines if text is long or contains newlines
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

  // Determine ideal font size to fit nicely within ~80% width and ~72% height
  let fontSize = Math.min(canvasWidth * 0.22, canvasHeight * 0.32);
  if (lines.length > 1) {
    fontSize = Math.min(fontSize, (canvasHeight * 0.72) / (lines.length * 1.24));
  }

  const maxTargetWidth = canvasWidth * 0.8;
  for (let attempt = 0; attempt < 14; attempt++) {
    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    let widest = 0;
    for (const line of lines) {
      widest = Math.max(widest, ctx.measureText(line).width);
    }
    if (widest <= maxTargetWidth || fontSize <= 18) break;
    fontSize *= maxTargetWidth / widest;
  }

  const lineHeight = fontSize * (lines.length > 2 ? 1.28 : 1.08);
  const totalBlockHeight = lines.length * lineHeight;
  const startY = canvasHeight / 2 - totalBlockHeight / 2 + lineHeight * 0.76;

  const lineLayouts: LineLayout[] = [];
  const chars: CharLayout[] = [];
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
      // Use cumulative prefix width so kerning pairs match whole-line fillText exactly
      const prefixW = i === 0 ? 0 : ctx.measureText(line.slice(0, i)).width;
      const nextPrefixW = ctx.measureText(line.slice(0, i + 1)).width;
      const charW = Math.max(1, nextPrefixW - prefixW);

      if (ch === ' ') {
        wordIndex++;
      } else {
        chars.push({
          char: ch,
          index: globalIndex,
          wordIndex,
          x: lineX + prefixW,
          y: baselineY,
          width: charW,
          height: fontSize * 0.78,
          fontSize,
        });
      }
      globalIndex++;
    }
    wordIndex++;
  });

  // Sample edge anchor points per character on a small local canvas
  // Adaptive budget: keep total anchors clean (~90-140 max) so paragraphs never turn into a tangled mess
  const anchors: GlyphAnchor[] = [];
  const prng = mulberry32(seed ^ hashString(cleanText));
  const charCount = Math.max(1, chars.length);
  const maxTotalAnchors = Math.round(115 * density);
  const rawPerChar = Math.round(10 * density);
  const targetPerChar = Math.max(1, Math.min(rawPerChar, Math.floor(maxTotalAnchors / charCount)));
  const frontProbability = charCount > 22 ? 0.22 : 0.48;

  for (const chLayout of chars) {
    const pad = 12;
    const sampleW = Math.max(24, Math.ceil(chLayout.width + pad * 2));
    const sampleH = Math.max(24, Math.ceil(chLayout.fontSize * 1.2 + pad * 2));
    const scaleFactor = Math.min(1, 140 / Math.max(sampleW, sampleH));
    const sw = Math.max(16, Math.round(sampleW * scaleFactor));
    const sh = Math.max(16, Math.round(sampleH * scaleFactor));

    offscreen.width = sw;
    offscreen.height = sh;
    ctx.clearRect(0, 0, sw, sh);
    ctx.save();
    ctx.scale(scaleFactor, scaleFactor);
    ctx.font = `${fontWeight} ${chLayout.fontSize}px ${fontFamily}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(chLayout.char, pad, chLayout.fontSize * 0.92 + pad);
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, sw, sh).data;
    // Extract alpha and apply a separable 3px box blur (~1.5px radius) for smooth Sobel normals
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
      x: number;
      y: number;
      nx: number;
      ny: number;
      score: number;
    }
    const edgeCandidates: EdgeCand[] = [];

    for (let y = 2; y < sh - 2; y++) {
      for (let x = 2; x < sw - 2; x++) {
        const a0 = alphaRaw[y * sw + x];
        if (a0 <= 110) continue;
        // Check if on glyph boundary
        const isEdge =
          alphaRaw[y * sw + (x - 1)] < 128 ||
          alphaRaw[y * sw + (x + 1)] < 128 ||
          alphaRaw[(y - 1) * sw + x] < 128 ||
          alphaRaw[(y + 1) * sw + x] < 128;
        if (!isEdge) continue;

        // Sobel gradient on blurred alpha
        const tl = alphaBlur[(y - 1) * sw + (x - 1)];
        const tc = alphaBlur[(y - 1) * sw + x];
        const tr = alphaBlur[(y - 1) * sw + (x + 1)];
        const ml = alphaBlur[y * sw + (x - 1)];
        const mr = alphaBlur[y * sw + (x + 1)];
        const bl = alphaBlur[(y + 1) * sw + (x - 1)];
        const bc = alphaBlur[(y + 1) * sw + x];
        const br = alphaBlur[(y + 1) * sw + (x + 1)];

        const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
        const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
        const mag = Math.hypot(gx, gy);
        // Never allow a zero vector
        if (mag < 1e-2) continue;

        // Outward normal is normalized NEGATIVE gradient of alpha
        const nx = -gx / mag;
        const ny = -gy / mag;

        // Local curvature proxy: gradient magnitude difference vs 2px neighbors
        const gx2 = alphaBlur[y * sw + (x + 2)] - alphaBlur[y * sw + (x - 2)];
        const gy2 = alphaBlur[(y + 2) * sw + x] - alphaBlur[(y - 2) * sw + x];
        const mag2 = Math.hypot(gx2, gy2) + 1e-3;
        const dot = (nx * (-gx2 / mag2) + ny * (-gy2 / mag2));
        const curvature = Math.max(0, 1 - dot); // higher at terminals/corners

        // Upward bias (ny < 0 -> up) + curvature weight scaled by growthBias
        const upwardFactor = ny < 0 ? 1 + growthBias : 1 - growthBias * 0.45;
        const cornerFactor = 1 + curvature * growthBias * 1.4;
        const score = upwardFactor * cornerFactor * (0.7 + 0.6 * prng());

        const worldX = chLayout.x - pad + x / scaleFactor;
        const worldY = chLayout.y - chLayout.fontSize * 0.92 - pad + y / scaleFactor;
        edgeCandidates.push({ x: worldX, y: worldY, nx, ny, score });
      }
    }

    if (edgeCandidates.length > 0) {
      const skipChance = charCount > 35 && targetPerChar === 1 ? 0.35 : 0;
      if (prng() < skipChance) continue;

      // Farthest-point / Poisson-disc style sampling weighted by preference score
      const minSpacing = Math.max(6, chLayout.fontSize * 0.14);
      const minSpacingSq = minSpacing * minSpacing;
      const chosen: EdgeCand[] = [];

      // Pick highest-scoring first candidate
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
            const dx = cand.x - chosen[j].x;
            const dy = cand.y - chosen[j].y;
            const d2 = dx * dx + dy * dy;
            if (d2 < minDistSq) minDistSq = d2;
          }
          // Prefer candidates at least minSpacing away, modulated by preference score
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
          x: pick.x,
          y: pick.y,
          nx: pick.nx,
          ny: pick.ny,
          charIndex: chLayout.index,
          wordIndex: chLayout.wordIndex,
          layer: prng() > 1 - frontProbability ? 'front' : 'back',
        });
      }
    }
  }

  const result: TextLayoutResult = {
    lines: lineLayouts,
    chars,
    anchors,
    fontSize,
    fontWeight,
    totalWidth: maxLineWidth,
  };
  anchorCache.set(cacheKey, result);
  return result;
}
