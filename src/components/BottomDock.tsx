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
import { Fragment, useEffect, useRef, useState } from 'react';
import { engine } from '../bridge';
import type { DocInfo, FrameInfo, OnionSettings, PlayMode, PlaybackState } from '../engine/types';
import { usePopover } from '../hooks';
import { useStudio } from '../store';
import { Chip, IconButton, Slider, Toggle } from './ui';

/* ------------------------------------------------------------------ */
/*  Onion skin popover                                                 */
/* ------------------------------------------------------------------ */

function OnionPopover() {
  const onion = useStudio((s) => s.doc?.onion);
  const pop = usePopover<HTMLDivElement>();
  if (!onion) return null;
  const patch = (p: Partial<OnionSettings>) => engine.setOnion(p);
  return (
    <div className="pop-wrap" ref={pop.ref}>
      <button
        type="button"
        className={`tl-control-btn ${onion.enabled ? 'is-active' : ''}`}
        onClick={pop.toggle}
        title="Onion skin settings"
      >
        <Layers size={15} />
        Onion
        <Settings2 size={13} className="tl-control-gear" />
      </button>
      {pop.open && (
        <div className="popover popover-up onion-pop">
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
        </div>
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

function LayerTimeline({ doc, playback }: { doc: DocInfo; playback: PlaybackState }) {
  const tracks = doc.layerTracks;
  const frameCount = Math.max(1, doc.layerFrameCount);
  const activeCol = doc.activeColumn;
  const activeTrackId = doc.activeTrackId;
  const shownCol = playback.playing && playback.frameIndex != null ? playback.frameIndex : activeCol;
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const renameRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const cols = Array.from({ length: frameCount }, (_, i) => i);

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

  return (
    <div className="layer-timeline" ref={gridRef} role="grid" aria-label="Layer timeline">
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
                const title = isKf
                  ? `Keyframe · ${track.name} · frame ${c + 1} — drawing here edits this keyframe`
                  : held
                    ? `Held frame (keyframe ${prevKf + 1}) — drawing edits that keyframe; double-click or F6 inserts an independent keyframe here`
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
                    } ${isPlayingCol ? 'is-playing' : ''}`}
                    onClick={() => engine.setTimelineCell(track.id, c)}
                    onDoubleClick={() => {
                      engine.setTimelineCell(track.id, c);
                      if (!isKf) engine.insertKeyframe(false);
                    }}
                    title={title}
                    aria-label={`${track.name}, frame ${c + 1}, ${isKf ? 'keyframe' : held ? 'held frame' : 'empty frame'}`}
                  >
                    {isKf && <span className="lt-kf-dot" aria-hidden="true" />}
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
                title="Insert blank keyframe (F7) — start an empty independent drawing at this frame"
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
