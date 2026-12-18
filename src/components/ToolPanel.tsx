import {
  Check,
  ClipboardPaste,
  Copy,
  Maximize2,
  Minus,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { engine } from '../bridge';
import { BRUSH_PRESETS, renderBrushPreview } from '../engine/brushes';
import { BLEND_MODES, colorToCss, type BlendMode, type BrushSettings, type ColorValue } from '../engine/types';
import { useStudio } from '../store';
import { TOOLS } from './ToolRail';
import { Chip, Slider, Toggle } from './ui';

function BrushPreviewCanvas({
  settings,
  color,
  variant = 'brush',
}: {
  settings: BrushSettings;
  color: ColorValue;
  variant?: 'brush' | 'eraser';
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) renderBrushPreview(ref.current, settings, color, variant);
  }, [settings, color, variant]);
  return <canvas ref={ref} className="brush-preview-canvas" width={312} height={104} />;
}

function MirrorRow() {
  const symmetry = useStudio((s) => s.symmetry);
  const setSymmetry = useStudio((s) => s.setSymmetry);
  return (
    <button
      type="button"
      className={`mirror-chip ${symmetry ? 'is-on' : ''}`}
      onClick={() => setSymmetry(!symmetry)}
      title="Mirror strokes across the vertical centre line"
      aria-pressed={symmetry}
    >
      <span className="check-box" aria-hidden="true">
        {symmetry && <Check size={12} strokeWidth={3} />}
      </span>
      <span className="mirror-label">Mirror X symmetry</span>
    </button>
  );
}

