import {
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  Film,
  Layers,
  Lock,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  Settings2,
  SkipBack,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { engine } from '../bridge';
import type { DocInfo, FrameInfo, OnionSettings, PlayMode, PlaybackState, TrackKeyframeInfo } from '../engine/types';
import { useStudio } from '../store';
import { Chip, IconButton, Slider, Toggle } from './ui';

/* ------------------------------------------------------------------ */
/*  Onion skin popover                                                 */
/* ------------------------------------------------------------------ */

function OnionPopover() {
  const onion = useStudio((s) => s.doc?.onion);
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({
    position: 'fixed',
    left: 8,
    top: 8,
    width: 288,
    visibility: 'hidden',
    zIndex: 700,
  });

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(288, Math.max(200, vw - 16));
      let left = rect ? rect.left + rect.width * 0.5 - width / 2 : (vw - width) / 2;
      left = Math.max(8, Math.min(vw - width - 8, left));
      const popH = popRef.current?.offsetHeight ?? 300;
      if (rect && rect.top - popH - 12 >= 8) {
        // Open above the timeline button (clamped inside the viewport).
        setStyle({
          position: 'fixed',
          left,
          right: 'auto',
          top: 'auto',
          bottom: vh - rect.top + 10,
          width,
          maxHeight: Math.max(120, rect.top - 18),
          visibility: 'visible',
          zIndex: 700,
        });
      } else {
        // Not enough space above: open below the button instead of off-screen.
        const top = rect ? Math.max(8, Math.min(vh - 140, rect.bottom + 10)) : 56;
        setStyle({
          position: 'fixed',
          left,
          right: 'auto',
          top,
          bottom: 'auto',
          width,
          maxHeight: Math.max(120, vh - top - 10),
          visibility: 'visible',
          zIndex: 700,
        });
      }
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  // Close the portaled popover on outside pointer contact or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (anchorRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!onion) return null;
  const patch = (p: Partial<OnionSettings>) => engine.setOnion(p);

  return (
    <div className="pop-wrap">
      <button
        ref={anchorRef}
        type="button"
        className={`tl-control-btn ${onion.enabled ? 'is-active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Onion skin settings"
      >
        <Layers size={15} />
        Onion
        <Settings2 size={13} className="tl-control-gear" />
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            className="popover popover-up onion-pop pst-onion-pop"
            role="dialog"
            aria-label="Onion skin settings"
            style={style}
          >
            <div className="popover-title">Onion skin</div>
            <Toggle checked={onion.enabled} onChange={(v) => patch({ enabled: v })} label="Show onion skins" hint="Ghost frames behind the current frame" />
            <div className="chip-grid two">
              <Chip active={onion.showPast} onClick={() => patch({ showPast: !onion.showPast })}>
                <span className="onion-swatch" style={{ background: onion.pastColor }} />
                Past frames
              </Chip>
              <Chip active={onion.showFuture} onClick={() => patch({ showFuture: !onion.showFuture })}>
                <span className="onion-swatch" style={{ background: onion.futureColor }} />
                Future frames
              </Chip>
            </div>
            <div className="stepper-field">
              <span>Ghost frames each side</span>
              <div className="stepper">
                <button type="button" onClick={() => patch({ count: Math.max(1, onion.count - 1) })} aria-label="Fewer ghost frames">
                  −
                </button>
                <strong>{onion.count}</strong>
                <button type="button" onClick={() => patch({ count: Math.min(3, onion.count + 1) })} aria-label="More ghost frames">
                  +
                </button>
              </div>
            </div>
            <Slider label="Ghost opacity" value={Math.round(onion.opacity * 100)} min={5} max={90} onChange={(v) => patch({ opacity: v / 100 })} format={(v) => `${v}%`} />
            <div className="onion-colors">
              <label>
                <span>
                  <i style={{ background: onion.pastColor }} />
                  Past tint
                </span>
                <input type="color" value={onion.pastColor} onChange={(e) => patch({ pastColor: e.target.value })} />
              </label>
              <label>
                <span>
                  <i style={{ background: onion.futureColor }} />
                  Future tint
                </span>
                <input type="color" value={onion.futureColor} onChange={(e) => patch({ futureColor: e.target.value })} />
              </label>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Timeline (Animate mode)                                            */
/* ------------------------------------------------------------------ */

const PLAY_MODES: { id: PlayMode; label: string; icon: typeof Repeat; hint: string }[] = [
  { id: 'loop', label: 'Loop', icon: Repeat, hint: 'Loop from first frame to last' },
  { id: 'pingpong', label: 'Ping-pong', icon: ArrowLeftRight, hint: 'Play forward, then backward' },
  { id: 'once', label: 'Once', icon: ArrowRight, hint: 'Play forward once and stop' },
];

/* ---------------- Frame strip (each frame owns its own layers) ---------- */

function FrameStrip({ doc, playback, frames }: { doc: DocInfo; playback: PlaybackState; frames: FrameInfo[] }) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  const activeIndex = doc.activeFrameIndex;
  const shownIndex = playback.playing && playback.frameIndex != null ? playback.frameIndex : activeIndex;

  useEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-frame-index="${shownIndex}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [shownIndex]);

  return (
    <div className="frame-strip" ref={stripRef}>
      {frames.map((frame, i) => (
        <div
          key={frame.id}
          data-frame-index={i}
          className={`frame-card ${i === activeIndex ? 'is-active' : ''} ${playback.playing && i === playback.frameIndex ? 'is-playing' : ''} ${
            dragOverIndex === i && dragIndex !== null && dragIndex !== i ? 'is-drop-target' : ''
          } ${dragIndex === i ? 'is-dragging' : ''}`}
          onClick={() => engine.setActiveFrame(frame.id)}
          draggable
          onDragStart={(e) => {
            setDragIndex(i);
            e.dataTransfer.effectAllowed = 'move';
            try {
              e.dataTransfer.setData('text/plain', String(i));
            } catch {
              /* ignore */
            }
          }}
          onDragEnd={() => {
            setDragIndex(null);
            setDragOverIndex(null);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDragOverIndex(i);
          }}
          onDragLeave={() => setDragOverIndex((cur) => (cur === i ? null : cur))}
          onDrop={(e) => {
            e.preventDefault();
            const from = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
            if (Number.isFinite(from)) engine.moveFrame(from, i);
            setDragIndex(null);
            setDragOverIndex(null);
          }}
          title="Click to edit · drag to reorder"
        >
          <div className="frame-thumb checker-bg">
            <img src={frame.thumbnail} alt={`Frame ${i + 1}`} draggable={false} />
            <span className="frame-num">{String(i + 1).padStart(2, '0')}</span>
            {playback.playing && i === playback.frameIndex && (
              <span className="frame-playing-tag">
                <Play size={10} /> Playing
              </span>
            )}
          </div>
          <div className="frame-meta">
            <span className="frame-name">Frame {i + 1}</span>
            <span className="frame-layers">
              {frame.layerCount} {frame.layerCount === 1 ? 'layer' : 'layers'}
            </span>
          </div>
          <div className="frame-quick">
            <button
              type="button"
              title="Copy this frame"
              onClick={(e) => {
                e.stopPropagation();
                engine.duplicateFrame(frame.id);
              }}
            >
              <Copy size={12} />
            </button>
            <button
              type="button"
              title="Delete frame"
              disabled={frames.length <= 1}
              onClick={(e) => {
                e.stopPropagation();
                engine.deleteFrame(frame.id);
              }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- Layer tracks (Flash-style separated layers) ---------- */

interface SpanDragState {
  trackId: string;
  /** Frame column of the keyframe being resized. */
  kfFrame: number;
  startDuration: number;
  duration: number;
  startX: number;
  pointerId: number;
  /** Cell column under the grip (used when the grip is clicked without dragging). */
  cellCol: number;
}

function LayerTimeline({ doc, playback }: { doc: DocInfo; playback: PlaybackState }) {
  const tracks = doc.layerTracks;
  const frameCount = Math.max(1, doc.layerFrameCount);
  const activeCol = doc.activeColumn;
  const activeTrackId = doc.activeTrackId;
  const shownCol = playback.playing && playback.frameIndex != null ? playback.frameIndex : activeCol;
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [spanDrag, setSpanDrag] = useState<SpanDragState | null>(null);
  const renameRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const cols = Array.from({ length: frameCount }, (_, i) => i);

  // Keyframe span that owns the editing playhead on the active row.
  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? tracks[0] ?? null;
  const activeSorted = activeTrack ? activeTrack.keyframes.slice().sort((a, b) => a.frame - b.frame) : [];
  let ownerKf: TrackKeyframeInfo | null = null;
  for (const k of activeSorted) {
    if (k.frame <= activeCol) ownerKf = k;
    else break;
  }
  if (!ownerKf) ownerKf = activeSorted[0] ?? null;
  const ownerDuration = ownerKf ? Math.max(1, ownerKf.duration) : 1;

  useEffect(() => {
    if (renamingId) {
      renameRef.current?.focus();
      renameRef.current?.select();
    }
  }, [renamingId]);

  useEffect(() => {
    const root = gridRef.current;
    if (!root) return;
    const cell = root.querySelector<HTMLElement>(`[data-lt-track="${activeTrackId}"][data-lt-col="${shownCol}"]`);
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeTrackId, shownCol, activeCol, frameCount, tracks.length]);

  const commitTrackRename = () => {
    if (renamingId) engine.renameLayer(renamingId, renameValue);
    setRenamingId(null);
  };

  const setOwnerDuration = (next: number) => {
    if (!ownerKf || !activeTrack) return;
    const value = Math.round(next);
    if (!Number.isFinite(value) || value < 1) return;
    engine.setKeyframeDuration(value, ownerKf.frame, activeTrack.id);
  };

  const cancelSpanDrag = (pointerId: number) => {
    if (spanDrag && spanDrag.pointerId === pointerId) setSpanDrag(null);
  };

  return (
    <div className={`layer-timeline ${spanDrag ? 'is-span-resizing' : ''}`} ref={gridRef} role="grid" aria-label="Layer timeline">
      {spanDrag && (
        <div className="lt-span-tip" role="status" aria-live="polite">
          Hold {spanDrag.duration} frame{spanDrag.duration === 1 ? '' : 's'}
        </div>
      )}
      <div className="lt-grid" style={{ gridTemplateColumns: `160px repeat(${frameCount}, 24px)` }}>
        <div className="lt-corner">
          <span>Layers</span>
          <button
            type="button"
            className="lt-add-track"
            title="Add animation layer"
            aria-label="Add animation layer"
            onClick={() => engine.addLayer()}
          >
            <Plus size={12} />
          </button>
        </div>
        {cols.map((c) => (
          <button
            key={`ruler-${c}`}
            type="button"
            className={`lt-ruler-cell ${c === activeCol ? 'is-active' : ''} ${
              playback.playing && c === playback.frameIndex ? 'is-playing' : ''
            } ${c % 5 === 0 || c === frameCount - 1 ? 'is-major' : ''}`}
            onClick={() => engine.setActiveColumn(c)}
            title={`Frame ${c + 1} — click to move the playhead`}
          >
            {c + 1}
          </button>
        ))}

        {tracks.map((track) => {
          const kfFrames = track.keyframes.map((k) => k.frame).sort((a, b) => a - b);
          const kfSet = new Set(kfFrames);
          const kfDuration = new Map<number, number>();
          const kfByFrame = new Map<number, TrackKeyframeInfo>();
          for (const k of track.keyframes) kfByFrame.set(k.frame, k);
          const sorted = track.keyframes.slice().sort((a, b) => a.frame - b.frame);
          const spanEnds = new Map<number, { kfFrame: number; duration: number }>();
          sorted.forEach((k, i) => {
            const next = sorted[i + 1];
            const dur = Math.max(1, (next ? next.frame : frameCount) - k.frame);
            kfDuration.set(k.frame, dur);
            const endCell = Math.min(frameCount - 1, k.frame + dur - 1);
            spanEnds.set(endCell, { kfFrame: k.frame, duration: dur });
          });
          const firstKf = kfFrames[0] ?? 0;
          return (
            <Fragment key={track.id}>
              <div
                className={`lt-track-head ${track.id === activeTrackId ? 'is-active' : ''} ${track.visible ? '' : 'is-hidden'}`}
                onClick={() => engine.setTimelineCell(track.id, activeCol)}
                title={`${track.name} — click to select this layer row`}
              >
                <button
                  type="button"
                  className="lt-eye-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.applyLayerMeta(track.id, { visible: !track.visible }, track.visible ? 'Hide layer' : 'Show layer');
                  }}
                  title={track.visible ? 'Hide layer' : 'Show layer'}
                  aria-label={track.visible ? 'Hide layer' : 'Show layer'}
                >
                  {track.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <div className="lt-thumb checker-bg">
                  <img src={track.thumbnail} alt="" draggable={false} />
                </div>
                {renamingId === track.id ? (
                  <input
                    ref={renameRef}
                    className="lt-rename"
                    value={renameValue}
                    maxLength={48}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={commitTrackRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitTrackRename();
                      if (e.key === 'Escape') setRenamingId(null);
                    }}
                  />
                ) : (
                  <div
                    className="lt-name"
                    title={`${track.name} — double-click to rename`}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setRenamingId(track.id);
                      setRenameValue(track.name);
                    }}
                  >
                    {track.name}
                  </div>
                )}
                {track.locked && <Lock size={11} className="lt-lock" aria-label="Locked" />}
              </div>

              {cols.map((c) => {
                const isKf = kfSet.has(c);
                const held = !isKf && c > firstKf;
                let prevKf = -1;
                if (held) {
                  for (const f of kfFrames) {
                    if (f <= c) prevKf = f;
                    else break;
                  }
                }
                const state = isKf ? 'kf' : held ? 'held' : 'empty';
                const isSelected = track.id === activeTrackId && c === activeCol;
                const isPlayingCol = playback.playing && c === playback.frameIndex;
                const curKf = isKf ? kfByFrame.get(c) : undefined;
                const curDur = curKf ? Math.max(1, curKf.duration) : 0;
                const spanEnd = spanEnds.get(c);
                const title = isKf
                  ? `Keyframe · ${track.name} · frame ${c + 1} (holds ${curDur} frame${curDur === 1 ? '' : 's'}) — drawing here edits this keyframe`
                  : held
                    ? `Held frame (keyframe ${prevKf + 1}, ${kfDuration.get(prevKf) ?? 1} frames) — drawing edits that keyframe; double-click or F6 inserts an independent keyframe here`
                    : 'Empty frame — press F6 or F7 to add a keyframe here';
                return (
                  <button
                    key={`${track.id}:${c}`}
                    type="button"
                    data-lt-col={c}
                    data-lt-track={track.id}
                    data-cell-state={state}
                    className={`lt-cell is-${state} ${c === activeCol ? 'is-col-active' : ''} ${
                      isSelected ? 'is-selected' : ''
                    } ${isPlayingCol ? 'is-playing' : ''} ${spanEnd ? 'is-span-end' : ''}`}
                    onClick={() => engine.setTimelineCell(track.id, c)}
                    onDoubleClick={() => {
                      engine.setTimelineCell(track.id, c);
                      if (!isKf) engine.insertKeyframe(false);
                    }}
                    title={title}
                    aria-label={`${track.name}, frame ${c + 1}, ${isKf ? 'keyframe' : held ? 'held frame' : 'empty frame'}`}
                  >
                    {isKf && <span className="lt-kf-dot" aria-hidden="true" />}
                    {spanEnd && (
                      <span
                        className={`lt-span-grip ${spanDrag && spanDrag.trackId === track.id && spanDrag.kfFrame === spanEnd.kfFrame ? 'is-dragging' : ''}`}
                        role="slider"
                        aria-label={`Resize keyframe at frame ${spanEnd.kfFrame + 1} hold duration`}
                        aria-valuemin={1}
                        aria-valuemax={600}
                        aria-valuenow={spanDrag && spanDrag.trackId === track.id && spanDrag.kfFrame === spanEnd.kfFrame ? spanDrag.duration : spanEnd.duration}
                        title={`Drag to change this keyframe's hold duration (${spanEnd.duration} frame${spanEnd.duration === 1 ? '' : 's'})`}
                        data-lt-span-kf={spanEnd.kfFrame}
                        data-lt-span-track={track.id}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            /* ignore */
                          }
                          setSpanDrag({
                            trackId: track.id,
                            kfFrame: spanEnd.kfFrame,
                            startDuration: spanEnd.duration,
                            duration: spanEnd.duration,
                            startX: e.clientX,
                            pointerId: e.pointerId,
                            cellCol: c,
                          });
                        }}
                        onPointerMove={(e) => {
                          if (!spanDrag || spanDrag.pointerId !== e.pointerId || spanDrag.trackId !== track.id || spanDrag.kfFrame !== spanEnd.kfFrame) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const delta = Math.round((e.clientX - spanDrag.startX) / 24);
                          const next = Math.max(1, Math.min(600, spanDrag.startDuration + delta));
                          if (next !== spanDrag.duration) setSpanDrag({ ...spanDrag, duration: next });
                        }}
                        onPointerUp={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!spanDrag || spanDrag.pointerId !== e.pointerId || spanDrag.trackId !== track.id || spanDrag.kfFrame !== spanEnd.kfFrame) return;
                          const drag = spanDrag;
                          setSpanDrag(null);
                          try {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          } catch {
                            /* ignore */
                          }
                          if (drag.duration !== drag.startDuration) {
                            engine.setKeyframeDuration(drag.duration, drag.kfFrame, drag.trackId);
                          } else {
                            engine.setTimelineCell(drag.trackId, drag.cellCol);
                          }
                        }}
                        onPointerCancel={(e) => {
                          e.stopPropagation();
                          cancelSpanDrag(e.pointerId);
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

function Timeline() {
  const doc = useStudio((s) => s.doc);
  const playback = useStudio((s) => s.playback);
  const timelineCollapsed = useStudio((s) => s.timelineCollapsed);
  const toggleTimelineCollapsed = useStudio((s) => s.toggleTimelineCollapsed);
  if (!doc) return null;

  const style = doc.timelineStyle ?? 'frames';
  const isLayers = style === 'layers';
  const frames = doc.frames;
  const frameCount = isLayers ? Math.max(1, doc.layerFrameCount) : frames.length;
  const activeIndex = doc.activeFrameIndex;
  const shownIndex = playback.playing && playback.frameIndex != null ? playback.frameIndex : activeIndex;
  const stepFps = (delta: number) => engine.setFps(doc.fps + delta);

  // Active-row keyframe that owns the editing playhead in the layer timeline.
  const ltTracks = doc.layerTracks;
  const ltActiveTrack = ltTracks.find((t) => t.id === doc.activeTrackId) ?? ltTracks[0] ?? null;
  const ltSorted = ltActiveTrack ? ltActiveTrack.keyframes.slice().sort((a, b) => a.frame - b.frame) : [];
  let ltOwner: TrackKeyframeInfo | null = null;
  for (const k of ltSorted) {
    if (k.frame <= doc.activeColumn) ltOwner = k;
    else break;
  }
  if (!ltOwner) ltOwner = ltSorted[0] ?? null;
  const ltDuration = ltOwner ? Math.max(1, ltOwner.duration) : 1;
  const setLtDuration = (next: number) => {
    if (!ltOwner || !ltActiveTrack) return;
    const value = Math.round(next);
    if (!Number.isFinite(value) || value < 1) return;
    engine.setKeyframeDuration(value, ltOwner.frame, ltActiveTrack.id);
  };

  return (
    <div className={`timeline ${isLayers ? 'is-layer-timeline' : ''}`}>
      <div className="timeline-toolbar">
        <div className="tl-playback">
          <IconButton tip="Previous frame" tipPos="top" onClick={() => engine.stepFrame(-1)} disabled={frameCount < 2}>
            <SkipBack size={17} />
          </IconButton>
          <button
            type="button"
            className={`play-btn ${playback.playing ? 'is-playing' : ''}`}
            onClick={() => engine.togglePlay()}
            title={playback.playing ? 'Pause preview' : 'Play preview'}
            aria-label={playback.playing ? 'Pause preview' : 'Play preview'}
          >
            {playback.playing ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}
          </button>
          <IconButton tip="Next frame" tipPos="top" onClick={() => engine.stepFrame(1)} disabled={frameCount < 2}>
            <SkipForward size={17} />
          </IconButton>
          <div className="tl-frame-counter">
            <strong>
              Frame {shownIndex + 1} <span>/ {frameCount}</span>
            </strong>
            <small>
              {doc.fps} fps · {doc.playMode === 'pingpong' ? 'ping-pong' : doc.playMode}
              {isLayers ? ' · layer timeline' : ''}
            </small>
          </div>
          <IconButton
            tip={timelineCollapsed ? 'Expand timeline' : 'Minimize timeline'}
            tipPos="top"
            onClick={toggleTimelineCollapsed}
            className="tl-collapse-btn"
            ariaLabel={timelineCollapsed ? 'Expand timeline' : 'Minimize timeline'}
          >
            {timelineCollapsed ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
          </IconButton>
        </div>

        <div className="tl-settings">
          <div className="fps-stepper" title="Playback frames per second">
            <button type="button" onClick={() => stepFps(-1)} aria-label="Decrease fps">
              −
            </button>
            <div>
              <strong>{doc.fps}</strong>
              <span>FPS</span>
            </div>
            <button type="button" onClick={() => stepFps(1)} aria-label="Increase fps">
              +
            </button>
          </div>

          <div className="playmode-group" role="group" aria-label="Playback mode">
            {PLAY_MODES.map((pm) => {
              const Icon = pm.icon;
              return (
                <button
                  key={pm.id}
                  type="button"
                  className={`playmode-btn ${doc.playMode === pm.id ? 'is-active' : ''}`}
                  onClick={() => engine.setPlayMode(pm.id)}
                  title={pm.hint}
                >
                  <Icon size={14} />
                  <span>{pm.label}</span>
                </button>
              );
            })}
          </div>

          <OnionPopover />

          <div className="tl-spacer" />

          {isLayers ? (
            <div className="tl-frame-actions tl-layer-actions">
              <button
                type="button"
                className="btn btn-small btn-soft tl-add-btn tl-key-btn"
                onClick={() => engine.insertKeyframe(false)}
                title="Insert keyframe (F6) — copy the visible drawing into a new independent keyframe at this frame"
              >
                <Plus size={15} />
                Keyframe
              </button>
              <button
                type="button"
                className="btn btn-small btn-soft"
                onClick={() => engine.insertKeyframe(true)}
                title="Add blank keyframe (F7) — on a held cell inserts a blank keyframe here; on an existing keyframe adds a new blank keyframe column right after it without overwriting the drawing"
              >
                <FilePlus2 size={14} />
                Blank
              </button>
              <button
                type="button"
                className="btn btn-small btn-soft"
                onClick={() => engine.clearKeyframe()}
                title="Clear keyframe (Shift+F6) — remove this keyframe so the cell holds the previous drawing"
              >
                <X size={14} />
                Clear
              </button>
              <button
                type="button"
                className="btn btn-small btn-soft"
                onClick={() => engine.insertFrameColumn()}
                title="Insert frame (F5) — add a plain frame after the playhead and shift later keyframes right"
              >
                <Film size={14} />
                Frame
              </button>
              <div
                className="lt-duration"
                role="group"
                aria-label="Keyframe hold duration"
                title="How many frames the selected keyframe stays on screen. Extending shifts later keyframes on this layer right (and grows the timeline); shrinking shifts them left. You can also drag the coloured grip at the end of a keyframe span in the timeline."
              >
                <span className="lt-duration-label">Hold</span>
                <button
                  type="button"
                  className="lt-duration-btn"
                  onClick={() => ltOwner && ltActiveTrack && engine.nudgeKeyframeDuration(-1, ltOwner.frame, ltActiveTrack.id)}
                  disabled={!ltOwner || ltDuration <= 1}
                  title="Shorten keyframe hold by 1 frame"
                  aria-label="Decrease keyframe duration"
                >
                  <Minus size={12} strokeWidth={2.6} />
                </button>
                <label className="lt-duration-field">
                  <input
                    type="number"
                    min={1}
                    max={600}
                    step={1}
                    value={ltOwner ? ltDuration : 1}
                    disabled={!ltOwner}
                    aria-label="Keyframe duration in frames"
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 1) setLtDuration(v);
                    }}
                  />
                  <span>f</span>
                </label>
                <button
                  type="button"
                  className="lt-duration-btn"
                  onClick={() => ltOwner && ltActiveTrack && engine.nudgeKeyframeDuration(1, ltOwner.frame, ltActiveTrack.id)}
                  disabled={!ltOwner}
                  title="Lengthen keyframe hold by 1 frame"
                  aria-label="Increase keyframe duration"
                >
                  <Plus size={12} strokeWidth={2.6} />
                </button>
              </div>
              <IconButton
                tip="Delete current frame"
                tipPos="top"
                onClick={() => engine.removeFrameColumn()}
                disabled={frameCount <= 1}
                className="danger-hover"
              >
                <Trash2 size={16} />
              </IconButton>
            </div>
          ) : (
            <div className="tl-frame-actions">
              <button
                type="button"
                className="btn btn-small btn-soft tl-add-btn"
                onClick={() => engine.addFrame(true)}
                title="Add a new frame that copies this frame's layers"
              >
                <Plus size={15} />
                Add frame
              </button>
              <button
                type="button"
                className="btn btn-small btn-soft"
                onClick={() => engine.addFrame(false)}
                title="Add an empty frame after this one"
              >
                <FilePlus2 size={14} />
                Blank
              </button>
              <IconButton
                tip="Delete current frame"
                tipPos="top"
                onClick={() => engine.deleteFrame()}
                disabled={frames.length <= 1}
                className="danger-hover"
              >
                <Trash2 size={16} />
              </IconButton>
            </div>
          )}
        </div>
      </div>

      {!timelineCollapsed && (
      <div className="tl-body">
        <div className="tl-style-switch" role="tablist" aria-label="Timeline style">
          <button
            type="button"
            role="tab"
            aria-selected={!isLayers}
            className={`tl-style-tab ${!isLayers ? 'is-active' : ''}`}
            onClick={() => engine.setTimelineStyle('frames')}
            title="Frame strip — each frame owns its own stack of layers"
          >
            <Film size={13} />
            Frames
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isLayers}
            className={`tl-style-tab ${isLayers ? 'is-active' : ''}`}
            onClick={() => engine.setTimelineStyle('layers')}
            title="Layer tracks — classic Flash/Animate-style timeline with separate layer rows and independent keyframes across frames"
          >
            <Layers size={13} />
            Layers
          </button>
        </div>
        {isLayers ? <LayerTimeline doc={doc} playback={playback} /> : <FrameStrip doc={doc} playback={playback} frames={frames} />}
      </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Dock switcher — only Animate mode shows a bottom panel             */
/* ------------------------------------------------------------------ */

export function BottomDock() {
  const mode = useStudio((s) => s.mode);
  const initialized = useStudio((s) => s.doc?.animationInitialized ?? false);
  const collapsed = useStudio((s) => s.timelineCollapsed);
  if (mode !== 'animate' || !initialized) return null;
  return (
    <section className={`bottom-dock is-timeline ${collapsed ? 'is-collapsed' : ''}`}>
      <Timeline />
    </section>
  );
}
