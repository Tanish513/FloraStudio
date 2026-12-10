import JSZip from 'jszip';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { RenderConfig } from '../types';
import { renderScene, triggerDownloadBlob } from '../engine/gardenEngine';

export async function exportLoopVideo(
  config: RenderConfig,
  width: number,
  height: number,
  fps: number,
  durationSec: number,
  onProgress: (pct: number, label: string) => void
): Promise<'mp4' | 'webm'> {
  // Ensure even dimensions for H.264
  const encW = width % 2 === 0 ? width : width - 1;
  const encH = height % 2 === 0 ? height : height - 1;
  const totalFrames = Math.max(1, Math.round(fps * durationSec));

  const offscreen = document.createElement('canvas');
  offscreen.width = encW;
  offscreen.height = encH;
  const ctx = offscreen.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D canvas for export');

  const canWebCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

  if (canWebCodecs) {
    try {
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

      const encoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => console.error('VideoEncoder error:', e),
      });

      encoder.configure({
        codec: 'avc1.4d002a',
        width: encW,
        height: encH,
        bitrate: encW >= 2560 ? 12_000_000 : 6_000_000,
        framerate: fps,
      });

      for (let i = 0; i < totalFrames; i++) {
        const phase = i / totalFrames;
        renderScene(ctx, config, { width: encW, height: encH, phase });

        const timestampUs = Math.round((i / fps) * 1_000_000);
        const frame = new VideoFrame(offscreen, {
          timestamp: timestampUs,
          duration: Math.round(1_000_000 / fps),
        });
        encoder.encode(frame, { keyFrame: i % fps === 0 });
        frame.close();

        if (i % 5 === 0 || i === totalFrames - 1) {
          onProgress(Math.round(((i + 1) / totalFrames) * 95), `Encoding MP4 frame ${i + 1}/${totalFrames}...`);
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      onProgress(98, 'Finalizing MP4 container...');
      await encoder.flush();
      muxer.finalize();

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      triggerDownloadBlob(blob, `floratype-live-${encW}x${encH}.mp4`);
      onProgress(100, 'MP4 downloaded!');
      return 'mp4';
    } catch (err) {
      console.warn('WebCodecs MP4 failed, falling back to WebM MediaRecorder:', err);
    }
  }

  // Fallback: MediaRecorder WebM
  const stream = offscreen.captureStream(fps);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start();
  for (let i = 0; i < totalFrames; i++) {
    const phase = i / totalFrames;
    renderScene(ctx, config, { width: encW, height: encH, phase });
    onProgress(Math.round(((i + 1) / totalFrames) * 95), `Recording WebM frame ${i + 1}/${totalFrames}...`);
    await new Promise((r) => setTimeout(r, 1000 / fps));
  }
  recorder.stop();
  await donePromise;

  const blob = new Blob(chunks, { type: 'video/webm' });
  triggerDownloadBlob(blob, `floratype-live-${encW}x${encH}.webm`);
  onProgress(100, 'WebM downloaded!');
  return 'webm';
}

export async function exportPngFramesZip(
  config: RenderConfig,
  width: number,
  height: number,
  fps: number,
  durationSec: number,
  onProgress: (pct: number, label: string) => void
) {
  const totalFrames = Math.max(1, Math.round(fps * durationSec));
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
      zip.file(`frame_${num}.png`, blob);
    }
    if (i % 4 === 0 || i === totalFrames - 1) {
      onProgress(Math.round(((i + 1) / totalFrames) * 85), `Rendering frame ${i + 1}/${totalFrames}...`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress(92, 'Compressing ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownloadBlob(zipBlob, `floratype-frames-${width}x${height}.zip`);
  onProgress(100, 'PNG sequence downloaded!');
}
