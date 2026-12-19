import {
  ClipboardPaste,
  Copy,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  LassoSelect,
  Maximize2,
  Minus,
  Move,
  Pipette,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scaling,
  Scissors,
  Shapes,
  SlidersHorizontal,
  SquareDashed,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLayoutEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { engine } from '../bridge';
import { colorToCss, type ShapeColorSource } from '../engine/types';
import { saveCurrentToGallery } from '../galleryService';
import { usePopover } from '../hooks';
import { useStudio } from '../store';
import { ModeSwitch, RangeField, TitleField } from './PaintBits';

/* ------------------------------------------------------------------ */
/*  Anchored popover                                                   */
/* ------------------------------------------------------------------ */

function PaintPopover({
  anchorRef,
  children,
  width = 310,
  label,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
  width?: number;
  label: string;
}) {
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden', top: 56, left: 8, width });
  useLayoutEffect(() => {
    const place = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = Math.min(width, vw - 16);
      let left = rect ? rect.left + rect.width / 2 - w / 2 : (vw - w) / 2;
      left = Math.max(8, Math.min(vw - w - 8, left));
      const top = rect ? Math.min(vh - 120, rect.bottom + 8) : 56;
      setStyle({ top, left, width: w });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchorRef, width]);
  return (
    <div className="pst-popover" role="dialog" aria-label={label} style={style}>
      {children}
    </div>
  );
}

function TopMenu({
  label,
  icon,
  width = 310,
  children,
}: {
  label: string;
  icon: ReactNode;
  width?: number;
  children: (close: () => void) => ReactNode;
}) {
  const pop = usePopover<HTMLDivElement>();
  return (
    <div className="pst-top-menu" ref={pop.ref}>
      <button
        type="button"
        className={`pst-top-circle ${pop.open ? 'is-open' : ''}`}
        onClick={pop.toggle}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={pop.open}
      >
        {icon}
      </button>
      {pop.open && (
        <PaintPopover anchorRef={pop.ref} width={width} label={label}>
          {children(pop.close)}
        </PaintPopover>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Menu contents                                                      */
/* ------------------------------------------------------------------ */

function ViewMenuContent() {
  const doc = useStudio((s) => s.doc);
  const zoom = useStudio((s) => s.view.zoom);
  const mode = useStudio((s) => s.mode);
  const timelineCollapsed = useStudio((s) => s.timelineCollapsed);
  const toggleTimelineCollapsed = useStudio((s) => s.toggleTimelineCollapsed);
  return (
    <div className="pst-pop-body">
      <div className="pst-pop-heading">
        <span>View</span>
        <small>{doc ? `${doc.width} x ${doc.height}` : ''}</small>
      </div>
      <ModeSwitch />
      <TitleField />
      <div className="pst-pop-section">
        <span className="pst-pop-label">Zoom</span>
        <div className="pst-zoom-row">
          <button type="button" className="pst-round-btn" onClick={() => engine.zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out">
            <Minus size={15} />
          </button>
          <button type="button" className="pst-zoom-value" onClick={() => engine.resetZoom()} title="Reset to 100%">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" className="pst-round-btn" onClick={() => engine.zoomBy(1.25)} aria-label="Zoom in" title="Zoom in">
            <Plus size={15} />
          </button>
        </div>
        <div className="pst-chip-row">
          <button type="button" className="pst-soft-btn" onClick={() => engine.fitView()} title="Fit the artwork to the stage (0)">
            <Maximize2 size={13} /> Fit
          </button>
          <button type="button" className="pst-soft-btn" onClick={() => engine.resetZoom()} title="Zoom to 100% (1)">
            100%
          </button>
          <button type="button" className="pst-soft-btn" onClick={() => engine.resetView()} title="Reset pan and rotation">
            Reset view
          </button>
        </div>
      </div>
      {mode === 'animate' && (
        <button type="button" className="pst-soft-btn pst-wide-btn" onClick={toggleTimelineCollapsed}>
          {timelineCollapsed ? 'Expand timeline' : 'Collapse timeline'}
        </button>
      )}
      <p className="pst-pop-hint">Two fingers pan, pinch to zoom and drag in a circle to rotate. Hold Z and drag to zoom, R and drag to rotate.</p>
    </div>
  );
}

function SelectionMenuContent() {
  const doc = useStudio((s) => s.doc);
  const selectMode = useStudio((s) => s.selectMode);
  const setSelectMode = useStudio((s) => s.setSelectMode);
  const transformMode = useStudio((s) => s.transformMode);
  const setTransformMode = useStudio((s) => s.setTransformMode);
  const setActiveTool = useStudio((s) => s.setActiveTool);
  const hasSel = !!doc?.selectionActive;
  const actions: { label: string; icon: ReactNode; run: () => void; disabled?: boolean }[] = [
    { label: 'Select all', icon: <SquareDashed size={15} />, run: () => engine.selectAll() },
    { label: 'Deselect', icon: <X size={15} />, run: () => engine.deselect(), disabled: !hasSel },
    { label: 'Copy', icon: <Copy size={15} />, run: () => engine.copySelection(), disabled: !hasSel },
    { label: 'Cut', icon: <Scissors size={15} />, run: () => engine.cutSelection(), disabled: !hasSel },
    { label: 'Paste', icon: <ClipboardPaste size={15} />, run: () => engine.pasteClipboard() },
    { label: 'Clear pixels', icon: <Trash2 size={15} />, run: () => engine.clearSelectionPixels('Clear selection'), disabled: !hasSel },
  ];
  const quickTransforms: { label: string; title: string; icon: ReactNode; run: () => void }[] = [
    { label: 'Rotate −15°', title: 'Rotate selection 15° counter-clockwise', icon: <RotateCcw size={14} />, run: () => engine.rotateSelection(-15) },
    { label: 'Rotate +15°', title: 'Rotate selection 15° clockwise', icon: <RotateCw size={14} />, run: () => engine.rotateSelection(15) },
    { label: 'Scale 90%', title: 'Scale selection down to 90%', icon: <ZoomOut size={14} />, run: () => engine.scaleSelection(0.9) },
    { label: 'Scale 110%', title: 'Scale selection up to 110%', icon: <ZoomIn size={14} />, run: () => engine.scaleSelection(1.1) },
    { label: 'Flip H', title: 'Flip selection horizontally', icon: <FlipHorizontal2 size={14} />, run: () => engine.flipSelection('horizontal') },
    { label: 'Flip V', title: 'Flip selection vertically', icon: <FlipVertical2 size={14} />, run: () => engine.flipSelection('vertical') },
  ];
  return (
    <div className="pst-pop-body">
      <div className="pst-pop-heading">
        <span>Selection</span>
        <small>{hasSel ? 'Selection active' : 'Nothing selected'}</small>
      </div>
      <div className="pst-pop-section">
        <span className="pst-pop-label">Select shape</span>
        <div className="pst-seg pst-seg-2" role="group" aria-label="Selection shape">
          <button
            type="button"
            className={selectMode === 'rect' ? 'is-active' : ''}
            aria-pressed={selectMode === 'rect'}
            onClick={() => {
              setSelectMode('rect');
              setActiveTool('select');
            }}
            title="Drag a rectangular selection (M)"
          >
            Rectangle
          </button>
          <button
            type="button"
            className={selectMode === 'lasso' ? 'is-active' : ''}
            aria-pressed={selectMode === 'lasso'}
            onClick={() => {
              setSelectMode('lasso');
              setActiveTool('select');
            }}
            title="Draw a freehand lasso selection (L)"
          >
            Lasso
          </button>
        </div>
      </div>
      <div className="pst-pop-section">
        <span className="pst-pop-label">Transform handles</span>
        <div className="pst-seg pst-seg-2" role="group" aria-label="Transform handle mode">
          <button
            type="button"
            className={transformMode === 'free' ? 'is-active' : ''}
            aria-pressed={transformMode === 'free'}
            onClick={() => {
              setTransformMode('free');
              setActiveTool('select');
            }}
            title="Free transform: drag inside to move, corners and edges to scale, top handle to rotate"
          >
            <Move size={12} /> Free
          </button>
          <button
            type="button"
            className={transformMode === 'perspective' ? 'is-active' : ''}
            aria-pressed={transformMode === 'perspective'}
            onClick={() => {
              setTransformMode('perspective');
              setActiveTool('select');
            }}
            title="Perspective transform: drag each corner independently to skew and taper the selection"
          >
            <Scaling size={12} /> Perspective
          </button>
        </div>
      </div>
      <div className="pst-pop-section">
        <span className="pst-pop-label">Transform selection</span>
        <div className="pst-xform-grid" role="group" aria-label="Quick transforms">
          {quickTransforms.map((t) => (
            <button key={t.label} type="button" className="pst-xform-btn" onClick={t.run} disabled={!hasSel} title={t.title}>
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="pst-menu-grid">
        {actions.map((a) => (
          <button key={a.label} type="button" className="pst-menu-tile" onClick={a.run} disabled={a.disabled}>
            {a.icon}
            <span>{a.label}</span>
          </button>
        ))}
      </div>
      <p className="pst-pop-hint">
        {transformMode === 'perspective'
          ? 'Perspective mode: drag a corner handle to move that corner freely for a tapered or skewed warp; drag inside to move and use the top handle to rotate. Hold Shift while rotating to snap to 15°.'
          : selectMode === 'lasso'
            ? 'Lasso: draw around an area, then drag inside to move, corner or edge handles to scale, and the top handle to rotate (Shift snaps 15°). Switch handles to Perspective to drag corners independently.'
            : 'Select: drag a rectangle, then move from inside, scale with corner or edge handles, and rotate with the top handle (Shift snaps 15°). Switch handles to Perspective to drag corners independently.'}
      </p>
    </div>
  );
}

function StabilizerMenuContent() {
  const activeTool = useStudio((s) => s.activeTool);
  const brush = useStudio((s) => s.brush);
  const eraser = useStudio((s) => s.eraser);
  const setBrush = useStudio((s) => s.setBrush);
  const setEraser = useStudio((s) => s.setEraser);
  const applicable = activeTool === 'brush' || activeTool === 'eraser';
  const value = activeTool === 'eraser' ? eraser.stabilizer : brush.stabilizer;
  return (
    <div className="pst-pop-body">
      <div className="pst-pop-heading">
        <span>Stabilizer</span>
        <small>{activeTool === 'eraser' ? 'Eraser' : 'Brush'}</small>
      </div>
      <div className="pst-switch-row">
        <span>Stabilize {activeTool === 'eraser' ? 'eraser' : 'brush'} strokes</span>
        <button
          type="button"
          role="switch"
          aria-checked={value > 0.01}
          aria-label="Toggle stabilizer"
          className={`pst-switch ${value > 0.01 ? 'is-on' : ''}`}
          disabled={!applicable}
          onClick={() => {
            const next = value > 0.01 ? 0 : 0.35;
            if (activeTool === 'eraser') setEraser({ stabilizer: next });
            else setBrush({ stabilizer: next });
          }}
        >
          <span />
        </button>
      </div>
      <RangeField
        label="Smoothing"
        value={Math.round(value * 100)}
        min={0}
        max={95}
        display={`${Math.round(value * 100)}%`}
        disabled={!applicable}
        onChange={(v) => {
          if (activeTool === 'eraser') setEraser({ stabilizer: v / 100 });
          else setBrush({ stabilizer: v / 100 });
        }}
      />
      <div className="pst-switch-row is-readonly">
        <span>Real time smoothing</span>
        <span className="pst-pill">{applicable && value > 0.01 ? 'On' : 'Off'}</span>
      </div>
      <p className="pst-pop-hint">
        {applicable
          ? 'Higher smoothing gives steadier curves with a slight follow lag. It is saved with the current brush.'
          : 'Stabilizer applies to the Brush and Eraser tools. Choose one of them to adjust its smoothing.'}
      </p>
    </div>
  );
}

function ShapeColorRow({
  label,
  source,
  custom,
  primary,
  secondary,
  onChangeSource,
  onChangeCustom,
}: {
  label: string;
  source: ShapeColorSource;
  custom: string;
  primary: { r: number; g: number; b: number; a: number };
  secondary: { r: number; g: number; b: number; a: number };
  onChangeSource: (source: ShapeColorSource) => void;
  onChangeCustom: (color: string) => void;
}) {
  const resolved = source === 'primary' ? colorToCss(primary, 1) : source === 'secondary' ? colorToCss(secondary, 1) : custom;
  return (
    <div className="pst-shape-color-row">
      <div className="pst-shape-color-head">
        <span className="pst-shape-color-label">{label}</span>
        <span className="pst-shape-color-preview" style={{ background: resolved }} title={`Current ${label.toLowerCase()}`} aria-label={`Current ${label.toLowerCase()}`} />
      </div>
      <div className="pst-shape-color-choices" role="group" aria-label={`${label} source`}>
        <button
          type="button"
          className={`pst-shape-color-btn ${source === 'primary' ? 'is-active' : ''}`}
          aria-pressed={source === 'primary'}
          onClick={() => onChangeSource('primary')}
          title="Same as the currently selected brush color"
        >
          <i style={{ background: colorToCss(primary, 1) }} />
          <span>Brush</span>
        </button>
        <button
          type="button"
          className={`pst-shape-color-btn ${source === 'secondary' ? 'is-active' : ''}`}
          aria-pressed={source === 'secondary'}
          onClick={() => onChangeSource('secondary')}
          title="Use the secondary color"
        >
          <i style={{ background: colorToCss(secondary, 1) }} />
          <span>Second</span>
        </button>
        <label className={`pst-shape-color-btn pst-shape-color-custom ${source === 'custom' ? 'is-active' : ''}`} title="Pick a custom color for this shape part">
          <input
            type="color"
            aria-label={`Custom ${label.toLowerCase()}`}
            value={custom}
            onChange={(e) => {
              onChangeSource('custom');
              onChangeCustom(e.target.value);
            }}
          />
          <i style={{ background: custom }} />
          <span>Custom</span>
        </label>
      </div>
    </div>
  );
}

function ShapeMenuContent({ close }: { close: () => void }) {
  const shape = useStudio((s) => s.shape);
  const setShape = useStudio((s) => s.setShape);
  const setActiveTool = useStudio((s) => s.setActiveTool);
  const primary = useStudio((s) => s.primary);
  const secondary = useStudio((s) => s.secondary);
  return (
    <div className="pst-pop-body">
      <div className="pst-pop-heading">
        <span>Shape tool</span>
        <small>Hold Shift to constrain</small>
      </div>
      <div className="pst-seg pst-seg-3" role="group" aria-label="Shape kind">
        {(['line', 'rect', 'ellipse'] as const).map((kind) => (
          <button key={kind} type="button" className={shape.kind === kind ? 'is-active' : ''} onClick={() => setShape({ kind })}>
            {kind === 'line' ? 'Line' : kind === 'rect' ? 'Rectangle' : 'Ellipse'}
          </button>
        ))}
      </div>
      <div className="pst-seg pst-seg-3" role="group" aria-label="Shape paint mode">
        {(['stroke', 'fill', 'both'] as const).map((mode) => (
          <button key={mode} type="button" className={shape.mode === mode ? 'is-active' : ''} onClick={() => setShape({ mode })}>
            {mode === 'stroke' ? 'Stroke' : mode === 'fill' ? 'Fill' : 'Both'}
          </button>
        ))}
      </div>
      {shape.kind === 'line' ? (
        <ShapeColorRow
          label="Line color"
          source={shape.strokeSource}
          custom={shape.strokeColor}
          primary={primary}
          secondary={secondary}
          onChangeSource={(strokeSource) => setShape({ strokeSource })}
          onChangeCustom={(strokeColor) => setShape({ strokeColor })}
        />
      ) : (
        <>
          {shape.mode !== 'stroke' && (
            <ShapeColorRow
              label="Fill color"
              source={shape.fillSource}
              custom={shape.fillColor}
              primary={primary}
              secondary={secondary}
              onChangeSource={(fillSource) => setShape({ fillSource })}
              onChangeCustom={(fillColor) => setShape({ fillColor })}
            />
          )}
          {shape.mode !== 'fill' && (
            <ShapeColorRow
              label="Outline color"
              source={shape.strokeSource}
              custom={shape.strokeColor}
              primary={primary}
              secondary={secondary}
              onChangeSource={(strokeSource) => setShape({ strokeSource })}
              onChangeCustom={(strokeColor) => setShape({ strokeColor })}
            />
          )}
        </>
      )}
      <RangeField label="Stroke width" value={shape.strokeWidth} min={1} max={80} display={`${shape.strokeWidth} px`} onChange={(v) => setShape({ strokeWidth: v })} />
      <RangeField label="Opacity" value={Math.round(shape.opacity * 100)} min={1} max={100} display={`${Math.round(shape.opacity * 100)}%`} onChange={(v) => setShape({ opacity: v / 100 })} />
      <button
        type="button"
        className="pst-primary-btn pst-wide-btn"
        onClick={() => {
          setActiveTool('shape');
          close();
        }}
      >
        <Shapes size={15} /> Use Shape tool
      </button>
      <p className="pst-pop-hint">Fill and outline colors can follow the current brush color, the secondary color, or a custom color picked here. The bottom sliders adjust width and opacity while the Shape tool is active.</p>
    </div>
  );
}

const SYMMETRY_MODES: { id: 'off' | 'x' | 'y' | 'quad' | 'radial'; label: string; name: string; hint: string }[] = [
  { id: 'off', label: 'Off', name: 'Symmetry off', hint: 'Draw freely with no mirrored copies.' },
  { id: 'x', label: 'Mirror X', name: 'Mirror X', hint: 'Reflect strokes across the vertical centre line.' },
  { id: 'y', label: 'Mirror Y', name: 'Mirror Y', hint: 'Reflect strokes across the horizontal centre line.' },
  { id: 'quad', label: '4-way', name: '4-way mirror', hint: 'Mirror across both centre lines for four matching strokes.' },
  { id: 'radial', label: 'Radial', name: 'Radial symmetry', hint: 'Repeat strokes around the centre in evenly spaced wedges.' },
];

function SymmetryMenuContent() {
  const symmetry = useStudio((s) => s.symmetry);
  const symmetryMode = useStudio((s) => s.symmetryMode);
  const symmetryCount = useStudio((s) => s.symmetryCount);
  const setSymmetry = useStudio((s) => s.setSymmetry);
  const setSymmetryMode = useStudio((s) => s.setSymmetryMode);
  const setSymmetryCount = useStudio((s) => s.setSymmetryCount);
  const active = SYMMETRY_MODES.find((m) => m.id === symmetryMode) ?? SYMMETRY_MODES[0];
  const summary = active.id === 'radial' ? `Radial ${symmetryCount}-fold` : active.name;
  return (
    <div className="pst-pop-body">
      <div className="pst-pop-heading">
        <span>Ruler &amp; symmetry</span>
        <small>{symmetry ? summary : 'Symmetry off'}</small>
      </div>
      <div className="pst-symmetry-card">
        <div className={`pst-symmetry-visual ${symmetry ? 'is-on' : ''}`} data-mode={symmetryMode} aria-hidden="true">
          <span className="pst-symmetry-axis" />
          {symmetryMode === 'y' || symmetryMode === 'quad' ? <span className="pst-symmetry-axis is-horizontal" /> : null}
          <span className="pst-symmetry-mark left" />
          <span className="pst-symmetry-mark right" />
        </div>
        <div className="pst-symmetry-copy">
          <strong>{active.name}</strong>
          <small>{active.id === 'radial' ? `${symmetryCount} mirrored copies repeat around the canvas centre.` : active.hint}</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={symmetry}
          aria-label="Mirror X symmetry"
          className={`pst-switch ${symmetry ? 'is-on' : ''}`}
          onClick={() => setSymmetry(!symmetry)}
          title="Toggle symmetry (turns Mirror X on when enabling)"
        >
          <span />
        </button>
      </div>
      <div className="pst-seg pst-seg-5 pst-symmetry-modes" role="group" aria-label="Symmetry type">
        {SYMMETRY_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={symmetryMode === m.id ? 'is-active' : ''}
            aria-pressed={symmetryMode === m.id}
            onClick={() => setSymmetryMode(m.id)}
            title={m.hint}
          >
            {m.label}
          </button>
        ))}
      </div>
      {symmetryMode === 'radial' && (
        <RangeField
          label="Radial copies"
          value={symmetryCount}
          min={2}
          max={12}
          display={`${symmetryCount}`}
          onChange={(v) => setSymmetryCount(v)}
        />
      )}
      <p className="pst-pop-hint">
        Works with Brush, Eraser, Smudge, Blur, mixing brushes and Shape strokes. Dashed guides on the canvas show the active mirror lines or radial spokes.
      </p>
    </div>
  );
}

function InsertMenuContent({
  close,
  onImportImage,
  onOpenNew,
  onOpenReference,
}: {
  close: () => void;
  onImportImage: () => void;
  onOpenNew?: () => void;
  onOpenReference: () => void;
}) {
  const openModal = useStudio((s) => s.openModal);
  const actions: { label: string; hint: string; icon: ReactNode; run: () => void }[] = [
    { label: 'Import image as layer', hint: 'PNG, JPEG, WebP, GIF or BMP', icon: <ImagePlus size={17} />, run: onImportImage },
    { label: 'Reference window...', hint: 'Import, drag, resize and color-pick from a reference', icon: <Pipette size={17} />, run: onOpenReference },
    { label: 'Add text...', hint: 'Place typography on the canvas', icon: <Type size={17} />, run: () => openModal({ type: 'text', x: 0, y: 0 }) },
    { label: 'Add empty layer', hint: 'Insert above the active layer', icon: <LassoSelect size={17} />, run: () => engine.addLayer() },
    { label: 'Save to My Gallery', hint: 'Stored locally on this device', icon: <Save size={17} />, run: () => void saveCurrentToGallery() },
    { label: 'Timelapse...', hint: 'Preview and export the speedpaint', icon: <Play size={17} />, run: () => openModal({ type: 'timelapse' }) },
    ...(onOpenNew ? [{ label: 'New artwork...', hint: 'Start a fresh canvas', icon: <Plus size={17} />, run: onOpenNew }] : []),
  ];
  return (
    <div className="pst-pop-body">
      <div className="pst-pop-heading">
        <span>Materials &amp; import</span>
        <small>Add content to your artwork</small>
      </div>
      <div className="pst-menu-list">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            className="pst-menu-item"
            onClick={() => {
              a.run();
              close();
            }}
          >
            <span className="pst-menu-item-icon">{a.icon}</span>
            <span className="pst-menu-item-text">
              <strong>{a.label}</strong>
              <small>{a.hint}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Top bar                                                            */
/* ------------------------------------------------------------------ */

export function PaintTopBar({
  onImportImage,
  onOpenNew,
  onOpenReference,
}: {
  onImportImage: () => void;
  onOpenNew?: () => void;
  onOpenReference: () => void;
}) {
  const doc = useStudio((s) => s.doc);
  return (
    <header className="pst-topbar" role="toolbar" aria-label="Studio controls">
      <div className="pst-history">
        <button
          type="button"
          className="pst-top-circle"
          disabled={!doc?.canUndo}
          onClick={() => engine.undo()}
          title={doc?.canUndo ? `Undo ${doc.undoLabel} (Ctrl+Z)` : 'Nothing to undo'}
          aria-label={doc?.canUndo ? `Undo ${doc.undoLabel}` : 'Undo'}
        >
          <Undo2 size={18} />
        </button>
        <button
          type="button"
          className="pst-top-circle"
          disabled={!doc?.canRedo}
          onClick={() => engine.redo()}
          title={doc?.canRedo ? `Redo ${doc.redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'}
          aria-label={doc?.canRedo ? `Redo ${doc.redoLabel}` : 'Redo'}
        >
          <Redo2 size={18} />
        </button>
      </div>
      <div className="pst-top-menus">
        <TopMenu label="View" icon={<Eye size={18} />} width={300}>
          {() => <ViewMenuContent />}
        </TopMenu>
        <TopMenu label="Selection" icon={<LassoSelect size={18} />} width={290}>
          {() => <SelectionMenuContent />}
        </TopMenu>
        <TopMenu label="Stabilizer" icon={<SlidersHorizontal size={18} />} width={292}>
          {() => <StabilizerMenuContent />}
        </TopMenu>
        <TopMenu label="Shape tool" icon={<Shapes size={18} />} width={300}>
          {(close) => <ShapeMenuContent close={close} />}
        </TopMenu>
        <TopMenu label="Ruler and symmetry" icon={<Ruler size={18} />} width={300}>
          {() => <SymmetryMenuContent />}
        </TopMenu>
        <TopMenu label="Materials and import" icon={<ImagePlus size={18} />} width={300}>
          {(close) => <InsertMenuContent close={close} onImportImage={onImportImage} onOpenNew={onOpenNew} onOpenReference={onOpenReference} />}
        </TopMenu>
      </div>
    </header>
  );
}
