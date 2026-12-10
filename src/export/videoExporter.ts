import JSZip from 'jszip';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { ExportQuality, RenderConfig } from '../types';
import { renderScene, triggerDownloadBlob } from '../engine/gardenEngine';

export interface VideoExportResult {
  format: 'mp4' | 'webm';
  codec: string;
  note: string;
}

const QUALITY_MULT: Record<ExportQuality, number> = {
  standard: 0.75,
  high: 1.0,
  max: 1.4,
};

async function selectSupportedCodec(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return null;
  }

  const pixels = width * height;
  const candidates =
    pixels <= 2_073_600
      ? ['avc1.640028', 'avc1.4d002a', 'avc1.42E01E']
      : ['avc1.640033', 'avc1.4d0033', 'avc1.64002a', 'avc1.4d002a'];

  for (const codec of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        latencyMode: 'quality',
      });
      if (support.supported) return codec;
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function exportLoopVideo(
  config: RenderConfig,
  width: number,
  height: number,
  fps: number,
  effectiveDurationSec: number,
  loopCount: 1 | 2 | 3,
  quality: ExportQuality,
  onProgress: (pct: number, label: string) => void
): Promise<VideoExportResult> {
  // Ensure even dimensions for H.264
  const encW = width % 2 === 0 ? width : width - 1;
  const encH = height % 2 === 0 ? height : height - 1;
  const framesPerLoop = Math.max(1, Math.round(fps * effectiveDurationSec));
  const totalFrames = framesPerLoop * loopCount;

  const pixels = encW * encH;
  const baseBitrate = pixels > 2_073_600 ? 40_000_000 : 16_000_000;
  const bitrate = Math.round(baseBitrate * (fps / 30) * QUALITY_MULT[quality]);

  const offscreen = document.createElement('canvas');
  offscreen.width = encW;
  offscreen.height = encH;
  const ctx = offscreen.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas for export');

  const selectedCodec = await selectSupportedCodec(encW, encH, fps, bitrate);

  if (selectedCodec && typeof VideoFrame !== 'undefined') {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width: encW,
        height: encH,
      },
      fastStart: 'in-memory',
    });

    let encoderError: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => {
        encoderError = e instanceof Error ? e : new Error(String(e));
      },
    });

    encoder.configure({
      codec: selectedCodec,
      width: encW,
      height: encH,
      bitrate,
      framerate: fps,
      latencyMode: 'quality',
    });

    for (let i = 0; i < totalFrames; i++) {
      if (encoderError) throw encoderError;
      while (encoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 4));
      }

      const phase = (i % framesPerLoop) / framesPerLoop;
      renderScene(ctx, config, { width: encW, height: encH, phase });

      const timestampUs = Math.round((i / fps) * 1_000_000);
      const frame = new VideoFrame(offscreen, {
        timestamp: timestampUs,
        duration: Math.round(1_000_000 / fps),
      });
      encoder.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();

      if (i % 5 === 0 || i === totalFrames - 1) {
        onProgress(
          Math.round(((i + 1) / totalFrames) * 95),
          `Encoding MP4 (${selectedCodec}) ${i + 1}/${totalFrames}...`
        );
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress(98, 'Finalizing MP4 container...');
    await encoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    triggerDownloadBlob(blob, `floratype-live-${encW}x${encH}.mp4`);
    const note = `Encoded via WebCodecs (${selectedCodec}, ${Math.round(bitrate / 1_000_000)} Mbps)`;
    onProgress(100, note);
    return { format: 'mp4', codec: selectedCodec, note };
  }

  // Fallback: MediaRecorder WebM
  const stream = offscreen.captureStream(fps);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start();
  for (let i = 0; i < totalFrames; i++) {
    const phase = (i % framesPerLoop) / framesPerLoop;
    renderScene(ctx, config, { width: encW, height: encH, phase });
    onProgress(Math.round(((i + 1) / totalFrames) * 95), `Recording WebM fallback ${i + 1}/${totalFrames}...`);
    await new Promise((r) => setTimeout(r, 1000 / fps));
  }
  recorder.stop();
  await donePromise;

  const blob = new Blob(chunks, { type: 'video/webm' });
  triggerDownloadBlob(blob, `floratype-live-${encW}x${encH}.webm`);
  const note = `WebCodecs unavailable; exported via MediaRecorder (${mimeType})`;
  onProgress(100, note);
  return { format: 'webm', codec: mimeType, note };
}

export async function exportPngFramesZip(
  config: RenderConfig,
  width: number,
  height: number,
  fps: number,
  effectiveDurationSec: number,
  onProgress: (pct: number, label: string) => void
) {
  const totalFrames = Math.max(1, Math.round(fps * effectiveDurationSec));
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas');

  const zip = new JSZip();
  for (let i = 0; i < totalFrames; i++) {
    const phase = i / totalFrames;
    renderScene(ctx, config, { width, height, phase });
    const blob = await new Promise<Blob | null>((resolve) => offscreen.toBlob(resolve, 'image/png'));
    if (blob) {
      const num = String(i + 1).padStart(4, '0');
      // Use STORE compression for PNGs (already compressed) to keep memory & CPU bounded
      zip.file(`frame_${num}.png`, blob, { compression: 'STORE' });
    }
    if (i % 4 === 0 || i === totalFrames - 1) {
      onProgress(Math.round(((i + 1) / totalFrames) * 85), `Rendering frame ${i + 1}/${totalFrames}...`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress(92, 'Compressing ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob', streamFiles: true });
  triggerDownloadBlob(zipBlob, `floratype-frames-${width}x${height}.zip`);
  onProgress(100, 'PNG sequence downloaded!');
}
