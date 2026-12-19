import { measureTextBlock, type TextBlockBounds } from './textRender';
import {
  clamp,
  type ColorValue,
  type Point,
  type TextBackgroundOptions,
  type VectorTextData,
} from './types';

let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D {
  if (!measureCtx) {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    measureCtx = c.getContext('2d')!;
  }
  return measureCtx;
}

export const MIN_TEXT_SCALE = 0.05;
export const MAX_TEXT_SCALE = 50;

function cloneColor(c: ColorValue | undefined, fallback: ColorValue = { r: 20, g: 24, b: 38, a: 1 }): ColorValue {
  return {
    r: clamp(Number(c?.r ?? fallback.r), 0, 255),
    g: clamp(Number(c?.g ?? fallback.g), 0, 255),
    b: clamp(Number(c?.b ?? fallback.b), 0, 255),
    a: clamp(Number(c?.a ?? fallback.a), 0, 1),
  };
}

function cloneBackground(bg: TextBackgroundOptions | null | undefined): TextBackgroundOptions | null {
  if (!bg || typeof bg !== 'object') return null;
  return {
    color: cloneColor(bg.color, { r: 255, g: 255, b: 255, a: 1 }),
    opacity: clamp(Number(bg.opacity) || 0, 0, 1),
    marginX: Math.max(0, Number(bg.marginX) || 0),
    marginY: Math.max(0, Number(bg.marginY) || 0),
  };
}

export function cloneVectorText(data: VectorTextData): VectorTextData {
  return {
    x: data.x,
    y: data.y,
    text: data.text,
    fontFamily: data.fontFamily,
    fontSize: data.fontSize,
    bold: data.bold,
    italic: data.italic,
    color: cloneColor(data.color),
    align: data.align,
    outline: data.outline,
    strokeColor: data.strokeColor ? cloneColor(data.strokeColor) : undefined,
    strokeWidth: data.strokeWidth,
    vertical: data.vertical,
    letterSpacing: data.letterSpacing,
    lineSpacing: data.lineSpacing,
    background: cloneBackground(data.background),
    rotation: data.rotation,
    scaleX: data.scaleX,
    scaleY: data.scaleY,
  };
}

export function textLayerName(text: string): string {
  const snippet = text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .find(Boolean);
  return (snippet || 'Text').slice(0, 28);
}

/** Validate and normalise text data loaded from a project file. */
export function sanitizeVectorText(raw: unknown): VectorTextData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<VectorTextData> & Record<string, unknown>;
  const text = typeof r.text === 'string' ? r.text.slice(0, 1200) : '';
  if (!text.trim()) return null;
  const fontSize = clamp(Number.isFinite(Number(r.fontSize)) ? Number(r.fontSize) : 72, 4, 600);
  const align: CanvasTextAlign =
    r.align === 'center' ? 'center' : r.align === 'right' || r.align === 'end' ? 'right' : 'left';
  const family = typeof r.fontFamily === 'string' && r.fontFamily.trim() ? r.fontFamily.trim().slice(0, 80) : 'Manrope';
  const rawSx = Number(r.scaleX);
  const rawSy = Number(r.scaleY);
  const sx = Number.isFinite(rawSx) ? rawSx : 1;
  const sy = Number.isFinite(rawSy) ? rawSy : 1;
  const normScale = (v: number) => (v < 0 ? -1 : 1) * clamp(Math.abs(v), MIN_TEXT_SCALE, MAX_TEXT_SCALE);
  return {
    x: Number.isFinite(Number(r.x)) ? Number(r.x) : 0,
    y: Number.isFinite(Number(r.y)) ? Number(r.y) : 0,
    text,
    fontFamily: family,
    fontSize,
    bold: r.bold !== false,
    italic: !!r.italic,
    color: cloneColor(r.color),
    align,
    outline: !!r.outline,
    strokeColor: cloneColor(r.strokeColor, { r: 0, g: 0, b: 0, a: 1 }),
    strokeWidth: clamp(Number.isFinite(Number(r.strokeWidth)) ? Number(r.strokeWidth) : 4, 0, fontSize * 0.6),
    vertical: !!r.vertical,
    letterSpacing: clamp(Number.isFinite(Number(r.letterSpacing)) ? Number(r.letterSpacing) : 0, -fontSize * 0.5, fontSize * 2),
    lineSpacing: clamp(Number.isFinite(Number(r.lineSpacing)) ? Number(r.lineSpacing) : 1, 0.4, 3),
    background: cloneBackground(r.background as TextBackgroundOptions | null | undefined),
    rotation: Number.isFinite(Number(r.rotation)) ? Number(r.rotation) : 0,
    scaleX: normScale(sx),
    scaleY: normScale(sy),
  };
}

