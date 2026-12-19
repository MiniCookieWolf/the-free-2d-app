import { Maximize2, Minus, PanelLeft, PanelRight, Pause, Pipette, Plus } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { engine } from '../bridge';
import { clamp, colorToCss } from '../engine/types';
import {
  adoptArtworkIdentity,
  beginNewArtworkIdentity,
  leaveStudioToGallery,
  loadGalleryRecordWithRecovery,
  onEngineDocChanged,
} from '../galleryService';
import { useStudio } from '../store';
import { IconButton } from './ui';

export function CanvasStage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const ringSizeRef = useRef(12);

  const activeTool = useStudio((s) => s.activeTool);
  const brushSize = useStudio((s) => s.brush.size);
  const eraserSize = useStudio((s) => s.eraser.size);
  const smudgeSize = useStudio((s) => s.smudge.size);
  const blurSize = useStudio((s) => s.blur.size);
  const liquifySize = useStudio((s) => s.liquify.size);
  const holdPick = useStudio((s) => s.holdPick);
  const zoom = useStudio((s) => s.view.zoom);
  const playing = useStudio((s) => s.playback.playing);
  const playbackFrameIndex = useStudio((s) => s.playback.frameIndex);
  const doc = useStudio((s) => s.doc);
  const panels = useStudio((s) => s.panels);
  const togglePanel = useStudio((s) => s.togglePanel);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const launch = useStudio.getState().launch;
    useStudio.setState({ launch: null });
    engine.attach(canvas, container);
    let cancelled = false;

    const start = async () => {
      try {
        if (!launch) {
          beginNewArtworkIdentity();
          engine.newProject({ name: 'Untitled artwork', width: 1280, height: 800, background: 'white', mode: 'illustrate' });
        } else if (launch.kind === 'new') {
          beginNewArtworkIdentity();
          engine.newProject(launch.options);
        } else if (launch.kind === 'demo') {
          beginNewArtworkIdentity();
          await engine.loadDemo();
          if (cancelled) return;
          useStudio.setState({ mode: 'animate' });
        } else if (launch.kind === 'open') {
          // Load first; only claim this gallery identity if the record (or its
          // timelapse-journal recovery) actually succeeds.
          const result = await loadGalleryRecordWithRecovery(launch.record);
          if (cancelled) return;
          if (result === 'failed') {
            useStudio.getState().pushToast('Could not open that artwork or recover it from its timelapse journal.', 'error');
            await leaveStudioToGallery();
            return;
          }
          adoptArtworkIdentity(launch.record.id, launch.record.createdAt);
          const animate = result === 'ok' && launch.record.mode === 'animate' && launch.record.animationInitialized;
          useStudio.setState({ mode: animate ? 'animate' : 'illustrate' });
          onEngineDocChanged();
          if (launch.openTimelapse) useStudio.setState({ modal: { type: 'timelapse' } });
        } else if (launch.kind === 'fileData') {
          try {
            await engine.loadProjectData(launch.project);
          } catch (err) {
            console.error(err);
            useStudio.getState().pushToast('Could not open that project file — it may be damaged.', 'error');
            await leaveStudioToGallery();
            return;
          }
          if (cancelled) return;
          beginNewArtworkIdentity();
          useStudio.setState({ mode: engine.mode });
          onEngineDocChanged();
          useStudio.getState().pushToast(`Opened “${engine.title}”.`, 'success');
        }
        if (!cancelled) engine.fitView();
      } catch (err) {
        console.error(err);
        if (!cancelled) await leaveStudioToGallery();
      }
    };
    void start();
    return () => {
      cancelled = true;
      engine.detach();
    };
  }, []);

  const ringDiameter =
    activeTool === 'brush'
      ? brushSize
      : activeTool === 'eraser'
        ? eraserSize
        : activeTool === 'smudge'
          ? smudgeSize
          : activeTool === 'blur'
            ? blurSize
            : activeTool === 'liquify'
              ? liquifySize
              : 0;
  const showRing = ['brush', 'eraser', 'smudge', 'blur', 'liquify'].includes(activeTool) && !playing;
  const hideRing = () => {
    if (ringRef.current) ringRef.current.style.opacity = '0';
  };

  useEffect(() => {
    if (!showRing) hideRing();
  }, [showRing]);

  useEffect(() => {
    ringSizeRef.current = clamp(ringDiameter * zoom, 6, 900);
    if (ringRef.current) {
      ringRef.current.style.width = `${ringSizeRef.current}px`;
      ringRef.current.style.height = `${ringSizeRef.current}px`;
    }
  }, [ringDiameter, zoom]);

  const toggleSide = (side: 'left' | 'right') => {
    const compact = typeof window !== 'undefined' && window.matchMedia('(max-width: 1100px)').matches;
    const other = side === 'left' ? 'right' : 'left';
    if (compact && !panels[side] && panels[other]) togglePanel(other);
    togglePanel(side);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ring = ringRef.current;
    const container = containerRef.current;
    if (!ring || !container) return;
    // Touch never shows the hover ring; a lifted stylus (no contact pressure or
    // buttons) hides it instead of leaving a ring stuck where the pen left.
    if (!showRing || e.pointerType === 'touch' || (e.pointerType === 'pen' && e.buttons === 0 && e.pressure === 0)) {
      ring.style.opacity = '0';
      return;
    }
    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const size = ringSizeRef.current;
    ring.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`;
    ring.style.opacity = '1';
  };

  const onPointerLeave = () => {
    hideRing();
  };

  const onStylusRelease = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'pen') hideRing();
  };

  return (
    <div className="stage-wrap">
      <div
        className="canvas-stage"
        ref={containerRef}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onPointerUp={onStylusRelease}
        onPointerCancel={onStylusRelease}
        onLostPointerCapture={onStylusRelease}
        data-tool={activeTool}
        data-ring={showRing ? '1' : '0'}
      >
        <canvas ref={canvasRef} className="view-canvas" aria-label="Artwork canvas" />

        <div className="brush-ring" ref={ringRef} aria-hidden="true" />

        <div className="stage-top-right">
          <button
            type="button"
            className={`stage-icon-toggle ${panels.left ? 'is-open' : ''}`}
            onClick={() => toggleSide('left')}
            title={panels.left ? 'Hide tools panel' : 'Show tools panel'}
            aria-label={panels.left ? 'Hide tools panel' : 'Show tools panel'}
            aria-expanded={panels.left}
          >
            <PanelLeft size={16} />
            <span className="stage-toggle-label">Tools</span>
          </button>
          <button
            type="button"
            className={`stage-icon-toggle ${panels.right ? 'is-open' : ''}`}
            onClick={() => toggleSide('right')}
            title={panels.right ? 'Hide color & layers panel' : 'Show color & layers panel'}
            aria-label={panels.right ? 'Hide color and layers panel' : 'Show color and layers panel'}
            aria-expanded={panels.right}
          >
            <PanelRight size={16} />
            <span className="stage-toggle-label">Color &amp; Layers</span>
          </button>
        </div>

        {playing && (
          <div className="playing-pill">
            <span className="playing-dot" />
            Playing preview
            {playbackFrameIndex != null && (
              <span className="playing-frame">
                {playbackFrameIndex + 1}/{doc?.frames.length ?? 1}
              </span>
            )}
            <button type="button" onClick={() => engine.pausePlayback()} title="Pause preview">
              <Pause size={13} />
            </button>
          </div>
        )}

        <div className="zoom-pill">
          <IconButton tip="Zoom out" tipPos="top" onClick={() => engine.zoomBy(1 / 1.25)}>
            <Minus size={15} />
          </IconButton>
          <button type="button" className="zoom-value" onClick={() => engine.resetZoom()} title="Reset to 100%">
            {Math.round(zoom * 100)}%
          </button>
          <IconButton tip="Zoom in" tipPos="top" onClick={() => engine.zoomBy(1.25)}>
            <Plus size={15} />
          </IconButton>
          <span className="zoom-sep" />
          <IconButton tip="Fit to screen (0)" tipPos="top" onClick={() => engine.fitView()}>
            <Maximize2 size={14} />
          </IconButton>
        </div>

        {holdPick &&
          createPortal(
            <div
              key={holdPick.key}
              className={`pst-hold-pick is-${holdPick.phase}`}
              style={{ left: holdPick.clientX, top: holdPick.clientY, '--hold-ms': `${holdPick.durationMs}ms` } as CSSProperties}
              role="status"
              aria-live="polite"
              aria-label={holdPick.phase === 'charging' ? 'Hold to pick color' : 'Picked color'}
              data-hold-phase={holdPick.phase}
              data-hold-ms={holdPick.durationMs}
            >
              {holdPick.phase === 'charging' ? (
                <>
                  <svg className="pst-hold-pick-ring" viewBox="0 0 48 48" aria-hidden="true">
                    <circle className="pst-hold-pick-ring-bg" cx="24" cy="24" r="21" />
                    <circle className="pst-hold-pick-ring-fill" cx="24" cy="24" r="21" pathLength={100} />
                  </svg>
                  <span className="pst-hold-pick-core">
                    <Pipette size={18} strokeWidth={2.2} />
                  </span>
                  <span className="pst-hold-pick-label">Hold to pick</span>
                </>
              ) : (
                <>
                  <span
                    className="pst-hold-pick-core is-picked"
                    style={{ background: colorToCss(holdPick.color ?? { r: 0, g: 0, b: 0, a: 1 }, 1) }}
                  >
                    <Pipette size={18} strokeWidth={2.2} />
                  </span>
                  <span className="pst-hold-pick-label">Picked</span>
                </>
              )}
            </div>,
            document.body,
          )}
      </div>
    </div>
  );
}
