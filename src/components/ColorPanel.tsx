import { ArrowLeftRight, Pipette } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  clamp,
  colorToCss,
  hexToRgb,
  hsvToRgb,
  rgbToHex,
  rgbToHsv,
  type ColorValue,
} from '../engine/types';
import { useStudio } from '../store';

const SWATCHES = [
  '#0b1020', '#1f2937', '#475569', '#94a3b8', '#e2e8f0', '#ffffff', '#7f1d1d', '#dc2626',
  '#ff6b4a', '#f59e0b', '#fde047', '#a3e635', '#22c55e', '#0d9488', '#22d3ee', '#3b82f6',
  '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f9a8d4', '#78350f', '#b45309', '#d6a77a',
];

export function ColorPanel() {
  const primary = useStudio((s) => s.primary);
  const secondary = useStudio((s) => s.secondary);
  const recentColors = useStudio((s) => s.recentColors);
  const setPrimary = useStudio((s) => s.setPrimary);
  const setSecondary = useStudio((s) => s.setSecondary);
  const swapColors = useStudio((s) => s.swapColors);

  const [hue, setHue] = useState(() => rgbToHsv(primary.r, primary.g, primary.b).h);
  const hueRef = useRef(hue);
  hueRef.current = hue;
  const hsvRef = useRef(rgbToHsv(primary.r, primary.g, primary.b));
  const dragRef = useRef(false);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRefEl = useRef<HTMLDivElement>(null);

  const [hexInput, setHexInput] = useState(rgbToHex(primary.r, primary.g, primary.b));
  const [hexFocused, setHexFocused] = useState(false);

  // Sync HSV/hue when the color changes from outside (swatches, eyedropper, swap).
  useEffect(() => {
    if (dragRef.current) return;
    const hsv = rgbToHsv(primary.r, primary.g, primary.b);
    hsvRef.current = hsv;
    // Keep hue stable for greys and blacks where RGB->HSV loses hue information.
    if (hsv.s > 0.01 && hsv.v > 0.01) setHue(hsv.h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primary.r, primary.g, primary.b]);

  useEffect(() => {
    if (!hexFocused) setHexInput(rgbToHex(primary.r, primary.g, primary.b));
  }, [primary.r, primary.g, primary.b, hexFocused]);

  const currentHsv = rgbToHsv(primary.r, primary.g, primary.b);
  const svS = currentHsv.s;
  const svV = currentHsv.v;
  const hueColor = hsvToRgb(hue, 1, 1);

  const applySV = (clientX: number, clientY: number) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = clamp((clientX - rect.left) / rect.width, 0, 1);
    const v = clamp(1 - (clientY - rect.top) / rect.height, 0, 1);
    hsvRef.current = { h: hueRef.current, s, v };
    const rgb = hsvToRgb(hueRef.current, s, v);
    setPrimary({ ...rgb, a: useStudio.getState().primary.a }, false);
  };

  const onSvDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    applySV(e.clientX, e.clientY);
  };
  const onSvMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    applySV(e.clientX, e.clientY);
  };
  const onSvUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setPrimary(useStudio.getState().primary, true);
  };

  const applyHue = (clientX: number) => {
    const el = hueRefEl.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const h = clamp((clientX - rect.left) / rect.width, 0, 1) * 360;
    setHue(h);
    hueRef.current = h;
    const { s, v } = hsvRef.current;
    const rgb = hsvToRgb(h, Math.max(s, 0.0001), Math.max(v, 0.0001));
    // Sliding the hue from a pure black/white should still reveal a color.
    const nextS = s < 0.01 ? 1 : s;
    const nextV = v < 0.01 ? 1 : v;
    const shown = hsvToRgb(h, nextS, nextV);
    hsvRef.current = { h, s: nextS, v: nextV };
    void rgb;
    setPrimary({ ...shown, a: useStudio.getState().primary.a }, false);
  };

  const onHueDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    applyHue(e.clientX);
  };
  const onHueMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    applyHue(e.clientX);
  };
  const onHueUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = false;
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

  const alphaPct = Math.round(primary.a * 100);

  return (
    <section className="panel color-panel">
      <div className="panel-head">
        <h3>Color</h3>
      </div>

      <div className="color-top">
        <div className="color-big-wrap">
          <div className="checker-bg big-swatch">
            <span style={{ background: colorToCss(primary, primary.a) }} />
          </div>
          <div className="color-big-small" title="Secondary color">
            <span style={{ background: colorToCss(secondary, secondary.a) }} />
          </div>
          <button type="button" className="swap-btn" onClick={swapColors} data-tip="Swap colors (X)" data-tip-pos="bottom" aria-label="Swap primary and secondary colors">
            <ArrowLeftRight size={13} />
          </button>
        </div>
        <div className="color-fields">
          <label className="hex-field">
            <span>HEX</span>
            <input
              value={hexInput}
              spellCheck={false}
              maxLength={7}
              onFocus={(e) => {
                setHexFocused(true);
                e.currentTarget.select();
              }}
              onChange={(e) => {
                setHexInput(e.target.value);
                const raw = e.target.value.trim();
                const m = /^#?([0-9a-fA-F]{6})$/.exec(raw);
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
        </div>
        <button
          type="button"
          className="pick-hint"
          title="Use the Eyedropper (I) or Alt+click to pick a color from the canvas"
          onClick={() => useStudio.getState().setActiveTool('eyedropper')}
        >
          <Pipette size={13} />
        </button>
      </div>

      <div
        className="sv-field"
        ref={svRef}
        style={{ background: `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, rgba(255,255,255,0)), hsl(${hue}, 100%, 50%)` }}
        onPointerDown={onSvDown}
        onPointerMove={onSvMove}
        onPointerUp={onSvUp}
        onPointerCancel={onSvUp}
        role="slider"
        aria-label="Saturation and brightness"
        aria-valuenow={Math.round(svV * 100)}
      >
        <span className="sv-thumb" style={{ left: `${svS * 100}%`, top: `${(1 - svV) * 100}%`, background: colorToCss(primary, 1) }} />
      </div>

      <div
        className="hue-bar"
        ref={hueRefEl}
        onPointerDown={onHueDown}
        onPointerMove={onHueMove}
        onPointerUp={onHueUp}
        onPointerCancel={onHueUp}
        role="slider"
        aria-label="Hue"
        aria-valuenow={Math.round(hue)}
      >
        <span className="bar-thumb" style={{ left: `${(hue / 360) * 100}%`, background: `hsl(${hue}, 100%, 50%)` }} />
      </div>

      <div className="alpha-row">
        <div className="checker-bg alpha-track">
          <div className="alpha-fill" style={{ background: `linear-gradient(90deg, ${colorToCss(primary, 0)}, ${colorToCss(primary, 1)})` }} />
          <input
            type="range"
            className="alpha-input"
            min={0}
            max={100}
            value={alphaPct}
            aria-label="Alpha"
            onChange={(e) => setPrimary({ ...useStudio.getState().primary, a: Number(e.target.value) / 100 }, false)}
            onPointerUp={() => setPrimary(useStudio.getState().primary, true)}
            onKeyUp={() => setPrimary(useStudio.getState().primary, true)}
          />
          <span className="alpha-thumb" style={{ left: `${alphaPct}%` }} />
        </div>
        <span className="alpha-value">{alphaPct}%</span>
      </div>

      <div className="swatch-label">
        <span>Swatches</span>
      </div>
      <div className="swatch-grid">
        {SWATCHES.map((hex) => {
          const active = hex.toLowerCase() === rgbToHex(primary.r, primary.g, primary.b).toLowerCase();
          return (
            <button
              key={hex}
              type="button"
              className={`swatch ${active ? 'is-active' : ''}`}
              style={{ background: hex }}
              onClick={() => pickSwatch(hex)}
              title={hex}
              aria-label={`Choose ${hex}`}
            />
          );
        })}
      </div>

      {recentColors.length > 0 && (
        <div className="recent-row">
          <span className="recent-label">Recent</span>
          <div className="recent-list">
            {recentColors.slice(0, 10).map((c, i) => (
              <button
                key={`${i}-${Math.round(c.r)}-${Math.round(c.g)}-${Math.round(c.b)}`}
                type="button"
                className="swatch small"
                style={{ background: colorToCss(c, 1) }}
                title={rgbToHex(c.r, c.g, c.b)}
                onClick={() => setPrimary({ ...c, a: 1 }, true)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
