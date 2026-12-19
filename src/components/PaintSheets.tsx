import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clapperboard,
  Copy,
  Download,
  Droplets,
  ChevronRight,
  Eye,
  EyeOff,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Image as ImageIcon,
  Info,
  Keyboard,
  Layers,
  Lock,
  LockOpen,
  Merge,
  Pipette,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { engine } from '../bridge';
import { BRUSH_PRESETS } from '../engine/brushes';
import { mixColorRgb, resolveMixer } from '../engine/colorMix';
import {
  BLEND_MODES,
  clamp,
  colorToCss,
  filterDefaults,
  hexToRgb,
  hsvToRgb,
  rgbToHex,
  rgbToHsv,
  type BlendMode,
  type ColorMixingMode,
  type FilterId,
  type FilterParams,
  type LayerInfo,
  type MixerSettings,
} from '../engine/types';
import { saveCurrentToGallery } from '../galleryService';
import { usePwa } from '../pwa';
import { useStudio } from '../store';
import { APP_VERSION } from '../version';
import { BrushPreview, ModeSwitch, RangeField, TitleField, TOOL_SHORT_LABELS } from './PaintBits';
import { TOOLS } from './ToolRail';

export type SheetId = null | 'tools' | 'brush' | 'color' | 'layers' | 'menu' | 'export' | 'filters';

const SHEET_TITLES: Record<Exclude<SheetId, null>, string> = {
  tools: 'Tools',
  brush: 'Brush',
  color: 'Color',
  layers: 'Layer',
  menu: 'Menu',
  export: 'Export',
  filters: 'Filters & adjustments',
};

function SheetHead({ title, onClose, sub }: { title: string; onClose: () => void; sub?: string }) {
  return (
    <header className="pst-sheet-head">
      <div className="pst-sheet-title">
        <h2>{title}</h2>
        {sub && <small>{sub}</small>}
      </div>
      <button type="button" className="pst-sheet-close" onClick={onClose} aria-label="Close panel" title="Close">
        <X size={17} />
      </button>
    </header>
  );
}

