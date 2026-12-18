import type { TimelapseStats } from './types';

export const TL_FPS = 10;
export const TL_MAX_SIDE = 1280;
export const TL_MEMORY_BUDGET = 64 * 1024 * 1024;
export const TL_MAX_FRAMES = 360;

export interface TLFrame {
  /** Undo token of the committed action that produced this frame (null for seed frames). */
  token: string | null;
  /** Monotonic capture order used to restore frames in the right place after redo. */
  seq: number;
  workspace?: string;
  label?: string;
  blob: Blob;
  url: string;
  ts: number;
}

export interface TLSeedFrame {
  blob: Blob;
  label?: string;
  workspace?: string;
  seq?: number;
  ts?: number;
}

export interface TLCaptureJob {
  token: string | null;
  seq: number;
  workspace: string;
  label: string;
  /** A private snapshot canvas owned by the job; the recorder releases it after encoding. */
  canvas: HTMLCanvasElement;
}

/**
 * Always-on, change-driven timelapse journal.
 *
 * - The engine calls `enqueue()` once for every committed change. Nothing is
 *   captured while the artwork is idle.
 * - Each capture is bound to the history action that produced it through a
 *   token. `undoToken()` removes that capture from the visible timeline,
 *   `redoToken()` puts it back at its original position, and `dropToken()`
 *   permanently discards captures whose redo branch was cleared.
 * - Captures are compressed WebP blobs, never raw RGBA. Encoding is async but
 *   strictly ordered, so snapping back and forth through history can never
 *   reorder the timeline.
 * - Memory and frame count are bounded; thinning always keeps the first and
 *   the newest capture so the latest recoverable state survives.
 */
export class TimelapseRecorder {
  frames: TLFrame[] = [];
  bytes = 0;
  version = 0;
  memoryBudget = TL_MEMORY_BUDGET;
  maxFrames = TL_MAX_FRAMES;

  private generation = 0;
  private queue: Promise<void> = Promise.resolve();
  private hidden = new Set<string>();
  private dropped = new Set<string>();
  private pending = new Set<string>();
  private archive = new Map<string, TLFrame>();

  constructor(
    private encodeCanvas: (canvas: HTMLCanvasElement) => Promise<Blob>,
    private onChange: () => void,
  ) {}

  /** Queue one capture. The job canvas is owned by the recorder from here on. */
  enqueue(job: TLCaptureJob) {
    if (job.token) this.pending.add(job.token);
    const gen = this.generation;
    this.queue = this.queue
      .then(() => this.process(job, gen))
      .catch((err) => {
        console.warn('[timelapse] capture failed', err);
        try {
          job.canvas.width = 0;
          job.canvas.height = 0;
        } catch {
          /* ignore */
        }
      });
  }

  private async process(job: TLCaptureJob, gen: number) {
    let blob: Blob | null = null;
    try {
      blob = await this.encodeCanvas(job.canvas);
    } catch (err) {
      console.warn('[timelapse] encode failed', err);
    }
    try {
      job.canvas.width = 0;
      job.canvas.height = 0;
    } catch {
      /* ignore */
    }
    if (job.token) this.pending.delete(job.token);
    if (gen !== this.generation || !blob) return;
    const token = job.token;
    if (token && this.dropped.has(token)) {
      this.dropped.delete(token);
      return;
    }
    const rec: TLFrame = {
      token,
      seq: job.seq,
      workspace: job.workspace,
      label: job.label,
      blob,
      url: URL.createObjectURL(blob),
      ts: Date.now(),
    };
    if (token && this.hidden.has(token)) {
      // The action was undone before its capture finished encoding. Keep it
      // archived so a redo can restore the exact same frame without recapture.
      const old = this.archive.get(token);
      if (old) URL.revokeObjectURL(old.url);
      this.archive.set(token, rec);
      return;
    }
    this.insertVisible(rec);
    this.thin();
    this.emit();
  }

  private insertVisible(rec: TLFrame) {
    // Replace an existing copy of the same token if one is somehow visible.
    if (rec.token) {
      const existing = this.frames.findIndex((f) => f.token === rec.token);
      if (existing >= 0) {
        const [old] = this.frames.splice(existing, 1);
        this.bytes -= old.blob.size;
        URL.revokeObjectURL(old.url);
      }
    }
    let i = this.frames.length;
    while (i > 0 && this.frames[i - 1].seq > rec.seq) i--;
    this.frames.splice(i, 0, rec);
    this.bytes += rec.blob.size;
  }

