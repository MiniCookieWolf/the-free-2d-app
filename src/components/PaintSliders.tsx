import { Minus, Plus } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useStudio } from '../store';

interface SliderControl {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}

function buildControls(state: ReturnType<typeof useStudio.getState>): SliderControl[] {
  const { activeTool, brush, eraser, smudge, blur, shape, gradient, bucket, setBrush, setEraser, setSmudge, setBlur, setShape, setGradient, setBucket } = state;
  switch (activeTool) {
    case 'brush':
      return [
        {
          id: 'size',
          label: 'Thickness',
          value: brush.size,
          min: 1,
          max: 320,
          step: 1,
          display: `${Math.round(brush.size)}`,
          onChange: (v) => setBrush({ size: v }),
        },
        {
          id: 'opacity',
          label: 'Opacity',
          value: Math.round(brush.opacity * 100),
          min: 1,
          max: 100,
          step: 1,
          display: `${Math.round(brush.opacity * 100)}`,
          onChange: (v) => setBrush({ opacity: v / 100 }),
        },
      ];
    case 'eraser':
      return [
        {
          id: 'size',
          label: 'Thickness',
          value: eraser.size,
          min: 1,
          max: 300,
          step: 1,
          display: `${Math.round(eraser.size)}`,
          onChange: (v) => setEraser({ size: v }),
        },
        {
          id: 'opacity',
          label: 'Opacity',
          value: Math.round(eraser.opacity * 100),
          min: 1,
          max: 100,
          step: 1,
          display: `${Math.round(eraser.opacity * 100)}`,
          onChange: (v) => setEraser({ opacity: v / 100 }),
        },
      ];
    case 'smudge':
      return [
        {
          id: 'size',
          label: 'Thickness',
          value: smudge.size,
          min: 4,
          max: 240,
          step: 1,
          display: `${Math.round(smudge.size)}`,
          onChange: (v) => setSmudge({ size: v }),
        },
        {
          id: 'strength',
          label: 'Strength',
          value: Math.round(smudge.strength * 100),
          min: 5,
          max: 100,
          step: 1,
          display: `${Math.round(smudge.strength * 100)}`,
          onChange: (v) => setSmudge({ strength: v / 100 }),
        },
      ];
    case 'blur':
      return [
        {
          id: 'size',
          label: 'Thickness',
          value: blur.size,
          min: 4,
          max: 240,
          step: 1,
          display: `${Math.round(blur.size)}`,
          onChange: (v) => setBlur({ size: v }),
        },
        {
          id: 'strength',
          label: 'Strength',
          value: Math.round(blur.strength * 100),
          min: 5,
          max: 100,
          step: 1,
          display: `${Math.round(blur.strength * 100)}`,
          onChange: (v) => setBlur({ strength: v / 100 }),
        },
      ];
    case 'shape':
      return [
        {
          id: 'width',
          label: 'Stroke width',
          value: shape.strokeWidth,
          min: 1,
          max: 80,
          step: 1,
          display: `${Math.round(shape.strokeWidth)}`,
          onChange: (v) => setShape({ strokeWidth: v }),
        },
        {
          id: 'opacity',
          label: 'Opacity',
          value: Math.round(shape.opacity * 100),
          min: 1,
          max: 100,
          step: 1,
          display: `${Math.round(shape.opacity * 100)}`,
          onChange: (v) => setShape({ opacity: v / 100 }),
        },
      ];
    case 'gradient':
      return [
        {
          id: 'opacity',
          label: 'Opacity',
          value: Math.round(gradient.opacity * 100),
          min: 1,
          max: 100,
          step: 1,
          display: `${Math.round(gradient.opacity * 100)}`,
          onChange: (v) => setGradient({ opacity: v / 100 }),
        },
      ];
    case 'bucket':
      return [
        {
          id: 'tolerance',
          label: 'Tolerance',
          value: bucket.tolerance,
          min: 0,
          max: 100,
          step: 1,
          display: `${Math.round(bucket.tolerance)}`,
          onChange: (v) => setBucket({ tolerance: v }),
        },
      ];
    default:
      return [];
  }
}

export function PaintSliders() {
  const state = useStudio();
  const controls = buildControls(state);
  if (controls.length === 0) return null;
  return (
    <div className="pst-sliders" role="group" aria-label="Tool sliders">
      {controls.map((c) => {
        const clamped = Math.min(c.max, Math.max(c.min, c.value));
        const pct = ((clamped - c.min) / (c.max - c.min)) * 100;
        const nudge = (dir: 1 | -1) => c.onChange(Math.min(c.max, Math.max(c.min, Math.round((clamped + dir * c.step) * 100) / 100)));
        return (
          <div key={c.id} className="pst-slider-row" role="group" aria-label={c.label}>
            <span className="pst-slider-meta" title={c.label}>
              <span className="pst-slider-name">{c.label}</span>
              <span className="pst-slider-value">{c.display}</span>
            </span>
            <button type="button" className="pst-step-btn" onClick={() => nudge(-1)} aria-label={`Decrease ${c.label}`} title={`Decrease ${c.label}`}>
              <Minus size={12} strokeWidth={2.5} />
            </button>
            <input
              type="range"
              className="pst-range pst-bottom-range"
              min={c.min}
              max={c.max}
              step={c.step}
              value={clamped}
              aria-label={c.label}
              style={{ '--pct': `${pct}%` } as CSSProperties}
              onChange={(e) => c.onChange(Number(e.target.value))}
            />
            <button type="button" className="pst-step-btn" onClick={() => nudge(1)} aria-label={`Increase ${c.label}`} title={`Increase ${c.label}`}>
              <Plus size={12} strokeWidth={2.5} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
