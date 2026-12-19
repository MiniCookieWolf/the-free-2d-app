import { Check, ChevronDown, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { engine } from '../bridge';
import { renderTextBlock } from '../engine/textRender';
import { colorToCss, hexToRgb, rgbToHex } from '../engine/types';
import { TEXT_FONTS, fontStackFor } from '../fonts';
import { useStudio } from '../store';
import { Chip, Modal, Slider, Toggle } from './ui';

// Keep the old local name for readability in the picker below.
const FONTS = TEXT_FONTS;

type Align = 'left' | 'center' | 'right';

export function TextModal() {
  const modal = useStudio((s) => s.modal);
  const doc = useStudio((s) => s.doc);
  const primary = useStudio((s) => s.primary);
  const secondary = useStudio((s) => s.secondary);
  const closeModal = useStudio((s) => s.closeModal);
  const pushToast = useStudio((s) => s.pushToast);
  const open = modal?.type === 'text';

  const [text, setText] = useState('Your text here');
  const [fontFamily, setFontFamily] = useState(FONTS[0].id);
  const [fontSize, setFontSize] = useState(72);
  const [bold, setBold] = useState(true);
  const [italic, setItalic] = useState(false);
  const [align, setAlign] = useState<Align>('left');
  const [vertical, setVertical] = useState(false);
  const [outline, setOutline] = useState(false);
  const [fillColor, setFillColor] = useState('#141826');
  const [strokeColor, setStrokeColor] = useState('#ff6b4a');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [letterSpacing, setLetterSpacing] = useState(0);
  const [lineSpacing, setLineSpacing] = useState(100);
  const [bgColor, setBgColor] = useState('#ffffff');
  const [bgOpacity, setBgOpacity] = useState(0);
  const [bgMarginX, setBgMarginX] = useState(16);
  const [bgMarginY, setBgMarginY] = useState(12);
  const [fontMenuOpen, setFontMenuOpen] = useState(false);
  const [editingPos, setEditingPos] = useState<{ x: number; y: number } | null>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fontSelectRef = useRef<HTMLDivElement>(null);

  const editLayerId = open && modal?.type === 'text' ? modal.editLayerId : undefined;
  const editing = !!editLayerId;
  const hasAnchor = open && !editing && (modal.x !== 0 || modal.y !== 0);
  const anchorX = open ? (hasAnchor ? modal.x : (doc?.width ?? 1280) / 2) : 0;
  const anchorY = open ? (hasAnchor ? modal.y : (doc?.height ?? 800) / 2) : 0;

  useEffect(() => {
    if (!open) return;
    setFontMenuOpen(false);
    if (editLayerId) {
      // Edit mode: load the vector text source, preserving its position/rotation/scale.
      const data = engine.getVectorText(editLayerId);
      if (data) {
        setText(data.text);
        setFontFamily(data.fontFamily);
        setFontSize(Math.max(12, Math.min(280, Math.round(data.fontSize))));
        setBold(!!data.bold);
        setItalic(!!data.italic);
        setAlign(data.align === 'center' ? 'center' : data.align === 'right' || data.align === 'end' ? 'right' : 'left');
        setVertical(!!data.vertical);
        setOutline(!!data.outline);
        setFillColor(rgbToHex(data.color.r, data.color.g, data.color.b));
        const sc = data.strokeColor ?? { r: 0, g: 0, b: 0 };
        setStrokeColor(rgbToHex(sc.r, sc.g, sc.b));
        setStrokeWidth(data.strokeWidth ?? 4);
        setLetterSpacing(data.letterSpacing ?? 0);
        setLineSpacing(Math.max(60, Math.min(240, Math.round((data.lineSpacing ?? 1) * 100))));
        const bg = data.background;
        if (bg && bg.opacity > 0.001) {
          setBgColor(rgbToHex(bg.color.r, bg.color.g, bg.color.b));
          setBgOpacity(Math.round(bg.opacity * 100));
          setBgMarginX(Math.round(bg.marginX));
          setBgMarginY(Math.round(bg.marginY));
        } else {
          setBgColor('#ffffff');
          setBgOpacity(0);
          setBgMarginX(16);
          setBgMarginY(12);
        }
        setEditingPos({ x: data.x, y: data.y });
      } else {
        setEditingPos(null);
      }
    } else {
      setEditingPos(null);
      setAlign(hasAnchor ? 'left' : 'center');
      setText('Your text here');
      setFillColor(rgbToHex(primary.r, primary.g, primary.b));
      setStrokeColor(rgbToHex(secondary.r, secondary.g, secondary.b));
      setStrokeWidth(4);
      setVertical(false);
      setLetterSpacing(0);
      setLineSpacing(100);
      setBgOpacity(0);
      setBgMarginX(16);
      setBgMarginY(12);
    }
    const t = window.setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 40);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchorX, anchorY, editLayerId]);

  // Close the custom font dropdown on outside click or Escape.
  useEffect(() => {
    if (!fontMenuOpen) return;
    const onDown = (ev: PointerEvent) => {
      if (!fontSelectRef.current?.contains(ev.target as Node)) setFontMenuOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setFontMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [fontMenuOpen]);

  useEffect(() => {
    if (!open) setFontMenuOpen(false);
  }, [open]);

  // Live preview uses the same renderer as the canvas commit, so fonts, outline,
  // vertical writing, spacing and the background plate all match the artwork.
  useEffect(() => {
    if (!open) return;
    const canvas = previewRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 520;
    const H = 168;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const displaySize = Math.min(fontSize, 56);
    const scale = displaySize / Math.max(1, fontSize);
    const fill = hexToRgb(fillColor);
    const stroke = hexToRgb(strokeColor);
    const bg = hexToRgb(bgColor);
    const previewX = vertical ? W / 2 : align === 'left' ? 26 : align === 'right' ? W - 26 : W / 2;
    const previewY = vertical ? (align === 'left' ? 20 : align === 'right' ? H - 20 : H / 2) : H / 2;
    renderTextBlock(ctx, {
      x: previewX,
      y: previewY,
      text: text || ' ',
      fontFamily,
      fontSize: displaySize,
      bold,
      italic,
      color: { ...fill, a: 1 },
      align,
      outline,
      strokeColor: { ...stroke, a: 1 },
      strokeWidth: strokeWidth * scale,
      vertical,
      letterSpacing: letterSpacing * scale,
      lineSpacing: lineSpacing / 100,
      background:
        bgOpacity > 0
          ? { color: { ...bg, a: 1 }, opacity: bgOpacity / 100, marginX: bgMarginX * scale, marginY: bgMarginY * scale }
          : null,
    });
  }, [
    open,
    text,
    fontFamily,
    fontSize,
    bold,
    italic,
    align,
    vertical,
    outline,
    fillColor,
    strokeColor,
    strokeWidth,
    letterSpacing,
    lineSpacing,
    bgColor,
    bgOpacity,
    bgMarginX,
    bgMarginY,
  ]);

  if (!open || !doc) return null;

  const submit = () => {
    if (!text.trim()) return;
    const fill = hexToRgb(fillColor);
    const stroke = hexToRgb(strokeColor);
    const bg = hexToRgb(bgColor);
    engine.commitText(
      {
        x: anchorX,
        y: anchorY,
        text,
        fontFamily,
        fontSize,
        bold,
        italic,
        color: { ...fill, a: 1 },
        align,
        outline,
        strokeColor: { ...stroke, a: 1 },
        strokeWidth,
        vertical,
        letterSpacing,
        lineSpacing: lineSpacing / 100,
        background:
          bgOpacity > 0
            ? { color: { ...bg, a: 1 }, opacity: bgOpacity / 100, marginX: bgMarginX, marginY: bgMarginY }
            : null,
      },
      editLayerId,
    );
    closeModal();
    pushToast(
      editLayerId
        ? 'Vector text updated — still editable until rasterized.'
        : 'Vector text added. Drag its handles to move, scale or rotate; Rasterize in the Layer panel to paint on it.',
      'success',
    );
  };

  const activeFont = FONTS.find((f) => f.id === fontFamily) ?? FONTS[0];
  const fillColorValue = { ...hexToRgb(fillColor), a: 1 };

  return (
    <Modal
      title={editing ? 'Edit text' : 'Add text'}
      eyebrow="Vector text"
      subtitle={
        editing
          ? `Editable vector text piece${editingPos ? ` at ${Math.round(editingPos.x)}, ${Math.round(editingPos.y)} px` : ''} — stays sharp until Rasterize`
          : hasAnchor
            ? `Anchor at ${Math.round(anchorX)}, ${Math.round(anchorY)} px on the canvas — placed as a vector text layer`
            : 'No click point yet — text will be centred on the canvas as a vector text layer'
      }
      onClose={closeModal}
      size="md"
      footer={
        <>
          <div className="foot-hint">
            <span className="color-dot" style={{ background: colorToCss(fillColorValue, 1) }} />
            <span>
              Fill {fillColor}
              {outline ? ` · outline ${strokeColor}` : ''}
              {vertical ? ' · vertical writing' : ''}
              {bgOpacity > 0 ? ` · background ${bgOpacity}%` : ''}
              {' · vector'}
            </span>
          </div>
          <div className="foot-actions">
            {editing && editLayerId && (
              <button
                type="button"
                className="btn btn-ghost"
                title="Convert this text piece to pixels; it can then be painted and perspective-transformed"
                onClick={() => {
                  if (engine.rasterizeTextLayer(editLayerId)) closeModal();
                }}
              >
                Rasterize
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={closeModal}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={submit} disabled={!text.trim()}>
              {editing ? 'Update text' : 'Place text'}
            </button>
          </div>
        </>
      }
    >
      <div className="text-modal">
        <label className="form-block">
          <span className="field-label">Text</span>
          <textarea
            ref={textareaRef}
            className="text-area"
            rows={3}
            value={text}
            maxLength={240}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit();
            }}
            placeholder="Type something…"
          />
        </label>

        <div className="text-preview checker-bg">
          <canvas ref={previewRef} style={{ width: '100%', height: 168 }} />
        </div>

        <div className="text-controls-grid">
          <div className="form-block">
            <span className="field-label">Font</span>
            <div className={`font-select ${fontMenuOpen ? 'is-open' : ''}`} ref={fontSelectRef}>
              <button
                type="button"
                className="font-select-trigger"
                aria-label="Choose font"
                aria-haspopup="listbox"
                aria-expanded={fontMenuOpen}
                onClick={() => setFontMenuOpen((v) => !v)}
              >
                <span className="font-select-current">
                  <span className="font-select-current-name" style={{ fontFamily: fontStackFor(fontFamily) }}>
                    {activeFont.label}
                  </span>
                  <small className="font-select-current-hint">{activeFont.hint}</small>
                </span>
                <ChevronDown size={15} className="font-select-caret" />
              </button>
              {fontMenuOpen && (
                <div className="font-select-menu" role="listbox" aria-label="Fonts">
                  {FONTS.map((f) => {
                    const active = f.id === fontFamily;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-font-id={f.id}
                        className={`font-select-option ${active ? 'is-active' : ''}`}
                        onClick={() => {
                          setFontFamily(f.id);
                          setFontMenuOpen(false);
                        }}
                      >
                        <span className="font-select-option-name" style={{ fontFamily: f.stack }}>
                          {f.label}
                        </span>
                        <span className="font-select-option-sample" style={{ fontFamily: f.stack }} aria-hidden="true">
                          Aa
                        </span>
                        <small>{f.hint}</small>
                        {active && <Check size={14} className="font-select-check" />}
                      </button>
                    );
                  })}
                  <p className="font-select-note">Bundled fonts work offline; system fonts use the matching fonts installed on this device.</p>
                </div>
              )}
            </div>
          </div>
          <div className="form-block">
            <div className="text-size-line">
              <div className="text-size-slider">
                <Slider label="Size" value={fontSize} min={12} max={280} onChange={setFontSize} format={(v) => `${v} px`} />
              </div>
              <div className="text-size-stepper" role="group" aria-label="Text size step">
                <button type="button" aria-label="Decrease text size" title="Decrease text size" onClick={() => setFontSize((v) => Math.max(12, v - 2))}>
                  <Minus size={13} />
                </button>
                <button type="button" aria-label="Increase text size" title="Increase text size" onClick={() => setFontSize((v) => Math.min(280, v + 2))}>
                  <Plus size={13} />
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="text-options-row">
          <div className="option-block">
            <span className="field-label">Writing</span>
            <div className="chip-row">
              <Chip active={!vertical} onClick={() => setVertical(false)} title="Horizontal writing">
                Horizontal
              </Chip>
              <Chip active={vertical} onClick={() => setVertical(true)} title="Vertical writing in right-to-left columns">
                Vertical
              </Chip>
            </div>
          </div>
          <div className="option-block">
            <span className="field-label">Style</span>
            <div className="chip-row">
              <Chip active={bold} onClick={() => setBold(!bold)}>
                <strong>B</strong> Bold
              </Chip>
              <Chip active={italic} onClick={() => setItalic(!italic)}>
                <em>I</em> Italic
              </Chip>
            </div>
          </div>
          <div className="option-block">
            <span className="field-label">Alignment</span>
            <div className="chip-row">
              {(['left', 'center', 'right'] as Align[]).map((a) => (
                <Chip key={a} active={align === a} onClick={() => setAlign(a)}>
                  {a[0].toUpperCase() + a.slice(1)}
                </Chip>
              ))}
            </div>
          </div>
        </div>

        <div className="text-style-panel">
          <div className="text-style-head">
            <span className="field-label">Style &amp; outline</span>
            <Toggle
              checked={outline}
              onChange={setOutline}
              label="Outline text"
              hint={outline ? `Draws a ${strokeWidth}px ${strokeColor} outline behind the letters` : 'Adds a border around each letter'}
            />
          </div>
          <div className="text-swatch-row">
            <label className="text-swatch">
              <span>Text color</span>
              <span className="text-swatch-control">
                <i style={{ background: fillColor }} />
                <input type="color" aria-label="Text color" value={fillColor} onChange={(e) => setFillColor(e.target.value)} />
              </span>
            </label>
            <label className="text-swatch">
              <span>Outline color</span>
              <span className="text-swatch-control">
                <i style={{ background: outline ? strokeColor : 'transparent' }} />
                <input
                  type="color"
                  aria-label="Outline color"
                  value={strokeColor}
                  disabled={!outline}
                  onChange={(e) => setStrokeColor(e.target.value)}
                />
              </span>
            </label>
          </div>
          <Slider
            label="Outline thickness"
            value={strokeWidth}
            min={0}
            max={30}
            step={0.5}
            disabled={!outline}
            onChange={setStrokeWidth}
            format={(v) => `${v} px`}
          />
        </div>

        <div className="text-style-panel">
          <span className="field-label">Background</span>
          <div className="text-swatch-row">
            <label className="text-swatch">
              <span>Background color</span>
              <span className="text-swatch-control">
                <i style={{ background: bgOpacity > 0 ? bgColor : 'transparent' }} />
                <input type="color" aria-label="Background color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} />
              </span>
            </label>
            <div className="text-swatch-slider">
              <Slider label="Opacity" value={bgOpacity} min={0} max={100} onChange={setBgOpacity} format={(v) => `${v}%`} />
            </div>
          </div>
          <div className="text-two-col">
            <Slider
              label="Margin width"
              value={bgMarginX}
              min={0}
              max={120}
              disabled={bgOpacity <= 0}
              onChange={setBgMarginX}
              format={(v) => `${v} px`}
            />
            <Slider
              label="Margin height"
              value={bgMarginY}
              min={0}
              max={120}
              disabled={bgOpacity <= 0}
              onChange={setBgMarginY}
              format={(v) => `${v} px`}
            />
          </div>
        </div>

        <div className="text-style-panel">
          <span className="field-label">Spacing</span>
          <div className="text-two-col">
            <Slider
              label="Letter spacing"
              value={letterSpacing}
              min={-10}
              max={60}
              onChange={setLetterSpacing}
              format={(v) => `${v} px`}
            />
            <Slider
              label="Row spacing"
              value={lineSpacing}
              min={60}
              max={240}
              step={5}
              onChange={setLineSpacing}
              format={(v) => `${v}%`}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
