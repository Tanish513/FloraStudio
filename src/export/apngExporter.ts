import { RenderConfig } from '../types';
import { renderScene, triggerDownloadBlob } from '../engine/gardenEngine';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc, false);
  return out;
}

function extractIdatFromPng(pngBytes: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let offset = 8; // skip PNG signature
  while (offset + 8 <= pngBytes.length) {
    const dv = new DataView(pngBytes.buffer, pngBytes.byteOffset + offset, 8);
    const len = dv.getUint32(0, false);
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    if (type === 'IDAT') {
      parts.push(pngBytes.subarray(offset + 8, offset + 8 + len));
    }
    offset += 12 + len;
  }
  const total = parts.reduce((s, p) => s + p.length, 0);
  const merged = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    merged.set(p, pos);
    pos += p.length;
  }
  return merged;
}

/**
 * Exports a lossless Animated PNG (APNG) for short loops using browser-native PNG encoding.
 */
export async function exportApngLoop(
  config: RenderConfig,
  width: number,
  height: number,
  fps: number,
  effectiveDurationSec: number,
  onProgress: (pct: number, label: string) => void
) {
  const totalFrames = Math.max(2, Math.min(90, Math.round(fps * effectiveDurationSec)));
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas for APNG');

  const chunks: Uint8Array[] = [];
  const pngSig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  chunks.push(pngSig);

  let seq = 0;
  const delayNum = Math.round(1000 / fps);
  const delayDen = 1000;

  for (let i = 0; i < totalFrames; i++) {
    const phase = i / totalFrames;
    renderScene(ctx, config, { width, height, phase });
    const blob = await new Promise<Blob | null>((r) => offscreen.toBlob(r, 'image/png'));
    if (!blob) throw new Error('Failed to encode PNG frame');
    const frameBytes = new Uint8Array(await blob.arrayBuffer());

    if (i === 0) {
      // Copy IHDR from first PNG (bytes 8..33)
      chunks.push(frameBytes.subarray(8, 33));
      const acTL = new Uint8Array(8);
      const acDv = new DataView(acTL.buffer);
      acDv.setUint32(0, totalFrames, false);
      acDv.setUint32(4, 0, false); // infinite loop
      chunks.push(makeChunk('acTL', acTL));
    }

    const fcTL = new Uint8Array(26);
    const fcDv = new DataView(fcTL.buffer);
    fcDv.setUint32(0, seq++, false);
    fcDv.setUint32(4, width, false);
    fcDv.setUint32(8, height, false);
    fcDv.setUint32(12, 0, false);
    fcDv.setUint32(16, 0, false);
    fcDv.setUint16(20, delayNum, false);
    fcDv.setUint16(22, delayDen, false);
    fcTL[24] = 0; // dispose_op
    fcTL[25] = 0; // blend_op
    chunks.push(makeChunk('fcTL', fcTL));

    const idat = extractIdatFromPng(frameBytes);
    if (i === 0) {
      chunks.push(makeChunk('IDAT', idat));
    } else {
      const fdAT = new Uint8Array(4 + idat.length);
      new DataView(fdAT.buffer).setUint32(0, seq++, false);
      fdAT.set(idat, 4);
      chunks.push(makeChunk('fdAT', fdAT));
    }

    if (i % 4 === 0 || i === totalFrames - 1) {
      onProgress(Math.round(((i + 1) / totalFrames) * 95), `Encoding APNG frame ${i + 1}/${totalFrames}...`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  chunks.push(makeChunk('IEND', new Uint8Array(0)));
  const apngBlob = new Blob(chunks as BlobPart[], { type: 'image/apng' });
  triggerDownloadBlob(apngBlob, `floratype-animated-${width}x${height}.png`);
  onProgress(100, 'APNG downloaded!');
}
