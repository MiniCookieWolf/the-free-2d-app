import {
  Clapperboard,
  Download,
  Film,
  Gauge,
  HardDrive,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Timer,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { engine } from '../bridge';
import { TL_FPS } from '../engine/timelapse';
import { clamp, formatBytes, formatDuration } from '../engine/types';
import { useStudio } from '../store';
import { Modal } from './ui';

const SPEEDS = [0.5, 1, 2, 4];

export function TimelapseModal() {
  const modal = useStudio((s) => s.modal);
  const doc = useStudio((s) => s.doc);
  const tl = useStudio((s) => s.tl);
  const closeModal = useStudio((s) => s.closeModal);
  const open = modal?.type === 'timelapse';
  const version = tl?.version ?? 0;
  const frames = open ? engine.getTimelapseFrames() : [];

  const [playing, setPlaying] = useState(false);
  const [index, setIndex] = useState(0);
  const [speed, setSpeed] = useState(1);

  // Open on the latest capture (the finished artwork at the end of a session).
  useEffect(() => {
    if (open) {
      setPlaying(false);
      setIndex(Math.max(0, engine.getTimelapseFrames().length - 1));
      setSpeed(1);
    }
  }, [open]);

  useEffect(() => {
    if (index >= frames.length) setIndex(Math.max(0, frames.length - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames.length]);

  useEffect(() => {
    if (!open || !playing || frames.length < 2) return;
    let cancelled = false;
    let handle = 0;
    const tick = () => {
      handle = window.setTimeout(() => {
        if (cancelled) return;
        setIndex((i) => (i + 1) % frames.length);
        tick();
      }, 1000 / (TL_FPS * speed));
    };
    tick();
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, playing, speed, frames.length, version]);

  if (!open || !doc) return null;

  const count = frames.length;
  const safeIndex = count ? clamp(index, 0, count - 1) : 0;
  const current = frames[safeIndex];
  const duration = count / TL_FPS;
  const bytes = tl?.bytes ?? 0;
  const budget = tl?.memoryBudget ?? 64 * 1024 * 1024;
  const memPct = clamp((bytes / budget) * 100, 0, 100);

  const step = (dir: 1 | -1) => {
    if (count < 2) return;
    setIndex((i) => (i + dir + count) % count);
  };

  return (
    <Modal
      title="Timelapse & Recovery"
      eyebrow="Speedpaint replay"
      subtitle="Recorded automatically in the background. Every change is captured, and undone steps are removed from the journal."
      onClose={closeModal}
      size="xl"
      bodyClass="tl-modal-body"
    >
      <div className="tl-modal-grid">
        <div className="tl-main">
          <div
            className="tl-preview-stage"
            style={{
              aspectRatio: `${doc.width} / ${doc.height}`,
              width: `min(100%, calc(var(--tl-max-h) * ${(doc.width / doc.height).toFixed(4)}))`,
            }}
          >
            {count > 0 && current ? (
              <img src={current.url} alt={`Timelapse frame ${safeIndex + 1}`} draggable={false} />
            ) : (
              <div className="tl-preview-empty">
                <Sparkles size={26} />
                <strong>No captures yet</strong>
                <span>Make a change on the canvas — your speedpaint journal will build itself here.</span>
              </div>
            )}
            {count > 0 && (
              <div className="tl-preview-badge">
                {String(safeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
              </div>
            )}
          </div>

          <div className="tl-transport">
            <div className="tl-transport-buttons">
              <button type="button" className="tl-skip" onClick={() => step(-1)} disabled={count < 2} title="Previous capture">
                <SkipBack size={17} />
              </button>
              <button
                type="button"
                className="play-btn tl-play-main"
                onClick={() => {
                  if (count < 2) return;
                  setPlaying((p) => !p);
                }}
                disabled={count < 2}
                title={playing ? 'Pause replay' : 'Play replay'}
              >
                {playing ? <Pause size={19} /> : <Play size={19} style={{ marginLeft: 2 }} />}
              </button>
              <button type="button" className="tl-skip" onClick={() => step(1)} disabled={count < 2} title="Next capture">
                <SkipForward size={17} />
              </button>
            </div>

            <div className="tl-scrubber-wrap">
              <input
                type="range"
                className="range tl-scrubber"
                min={0}
                max={Math.max(0, count - 1)}
                value={safeIndex}
                disabled={count < 2}
                onChange={(e) => setIndex(Number(e.target.value))}
                style={{ ['--pct' as string]: `${count > 1 ? (safeIndex / (count - 1)) * 100 : 0}%` }}
                aria-label="Timelapse position"
              />
              <div className="tl-time-row">
                <span>{formatDuration(safeIndex / TL_FPS)}</span>
                <span>
                  {count} captures · {formatDuration(duration)} at {TL_FPS} fps
                </span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            <div className="tl-speed" role="group" aria-label="Replay speed">
              {SPEEDS.map((s) => (
                <button key={s} type="button" className={`speed-chip ${speed === s ? 'is-active' : ''}`} onClick={() => setSpeed(s)}>
                  {s}×
                </button>
              ))}
            </div>
          </div>

          <div className="tl-filmstrip">
            {count === 0 && <span className="tl-strip-empty">Captures appear here as you work.</span>}
            {frames.map((f, i) => (
              <button
                key={f.url}
                type="button"
                className={`tl-film-thumb ${i === safeIndex ? 'is-active' : ''}`}
                onClick={() => {
                  setIndex(i);
                  setPlaying(false);
                }}
                title={f.label ? `${f.label} · capture ${i + 1}` : `Capture ${i + 1}`}
              >
                <img src={f.url} alt="" loading="lazy" draggable={false} />
                <span>{i + 1}</span>
              </button>
            ))}
          </div>
        </div>

        <aside className="tl-side">
          <div className="tl-stat-grid">
            <div className="tl-stat">
              <span className="tl-stat-icon">
                <Clapperboard size={15} />
              </span>
              <strong>{count}</strong>
              <small>captures</small>
            </div>
            <div className="tl-stat">
              <span className="tl-stat-icon">
                <Timer size={15} />
              </span>
              <strong>{formatDuration(duration)}</strong>
              <small>replay @ {TL_FPS} fps</small>
            </div>
            <div className="tl-stat">
              <span className="tl-stat-icon">
                <HardDrive size={15} />
              </span>
              <strong>{formatBytes(bytes)}</strong>
              <small>compressed memory</small>
            </div>
            <div className="tl-stat">
              <span className="tl-stat-icon">
                <Gauge size={15} />
              </span>
              <strong>Auto</strong>
              <small>change-driven, always on</small>
            </div>
          </div>

          <div className={`tl-memory ${memPct > 82 ? 'is-high' : ''}`}>
            <div className="tl-memory-head">
              <span>Memory budget</span>
              <span>
                {formatBytes(bytes)} / {formatBytes(budget)}
              </span>
            </div>
            <div className="tl-memory-bar">
              <span style={{ width: `${Math.max(memPct, count ? 2 : 0)}%` }} />
            </div>
            <p>{memPct > 82 ? 'Near the limit — older captures are thinned automatically; the newest is always kept.' : 'Older captures are thinned automatically when the budget fills.'}</p>
          </div>

          <div className="tl-side-section">
            <div className="tl-side-title">Export at the end</div>
            <button type="button" className="btn btn-primary btn-block" disabled={count < 2} onClick={() => void engine.exportTimelapseVideo()}>
              <Film size={16} />
              Export timelapse video
            </button>
            <button type="button" className="btn btn-soft btn-block" disabled={count < 2} onClick={() => void engine.exportTimelapseGif()}>
              <Download size={15} />
              Export timelapse GIF
            </button>
            <p className="tl-export-hint">
              Video is encoded frame-accurately with WebCodecs H.264 (MP4) when available, with a WebM recorder fallback. GIF exports at 640 px.
              {count < 2 ? ' Make one more change to enable export.' : ''}
            </p>
          </div>

          <div className="tl-eff-note">
            <Sparkles size={15} />
            <p>
              <strong>Always on, never in the way.</strong> Captures happen only when the artwork changes and stay tied to undo/redo: undo
              removes its capture, redo restores it. The newest capture is always kept, and a separate journal lets My Gallery recover the
              artwork if project data is ever damaged.
            </p>
          </div>
        </aside>
      </div>
    </Modal>
  );
}