  /** Remove the capture belonging to an undone history action from the timeline. */
  undoToken(token: string | null) {
    if (!token) return;
    this.hidden.add(token);
    const idx = this.frames.findIndex((f) => f.token === token);
    if (idx < 0) return; // still encoding, or already thinned out
    const [rec] = this.frames.splice(idx, 1);
    this.bytes -= rec.blob.size;
    const old = this.archive.get(token);
    if (old) URL.revokeObjectURL(old.url);
    this.archive.set(token, rec);
    this.emit();
  }

  /** Put a redone action's capture back at its original point in the timeline. */
  redoToken(token: string | null) {
    if (!token) return;
    this.hidden.delete(token);
    const rec = this.archive.get(token);
    if (!rec) return; // still encoding; it will land visible when ready
    this.archive.delete(token);
    this.insertVisible(rec);
    this.thin();
    this.emit();
  }

  /** Permanently discard an undone capture when its redo branch is cleared. */
  dropToken(token: string | null) {
    if (!token) return;
    this.hidden.delete(token);
    const rec = this.archive.get(token);
    if (rec) {
      URL.revokeObjectURL(rec.url);
      this.archive.delete(token);
    }
    if (this.pending.has(token)) this.dropped.add(token);
  }

  /** Drop every other older capture until the recorder is back inside its budget. */
  private thin() {
    let guard = 0;
    while ((this.frames.length > this.maxFrames || this.bytes > this.memoryBudget) && this.frames.length > 2 && guard < 24) {
      guard++;
      const len = this.frames.length;
      const kept: TLFrame[] = [];
      for (let i = 0; i < len; i += 2) kept.push(this.frames[i]);
      if (len % 2 === 0) {
        // len-1 is odd and was skipped. Keep the newest capture instead of the
        // older second-to-last entry so the latest recoverable state always survives.
        const replaced = kept[kept.length - 1];
        URL.revokeObjectURL(replaced.url);
        kept[kept.length - 1] = this.frames[len - 1];
      }
      const keptSet = new Set(kept);
      for (const f of this.frames) {
        if (!keptSet.has(f)) URL.revokeObjectURL(f.url);
      }
      this.frames = kept;
      this.bytes = kept.reduce((sum, f) => sum + f.blob.size, 0);
    }
  }

  /** Load prepared frames (demo / saved project). */
  loadSeed(seeds: TLSeedFrame[]) {
    this.generation++;
    this.clearAllState();
    const now = Date.now();
    const sorted = seeds
      .map((s, i) => ({
        token: null as string | null,
        seq: typeof s.seq === 'number' ? s.seq : i + 1,
        label: s.label,
        workspace: s.workspace,
        blob: s.blob,
        url: URL.createObjectURL(s.blob),
        ts: s.ts ?? now - (seeds.length - i) * 100,
      }))
      .sort((a, b) => a.seq - b.seq);
    this.frames = sorted;
    this.bytes = sorted.reduce((sum, f) => sum + f.blob.size, 0);
    this.emit();
  }

  private clearAllState() {
    for (const f of this.frames) URL.revokeObjectURL(f.url);
    for (const f of this.archive.values()) URL.revokeObjectURL(f.url);
    this.frames = [];
    this.archive.clear();
    this.hidden.clear();
    this.dropped.clear();
    this.pending.clear();
    this.bytes = 0;
  }

  reset() {
    this.generation++;
    this.clearAllState();
    this.queue = Promise.resolve();
    this.emit();
  }

  getStats(): TimelapseStats {
    return {
      frames: this.frames.length,
      bytes: this.bytes,
      durationSec: this.frames.length / TL_FPS,
      fps: TL_FPS,
      version: this.version,
      memoryBudget: this.memoryBudget,
      thumbnails: this.frames.slice(-9).map((f) => f.url),
    };
  }

  private emit() {
    this.version++;
    this.onChange();
  }

  dispose() {
    this.generation++;
    this.clearAllState();
  }
}
