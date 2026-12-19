import { Brush, Clapperboard } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { engine } from '../bridge';
import { renderBrushPreview } from '../engine/brushes';
import type { BrushSettings, ColorValue } from '../engine/types';
import { useStudio } from '../store';

/** Short labels used by the tool sheet and the wide-screen tool rail. */
export const TOOL_SHORT_LABELS: Record<string, string> = {
  brush: 'Brush',
  eraser: 'Eraser',
  smudge: 'Smudge',
  blur: 'Blur',
  liquify: 'Liquify',
  bucket: 'Fill',
  gradient: 'Gradient',
  shape: 'Shape',
  text: 'Text',
  eyedropper: 'Eyedropper',
  select: 'Select',
  hand: 'Pan',
  zoom: 'Zoom',
};

/** Small control primitives shared by the compact paint studio chrome. */

export function ModeSwitch({ className = '' }: { className?: string }) {
  const mode = useStudio((s) => s.mode);
  const setMode = useStudio((s) => s.setMode);
  const doc = useStudio((s) => s.doc);
  const frameCount = doc?.frames.length ?? 1;
  const animationReady = !!doc?.animationInitialized;
  return (
    <div className={`pst-mode-switch ${className}`} role="tablist" aria-label="Studio mode">
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'illustrate'}
        className={`pst-mode-tab ${mode === 'illustrate' ? 'is-active' : ''}`}
        onClick={() => setMode('illustrate')}
        title="Illustration workspace"
      >
        <Brush size={14} />
        <span>Illustrate</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'animate'}
        className={`pst-mode-tab ${mode === 'animate' ? 'is-active' : ''}`}
        onClick={() => setMode('animate')}
        title="Animation workspace with timeline"
      >
        <Clapperboard size={14} />
        <span>Animate</span>
        {animationReady && <span className="pst-mode-count">{frameCount}</span>}
      </button>
    </div>
  );
}

export function TitleField({ label = 'Artwork title' }: { label?: string }) {
  const doc = useStudio((s) => s.doc);
  const [title, setTitle] = useState(doc?.name ?? 'Untitled');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setTitle(doc?.name ?? 'Untitled');
  }, [doc?.name, editing]);

  const commit = () => {
    setEditing(false);
    const next = title.trim() || 'Untitled';
    if (next !== doc?.name) engine.setTitle(next);
    else setTitle(doc?.name ?? 'Untitled');
  };

  return (
    <div className="pst-title-wrap">
      <span className="pst-title-label">{label}</span>
      {editing ? (
        <input
          className="pst-title-input"
          value={title}
          autoFocus
          maxLength={64}
          aria-label="Artwork title"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              setTitle(doc?.name ?? 'Untitled');
              setEditing(false);
            }
          }}
        />
      ) : (
        <button type="button" className="pst-title-btn" onClick={() => setEditing(true)} title="Rename artwork">
          <strong>{doc?.name ?? 'Loading...'}</strong>
          <small>{doc ? `${doc.width} x ${doc.height}` : ''}</small>
        </button>
      )}
    </div>
  );
}

export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
  disabled,
  accent,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  accent?: string;
}) {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(1e-9, max - min)) * 100));
  return (
    <label className={`pst-range-field ${disabled ? 'is-disabled' : ''}`}>
      <span className="pst-range-head">
        <span className="pst-range-label">{label}</span>
        <span className="pst-range-value">{display ?? String(value)}</span>
      </span>
      <input
        type="range"
        className="pst-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        style={{ '--pct': `${pct}%`, ...(accent ? { '--range-accent': accent } : {}) } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function BrushPreview({
  settings,
  color,
  variant = 'brush',
  mini = false,
}: {
  settings: BrushSettings;
  color: ColorValue;
  variant?: 'brush' | 'eraser';
  mini?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) renderBrushPreview(ref.current, settings, color, variant);
  }, [settings, color, variant]);
  return <canvas ref={ref} className={`pst-preview-canvas ${mini ? 'is-mini' : ''}`} width={312} height={104} aria-hidden="true" />;
}
