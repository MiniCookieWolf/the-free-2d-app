import { ImagePlus, Pipette, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { clamp, rgbToHex } from '../engine/types';
import { useStudio } from '../store';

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
}

const MIN_W = 140;
const MIN_H = 150;

/**
 * Floating reference window: import any image, drag it by the header, resize
 * it from the bottom-right corner and pick colours directly from its pixels.
 * It is a studio aid only and is never part of the exported artwork.
 */
export function ReferenceWindow({
  imageUrl,
  imageName,
  onReplace,
  onClose,
}: {
  imageUrl: string;
  imageName: string;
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
  rectRef.current = rect;

  const stageBounds = useCallback(() => {
    const stage = rootRef.current?.parentElement;
    const b = stage?.getBoundingClientRect();
    return { w: Math.max(1, b?.width ?? 800), h: Math.max(1, b?.height ?? 600) };
  }, []);

  // Keep the window inside the stage and give it a useful default size.
  useLayoutEffect(() => {
    const stage = rootRef.current?.parentElement;
    if (!stage) return;
    const adjust = () => {
      const b = stage.getBoundingClientRect();
      setRect((cur) => {
        if (!initializedRef.current) {
          initializedRef.current = true;
          const w = clamp(Math.round(Math.min(300, b.width * 0.44)), MIN_W, Math.max(MIN_W, b.width - 16));
          const h = clamp(Math.round(Math.min(300, b.height * 0.46)), MIN_H, Math.max(MIN_H, b.height - 16));
          return { x: Math.min(12, Math.max(0, b.width - w)), y: Math.min(12, Math.max(0, b.height - h)), w, h };
        }
        const w = clamp(cur.w, MIN_W, Math.max(MIN_W, b.width - 8));
        const h = clamp(cur.h, MIN_H, Math.max(MIN_H, b.height - 8));
        const x = clamp(cur.x, 0, Math.max(0, b.width - w));
        const y = clamp(cur.y, 0, Math.max(0, b.height - h));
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
      const x = clamp(d.rect.x + dx, 0, Math.max(0, d.stageW - d.rect.w));
      const y = clamp(d.rect.y + dy, 0, Math.max(0, d.stageH - d.rect.h));
      setRect({ ...d.rect, x, y });
    } else {
      const maxW = Math.max(MIN_W, d.stageW - d.rect.x);
      const maxH = Math.max(MIN_H, d.stageH - d.rect.y);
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
            aria-label="Replace reference image"
            title="Replace reference image"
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