function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`pst-switch-row ${checked ? 'is-on' : ''}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      title={hint}
    >
      <span className="pst-switch-copy">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <span className={`pst-switch ${checked ? 'is-on' : ''}`} aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Tools sheet                                                        */
/* ------------------------------------------------------------------ */

function ToolSheet({ onClose }: { onClose: () => void }) {
  const activeTool = useStudio((s) => s.activeTool);
  const setActiveTool = useStudio((s) => s.setActiveTool);
  const selectMode = useStudio((s) => s.selectMode);
  const setSelectMode = useStudio((s) => s.setSelectMode);
  const liquify = useStudio((s) => s.liquify);
  const setLiquify = useStudio((s) => s.setLiquify);
  const symmetry = useStudio((s) => s.symmetry);
  const setSymmetry = useStudio((s) => s.setSymmetry);
  return (
    <>
      <SheetHead title="Tools" onClose={onClose} />
      <div className="pst-tool-grid" role="listbox" aria-label="Drawing tools">
        {TOOLS.map((t) => {
          const Icon = t.icon;
          const active = activeTool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="option"
              aria-selected={active}
              className={`pst-tool-tile ${active ? 'is-active' : ''}`}
              onClick={() => {
                setActiveTool(t.id);
                onClose();
              }}
              title={t.key && t.key !== '?"' ? `${t.label} (${t.key})` : t.label}
            >
              <span className="pst-tool-tile-icon">
                <Icon size={22} strokeWidth={1.8} />
              </span>
              <span>{TOOL_SHORT_LABELS[t.id] ?? t.label}</span>
            </button>
          );
        })}
      </div>
      <div className="pst-sheet-submode">
        <span className="pst-panel-label">Select shape</span>
        <div className="pst-seg pst-seg-2" role="group" aria-label="Select shape">
          {(['rect', 'lasso'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={selectMode === mode ? 'is-active' : ''}
              aria-pressed={selectMode === mode}
              onClick={() => {
                setSelectMode(mode);
                setActiveTool('select');
                onClose();
              }}
              title={mode === 'rect' ? 'Rectangular selection (M)' : 'Freehand lasso selection (L)'}
            >
              {mode === 'rect' ? 'Rectangle' : 'Lasso'}
            </button>
          ))}
        </div>
      </div>
      <div className="pst-liquify-row">
        <span className="pst-panel-label">Liquify</span>
        <div className="pst-seg pst-seg-4" role="group" aria-label="Liquify mode">
          {(
            [
              ['push', 'Push', 'Drag pixels along the stroke like pushing wet paint'],
              ['twirl', 'Twirl', 'Drag sideways to swirl pixels around the brush'],
              ['pinch', 'Pinch', 'Pull pixels inward toward the brush centre'],
              ['bloat', 'Bloat', 'Expand pixels outward from the brush centre'],
            ] as const
          ).map(([mode, label, hint]) => (
            <button
              key={mode}
              type="button"
              className={liquify.mode === mode ? 'is-active' : ''}
              aria-pressed={liquify.mode === mode}
              onClick={() => {
                setLiquify({ mode });
                setActiveTool('liquify');
                onClose();
              }}
              title={hint}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={symmetry}
        className={`pst-sheet-toggle-strip ${symmetry ? 'is-on' : ''}`}
        onClick={() => setSymmetry(!symmetry)}
        title="Mirror strokes across the vertical centre line"
      >
        <span className="pst-switch-copy">
          <span>Mirror X symmetry</span>
          <small>Reflect strokes across the centre line</small>
        </span>
        <span className={`pst-switch ${symmetry ? 'is-on' : ''}`} aria-hidden="true">
          <span />
        </span>
      </button>
      <p className="pst-sheet-hint">Brush, eraser, smudge, liquify and blur sizes are on the bottom sliders. Tap a tool to switch to it; choose Rectangle or Lasso for Select and Push, Twirl, Pinch or Bloat for Liquify here.</p>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Brush sheet                                                        */
/* ------------------------------------------------------------------ */

const BRUSH_FILTERS = ['All', 'Inking', 'Sketch', 'Paint', 'Mix'] as const;
type BrushFilter = (typeof BRUSH_FILTERS)[number];

const MIX_MODES: { id: ColorMixingMode; label: string; hint: string }[] = [
  { id: 'regular', label: 'Regular', hint: 'Direct digital blend - smooth, even colour mixing.' },
  { id: 'perceptual', label: 'Perceptual', hint: 'OKLab blend with balanced lightness for glazing and luminous gradients.' },
  { id: 'pigment', label: 'Pigment', hint: 'Subtractive OKLCh blend that carries hue and deepens dense mixes like real paint.' },
];

function BrushSheet({ onClose }: { onClose: () => void }) {
  const brush = useStudio((s) => s.brush);
  const primary = useStudio((s) => s.primary);
  const setBrush = useStudio((s) => s.setBrush);
  const selectPreset = useStudio((s) => s.selectPreset);
  const [filter, setFilter] = useState<BrushFilter>('All');
  const [query, setQuery] = useState('');

  const activePreset = BRUSH_PRESETS.find((p) => p.id === brush.presetId) ?? BRUSH_PRESETS[0];
  const mixerOn = !!brush.mixer?.enabled;
  const mix = resolveMixer(brush.mixer);
  const pct = (v: number) => Math.round(v * 100);

  const updateMixer = (patch: Partial<MixerSettings>) => {
    setBrush({ mixer: { ...mix, enabled: mixerOn, ...patch } });
  };
  const toggleMixer = () => setBrush({ mixer: { ...mix, enabled: !mixerOn } });

  const q = query.trim().toLowerCase();
  const presets = BRUSH_PRESETS.filter((p) => {
    const inFilter = filter === 'All' || p.group === filter;
    const inQuery = !q || `${p.name} ${p.tagline} ${p.group}`.toLowerCase().includes(q);
    return inFilter && inQuery;
  });
  const activeMixHint = MIX_MODES.find((m) => m.id === mix.colorMixing)?.hint ?? '';

  return (
    <>
      <SheetHead title={`Brush (${BRUSH_PRESETS.length})`} onClose={onClose} sub={`${BRUSH_PRESETS.filter((p) => p.settings.mixer?.enabled).length} paint-mixing presets`} />

      <div className="pst-brush-hero">
        <div className="pst-preview-paper pst-paper-checker">
          <BrushPreview settings={brush} color={primary} />
        </div>
        <div className="pst-brush-hero-info">
          <strong>{activePreset.name}</strong>
          <small>{activePreset.tagline}</small>
          <div className="pst-brush-hero-meta">
            <span>{Math.round(brush.size)} px</span>
            <span>{Math.round(brush.opacity * 100)}% opacity</span>
            {activePreset.group !== 'Mix' && <span>{activePreset.group}</span>}
            {mixerOn && <em>Paint mixing</em>}
          </div>
        </div>
      </div>

      <div className="pst-brush-browse">
        <div className="pst-tabs-scroll" role="tablist" aria-label="Brush groups">
          {BRUSH_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              className={`pst-tab ${filter === f ? 'is-active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
        <label className="pst-search">
          <Search size={14} />
          <input
            type="search"
            placeholder="Search brushes"
            aria-label="Search brushes"
            value={query}
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>

      <div className="pst-preset-list" aria-label="Brush presets">
        {presets.map((p) => {
          const active = p.id === brush.presetId;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              className={`pst-preset-row ${active ? 'is-active' : ''}`}
              onClick={() => selectPreset(p.id)}
              title={`${p.name} - ${p.tagline}`}
            >
              <span className="pst-preset-thumb pst-paper-checker">
                <BrushPreview settings={p.settings} color={primary} mini />
              </span>
              <span className="pst-preset-text">
                <strong>{p.name}</strong>
                <small>{p.tagline}</small>
              </span>
              <span className="pst-preset-meta">
                {p.settings.mixer?.enabled && <em>Mix</em>}
                <b>{Math.round(p.settings.size)}</b>
              </span>
              {active && (
                <span className="pst-preset-check" aria-hidden="true">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
        {presets.length === 0 && <p className="pst-empty">No brushes match that search.</p>}
      </div>

      <section className={`pst-mixer-panel ${mixerOn ? 'is-on' : ''}`} aria-label="Paint mixing">
        <div className="pst-mixer-head">
          <div>
            <strong>Paint mixing</strong>
            <small>Carry paint, pick up canvas colors and blend wet edges.</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={mixerOn}
            aria-label="Enable paint mixing"
            className={`pst-switch ${mixerOn ? 'is-on' : ''}`}
            onClick={toggleMixer}
          >
            <span />
          </button>
        </div>
        {mixerOn ? (
          <>
            <div className="pst-seg pst-seg-3" role="tablist" aria-label="Paint mixing model">
              {MIX_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mix.colorMixing === m.id}
                  className={mix.colorMixing === m.id ? 'is-active' : ''}
                  onClick={() => updateMixer({ colorMixing: m.id })}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="pst-mixer-hint">{activeMixHint}</p>
            <div className="pst-range-grid">
              <RangeField label="Wetness" value={mix.wet} min={0} max={100} display={`${Math.round(mix.wet)}%`} onChange={(v) => updateMixer({ wet: v })} />
              <RangeField label="Paint load" value={mix.load} min={0} max={100} display={`${Math.round(mix.load)}%`} onChange={(v) => updateMixer({ load: v })} />
              <RangeField label="Mix strength" value={mix.mix} min={0} max={100} display={`${Math.round(mix.mix)}%`} onChange={(v) => updateMixer({ mix: v })} />
              <RangeField label="Paint carry" value={mix.paintLife} min={0} max={100} display={`${Math.round(mix.paintLife)}%`} onChange={(v) => updateMixer({ paintLife: v })} />
              <RangeField label="Bristle blend" value={mix.diffusion} min={0} max={100} display={`${Math.round(mix.diffusion)}%`} onChange={(v) => updateMixer({ diffusion: v })} />
              {mix.colorMixing === 'perceptual' && (
                <RangeField label="Perceptual blend" value={mix.perceptual} min={0} max={100} display={`${Math.round(mix.perceptual)}%`} onChange={(v) => updateMixer({ perceptual: v })} />
              )}
              {mix.colorMixing === 'pigment' && (
                <RangeField label="Hue vividness" value={mix.hueBlend} min={0} max={100} display={`${Math.round(mix.hueBlend)}%`} onChange={(v) => updateMixer({ hueBlend: v })} />
              )}
            </div>
            <div className="pst-switch-grid">
              <SwitchRow label="Auto load" hint="Reload brush color each stroke" checked={mix.autoLoad} onChange={(v) => updateMixer({ autoLoad: v })} />
              <SwitchRow label="Auto clean" hint="Clear carried paint after each stroke" checked={mix.autoClean} onChange={(v) => updateMixer({ autoClean: v })} />
              <SwitchRow label="Sample merged" hint="Pick up from all visible layers" checked={mix.sampleAllLayers} onChange={(v) => updateMixer({ sampleAllLayers: v })} />
              <SwitchRow label="Mix with canvas" hint="Blend deposit with paint already on the layer" checked={mix.mixWithCanvas} onChange={(v) => updateMixer({ mixWithCanvas: v })} />
            </div>
            {mix.colorMixing !== 'regular' && (
              <div className="pst-blend-sample" aria-label="Color mixing sample">
                <span>{mix.colorMixing === 'pigment' ? 'Pigment blend' : 'Perceptual blend'}</span>
                <div className="pst-blend-strip">
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const c = mixColorRgb(
                      { r: 30, g: 64, b: 175 },
                      { r: 250, g: 204, b: 21 },
                      t,
                      mix.colorMixing,
                      { perceptualStrength: mix.perceptual / 100, hueBlend: mix.hueBlend / 100 },
                    );
                    return <i key={t} style={{ background: `rgb(${c.r}, ${c.g}, ${c.b})` }} title={`rgb(${c.r}, ${c.g}, ${c.b})`} />;
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="pst-mixer-off">Turn on Paint mixing to add a wet reservoir to this brush. Try a <strong>Mix</strong> preset for ready-made pigment, oil, watercolor and blender brushes.</p>
        )}
      </section>

      <details className="pst-details">
        <summary>
          <span>Brush lab</span>
          <small>Flow, hardness, texture, spacing, pressure and blend</small>
          <ChevronDown size={15} />
        </summary>
        <div className="pst-range-grid">
          <RangeField label="Flow" value={pct(brush.flow)} min={1} max={100} display={`${pct(brush.flow)}%`} onChange={(v) => setBrush({ flow: v / 100 })} />
          <RangeField label="Hardness" value={pct(brush.hardness)} min={0} max={100} display={`${pct(brush.hardness)}%`} onChange={(v) => setBrush({ hardness: v / 100 })} />
          <RangeField label="Spacing" value={Math.round(brush.spacing * 100)} min={2} max={60} display={`${pct(brush.spacing)}%`} onChange={(v) => setBrush({ spacing: v / 100 })} />
          <RangeField label="Texture" value={pct(brush.texture)} min={0} max={100} display={`${pct(brush.texture)}%`} onChange={(v) => setBrush({ texture: v / 100 })} />
          <RangeField label="Jitter" value={pct(brush.jitter)} min={0} max={100} display={`${pct(brush.jitter)}%`} onChange={(v) => setBrush({ jitter: v / 100 })} />
          <RangeField label="Stabilizer" value={pct(brush.stabilizer)} min={0} max={95} display={`${pct(brush.stabilizer)}%`} onChange={(v) => setBrush({ stabilizer: v / 100 })} />
          {brush.tip === 'flat' && (
            <>
              <RangeField label="Nib angle" value={brush.angle} min={-90} max={90} display={`${brush.angle} deg`} onChange={(v) => setBrush({ angle: v })} />
              <RangeField label="Nib thickness" value={Math.round(brush.flatness * 100)} min={8} max={100} display={`${pct(brush.flatness)}%`} onChange={(v) => setBrush({ flatness: v / 100 })} />
            </>
          )}
        </div>
        <div className="pst-chip-row">
          <button type="button" className={`pst-chip ${brush.pressureSize ? 'is-active' : ''}`} aria-pressed={brush.pressureSize} onClick={() => setBrush({ pressureSize: !brush.pressureSize })} title="Pen pressure controls stroke width">
            Pressure to size
          </button>
          <button type="button" className={`pst-chip ${brush.pressureOpacity ? 'is-active' : ''}`} aria-pressed={brush.pressureOpacity} onClick={() => setBrush({ pressureOpacity: !brush.pressureOpacity })} title="Pen pressure controls stroke opacity">
            Pressure to opacity
          </button>
        </div>
        <label className="pst-select-field">
          <span>Blend mode</span>
          <select className="pst-select" value={brush.blend} onChange={(e) => setBrush({ blend: e.target.value as BlendMode })}>
            {BLEND_MODES.filter((b) => ['source-over', 'multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'color-dodge', 'difference', 'lighter'].includes(b.id)).map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      </details>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Color wheel sheet                                                  */
/* ------------------------------------------------------------------ */

const COLOR_SWATCHES = [
  '#0b1020', '#1f2937', '#475569', '#94a3b8', '#e2e8f0', '#ffffff', '#7f1d1d', '#dc2626',
  '#ff6b4a', '#f59e0b', '#fde047', '#a3e635', '#22c55e', '#0d9488', '#22d3ee', '#3b82f6',
  '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f9a8d4', '#78350f', '#b45309', '#d6a77a',
];

const WHEEL_SIZE = 236;
const WHEEL_C = WHEEL_SIZE / 2;
const RING_OUT = 112;
const RING_IN = 86;
const DIA_R = 68;
const RING_MID = (RING_OUT + RING_IN) / 2;

function buildWheelBase(hue: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = WHEEL_SIZE;
  cv.height = WHEEL_SIZE;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE);
  const data = img.data;
  for (let y = 0; y < WHEEL_SIZE; y++) {
    for (let x = 0; x < WHEEL_SIZE; x++) {
      const dx = x + 0.5 - WHEEL_C;
      const dy = y + 0.5 - WHEEL_C;
      const r = Math.hypot(dx, dy);
      let rgb: { r: number; g: number; b: number } | null = null;
      let a = 0;
      const ringAlpha = Math.min(r - RING_IN + 0.5, RING_OUT - r + 0.5);
      if (ringAlpha > 0) {
        let h = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (h < 0) h += 360;
        rgb = hsvToRgb(h, 1, 1);
        a = clamp(ringAlpha, 0, 1);
      } else {
        const l1 = Math.abs(dx) + Math.abs(dy);
        const diaAlpha = DIA_R - l1 + 0.5;
        if (diaAlpha > 0) {
          const s = clamp((1 + (dx + dy) / DIA_R) / 2, 0, 1);
          const v = clamp((1 + (dx - dy) / DIA_R) / 2, 0, 1);
          rgb = hsvToRgb(hue, s, v);
          a = clamp(diaAlpha, 0, 1);
        }
      }
      if (!rgb || a <= 0) continue;
      const i = (y * WHEEL_SIZE + x) * 4;
      data[i] = Math.round(rgb.r);
      data[i + 1] = Math.round(rgb.g);
      data[i + 2] = Math.round(rgb.b);
      data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function ColorWheelSheet({ onClose }: { onClose: () => void }) {
  const primary = useStudio((s) => s.primary);
  const recentColors = useStudio((s) => s.recentColors);
  const setPrimary = useStudio((s) => s.setPrimary);
  const [tab, setTab] = useState<'Palette' | 'RGB' | 'HSB'>('Palette');
  const [hue, setHue] = useState(() => {
    const hsv = rgbToHsv(primary.r, primary.g, primary.b);
    return hsv.s > 0.01 && hsv.v > 0.01 ? hsv.h : 0;
  });
  const [hexInput, setHexInput] = useState(rgbToHex(primary.r, primary.g, primary.b));
  const [hexFocused, setHexFocused] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<'ring' | 'diamond' | null>(null);
  const hueRef = useRef(hue);
  const hsvRef = useRef(rgbToHsv(primary.r, primary.g, primary.b));
  const primaryRef = useRef(primary);
  const baseRef = useRef<{ hue: number; canvas: HTMLCanvasElement } | null>(null);
  hueRef.current = hue;
  primaryRef.current = primary;

  useEffect(() => {
    if (dragRef.current) return;
    const hsv = rgbToHsv(primary.r, primary.g, primary.b);
    hsvRef.current = hsv;
    if (hsv.s > 0.01 && hsv.v > 0.01) {
      setHue(hsv.h);
      hueRef.current = hsv.h;
    }
  }, [primary.r, primary.g, primary.b]);

  useEffect(() => {
    if (!hexFocused) setHexInput(rgbToHex(primary.r, primary.g, primary.b));
  }, [primary.r, primary.g, primary.b, hexFocused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(WHEEL_SIZE * dpr) || canvas.height !== Math.round(WHEEL_SIZE * dpr)) {
      canvas.width = Math.round(WHEEL_SIZE * dpr);
      canvas.height = Math.round(WHEEL_SIZE * dpr);
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, WHEEL_SIZE, WHEEL_SIZE);
    if (!baseRef.current || baseRef.current.hue !== hue) {
      baseRef.current = { hue, canvas: buildWheelBase(hue) };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(baseRef.current.canvas, 0, 0, WHEEL_SIZE, WHEEL_SIZE);

    // Ring thumb (current hue)
    const hr = (hue * Math.PI) / 180;
    const rx = WHEEL_C + Math.cos(hr) * RING_MID;
    const ry = WHEEL_C + Math.sin(hr) * RING_MID;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 1;
    ctx.beginPath();
    ctx.arc(rx, ry, 8, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${hsvToRgb(hue, 1, 1).r}, ${hsvToRgb(hue, 1, 1).g}, ${hsvToRgb(hue, 1, 1).b})`;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    // Diamond thumb (saturation + brightness)
    const hsvNow = rgbToHsv(primary.r, primary.g, primary.b);
    const s = dragRef.current === 'diamond' ? hsvRef.current.s : hsvNow.s;
    const v = dragRef.current === 'diamond' ? hsvRef.current.v : hsvNow.v;
    const tx = WHEEL_C + (s + v - 1) * DIA_R;
    const ty = WHEEL_C + (s - v) * DIA_R;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 1;
    ctx.beginPath();
    ctx.arc(tx, ty, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = colorToCss(primary, 1);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2.75;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }, [hue, primary]);

  const applySV = (s: number, v: number) => {
    const ns = clamp(s, 0, 1);
    const nv = clamp(v, 0, 1);
    hsvRef.current = { h: hueRef.current, s: ns, v: nv };
    const rgb = hsvToRgb(hueRef.current, ns, nv);
    setPrimary({ ...rgb, a: primaryRef.current.a }, false);
  };

  const applyHue = (h: number) => {
    const nh = ((h % 360) + 360) % 360;
    hueRef.current = nh;
    setHue(nh);
    let { s, v } = hsvRef.current;
    if (s < 0.01) s = 1;
    if (v < 0.01) v = 1;
    hsvRef.current = { h: nh, s, v };
    const rgb = hsvToRgb(nh, s, v);
    setPrimary({ ...rgb, a: primaryRef.current.a }, false);
  };

  const wheelPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      dx: ((clientX - rect.left) * WHEEL_SIZE) / rect.width - WHEEL_C,
      dy: ((clientY - rect.top) * WHEEL_SIZE) / rect.height - WHEEL_C,
    };
  };

  const applyWheelDrag = (mode: 'ring' | 'diamond', clientX: number, clientY: number) => {
    const pt = wheelPoint(clientX, clientY);
    if (!pt) return;
    if (mode === 'ring') {
      applyHue((Math.atan2(pt.dy, pt.dx) * 180) / Math.PI);
    } else {
      applySV((1 + (pt.dx + pt.dy) / DIA_R) / 2, (1 + (pt.dx - pt.dy) / DIA_R) / 2);
    }
  };

  const onWheelDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const pt = wheelPoint(e.clientX, e.clientY);
    if (!pt) return;
    const r = Math.hypot(pt.dx, pt.dy);
    if (r >= RING_IN - 7 && r <= RING_OUT + 7) dragRef.current = 'ring';
    else if (Math.abs(pt.dx) + Math.abs(pt.dy) <= DIA_R + 8) dragRef.current = 'diamond';
    else return;
    e.currentTarget.setPointerCapture(e.pointerId);
    applyWheelDrag(dragRef.current, e.clientX, e.clientY);
  };
  const onWheelMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    applyWheelDrag(dragRef.current, e.clientX, e.clientY);
  };
  const onWheelUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setPrimary(useStudio.getState().primary, true);
  };

  const commitHex = (value: string) => {
    const raw = value.trim();
    const m = /^#?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.exec(raw);
    if (!m) {
      setHexInput(rgbToHex(primary.r, primary.g, primary.b));
      return;
    }
    const rgb = hexToRgb(m[1]);
    setHexInput(rgbToHex(rgb.r, rgb.g, rgb.b));
    setPrimary({ ...rgb, a: useStudio.getState().primary.a }, true);
  };

  const pickSwatch = (hex: string) => {
    const rgb = hexToRgb(hex);
    setPrimary({ ...rgb, a: 1 }, true);
  };

  const currentHsv = rgbToHsv(primary.r, primary.g, primary.b);
  const alphaPct = Math.round(primary.a * 100);
  const setChannel = (key: 'r' | 'g' | 'b', value: number) => {
    const cur = useStudio.getState().primary;
    setPrimary({ ...cur, [key]: clamp(Math.round(value), 0, 255) }, false);
  };
  const setHsb = (h: number, s: number, v: number) => {
    const ns = clamp(s, 0, 1);
    const nv = clamp(v, 0, 1);
    hueRef.current = h;
    setHue(h);
    hsvRef.current = { h, s: ns, v: nv };
    const rgb = hsvToRgb(h, ns, nv);
    setPrimary({ ...rgb, a: primaryRef.current.a }, false);
  };

  return (
    <>
      <SheetHead title="Color" onClose={onClose} />
      <div className="pst-wheel-wrap">
        <canvas
          ref={canvasRef}
          className="pst-wheel-canvas"
          style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}
          onPointerDown={onWheelDown}
          onPointerMove={onWheelMove}
          onPointerUp={onWheelUp}
          onPointerCancel={onWheelUp}
          aria-label="Color wheel with inner saturation and brightness diamond"
          role="slider"
          aria-valuetext={`${rgbToHex(primary.r, primary.g, primary.b)}, hue ${Math.round(hue)} degrees`}
        />
      </div>

      <div className="pst-color-readout">
        <label className="pst-hex-field">
          <span>HEX</span>
          <input
            value={hexInput}
            spellCheck={false}
            maxLength={7}
            aria-label="Hex color"
            onFocus={(e) => {
              setHexFocused(true);
              e.currentTarget.select();
            }}
            onChange={(e) => {
              setHexInput(e.target.value);
              const m = /^#?([0-9a-fA-F]{6})$/.exec(e.target.value.trim());
              if (m) {
                const rgb = hexToRgb(m[1]);
                setPrimary({ ...rgb, a: useStudio.getState().primary.a }, false);
              }
            }}
            onBlur={(e) => {
              setHexFocused(false);
              commitHex(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
          />
        </label>
        <span className="pst-color-preview" style={{ background: colorToCss(primary, primary.a) }} title="Current color" />
        <span className="pst-color-rgb-label">
          {Math.round(primary.r)}, {Math.round(primary.g)}, {Math.round(primary.b)}
        </span>
      </div>

      <div className="pst-color-alpha">
        <RangeField
          label="Alpha"
          value={alphaPct}
          min={0}
          max={100}
          display={`${alphaPct}%`}
          onChange={(v) => setPrimary({ ...useStudio.getState().primary, a: v / 100 }, false)}
        />
      </div>

      <div className="pst-tabs-scroll pst-color-tabs" role="tablist" aria-label="Color picker mode">
        {(['Palette', 'RGB', 'HSB'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`pst-tab ${tab === t ? 'is-active' : ''}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'Palette' && (
        <div className="pst-palette-panel">
          <span className="pst-panel-label">Recent</span>
          <div className="pst-swatch-grid is-recent">
            {Array.from({ length: 8 }).map((_, i) => {
              const c = recentColors[i];
              if (!c) return <span key={`empty-${i}`} className="pst-swatch is-empty" aria-hidden="true" />;
              return (
                <button
                  key={`${i}-${c.r}-${c.g}-${c.b}`}
                  type="button"
                  className="pst-swatch"
                  style={{ background: colorToCss(c, 1) }}
                  title={rgbToHex(c.r, c.g, c.b)}
                  aria-label={`Recent color ${rgbToHex(c.r, c.g, c.b)}`}
                  onClick={() => setPrimary({ ...c, a: 1 }, true)}
                />
              );
            })}
          </div>
          <span className="pst-panel-label">Palette</span>
          <div className="pst-swatch-grid">
            {COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`pst-swatch ${hex.toLowerCase() === rgbToHex(primary.r, primary.g, primary.b).toLowerCase() ? 'is-active' : ''}`}
                style={{ background: hex }}
                onClick={() => pickSwatch(hex)}
                title={hex}
                aria-label={`Choose ${hex}`}
              />
            ))}
          </div>
        </div>
      )}

      {tab === 'RGB' && (
        <div className="pst-color-sliders">
          <RangeField label="Red" value={Math.round(primary.r)} min={0} max={255} display={`${Math.round(primary.r)}`} accent="rgb(255, 86, 86)" onChange={(v) => setChannel('r', v)} />
          <RangeField label="Green" value={Math.round(primary.g)} min={0} max={255} display={`${Math.round(primary.g)}`} accent="rgb(74, 214, 128)" onChange={(v) => setChannel('g', v)} />
          <RangeField label="Blue" value={Math.round(primary.b)} min={0} max={255} display={`${Math.round(primary.b)}`} accent="rgb(88, 138, 255)" onChange={(v) => setChannel('b', v)} />
        </div>
      )}

      {tab === 'HSB' && (
        <div className="pst-color-sliders">
          <RangeField
            label="Hue"
            value={Math.round(hue)}
            min={0}
            max={360}
            display={`${Math.round(hue)} deg`}
            accent="rgb(236, 112, 255)"
            onChange={(v) => {
              let s = currentHsv.s;
              let b = currentHsv.v;
              if (s < 0.01) s = 1;
              if (b < 0.01) b = 0.6;
              setHsb(v, s, b);
            }}
          />
          <RangeField
            label="Saturation"
            value={Math.round(currentHsv.s * 100)}
            min={0}
            max={100}
            display={`${Math.round(currentHsv.s * 100)}%`}
            accent="rgb(255, 154, 92)"
            onChange={(v) => setHsb(hue, v / 100, currentHsv.v)}
          />
          <RangeField
            label="Brightness"
            value={Math.round(currentHsv.v * 100)}
            min={0}
            max={100}
            display={`${Math.round(currentHsv.v * 100)}%`}
            accent="rgb(255, 255, 255)"
            onChange={(v) => setHsb(hue, currentHsv.s, v / 100)}
          />
        </div>
      )}
      <button
        type="button"
        className="pst-soft-btn pst-wide-btn pst-eyedrop-link"
        onClick={() => {
          useStudio.getState().setActiveTool('eyedropper');
          onClose();
        }}
      >
        Pick color from canvas with Eyedropper
      </button>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Layers sheet                                                       */
/* ------------------------------------------------------------------ */

function LayerAction({
  label,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`pst-layer-action ${active ? 'is-active' : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
    >
      {children}
    </button>
  );
}

type LayerDropPosition = 'above' | 'below' | 'inside' | 'top' | 'bottom';

interface LayerDragState {
  sourceId: string;
  sourceName: string;
  sourceFolder: boolean;
  pointerType: string;
  targetId: string | null;
  position: LayerDropPosition;
  valid: boolean;
}

interface PendingLayerHold {
  timer: number;
  pointerId: number;
  sourceId: string;
  pointerType: string;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
}

function layerParentChain(layers: LayerInfo[]): Map<string, string | null> {
  const map = new Map<string, string | null>();
  for (const l of layers) map.set(l.id, l.parentId);
  return map;
}

function isLayerDescendant(layers: LayerInfo[], id: string, ancestorId: string, parents = layerParentChain(layers)): boolean {
  let cur = parents.get(id) ?? null;
  let guard = 0;
  while (cur && guard++ < 64) {
    if (cur === ancestorId) return true;
    cur = parents.get(cur) ?? null;
  }
  return false;
}

/** Resolve the visual drop target/position for a pointer over the layer cards. */
function computeLayerDrop(
  layers: LayerInfo[],
  list: HTMLElement | null,
  sourceId: string,
  clientX: number,
  clientY: number,
): { targetId: string | null; position: LayerDropPosition; valid: boolean } {
  if (!list) return { targetId: null, position: 'top', valid: false };
  const cards = Array.from(list.querySelectorAll<HTMLElement>('.pst-layer-card')).filter((c) => !c.classList.contains('is-drag-ghost'));
  if (!cards.length) return { targetId: null, position: 'top', valid: false };
  const parents = layerParentChain(layers);
  let hit: HTMLElement | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const c of cards) {
    const r = c.getBoundingClientRect();
    const cx = Math.max(r.left, Math.min(r.right, clientX));
    const cy = Math.max(r.top, Math.min(r.bottom, clientY));
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = dx * dx + dy * dy;
    if (dist === 0) {
      hit = c;
      break;
    }
    // Prefer cards closest to the pointer, weighting vertical distance more.
    const weighted = dx * dx * 0.35 + dy * dy;
    if (weighted < bestDist) {
      bestDist = weighted;
      hit = c;
    }
  }
  if (!hit) return { targetId: null, position: 'top', valid: false };
  const r = hit.getBoundingClientRect();
  const targetId = hit.dataset.layerId ?? null;
  const targetFolder = hit.dataset.folder === '1';
  if (!targetId) return { targetId: null, position: 'top', valid: false };
  const rel = r.height > 0 ? Math.max(0, Math.min(1, (clientY - r.top) / r.height)) : 0.5;
  let position: LayerDropPosition;
  if (targetFolder) {
    // A folder row has three drop zones: top edge (above), middle (inside), bottom edge (below).
    position = rel < 0.28 ? 'above' : rel > 0.72 ? 'below' : 'inside';
  } else {
    position = rel < 0.5 ? 'above' : 'below';
  }
  if (targetId === sourceId) return { targetId, position, valid: false };
  // A folder cannot be dropped into/next to one of its own descendants.
  const valid = !isLayerDescendant(layers, targetId, sourceId, parents);
  return { targetId, position, valid };
}

function LayerSheet({ onClose, onOpen }: { onClose: () => void; onOpen: (id: Exclude<SheetId, null>) => void }) {
  const doc = useStudio((s) => s.doc);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [drag, setDrag] = useState<LayerDragState | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const pendingRef = useRef<PendingLayerHold | null>(null);
  const dragRef = useRef<{ state: LayerDragState; pointerId: number; x: number; y: number } | null>(null);
  const scrollRafRef = useRef(0);
  const suppressClickUntilRef = useRef(0);

  useEffect(() => {
    if (renamingId) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [renamingId]);

  const cancelPendingHold = () => {
    const p = pendingRef.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    pendingRef.current = null;
  };

  const stopAutoScroll = () => {
    if (scrollRafRef.current) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = 0;
    }
  };

  const refreshDragTarget = (clientX: number, clientY: number) => {
    const d = dragRef.current;
    const currentDoc = docRef.current;
    if (!d || !currentDoc) return;
    d.x = clientX;
    d.y = clientY;
    if (ghostRef.current) ghostRef.current.style.transform = `translate3d(${clientX + 14}px, ${clientY + 14}px, 0)`;
    const drop = computeLayerDrop(currentDoc.layers, listRef.current, d.state.sourceId, clientX, clientY);
    const st = d.state;
    if (st.targetId !== drop.targetId || st.position !== drop.position || st.valid !== drop.valid) {
      d.state = { ...st, ...drop };
      setDrag(d.state);
    }
  };

  const ensureAutoScroll = () => {
    if (scrollRafRef.current) return;
    const tick = () => {
      const d = dragRef.current;
      const list = listRef.current;
      if (!d || !list) {
        scrollRafRef.current = 0;
        return;
      }
      const r = list.getBoundingClientRect();
      let delta = 0;
      if (d.y < r.top + 36) delta = -Math.min(14, Math.max(3, (r.top + 36 - d.y) * 0.35));
      else if (d.y > r.bottom - 36) delta = Math.min(14, Math.max(3, (d.y - (r.bottom - 36)) * 0.35));
      if (delta !== 0 && list.scrollHeight > list.clientHeight + 1) {
        const before = list.scrollTop;
        list.scrollTop += delta;
        if (list.scrollTop !== before) refreshDragTarget(d.x, d.y);
      }
      scrollRafRef.current = window.requestAnimationFrame(tick);
    };
    scrollRafRef.current = window.requestAnimationFrame(tick);
  };

  const startDrag = (sourceId: string, clientX: number, clientY: number, pointerId: number, pointerType: string) => {
    cancelPendingHold();
    const currentDoc = docRef.current;
    const sourceLayer = currentDoc?.layers.find((l) => l.id === sourceId);
    if (!currentDoc || !sourceLayer) return;
    engine.setActiveLayer(sourceId);
    const drop = computeLayerDrop(currentDoc.layers, listRef.current, sourceId, clientX, clientY);
    const state: LayerDragState = {
      sourceId,
      sourceName: sourceLayer.name,
      sourceFolder: sourceLayer.kind === 'folder',
      pointerType,
      targetId: drop.targetId,
      position: drop.position,
      valid: drop.valid,
    };
    dragRef.current = { state, pointerId, x: clientX, y: clientY };
    // Clear any text selection and block the synthetic click that follows a drag.
    suppressClickUntilRef.current = performance.now() + 450;
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      /* ignore */
    }
    setDrag(state);
    try {
      navigator.vibrate?.(12);
    } catch {
      /* ignore */
    }
    ensureAutoScroll();
  };

  const finishDrag = (commit: boolean, clientX?: number, clientY?: number) => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    stopAutoScroll();
    suppressClickUntilRef.current = performance.now() + 450;
    setDrag(null);
    if (!commit) return;
    let state = d.state;
    const currentDoc = docRef.current;
    if (clientX != null && clientY != null && currentDoc) {
      const drop = computeLayerDrop(currentDoc.layers, listRef.current, state.sourceId, clientX, clientY);
      state = { ...state, ...drop };
    }
    if (state.valid && state.targetId && state.targetId !== state.sourceId) {
      engine.moveLayerRelative(state.sourceId, state.targetId, state.position);
    }
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = pendingRef.current;
      if (p && p.pointerId === e.pointerId && !dragRef.current) {
        p.lastX = e.clientX;
        p.lastY = e.clientY;
        if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 8) cancelPendingHold();
        return;
      }
      const d = dragRef.current;
      if (d && d.pointerId === e.pointerId) {
        if (e.cancelable) e.preventDefault();
        refreshDragTarget(e.clientX, e.clientY);
      }
    };
    const onUp = (e: PointerEvent) => {
      const p = pendingRef.current;
      if (p && p.pointerId === e.pointerId) {
        cancelPendingHold();
        return;
      }
      const d = dragRef.current;
      if (d && d.pointerId === e.pointerId) {
        if (e.type === 'pointerup') finishDrag(true, e.clientX, e.clientY);
        else finishDrag(false);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (dragRef.current && e.cancelable) e.preventDefault();
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('touchmove', onTouchMove);
      cancelPendingHold();
      stopAutoScroll();
      dragRef.current = null;
    };
  }, []);

  const onRowPointerDown = (e: ReactPointerEvent<HTMLDivElement>, layer: LayerInfo) => {
    if (renamingId === layer.id || dragRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, label')) return;
    cancelPendingHold();
    const holdMs = e.pointerType === 'touch' ? 380 : e.pointerType === 'pen' ? 300 : 280;
    const pending: PendingLayerHold = {
      timer: 0,
      pointerId: e.pointerId,
      sourceId: layer.id,
      pointerType: e.pointerType || 'mouse',
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    pending.timer = window.setTimeout(() => {
      if (pendingRef.current !== pending) return;
      pendingRef.current = null;
      startDrag(pending.sourceId, pending.lastX, pending.lastY, pending.pointerId, pending.pointerType);
    }, holdMs);
    pendingRef.current = pending;
  };

  const onGripPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, layer: LayerInfo) => {
    if (renamingId === layer.id) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    startDrag(layer.id, e.clientX, e.clientY, e.pointerId, e.pointerType || 'mouse');
  };

  if (!doc) return null;
  const layers = doc.layers;
  const bg = doc.background ?? { mode: 'white' as const, color: '#f7f3ea' };
  const active = layers.find((l) => l.id === doc.activeLayerId) ?? layers[0];
  const activeIndexTop = layers.findIndex((l) => l.id === active?.id);
  const activeIsFolder = active?.kind === 'folder';
  const activeIsText = active?.kind === 'text';
  const inLayerTracks = doc.timelineStyle === 'layers' && doc.workspace === 'animate' && doc.layerTracks.length > 0;
  const layerCount = layers.filter((l) => l.kind !== 'folder').length;
  const folderCount = layers.length - layerCount;
  // Move buttons are enabled when a sibling exists above/below in the same parent folder.
  const canMoveUp = !!active && layers.some((l, idx) => idx < activeIndexTop && l.parentId === active.parentId);
  const canMoveDown = !!active && layers.some((l, idx) => idx > activeIndexTop && l.parentId === active.parentId);
  // Merge down is only valid for a raster layer whose direct sibling below is also a raster layer.
  const nextRow = activeIndexTop >= 0 ? layers[activeIndexTop + 1] : undefined;
  const canMerge = !!active && !activeIsFolder && !!nextRow && nextRow.kind !== 'folder' && nextRow.parentId === active.parentId;
  const subtitle =
    folderCount > 0
      ? `${layerCount} ${layerCount === 1 ? 'layer' : 'layers'}, ${folderCount} ${folderCount === 1 ? 'folder' : 'folders'}`
      : `${layers.length} ${layers.length === 1 ? 'layer' : 'layers'}`;

  const commitRename = () => {
    if (renamingId) engine.renameLayer(renamingId, renameValue);
    setRenamingId(null);
  };

  return (
    <>
      <SheetHead title="Layer" onClose={onClose} sub={subtitle} />
      <div className="pst-layers-body">
        <aside className="pst-layer-preview">
          <div className={`pst-layer-preview-frame pst-paper-checker ${activeIsFolder ? 'is-folder' : `${activeIsText ? 'is-text' : ''}`}`}>
            {active ? (
              activeIsFolder ? (
                <span className="pst-layer-preview-folder" aria-hidden="true">
                  <FolderOpen size={34} />
                </span>
              ) : (
                <img src={active.thumbnail} alt="Active layer preview" draggable={false} />
              )
            ) : null}
          </div>
          <strong>{active?.name ?? 'No layer'}</strong>
          <small>
            {activeIsFolder
              ? `Folder - ${active?.descendantCount ?? 0} ${(active?.descendantCount ?? 0) === 1 ? 'item' : 'items'}`
              : activeIsText
                ? 'Vector text - editable until rasterized'
                : activeIndexTop >= 0
                  ? `Layer ${activeIndexTop + 1} from top`
                  : ''}
          </small>
          <div className="pst-layer-preview-meta">
            <span>{active ? `${Math.round(active.opacity * 100)}%` : ''}</span>
            <span>{active ? BLEND_MODES.find((b) => b.id === active.blendMode)?.label ?? active.blendMode : ''}</span>
          </div>
        </aside>

        <div
          className={`pst-layer-list ${drag ? 'is-reordering' : ''}`}
          role="listbox"
          aria-label="Layers"
          ref={listRef}
          onContextMenu={(e) => e.preventDefault()}
        >
          {layers.map((layer, i) => {
            const isActive = layer.id === active?.id;
            const isFolder = layer.kind === 'folder';
            const isText = layer.kind === 'text';
            const blendLabel = BLEND_MODES.find((b) => b.id === layer.blendMode)?.label ?? layer.blendMode;
            const dropActive = !!drag && drag.valid && drag.targetId === layer.id && drag.sourceId !== layer.id;
            const dropClass = dropActive ? `is-drop-${drag.position}` : '';
            const dragClass = drag && drag.sourceId === layer.id ? 'is-dragging' : '';
            return (
              <div
                key={layer.id}
                role="option"
                aria-selected={isActive}
                data-layer-id={layer.id}
                data-folder={isFolder ? '1' : '0'}
                data-kind={layer.kind}
                style={{ '--layer-depth': Math.min(layer.depth, 6) } as CSSProperties}
                className={`pst-layer-card ${isActive ? 'is-active' : ''} ${layer.visible ? '' : 'is-hidden'} ${isFolder ? 'is-folder' : ''} ${isText ? 'is-text' : ''} ${dragClass} ${dropClass}`}
                onPointerDown={(e) => onRowPointerDown(e, layer)}
                onClick={(e) => {
                  if (performance.now() < suppressClickUntilRef.current) {
                    e.stopPropagation();
                    return;
                  }
                  engine.setActiveLayer(layer.id);
                }}
                onDoubleClick={(e) => {
                  if (performance.now() < suppressClickUntilRef.current) return;
                  if ((e.target as HTMLElement).closest('button, input')) return;
                  setRenamingId(layer.id);
                  setRenameValue(layer.name);
                }}
                title={`${layer.name} - double-click to rename, press and hold to reorder`}
              >
                <div className="pst-layer-card-top">
                  <button
                    type="button"
                    className="pst-layer-eye"
                    onClick={(e) => {
                      e.stopPropagation();
                      engine.applyLayerMeta(layer.id, { visible: !layer.visible }, layer.visible ? 'Hide layer' : 'Show layer');
                    }}
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                    aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                  >
                    {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  <span className="pst-layer-index">{layers.length - i}</span>
                  <span className="pst-layer-badges">
                    {isText && (
                      <span className="pst-layer-text-badge" title="Vector text layer - editable until rasterized">
                        T
                      </span>
                    )}
                    {layer.clipping && (
                      <span title="Clipped to layer below">
                        <Layers size={11} />
                      </span>
                    )}
                    {layer.alphaLock && !isFolder && <span title="Alpha locked">A</span>}
                    {layer.locked && (
                      <span title="Locked">
                        <Lock size={11} />
                      </span>
                    )}
                  </span>
                </div>
                <div className="pst-layer-card-main">
                  {isFolder ? (
                    <div className="pst-layer-folder-head">
                      <button
                        type="button"
                        className="pst-layer-chevron"
                        aria-label={layer.collapsed ? `Expand ${layer.name}` : `Collapse ${layer.name}`}
                        aria-expanded={!layer.collapsed}
                        title={layer.collapsed ? 'Expand folder' : 'Collapse folder'}
                        onClick={(e) => {
                          e.stopPropagation();
                          engine.toggleFolderCollapsed(layer.id);
                        }}
                      >
                        <ChevronRight size={14} className={layer.collapsed ? '' : 'is-open'} />
                      </button>
                      <span className="pst-layer-folder-icon" aria-hidden="true">
                        {layer.collapsed ? <Folder size={21} /> : <FolderOpen size={21} />}
                      </span>
                    </div>
                  ) : (
                    <div className="pst-layer-thumb pst-paper-checker">
                      <img src={layer.thumbnail} alt="" draggable={false} />
                    </div>
                  )}
                  <div className="pst-layer-card-info">
                    {renamingId === layer.id ? (
                      <input
                        ref={inputRef}
                        className="pst-layer-rename"
                        value={renameValue}
                        maxLength={48}
                        aria-label="Layer name"
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                      />
                    ) : (
                      <strong className="pst-layer-name">{layer.name}</strong>
                    )}
                    <span className="pst-layer-opacity-text">{Math.round(layer.opacity * 100)}%</span>
                    <small>
                      {isFolder
                        ? `${layer.descendantCount} ${layer.descendantCount === 1 ? 'item' : 'items'} - ${blendLabel}`
                        : isText
                          ? `Vector text - ${blendLabel}`
                          : blendLabel}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="pst-layer-grip"
                    aria-label={`Reorder ${layer.name}`}
                    title="Drag to reorder (or press and hold the layer)"
                    onPointerDown={(e) => onGripPointerDown(e, layer)}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <GripVertical size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="pst-layer-actions" role="toolbar" aria-label="Layer actions">
        <LayerAction label="Filters and adjustments" onClick={() => onOpen('filters')} disabled={!active || activeIsFolder || activeIsText}>
          <Sparkles size={16} />
        </LayerAction>
        {activeIsText && active && (
          <LayerAction
            label="Edit text"
            onClick={() => {
              const id = active.id;
              onClose();
              engine.editTextLayer(id);
            }}
          >
            <Type size={16} />
          </LayerAction>
        )}
        {activeIsText && active && (
          <LayerAction
            label="Rasterize text"
            onClick={() => engine.rasterizeTextLayer(active.id)}
          >
            <ImageIcon size={16} />
          </LayerAction>
        )}
        <LayerAction label="Add layer" onClick={() => engine.addLayer()}>
          <Plus size={17} />
        </LayerAction>
        <LayerAction label="Add folder" onClick={() => engine.addFolder()} disabled={inLayerTracks}>
          <FolderPlus size={16} />
        </LayerAction>
        <LayerAction label="Duplicate layer" onClick={() => engine.duplicateLayer(active?.id)} disabled={!active}>
          <Copy size={16} />
        </LayerAction>
        <LayerAction label="Merge down" onClick={() => engine.mergeDown(active?.id)} disabled={!active || !canMerge}>
          <Merge size={16} />
        </LayerAction>
        <LayerAction label="Move layer up" onClick={() => active && engine.moveLayer(active.id, 1)} disabled={!active || !canMoveUp}>
          <ChevronUp size={17} />
        </LayerAction>
        <LayerAction label="Move layer down" onClick={() => active && engine.moveLayer(active.id, -1)} disabled={!active || !canMoveDown}>
          <ChevronDown size={17} />
        </LayerAction>
        <LayerAction label="Delete layer" onClick={() => engine.deleteLayer(active?.id)} disabled={!active || (layers.length <= 1 && layerCount <= 1)}>
          <Trash2 size={16} />
        </LayerAction>
        <LayerAction
          label={active?.locked ? 'Unlock layer' : 'Lock layer'}
          active={!!active?.locked}
          disabled={!active}
          onClick={() => active && engine.applyLayerMeta(active.id, { locked: !active.locked }, active.locked ? 'Unlock layer' : 'Lock layer')}
        >
          {active?.locked ? <Lock size={16} /> : <LockOpen size={16} />}
        </LayerAction>
        <LayerAction
          label={active?.alphaLock ? 'Disable alpha lock' : 'Enable alpha lock'}
          active={!activeIsFolder && !activeIsText && !!active?.alphaLock}
          disabled={!active || activeIsFolder || activeIsText}
          onClick={() => active && engine.applyLayerMeta(active.id, { alphaLock: !active.alphaLock }, active.alphaLock ? 'Disable alpha lock' : 'Enable alpha lock')}
        >
          <span className="pst-alpha-glyph">A</span>
        </LayerAction>
        <LayerAction
          label={active?.clipping ? 'Release clipping mask' : 'Clip to layer below'}
          active={!!active?.clipping}
          disabled={!active}
          onClick={() => active && engine.applyLayerMeta(active.id, { clipping: !active.clipping }, active.clipping ? 'Release clipping' : 'Clip to layer below')}
        >
          <Layers size={16} />
        </LayerAction>
      </div>

      {active && (
        <div className="pst-layer-footer">
          <label className="pst-select-field">
            <span>Blend</span>
            <select
              className="pst-select"
              value={active.blendMode}
              aria-label="Layer blend mode"
              onChange={(e) => engine.applyLayerMeta(active.id, { blendMode: e.target.value as BlendMode }, 'Blend mode')}
            >
              {BLEND_MODES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
          <label className="pst-layer-opacity-control">
            <span>Opacity</span>
            <input
              type="range"
              className="pst-range"
              min={0}
              max={100}
              value={Math.round(active.opacity * 100)}
              aria-label="Layer opacity"
              style={{ '--pct': `${Math.round(active.opacity * 100)}%` } as CSSProperties}
              onPointerDown={() => engine.beginInteraction('Layer opacity')}
              onChange={(e) => engine.updateLayerLive(active.id, { opacity: Number(e.target.value) / 100 })}
              onPointerUp={() => engine.endInteraction()}
              onKeyDown={() => engine.beginInteraction('Layer opacity')}
              onKeyUp={() => engine.endInteraction()}
              onBlur={() => engine.endInteraction()}
            />
            <b>{Math.round(active.opacity * 100)}%</b>
          </label>
        </div>
      )}

      <section className="pst-bg-panel" aria-label="Canvas background">
        <div className="pst-bg-head">
          <span className="pst-panel-label">Canvas background</span>
          <small>
            {bg.mode === 'white' ? 'White' : bg.mode === 'transparent' ? 'Transparent' : `Colour ${bg.color.toUpperCase()}`}
          </small>
        </div>
        <div className="pst-bg-options" role="group" aria-label="Background type">
          <button
            type="button"
            className={`pst-bg-choice ${bg.mode === 'white' ? 'is-active' : ''}`}
            aria-pressed={bg.mode === 'white'}
            onClick={() => engine.setBackground({ mode: 'white' })}
            title="White canvas background (separate from layers)"
          >
            <i style={{ background: '#ffffff' }} />
            White
          </button>
          <button
            type="button"
            className={`pst-bg-choice ${bg.mode === 'transparent' ? 'is-active' : ''}`}
            aria-pressed={bg.mode === 'transparent'}
            onClick={() => engine.setBackground({ mode: 'transparent' })}
            title="Transparent canvas background (checkerboard)"
          >
            <i className="pst-bg-transparent" />
            Transparent
          </button>
          <button
            type="button"
            className={`pst-bg-choice ${bg.mode === 'color' && bg.color.toLowerCase() === '#f7f3ea' ? 'is-active' : ''}`}
            aria-pressed={bg.mode === 'color' && bg.color.toLowerCase() === '#f7f3ea'}
            onClick={() => engine.setBackground({ mode: 'color', color: '#f7f3ea' })}
            title="Warm paper canvas background"
          >
            <i style={{ background: '#f7f3ea' }} />
            Paper
          </button>
          <label
            className={`pst-bg-choice pst-bg-custom ${bg.mode === 'color' && bg.color.toLowerCase() !== '#f7f3ea' ? 'is-active' : ''}`}
            title="Custom canvas background colour"
          >
            <input
              type="color"
              aria-label="Custom background color"
              value={bg.mode === 'color' ? bg.color : '#d9ecff'}
              onChange={(e) => engine.setBackground({ mode: 'color', color: e.target.value })}
            />
            <i style={{ background: bg.mode === 'color' ? bg.color : '#d9ecff' }} />
            Custom
          </label>
        </div>
        <p className="pst-bg-hint">The background sits behind every layer. It is not a layer, so erasing, hiding or deleting layers never removes it.</p>
      </section>

      {drag &&
        createPortal(
          <div
            ref={ghostRef}
            className={`pst-layer-drag-ghost ${drag.sourceFolder ? 'is-folder' : ''} ${drag.valid ? '' : 'is-invalid'}`}
            style={{ transform: `translate3d(${(dragRef.current?.x ?? 0) + 14}px, ${(dragRef.current?.y ?? 0) + 14}px, 0)` }}
            aria-hidden="true"
          >
            {drag.sourceFolder ? <FolderOpen size={16} /> : <Layers size={15} />}
            <span>{drag.sourceName}</span>
          </div>,
          document.body,
        )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  App menu sheet                                                     */
/* ------------------------------------------------------------------ */

function MenuSheet({
  onClose,
  onOpen,
  onBack,
  onOpenReference,
}: {
  onClose: () => void;
  onOpen: (id: Exclude<SheetId, null>) => void;
  onBack: () => void;
  onOpenReference: () => void;
}) {
  const openModal = useStudio((s) => s.openModal);
  const updateReady = usePwa((s) => s.updateReady);
  const items: { label: string; hint: string; icon: ReactNode; run: () => void; dot?: boolean }[] = [
    { label: 'Export artwork...', hint: 'PNG, JPEG, GIF, video or project file', icon: <Download size={17} />, run: () => onOpen('export') },
    { label: 'Save to My Gallery', hint: 'Stored locally on this device', icon: <Save size={17} />, run: () => void saveCurrentToGallery() },
    { label: 'Reference window...', hint: 'Import, drag, resize and color-pick from a reference', icon: <Pipette size={17} />, run: onOpenReference },
    { label: 'Timelapse...', hint: 'Preview and export the speedpaint', icon: <Play size={17} />, run: () => openModal({ type: 'timelapse' }) },
    { label: 'Gestures & touch...', hint: 'Two-finger undo, Quick Eyedropper, palm rejection', icon: <Smartphone size={17} />, run: () => openModal({ type: 'touch' }) },
    { label: 'Gestures & shortcuts...', hint: 'Keyboard and canvas gestures', icon: <Keyboard size={17} />, run: () => openModal({ type: 'shortcuts' }) },
    { label: 'Versions & updates...', hint: 'Changelog, offline status and updates', icon: <RefreshCw size={17} />, run: () => openModal({ type: 'updates' }), dot: updateReady },
    { label: 'About The Free 2D App', hint: `Version ${APP_VERSION}`, icon: <Info size={17} />, run: () => openModal({ type: 'about' }) },
  ];
  return (
    <>
      <SheetHead title="Menu" onClose={onClose} />
      <div className="pst-menu-top">
        <ModeSwitch />
        <TitleField />
      </div>
      <div className="pst-menu-list">
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            className="pst-menu-item"
            onClick={() => {
              it.run();
              if (it.label !== 'Export artwork...') onClose();
            }}
          >
            <span className="pst-menu-item-icon">{it.icon}</span>
            <span className="pst-menu-item-text">
              <strong>
                {it.label}
                {it.dot && <i className="pst-update-dot" title="An update is ready" />}
              </strong>
              <small>{it.hint}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="pst-menu-footer">
        <button
          type="button"
          className="pst-back-gallery"
          onClick={() => {
            onClose();
            onBack();
          }}
        >
          <ChevronLeft size={17} /> Back to My Gallery
        </button>
        <span className="pst-version">v{APP_VERSION}</span>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Export sheet                                                       */
/* ------------------------------------------------------------------ */

function ExportSheet({ onClose }: { onClose: () => void }) {
  const doc = useStudio((s) => s.doc);
  const openModal = useStudio((s) => s.openModal);
  const frameCount = doc?.frames.length ?? 1;
  const animationReady = !!doc?.animationInitialized;
  const canAnimate = animationReady && frameCount > 1;
  const items: { label: string; hint: string; icon: ReactNode; disabled?: boolean; run: () => void }[] = [
    { label: 'PNG image', hint: 'Current frame with transparent background', icon: <ImageIcon size={17} />, run: () => void engine.exportStill('png') },
    { label: 'JPEG image', hint: 'Current frame with a white background', icon: <ImageIcon size={17} />, run: () => void engine.exportStill('jpeg') },
    {
      label: 'Animation video',
      hint: canAnimate ? 'MP4 (H.264) or browser fallback' : 'Add frames in Animate mode first',
      icon: <Film size={17} />,
      disabled: !canAnimate,
      run: () => void engine.exportAnimationVideo(),
    },
    {
      label: 'Animation GIF',
      hint: canAnimate ? 'Looping GIF up to 720p' : 'Add frames in Animate mode first',
      icon: <Clapperboard size={17} />,
      disabled: !canAnimate,
      run: () => void engine.exportAnimationGif(),
    },
    { label: 'Timelapse video / GIF...', hint: 'Preview and export the speedpaint', icon: <Play size={17} />, run: () => openModal({ type: 'timelapse' }) },
    { label: 'Portable project (.f2d)', hint: 'Layers, frames and timelapse in one file', icon: <Download size={17} />, run: () => void engine.saveProjectAndDownload() },
    { label: 'Save to My Gallery', hint: 'Keep it in the local gallery', icon: <Save size={17} />, run: () => void saveCurrentToGallery() },
  ];
  return (
    <>
      <SheetHead title="Export" onClose={onClose} sub="Save your artwork or share it" />
      <div className="pst-menu-list pst-export-list">
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            className="pst-menu-item pst-export-item"
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.run();
            }}
          >
            <span className="pst-menu-item-icon">{it.icon}</span>
            <span className="pst-menu-item-text">
              <strong>{it.label}</strong>
              <small>{it.hint}</small>
            </span>
          </button>
        ))}
      </div>
      <p className="pst-sheet-hint">Exports are generated on this device. Nothing is uploaded.</p>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Filters & adjustments sheet                                        */
/* ------------------------------------------------------------------ */

interface FilterControlDef {
  key: keyof FilterParams;
  label: string;
  min: number;
  max: number;
  step?: number;
  format: (v: number) => string;
}

interface FilterDef {
  id: FilterId;
  label: string;
  hint: string;
  controls: FilterControlDef[];
}

const signed = (v: number) => `${v > 0 ? '+' : ''}${v}`;
const percent = (v: number) => `${Math.round(v)}%`;

const FILTER_DEFS: FilterDef[] = [
  {
    id: 'blur',
    label: 'Blur',
    hint: 'Softens the active layer with a smooth Gaussian-style blur. Raise the radius for a dreamier spread.',
    controls: [{ key: 'radius', label: 'Radius', min: 0, max: 40, format: (v) => `${v} px` }],
  },
  {
    id: 'sharpen',
    label: 'Sharpen',
    hint: 'Boosts edge contrast to crisp up linework and details.',
    controls: [{ key: 'amount', label: 'Amount', min: 0, max: 100, format: percent }],
  },
  {
    id: 'light',
    label: 'Brightness',
    hint: 'Lift or lower brightness and add punch with contrast.',
    controls: [
      { key: 'brightness', label: 'Brightness', min: -100, max: 100, format: signed },
      { key: 'contrast', label: 'Contrast', min: -100, max: 100, format: signed },
    ],
  },
  {
    id: 'color',
    label: 'Hue & Saturation',
    hint: 'Rotate hue and tune saturation and lightness across the layer.',
    controls: [
      { key: 'hue', label: 'Hue', min: -180, max: 180, format: (v) => `${signed(v)} deg` },
      { key: 'saturation', label: 'Saturation', min: -100, max: 100, format: signed },
      { key: 'lightness', label: 'Lightness', min: -100, max: 100, format: signed },
    ],
  },
  {
    id: 'posterize',
    label: 'Posterize',
    hint: 'Reduces tonal steps for bold cel-style colour bands. Fewer levels means flatter shapes.',
    controls: [{ key: 'levels', label: 'Levels', min: 2, max: 16, format: (v) => `${v}` }],
  },
  {
    id: 'invert',
    label: 'Invert',
    hint: 'Flips colours to their opposite for negatives and experimental palettes.',
    controls: [{ key: 'amount', label: 'Amount', min: 0, max: 100, format: percent }],
  },
  {
    id: 'grayscale',
    label: 'Grayscale',
    hint: 'Converts colour to luminance while keeping transparency untouched.',
    controls: [{ key: 'amount', label: 'Amount', min: 0, max: 100, format: percent }],
  },
  {
    id: 'sepia',
    label: 'Sepia',
    hint: 'Warm, vintage brown toning that blends in gently at lower amounts.',
    controls: [{ key: 'amount', label: 'Amount', min: 0, max: 100, format: percent }],
  },
];

function FilterSheet({ onClose }: { onClose: () => void }) {
  const doc = useStudio((s) => s.doc);
  const [filter, setFilter] = useState<FilterId>('blur');
  const [values, setValues] = useState<Record<FilterId, FilterParams>>(() => {
    const out = {} as Record<FilterId, FilterParams>;
    for (const d of FILTER_DEFS) out[d.id] = filterDefaults(d.id);
    return out;
  });
  const def = FILTER_DEFS.find((d) => d.id === filter) ?? FILTER_DEFS[0];
  const current = values[filter];
  const active = doc?.layers.find((l) => l.id === doc.activeLayerId) ?? doc?.layers[0] ?? null;
  const folderActive = active?.kind === 'folder';
  const textActive = active?.kind === 'text';
  const locked = !!active?.locked || folderActive || textActive;

  // Live on-canvas preview of the current filter for the active layer.
  useEffect(() => {
    if (locked) {
      engine.cancelFilterPreview();
      return;
    }
    engine.previewFilter(filter, current);
  }, [filter, current, locked]);

  // Closing the sheet in any way discards the preview without touching pixels.
  useEffect(
    () => () => {
      engine.cancelFilterPreview();
    },
    [],
  );

  const updateControl = (key: keyof FilterParams, value: number) => {
    setValues((prev) => ({ ...prev, [filter]: { ...prev[filter], [key]: value } }));
  };

  const reset = () => {
    setValues((prev) => ({ ...prev, [filter]: filterDefaults(filter) }));
  };

  const apply = () => {
    const ok = engine.applyFilterPreview();
    if (ok) {
      useStudio.getState().pushToast(`Applied ${def.label}. Undo with Ctrl+Z if needed.`, 'success');
      onClose();
    } else {
      useStudio.getState().pushToast('Could not apply the filter. Unlock the layer and try again.', 'info');
    }
  };

  return (
    <>
      <SheetHead
        title="Filters & adjustments"
        onClose={onClose}
        sub={active ? `${active.name} - live preview` : 'No active layer'}
      />
      <div className="pst-filter-grid" role="tablist" aria-label="Filters">
        {FILTER_DEFS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            className={`pst-filter-tile ${filter === f.id ? 'is-active' : ''}`}
            onClick={() => setFilter(f.id)}
            title={f.hint}
          >
            {f.id === 'blur' ? <Droplets size={14} /> : <Sparkles size={14} />}
            <span>{f.label}</span>
          </button>
        ))}
      </div>
      <p className="pst-filter-hint">{def.hint}</p>
      <div className="pst-filter-controls">
        {locked && (
          <p className="pst-filter-lock">
            {folderActive
              ? 'Folders cannot be filtered directly. Select a layer inside the folder to preview and apply filters.'
              : textActive
                ? 'This is a vector text layer. Rasterize it in the Layer panel before applying filters.'
                : 'This layer is locked. Unlock it in the Layer sheet to preview and apply filters.'}
          </p>
        )}
        {def.controls.map((c) => (
          <RangeField
            key={c.key}
            label={c.label}
            value={current[c.key]}
            min={c.min}
            max={c.max}
            step={c.step ?? 1}
            display={c.format(current[c.key])}
            disabled={locked}
            onChange={(v) => updateControl(c.key, v)}
          />
        ))}
      </div>
      <div className="pst-filter-footer">
        <button type="button" className="pst-soft-btn pst-filter-reset" onClick={reset} disabled={locked} title="Reset this filter's controls">
          Reset
        </button>
        <span className="pst-filter-foot-hint">Preview is live. Applying adds one undo step.</span>
        <div className="pst-filter-actions">
          <button type="button" className="pst-soft-btn pst-filter-cancel" onClick={onClose} title="Discard the preview">
            Cancel
          </button>
          <button type="button" className="pst-primary-btn pst-filter-apply" onClick={apply} disabled={locked} title="Apply to the active layer">
            <Check size={14} /> Apply filter
          </button>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Sheet host                                                         */
/* ------------------------------------------------------------------ */

export function PaintSheetHost({
  sheet,
  onClose,
  onOpen,
  onBack,
  onOpenReference,
}: {
  sheet: SheetId;
  onClose: () => void;
  onOpen: (id: Exclude<SheetId, null>) => void;
  onBack: () => void;
  onOpenReference: () => void;
}) {
  if (!sheet) return null;
  return (
    <div className="pst-sheet-layer">
      <div className="pst-sheet-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()} />
      <section className={`pst-sheet pst-sheet-${sheet}`} role="dialog" aria-label={SHEET_TITLES[sheet]} data-sheet={sheet}>
        {sheet === 'tools' && <ToolSheet onClose={onClose} />}
        {sheet === 'brush' && <BrushSheet onClose={onClose} />}
        {sheet === 'color' && <ColorWheelSheet onClose={onClose} />}
        {sheet === 'layers' && <LayerSheet onClose={onClose} onOpen={onOpen} />}
        {sheet === 'menu' && <MenuSheet onClose={onClose} onOpen={onOpen} onBack={onBack} onOpenReference={onOpenReference} />}
        {sheet === 'export' && <ExportSheet onClose={onClose} />}
        {sheet === 'filters' && <FilterSheet onClose={onClose} />}
      </section>
    </div>
  );
}