function BrushSettingsView() {
  const brush = useStudio((s) => s.brush);
  const setBrush = useStudio((s) => s.setBrush);
  const selectPreset = useStudio((s) => s.selectPreset);
  const primary = useStudio((s) => s.primary);
  const pct = (v: number) => Math.round(v * 100);

  return (
    <div className="tool-panel-scroll">
      <div className="tool-intro-card">
        <div className="preview-wrap">
          <BrushPreviewCanvas settings={brush} color={primary} />
          <span className="preview-size-tag">{Math.round(brush.size)} px</span>
        </div>
      </div>

      <div className="settings-stack">
        <Slider label="Size" value={brush.size} min={1} max={320} step={1} onChange={(v) => setBrush({ size: v })} format={(v) => `${v} px`} />
        <Slider label="Opacity" value={pct(brush.opacity)} min={1} max={100} onChange={(v) => setBrush({ opacity: v / 100 })} format={(v) => `${v}%`} />
        <Slider label="Flow" value={pct(brush.flow)} min={1} max={100} onChange={(v) => setBrush({ flow: v / 100 })} format={(v) => `${v}%`} />
        <Slider label="Stabilizer" value={pct(brush.stabilizer)} min={0} max={95} onChange={(v) => setBrush({ stabilizer: v / 100 })} format={(v) => `${v}%`} />
      </div>

      <div className="pressure-row">
        <Chip active={brush.pressureSize} onClick={() => setBrush({ pressureSize: !brush.pressureSize })} title="Pen pressure controls stroke width">
          Pressure → Size
        </Chip>
        <Chip active={brush.pressureOpacity} onClick={() => setBrush({ pressureOpacity: !brush.pressureOpacity })} title="Pen pressure controls stroke opacity">
          Pressure → Opacity
        </Chip>
      </div>

      <MirrorRow />

      <details className="advanced">
        <summary>
          <span>Brush lab</span>
          <small>Hardness, texture, spacing, blend</small>
        </summary>
        <div className="settings-stack">
          <Slider label="Hardness" value={pct(brush.hardness)} min={0} max={100} onChange={(v) => setBrush({ hardness: v / 100 })} format={(v) => `${v}%`} />
          <Slider label="Spacing" value={pct(brush.spacing)} min={2} max={60} onChange={(v) => setBrush({ spacing: v / 100 })} format={(v) => `${v}%`} />
          <Slider label="Texture" value={pct(brush.texture)} min={0} max={100} onChange={(v) => setBrush({ texture: v / 100 })} format={(v) => `${v}%`} />
          <Slider label="Jitter" value={pct(brush.jitter)} min={0} max={100} onChange={(v) => setBrush({ jitter: v / 100 })} format={(v) => `${v}%`} />
          {brush.tip === 'flat' && (
            <>
              <Slider label="Nib angle" value={brush.angle} min={-90} max={90} onChange={(v) => setBrush({ angle: v })} format={(v) => `${v}°`} />
              <Slider label="Nib thickness" value={Math.round(brush.flatness * 100)} min={8} max={100} onChange={(v) => setBrush({ flatness: v / 100 })} format={(v) => `${v}%`} />
            </>
          )}
          <div className="field-row">
            <label htmlFor="brush-blend">Blend mode</label>
            <select id="brush-blend" className="select" value={brush.blend} onChange={(e) => setBrush({ blend: e.target.value as BlendMode })}>
              {BLEND_MODES.filter((b) => ['source-over', 'multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'color-dodge', 'difference', 'lighter'].includes(b.id)).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </details>

      <div className="section-heading">
        <span>Brushes</span>
        <small>{BRUSH_PRESETS.length} presets</small>
      </div>
      <div className="preset-grid">
        {BRUSH_PRESETS.map((p) => {
          const active = brush.presetId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              className={`preset-card ${active ? 'is-active' : ''}`}
              onClick={() => selectPreset(p.id)}
              title={`${p.name} — ${p.tagline}`}
            >
              <div className="preset-canvas">
                <BrushPreviewCanvas settings={p.settings} color={primary} />
                {active && (
                  <span className="preset-check">
                    <Check size={11} strokeWidth={3} />
                  </span>
                )}
              </div>
              <div className="preset-meta">
                <strong>{p.name}</strong>
                <small>{p.tagline}</small>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function EraserSettingsView() {
  const eraser = useStudio((s) => s.eraser);
  const setEraser = useStudio((s) => s.setEraser);
  const primary = useStudio((s) => s.primary);
  const pct = (v: number) => Math.round(v * 100);
  const previewSettings: BrushSettings = {
    presetId: 'eraser',
    tip: 'round',
    size: eraser.size,
    opacity: eraser.opacity,
    flow: eraser.flow,
    hardness: eraser.hardness,
    spacing: eraser.spacing,
    texture: 0,
    jitter: 0,
    angle: 0,
    flatness: 1,
    stabilizer: eraser.stabilizer,
    pressureSize: eraser.pressureSize,
    pressureOpacity: eraser.pressureOpacity,
    blend: 'source-over',
    glow: 0,
  };
  return (
    <div className="tool-panel-scroll">
      <div className="tool-intro-card">
        <div className="preview-wrap">
          <BrushPreviewCanvas settings={previewSettings} color={primary} variant="eraser" />
          <span className="preview-size-tag">{Math.round(eraser.size)} px</span>
        </div>
      </div>
      <div className="settings-stack">
        <Slider label="Size" value={eraser.size} min={1} max={300} onChange={(v) => setEraser({ size: v })} format={(v) => `${v} px`} />
        <Slider label="Opacity" value={pct(eraser.opacity)} min={1} max={100} onChange={(v) => setEraser({ opacity: v / 100 })} format={(v) => `${v}%`} />
        <Slider label="Flow" value={pct(eraser.flow)} min={1} max={100} onChange={(v) => setEraser({ flow: v / 100 })} format={(v) => `${v}%`} />
        <Slider label="Hardness" value={pct(eraser.hardness)} min={0} max={100} onChange={(v) => setEraser({ hardness: v / 100 })} format={(v) => `${v}%`} />
        <Slider label="Stabilizer" value={pct(eraser.stabilizer)} min={0} max={95} onChange={(v) => setEraser({ stabilizer: v / 100 })} format={(v) => `${v}%`} />
      </div>
      <div className="pressure-row">
        <Chip active={eraser.pressureSize} onClick={() => setEraser({ pressureSize: !eraser.pressureSize })}>
          Pressure → Size
        </Chip>
        <Chip active={eraser.pressureOpacity} onClick={() => setEraser({ pressureOpacity: !eraser.pressureOpacity })}>
          Pressure → Opacity
        </Chip>
      </div>
      <MirrorRow />
    </div>
  );
}

function SmudgeSettingsView() {
  const smudge = useStudio((s) => s.smudge);
  const setSmudge = useStudio((s) => s.setSmudge);
  return (
    <div className="tool-panel-scroll">
      <p className="tool-hint">Drag to pull and blend the paint under your cursor.</p>
      <div className="settings-stack">
        <Slider label="Size" value={smudge.size} min={4} max={240} onChange={(v) => setSmudge({ size: v })} format={(v) => `${v} px`} />
        <Slider label="Strength" value={Math.round(smudge.strength * 100)} min={5} max={100} onChange={(v) => setSmudge({ strength: v / 100 })} format={(v) => `${v}%`} />
      </div>
    </div>
  );
}

function BucketSettingsView() {
  const bucket = useStudio((s) => s.bucket);
  const setBucket = useStudio((s) => s.setBucket);
  const primary = useStudio((s) => s.primary);
  return (
    <div className="tool-panel-scroll">
      <div className="color-strip">
        <span className="color-dot" style={{ background: colorToCss(primary, 1) }} />
        <span>
          Fills with the <strong>primary color</strong>
        </span>
      </div>
      <div className="settings-stack">
        <Slider label="Tolerance" value={bucket.tolerance} min={0} max={100} onChange={(v) => setBucket({ tolerance: v })} format={(v) => `${v}`} />
        <Toggle checked={bucket.contiguous} onChange={(v) => setBucket({ contiguous: v })} label="Contiguous area" hint="Off fills every matching region on the layer" />
      </div>
    </div>
  );
}

function GradientSettingsView() {
  const gradient = useStudio((s) => s.gradient);
  const setGradient = useStudio((s) => s.setGradient);
  const primary = useStudio((s) => s.primary);
  const secondary = useStudio((s) => s.secondary);
  return (
    <div className="tool-panel-scroll">
      <div
        className="gradient-preview"
        style={{ background: `linear-gradient(90deg, ${colorToCss(primary, 1)}, ${gradient.mode === 'primary-transparent' ? colorToCss(primary, 0) : colorToCss(secondary, 1)})` }}
      />
      <div className="option-label">Shape</div>
      <div className="chip-grid two">
        <Chip active={gradient.type === 'linear'} onClick={() => setGradient({ type: 'linear' })}>
          Linear
        </Chip>
        <Chip active={gradient.type === 'radial'} onClick={() => setGradient({ type: 'radial' })}>
          Radial
        </Chip>
      </div>
      <div className="option-label">Colors</div>
      <div className="chip-col">
        <Chip active={gradient.mode === 'primary-transparent'} onClick={() => setGradient({ mode: 'primary-transparent' })}>
          Primary → Transparent
        </Chip>
        <Chip active={gradient.mode === 'primary-secondary'} onClick={() => setGradient({ mode: 'primary-secondary' })}>
          Primary → Secondary
        </Chip>
      </div>
      <div className="settings-stack">
        <Slider label="Opacity" value={Math.round(gradient.opacity * 100)} min={1} max={100} onChange={(v) => setGradient({ opacity: v / 100 })} format={(v) => `${v}%`} />
        <Toggle checked={gradient.reverse} onChange={(v) => setGradient({ reverse: v })} label="Reverse direction" />
      </div>
      <p className="tool-hint">Hold Shift while dragging to constrain the angle.</p>
    </div>
  );
}

function ShapeSettingsView() {
  const shape = useStudio((s) => s.shape);
  const setShape = useStudio((s) => s.setShape);
  const primary = useStudio((s) => s.primary);
  const secondary = useStudio((s) => s.secondary);
  return (
    <div className="tool-panel-scroll">
      <div className="option-label">Shape</div>
      <div className="chip-grid three">
        <Chip active={shape.kind === 'line'} onClick={() => setShape({ kind: 'line' })}>
          Line
        </Chip>
        <Chip active={shape.kind === 'rect'} onClick={() => setShape({ kind: 'rect' })}>
          Rectangle
        </Chip>
        <Chip active={shape.kind === 'ellipse'} onClick={() => setShape({ kind: 'ellipse' })}>
          Ellipse
        </Chip>
      </div>
      {shape.kind !== 'line' && (
        <>
          <div className="option-label">Paint</div>
          <div className="chip-grid three">
            <Chip active={shape.mode === 'stroke'} onClick={() => setShape({ mode: 'stroke' })}>
              Stroke
            </Chip>
            <Chip active={shape.mode === 'fill'} onClick={() => setShape({ mode: 'fill' })}>
              Fill
            </Chip>
            <Chip active={shape.mode === 'both'} onClick={() => setShape({ mode: 'both' })}>
              Both
            </Chip>
          </div>
          <div className="shape-legend">
            <span>
              <i style={{ background: colorToCss(primary, 1) }} /> Fill
            </span>
            <span>
              <i style={{ background: colorToCss(secondary, 1) }} /> Stroke
            </span>
          </div>
        </>
      )}
      <div className="settings-stack">
        <Slider label="Stroke width" value={shape.strokeWidth} min={1} max={80} onChange={(v) => setShape({ strokeWidth: v })} format={(v) => `${v} px`} />
        <Slider label="Opacity" value={Math.round(shape.opacity * 100)} min={1} max={100} onChange={(v) => setShape({ opacity: v / 100 })} format={(v) => `${v}%`} />
      </div>
      <MirrorRow />
      <p className="tool-hint">Hold Shift for 45° lines, squares and circles.</p>
    </div>
  );
}

function TextSettingsView() {
  const openModal = useStudio((s) => s.openModal);
  return (
    <div className="tool-panel-scroll">
      <p className="tool-hint">Click the canvas to place text, or open the editor to add it centred.</p>
      <button type="button" className="btn btn-primary btn-block" onClick={() => openModal({ type: 'text', x: 0, y: 0 })}>
        Open text editor
      </button>
    </div>
  );
}

function EyedropperSettingsView() {
  const eyedropper = useStudio((s) => s.eyedropper);
  const setEyedropper = useStudio((s) => s.setEyedropper);
  const primary = useStudio((s) => s.primary);
  return (
    <div className="tool-panel-scroll">
      <div className="color-strip">
        <span className="color-dot" style={{ background: colorToCss(primary, 1) }} />
        <span>
          Picked color: <strong>{colorToCss(primary, 1)}</strong>
        </span>
      </div>
      <Toggle checked={eyedropper.composite} onChange={(v) => setEyedropper({ composite: v })} label="Sample merged image" hint="Off samples only the active layer" />
      <p className="tool-hint">Right-click while using the Brush tool for the Quick Eyedropper.</p>
    </div>
  );
}

function SelectSettingsView() {
  const doc = useStudio((s) => s.doc);
  const hasSel = !!doc?.selectionActive;
  return (
    <div className="tool-panel-scroll">
      <p className="tool-hint">Drag a rectangle to select. Drag inside it to move pixels; painting stays inside the selection.</p>
      <div className="chip-grid two">
        <Chip onClick={() => engine.selectAll()}>Select all</Chip>
        <Chip onClick={() => engine.deselect()} disabled={!hasSel}>
          Deselect
        </Chip>
        <Chip onClick={() => engine.copySelection()} disabled={!hasSel}>
          <Copy size={13} /> Copy
        </Chip>
        <Chip onClick={() => engine.cutSelection()} disabled={!hasSel}>
          <Scissors size={13} /> Cut
        </Chip>
        <Chip onClick={() => engine.pasteClipboard()}>
          <ClipboardPaste size={13} /> Paste
        </Chip>
        <Chip onClick={() => engine.clearSelectionPixels('Clear selection')} disabled={!hasSel}>
          <Trash2 size={13} /> Clear
        </Chip>
      </div>
    </div>
  );
}

function HandSettingsView() {
  return (
    <div className="tool-panel-scroll">
      <p className="tool-hint">Drag to pan. Hold Space with any tool to pan temporarily.</p>
      <div className="chip-grid two">
        <Chip onClick={() => engine.fitView()}>Fit to screen</Chip>
        <Chip onClick={() => engine.zoomBy(1.3)}>Zoom in</Chip>
        <Chip onClick={() => engine.zoomBy(1 / 1.3)}>Zoom out</Chip>
        <Chip onClick={() => engine.resetZoom()}>100%</Chip>
      </div>
    </div>
  );
}

function ZoomSettingsView() {
  const view = useStudio((s) => s.view);
  return (
    <div className="tool-panel-scroll">
      <div className="zoom-readout">
        <span className="zoom-big">{Math.round(view.zoom * 100)}%</span>
        <span>current zoom</span>
      </div>
      <div className="chip-grid two">
        <Chip onClick={() => engine.zoomBy(1.25)}>
          <Plus size={13} /> Zoom in
        </Chip>
        <Chip onClick={() => engine.zoomBy(1 / 1.25)}>
          <Minus size={13} /> Zoom out
        </Chip>
        <Chip onClick={() => engine.fitView()}>
          <Maximize2 size={13} /> Fit to screen
        </Chip>
        <Chip onClick={() => engine.resetView()}>Reset view</Chip>
      </div>
      <p className="tool-hint">Click to zoom in, Alt+click to zoom out. Hold Z and drag anywhere to zoom.</p>
    </div>
  );
}

export function ToolPanel() {
  const activeTool = useStudio((s) => s.activeTool);
  const def = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0];
  const Icon = def.icon;
  return (
    <aside className="left-panel">
      <div className="tool-panel-head">
        <div className="tool-panel-icon">
          <Icon size={18} strokeWidth={1.9} />
        </div>
        <div className="tool-panel-title">
          {def.label}
          {def.key && def.key !== '—' && <span className="key-badge">{def.key}</span>}
        </div>
      </div>
      {activeTool === 'brush' && <BrushSettingsView />}
      {activeTool === 'eraser' && <EraserSettingsView />}
      {activeTool === 'smudge' && <SmudgeSettingsView />}
      {activeTool === 'bucket' && <BucketSettingsView />}
      {activeTool === 'gradient' && <GradientSettingsView />}
      {activeTool === 'shape' && <ShapeSettingsView />}
      {activeTool === 'text' && <TextSettingsView />}
      {activeTool === 'eyedropper' && <EyedropperSettingsView />}
      {activeTool === 'select' && <SelectSettingsView />}
      {activeTool === 'hand' && <HandSettingsView />}
      {activeTool === 'zoom' && <ZoomSettingsView />}
    </aside>
  );
}
