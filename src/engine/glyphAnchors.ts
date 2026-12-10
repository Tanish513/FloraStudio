import { CharLayout, GlyphAnchor } from '../types';
import { hashString, mulberry32 } from './prng';

export interface TextLayoutResult {
  chars: CharLayout[];
  anchors: GlyphAnchor[];
  fontSize: number;
  totalWidth: number;
}

const anchorCache = new Map<string, TextLayoutResult>();

/**
 * Computes responsive typography layout and samples edge/stroke anchor points
 * from an offscreen canvas so any Google Font or custom uploaded FontFace works seamlessly.
 */
export function computeTextLayoutAndAnchors(
  text: string,
  fontFamily: string,
  canvasWidth: number,
  canvasHeight: number,
  seed: number,
  density: number
): TextLayoutResult {
  const cleanText = text.length > 0 ? text : ' ';
  const cacheKey = `${cleanText}|${fontFamily}|${canvasWidth}x${canvasHeight}|${seed}|${density.toFixed(2)}`;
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
    return { chars: [], anchors: [], fontSize: 120, totalWidth: 0 };
  }

  // Split into lines if text is long or contains newlines
  const rawLines = cleanText.split('\n');
  const lines: string[] = [];
  const maxCharsPerLine = canvasWidth < canvasHeight ? 8 : 14;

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

  // Determine ideal font size to fit nicely within ~76% width and ~65% height
  let fontSize = Math.min(canvasWidth * 0.24, canvasHeight * 0.34);
  if (lines.length > 1) {
    fontSize = Math.min(fontSize, (canvasHeight * 0.68) / (lines.length * 1.15));
  }

  const maxTargetWidth = canvasWidth * 0.78;
  for (let attempt = 0; attempt < 12; attempt++) {
    ctx.font = `900 ${fontSize}px ${fontFamily}`;
    let widest = 0;
    for (const line of lines) {
      widest = Math.max(widest, ctx.measureText(line).width);
    }
    if (widest <= maxTargetWidth || fontSize <= 28) break;
    fontSize *= maxTargetWidth / widest;
  }

  const lineHeight = fontSize * 1.12;
  const totalBlockHeight = lines.length * lineHeight;
  const startY = canvasHeight / 2 - totalBlockHeight / 2 + lineHeight * 0.76;

  const chars: CharLayout[] = [];
  let globalIndex = 0;
  let wordIndex = 0;
  let maxLineWidth = 0;

  ctx.font = `900 ${fontSize}px ${fontFamily}`;
  lines.forEach((line, lineIdx) => {
    const lineWidth = ctx.measureText(line).width;
    maxLineWidth = Math.max(maxLineWidth, lineWidth);
    let cursorX = canvasWidth / 2 - lineWidth / 2;
    const baselineY = startY + lineIdx * lineHeight;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const metrics = ctx.measureText(ch);
      const charW = metrics.width;
      if (ch === ' ') {
        wordIndex++;
      } else {
        chars.push({
          char: ch,
          index: globalIndex,
          wordIndex,
          x: cursorX,
          y: baselineY,
          width: charW,
          height: fontSize * 0.78,
          fontSize,
        });
      }
      cursorX += charW;
      globalIndex++;
    }
    wordIndex++;
  });

  // Sample edge anchor points per character on a small local canvas
  const anchors: GlyphAnchor[] = [];
  const prng = mulberry32(seed ^ hashString(cleanText));
  const targetPerChar = Math.max(4, Math.round(10 * density));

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
    ctx.font = `900 ${chLayout.fontSize}px ${fontFamily}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(chLayout.char, pad, chLayout.fontSize * 0.92 + pad);
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, sw, sh).data;
    const edgeCandidates: { x: number; y: number; nx: number; ny: number }[] = [];

    for (let y = 1; y < sh - 1; y += 2) {
      for (let x = 1; x < sw - 1; x += 2) {
        const alpha = imgData[(y * sw + x) * 4 + 3];
        if (alpha > 128) {
          const left = imgData[(y * sw + (x - 1)) * 4 + 3];
          const right = imgData[(y * sw + (x + 1)) * 4 + 3];
          const up = imgData[((y - 1) * sw + x) * 4 + 3];
          const down = imgData[((y + 1) * sw + x) * 4 + 3];

          if (left < 128 || right < 128 || up < 128 || down < 128) {
            let nx = (left < 128 ? -1 : 0) + (right < 128 ? 1 : 0);
            let ny = (up < 128 ? -1 : 0) + (down < 128 ? 1 : 0);
            const len = Math.hypot(nx, ny) || 1;
            nx /= len;
            ny /= len;

            const worldX = chLayout.x - pad + x / scaleFactor;
            const worldY = chLayout.y - chLayout.fontSize * 0.92 - pad + y / scaleFactor;
            edgeCandidates.push({ x: worldX, y: worldY, nx, ny });
          }
        }
      }
    }

    if (edgeCandidates.length > 0) {
      for (let k = 0; k < targetPerChar; k++) {
        const pick = edgeCandidates[Math.floor(prng() * edgeCandidates.length)];
        anchors.push({
          x: pick.x,
          y: pick.y,
          nx: pick.nx,
          ny: pick.ny,
          charIndex: chLayout.index,
          wordIndex: chLayout.wordIndex,
          layer: prng() > 0.48 ? 'front' : 'back',
        });
      }
    }
  }

  const result: TextLayoutResult = {
    chars,
    anchors,
    fontSize,
    totalWidth: maxLineWidth,
  };
  anchorCache.set(cacheKey, result);
  return result;
}
