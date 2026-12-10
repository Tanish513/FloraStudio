import { RenderConfig } from '../types';
import { renderScene, triggerDownloadBlob } from '../engine/gardenEngine';

function u32le(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n >>> 0, true);
  return b;
}

function u24le(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff]);
}

function makeRiffChunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.length % 2;
  const out = new Uint8Array(8 + data.length + pad);
  for (let i = 0; i < 4; i++) out[i] = fourcc.charCodeAt(i);
  out.set(u32le(data.length), 4);
  out.set(data, 8);
  return out;
}

function extractWebpPayload(webpBytes: Uint8Array): Uint8Array | null {
  // Parse RIFF .... WEBP chunks and extract VP8 or VP8L bitstream
  if (webpBytes.length < 12) return null;
  let pos = 12;
  while (pos + 8 <= webpBytes.length) {
    const tag = String.fromCharCode(webpBytes[pos], webpBytes[pos + 1], webpBytes[pos + 2], webpBytes[pos + 3]);
    const len = new DataView(webpBytes.buffer, webpBytes.byteOffset + pos + 4, 4).getUint32(0, true);
    if (tag === 'VP8 ' || tag === 'VP8L') {
      return webpBytes.subarray(pos, pos + 8 + len + (len % 2));
    }
    pos += 8 + len + (len % 2);
  }
  return null;
}

/**
 * Exports an Animated WebP container (RIFF WEBP + VP8X + ANIM + ANMF) for short loops.
 */
export async function exportAnimatedWebp(
  config: RenderConfig,
  width: number,
  height: number,
  fps: number,
  effectiveDurationSec: number,
  onProgress: (pct: number, label: string) => void
) {
  const totalFrames = Math.max(2, Math.min(75, Math.round(fps * effectiveDurationSec)));
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas for WebP');

  const delayMs = Math.max(10, Math.round(1000 / fps));
  const chunks: Uint8Array[] = [];

  // VP8X chunk (10 bytes: flags=0x02 animation, canvasW-1, canvasH-1)
  const vp8x = new Uint8Array(10);
  vp8x[0] = 0x02;
  vp8x.set(u24le(width - 1), 4);
  vp8x.set(u24le(height - 1), 7);
  chunks.push(makeRiffChunk('VP8X', vp8x));

  // ANIM chunk (6 bytes: BGRA=0, loopCount=0 infinite)
  const anim = new Uint8Array(6);
  chunks.push(makeRiffChunk('ANIM', anim));

  for (let i = 0; i < totalFrames; i++) {
    const phase = i / totalFrames;
    renderScene(ctx, config, { width, height, phase, introProgress: 1 });
    const blob = await new Promise<Blob | null>((r) => offscreen.toBlob(r, 'image/webp', 0.92));
    if (!blob) throw new Error('Browser could not encode WebP frame');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const payload = extractWebpPayload(bytes);
    if (!payload) throw new Error('WebP encoder unavailable in this browser');

    // ANMF header (16 bytes) + payload
    const anmf = new Uint8Array(16 + payload.length);
    anmf.set(u24le(width - 1), 6);
    anmf.set(u24le(height - 1), 9);
    anmf.set(u24le(delayMs), 12);
    anmf[15] = 0x02; // blend=none
    anmf.set(payload, 16);
    chunks.push(makeRiffChunk('ANMF', anmf));

    if (i % 4 === 0 || i === totalFrames - 1) {
      onProgress(Math.round(((i + 1) / totalFrames) * 95), `Encoding WebP frame ${i + 1}/${totalFrames}...`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const bodyLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(12 + bodyLen);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  out.set(u32le(4 + bodyLen), 4);
  out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  let offset = 12;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }

  triggerDownloadBlob(new Blob([out], { type: 'image/webp' }), `floratype-animated-${width}x${height}.webp`);
  onProgress(100, 'Animated WebP downloaded!');
}

/**
 * Palette-optimised GIF89a encoder (6-7-6 RGB palette = 252 colors + LZW compression) for short loops.
 */
function encodeLzwFrame(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const bytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const pushBits = (code: number, size: number) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map<number, number>();

  const reset = () => {
    dict = new Map();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  pushBits(clearCode, codeSize);
  let prefix = indices[0];

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
    } else {
      pushBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) codeSize++;
      } else {
        pushBits(clearCode, codeSize);
        reset();
      }
      prefix = k;
    }
  }
  pushBits(prefix, codeSize);
  pushBits(eoiCode, codeSize);
  if (bitCount > 0) bytes.push(bitBuf & 0xff);

  // Split into <=255-byte GIF sub-blocks
  const subBlocks: number[] = [minCodeSize];
  for (let i = 0; i < bytes.length; i += 255) {
    const slice = bytes.slice(i, i + 255);
    subBlocks.push(slice.length, ...slice);
  }
  subBlocks.push(0); // block terminator
  return new Uint8Array(subBlocks);
}

