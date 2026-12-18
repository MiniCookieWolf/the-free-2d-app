import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { makeCanvas } from './types';

export interface RenderJob {
  width: number;
  height: number;
  /** Draw the full output frame (including any background) into ctx. */
  renderFrame: (index: number, ctx: CanvasRenderingContext2D) => void | Promise<void>;
  totalFrames: number;
  fps: number;
  onProgress?: (fraction: number, stage?: string) => void;
  isCancelled?: () => boolean;
}

export interface VideoResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  method: 'webcodecs' | 'mediarecorder';
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function safeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 64);
  return cleaned || 'untitled';
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas encoding failed'))),
      type,
      quality,
    );
  });
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error ?? new Error('Could not read blob'));
    fr.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return await res.blob();
}

export async function decodeBlob(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* fall through to <img> */
    }
  }
  return await new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image'));
    };
    img.src = url;
  });
}

export function fitSize(w: number, h: number, maxSide: number): { width: number; height: number } {
  const s = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

export function evenSize(w: number, h: number): { width: number; height: number } {
  return { width: Math.max(2, Math.floor(w / 2) * 2), height: Math.max(2, Math.floor(h / 2) * 2) };
}

function yieldToMain() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/* ------------------------------------------------------------------ */
/*  Video export — fast WebCodecs path, real-time MediaRecorder fallback */
/* ------------------------------------------------------------------ */

async function tryWebCodecs(job: RenderJob): Promise<VideoResult | null> {
  const VE: any = (globalThis as any).VideoEncoder;
  const VF: any = (globalThis as any).VideoFrame;
  if (typeof VE === 'undefined' || typeof VF === 'undefined') return null;

  const width = Math.max(2, job.width);
  const height = Math.max(2, job.height);
  const fps = job.fps;
  const bitrate = Math.round(Math.min(12_000_000, Math.max(1_800_000, width * height * fps * 0.16)));

  const candidates = ['avc1.640028', 'avc1.4d0028', 'avc1.42001f'];
  let chosen: string | null = null;
  for (const codec of candidates) {
    try {
      const support = await VE.isConfigSupported({ codec, width, height, bitrate, framerate: fps });
      if (support?.supported) {
        chosen = codec;
        break;
      }
    } catch {
      /* try next candidate */
    }
  }
  if (!chosen) return null;

  try {
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false })!;
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: 'avc', width, height, frameRate: fps },
      fastStart: 'in-memory',
    });
    let encoderError: Error | null = null;
    const encoder = new VE({
      output: (chunk: any, meta: any) => {
        try {
          muxer.addVideoChunk(chunk, meta);
        } catch (err) {
          encoderError = err as Error;
        }
      },
      error: (err: Error) => {
        encoderError = err;
      },
    });
    encoder.configure({ codec: chosen, width, height, bitrate, framerate: fps, latencyMode: 'quality' });

    const gop = Math.max(1, Math.round(fps * 2));
    for (let i = 0; i < job.totalFrames; i++) {
      if (job.isCancelled?.()) throw new Error('Export cancelled');
      if (encoderError) throw encoderError;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      await job.renderFrame(i, ctx);
      ctx.restore();
      const frame = new VF(canvas, {
        timestamp: Math.round((i * 1_000_000) / fps),
        duration: Math.round(1_000_000 / fps),
      });
      encoder.encode(frame, { keyFrame: i % gop === 0 });
      frame.close();
      job.onProgress?.((i + 1) / job.totalFrames, 'Encoding H.264 video');
      if (encoder.encodeQueueSize > 6) {
        await new Promise<void>((resolve) => {
          const onDequeue = () => {
            encoder.removeEventListener?.('dequeue', onDequeue);
            resolve();
          };
          encoder.addEventListener?.('dequeue', onDequeue);
          setTimeout(onDequeue, 60);
        });
      } else if (i % 4 === 0) {
        await yieldToMain();
      }
    }
    await encoder.flush();
    encoder.close();
    if (encoderError) throw encoderError;
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    return { blob, extension: 'mp4', method: 'webcodecs' };
  } catch (err) {
    console.warn('[export] WebCodecs failed, falling back to MediaRecorder', err);
    return null;
  }
}

