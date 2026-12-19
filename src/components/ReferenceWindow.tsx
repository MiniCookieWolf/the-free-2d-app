import { Check, ChevronDown, ChevronLeft, ChevronRight, ImagePlus, Images, Pipette, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { clamp, rgbToHex } from '../engine/types';
import { useStudio } from '../store';

export interface ReferenceItem {
  id: number;
  url: string;
  name: string;
}

interface RefRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface RefDrag {
  mode: 'move' | 'resize';
  pointerId: number;
  startX: number;
  startY: number;
  rect: RefRect;
  stageW: number;
  stageH: number;
  /** Visible workspace bounds (inside the translucent studio chrome). */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const MIN_W = 140;
const MIN_H = 150;

/** Inset of the visible workspace inside the full-bleed stage (top bar, rail, bottom chrome). */
function readStageInsets(stage: HTMLElement) {
  const cs = getComputedStyle(stage);
  const px = (name: string) => {
    const v = parseFloat(cs.getPropertyValue(name));
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  };
  return { left: px('--pst-rail-w'), right: 0, top: px('--pst-top-h'), bottom: px('--pst-bottom-overlay-h') };
}

/**
 * Floating reference window: import any image, drag it by the header, resize
 * it from the bottom-right corner and pick colours directly from its pixels.
 * It is a studio aid only and is never part of the exported artwork.
 */
export function ReferenceWindow({
  imageUrl,
  imageName,
  references,
  activeId,
  onSelect,
  onReplace,
  onClose,
}: {
  imageUrl: string;
  imageName: string;
  references: ReferenceItem[];
  activeId: number;
  onSelect: (id: number) => void;
  onReplace: () => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rectRef = useRef<RefRect>({ x: 12, y: 12, w: 280, h: 290 });
  const dragRef = useRef<RefDrag | null>(null);
  const initializedRef = useRef(false);
  const pickTimerRef = useRef<number>(0);
  const [rect, setRect] = useState<RefRect>({ x: 12, y: 12, w: 280, h: 290 });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [pickedAt, setPickedAt] = useState<{ x: number; y: number } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  rectRef.current = rect;

  const refCount = Math.max(1, references.length);
  const activeIndex = Math.max(
    0,
    references.findIndex((r) => r.id === activeId),
  );
  const goRelative = (delta: -1 | 1) => {
    if (references.length < 2) return;
    const next = references[(activeIndex + delta + references.length) % references.length];
    if (next) {
      setListOpen(false);
      onSelect(next.id);
    }
  };

  // Close the reference picker when clicking anywhere outside its bar.
  useEffect(() => {
    if (!listOpen) return;
    const onDown = (ev: PointerEvent) => {
      const bar = rootRef.current?.querySelector('.pst-ref-bar');
      if (bar && !bar.contains(ev.target as Node)) setListOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [listOpen]);

  const stageBounds = useCallback(() => {
    const stage = rootRef.current?.parentElement;
    const b = stage?.getBoundingClientRect();
    const ins = stage ? readStageInsets(stage) : { left: 0, right: 0, top: 0, bottom: 0 };
    const w = Math.max(1, b?.width ?? 800);
    const h = Math.max(1, b?.height ?? 600);
    const minX = Math.min(ins.left, Math.max(0, w - MIN_W));
    const minY = Math.min(ins.top, Math.max(0, h - MIN_H));
    const maxX = Math.max(minX, w - ins.right);
    const maxY = Math.max(minY, h - ins.bottom);
    return { w, h, minX, minY, maxX, maxY };
  }, []);

  // Keep the window inside the visible workspace (not under the studio chrome)
  // and give it a useful default size.
  useLayoutEffect(() => {
    const stage = rootRef.current?.parentElement;
    if (!stage) return;
    const adjust = () => {
      const b = stage.getBoundingClientRect();
      const ins = readStageInsets(stage);
      const availW = Math.max(MIN_W, b.width - ins.left - ins.right);
      const availH = Math.max(MIN_H, b.height - ins.top - ins.bottom);
      setRect((cur) => {
        if (!initializedRef.current) {
          initializedRef.current = true;
          const w = clamp(Math.round(Math.min(300, availW * 0.44)), MIN_W, Math.max(MIN_W, availW - 16));
          const h = clamp(Math.round(Math.min(300, availH * 0.46)), MIN_H, Math.max(MIN_H, availH - 16));
          const maxX = Math.max(ins.left, b.width - ins.right - w);
          const maxY = Math.max(ins.top, b.height - ins.bottom - h);
          return {
            x: ins.left + Math.min(12, Math.max(0, maxX - ins.left)),
            y: ins.top + Math.min(12, Math.max(0, maxY - ins.top)),
            w,
            h,
          };
        }
        const w = clamp(cur.w, MIN_W, Math.max(MIN_W, availW - 8));
        const h = clamp(cur.h, MIN_H, Math.max(MIN_H, availH - 8));
        const x = clamp(cur.x, ins.left, Math.max(ins.left, b.width - ins.right - w));
        const y = clamp(cur.y, ins.top, Math.max(ins.top, b.height - ins.bottom - h));
        return x === cur.x && y === cur.y && w === cur.w && h === cur.h ? cur : { x, y, w, h };
      });
    };
    adjust();
    const ro = new ResizeObserver(adjust);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  // Decode the reference image into a canvas once so picking reads exact pixels.
  useEffect(() => {
    setReady(false);
    setError(false);
    setPickMode(false);
    setPickedAt(null);
    setListOpen(false);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const cv = canvasRef.current;
      if (!cv) return;
      const nw = img.naturalWidth || img.width;
      const nh = img.naturalHeight || img.height;
      if (!nw || !nh) {
        setError(true);
        return;
      }
      const scale = Math.min(1, 1400 / Math.max(nw, nh));
      cv.width = Math.max(1, Math.round(nw * scale));
      cv.height = Math.max(1, Math.round(nh * scale));
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        setError(true);
        return;
      }
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      setReady(true);
    };
    img.onerror = () => setError(true);
    img.src = imageUrl;
    return () => {
      img.onload = null;
      img.onerror = null;
      window.clearTimeout(pickTimerRef.current);
    };
  }, [imageUrl]);

  const beginDrag = (e: ReactPointerEvent<HTMLElement>, mode: 'move' | 'resize') => {
    if (e.button !== undefined && e.button !== 0) return;
    if (mode === 'move' && (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    const bounds = stageBounds();
    dragRef.current = {
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      rect: { ...rectRef.current },
      stageW: bounds.w,
      stageH: bounds.h,
      minX: bounds.minX,
      minY: bounds.minY,
      maxX: bounds.maxX,
      maxY: bounds.maxY,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const moveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (d.mode === 'move') {
      const x = clamp(d.rect.x + dx, d.minX, Math.max(d.minX, d.maxX - d.rect.w));
      const y = clamp(d.rect.y + dy, d.minY, Math.max(d.minY, d.maxY - d.rect.h));
      setRect({ ...d.rect, x, y });
    } else {
      const maxW = Math.max(MIN_W, d.maxX - d.rect.x);
      const maxH = Math.max(MIN_H, d.maxY - d.rect.y);
      const w = clamp(d.rect.w + dx, MIN_W, maxW);
      const h = clamp(d.rect.h + dy, MIN_H, maxH);
      setRect({ ...d.rect, w, h });
    }
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!pickMode && !e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const cv = canvasRef.current;
    if (!cv || !ready) return;
    const r = cv.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const px = clamp(Math.floor(((e.clientX - r.left) / r.width) * cv.width), 0, cv.width - 1);
    const py = clamp(Math.floor(((e.clientY - r.top) / r.height) * cv.height), 0, cv.height - 1);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    let data: Uint8ClampedArray;
    try {
      data = ctx.getImageData(px, py, 1, 1).data;
    } catch {
      return;
    }
    const a = data[3] / 255;
    if (a < 0.02) {
      useStudio.getState().pushToast('That spot in the reference image is transparent.', 'info');
      return;
    }
    const color = { r: data[0], g: data[1], b: data[2], a: 1 };
    useStudio.getState().setPrimary(color, true);
    useStudio.getState().pushToast(`Picked ${rgbToHex(color.r, color.g, color.b)} from the reference.`, 'success');
    setPickedAt({ x: ((px + 0.5) / cv.width) * 100, y: ((py + 0.5) / cv.height) * 100 });
    window.clearTimeout(pickTimerRef.current);
    pickTimerRef.current = window.setTimeout(() => setPickedAt(null), 1100);
  };

  return (
    <div
      ref={rootRef}
      className={`pst-ref ${pickMode ? 'is-picking' : ''}`}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      role="region"
      aria-label="Reference window"
      data-ref-window="true"
    >
      <div
        className="pst-ref-head"
        onPointerDown={(e) => beginDrag(e, 'move')}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        title="Drag to move the reference window"
      >
        <span className="pst-ref-grip" aria-hidden="true" />
        <span className="pst-ref-title">
          Reference <small>{imageName}</small>
        </span>
        <div className="pst-ref-actions">
          <button
            type="button"
            className={`pst-ref-btn ${pickMode ? 'is-active' : ''}`}
            aria-label="Pick color from reference"
            aria-pressed={pickMode}
            title={pickMode ? 'Picking color - click the reference image' : 'Pick color from the reference image'}
            onClick={() => setPickMode((v) => !v)}
          >
            <Pipette size={14} />
          </button>
          <button
            type="button"
            className="pst-ref-btn"
            aria-label="Add reference image"
            title="Import another reference image"
            onClick={onReplace}
          >
            <ImagePlus size={14} />
          </button>
          <button
            type="button"
            className="pst-ref-btn"
            aria-label="Close reference window"
            title="Close reference window"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
      </div>
      <div className="pst-ref-bar">
        <button
          type="button"
          className="pst-ref-nav"
          aria-label="Previous reference"
          title="Previous reference"
          disabled={references.length < 2}
          onClick={() => goRelative(-1)}
        >
          <ChevronLeft size={14} />
        </button>
        <div className="pst-ref-picker-wrap">
          <button
            type="button"
            className={`pst-ref-picker ${listOpen ? 'is-open' : ''}`}
            aria-label="Choose reference image"
            aria-haspopup="listbox"
            aria-expanded={listOpen}
            title="Choose an imported reference image"
            onClick={() => setListOpen((v) => !v)}
          >
            <Images size={13} />
            <span className="pst-ref-picker-name">{imageName}</span>
            <small>
              {activeIndex + 1}/{refCount}
            </small>
            <ChevronDown size={13} className={listOpen ? 'is-flipped' : ''} />
          </button>
          {listOpen && (
            <div className="pst-ref-menu" role="listbox" aria-label="Imported references">
              {references.map((r, i) => {
                const active = r.id === activeId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`pst-ref-menu-item ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setListOpen(false);
                      onSelect(r.id);
                    }}
                    title={r.name}
                  >
                    <span className="pst-ref-menu-index">{i + 1}</span>
                    <span className="pst-ref-menu-name">{r.name}</span>
                    {active && <Check size={13} />}
                  </button>
                );
              })}
              <button
                type="button"
                className="pst-ref-menu-add"
                onClick={() => {
                  setListOpen(false);
                  onReplace();
                }}
              >
                <ImagePlus size={13} />
                Add reference image...
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="pst-ref-nav"
          aria-label="Next reference"
          title="Next reference"
          disabled={references.length < 2}
          onClick={() => goRelative(1)}
        >
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="pst-ref-body">
        <canvas
          ref={canvasRef}
          className="pst-ref-canvas"
          onPointerDown={handleCanvasPointerDown}
          aria-label={`Reference image ${imageName}`}
          title={pickMode ? 'Click to pick a color from the reference' : 'Reference image - use the eyedropper button to pick colors'}
        />
        {!ready && !error && <span className="pst-ref-status">Loading reference...</span>}
        {error && <span className="pst-ref-status is-error">Could not load that image.</span>}
        {pickedAt && <span className="pst-ref-pickmark" style={{ left: `${pickedAt.x}%`, top: `${pickedAt.y}%` }} aria-hidden="true" />}
      </div>
      <div
        className="pst-ref-resize"
        role="button"
        tabIndex={-1}
        aria-label="Resize reference window"
        title="Drag to resize the reference window"
        onPointerDown={(e) => beginDrag(e, 'resize')}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      />
    </div>
  );
}