export async function exportAnimatedGif(
  config: RenderConfig,
  width: number,
  height: number,
  fps: number,
  effectiveDurationSec: number,
  onProgress: (pct: number, label: string) => void
) {
  const gifW = Math.min(720, width);
  const gifH = Math.max(2, Math.round((gifW / width) * height));
  const totalFrames = Math.max(2, Math.min(60, Math.round(Math.min(20, fps) * effectiveDurationSec)));
  const delayCs = Math.max(2, Math.round(100 / Math.min(20, fps)));

  const offscreen = document.createElement('canvas');
  offscreen.width = gifW;
  offscreen.height = gifH;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not initialize 2D canvas for GIF');

  // Build 256-color RGB 6x7x6 palette (252 entries + 4 grays)
  const paletteBytes = new Uint8Array(256 * 3);
  let pIdx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 6; b++) {
        paletteBytes[pIdx++] = Math.round((r * 255) / 5);
        paletteBytes[pIdx++] = Math.round((g * 255) / 6);
        paletteBytes[pIdx++] = Math.round((b * 255) / 5);
      }
    }
  }

  const parts: Uint8Array[] = [];
  // Header + Logical Screen Descriptor (256 global colors)
  parts.push(new TextEncoder().encode('GIF89a'));
  const lsd = new Uint8Array(7);
  new DataView(lsd.buffer).setUint16(0, gifW, true);
  new DataView(lsd.buffer).setUint16(2, gifH, true);
  lsd[4] = 0xf7; // Global Color Table flag + 8-bit color + size 7 (256)
  parts.push(lsd, paletteBytes);

  // Netscape 2.0 infinite loop extension
  parts.push(new Uint8Array([0x21, 0xff, 0x0b, ...new TextEncoder().encode('NETSCAPE2.0'), 0x03, 0x01, 0x00, 0x00, 0x00]));

  const indices = new Uint8Array(gifW * gifH);
  for (let f = 0; f < totalFrames; f++) {
    const phase = f / totalFrames;
    renderScene(ctx, config, { width: gifW, height: gifH, phase, introProgress: 1 });
    const rgba = ctx.getImageData(0, 0, gifW, gifH).data;

    for (let i = 0; i < indices.length; i++) {
      const r = Math.min(5, Math.round((rgba[i * 4] * 5) / 255));
      const g = Math.min(6, Math.round((rgba[i * 4 + 1] * 6) / 255));
      const b = Math.min(5, Math.round((rgba[i * 4 + 2] * 5) / 255));
      indices[i] = r * 42 + g * 6 + b;
    }

    // Graphic Control Extension
    const gce = new Uint8Array([0x21, 0xf9, 0x04, 0x04, delayCs & 0xff, (delayCs >> 8) & 0xff, 0x00, 0x00]);
    const imgDesc = new Uint8Array(10);
    imgDesc[0] = 0x2c;
    new DataView(imgDesc.buffer).setUint16(5, gifW, true);
    new DataView(imgDesc.buffer).setUint16(7, gifH, true);

    parts.push(gce, imgDesc, encodeLzwFrame(indices, 8));

    if (f % 3 === 0 || f === totalFrames - 1) {
      onProgress(Math.round(((f + 1) / totalFrames) * 95), `Encoding GIF frame ${f + 1}/${totalFrames}...`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  parts.push(new Uint8Array([0x3b])); // GIF trailer
  triggerDownloadBlob(new Blob(parts as BlobPart[], { type: 'image/gif' }), `floratype-animated-${gifW}x${gifH}.gif`);
  onProgress(100, 'Animated GIF downloaded!');
}
