import JSZip from 'jszip';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { ExportQuality, RenderConfig } from '../types';
import { renderScene, triggerDownloadBlob } from '../engine/gardenEngine';

export interface VideoExportResult {
  format: 'mp4' | 'webm';
  codec: string;
  width: number;
  height: number;
  note: string;
}

const QUALITY_MULT: Record<ExportQuality, number> = {
  standard: 0.75,
  high: 1.0,
  max: 1.4,
};

interface CodecCandidate {
  codec: string;
  muxerCodec: 'avc' | 'hevc' | 'av1';
}

async function selectSupportedCodec(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<CodecCandidate | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return null;
  }

  const pixels = width * height;
  const avcLevelHigh = pixels <= 2_073_600 ? 'avc1.640028' : 'avc1.640033';
  const avcLevelMain = pixels <= 2_073_600 ? 'avc1.4d002a' : 'avc1.4d0033';

  const candidates: CodecCandidate[] = [
    { codec: avcLevelHigh, muxerCodec: 'avc' },
    { codec: avcLevelMain, muxerCodec: 'avc' },
    { codec: 'avc1.42E01E', muxerCodec: 'avc' },
    { codec: 'hvc1.1.6.L120.B0', muxerCodec: 'hevc' },
    { codec: 'av01.0.08M.08', muxerCodec: 'av1' },
  ];

  for (const cand of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: cand.codec,
        width,
        height,
        bitrate,
        framerate: fps,
        bitrateMode: 'variable',
        latencyMode: 'quality',
      });
      if (support.supported) return cand;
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
  supersample: 1 | 2,
  onProgress: (pct: number, label: string) => void
): Promise<VideoExportResult> {
  const encW = width % 2 === 0 ? width : width - 1;
  const encH = height % 2 === 0 ? height : height - 1;
  const framesPerLoop = Math.max(1, Math.round(fps * effectiveDurationSec));
  const totalFrames = framesPerLoop * loopCount;

  const pixels = encW * encH;
  const baseBitrate = pixels > 2_073_600 ? 40_000_000 : 16_000_000;
  const bitrate = Math.round(baseBitrate * (fps / 30) * QUALITY_MULT[quality]);

  // Supersampling: render at 2x when requested and downsample cleanly
  const ss = supersample === 2 && encW <= 1920 ? 2 : 1;
  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = encW * ss;
  renderCanvas.height = encH * ss;
  const rCtx = renderCanvas.getContext('2d');
  if (!rCtx) throw new Error('Could not initialize 2D render canvas for export');

  const encodeCanvas = ss === 1 ? renderCanvas : document.createElement('canvas');
  if (ss > 1) {
    encodeCanvas.width = encW;
    encodeCanvas.height = encH;
  }
  const eCtx = ss === 1 ? rCtx : encodeCanvas.getContext('2d');
  if (!eCtx) throw new Error('Could not initialize 2D encode canvas for export');

  const drawExportFrame = (phase: number) => {
    renderScene(rCtx, config, {
      width: renderCanvas.width,
      height: renderCanvas.height,
      phase,
      introProgress: 1,
    });
    if (ss > 1) {
      eCtx.clearRect(0, 0, encW, encH);
      eCtx.imageSmoothingEnabled = true;
      eCtx.imageSmoothingQuality = 'high';
      eCtx.drawImage(renderCanvas, 0, 0, encW, encH);
    }
  };

  const selected = await selectSupportedCodec(encW, encH, fps, bitrate);

  if (selected && typeof VideoFrame !== 'undefined') {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: selected.muxerCodec,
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
      codec: selected.codec,
      width: encW,
      height: encH,
      bitrate,
      framerate: fps,
      bitrateMode: 'variable',
      latencyMode: 'quality',
    });

    for (let i = 0; i < totalFrames; i++) {
      if (encoderError) throw encoderError;
      while (encoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 4));
      }

      const phase = (i % framesPerLoop) / framesPerLoop;
      drawExportFrame(phase);

      const timestampUs = Math.round((i / fps) * 1_000_000);
      const frame = new VideoFrame(encodeCanvas, {
        timestamp: timestampUs,
        duration: Math.round(1_000_000 / fps),
      });
      encoder.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();

      if (i % 5 === 0 || i === totalFrames - 1) {
        onProgress(
          Math.round(((i + 1) / totalFrames) * 95),
          `Encoding MP4 (${selected.codec}, ${encW}×${encH}${ss > 1 ? ' 2x SS' : ''}) ${i + 1}/${totalFrames}...`
        );
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress(98, 'Finalizing MP4 container (BT.709)...');
    await encoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    triggerDownloadBlob(blob, `floratype-live-${encW}x${encH}.mp4`);
    const note = `MP4 via WebCodecs (${selected.codec}, ${encW}×${encH}, ${Math.round(bitrate / 1_000_000)} Mbps, BT.709${ss > 1 ? ', 2x SS' : ''})`;
    onProgress(100, note);
    return { format: 'mp4', codec: selected.codec, width: encW, height: encH, note };
  }

  // Fallback: MediaRecorder WebM when no H.264/HEVC/AV1 encoder exists
  const stream = encodeCanvas.captureStream(fps);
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
    drawExportFrame(phase);
    onProgress(Math.round(((i + 1) / totalFrames) * 95), `Recording WebM fallback ${i + 1}/${totalFrames}...`);
    await new Promise((r) => setTimeout(r, 1000 / fps));
  }
  recorder.stop();
  await donePromise;

  const blob = new Blob(chunks, { type: 'video/webm' });
  triggerDownloadBlob(blob, `floratype-live-${encW}x${encH}.webm`);
  const note = `No H.264/HEVC/AV1 WebCodecs encoder available; exported WebM (${mimeType}, ${encW}×${encH}) — loop timing is approximate.`;
  onProgress(100, note);
  return { format: 'webm', codec: mimeType, width: encW, height: encH, note };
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
    renderScene(ctx, config, { width, height, phase, introProgress: 1 });
    const blob = await new Promise<Blob | null>((resolve) => offscreen.toBlob(resolve, 'image/png'));
    if (blob) {
      const num = String(i + 1).padStart(4, '0');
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
