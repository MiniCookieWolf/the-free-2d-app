import { useEffect, useRef, useState } from 'react';
import { engine } from '../bridge';
import { colorToCss } from '../engine/types';
import { useStudio } from '../store';
import { Chip, Modal, Slider, Toggle } from './ui';

const FONTS = [
  { id: 'Manrope Variable', label: 'Manrope — clean sans' },
  { id: 'Space Grotesk Variable', label: 'Space Grotesk — display sans' },
  { id: 'Georgia', label: 'Georgia — editorial serif' },
  { id: 'Trebuchet MS', label: 'Trebuchet — friendly sans' },
  { id: 'Courier New', label: 'Courier — monospace' },
  { id: 'Impact', label: 'Impact — poster' },
  { id: 'Brush Script MT', label: 'Brush Script — handwritten' },
];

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
  const [outline, setOutline] = useState(false);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const hasAnchor = open && (modal.x !== 0 || modal.y !== 0);
  const anchorX = open ? (hasAnchor ? modal.x : (doc?.width ?? 1280) / 2) : 0;
  const anchorY = open ? (hasAnchor ? modal.y : (doc?.height ?? 800) / 2) : 0;

  useEffect(() => {
    if (!open) return;
    setAlign(hasAnchor ? 'left' : 'center');
    setText('Your text here');
    const t = window.setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 40);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchorX, anchorY]);

  // live preview
  useEffect(() => {
    if (!open) return;
    const canvas = previewRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 520;
    const H = 148;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const displaySize = Math.min(fontSize, 64);
    ctx.font = `${italic ? 'italic ' : ''}${bold ? '700' : '500'} ${displaySize}px "${fontFamily}", "Manrope Variable", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const lines = (text || ' ').split('\n').slice(0, 3);
    const lineHeight = displaySize * 1.2;
    const startY = H / 2 - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, i) => {
      const y = startY + i * lineHeight;
      if (outline) {
        ctx.strokeStyle = colorToCss(secondary, 1);
        ctx.lineWidth = Math.max(2, displaySize * 0.07);
        ctx.strokeText(line, W / 2, y);
      }
      ctx.fillStyle = colorToCss(primary, 1);
      ctx.fillText(line, W / 2, y);
    });
  }, [open, text, fontFamily, fontSize, bold, italic, outline, primary, secondary]);

  if (!open || !doc) return null;

  const submit = () => {
    if (!text.trim()) return;
    engine.commitText({
      x: anchorX,
      y: anchorY,
      text,
      fontFamily,
      fontSize,
      bold,
      italic,
      color: { r: primary.r, g: primary.g, b: primary.b, a: 1 },
      align,
      outline,
    });
    closeModal();
    pushToast('Text added to the active layer.', 'success');
  };

  return (
    <Modal
      title="Add text"
      eyebrow="Type tool"
      subtitle={
        hasAnchor
          ? `Anchor at ${Math.round(anchorX)}, ${Math.round(anchorY)} px on the canvas`
          : 'No click point yet — text will be centred on the canvas'
      }
      onClose={closeModal}
      size="md"
      footer={
        <>
          <div className="foot-hint">
            <span className="color-dot" style={{ background: colorToCss(primary, 1) }} />
            <span>Fill uses primary color{outline ? ' · outline uses secondary' : ''}</span>
          </div>
          <div className="foot-actions">
            <button type="button" className="btn btn-ghost" onClick={closeModal}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={submit} disabled={!text.trim()}>
              Place text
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
          <canvas ref={previewRef} style={{ width: '100%', height: 148 }} />
        </div>

        <div className="text-controls-grid">
          <label className="form-block">
            <span className="field-label">Font</span>
            <select className="select" value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
              {FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <div className="form-block">
            <Slider label="Size" value={fontSize} min={12} max={280} onChange={setFontSize} format={(v) => `${v} px`} />
          </div>
        </div>

        <div className="text-options-row">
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

        <Toggle
          checked={outline}
          onChange={setOutline}
          label="Outline text"
          hint={`Draws a ${colorToCss(secondary, 1)} outline behind the letters`}
        />
      </div>
    </Modal>
  );
}