function pickRecorderMime(): { mime: string; extension: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: { mime: string; extension: 'mp4' | 'webm' }[] = [
    { mime: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
    { mime: 'video/mp4', extension: 'mp4' },
    { mime: 'video/webm;codecs=vp9', extension: 'webm' },
    { mime: 'video/webm;codecs=vp8', extension: 'webm' },
    { mime: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) return c;
    } catch {
      /* continue */
    }
  }
  return null;
}

async function mediaRecorderFallback(job: RenderJob): Promise<VideoResult> {
  const picked = pickRecorderMime();
  if (!picked) throw new Error('This browser cannot record video. Try exporting a GIF instead.');
  const width = Math.max(2, job.width);
  const height = Math.max(2, job.height);
  const fps = job.fps;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  // Prime the surface before capturing.
  ctx.fillStyle = '#101218';
  ctx.fillRect(0, 0, width, height);

  const stream = (canvas as any).captureStream(fps) as MediaStream;
  const bitrate = Math.round(Math.min(12_000_000, Math.max(1_800_000, width * height * fps * 0.16)));
  const recorder = new MediaRecorder(stream, { mimeType: picked.mime, videoBitsPerSecond: bitrate });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start(250);
  const t0 = performance.now();
  const frameMs = 1000 / fps;

  for (let i = 0; i < job.totalFrames; i++) {
    if (job.isCancelled?.()) {
      recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
      await stopped;
      throw new Error('Export cancelled');
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    await job.renderFrame(i, ctx);
    ctx.restore();
    job.onProgress?.((i + 1) / job.totalFrames, 'Recording video (real-time)');
    const target = t0 + (i + 1) * frameMs;
    const wait = target - performance.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
  // Hold the last frame briefly so the recorder picks it up.
  await new Promise((r) => setTimeout(r, Math.max(120, frameMs * 2)));
  recorder.stop();
  stream.getTracks().forEach((t) => t.stop());
  await stopped;
  const blob = new Blob(chunks, { type: picked.mime.split(';')[0] });
  return { blob, extension: picked.extension, method: 'mediarecorder' };
}

export async function exportVideo(job: RenderJob): Promise<VideoResult> {
  const fast = await tryWebCodecs(job);
  if (fast) return fast;
  return await mediaRecorderFallback(job);
}

/* ------------------------------------------------------------------ */
/*  GIF export — gifenc                                                */
/* ------------------------------------------------------------------ */

export interface GifJob {
  width: number;
  height: number;
  renderFrame: (index: number, ctx: CanvasRenderingContext2D) => void | Promise<void>;
  totalFrames: number;
  delayMs: number;
  transparent?: boolean;
  onProgress?: (fraction: number, stage?: string) => void;
  isCancelled?: () => boolean;
}

export async function exportGif(job: GifJob): Promise<Blob> {
  const width = Math.max(1, job.width);
  const height = Math.max(1, job.height);
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const gif = GIFEncoder();
  const transparent = !!job.transparent;

  for (let i = 0; i < job.totalFrames; i++) {
    if (job.isCancelled?.()) throw new Error('Export cancelled');
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    await job.renderFrame(i, ctx);
    ctx.restore();
    const { data } = ctx.getImageData(0, 0, width, height);
    const format = transparent ? 'rgba4444' : 'rgb565';
    const palette = quantize(data, 256, transparent ? { format, oneBitAlpha: true } : { format });
    const index = applyPalette(data, palette, format);
    let transparentIndex = -1;
    if (transparent) {
      for (let p = 0; p < palette.length; p++) {
        if (palette[p].length > 3 && palette[p][3] < 128) {
          transparentIndex = p;
          break;
        }
      }
      // If the palette ended up fully opaque we still write an opaque frame.
      if (transparentIndex < 0) {
        gif.writeFrame(index, width, height, { palette, delay: job.delayMs, repeat: i === 0 ? 0 : undefined });
      } else {
        gif.writeFrame(index, width, height, {
          palette,
          delay: job.delayMs,
          repeat: i === 0 ? 0 : undefined,
          transparent: true,
          transparentIndex,
          dispose: 2,
        });
      }
    } else {
      gif.writeFrame(index, width, height, { palette, delay: job.delayMs, repeat: i === 0 ? 0 : undefined });
    }
    job.onProgress?.((i + 1) / job.totalFrames, 'Encoding GIF');
    if (i % 2 === 0) await yieldToMain();
  }
  gif.finish();
  const bytes = gif.bytes();
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'image/gif',
  });
}