/** Local glyph-block bounds with the anchor at (0, 0), unscaled. */
export function localTextBounds(data: VectorTextData): TextBlockBounds {
  return measureTextBlock(getMeasureCtx(), { ...data, x: 0, y: 0 });
}

function rotateVec(x: number, y: number, angle: number): Point {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

export function localToWorld(data: VectorTextData, lx: number, ly: number): Point {
  const sx = data.scaleX || 1;
  const sy = data.scaleY || 1;
  const r = rotateVec(lx * sx, ly * sy, data.rotation || 0);
  return { x: data.x + r.x, y: data.y + r.y };
}

export function worldToLocal(data: VectorTextData, world: Point): Point {
  const sx = data.scaleX || 1;
  const sy = data.scaleY || 1;
  const d = rotateVec(world.x - data.x, world.y - data.y, -(data.rotation || 0));
  return { x: d.x / sx, y: d.y / sy };
}

export function vectorTextQuad(data: VectorTextData): Point[] {
  const b = localTextBounds(data);
  return [
    localToWorld(data, b.x, b.y),
    localToWorld(data, b.x + b.w, b.y),
    localToWorld(data, b.x + b.w, b.y + b.h),
    localToWorld(data, b.x, b.y + b.h),
  ];
}

export function quadCenter(q: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of q) {
    x += p.x;
    y += p.y;
  }
  return { x: x / q.length, y: y / q.length };
}

function quadMid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function vectorTextHandleGeometry(quad: Point[], scale: number) {
  const center = quadCenter(quad);
  const topMid = quadMid(quad[0], quad[1]);
  const edges = [quadMid(quad[0], quad[1]), quadMid(quad[1], quad[2]), quadMid(quad[2], quad[3]), quadMid(quad[3], quad[0])];
  let nx = topMid.x - center.x;
  let ny = topMid.y - center.y;
  const nl = Math.hypot(nx, ny) || 1;
  nx /= nl;
  ny /= nl;
  const off = 34 / Math.max(0.05, scale);
  return { center, topMid, edges, rotate: { x: topMid.x + nx * off, y: topMid.y + ny * off } };
}

export function pointInVectorText(data: VectorTextData, pt: Point): boolean {
  const l = worldToLocal(data, pt);
  const b = localTextBounds(data);
  const margin = 2 / Math.max(0.05, Math.min(Math.abs(data.scaleX), Math.abs(data.scaleY)) || 1);
  return l.x >= b.x - margin && l.x <= b.x + b.w + margin && l.y >= b.y - margin && l.y <= b.y + b.h + margin;
}

export function hitTestVectorTextHandle(
  data: VectorTextData,
  pt: Point,
  scale: number,
  pointerType: string,
): { mode: 'scale' | 'rotate'; handle: number } | null {
  const quad = vectorTextQuad(data);
  const geo = vectorTextHandleGeometry(quad, Math.max(0.05, scale));
  const hitR = (pointerType === 'touch' ? 22 : 13) / Math.max(0.05, scale);
  const d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  if (d(pt, geo.rotate) <= hitR * 1.05) return { mode: 'rotate', handle: -1 };
  for (let k = 0; k < 4; k++) {
    if (d(pt, quad[k]) <= hitR) return { mode: 'scale', handle: k };
  }
  for (let e = 0; e < 4; e++) {
    if (d(pt, geo.edges[e]) <= hitR * 0.85) return { mode: 'scale', handle: 4 + e };
  }
  return null;
}

function clampScale(v: number): number {
  if (!Number.isFinite(v)) return MIN_TEXT_SCALE;
  const sign = v < 0 ? -1 : 1;
  return sign * clamp(Math.abs(v), MIN_TEXT_SCALE, MAX_TEXT_SCALE);
}

/**
 * Apply one drag of a vector text handle (or body move) to the data captured
 * at drag start. Scaling keeps the opposite corner/edge anchored, rotation
 * keeps the text block's visual centre fixed, and Shift snaps rotation to 15
 * degrees or uniform-scales corners.
 */
export function applyVectorTextDrag(
  start: VectorTextData,
  mode: 'move' | 'scale' | 'rotate',
  handle: number,
  from: Point,
  to: Point,
  shiftKey: boolean,
): VectorTextData {
  const next = cloneVectorText(start);
  if (mode === 'move') {
    next.x = start.x + (to.x - from.x);
    next.y = start.y + (to.y - from.y);
    return next;
  }
  const rot = start.rotation || 0;
  if (mode === 'rotate') {
    const center = quadCenter(vectorTextQuad(start));
    const startAngle = Math.atan2(from.y - center.y, from.x - center.x);
    let delta = Math.atan2(to.y - center.y, to.x - center.x) - startAngle;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    if (shiftKey) {
      const step = Math.PI / 12;
      delta = Math.round(delta / step) * step;
    }
    const rel = rotateVec(start.x - center.x, start.y - center.y, delta);
    next.x = center.x + rel.x;
    next.y = center.y + rel.y;
    next.rotation = rot + delta;
    return next;
  }

  const b = localTextBounds(start);
  const localCorners: Point[] = [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ];
  const baseQuad = vectorTextQuad(start);
  const h = clamp(Math.round(handle), 0, 7);
  if (h < 4) {
    const dragL = localCorners[h];
    const anchorL = localCorners[(h + 2) % 4];
    const anchorW = baseQuad[(h + 2) % 4];
    const d = rotateVec(to.x - anchorW.x, to.y - anchorW.y, -rot);
    let sx: number;
    let sy: number;
    if (shiftKey) {
      const vx = start.scaleX * (dragL.x - anchorL.x);
      const vy = start.scaleY * (dragL.y - anchorL.y);
      const vv = vx * vx + vy * vy;
      const factor = vv > 1e-6 ? (d.x * vx + d.y * vy) / vv : 1;
      sx = clampScale(start.scaleX * factor);
      sy = clampScale(start.scaleY * factor);
    } else {
      const dx = dragL.x - anchorL.x;
      const dy = dragL.y - anchorL.y;
      sx = Math.abs(dx) > 1e-6 ? clampScale(d.x / dx) : start.scaleX;
      sy = Math.abs(dy) > 1e-6 ? clampScale(d.y / dy) : start.scaleY;
    }
    const anchorVec = rotateVec(sx * anchorL.x, sy * anchorL.y, rot);
    next.x = anchorW.x - anchorVec.x;
    next.y = anchorW.y - anchorVec.y;
    next.scaleX = sx;
    next.scaleY = sy;
    next.rotation = rot;
    return next;
  }

  // Edge grips: 4 = top, 5 = right, 6 = bottom, 7 = left.
  const e = h - 4;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  let axis: 'x' | 'y';
  let anchorL: Point;
  let dragLocal: number;
  let anchorLocal: number;
  if (e === 0 || e === 2) {
    axis = 'y';
    anchorL = { x: cx, y: e === 0 ? b.y + b.h : b.y };
    anchorLocal = anchorL.y;
    dragLocal = e === 0 ? b.y : b.y + b.h;
  } else {
    axis = 'x';
    anchorL = { x: e === 1 ? b.x : b.x + b.w, y: cy };
    anchorLocal = anchorL.x;
    dragLocal = e === 1 ? b.x + b.w : b.x;
  }
  const anchorW = localToWorld(start, anchorL.x, anchorL.y);
  const d = rotateVec(to.x - anchorW.x, to.y - anchorW.y, -rot);
  const denom = dragLocal - anchorLocal;
  const sx = axis === 'x' ? (Math.abs(denom) > 1e-6 ? clampScale(d.x / denom) : start.scaleX) : start.scaleX;
  const sy = axis === 'y' ? (Math.abs(denom) > 1e-6 ? clampScale(d.y / denom) : start.scaleY) : start.scaleY;
  const anchorVec = rotateVec(sx * anchorL.x, sy * anchorL.y, rot);
  next.x = anchorW.x - anchorVec.x;
  next.y = anchorW.y - anchorVec.y;
  next.scaleX = sx;
  next.scaleY = sy;
  next.rotation = rot;
  return next;
}
