import {
  BLEND_MODES,
  DEFAULT_BACKGROUND,
  DEFAULT_LIQUIFY_SETTINGS,
  DEFAULT_SHAPE_SETTINGS,
  DEFAULT_TOUCH_SETTINGS,
  clamp,
  cloneCanvas,
  colorToCss,
  hexToRgb,
  rgbToHex,
} from './types';
import type {
  BackgroundSettings,
  BlendMode,
  BlurSettings,
  BrushSettings,
  BucketSettings,
  ColorValue,
  DocInfo,
  FilterId,
  FilterParams,
  TouchGestureSettings,
  EraserSettings,
  EyedropperSettings,
  FrameInfo,
  GradientSettings,
  HoldPickIndicator,
  LayerInfo,
  LiquifyMode,
  LiquifySettings,
  LayerKind,
  LayerTrackInfo,
  MixerSettings,
  NewProjectOptions,
  OnionSettings,
  PlaybackState,
  PlayMode,
  Point,
  ProjectFileData,
  ProjectFrameData,
  ProjectLayerData,
  ProjectLayerTimelineData,
  ProjectLayerTrackData,
  ProjectTrackKeyframeData,
  LegacyProjectFileData,
  Rect,
  SelectionMode,
  SelectionTransformMode,
  TimelineStyle,
  ShapeSettings,
  SmudgeSettings,
  SymmetryMode,
  TextOptions,
  TimelapseStats,
  VectorTextData,
  ViewInfo,
  WorkspaceMode,
} from './types';
import { makeCanvas, uid } from './types';
import {
  brushFromPreset,
  drawStamp,
  effectiveFlow,
  effectiveRadius,
  stampWithSymmetry,
  styleFromBrush,
  styleFromEraser,
  symmetryPoint,
  symmetryTransforms,
  type StampStyle,
  type SymmetryTransform,
} from './brushes';
import { applyFilter, blurRgba } from './filters';
import {
  TimelapseRecorder,
  TL_FPS,
  TL_MAX_SIDE,
  TL_MAX_FRAMES,
  TL_MEMORY_BUDGET,
  type TLFrame,
  type TLSeedFrame,
} from './timelapse';
import {
  blobToDataUrl,
  canvasToBlob,
  dataUrlToBlob,
  decodeBlob,
  downloadBlob,
  evenSize,
  exportGif,
  exportVideo,
  fitSize,
  safeFilename,
} from './exporters';
import { buildDemoArtwork } from './demo';
import { renderVectorText } from './textRender';
import {
  applyVectorTextDrag,
  cloneVectorText,
  hitTestVectorTextHandle,
  pointInVectorText,
  sanitizeVectorText,
  textLayerName,
  vectorTextHandleGeometry,
  vectorTextQuad,
} from './vectorText';
import {
  mixPremultipliedPixel,
  mixStraightInto,
  mixerGrain,
  mixerLoadRetention,
  mixerPickupRate,
  resolveMixer,
} from './colorMix';

/** Reusable scratch pixels for the per-pixel wet-mixing loops (double precision
 * avoids colour drift when hundreds of reservoir dabs accumulate). */
const MIX_PIXEL_OUT = new Float64Array(4);
const MIX_STRAIGHT_OUT = new Float64Array(3);
const COV_LUT_SIZE = 1024;
const MIX_ONE_255 = 1 / 255;

/** Deterministic 256x256 grain table: one array lookup replaces several hashes per pixel. */
let MIX_GRAIN_LUT: Float32Array | null = null;
function getMixGrainLut(): Float32Array {
  if (!MIX_GRAIN_LUT) {
    const lut = new Float32Array(256 * 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) lut[x | (y << 8)] = mixerGrain(x * 0.71 + 0.37, y * 0.53 + 0.19, 1);
    }
    MIX_GRAIN_LUT = lut;
  }
  return MIX_GRAIN_LUT;
}

/** Mixer working canvases are read/written every dab, so request CPU-backed storage. */
function cloneCanvasFrequent(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  return c;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function toByte(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0;
}

export type ToolId =
  | 'brush'
  | 'eraser'
  | 'smudge'
  | 'blur'
  | 'liquify'
  | 'bucket'
  | 'gradient'
  | 'shape'
  | 'text'
  | 'eyedropper'
  | 'select'
  | 'hand'
  | 'zoom';

export type StudioMode = 'illustrate' | 'animate';
export type ToastTone = 'info' | 'success' | 'error';

export interface BusyState {
  label: string;
  progress: number;
}

export interface EngineCallbacks {
  onDoc?: (info: DocInfo) => void;
  onView?: (view: ViewInfo) => void;
  onTimelapse?: (stats: TimelapseStats) => void;
  onPlayback?: (state: PlaybackState) => void;
  onPickedColor?: (color: ColorValue) => void;
  /** Live colour currently carried by a wet mixing brush (null when the stroke ends). */
  onMixColor?: (color: ColorValue | null) => void;
  /** Cursor indicator for Quick Eyedropper (charging progress while holding, then picked flash). */
  onHoldPick?: (state: HoldPickIndicator | null) => void;
  onRequestText?: (pos: Point) => void;
  /** Open the text editor for an existing vector text layer (double-click / Edit text). */
  onEditText?: (layerId: string) => void;
  /** Ask the host UI to switch tools (for example after placing vector text). */
  onToolChange?: (tool: ToolId) => void;
  onToast?: (message: string, tone?: ToastTone) => void;
  onBusy?: (busy: BusyState | null) => void;
  /** Fired after timelapse changes (capture, undo, redo) so a journal can be persisted. */
  onTimelapseUpdated?: () => void;
  /** Alt+Ctrl drag resizes the active brush from the canvas. */
  onResizeBrush?: (size: number, tool: 'brush' | 'eraser' | 'smudge' | 'blur') => void;
}

interface InternalLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  locked: boolean;
  alphaLock: boolean;
  clipping: boolean;
  canvas: HTMLCanvasElement;
  /** 'folder' entries are group containers; omitted/'layer' are raster layers. */
  kind?: LayerKind;
  /** Immediate parent folder id (absent/null at root). */
  parentId?: string | null;
  /** Folder expanded state in the layer list. */
  collapsed?: boolean;
  /** Editable vector text source; present while kind === 'text'. */
  vectorText?: VectorTextData;
}

interface LayerTreeNode {
  layer: InternalLayer;
  children: LayerTreeNode[];
}

interface InternalFrame {
  id: string;
  layers: InternalLayer[];
  activeLayerId: string;
}

interface IllustrateSnapshot {
  kind: 'illustrate';
  frame: InternalFrame;
  background?: BackgroundSettings;
}

interface AnimateSnapshot {
  kind: 'animate';
  timelineStyle: TimelineStyle;
  frames: InternalFrame[];
  activeFrameId: string;
  background?: BackgroundSettings;
  /** Layer-keyframe timeline state (present when timelineStyle === 'layers'). */
  layerTracks?: InternalLayerTrack[];
  layerFrameCount?: number;
  activeTrackId?: string;
  activeColumn?: number;
}

/** One keyframe of a layer row. It owns its own layer drawing. */
interface TrackKeyframe {
  id: string;
  /** Zero-based frame column. */
  frame: number;
  layer: InternalLayer;
}

/**
 * One layer row of the layer-keyframe timeline. Layer-level presentation
 * (visibility, opacity, blend, lock, clip) applies to the whole row; each
 * keyframe owns an independent canvas. `keyframes` is sorted by frame and
 * always contains a keyframe at frame 0.
 */
interface InternalLayerTrack {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  locked: boolean;
  alphaLock: boolean;
  clipping: boolean;
  keyframes: TrackKeyframe[];
}

type DocSnapshot = IllustrateSnapshot | AnimateSnapshot;

interface HistoryEntry {
  label: string;
  state: DocSnapshot;
  bytes: number;
  /** Timelapse capture token for this action (null if no capture was created). */
  token: string | null;
  seq: number;
}

interface HistoryState {
  undo: HistoryEntry[];
  redo: HistoryEntry[];
  undoBytes: number;
  redoBytes: number;
}

interface PendingInteraction {
  label: string;
  prev: DocSnapshot;
  dirty: boolean;
}

interface GestureBase {
  pointerId: number;
}

type StrokeTool = 'brush' | 'eraser';

interface StrokeGesture extends GestureBase {
  kind: 'stroke';
  tool: StrokeTool;
  prev: DocSnapshot;
  frame: InternalFrame;
  layer: InternalLayer;
  original: HTMLCanvasElement;
  working: HTMLCanvasElement;
  color: ColorValue;
  baseSize: number;
  opacity: number;
  flow: number;
  spacing: number;
  jitter: number;
  style: StampStyle;
  blend: BlendMode;
  pressureSize: boolean;
  pressureOpacity: boolean;
  erase: boolean;
  alphaLock: boolean;
  stabilizer: number;
  // runtime
  raw: Point;
  smooth: Point;
  smoothPrev: Point;
  pressure: number;
  targetPressure: number;
  carry: number;
  stampIndex: number;
  changed: boolean;
  dirty: boolean;
  /** Pen strokes whose pointerdown had no pressure yet defer the first dab until real pressure arrives. */
  pendingStart?: boolean;
  /** Present when this brush uses the wet paint-mixing reservoir. */
  mixer?: MixerStrokeState;
}

interface ReservoirPaint {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface MixerStrokeState {
  settings: MixerSettings;
  /** Carried paint: straight sRGB colour (0â€“1) and amount (0â€“1). */
  carriedR: number;
  carriedG: number;
  carriedB: number;
  carriedA: number;
  lastX: number;
  lastY: number;
  hasLast: boolean;
  prevReservoir: ReservoirPaint | null;
  emittedMix: boolean;
  lastMixEmit: number;
}

interface SmudgeGesture extends GestureBase {
  kind: 'smudge';
  prev: DocSnapshot;
  frame: InternalFrame;
  layer: InternalLayer;
  original: HTMLCanvasElement;
  working: HTMLCanvasElement;
  last: Point;
  carry: number;
  carried: ColorValue;
  size: number;
  strength: number;
  changed: boolean;
}

interface LiquifyGesture extends GestureBase {
  kind: 'liquify';
  prev: DocSnapshot;
  frame: InternalFrame;
  layer: InternalLayer;
  original: HTMLCanvasElement;
  working: HTMLCanvasElement;
  /** Pixels of the untouched original drawing; every dab resamples this once, avoiding cumulative blur. */
  origData: ImageData;
  /** Per-output-pixel sample coordinate into the original image (accumulated warp field). */
  mapX: Float32Array;
  mapY: Float32Array;
  last: Point;
  carry: number;
  size: number;
  strength: number;
  mode: LiquifyMode;
  changed: boolean;
}

interface BlurGesture extends GestureBase {
  kind: 'blur';
  prev: DocSnapshot;
  frame: InternalFrame;
  layer: InternalLayer;
  original: HTMLCanvasElement;
  working: HTMLCanvasElement;
  /** Pre-blurred copy of the layer at the start of this stroke (reused by every dab). */
  blurSource: HTMLCanvasElement;
  /** Reusable crop/mask canvas for one dab footprint. */
  scratch: HTMLCanvasElement;
  /** Low-resolution alpha map for skipping empty regions and no-op strokes. */
  proxyAlphas: Uint8Array | null;
  proxyW: number;
  proxyH: number;
  last: Point;
  carry: number;
  size: number;
  strength: number;
  changed: boolean;
}

interface ShapeGesture extends GestureBase {
  kind: 'shape';
  prev: DocSnapshot;
  frame: InternalFrame;
  layer: InternalLayer;
  original: HTMLCanvasElement;
  working: HTMLCanvasElement;
  start: Point;
  end: Point;
  shift: boolean;
  changed: boolean;
}

interface GradientGesture extends GestureBase {
  kind: 'gradient';
  prev: DocSnapshot;
  frame: InternalFrame;
  layer: InternalLayer;
  original: HTMLCanvasElement;
  working: HTMLCanvasElement;
  start: Point;
  end: Point;
  shift: boolean;
  changed: boolean;
}

interface SelectNewGesture extends GestureBase {
  kind: 'select-new';
  /** Rectangle drag start, or the first point of a freehand lasso. */
  start: Point;
  lasso: boolean;
  points: Point[];
  /** Selection to restore if this new selection gesture is cancelled. */
  previous: SelectionSnapshot | null;
}

interface SelectionTransformBase {
  prev: DocSnapshot;
  previousSel: SelectionSnapshot;
  frame: InternalFrame;
  layer: InternalLayer;
  original: HTMLCanvasElement;
  working: HTMLCanvasElement;
  floatCanvas: HTMLCanvasElement;
  /** Selection bounding box (clamped to the document) when the transform began. */
  baseRect: Rect;
  /** Unclamped selection bounding rect when the transform began. */
  baseSel: Rect;
  /** Oriented selection frame corners [TL, TR, BR, BL] in document space when the transform began. */
  baseQuad: Point[];
  /** Full selection outline for lasso / already-transformed selections; null for a plain rectangle. */
  basePoints: Point[] | null;
  /** Freehand or polygon selection mask cropped to baseRect; null for a plain rectangle. */
  baseMask: HTMLCanvasElement | null;
  plainRect: boolean;
}

interface TextTransformGesture extends GestureBase {
  kind: 'text-transform';
  prev: DocSnapshot;
  frame: InternalFrame;
  layer: InternalLayer;
  original: VectorTextData;
  originalCanvas: HTMLCanvasElement;
  working: HTMLCanvasElement;
  startData: VectorTextData;
  mode: 'move' | 'scale' | 'rotate';
  handle: number;
  start: Point;
  moved: boolean;
}

interface SelectTransformGesture extends GestureBase, SelectionTransformBase {
  kind: 'select-transform';
  mode: 'move' | 'scale' | 'rotate' | 'perspective';
  /** Corner (0-3) or edge (4-7) handle index; -1 for move/rotate. */
  handle: number;
  start: Point;
  startAngle: number;
  center: Point;
  moved: boolean;
  /** Current oriented selection frame (TL, TR, BR, BL). */
  quad: Point[];
  /** Current document-space affine delta for move/scale/rotate. */
  affine: Affine | null;
  /** Current document-space homography for perspective corner drags. */
  homography: number[] | null;
}

/** Restorable selection state, including freehand outline, transform frame and raster mask. */
interface SelectionSnapshot {
  rect: Rect | null;
  points: Point[] | null;
  quad: Point[] | null;
  path: Path2D | null;
  mask: Uint8Array | null;
  maskCanvas: HTMLCanvasElement | null;
  inverted: boolean;
}

interface PanGesture extends GestureBase {
  kind: 'pan';
  lastX: number;
  lastY: number;
}

interface EyedropGesture extends GestureBase {
  kind: 'eyedrop';
}

interface RotateGesture extends GestureBase {
  kind: 'rotate';
  lastAngle: number;
}

interface ZoomDragGesture extends GestureBase {
  kind: 'zoom-drag';
  lastY: number;
}

interface ResizeBrushGesture extends GestureBase {
  kind: 'resize-brush';
  startX: number;
  startSize: number;
  tool: 'brush' | 'eraser' | 'smudge' | 'blur';
}

type Gesture =
  | StrokeGesture
  | SmudgeGesture
  | LiquifyGesture
  | BlurGesture
  | ShapeGesture
  | GradientGesture
  | TextTransformGesture
  | SelectNewGesture
  | SelectTransformGesture
  | PanGesture
  | EyedropGesture
  | RotateGesture
  | ZoomDragGesture
  | ResizeBrushGesture;

/** One active touch contact on the canvas. */
interface TouchTrack {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  maxDist: number;
}

/** Two-finger navigation transform tracked between pointer events. */
interface TouchNav {
  idA: number;
  idB: number;
  startMidX: number;
  startMidY: number;
  startDist: number;
  startAngle: number;
  lastMidX: number;
  lastMidY: number;
  lastDist: number;
  lastAngle: number;
  active: boolean;
}

/** Multi-touch bookkeeping for one continuous set of fingers on the canvas. */
interface TouchSession {
  points: Map<number, TouchTrack>;
  maxCount: number;
  maxMove: number;
  startedAt: number;
  multiStartedAt: number | null;
  nav: TouchNav | null;
  moved: boolean;
  hadLongPress: boolean;
  longPressCandidate: boolean;
  longPressActive: boolean;
  primaryId: number | null;
  canceled: boolean;
  suppressTap: boolean;
}

type ProjectFileAny = ProjectFileData | LegacyProjectFileData

const FILTER_LABELS: Record<FilterId, string> = {
  blur: 'Blur',
  sharpen: 'Sharpen',
  light: 'Brightness & contrast',
  color: 'Hue & saturation',
  posterize: 'Posterize',
  invert: 'Invert',
  grayscale: 'Grayscale',
  sepia: 'Sepia',
};

const MAX_UNDO = 40;
const MAX_HISTORY_BYTES = 220 * 1024 * 1024;
const MAX_REDO = 25;
const MAX_LAYER_FRAMES = 600;
const MAX_LAYER_TRACKS = 64;
const MAX_TRACK_KEYFRAMES = 1000;

const DEFAULT_ONION: OnionSettings = {
  enabled: true,
  count: 1,
  opacity: 0.35,
  showPast: true,
  showFuture: true,
  pastColor: '#ff5d7a',
  futureColor: '#39dcc8',
};

function normRect(a: Point, b: Point): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

function rectFromSel(sel: Rect, W: number, H: number): Rect {
  const x = clamp(Math.floor(sel.x), 0, W);
  const y = clamp(Math.floor(sel.y), 0, H);
  const x2 = clamp(Math.ceil(sel.x + sel.w), 0, W);
  const y2 = clamp(Math.ceil(sel.y + sel.h), 0, H);
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
}

function pointInRect(p: Point, r: Rect): boolean {
  return p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;
}

function buildPolygonPath(points: Point[]): Path2D {
  const path = new Path2D();
  if (!points.length) return path;
  path.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) path.lineTo(points[i].x, points[i].y);
  path.closePath();
  return path;
}

/* ---------------- Selection transform geometry helpers ---------------- */

type Affine = [number, number, number, number, number, number];

function cloneQuad(q: Point[]): Point[] {
  return q.map((p) => ({ x: p.x, y: p.y }));
}

function quadFromRect(r: Rect): Point[] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
}

function quadCenter(q: Point[]): Point {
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

function distPoints(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function quadChanged(a: Point[], b: Point[]): boolean {
  for (let i = 0; i < 4; i++) {
    if (Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y) > 0.02) return true;
  }
  return false;
}

/** True when all four corners form a non-degenerate convex quad in consistent winding. */
function quadIsConvex(q: Point[]): boolean {
  if (q.length !== 4) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-4) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  const area = Math.abs(
    q.reduce((sum, p, i) => {
      const n = q[(i + 1) % 4];
      return sum + p.x * n.y - n.x * p.y;
    }, 0),
  );
  return area > 4;
}

function applyAffine(m: Affine, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

/**
 * Affine map fixing `origin` whose linear part sends basis (u, v) to (u2, v2).
 * Canvas-style matrix [a, b, c, d, e, f]: x' = a*x + c*y + e, y' = b*x + d*y + f.
 */
function affineFromOriginBasis(origin: Point, u: Point, v: Point, u2: Point, v2: Point): Affine {
  const det = u.x * v.y - u.y * v.x;
  if (Math.abs(det) < 1e-9) return [1, 0, 0, 1, 0, 0];
  const m00 = (u2.x * v.y - v2.x * u.y) / det;
  const m01 = (-u2.x * v.x + v2.x * u.x) / det;
  const m10 = (u2.y * v.y - v2.y * u.y) / det;
  const m11 = (-u2.y * v.x + v2.y * u.x) / det;
  const e = origin.x - (m00 * origin.x + m01 * origin.y);
  const f = origin.y - (m10 * origin.x + m11 * origin.y);
  return [m00, m10, m01, m11, e, f];
}

function rotationAffine(center: Point, angle: number): Affine {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [cos, sin, -sin, cos, center.x - cos * center.x + sin * center.y, center.y - sin * center.x - cos * center.y];
}

/** Solve an n x n linear system with partial pivoting. */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    }
    if (Math.abs(m[piv][col]) < 1e-10) return null;
    if (piv !== col) {
      const tmp = m[col];
      m[col] = m[piv];
      m[piv] = tmp;
    }
    const dv = m[col][col];
    for (let c = col; c <= n; c++) m[col][c] /= dv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row) => row[n]);
}

/** Projective homography (row-major 3x3, h8 = 1) mapping four source points to four destination points. */
function solveHomography(src: Point[], dst: Point[]): number[] | null {
  if (src.length !== 4 || dst.length !== 4) return null;
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = src[i].x;
    const y = src[i].y;
    const X = dst[i].x;
    const Y = dst[i].y;
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(Y);
  }
  const h = solveLinearSystem(A, b);
  if (!h || h.some((v) => !Number.isFinite(v))) return null;
  return [...h, 1];
}

function applyHomography(h: number[], p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  if (Math.abs(w) < 1e-9) return { x: p.x, y: p.y };
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
}

/** Even-odd / ray-cast hit test for a freehand lasso outline. */
function pointInPolygon(points: Point[], p: Point): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-9) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export class StudioEngine {
  callbacks: EngineCallbacks = {};

  width = 1280;
  height = 800;
  title = 'Untitled';
  /** Illustration workspace layers (independent from the animation timeline). */
  illustrationFrame: InternalFrame | null = null;
  /** Animation timeline frames. Each frame owns its own separate layer stack. */
  frames: InternalFrame[] = [];
  activeFrameId = '';
  animationInitialized = false;
  /** Animation timeline presentation: frame strip (`frames`) or separated layer tracks (`layers`). */
  timelineStyle: TimelineStyle = 'frames';
  /** Layer rows for the layer-keyframe timeline, bottom -> top. Empty in frame-strip mode. */
  layerTracks: InternalLayerTrack[] = [];
  /** Number of frame columns in the layer-keyframe timeline. */
  layerFrameCount = 1;
  /** Selected layer row in the layer-keyframe timeline. */
  activeTrackId = '';
  /** Playhead / selected frame column in the layer-keyframe timeline. */
  activeColumn = 0;
  fps = 12;
  playMode: PlayMode = 'loop';
  onion: OnionSettings = { ...DEFAULT_ONION };
  mode: StudioMode = 'illustrate';

  /** Separate undo/redo stacks for the Illustration and Animation workspaces. */
  hist: Record<StudioMode, HistoryState> = {
    illustrate: { undo: [], redo: [], undoBytes: 0, redoBytes: 0 },
    animate: { undo: [], redo: [], undoBytes: 0, redoBytes: 0 },
  };
  pendingInteraction: PendingInteraction | null = null;
  private captureSeq = 0;

  selection: Rect | null = null;
  /** Freehand lasso outline, when the active selection is not a rectangle. */
  private selectionPoints: Point[] | null = null;
  /** Oriented selection frame [TL, TR, BR, BL] after rotation/scale/perspective; null for an axis-aligned rect. */
  private selectionQuad: Point[] | null = null;
  private selectionPath: Path2D | null = null;
  /** Rasterised selection mask (1 = selected) used by per-pixel tools. */
  private selectionMask: Uint8Array | null = null;
  /** Alpha mask cropped to the selection bounding box, used for floating moves. */
  private selectionMaskCanvas: HTMLCanvasElement | null = null;
  /** True when the active selection was produced by Invert Selection (even-odd outline). */
  private selectionInverted = false;
  /** Pending transform session: drags preview freely until Done commits one undo step, Cancel restores. */
  private transformSession: {
    baseline: DocSnapshot;
    layer: InternalLayer;
    originalCanvas: HTMLCanvasElement;
    previousSel: SelectionSnapshot;
    dirty: boolean;
  } | null = null;
  /** Last text-piece press, used to detect double-click / double-tap edits. */
  private lastTextTap: { time: number; layerId: string; x: number; y: number } | null = null;
  clipboard: { canvas: HTMLCanvasElement } | null = null;
  /** Boolean "any symmetry enabled" flag kept in sync with the mode for existing callers. */
  symmetry = false;
  symmetryMode: SymmetryMode = 'off';
  symmetryCount = 6;

  activeTool: ToolId = 'brush';
  brush: BrushSettings = brushFromPreset('ink');
  eraser: EraserSettings = {
    size: 36,
    opacity: 1,
    flow: 0.9,
    hardness: 0.75,
    spacing: 0.07,
    stabilizer: 0.2,
    pressureSize: true,
    pressureOpacity: false,
  };
  smudge: SmudgeSettings = { size: 42, strength: 0.65 };
  blur: BlurSettings = { size: 46, strength: 0.65 };
  liquify: LiquifySettings = { ...DEFAULT_LIQUIFY_SETTINGS };
  selectMode: SelectionMode = 'rect';
  transformMode: SelectionTransformMode = 'free';
  bucket: BucketSettings = { tolerance: 18, contiguous: true };
  gradient: GradientSettings = { type: 'linear', mode: 'primary-secondary', reverse: false, opacity: 1 };
  shape: ShapeSettings = { ...DEFAULT_SHAPE_SETTINGS };
  eyedropper: EyedropperSettings = { composite: true };
  /** Document canvas background (separate from the layer stack). */
  background: BackgroundSettings = { ...DEFAULT_BACKGROUND };
  primary: ColorValue = { r: 20, g: 24, b: 38, a: 1 };
  secondary: ColorValue = { r: 255, g: 107, b: 74, a: 1 };
  /** Touchscreen navigation & shortcut preferences. */
  touchSettings: TouchGestureSettings = { ...DEFAULT_TOUCH_SETTINGS };

  timelapse: TimelapseRecorder;

  private viewCanvas: HTMLCanvasElement | null = null;
  private viewCtx: CanvasRenderingContext2D | null = null;
  private container: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private attached = false;

  private view = { scale: 1, tx: 0, ty: 0, rot: 0 };
  private viewInitialized = false;

  private docVersion = 0;
  private antsStart = 0;
  private rafHandle = 0;
  private antsHandle = 0;
  private renderQueued = false;

  private compCanvas: HTMLCanvasElement | null = null;
  private groupCanvas: HTMLCanvasElement | null = null;
  private groupCtx: CanvasRenderingContext2D | null = null;
  /** Reusable folder render targets indexed by nesting depth (folder-aware path only). */
  private folderBaseScratch: HTMLCanvasElement[] = [];
  private folderClipScratch: HTMLCanvasElement[] = [];
  private clipScratch: HTMLCanvasElement[] = [];
  private strokeCanvas: HTMLCanvasElement | null = null;
  private strokeCtx: CanvasRenderingContext2D | null = null;
  private captureCanvas: HTMLCanvasElement | null = null;
  /** Paint left in the mixing brush between strokes when Auto clean is off. */
  private mixerReservoir: ReservoirPaint | null = null;
  /** Radial brush-falloff lookup table shared by pickup and deposit loops. */
  private mixCovLut = new Float32Array(COV_LUT_SIZE + 1);
  private mixCovHardness = -1;
  private mixCovTip = '';
  /**
   * Per-dab direct-mapped cache of opaque colour-mix results. Flat digital
   * fills and repeated paint regions reuse the same destination colour across
   * many pixels, so a (destination colour, carried colour, coverage bucket)
   * key avoids most OKLab/OKLCh conversions during a wet stroke.
   */
  private mixCacheK1 = new Int32Array(16384);
  private mixCacheK2 = new Int32Array(16384);
  private mixCacheRgb = new Int32Array(16384);
  private mixCacheGen = new Int32Array(16384);
  private mixCacheStamp = 0;
  /** Live filter preview drawn in place of the active layer until applied/cancelled. */
  private filterPreview: {
    layerId: string;
    source: HTMLCanvasElement;
    result: HTMLCanvasElement;
    filter: FilterId;
    params: FilterParams;
  } | null = null;

  private layerThumbCache = new WeakMap<HTMLCanvasElement, string>();
  private frameThumbCache = new Map<string, { sig: string; url: string }>();
  private canvasIds = new WeakMap<HTMLCanvasElement, number>();
  private nextCanvasId = 1;

  private ghostKey = '';
  private ghostPast: { canvas: HTMLCanvasElement; alpha: number }[] = [];
  private ghostFuture: { canvas: HTMLCanvasElement; alpha: number }[] = [];

  private checkerPattern: CanvasPattern | null = null;
  private gesture: Gesture | null = null;
  private touchSession: TouchSession | null = null;
  private touchLongPressTimer = 0;
  /** Hold-to-pick timer for pen and mouse contacts (touch uses the touch session flags). */
  private pointerHoldTimer = 0;
  private pointerHold: { pointerId: number; clientX: number; clientY: number; startX: number; startY: number } | null = null;
  /** Quick Eyedropper cursor indicator state (charging hold / picked flash). */
  private holdIndicatorPhase: 'charging' | 'picked' | null = null;
  private holdVisualSource: 'touch' | 'pointer' | null = null;
  private holdPickKey = 0;
  private holdPickedTimer = 0;
  private activePenPointers = new Set<number>();
  private spaceDown = false;
  /** Held gesture keys: Z = zoom-drag, R = rotate-drag. */
  private heldKey: 'zoom' | 'rotate' | null = null;
  private layerCounter = 1;
  private bootstrapped = false;
  private busyCancelFlag = false;
  private busyDepth = 0;
  private busyLabel = 'WorkingÃ¢â‚¬Â¦';

  private playback = {
    playing: false,
    order: [] as number[],
    pos: 0,
    cycleStart: 0,
    elapsed: 0,
    lastTs: 0,
    raf: 0,
    frameIndex: null as number | null,
  };

  constructor() {
    this.timelapse = new TimelapseRecorder(
      (canvas) => this.encodeTimelapseCanvas(canvas),
      () => {
        this.callbacks.onTimelapse?.(this.timelapse.getStats());
        this.callbacks.onTimelapseUpdated?.();
      },
    );
    this.initBlankDoc('Untitled', 1280, 800, 'white', false);
  }

  /* ================================================================ */
  /*  Lifecycle & attachment                                          */
  /* ================================================================ */

  attach(canvas: HTMLCanvasElement, container: HTMLElement) {
    if (this.attached) this.detach();
    this.viewCanvas = canvas;
    this.viewCtx = canvas.getContext('2d', { alpha: true });
    this.container = container;
    this.attached = true;
    this.viewInitialized = false;
    this.makeChecker();
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.attached) return;
      if (!this.viewInitialized) this.fitView();
      else this.requestRender();
    });
    this.resizeObserver.observe(container);
    this.fitView();
    this.updateCursor();
    this.requestRender();
    this.emitDoc();
    this.callbacks.onView?.(this.getViewInfo());
    this.callbacks.onTimelapse?.(this.timelapse.getStats());
  }

  detach() {
    const canvas = this.viewCanvas;
    if (canvas) {
      canvas.removeEventListener('pointerdown', this.onPointerDown);
      canvas.removeEventListener('pointermove', this.onPointerMove);
      canvas.removeEventListener('pointerup', this.onPointerUp);
      canvas.removeEventListener('pointercancel', this.onPointerCancel);
      canvas.removeEventListener('pointerleave', this.onPointerLeave);
      canvas.removeEventListener('wheel', this.onWheel);
      canvas.removeEventListener('contextmenu', this.onContextMenu);
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.clearTimeout(this.antsHandle);
    window.clearTimeout(this.touchLongPressTimer);
    this.touchLongPressTimer = 0;
    window.clearTimeout(this.pointerHoldTimer);
    this.pointerHoldTimer = 0;
    this.pointerHold = null;
    window.clearTimeout(this.holdPickedTimer);
    this.holdPickedTimer = 0;
    this.holdIndicatorPhase = null;
    this.holdVisualSource = null;
    this.callbacks.onHoldPick?.(null);
    this.touchSession = null;
    this.activePenPointers.clear();
    this.gesture = null;
    window.cancelAnimationFrame(this.rafHandle);
    this.attached = false;
    this.viewCanvas = null;
    this.viewCtx = null;
    this.container = null;
  }

  async bootstrapDemo() {
    if (this.bootstrapped) return;
    this.bootstrapped = true;
    try {
      await this.loadDemo();
    } catch (err) {
      console.error(err);
      this.callbacks.onToast?.('Could not build the demo artwork. Starting with a blank canvas.', 'error');
      this.callbacks.onBusy?.(null);
    }
  }

  private makeChecker() {
    const c = makeCanvas(24, 24);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fbfcfe';
    ctx.fillRect(0, 0, 24, 24);
    ctx.fillStyle = '#e3e8ef';
    ctx.fillRect(0, 0, 12, 12);
    ctx.fillRect(12, 12, 12, 12);
    this.checkerPattern = this.viewCtx?.createPattern(c, 'repeat') ?? null;
  }

  /* ================================================================ */
  /*  Document basics                                                 */
  /* ================================================================ */

  private normalizeBackground(input: Partial<BackgroundSettings> | null | undefined, fallback: BackgroundSettings = this.background): BackgroundSettings {
    const mode = input?.mode === 'white' || input?.mode === 'transparent' || input?.mode === 'color' ? input.mode : fallback.mode;
    const raw = typeof input?.color === 'string' ? input.color.trim() : '';
    const color = /^#[0-9a-fA-F]{6}$/.test(raw) ? raw.toLowerCase() : fallback.color;
    return { mode, color };
  }

  private backgroundFromNewProject(background: NewProjectOptions['background'], customColor?: string): BackgroundSettings {
    if (background === 'transparent') return { mode: 'transparent', color: '#f7f3ea' };
    if (background === 'paper') return { mode: 'color', color: '#f7f3ea' };
    if (background === 'color') return this.normalizeBackground({ mode: 'color', color: customColor }, { mode: 'color', color: '#f7f3ea' });
    return { mode: 'white', color: '#f7f3ea' };
  }

  /** CSS colour painted behind every layer, or null for a transparent canvas. */
  private backgroundFillCss(): string | null {
    if (this.background.mode === 'white') return '#ffffff';
    if (this.background.mode === 'color') return this.background.color;
    return null;
  }

  /** Change the document background without touching any layer pixels. */
  setBackground(patch: Partial<BackgroundSettings>) {
    this.closePendingBeforeAction();
    const next = this.normalizeBackground({ ...this.background, ...patch }, this.background);
    if (next.mode === this.background.mode && next.color === this.background.color) return;
    const prev = this.snapshot();
    this.background = next;
    this.frameThumbCache.clear();
    this.pushHistory('Change background', prev, 0);
  }

  private initBlankDoc(title: string, w: number, h: number, background: NewProjectOptions['background'], emit = true, customColor?: string) {
    this.width = Math.round(clamp(w, 16, 4096));
    this.height = Math.round(clamp(h, 16, 4096));
    this.title = title || 'Untitled';
    this.fps = 12;
    this.playMode = 'loop';
    this.onion = { ...DEFAULT_ONION };
    this.background = this.backgroundFromNewProject(background, customColor);
    this.clearSelectionState();
    this.transformSession = null;
    this.lastTextTap = null;
    this.clipboard = null;
    this.resetSymmetryState();
    this.filterPreview = null;
    this.resetHist('illustrate');
    this.resetHist('animate');
    this.pendingInteraction = null;
    this.gesture = null;
    this.captureSeq = 0;
    this.stopPlaybackInternal();
    this.layerCounter = 1;
    // The background is now a document property, so the first real layer stays empty.
    const layer = this.createBlankLayer('Layer 1');
    const frame: InternalFrame = { id: uid('fr'), layers: [layer], activeLayerId: layer.id };
    // The illustration starts as its own layer stack. The animation timeline is
    // created separately the first time Animate mode is entered.
    this.illustrationFrame = frame;
    this.frames = [];
    this.activeFrameId = '';
    this.animationInitialized = false;
    this.timelineStyle = 'frames';
    this.layerTracks = [];
    this.layerFrameCount = 1;
    this.activeTrackId = '';
    this.activeColumn = 0;
    this.frameThumbCache.clear();
    this.docVersion++;
    this.invalidateScratch();
    if (emit) {
      this.emitDoc();
      this.requestRender();
    }
  }

  private resetHist(mode: StudioMode) {
    this.hist[mode] = { undo: [], redo: [], undoBytes: 0, redoBytes: 0 };
  }

  private copyFrameMeta(frame: InternalFrame): InternalFrame {
    return { ...frame, layers: frame.layers.map((l) => ({ ...l })) };
  }

  /** Deep copy of a frame: new frame/layer ids and newly allocated canvases (or shared if requested). */
  private cloneFrameDeep(frame: InternalFrame, shareCanvases = false): InternalFrame {
    const idMap = new Map<string, string>();
    const layers: InternalLayer[] = frame.layers.map((l) => {
      const nid = uid('ly');
      idMap.set(l.id, nid);
      return {
        ...l,
        id: nid,
        locked: false,
        canvas: this.isFolder(l) ? makeCanvas(1, 1) : shareCanvases ? l.canvas : cloneCanvas(l.canvas),
        ...(l.vectorText ? { vectorText: cloneVectorText(l.vectorText) } : {}),
      };
    });
    frame.layers.forEach((l, i) => {
      layers[i].parentId = l.parentId ? idMap.get(l.parentId) ?? null : null;
    });
    const fallbackActive = ([...layers].reverse().find((l) => !this.isFolder(l)) ?? layers[layers.length - 1])?.id ?? '';
    return {
      id: uid('fr'),
      layers,
      activeLayerId: idMap.get(frame.activeLayerId) ?? fallbackActive,
    };
  }

  private createBlankAnimationFrame(_background?: NewProjectOptions['background']): InternalFrame {
    // Background is shared by the whole document, not baked into each frame.
    const layer = this.createBlankLayer(`Layer ${++this.layerCounter}`);
    return { id: uid('fr'), layers: [layer], activeLayerId: layer.id };
  }

  /**
   * Give the animation timeline its own layer stacks. Called the first time an
   * illustration is switched to Animate mode: frame 1 starts as a copy of the
   * current illustration, but from then on Illustration and Animation edit
   * completely separate layers.
   */
  private initializeAnimationWorkspace(blank: boolean, background?: NewProjectOptions['background']) {
    if (this.animationInitialized || !this.illustrationFrame) return;
    const frame = blank ? this.createBlankAnimationFrame(background) : this.cloneFrameDeep(this.illustrationFrame);
    this.frames = [frame];
    this.activeFrameId = frame.id;
    this.animationInitialized = true;
    this.resetHist('animate');
  }

  /* ================================================================ */
  /*  Layer-keyframe timeline helpers                                 */
  /* ================================================================ */

  /** True while editing the Animation workspace with the separated layer timeline. */
  private inLayerTimeline(): boolean {
    return this.mode === 'animate' && this.animationInitialized && this.timelineStyle === 'layers';
  }

  private getAnimationFrameCount(): number {
    if (!this.animationInitialized) return 1;
    if (this.timelineStyle === 'layers') return clamp(this.layerFrameCount, 1, MAX_LAYER_FRAMES);
    return this.frames.length;
  }

  private copyTrack(track: InternalLayerTrack): InternalLayerTrack {
    return {
      ...track,
      keyframes: track.keyframes.map((k) => ({ id: k.id, frame: k.frame, layer: { ...k.layer } })),
    };
  }

  /** Copy layer-level presentation from the row onto one of its keyframe layers. */
  private syncTrackLayer(track: InternalLayerTrack, kf: TrackKeyframe) {
    const l = kf.layer;
    l.id = track.id;
    l.name = track.name;
    l.visible = track.visible;
    l.opacity = track.opacity;
    l.blendMode = track.blendMode;
    l.locked = track.locked;
    l.alphaLock = track.alphaLock;
    l.clipping = track.clipping;
  }

  private syncWholeTrack(track: InternalLayerTrack) {
    track.keyframes.sort((a, b) => a.frame - b.frame);
    for (const kf of track.keyframes) this.syncTrackLayer(track, kf);
  }

  private makeTrackKeyframe(track: InternalLayerTrack, frame: number, canvas?: HTMLCanvasElement): TrackKeyframe {
    const layer = this.createBlankLayer(track.name);
    layer.id = track.id;
    layer.visible = track.visible;
    layer.opacity = track.opacity;
    layer.blendMode = track.blendMode;
    layer.locked = track.locked;
    layer.alphaLock = track.alphaLock;
    layer.clipping = track.clipping;
    if (canvas) layer.canvas = canvas;
    return { id: uid('kf'), frame, layer };
  }

  /** Latest keyframe at or before `column` (held frames reuse it). */
  private resolveTrackKeyframe(track: InternalLayerTrack, column: number): TrackKeyframe | null {
    let found: TrackKeyframe | null = null;
    for (const kf of track.keyframes) {
      if (kf.frame <= column) found = kf;
      else break;
    }
    return found ?? track.keyframes[0] ?? null;
  }

  /** Composite of keyframe drawings visible at a frame column, bottom -> top. */
  private resolveColumnLayers(column: number): InternalLayer[] {
    const layers: InternalLayer[] = [];
    for (const track of this.layerTracks) {
      const kf = this.resolveTrackKeyframe(track, column);
      if (!kf) continue;
      this.syncTrackLayer(track, kf);
      layers.push(kf.layer);
    }
    return layers;
  }

  /**
   * Frame-like view of a column in the layer-keyframe timeline. The returned
   * layers are the real keyframe layer objects (held cells point to the
   * keyframe that owns them), so painting on a held frame edits its keyframe
   * and inserting a keyframe first gives a frame its own independent drawing.
   */
  private getColumnFrame(column: number): InternalFrame {
    const col = clamp(Math.round(column), 0, Math.max(0, this.layerFrameCount - 1));
    return { id: `col_${col + 1}`, layers: this.resolveColumnLayers(col), activeLayerId: this.activeTrackId };
  }

  private getActiveTrack(): InternalLayerTrack | null {
    return (
      this.layerTracks.find((t) => t.id === this.activeTrackId) ??
      this.layerTracks[this.layerTracks.length - 1] ??
      null
    );
  }

  private getFrameForExport(index: number): InternalFrame {
    if (this.timelineStyle === 'layers' && this.animationInitialized) return this.getColumnFrame(index);
    return this.frames[index] ?? this.getActiveFrame();
  }

  private animateSnapshot(): AnimateSnapshot {
    const background = { ...this.background };
    if (this.timelineStyle === 'layers') {
      return {
        kind: 'animate',
        timelineStyle: 'layers',
        frames: [],
        activeFrameId: this.activeFrameId,
        background,
        layerTracks: this.layerTracks.map((t) => this.copyTrack(t)),
        layerFrameCount: this.layerFrameCount,
        activeTrackId: this.activeTrackId,
        activeColumn: this.activeColumn,
      };
    }
    return {
      kind: 'animate',
      timelineStyle: 'frames',
      frames: this.frames.map((f) => this.copyFrameMeta(f)),
      activeFrameId: this.activeFrameId,
      background,
    };
  }

  private restoreAnimateSnapshot(snap: AnimateSnapshot) {
    if (snap.timelineStyle === 'layers') {
      this.timelineStyle = 'layers';
      this.layerTracks = (snap.layerTracks ?? []).map((t) => this.copyTrack(t));
      this.layerFrameCount = clamp(snap.layerFrameCount ?? 1, 1, MAX_LAYER_FRAMES);
      this.frames = [];
      this.activeFrameId = '';
      this.activeColumn = clamp(snap.activeColumn ?? 0, 0, Math.max(0, this.layerFrameCount - 1));
      this.activeTrackId = this.layerTracks.some((t) => t.id === snap.activeTrackId)
        ? (snap.activeTrackId as string)
        : (this.layerTracks[this.layerTracks.length - 1]?.id ?? '');
      return;
    }
    this.timelineStyle = 'frames';
    this.layerTracks = [];
    this.layerFrameCount = 1;
    this.activeTrackId = '';
    this.activeColumn = 0;
    this.frames = snap.frames.map((f) => this.copyFrameMeta(f));
    this.activeFrameId = snap.frames.some((f) => f.id === snap.activeFrameId) ? snap.activeFrameId : (this.frames[0]?.id ?? '');
  }

  /**
   * Convert the frame-strip animation into separated layer rows. Layers are
   * matched across frames by name (duplicate names are disambiguated by order);
   * every layer drawing becomes the keyframe of its row and column. Missing
   * layers in a frame become blank keyframes so the composite is preserved.
   */
  private enterLayerTimelineFromFrames() {
    const srcFrames = this.frames.slice(0, MAX_LAYER_FRAMES);
    if (!srcFrames.length) return;
    const activeIdx = this.getActiveFrameIndex();
    const activeLayerId = this.getActiveFrame().activeLayerId;

    type Entry = { track: InternalLayerTrack; present: Map<number, TrackKeyframe> };
    const byKey = new Map<string, Entry>();
    const entries: Entry[] = [];
    const origin = new Map<string, string>();

    srcFrames.forEach((frame, c) => {
      const occ = new Map<string, number>();
      for (const layer of frame.layers) {
        // Layer tracks have no folder rows; folders flatten into their child layers.
        if (this.isFolder(layer)) continue;
        const baseName = (layer.name || 'Layer').trim().slice(0, 44) || 'Layer';
        const n = occ.get(baseName) ?? 0;
        occ.set(baseName, n + 1);
        const key = `${baseName}#${n}`;
        let entry = byKey.get(key);
        if (!entry) {
          const track: InternalLayerTrack = {
            id: uid('trk'),
            name: baseName,
            visible: layer.visible,
            opacity: layer.opacity,
            blendMode: layer.blendMode,
            locked: layer.locked,
            alphaLock: layer.alphaLock,
            clipping: layer.clipping,
            keyframes: [],
          };
          entry = { track, present: new Map() };
          byKey.set(key, entry);
          entries.push(entry);
        }
        const track = entry.track;
        const kf: TrackKeyframe = {
          id: uid('kf'),
          frame: c,
          layer: {
            ...layer,
            id: track.id,
            name: track.name,
            ...(layer.vectorText ? { vectorText: cloneVectorText(layer.vectorText) } : {}),
          },
        };
        entry.present.set(c, kf);
        origin.set(`${c}:${layer.id}`, track.id);
      }
    });

    const tracks = entries.map((entry) => {
      const track = entry.track;
      track.keyframes = [];
      for (let c = 0; c < srcFrames.length; c++) {
        const kf = entry.present.get(c);
        if (kf) track.keyframes.push(kf);
        else if (c === 0 || entry.present.has(c - 1)) track.keyframes.push(this.makeTrackKeyframe(track, c));
      }
      this.syncWholeTrack(track);
      return track;
    });
    if (!tracks.length) return;

    this.timelineStyle = 'layers';
    this.frames = [];
    this.activeFrameId = '';
    this.layerTracks = tracks;
    this.layerFrameCount = Math.max(1, srcFrames.length);
    this.activeColumn = clamp(activeIdx, 0, this.layerFrameCount - 1);
    this.activeTrackId =
      origin.get(`${activeIdx}:${activeLayerId}`) ?? tracks[tracks.length - 1]?.id ?? tracks[0].id;
    this.frameThumbCache.clear();
  }

  /**
   * Convert the layer-keyframe timeline back into a frame strip. Every column
   * is materialised as a frame with one independent layer per row (its
   * resolved keyframe drawing); canvases are shared copy-on-write until edited.
   */
  private exitLayersToFrames() {
    if (!this.layerTracks.length) return;
    const n = clamp(this.layerFrameCount, 1, MAX_LAYER_FRAMES);
    const activeTrackIndex = Math.max(
      0,
      this.layerTracks.findIndex((t) => t.id === this.activeTrackId),
    );
    const frames: InternalFrame[] = [];
    for (let c = 0; c < n; c++) {
      const layers: InternalLayer[] = this.layerTracks.map((track) => {
        const kf = this.resolveTrackKeyframe(track, c);
        const text = kf && this.isTextLayer(kf.layer) ? cloneVectorText(kf.layer.vectorText) : undefined;
        return {
          id: uid('ly'),
          name: track.name,
          visible: track.visible,
          opacity: track.opacity,
          blendMode: track.blendMode,
          locked: track.locked,
          alphaLock: track.alphaLock,
          clipping: track.clipping,
          canvas: kf ? kf.layer.canvas : makeCanvas(this.width, this.height),
          kind: (text ? 'text' : 'layer') as LayerKind,
          parentId: null,
          collapsed: false,
          ...(text ? { vectorText: text } : {}),
        };
      });
      if (!layers.length) {
        layers.push(this.createBlankLayer('Layer 1'));
      }
      const activeIndex = clamp(activeTrackIndex, 0, layers.length - 1);
      frames.push({ id: uid('fr'), layers, activeLayerId: layers[activeIndex].id });
    }
    this.timelineStyle = 'frames';
    this.layerTracks = [];
    this.layerFrameCount = 1;
    this.activeTrackId = '';
    this.frames = frames;
    this.activeFrameId = frames[clamp(this.activeColumn, 0, frames.length - 1)].id;
    this.activeColumn = 0;
    this.frameThumbCache.clear();
  }

  /** Switch between the frame-strip timeline and the separated layer timeline (undoable). */
  setTimelineStyle(style: TimelineStyle) {
    if (this.mode !== 'animate' || !this.animationInitialized) return;
    if (style === this.timelineStyle) return;
    if (this.gesture) return;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    if (style === 'layers' && !this.frames.length) return;
    if (style === 'frames' && !this.layerTracks.length) return;
    const prev = this.snapshot();
    if (style === 'layers') this.enterLayerTimelineFromFrames();
    else this.exitLayersToFrames();
    this.clearSelectionState();
    this.ghostKey = '';
    this.pushHistory(style === 'layers' ? 'Switch to layer tracks' : 'Switch to frame strip', prev, 0);
  }

  private createBlankLayer(name: string): InternalLayer {
    return {
      id: uid('ly'),
      name,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      locked: false,
      alphaLock: false,
      clipping: false,
      canvas: makeCanvas(this.width, this.height),
      kind: 'layer',
      parentId: null,
      collapsed: false,
    };
  }

  private createFolderLayer(name: string, parentId: string | null = null): InternalLayer {
    // Folders never own pixels; a tiny transparent canvas keeps shared metadata
    // code safe without allocating a full document-sized texture per folder.
    return {
      id: uid('ly'),
      name,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      locked: false,
      alphaLock: false,
      clipping: false,
      canvas: makeCanvas(1, 1),
      kind: 'folder',
      parentId,
      collapsed: false,
    };
  }

  private isFolder(layer: InternalLayer): boolean {
    return layer.kind === 'folder';
  }

  /** True when a layer owns editable vector text (source of truth; canvas is its render cache). */
  private isTextLayer(layer: InternalLayer): layer is InternalLayer & { vectorText: VectorTextData } {
    return layer.kind === 'text' && !!layer.vectorText;
  }

  /** Render vector text at full document resolution into a fresh cache canvas. */
  private renderVectorTextCanvas(data: VectorTextData): HTMLCanvasElement {
    const canvas = makeCanvas(this.width, this.height);
    const ctx = canvas.getContext('2d')!;
    renderVectorText(ctx, data);
    return canvas;
  }

  /** Replace a text layer's source and refresh its compositor/thumbnail cache. */
  private setVectorTextLayer(layer: InternalLayer, data: VectorTextData) {
    layer.kind = 'text';
    layer.vectorText = data;
    layer.canvas = this.renderVectorTextCanvas(data);
  }

  /** Convert editor options into persistent vector text data (default identity transform). */
  private vectorTextFromOptions(opts: TextOptions): VectorTextData {
    const base: VectorTextData = {
      x: Number.isFinite(opts.x) ? opts.x : this.width / 2,
      y: Number.isFinite(opts.y) ? opts.y : this.height / 2,
      text: opts.text.slice(0, 1200),
      fontFamily: opts.fontFamily || 'Manrope',
      fontSize: clamp(Number(opts.fontSize) || 72, 4, 600),
      bold: !!opts.bold,
      italic: !!opts.italic,
      color: opts.color ?? this.primary,
      align: opts.align ?? 'left',
      outline: !!opts.outline,
      strokeColor: opts.strokeColor ?? this.secondary,
      strokeWidth: Number.isFinite(Number(opts.strokeWidth)) ? Number(opts.strokeWidth) : Math.max(1.5, (opts.fontSize || 72) * 0.06),
      vertical: !!opts.vertical,
      letterSpacing: Number(opts.letterSpacing) || 0,
      lineSpacing: Number(opts.lineSpacing) || 1,
      background: opts.background ?? null,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    };
    return sanitizeVectorText(base) ?? base;
  }

  /** Notify that a vector text layer must be rasterized before a pixel tool can touch it. */
  private blockTextLayerForPixels(layer: InternalLayer, action = 'paint on it'): boolean {
    if (!this.isTextLayer(layer)) return false;
    this.callbacks.onToast?.(
      `"${layer.name}" is a vector text layer. Rasterize it in the Layer panel to ${action}.`,
      'info',
    );
    return true;
  }

  /** Toast helper for drawing tools invoked while a folder row is selected. */
  private toastFolderSelected() {
    const frame = this.getActiveFrame();
    const active = frame.layers.find((l) => l.id === frame.activeLayerId);
    if (active && this.isFolder(active)) {
      this.callbacks.onToast?.(`"${active.name}" is a folder. Select a layer inside it to draw or edit pixels.`, 'info');
    }
  }

  private frameHasFolders(frame: InternalFrame): boolean {
    return frame.layers.some((l) => l.kind === 'folder' || !!l.parentId);
  }

  /**
   * Build a folder tree from the flat bottom->top layer list. Valid documents
   * keep each folder's descendants contiguous in preorder; this builder is
   * tolerant of damaged project files and breaks cycles/unreachable nodes by
   * promoting them back to the root.
   */
  private buildLayerTree(frame: InternalFrame): { roots: LayerTreeNode[]; nodes: Map<string, LayerTreeNode> } {
    const nodes = new Map<string, LayerTreeNode>();
    for (const l of frame.layers) nodes.set(l.id, { layer: l, children: [] });
    const roots: LayerTreeNode[] = [];
    for (const l of frame.layers) {
      const node = nodes.get(l.id)!;
      const parent = l.parentId ? nodes.get(l.parentId) : undefined;
      if (parent && parent !== node && parent.layer.kind === 'folder') {
        parent.children.push(node);
      } else {
        if (l.parentId) l.parentId = null;
        roots.push(node);
      }
    }
    const visited = new Set<string>();
    const visit = (n: LayerTreeNode) => {
      if (visited.has(n.layer.id)) return;
      visited.add(n.layer.id);
      for (const c of n.children) visit(c);
    };
    for (const r of roots) visit(r);
    if (visited.size < nodes.size) {
      for (const l of frame.layers) {
        if (visited.has(l.id)) continue;
        const node = nodes.get(l.id)!;
        node.children = [];
        l.parentId = null;
        roots.push(node);
        visit(node);
      }
    }
    return { roots, nodes };
  }

  private flattenLayerTree(roots: LayerTreeNode[]): InternalLayer[] {
    const out: InternalLayer[] = [];
    const walk = (n: LayerTreeNode) => {
      out.push(n.layer);
      for (const c of n.children) walk(c);
    };
    for (const r of roots) walk(r);
    return out;
  }

  private countTreeDescendants(node: LayerTreeNode): number {
    let count = 0;
    for (const c of node.children) count += 1 + this.countTreeDescendants(c);
    return count;
  }

  private siblingNodes(tree: { roots: LayerTreeNode[]; nodes: Map<string, LayerTreeNode> }, layer: InternalLayer): LayerTreeNode[] {
    const parent = layer.parentId ? tree.nodes.get(layer.parentId) : undefined;
    return parent ? parent.children : tree.roots;
  }

  private nodeIsDescendant(tree: { nodes: Map<string, LayerTreeNode> }, id: string, ancestorId: string): boolean {
    let cur = tree.nodes.get(id);
    let guard = 0;
    while (cur && cur.layer.parentId && guard++ < 64) {
      if (cur.layer.parentId === ancestorId) return true;
      cur = tree.nodes.get(cur.layer.parentId);
    }
    return false;
  }

  /** Flat index just after the last descendant of `layer` in the preorder list. */
  private subtreeEndIndex(frame: InternalFrame, tree: { nodes: Map<string, LayerTreeNode> }, layer: InternalLayer): number {
    const start = frame.layers.indexOf(layer);
    let end = start;
    while (end + 1 < frame.layers.length && this.nodeIsDescendant(tree, frame.layers[end + 1].id, layer.id)) end++;
    return end;
  }

  /** Deep-clone a node and its folder descendants with fresh ids. Layer canvases stay copy-on-write. */
  private cloneLayerSubtree(node: LayerTreeNode, parentId: string | null, renameRoot: boolean, lockedOverride = false): InternalLayer[] {
    const src = node.layer;
    const folder = this.isFolder(src);
    const copy: InternalLayer = {
      ...src,
      id: uid('ly'),
      name: renameRoot ? `${src.name} copy`.slice(0, 48) : src.name,
      parentId,
      locked: lockedOverride ? false : src.locked,
      canvas: folder ? makeCanvas(1, 1) : src.canvas,
      ...(src.vectorText ? { vectorText: cloneVectorText(src.vectorText) } : {}),
    };
    const out: InternalLayer[] = [copy];
    for (const child of node.children) out.push(...this.cloneLayerSubtree(child, copy.id, false, lockedOverride));
    return out;
  }

  private layerDisplayDepth(frame: InternalFrame, layer: InternalLayer): number {
    let depth = 0;
    let parentId = layer.parentId;
    const seen = new Set<string>();
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = frame.layers.find((l) => l.id === parentId);
      if (!parent) break;
      depth++;
      parentId = parent.parentId;
    }
    return depth;
  }

  private fillLayer(layer: InternalLayer, css: string) {
    const ctx = layer.canvas.getContext('2d')!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
  }

  private invalidateScratch() {
    this.compCanvas = null;
    this.groupCanvas = null;
    this.groupCtx = null;
    this.strokeCanvas = null;
    this.strokeCtx = null;
    this.captureCanvas = null;
    this.ghostKey = '';
    this.ghostPast = [];
    this.ghostFuture = [];
  }

  private ensureComp() {
    if (!this.compCanvas || this.compCanvas.width !== this.width || this.compCanvas.height !== this.height) {
      this.compCanvas = makeCanvas(this.width, this.height);
    }
    return this.compCanvas;
  }

  private ensureGroup() {
    if (!this.groupCanvas || this.groupCanvas.width !== this.width || this.groupCanvas.height !== this.height) {
      this.groupCanvas = makeCanvas(this.width, this.height);
      this.groupCtx = this.groupCanvas.getContext('2d')!;
    }
    return { canvas: this.groupCanvas, ctx: this.groupCtx! };
  }

  private ensureStroke() {
    if (!this.strokeCanvas || this.strokeCanvas.width !== this.width || this.strokeCanvas.height !== this.height) {
      this.strokeCanvas = makeCanvas(this.width, this.height);
      this.strokeCtx = this.strokeCanvas.getContext('2d')!;
    }
    return { canvas: this.strokeCanvas, ctx: this.strokeCtx! };
  }

  getActiveFrame(): InternalFrame {
    if (this.mode === 'illustrate') return this.illustrationFrame ?? this.frames[0];
    if (this.inLayerTimeline()) return this.getColumnFrame(this.activeColumn);
    return this.frames.find((f) => f.id === this.activeFrameId) ?? this.frames[0] ?? this.illustrationFrame!;
  }

  getActiveFrameIndex(): number {
    if (this.mode === 'illustrate' || !this.animationInitialized) return 0;
    if (this.inLayerTimeline()) return clamp(this.activeColumn, 0, Math.max(0, this.layerFrameCount - 1));
    const i = this.frames.findIndex((f) => f.id === this.activeFrameId);
    return i < 0 ? 0 : i;
  }

  getActiveLayer(frame = this.getActiveFrame()): InternalLayer | null {
    const exact = frame.layers.find((l) => l.id === frame.activeLayerId);
    if (exact) return this.isFolder(exact) ? null : exact;
    for (let i = frame.layers.length - 1; i >= 0; i--) {
      if (!this.isFolder(frame.layers[i])) return frame.layers[i];
    }
    return null;
  }

  private curHist(): HistoryState {
    return this.hist[this.mode];
  }

  private snapshot(): DocSnapshot {
    if (this.mode === 'illustrate') {
      return { kind: 'illustrate', frame: this.copyFrameMeta(this.illustrationFrame!), background: { ...this.background } };
    }
    return this.animateSnapshot();
  }

  private restore(snap: DocSnapshot) {
    if (snap.background) this.background = { ...this.background, ...snap.background };
    this.frameThumbCache.clear();
    if (snap.kind === 'illustrate') {
      this.illustrationFrame = this.copyFrameMeta(snap.frame);
      return;
    }
    this.restoreAnimateSnapshot(snap);
  }

  private layerBytes() {
    return this.width * this.height * 4;
  }

  private pushHistory(label: string, prev: DocSnapshot, bytes = 0) {
    const h = this.curHist();
    const token = uid('cap');
    const seq = ++this.captureSeq;
    // A new action clears the redo branch; captures belonging to that branch are
    // discarded permanently so undo/redo always matches the visible timeline.
    for (const r of h.redo) this.timelapse.dropToken(r.token);
    h.redo = [];
    h.redoBytes = 0;
    h.undo.push({ label, state: prev, bytes, token, seq });
    h.undoBytes += bytes;
    while (
      h.undo.length > MAX_UNDO ||
      (!this.pendingInteraction && h.undoBytes > MAX_HISTORY_BYTES && h.undo.length > 1)
    ) {
      const dropped = h.undo.shift();
      if (dropped) h.undoBytes -= dropped.bytes;
    }
    if (h.undoBytes < 0) h.undoBytes = 0;
    this.docVersion++;
    this.ghostKey = '';
    this.emitDoc();
    this.enqueueTimelapse(label, token, seq);
    this.requestRender();
  }

  private closePendingBeforeAction() {
    if (this.pendingInteraction) this.endInteraction();
  }

  beginInteraction(label: string) {
    if (this.pendingInteraction) return;
    this.pendingInteraction = { label, prev: this.snapshot(), dirty: false };
  }

  endInteraction() {
    const p = this.pendingInteraction;
    if (!p) return;
    this.pendingInteraction = null;
    if (p.dirty) this.pushHistory(p.label, p.prev, 0);
  }

  canUndo() {
    return this.curHist().undo.length > 0;
  }

  canRedo() {
    return this.curHist().redo.length > 0;
  }

  undo() {
    if (this.gesture) return;
    if (this.transformSession) this.finishTransformSession(false);
    this.closePendingBeforeAction();
    this.filterPreview = null;
    const h = this.curHist();
    const entry = h.undo.pop();
    if (!entry) return;
    this.stopPlaybackInternal();
    h.undoBytes -= entry.bytes;
    const cur = this.snapshot();
    this.restore(entry.state);
    h.redo.push({ label: entry.label, state: cur, bytes: entry.bytes, token: entry.token, seq: entry.seq });
    h.redoBytes += entry.bytes;
    while (h.redo.length > MAX_REDO || h.redoBytes > MAX_HISTORY_BYTES) {
      const dropped = h.redo.shift();
      if (dropped) {
        h.redoBytes -= dropped.bytes;
        this.timelapse.dropToken(dropped.token);
      }
    }
    if (h.undoBytes < 0) h.undoBytes = 0;
    if (h.redoBytes < 0) h.redoBytes = 0;
    this.clearSelectionState();
    this.docVersion++;
    this.ghostKey = '';
    // The timelapse journal follows history: undoing removes this action's capture.
    this.timelapse.undoToken(entry.token);
    this.emitDoc();
    this.requestRender();
  }

  redo() {
    if (this.gesture) return;
    if (this.transformSession) this.finishTransformSession(false);
    this.closePendingBeforeAction();
    this.filterPreview = null;
    const h = this.curHist();
    const entry = h.redo.pop();
    if (!entry) return;
    this.stopPlaybackInternal();
    h.redoBytes -= entry.bytes;
    const cur = this.snapshot();
    this.restore(entry.state);
    h.undo.push({ label: entry.label, state: cur, bytes: entry.bytes, token: entry.token, seq: entry.seq });
    h.undoBytes += entry.bytes;
    while (h.undo.length > MAX_UNDO || h.undoBytes > MAX_HISTORY_BYTES) {
      const dropped = h.undo.shift();
      if (dropped) h.undoBytes -= dropped.bytes;
    }
    if (h.undoBytes < 0) h.undoBytes = 0;
    if (h.redoBytes < 0) h.redoBytes = 0;
    this.clearSelectionState();
    this.docVersion++;
    this.ghostKey = '';
    // Redo restores the capture at its original point in the timeline.
    this.timelapse.redoToken(entry.token);
    this.emitDoc();
    this.requestRender();
  }

  private getFrameThumbSig(frame: InternalFrame): string {
    return (
      `bg:${this.background.mode}:${this.background.color}|` +
      frame.layers
        .map(
          (l) =>
            `${l.kind === 'folder' ? 'F' : 'L'}:${l.parentId ?? ''}:${this.canvasId(l.canvas)}:${l.visible ? 1 : 0}:${l.opacity.toFixed(3)}:${l.blendMode}:${l.clipping ? 1 : 0}`,
        )
        .join('|')
    );
  }

  private canvasId(c: HTMLCanvasElement): number {
    let id = this.canvasIds.get(c);
    if (id === undefined) {
      id = this.nextCanvasId++;
      this.canvasIds.set(c, id);
    }
    return id;
  }

  private layerThumb(layer: InternalLayer): string {
    const cached = this.layerThumbCache.get(layer.canvas);
    if (cached) return cached;
    const c = makeCanvas(96, 96);
    const ctx = c.getContext('2d')!;
    const scale = Math.min(88 / this.width, 88 / this.height);
    const w = this.width * scale;
    const h = this.height * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(layer.canvas, (96 - w) / 2, (96 - h) / 2, w, h);
    const url = c.toDataURL('image/png');
    this.layerThumbCache.set(layer.canvas, url);
    return url;
  }

  private frameThumb(frame: InternalFrame): string {
    const sig = this.getFrameThumbSig(frame);
    const cached = this.frameThumbCache.get(frame.id);
    if (cached && cached.sig === sig) return cached.url;
    const c = makeCanvas(160, 100);
    const ctx = c.getContext('2d')!;
    const scale = Math.min(160 / this.width, 100 / this.height);
    const w = this.width * scale;
    const h = this.height * scale;
    const tmp = makeCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    const tctx = tmp.getContext('2d')!;
    this.renderFrameTo(frame, tctx, { fit: tmp.width, fitHeight: tmp.height });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tmp, (160 - tmp.width) / 2, (100 - tmp.height) / 2);
    const url = c.toDataURL('image/png');
    this.frameThumbCache.set(frame.id, { sig, url });
    if (this.frameThumbCache.size > 120) {
      const oldest = this.frameThumbCache.keys().next().value;
      if (oldest) this.frameThumbCache.delete(oldest);
    }
    return url;
  }

  getDocInfo(): DocInfo {
    const frame = this.getActiveFrame();
    const h = this.curHist();
    const animLayerTimeline = this.animationInitialized && this.timelineStyle === 'layers';
    const inAnimLayers = this.inLayerTimeline();
    const layerColumns = clamp(this.layerFrameCount, 1, MAX_LAYER_FRAMES);
    const playColumn = clamp(this.activeColumn, 0, Math.max(0, layerColumns - 1));

    let framesInfo: FrameInfo[];
    if (animLayerTimeline) {
      // Frame-strip thumbnails are not used in layer mode; keep lightweight
      // column entries so counters and playback pills still know the length.
      framesInfo = Array.from({ length: layerColumns }, (_, i) => ({
        id: `col_${i + 1}`,
        thumbnail: '',
        layerCount: this.layerTracks.length,
      }));
    } else {
      const timeline = this.animationInitialized ? this.frames : [frame];
      framesInfo = timeline.map((f) => ({
        id: f.id,
        thumbnail: this.frameThumb(f),
        layerCount: f.layers.length,
      }));
    }

    // Layer list top -> bottom: folders come first, followed by their children
    // indented by depth while the folder is expanded.
    const tree = this.buildLayerTree(frame);
    const displayOrder: { node: LayerTreeNode; depth: number }[] = [];
    const walkDisplay = (nodes: LayerTreeNode[], depth: number) => {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const node = nodes[i];
        displayOrder.push({ node, depth });
        if (this.isFolder(node.layer) && !node.layer.collapsed) walkDisplay(node.children, depth + 1);
      }
    };
    walkDisplay(tree.roots, 0);
    const layersInfo: LayerInfo[] = displayOrder.map(({ node, depth }) => {
      const l = node.layer;
      const folder = this.isFolder(l);
      const textLayer = this.isTextLayer(l);
      return {
        id: l.id,
        name: l.name,
        visible: l.visible,
        opacity: l.opacity,
        blendMode: l.blendMode,
        locked: l.locked,
        alphaLock: l.alphaLock,
        clipping: l.clipping,
        thumbnail: folder ? '' : this.layerThumb(l),
        kind: folder ? 'folder' : textLayer ? 'text' : 'layer',
        parentId: l.parentId ?? null,
        depth,
        collapsed: folder ? l.collapsed !== false : false,
        childCount: folder ? node.children.length : 0,
        descendantCount: folder ? this.countTreeDescendants(node) : 0,
        ...(textLayer ? { text: cloneVectorText(l.vectorText) } : {}),
      };
    });

    // Layer rows, top-most first for the timeline UI (Flash-style row order).
    const layerTracks: LayerTrackInfo[] = inAnimLayers
      ? this.layerTracks
          .slice()
          .reverse()
          .map((t) => {
            const kf = this.resolveTrackKeyframe(t, playColumn) ?? t.keyframes[0];
            return {
              id: t.id,
              name: t.name,
              visible: t.visible,
              opacity: t.opacity,
              blendMode: t.blendMode,
              locked: t.locked,
              alphaLock: t.alphaLock,
              clipping: t.clipping,
              thumbnail: kf ? this.layerThumb(kf.layer) : '',
              keyframes: (() => {
                const sorted = t.keyframes.slice().sort((a, b) => a.frame - b.frame);
                return sorted.map((k, i) => ({
                  id: k.id,
                  frame: k.frame,
                  duration: Math.max(1, (i + 1 < sorted.length ? sorted[i + 1].frame : layerColumns) - k.frame),
                }));
              })(),
            };
          })
      : [];

    const activeTrack = inAnimLayers ? this.getActiveTrack() : null;
    return {
      id: inAnimLayers ? `col_${playColumn + 1}` : frame.id,
      name: this.title,
      width: this.width,
      height: this.height,
      background: { ...this.background },
      frames: framesInfo,
      activeFrameIndex: inAnimLayers ? playColumn : this.animationInitialized ? this.getActiveFrameIndex() : 0,
      timelineStyle: this.timelineStyle,
      layerFrameCount: animLayerTimeline ? layerColumns : this.frames.length || 1,
      activeColumn: inAnimLayers ? playColumn : 0,
      activeTrackId: inAnimLayers ? (activeTrack?.id ?? null) : null,
      layerTracks,
      activeLayerId: inAnimLayers ? (activeTrack?.id ?? null) : frame.activeLayerId,
      layers: layersInfo,
      fps: this.fps,
      playMode: this.playMode,
      onion: { ...this.onion },
      animationInitialized: this.animationInitialized,
      workspace: this.mode,
      canUndo: h.undo.length > 0,
      canRedo: h.redo.length > 0,
      undoLabel: h.undo.length ? h.undo[h.undo.length - 1].label : null,
      redoLabel: h.redo.length ? h.redo[h.redo.length - 1].label : null,
      selectionActive: !!this.selection,
      transformActive: !!this.transformSession,
      symmetry: this.symmetry,
      symmetryMode: this.symmetryMode,
      symmetryCount: this.symmetryCount,
      undoCount: h.undo.length,
      historyMb: (h.undoBytes + h.redoBytes) / (1024 * 1024),
    };
  }

  private emitDoc() {
    if (!this.illustrationFrame) return;
    this.callbacks.onDoc?.(this.getDocInfo());
  }

  /* ================================================================ */
  /*  Rendering                                                       */
  /* ================================================================ */

  requestRender() {
    if (!this.attached) return;
    if (this.renderQueued) return;
    this.renderQueued = true;
    this.rafHandle = requestAnimationFrame(() => {
      this.renderQueued = false;
      this.renderNow();
    });
  }

  private renderNow() {
    const canvas = this.viewCanvas;
    const ctx = this.viewCtx;
    const container = this.container;
    if (!canvas || !ctx || !container) return;
    const cw = Math.max(1, container.clientWidth);
    const ch = Math.max(1, container.clientHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.round(cw * dpr);
    const bh = Math.round(ch * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    // Flush an in-progress brush stroke preview before compositing.
    const g = this.gesture;
    if (g && g.kind === 'stroke' && g.dirty) this.flushStrokePreview(g);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, bw, bh);
    ctx.imageSmoothingEnabled = true;

    const s = this.view.scale * dpr;
    const cos = Math.cos(this.view.rot);
    const sin = Math.sin(this.view.rot);
    const tx = this.view.tx * dpr;
    const ty = this.view.ty * dpr;
    const applyDoc = () => ctx.setTransform(cos * s, sin * s, -sin * s, cos * s, tx, ty);
    const docToPx = (x: number, y: number) => ({
      x: (cos * x - sin * y) * s + tx,
      y: (sin * x + cos * y) * s + ty,
    });

    applyDoc();

    // checkerboard inside the document bounds shows transparency
    if (this.checkerPattern) {
      ctx.save();
      ctx.fillStyle = this.checkerPattern;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    const displayFrame = this.getDisplayFrame();
    const comp = this.ensureComp();
    const compCtx = comp.getContext('2d')!;
    const showOnion =
      this.mode === 'animate' && this.onion.enabled && !this.playback.playing && this.getAnimationFrameCount() > 1;

    if (showOnion) {
      // Paint the document background, then the tinted ghosts, then the active
      // frame's layers without a background. Previously the active frame was
      // composited with its opaque background first and drawn over the ghosts,
      // which hid onion skins completely on white/paper/custom backgrounds.
      this.renderFrameTo(displayFrame, compCtx, { noBackground: true });
      const bg = this.backgroundFillCss();
      if (bg) {
        ctx.save();
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
      }
      this.ensureGhostCache();
      // Ghosts sit above the document background and behind the active frame so
      // transparent cels reveal tinted past/future frames like tracing paper,
      // while opaque strokes on the current frame stay clean.
      for (const gh of [...this.ghostPast, ...this.ghostFuture]) {
        ctx.save();
        ctx.globalAlpha = gh.alpha;
        ctx.drawImage(gh.canvas, 0, 0);
        ctx.restore();
      }
    } else {
      this.renderFrameTo(displayFrame, compCtx);
    }

    ctx.save();
    ctx.imageSmoothingEnabled = this.view.scale < 2.5;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(comp, 0, 0);
    ctx.restore();

    // document edge
    ctx.save();
    ctx.strokeStyle = 'rgba(15,23,42,0.24)';
    ctx.lineWidth = 1 / s;
    ctx.strokeRect(0, 0, this.width, this.height);
    ctx.restore();

    // symmetry ruler guide: mirrors and radial spokes follow the active mode
    if (this.symmetry && this.symmetryMode !== 'off') {
      const W = this.width;
      const H = this.height;
      const cx = W / 2;
      const cy = H / 2;
      const R = Math.hypot(W, H) / 2 + 20 / s;
      const dash = 7 / (this.view.scale * dpr);
      ctx.save();
      // Keep guides inside the document plus the same small margin as the old axis guide.
      ctx.beginPath();
      ctx.rect(-16 / s, -16 / s, W + 32 / s, H + 32 / s);
      ctx.clip();
      ctx.strokeStyle = 'rgba(47, 128, 237, 0.75)';
      ctx.lineWidth = 1.25 / s;
      ctx.setLineDash([dash, dash]);
      ctx.beginPath();
      const transforms = symmetryTransforms(this.symmetryMode, this.symmetryCount);
      const mirrorX = transforms.some((t) => t.mx === -1);
      const mirrorY = transforms.some((t) => t.my === -1);
      if (mirrorX) {
        ctx.moveTo(cx, -16 / s);
        ctx.lineTo(cx, H + 16 / s);
      }
      if (mirrorY) {
        ctx.moveTo(-16 / s, cy);
        ctx.lineTo(W + 16 / s, cy);
      }
      if (this.symmetryMode === 'radial') {
        const n = Math.max(2, Math.min(12, Math.round(this.symmetryCount)));
        for (let k = 0; k < n; k++) {
          const a = (k * Math.PI * 2) / n;
          ctx.moveTo(cx - Math.cos(a) * R, cy - Math.sin(a) * R);
          ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // marching ants selection (rectangle or freehand lasso outline)
    if (this.selection) {
      const sel = this.selection;
      const offset = -((performance.now() - this.antsStart) / 45) % 8;
      ctx.save();
      ctx.lineWidth = 1.5 / s;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash([4 / s, 4 / s]);
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineDashOffset = offset / s;
      if (this.selectionPath) ctx.stroke(this.selectionPath);
      else ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineDashOffset = (offset + 4) / s;
      if (this.selectionPath) ctx.stroke(this.selectionPath);
      else ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      ctx.restore();
    }

    // selection transform frame: scale/edge/rotate grips or perspective corners
    if (
      this.activeTool === 'select' &&
      this.selection &&
      !this.playback.playing &&
      (!this.gesture || this.gesture.kind === 'select-transform')
    ) {
      const quad = this.gesture && this.gesture.kind === 'select-transform' ? this.gesture.quad : this.getSelectionQuad();
      if (quad && quad.length === 4) {
        const z = Math.max(0.05, this.view.scale || 1);
        const u = 1 / z;
        const geo = this.transformHandleGeometry(quad, z);
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        // Frame outline
        ctx.beginPath();
        ctx.moveTo(quad[0].x, quad[0].y);
        ctx.lineTo(quad[1].x, quad[1].y);
        ctx.lineTo(quad[2].x, quad[2].y);
        ctx.lineTo(quad[3].x, quad[3].y);
        ctx.closePath();
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.lineWidth = 3 * u;
        ctx.stroke();
        ctx.strokeStyle = '#2f80ed';
        ctx.lineWidth = 1.5 * u;
        ctx.stroke();
        // Rotate stem
        ctx.beginPath();
        ctx.moveTo(geo.topMid.x, geo.topMid.y);
        ctx.lineTo(geo.rotate.x, geo.rotate.y);
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.lineWidth = 3 * u;
        ctx.stroke();
        ctx.strokeStyle = '#2f80ed';
        ctx.lineWidth = 1.5 * u;
        ctx.stroke();
        const square = (p: Point, half: number) => {
          const h2 = half * u;
          ctx.beginPath();
          ctx.rect(p.x - h2, p.y - h2, h2 * 2, h2 * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#2f80ed';
          ctx.lineWidth = 1.6 * u;
          ctx.stroke();
        };
        const circle = (p: Point, r: number) => {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * u, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#2f80ed';
          ctx.lineWidth = 1.6 * u;
          ctx.stroke();
        };
        // Rotate handle with a small arc glyph
        circle(geo.rotate, 7);
        ctx.beginPath();
        ctx.arc(geo.rotate.x, geo.rotate.y, 3.3 * u, 0.55, Math.PI * 1.7);
        ctx.strokeStyle = '#2f80ed';
        ctx.lineWidth = 1.5 * u;
        ctx.stroke();
        const ax = geo.rotate.x + 3.3 * u * Math.cos(0.55);
        const ay = geo.rotate.y + 3.3 * u * Math.sin(0.55);
        ctx.beginPath();
        ctx.moveTo(ax - 2.6 * u, ay - 0.7 * u);
        ctx.lineTo(ax, ay);
        ctx.lineTo(ax + 0.2 * u, ay - 2.8 * u);
        ctx.stroke();
        if (this.transformMode === 'perspective') {
          for (let k = 0; k < 4; k++) {
            circle(quad[k], 7);
            ctx.beginPath();
            ctx.arc(quad[k].x, quad[k].y, 2.2 * u, 0, Math.PI * 2);
            ctx.fillStyle = '#2f80ed';
            ctx.fill();
          }
        } else {
          for (let e = 0; e < 4; e++) circle(geo.edges[e], 4.2);
          for (let k = 0; k < 4; k++) square(quad[k], 5);
        }
        ctx.restore();
      }
    }
    // Vector text selection frame: move / scale / rotate handles around the active text piece.
    const overlayLayer = this.getActiveLayer(displayFrame);
    if (
      this.activeTool === 'text' &&
      !this.playback.playing &&
      overlayLayer &&
      this.isTextLayer(overlayLayer) &&
      (!this.gesture || this.gesture.kind === 'text-transform')
    ) {
      const data = overlayLayer.vectorText;
      const quad = vectorTextQuad(data);
      const z = Math.max(0.05, this.view.scale || 1);
      const u = 1 / z;
      const geo = vectorTextHandleGeometry(quad, z);
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const traceQuad = () => {
        ctx.beginPath();
        ctx.moveTo(quad[0].x, quad[0].y);
        ctx.lineTo(quad[1].x, quad[1].y);
        ctx.lineTo(quad[2].x, quad[2].y);
        ctx.lineTo(quad[3].x, quad[3].y);
        ctx.closePath();
      };
      traceQuad();
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 3.2 * u;
      ctx.stroke();
      ctx.strokeStyle = '#2f80ed';
      ctx.lineWidth = 1.6 * u;
      ctx.stroke();
      // Rotate stem + handle
      ctx.beginPath();
      ctx.moveTo(geo.topMid.x, geo.topMid.y);
      ctx.lineTo(geo.rotate.x, geo.rotate.y);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 3.2 * u;
      ctx.stroke();
      ctx.strokeStyle = '#2f80ed';
      ctx.lineWidth = 1.6 * u;
      ctx.stroke();
      const drawCircle = (p: Point, r: number) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * u, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#2f80ed';
        ctx.lineWidth = 1.6 * u;
        ctx.stroke();
      };
      const drawSquare = (p: Point, half: number) => {
        const h2 = half * u;
        ctx.beginPath();
        ctx.rect(p.x - h2, p.y - h2, h2 * 2, h2 * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#2f80ed';
        ctx.lineWidth = 1.6 * u;
        ctx.stroke();
      };
      drawCircle(geo.rotate, 7.5);
      ctx.beginPath();
      ctx.arc(geo.rotate.x, geo.rotate.y, 3.5 * u, 0.55, Math.PI * 1.7);
      ctx.strokeStyle = '#2f80ed';
      ctx.lineWidth = 1.6 * u;
      ctx.stroke();
      const ax = geo.rotate.x + 3.5 * u * Math.cos(0.55);
      const ay = geo.rotate.y + 3.5 * u * Math.sin(0.55);
      ctx.beginPath();
      ctx.moveTo(ax - 2.7 * u, ay - 0.7 * u);
      ctx.lineTo(ax, ay);
      ctx.lineTo(ax + 0.2 * u, ay - 2.9 * u);
      ctx.stroke();
      for (let e = 0; e < 4; e++) drawCircle(geo.edges[e], 4.4);
      for (let k = 0; k < 4; k++) drawSquare(quad[k], 5.4);
      // Vector badge above the frame.
      const topY = Math.min(...quad.map((p) => p.y));
      const leftX = Math.min(...quad.map((p) => p.x));
      const badgeW = 74 * u;
      const badgeH = 18 * u;
      const bx = leftX;
      const by = topY - 25 * u;
      ctx.fillStyle = '#2f80ed';
      ctx.beginPath();
      ctx.roundRect(bx, by, badgeW, badgeH, 5 * u);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${10 * u}px Manrope, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Vector text', bx + badgeW / 2, by + badgeH / 2 + 0.5 * u);
      ctx.restore();
    }
    // Gradient direction guide: a visible line with start/end pins and an arrow
    // while dragging, so linear/radial gradients are easy to aim precisely.
    if (this.gesture && this.gesture.kind === 'gradient' && !this.playback.playing) {
      const gg = this.gesture;
      let ex = gg.end.x;
      let ey = gg.end.y;
      if (gg.shift) {
        const dx = ex - gg.start.x;
        const dy = ey - gg.start.y;
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        ex = gg.start.x + Math.cos(ang) * len;
        ey = gg.start.y + Math.sin(ang) * len;
      }
      const dist = Math.hypot(ex - gg.start.x, ey - gg.start.y);
      const z = Math.max(0.05, this.view.scale || 1);
      const u = 1 / z;
      const sx = gg.start.x;
      const sy = gg.start.y;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (this.gradient.type === 'radial' && dist >= 1) {
        ctx.beginPath();
        ctx.arc(sx, sy, dist, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.86)';
        ctx.lineWidth = 3.5 * u;
        ctx.setLineDash([6 * u, 5 * u]);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(15,23,42,0.78)';
        ctx.lineWidth = 1.5 * u;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (dist >= 1) {
        const lg = ctx.createLinearGradient(sx, sy, ex, ey);
        lg.addColorStop(0, colorToCss(this.gradient.reverse ? this.secondary : this.primary, 1));
        lg.addColorStop(1, colorToCss(this.gradient.reverse ? this.primary : this.secondary, 1));
        // White halo under the gradient-coloured guide line.
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 5 * u;
        ctx.stroke();
        ctx.strokeStyle = lg;
        ctx.lineWidth = 2.6 * u;
        ctx.stroke();
        // Direction arrowhead sitting just before the end pin.
        const ux = (ex - sx) / dist;
        const uy = (ey - sy) / dist;
        const tipX = ex - ux * 11 * u;
        const tipY = ey - uy * 11 * u;
        const baseX = tipX - ux * 10 * u;
        const baseY = tipY - uy * 10 * u;
        const nx = -uy;
        const ny = ux;
        for (const [w, col] of [
          [5 * u, 'rgba(255,255,255,0.92)'],
          [2.4 * u, '#0f172a'],
        ] as const) {
          ctx.beginPath();
          ctx.moveTo(tipX + ux * w * 0.7, tipY + uy * w * 0.7);
          ctx.lineTo(baseX + nx * 5 * u, baseY + ny * 5 * u);
          ctx.lineTo(baseX - nx * 5 * u, baseY - ny * 5 * u);
          ctx.closePath();
          ctx.strokeStyle = col;
          ctx.lineWidth = w;
          ctx.stroke();
        }
      }
      // Start pin: white ring with a filled center dot.
      ctx.beginPath();
      ctx.arc(sx, sy, 7.5 * u, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.9)';
      ctx.lineWidth = 2 * u;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2 * u, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      // End pin.
      if (dist >= 1) {
        ctx.beginPath();
        ctx.arc(ex, ey, 8 * u, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#2f80ed';
        ctx.lineWidth = 2.4 * u;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ex, ey, 3.4 * u, 0, Math.PI * 2);
        ctx.fillStyle = '#2f80ed';
        ctx.fill();
      }
      ctx.restore();
    }
    void docToPx;

    // keep ants marching while a selection exists
    if (this.selection && !this.antsHandle) {
      if (!this.antsStart) this.antsStart = performance.now();
      this.antsHandle = window.setTimeout(() => {
        this.antsHandle = 0;
        if (this.selection) this.requestRender();
      }, 70);
    }
  }

  /**
   * Render a frame using the normal layer pipeline (blend modes, opacity, clipping).
   * If `fit` is provided the frame is rendered scaled to fitÃƒâ€”fitHeight.
   */
  private getFolderScratch(kind: 'base' | 'clipFolder' | 'group', depth: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    const pool = kind === 'base' ? this.folderBaseScratch : kind === 'clipFolder' ? this.folderClipScratch : this.clipScratch;
    let canvas = pool[depth];
    if (!canvas) {
      canvas = makeCanvas(this.width, this.height);
      pool[depth] = canvas;
    } else if (canvas.width !== this.width || canvas.height !== this.height) {
      canvas.width = this.width;
      canvas.height = this.height;
    }
    const ctx = canvas.getContext('2d')!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.restore();
    return { canvas, ctx };
  }

  /**
   * Folder-aware layer compositor. Children of each folder are rendered in
   * isolation into a scratch canvas, then composited into their parent with
   * the folder's opacity and blend mode; clipping semantics mirror the flat
   * path (clipped nodes accumulate and are masked by the nearest base node
   * below them in the same parent).
   */
  private renderFolderChildren(frame: InternalFrame, children: LayerTreeNode[], targetCtx: CanvasRenderingContext2D, depth: number) {
    let base: HTMLCanvasElement | null = null;
    let groupActive = false;
    let group: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;
    const flushGroup = () => {
      if (!groupActive || !group) return;
      if (base) {
        const gctx = group.ctx;
        gctx.save();
        gctx.setTransform(1, 0, 0, 1, 0, 0);
        gctx.globalAlpha = 1;
        gctx.globalCompositeOperation = 'destination-in';
        gctx.drawImage(base, 0, 0);
        gctx.restore();
        targetCtx.save();
        targetCtx.globalAlpha = 1;
        targetCtx.globalCompositeOperation = 'source-over';
        targetCtx.drawImage(group.canvas, 0, 0);
        targetCtx.restore();
      }
      group = this.getFolderScratch('group', depth);
      groupActive = false;
    };

    for (const node of children) {
      const layer = node.layer;
      if (!layer.visible) continue;
      const folder = this.isFolder(layer);
      if (!layer.clipping) flushGroup();
      let layerCanvas: HTMLCanvasElement;
      if (folder) {
        const target = this.getFolderScratch(layer.clipping ? 'clipFolder' : 'base', depth);
        this.renderFolderChildren(frame, node.children, target.ctx, depth + 1);
        layerCanvas = target.canvas;
      } else {
        const livePreview =
          this.filterPreview && this.filterPreview.layerId === layer.id && this.filterPreview.source === layer.canvas
            ? this.filterPreview.result
            : null;
        layerCanvas = livePreview ?? layer.canvas;
      }
      if (!layer.clipping) {
        base = layerCanvas;
        targetCtx.save();
        targetCtx.globalAlpha = clamp(layer.opacity, 0, 1);
        targetCtx.globalCompositeOperation = layer.blendMode;
        targetCtx.drawImage(layerCanvas, 0, 0);
        targetCtx.restore();
      } else {
        if (!base) continue;
        if (!groupActive) {
          group = this.getFolderScratch('group', depth);
          groupActive = true;
        }
        const gctx = group!.ctx;
        gctx.save();
        gctx.setTransform(1, 0, 0, 1, 0, 0);
        gctx.globalAlpha = clamp(layer.opacity, 0, 1);
        gctx.globalCompositeOperation = 'source-over';
        gctx.drawImage(layerCanvas, 0, 0);
        gctx.restore();
      }
    }
    flushGroup();
  }

  private renderFrameTo(
    frame: InternalFrame,
    ctx: CanvasRenderingContext2D,
    opts?: { background?: string | null; fit?: number; fitHeight?: number; noBackground?: boolean },
  ) {
    const fitW = opts?.fit ?? this.width;
    const fitH = opts?.fitHeight ?? this.height;
    const group = this.ensureGroup();
    const gctx = group.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.clearRect(0, 0, fitW, fitH);
    if (!opts?.noBackground) {
      // `background: undefined` paints the document background (white, custom
      // colour or nothing for transparent); an explicit string/null overrides.
      const bg = opts?.background === undefined ? this.backgroundFillCss() : opts.background;
      if (bg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, fitW, fitH);
      }
    }
    ctx.scale(fitW / this.width, fitH / this.height);

    if (this.frameHasFolders(frame)) {
      // Folder-aware path: keep the scaled document transform (and fit rect) on
      // the target while offscreen folder/clip canvases composite in document
      // coordinates. Nothing special is needed for fit because canvases are
      // drawn at document size.
      const tree = this.buildLayerTree(frame);
      // renderFolderChildren resets transforms on scratch contexts and saves the
      // target transform around its draws, so fit scaling is preserved.
      this.renderFolderChildren(frame, tree.roots, ctx, 0);
      ctx.restore();
      return;
    }

    let base: HTMLCanvasElement | null = null;
    let groupActive = false;
    const flushGroup = () => {
      if (groupActive) {
        if (base) {
          gctx.save();
          gctx.setTransform(1, 0, 0, 1, 0, 0);
          gctx.globalAlpha = 1;
          gctx.globalCompositeOperation = 'destination-in';
          gctx.drawImage(base, 0, 0);
          gctx.restore();
          ctx.save();
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(group.canvas, 0, 0);
          ctx.restore();
        }
        gctx.save();
        gctx.setTransform(1, 0, 0, 1, 0, 0);
        gctx.globalCompositeOperation = 'source-over';
        gctx.globalAlpha = 1;
        gctx.clearRect(0, 0, this.width, this.height);
        gctx.restore();
        groupActive = false;
      }
    };

    for (const layer of frame.layers) {
      // A live Filter Studio preview replaces only the active layer canvas until
      // the effect is applied or cancelled; thumbnails and saved pixels stay untouched.
      const livePreview =
        this.filterPreview && this.filterPreview.layerId === layer.id && this.filterPreview.source === layer.canvas
          ? this.filterPreview.result
          : null;
      const layerCanvas = livePreview ?? layer.canvas;
      if (!layer.clipping) {
        flushGroup();
        base = layer.visible ? layerCanvas : null;
        if (layer.visible) {
          ctx.save();
          ctx.globalAlpha = clamp(layer.opacity, 0, 1);
          ctx.globalCompositeOperation = layer.blendMode;
          ctx.drawImage(layerCanvas, 0, 0);
          ctx.restore();
        }
      } else {
        if (!base || !layer.visible) continue;
        if (!groupActive) {
          gctx.save();
          gctx.setTransform(1, 0, 0, 1, 0, 0);
          gctx.globalCompositeOperation = 'source-over';
          gctx.globalAlpha = 1;
          gctx.clearRect(0, 0, this.width, this.height);
          gctx.restore();
          groupActive = true;
        }
        gctx.save();
        gctx.globalAlpha = clamp(layer.opacity, 0, 1);
        gctx.globalCompositeOperation = 'source-over';
        gctx.drawImage(layerCanvas, 0, 0);
        gctx.restore();
      }
    }
    flushGroup();
    ctx.restore();
  }

  private getDisplayFrame(): InternalFrame {
    if (this.playback.playing && this.playback.frameIndex != null) {
      const f = this.inLayerTimeline() ? this.getColumnFrame(this.playback.frameIndex) : this.frames[this.playback.frameIndex];
      if (f) return f;
    }
    return this.getActiveFrame();
  }

  private ensureGhostCache() {
    const idx = this.getActiveFrameIndex();
    const o = this.onion;
    const columnCount = this.getAnimationFrameCount();
    const key = `${this.docVersion}:${this.timelineStyle}:${this.activeFrameId}:${this.activeColumn}:${this.activeTrackId}:${idx}:${o.count}:${o.opacity}:${o.showPast}:${o.showFuture}:${o.pastColor}:${o.futureColor}:${columnCount}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    const mk = (frameIndex: number, dist: number, color: string): { canvas: HTMLCanvasElement; alpha: number } | null => {
      const f = this.inLayerTimeline() ? this.getColumnFrame(frameIndex) : this.frames[frameIndex];
      if (!f) return null;
      const c = makeCanvas(this.width, this.height);
      const ctx = c.getContext('2d')!;
      this.renderFrameTo(f, ctx, { noBackground: true });
      // tint the silhouette
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
      const alpha = clamp(o.opacity * (1 - (dist - 1) * 0.26), 0.04, 1);
      return { canvas: c, alpha };
    };
    const past: { canvas: HTMLCanvasElement; alpha: number }[] = [];
    const future: { canvas: HTMLCanvasElement; alpha: number }[] = [];
    const count = clamp(Math.round(o.count), 1, 3);
    if (o.showPast) {
      for (let d = 1; d <= count; d++) {
        const gi = idx - d;
        if (gi < 0) break;
        const g = mk(gi, d, o.pastColor);
        if (g) past.unshift(g);
      }
    }
    if (o.showFuture) {
      for (let d = 1; d <= count; d++) {
        const gi = idx + d;
        if (gi >= columnCount) break;
        const g = mk(gi, d, o.futureColor);
        if (g) future.unshift(g);
      }
    }
    this.ghostPast = past;
    this.ghostFuture = future;
  }

  /* ================================================================ */
  /*  View                                                            */
  /* ================================================================ */

  getViewInfo(): ViewInfo {
    return { zoom: this.view.scale, panX: this.view.tx, panY: this.view.ty, rotation: this.view.rot };
  }

  private emitView() {
    this.callbacks.onView?.(this.getViewInfo());
  }

  fitView(padding = 56) {
    const container = this.container;
    if (!container) return;
    const cw = Math.max(1, container.clientWidth);
    const ch = Math.max(1, container.clientHeight);
    // Full-bleed phone stages can afford to bring the artwork closer to the edge.
    const pad = cw <= 520 ? Math.min(10, Math.min(cw, ch) * 0.035) : Math.min(padding, Math.min(cw, ch) * 0.12);
    const scale = clamp(Math.min((cw - pad * 2) / this.width, (ch - pad * 2) / this.height), 0.02, 2.5);
    this.view.scale = scale;
    this.view.rot = 0;
    this.view.tx = (cw - this.width * scale) / 2;
    this.view.ty = (ch - this.height * scale) / 2;
    this.viewInitialized = true;
    this.emitView();
    this.requestRender();
  }

  /** "Reset view": fit canvas, upright orientation, 100% not forced. */
  resetView() {
    this.fitView();
  }

  zoomBy(factor: number) {
    const container = this.container;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    this.zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }

  resetZoom() {
    const container = this.container;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    this.zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / this.view.scale);
  }

  private docToClient(dx: number, dy: number): { x: number; y: number } {
    const c = Math.cos(this.view.rot);
    const s = Math.sin(this.view.rot);
    return {
      x: this.view.tx + (dx * c - dy * s) * this.view.scale,
      y: this.view.ty + (dx * s + dy * c) * this.view.scale,
    };
  }

  private zoomAt(clientX: number, clientY: number, factor: number) {
    const canvas = this.viewCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const old = this.view.scale;
    const next = clamp(old * factor, 0.04, 24);
    if (next === old) return;
    // Keep the document point under the pointer fixed.
    const before = this.clientToDoc(clientX, clientY);
    this.view.scale = next;
    const c = Math.cos(this.view.rot);
    const s = Math.sin(this.view.rot);
    this.view.tx = px - (before.x * c - before.y * s) * next;
    this.view.ty = py - (before.x * s + before.y * c) * next;
    this.emitView();
    this.requestRender();
  }

  private rotateAt(clientX: number, clientY: number, delta: number) {
    const canvas = this.viewCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const before = this.clientToDoc(clientX, clientY);
    this.view.rot += delta;
    const c = Math.cos(this.view.rot);
    const s = Math.sin(this.view.rot);
    this.view.tx = px - (before.x * c - before.y * s) * this.view.scale;
    this.view.ty = py - (before.x * s + before.y * c) * this.view.scale;
    this.emitView();
    this.requestRender();
  }

  private panBy(dx: number, dy: number) {
    this.view.tx += dx;
    this.view.ty += dy;
    this.emitView();
    this.requestRender();
  }

  private clientToDoc(clientX: number, clientY: number): Point {
    const canvas = this.viewCanvas;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const qx = (clientX - rect.left - this.view.tx) / this.view.scale;
    const qy = (clientY - rect.top - this.view.ty) / this.view.scale;
    const c = Math.cos(-this.view.rot);
    const s = Math.sin(-this.view.rot);
    return { x: qx * c - qy * s, y: qx * s + qy * c };
  }

  /* ================================================================ */
  /*  Settings pushed from UI                                         */
  /* ================================================================ */

  setMode(mode: StudioMode) {
    if (this.mode === mode) return;
    if (this.gesture) this.finishGesture();
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    this.pendingInteraction = null;
    this.filterPreview = null;
    this.transformSession = null;
    this.lastTextTap = null;
    this.mode = mode;
    // First visit to Animate: give the timeline its own layer stacks, starting
    // from a copy of the illustration. From then on both workspaces are separate.
    if (mode === 'animate' && !this.animationInitialized) {
      this.initializeAnimationWorkspace(false);
    }
    this.clearSelectionState();
    this.docVersion++;
    this.ghostKey = '';
    this.updateCursor();
    this.emitDoc();
    this.requestRender();
  }

  setActiveTool(tool: ToolId) {
    if (this.playback.playing) {
      this.stopPlaybackInternal();
      this.emitDoc();
    }
    if (this.gesture) this.finishGesture();
    if (this.transformSession && tool !== 'select') this.finishTransformSession(true);
    this.activeTool = tool;
    if (tool !== 'brush') this.callbacks.onMixColor?.(null);
    this.updateCursor();
    this.requestRender();
  }

  setBrush(b: BrushSettings) {
    this.brush = { ...b };
    if (!b.mixer?.enabled) this.callbacks.onMixColor?.(null);
    this.requestRender();
  }

  setEraser(e: EraserSettings) {
    this.eraser = { ...e };
    this.requestRender();
  }

  setSmudge(s: SmudgeSettings) {
    this.smudge = { ...s };
    this.requestRender();
  }

  setBlur(b: BlurSettings) {
    this.blur = { ...b };
    this.requestRender();
  }

  setLiquify(l: LiquifySettings) {
    this.liquify = { ...l };
    this.requestRender();
  }

  setSelectMode(mode: SelectionMode) {
    this.selectMode = mode === 'lasso' ? 'lasso' : 'rect';
    this.updateCursor();
  }

  setTransformMode(mode: SelectionTransformMode) {
    this.transformMode = mode === 'perspective' ? 'perspective' : 'free';
    this.updateCursor();
    this.requestRender();
  }

  setBucket(b: BucketSettings) {
    this.bucket = { ...b };
  }

  setGradient(g: GradientSettings) {
    this.gradient = { ...g };
  }

  setShape(s: ShapeSettings) {
    this.shape = { ...s };
  }

  setEyedropper(e: EyedropperSettings) {
    this.eyedropper = { ...e };
  }

  setColors(primary: ColorValue, secondary: ColorValue) {
    this.primary = { ...primary };
    this.secondary = { ...secondary };
    this.requestRender();
  }

  /** Backwards-compatible on/off toggle: on enables Mirror X when symmetry is off. */
  setSymmetry(on: boolean) {
    this.setSymmetryMode(on ? (this.symmetryMode === 'off' ? 'x' : this.symmetryMode) : 'off');
  }

  setSymmetryMode(mode: SymmetryMode) {
    const next: SymmetryMode = mode === 'x' || mode === 'y' || mode === 'quad' || mode === 'radial' ? mode : 'off';
    if (this.symmetryMode === next && this.symmetry === (next !== 'off')) return;
    this.symmetryMode = next;
    this.symmetry = next !== 'off';
    this.emitDoc();
    this.requestRender();
  }

  setSymmetryCount(count: number) {
    const next = clamp(Math.round(Number.isFinite(count) ? count : 6), 2, 12);
    if (next === this.symmetryCount) return;
    this.symmetryCount = next;
    this.emitDoc();
    this.requestRender();
  }

  private resetSymmetryState() {
    this.symmetry = false;
    this.symmetryMode = 'off';
    this.symmetryCount = 6;
  }

  setTouchSettings(patch: Partial<TouchGestureSettings>) {
    const next = { ...this.touchSettings, ...patch };
    next.quickEyedropperDelay = Math.round(clamp(Number(next.quickEyedropperDelay) || 0.6, 0.1, 2) * 20) / 20;
    this.touchSettings = next;
  }

  setSpaceDown(down: boolean) {
    if (this.spaceDown === down) return;
    this.spaceDown = down;
    this.updateCursor();
  }

  /** Gesture keys: holding Z and dragging zooms; holding R and dragging rotates. */
  setHeldKey(key: 'zoom' | 'rotate' | null, down: boolean) {
    if (down) this.heldKey = key;
    else if (this.heldKey === key) this.heldKey = null;
    this.updateCursor();
  }

  private updateCursor() {
    const canvas = this.viewCanvas;
    if (!canvas) return;
    if (this.gesture && this.gesture.kind === 'select-transform') {
      canvas.style.cursor = this.gesture.mode === 'move' ? 'move' : 'grabbing';
      return;
    }
    if (this.gesture && ['pan', 'rotate', 'zoom-drag', 'resize-brush'].includes(this.gesture.kind)) {
      canvas.style.cursor = this.gesture.kind === 'zoom-drag' ? 'zoom-in' : 'grabbing';
      return;
    }
    if (this.heldKey === 'zoom') {
      canvas.style.cursor = 'zoom-in';
      return;
    }
    if (this.heldKey === 'rotate') {
      canvas.style.cursor = 'grab';
      return;
    }
    if (this.playback.playing) {
      canvas.style.cursor = 'default';
      return;
    }
    if (this.spaceDown || this.activeTool === 'hand') {
      canvas.style.cursor = 'grab';
      return;
    }
    switch (this.activeTool) {
      case 'brush':
      case 'eraser':
      case 'smudge':
      case 'blur':
        canvas.style.cursor = 'none';
        break;
      case 'text':
        canvas.style.cursor = 'text';
        break;
      case 'zoom':
        canvas.style.cursor = 'zoom-in';
        break;
      case 'select':
      case 'eyedropper':
      case 'bucket':
      case 'gradient':
      case 'shape':
      default:
        canvas.style.cursor = 'crosshair';
    }
  }

  /** Brush tip diameter in document pixels (for the on-canvas cursor ring). */
  getCursorDiameter(): number {
    if (this.activeTool === 'eraser') return this.eraser.size;
    if (this.activeTool === 'smudge') return this.smudge.size;
    if (this.activeTool === 'blur') return this.blur.size;
    if (this.activeTool === 'liquify') return this.liquify.size;
    if (this.activeTool === 'brush') return this.brush.size;
    return 0;
  }

  /* ================================================================ */
  /*  Document-level metadata                                         */
  /* ================================================================ */

  setTitle(name: string) {
    this.title = name.trim() || 'Untitled';
    this.emitDoc();
  }

  setFps(fps: number) {
    const v = clamp(Math.round(fps), 1, 30);
    if (v === this.fps) return;
    this.stopPlaybackInternal();
    this.fps = v;
    this.emitDoc();
  }

  setPlayMode(mode: PlayMode) {
    if (this.playMode === mode) return;
    this.stopPlaybackInternal();
    this.playMode = mode;
    this.emitDoc();
  }

  setOnion(patch: Partial<OnionSettings>) {
    this.onion = { ...this.onion, ...patch };
    this.onion.count = clamp(Math.round(this.onion.count), 1, 3);
    this.onion.opacity = clamp(this.onion.opacity, 0.05, 0.9);
    this.ghostKey = '';
    this.emitDoc();
    this.requestRender();
  }

  /* ================================================================ */
  /*  Layers                                                          */
  /* ================================================================ */

  setActiveLayer(id: string) {
    if (this.transformSession) this.finishTransformSession(true);
    if (this.inLayerTimeline()) {
      if (!this.layerTracks.some((t) => t.id === id)) return;
      this.activeTrackId = id;
      this.ghostKey = '';
      this.emitDoc();
      this.requestRender();
      return;
    }
    const frame = this.getActiveFrame();
    if (!frame.layers.some((l) => l.id === id)) return;
    frame.activeLayerId = id;
    this.emitDoc();
    this.requestRender();
  }

  addLayer() {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      if (this.layerTracks.length >= MAX_LAYER_TRACKS) {
        this.callbacks.onToast?.(`A layer timeline can hold up to ${MAX_LAYER_TRACKS} layers.`, 'info');
        return;
      }
      const prev = this.snapshot();
      const activeIdx = this.layerTracks.findIndex((t) => t.id === this.activeTrackId);
      const track: InternalLayerTrack = {
        id: uid('trk'),
        name: `Layer ${++this.layerCounter}`,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        locked: false,
        alphaLock: false,
        clipping: false,
        keyframes: [],
      };
      // A new layer row starts blank: base keyframe at frame 1 plus a blank
      // keyframe at the current playhead column when it is further along.
      const col = clamp(this.activeColumn, 0, Math.max(0, this.layerFrameCount - 1));
      if (col > 0) track.keyframes.push(this.makeTrackKeyframe(track, 0));
      track.keyframes.push(this.makeTrackKeyframe(track, col));
      this.layerTracks.splice(activeIdx + 1, 0, track);
      this.activeTrackId = track.id;
      this.ghostKey = '';
      this.pushHistory('Add layer', prev, this.layerBytes());
      return;
    }
    const frame = this.getActiveFrame();
    const prev = this.snapshot();
    const tree = this.buildLayerTree(frame);
    const active = frame.layers.find((l) => l.id === frame.activeLayerId);
    const layer = this.createBlankLayer(`Layer ${++this.layerCounter}`);
    if (active && this.isFolder(active)) {
      // A new layer created while a folder is selected goes to the top of it.
      active.collapsed = false;
      layer.parentId = active.id;
      const end = this.subtreeEndIndex(frame, tree, active);
      frame.layers.splice(end + 1, 0, layer);
    } else if (active) {
      // New layers share the active layer's parent and sit directly above it.
      layer.parentId = active.parentId ?? null;
      const idx = frame.layers.indexOf(active);
      frame.layers.splice(idx + 1, 0, layer);
    } else {
      frame.layers.push(layer);
    }
    frame.activeLayerId = layer.id;
    this.pushHistory('Add layer', prev, this.layerBytes());
  }

  /** Create an empty folder above the active node (or inside the root stack). */
  addFolder() {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      this.callbacks.onToast?.('Layer folders are available in the Illustration and frame-strip layer stacks.', 'info');
      return;
    }
    const frame = this.getActiveFrame();
    const prev = this.snapshot();
    const tree = this.buildLayerTree(frame);
    const active = frame.layers.find((l) => l.id === frame.activeLayerId);
    const existing = new Set(frame.layers.map((l) => l.name));
    let n = 1;
    while (existing.has(`Folder ${n}`)) n++;
    const folder = this.createFolderLayer(`Folder ${n}`, null);
    if (active) {
      folder.parentId = active.parentId ?? null;
      const end = this.subtreeEndIndex(frame, tree, active);
      frame.layers.splice(end + 1, 0, folder);
    } else {
      frame.layers.push(folder);
    }
    frame.activeLayerId = folder.id;
    this.pushHistory('Add folder', prev, this.layerBytes());
  }

  /** Expand or collapse a folder in the layer list without creating history. */
  setFolderCollapsed(id: string, collapsed: boolean) {
    if (this.inLayerTimeline()) return false;
    const frame = this.getActiveFrame();
    const folder = frame.layers.find((l) => l.id === id);
    if (!folder || !this.isFolder(folder)) return false;
    const next = !!collapsed;
    if ((folder.collapsed !== false) === next) return false;
    folder.collapsed = next;
    this.emitDoc();
    return true;
  }

  toggleFolderCollapsed(id: string) {
    if (this.inLayerTimeline()) return false;
    const frame = this.getActiveFrame();
    const folder = frame.layers.find((l) => l.id === id);
    if (!folder || !this.isFolder(folder)) return false;
    folder.collapsed = folder.collapsed === false;
    this.emitDoc();
    return true;
  }

  /** Wrap the active layer/folder in a new folder at the same stack position. */
  groupActiveInFolder() {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      this.callbacks.onToast?.('Layer folders are available in the Illustration and frame-strip layer stacks.', 'info');
      return;
    }
    const frame = this.getActiveFrame();
    const tree = this.buildLayerTree(frame);
    const active = frame.layers.find((l) => l.id === frame.activeLayerId);
    if (!active) return;
    const activeNode = tree.nodes.get(active.id);
    if (!activeNode) return;
    const prev = this.snapshot();
    const existing = new Set(frame.layers.map((l) => l.name));
    let n = 1;
    while (existing.has(`Folder ${n}`)) n++;
    const folder = this.createFolderLayer(`Folder ${n}`, active.parentId ?? null);
    folder.collapsed = false;
    const siblings = this.siblingNodes(tree, active);
    const idx = siblings.indexOf(activeNode);
    if (idx < 0) return;
    active.parentId = folder.id;
    // Replace the active sibling with the new folder that now owns it.
    siblings.splice(idx, 1, { layer: folder, children: [activeNode] });
    frame.layers = this.flattenLayerTree(tree.roots);
    // Select the new folder, matching the familiar group-then-ungroup flow.
    frame.activeLayerId = folder.id;
    this.ghostKey = '';
    this.pushHistory('Group in folder', prev, this.layerBytes());
  }

  /** Move a folder's children up to its parent, then remove the empty folder. */
  ungroupFolder(id?: string) {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) return false;
    const frame = this.getActiveFrame();
    const tree = this.buildLayerTree(frame);
    const targetId = id ?? frame.activeLayerId;
    const node = tree.nodes.get(targetId);
    if (!node || !this.isFolder(node.layer)) return false;
    const prev = this.snapshot();
    const parentNode = node.layer.parentId ? tree.nodes.get(node.layer.parentId) ?? null : null;
    const siblings = parentNode ? parentNode.children : tree.roots;
    const oldParentId = parentNode ? parentNode.layer.id : null;
    const idx = siblings.indexOf(node);
    if (idx >= 0) {
      for (const child of node.children) child.layer.parentId = oldParentId;
      siblings.splice(idx, 1, ...node.children);
    }
    frame.layers = this.flattenLayerTree(tree.roots);
    const nextActive = frame.layers.find((l) => l.id === frame.activeLayerId && !this.isFolder(l)) ?? frame.layers[Math.min(frame.layers.length - 1, Math.max(0, idx))] ?? frame.layers[0];
    if (nextActive) frame.activeLayerId = nextActive.id;
    this.ghostKey = '';
    this.pushHistory('Ungroup folder', prev, 0);
    return true;
  }

  /** Rows in the layer list order (top -> bottom), skipping children of collapsed folders. */
  private layerDisplayRows(frame: InternalFrame): InternalLayer[] {
    const tree = this.buildLayerTree(frame);
    const out: InternalLayer[] = [];
    const walk = (nodes: LayerTreeNode[]) => {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        out.push(n.layer);
        if (this.isFolder(n.layer) && !n.layer.collapsed) walk(n.children);
      }
    };
    walk(tree.roots);
    return out;
  }

  /** Select the next/previous visible row in the layer list (Alt+] / Alt+[). */
  selectAdjacentLayer(dir: 1 | -1) {
    if (this.inLayerTimeline()) {
      const order = this.layerTracks.slice().reverse();
      const idx = order.findIndex((t) => t.id === this.activeTrackId);
      if (idx < 0) return;
      const next = order[Math.max(0, Math.min(order.length - 1, idx + dir))];
      if (next && next.id !== this.activeTrackId) {
        this.activeTrackId = next.id;
        this.ghostKey = '';
        this.emitDoc();
        this.requestRender();
      }
      return;
    }
    const frame = this.getActiveFrame();
    const rows = this.layerDisplayRows(frame);
    const idx = rows.findIndex((l) => l.id === frame.activeLayerId);
    if (idx < 0) return;
    const next = rows[Math.max(0, Math.min(rows.length - 1, idx + dir))];
    if (next && next.id !== frame.activeLayerId) {
      frame.activeLayerId = next.id;
      this.ghostKey = '';
      this.emitDoc();
      this.requestRender();
    }
  }

  duplicateLayer(id?: string) {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      if (this.layerTracks.length >= MAX_LAYER_TRACKS) {
        this.callbacks.onToast?.(`A layer timeline can hold up to ${MAX_LAYER_TRACKS} layers.`, 'info');
        return;
      }
      const targetId = id ?? this.activeTrackId;
      const idx = this.layerTracks.findIndex((t) => t.id === targetId);
      if (idx < 0) return;
      const prev = this.snapshot();
      const src = this.layerTracks[idx];
      const copy: InternalLayerTrack = {
        ...src,
        id: uid('trk'),
        name: `${src.name} copy`.slice(0, 48),
        locked: false,
        keyframes: [],
      };
      // Keyframe canvases are shared copy-on-write: painting clones a canvas
      // before changing it, so the duplicate stays independent once edited.
      copy.keyframes = src.keyframes.map((k) => ({
        id: uid('kf'),
        frame: k.frame,
        layer: {
          ...k.layer,
          id: copy.id,
          name: copy.name,
          locked: false,
          canvas: k.layer.canvas,
          ...(k.layer.vectorText ? { vectorText: cloneVectorText(k.layer.vectorText) } : {}),
        },
      }));
      this.layerTracks.splice(idx + 1, 0, copy);
      this.activeTrackId = copy.id;
      this.ghostKey = '';
      this.pushHistory('Duplicate layer', prev, 0);
      return;
    }
    const frame = this.getActiveFrame();
    const targetId = id ?? frame.activeLayerId;
    if (!frame.layers.some((l) => l.id === targetId)) return;
    const tree = this.buildLayerTree(frame);
    const srcNode = tree.nodes.get(targetId);
    if (!srcNode) return;
    const prev = this.snapshot();
    const clones = this.cloneLayerSubtree(srcNode, srcNode.layer.parentId ?? null, true);
    // Insert the duplicate (and any folder descendants) directly above the source subtree.
    const end = this.subtreeEndIndex(frame, tree, srcNode.layer);
    frame.layers.splice(end + 1, 0, ...clones);
    frame.activeLayerId = clones[0].id;
    this.pushHistory('Duplicate layer', prev, this.isFolder(srcNode.layer) ? this.layerBytes() : 0);
  }

  deleteLayer(id?: string) {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      const targetId = id ?? this.activeTrackId;
      const idx = this.layerTracks.findIndex((t) => t.id === targetId);
      if (idx < 0) return;
      if (this.layerTracks.length <= 1) {
        this.callbacks.onToast?.('An animation needs at least one layer.', 'info');
        return;
      }
      if (this.layerTracks[idx].locked) {
        this.callbacks.onToast?.('This layer is locked. Unlock it first.', 'info');
        return;
      }
      const prev = this.snapshot();
      this.layerTracks.splice(idx, 1);
      const next = this.layerTracks[Math.min(idx, this.layerTracks.length - 1)];
      this.activeTrackId = next.id;
      this.ghostKey = '';
      this.pushHistory('Delete layer', prev, 0);
      return;
    }
    const frame = this.getActiveFrame();
    const targetId = id ?? frame.activeLayerId;
    if (!frame.layers.some((l) => l.id === targetId)) return;
    const tree = this.buildLayerTree(frame);
    const node = tree.nodes.get(targetId);
    if (!node) return;
    const folder = this.isFolder(node.layer);
    const subtreeIds = new Set<string>();
    const gather = (n: LayerTreeNode) => {
      subtreeIds.add(n.layer.id);
      for (const c of n.children) gather(c);
    };
    gather(node);
    if (node.layer.locked || [...subtreeIds].some((sid) => tree.nodes.get(sid)?.layer.locked)) {
      this.callbacks.onToast?.(folder ? 'This folder or one of its layers is locked. Unlock it first.' : 'This layer is locked. Unlock it first.', 'info');
      return;
    }
    const remainingPixelLayers = frame.layers.filter((l) => !this.isFolder(l) && !subtreeIds.has(l.id)).length;
    if (remainingPixelLayers <= 0) {
      this.callbacks.onToast?.('An artwork needs at least one layer.', 'info');
      return;
    }
    const prev = this.snapshot();
    const start = frame.layers.indexOf(node.layer);
    const end = this.subtreeEndIndex(frame, tree, node.layer);
    frame.layers.splice(start, end - start + 1);
    const next = frame.layers[Math.min(start, frame.layers.length - 1)];
    frame.activeLayerId = next ? next.id : '';
    this.pushHistory(folder ? 'Delete folder' : 'Delete layer', prev, 0);
  }

  mergeDown(id?: string) {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      const targetId = id ?? this.activeTrackId;
      const idx = this.layerTracks.findIndex((t) => t.id === targetId);
      if (idx <= 0) {
        this.callbacks.onToast?.('There is no layer below to merge into.', 'info');
        return;
      }
      const lower = this.layerTracks[idx - 1];
      const upper = this.layerTracks[idx];
      if (lower.locked) {
        this.callbacks.onToast?.('The layer below is locked.', 'info');
        return;
      }
      const prev = this.snapshot();
      const union = Array.from(new Set([...lower.keyframes.map((k) => k.frame), ...upper.keyframes.map((k) => k.frame)])).sort(
        (a, b) => a - b,
      );
      const mergedTrack: InternalLayerTrack = { ...lower, keyframes: [] };
      for (const c of union) {
        const lk = this.resolveTrackKeyframe(lower, c);
        const uk = this.resolveTrackKeyframe(upper, c);
        const canvas = makeCanvas(this.width, this.height);
        const ctx = canvas.getContext('2d')!;
        const fake: InternalFrame = {
          id: 'merge',
          layers: [
            ...(lk ? [{ ...lk.layer }] : []).map((l) => ({
              ...l,
              id: lower.id,
              name: lower.name,
              visible: lower.visible,
              opacity: lower.opacity,
              blendMode: lower.blendMode,
              locked: lower.locked,
              alphaLock: lower.alphaLock,
              clipping: lower.clipping,
            })),
            ...(uk ? [{ ...uk.layer }] : []).map((l) => ({
              ...l,
              id: upper.id,
              name: upper.name,
              visible: upper.visible,
              opacity: upper.opacity,
              blendMode: upper.blendMode,
              locked: upper.locked,
              alphaLock: upper.alphaLock,
              clipping: upper.clipping,
            })),
          ],
          activeLayerId: lower.id,
        };
        this.renderFrameTo(fake, ctx, { noBackground: true });
        mergedTrack.keyframes.push(this.makeTrackKeyframe(mergedTrack, c, canvas));
      }
      this.layerTracks.splice(idx - 1, 2, mergedTrack);
      this.activeTrackId = mergedTrack.id;
      this.ghostKey = '';
      this.pushHistory('Merge down', prev, this.layerBytes());
      return;
    }
    const frame = this.getActiveFrame();
    const targetId = id ?? frame.activeLayerId;
    const tree = this.buildLayerTree(frame);
    const upperNode = tree.nodes.get(targetId);
    if (!upperNode) return;
    if (this.isFolder(upperNode.layer)) {
      this.callbacks.onToast?.('Folders cannot be merged down. Merge or move their layers instead.', 'info');
      return;
    }
    const upper = upperNode.layer;
    const siblings = this.siblingNodes(tree, upper);
    const sIdx = siblings.indexOf(upperNode);
    if (sIdx <= 0) {
      this.callbacks.onToast?.('There is no layer below to merge into.', 'info');
      return;
    }
    const lowerNode = siblings[sIdx - 1];
    const lower = lowerNode.layer;
    if (this.isFolder(lower)) {
      this.callbacks.onToast?.('Cannot merge into a folder. Move this layer below the folder first.', 'info');
      return;
    }
    if (lower.locked) {
      this.callbacks.onToast?.('The layer below is locked.', 'info');
      return;
    }
    const prev = this.snapshot();
    const mergedCanvas = makeCanvas(this.width, this.height);
    const fakeFrame: InternalFrame = {
      id: 'merge',
      layers: [
        { ...lower, kind: 'layer', parentId: null },
        { ...upper, kind: 'layer', parentId: null },
      ],
      activeLayerId: lower.id,
    };
    this.renderFrameTo(fakeFrame, mergedCanvas.getContext('2d')!, { noBackground: true });
    const merged: InternalLayer = {
      ...lower,
      canvas: mergedCanvas,
      kind: 'layer',
      opacity: 1,
      blendMode: 'source-over',
      clipping: false,
      alphaLock: false,
      visible: true,
      locked: lower.locked,
      vectorText: undefined,
    };
    const sibsParent = siblings === tree.roots ? tree.roots : siblings;
    sibsParent.splice(sIdx - 1, 2, { layer: merged, children: [] });
    frame.layers = this.flattenLayerTree(tree.roots);
    frame.activeLayerId = merged.id;
    this.pushHistory('Merge down', prev, this.layerBytes());
  }

  moveLayer(id: string, dir: 1 | -1) {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      const idx = this.layerTracks.findIndex((t) => t.id === id);
      const to = idx + dir;
      if (idx < 0 || to < 0 || to >= this.layerTracks.length) return;
      const prev = this.snapshot();
      const [track] = this.layerTracks.splice(idx, 1);
      this.layerTracks.splice(to, 0, track);
      this.ghostKey = '';
      this.pushHistory(dir > 0 ? 'Move layer up' : 'Move layer down', prev, 0);
      return;
    }
    const frame = this.getActiveFrame();
    const tree = this.buildLayerTree(frame);
    const node = tree.nodes.get(id);
    if (!node) return;
    const siblings = this.siblingNodes(tree, node.layer);
    const idx = siblings.indexOf(node);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= siblings.length) return;
    const prev = this.snapshot();
    const [moved] = siblings.splice(idx, 1);
    siblings.splice(to, 0, moved);
    frame.layers = this.flattenLayerTree(tree.roots);
    this.ghostKey = '';
    this.pushHistory(dir > 0 ? 'Move layer up' : 'Move layer down', prev, 0);
  }

  /**
   * Reorder a layer or folder by drag/drop. Positions are visual (top -> bottom):
   * `above` / `below` insert next to the target within the target's parent,
   * `inside` drops into the target folder at its top, and `top` / `bottom` with
   * no target move to the root stack edges. Returns true when the order changed;
   * the reorder is one undoable, timelapse-aware history step.
   */
  moveLayerRelative(
    sourceId: string,
    targetId: string | null,
    position: 'above' | 'below' | 'inside' | 'top' | 'bottom',
  ): boolean {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      if (!targetId || position === 'inside' || position === 'top' || position === 'bottom') return false;
      const src = this.layerTracks.find((t) => t.id === sourceId);
      if (!src) return false;
      const target = this.layerTracks.find((t) => t.id === targetId);
      if (!target || sourceId === targetId) return false;
      const prev = this.snapshot();
      const rest = this.layerTracks.filter((t) => t.id !== sourceId);
      const ti = rest.findIndex((t) => t.id === targetId);
      if (ti < 0) return false;
      // Bottom->top array: visually above = higher index than target.
      const insert = position === 'above' ? ti + 1 : ti;
      rest.splice(insert, 0, src);
      const unchanged = rest.length === this.layerTracks.length && rest.every((t, i) => t.id === this.layerTracks[i].id);
      if (unchanged) return false;
      this.layerTracks = rest;
      this.ghostKey = '';
      this.pushHistory('Reorder layer', prev, 0);
      return true;
    }
    const frame = this.getActiveFrame();
    const tree = this.buildLayerTree(frame);
    const source = tree.nodes.get(sourceId);
    if (!source) return false;
    if (targetId === sourceId) return false;
    if (targetId && this.nodeIsDescendant(tree, targetId, sourceId)) return false;
    let targetNode: LayerTreeNode | null = null;
    if (targetId) {
      targetNode = tree.nodes.get(targetId) ?? null;
      if (!targetNode) return false;
      if (position === 'inside' && !this.isFolder(targetNode.layer)) return false;
    } else if (position !== 'top' && position !== 'bottom') {
      return false;
    }

    const oldParentNode = source.layer.parentId ? tree.nodes.get(source.layer.parentId) ?? null : null;
    const oldSiblings = oldParentNode ? oldParentNode.children : tree.roots;
    const oldIndex = oldSiblings.indexOf(source);
    if (oldIndex < 0) return false;
    oldSiblings.splice(oldIndex, 1);

    let newParentNode: LayerTreeNode | null = null;
    let newSiblings: LayerTreeNode[];
    let insertIndex: number;
    if (!targetNode) {
      newSiblings = tree.roots;
      insertIndex = position === 'top' ? newSiblings.length : 0;
    } else if (position === 'inside') {
      newParentNode = targetNode;
      newSiblings = targetNode.children;
      insertIndex = newSiblings.length; // top of the folder
      targetNode.layer.collapsed = false;
    } else {
      newParentNode = targetNode.layer.parentId ? tree.nodes.get(targetNode.layer.parentId) ?? null : null;
      newSiblings = newParentNode ? newParentNode.children : tree.roots;
      const ti = newSiblings.indexOf(targetNode);
      if (ti < 0) return false;
      insertIndex = position === 'above' ? ti + 1 : ti;
    }
    if (insertIndex < 0) insertIndex = 0;
    if (insertIndex > newSiblings.length) insertIndex = newSiblings.length;
    if (newParentNode === oldParentNode && insertIndex === oldIndex) {
      // No movement: restore the removed node so the tree stays consistent.
      oldSiblings.splice(oldIndex, 0, source);
      return false;
    }
    const prev = this.snapshot();
    source.layer.parentId = newParentNode ? newParentNode.layer.id : null;
    newSiblings.splice(insertIndex, 0, source);
    frame.layers = this.flattenLayerTree(tree.roots);
    this.ghostKey = '';
    this.pushHistory('Reorder layer', prev, 0);
    return true;
  }

  renameLayer(id: string, name: string) {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      const track = this.layerTracks.find((t) => t.id === id);
      if (!track) return;
      const clean = name.trim().slice(0, 48);
      if (!clean || clean === track.name) return;
      const prev = this.snapshot();
      track.name = clean;
      this.syncWholeTrack(track);
      this.pushHistory('Rename layer', prev, 0);
      return;
    }
    const frame = this.getActiveFrame();
    const layer = frame.layers.find((l) => l.id === id);
    if (!layer) return;
    const clean = name.trim().slice(0, 48);
    if (!clean || clean === layer.name) return;
    const prev = this.snapshot();
    layer.name = clean;
    this.pushHistory('Rename layer', prev, 0);
  }

  applyLayerMeta(id: string, patch: Partial<Pick<InternalLayer, 'visible' | 'locked' | 'alphaLock' | 'clipping' | 'blendMode'>>, label: string) {
    this.closePendingBeforeAction();
    if (this.inLayerTimeline()) {
      const track = this.layerTracks.find((t) => t.id === id);
      if (!track) return;
      const prev = this.snapshot();
      Object.assign(track, patch);
      this.syncWholeTrack(track);
      this.ghostKey = '';
      this.pushHistory(label, prev, 0);
      return;
    }
    const frame = this.getActiveFrame();
    const layer = frame.layers.find((l) => l.id === id);
    if (!layer) return;
    const prev = this.snapshot();
    Object.assign(layer, patch);
    this.pushHistory(label, prev, 0);
  }

  updateLayerLive(id: string, patch: Partial<Pick<InternalLayer, 'opacity' | 'blendMode'>>) {
    if (this.inLayerTimeline()) {
      const track = this.layerTracks.find((t) => t.id === id);
      if (!track) return;
      Object.assign(track, patch);
      this.syncWholeTrack(track);
      if (this.pendingInteraction) this.pendingInteraction.dirty = true;
      this.docVersion++;
      this.ghostKey = '';
      this.emitDoc();
      this.requestRender();
      return;
    }
    const frame = this.getActiveFrame();
    const layer = frame.layers.find((l) => l.id === id);
    if (!layer) return;
    Object.assign(layer, patch);
    if (this.pendingInteraction) this.pendingInteraction.dirty = true;
    this.docVersion++;
    this.ghostKey = '';
    this.emitDoc();
    this.requestRender();
  }

  /* ================================================================ */
  /*  Frames & animation                                              */
  /* ================================================================ */

  setActiveFrame(id: string) {
    if (this.mode !== 'animate' || !this.animationInitialized) return;
    if (this.inLayerTimeline()) {
      const m = /^col_(\d+)$/.exec(id);
      if (m) this.setActiveColumn(Number(m[1]) - 1);
      return;
    }
    if (this.playback.playing) this.stopPlaybackInternal();
    if (!this.frames.some((f) => f.id === id) || id === this.activeFrameId) return;
    this.activeFrameId = id;
    this.clearSelectionState();
    this.ghostKey = '';
    this.emitDoc();
    this.requestRender();
  }

  /* ---------------- Layer-keyframe timeline actions ---------------- */

  /** Move the playhead to a frame column in the layer timeline. */
  setActiveColumn(column: number) {
    if (!this.inLayerTimeline()) return;
    const wasPlaying = this.playback.playing;
    if (wasPlaying) this.stopPlaybackInternal();
    const col = clamp(Math.round(column), 0, Math.max(0, this.layerFrameCount - 1));
    if (col === this.activeColumn) {
      if (wasPlaying) {
        this.emitDoc();
        this.requestRender();
      }
      return;
    }
    this.activeColumn = col;
    this.clearSelectionState();
    this.ghostKey = '';
    this.emitDoc();
    this.requestRender();
  }

  /** Select a layer row and a frame cell together (clicking a timeline cell). */
  setTimelineCell(trackId: string, column: number) {
    if (!this.inLayerTimeline() || this.gesture) return;
    if (!this.layerTracks.some((t) => t.id === trackId)) return;
    const wasPlaying = this.playback.playing;
    if (wasPlaying) this.stopPlaybackInternal();
    const col = clamp(Math.round(column), 0, Math.max(0, this.layerFrameCount - 1));
    if (trackId === this.activeTrackId && col === this.activeColumn && !wasPlaying) return;
    this.activeTrackId = trackId;
    this.activeColumn = col;
    this.clearSelectionState();
    this.ghostKey = '';
    this.emitDoc();
    this.requestRender();
  }

  /**
   * Insert a keyframe on the active layer row at the playhead.
   * - `blank = false` clones the currently visible drawing into a new
   *   independent keyframe, so you can tweak the previous drawing.
   * - `blank = true` creates a new empty keyframe. On a held cell it inserts a
   *   blank keyframe right at the playhead. When the playhead already sits on a
   *   keyframe, it adds a new frame column right after it with a blank
   *   keyframe instead of overwriting the existing drawing, then moves the
   *   playhead onto the new blank keyframe. This makes Blank always add a new
   *   blank drawing cell, matching the frame-strip Blank button.
   * Drawing on a held (non-keyframe) cell edits the keyframe that owns it;
   * inserting a keyframe first gives that frame its own illustration layer.
   */
  insertKeyframe(blank = false) {
    if (!this.inLayerTimeline() || this.gesture) return;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    const track = this.getActiveTrack();
    if (!track) return;
    const col = clamp(this.activeColumn, 0, Math.max(0, this.layerFrameCount - 1));
    const existing = track.keyframes.find((k) => k.frame === col);
    if (existing && !blank) {
      this.callbacks.onToast?.('This layer already has a keyframe at this frame.', 'info');
      return;
    }
    if (track.keyframes.length >= MAX_TRACK_KEYFRAMES) {
      this.callbacks.onToast?.(`A layer can hold up to ${MAX_TRACK_KEYFRAMES} keyframes.`, 'info');
      return;
    }
    let targetCol = col;
    let insertColumn = false;
    if (existing && blank) {
      if (this.layerFrameCount >= MAX_LAYER_FRAMES) {
        this.callbacks.onToast?.(`The timeline can hold up to ${MAX_LAYER_FRAMES} frames.`, 'info');
        return;
      }
      insertColumn = true;
      targetCol = col + 1;
    }
    const prev = this.snapshot();
    if (insertColumn) {
      // Shift every row's later keyframes right to make room for the new blank column.
      for (const t of this.layerTracks) {
        for (const k of t.keyframes) {
          if (k.frame >= targetCol) k.frame++;
        }
        t.keyframes.sort((a, b) => a.frame - b.frame);
      }
      this.layerFrameCount = Math.min(MAX_LAYER_FRAMES, this.layerFrameCount + 1);
    }
    const src = this.resolveTrackKeyframe(track, col);
    const canvas = blank
      ? makeCanvas(this.width, this.height)
      : cloneCanvas(src ? src.layer.canvas : makeCanvas(this.width, this.height));
    const kf = this.makeTrackKeyframe(track, targetCol, canvas);
    if (!blank && src && this.isTextLayer(src.layer)) {
      this.setVectorTextLayer(kf.layer, cloneVectorText(src.layer.vectorText));
    }
    track.keyframes.push(kf);
    track.keyframes.sort((a, b) => a.frame - b.frame);
    if (insertColumn) this.activeColumn = clamp(targetCol, 0, this.layerFrameCount - 1);
    this.clearSelectionState();
    this.ghostKey = '';
    this.pushHistory(blank ? 'Insert blank keyframe' : 'Insert keyframe', prev, this.layerBytes());
  }

  /**
   * Clear the keyframe at the playhead on the active layer row. The cell then
   * becomes a held frame showing the previous keyframe (frame 1 stays as a
   * blank keyframe because every row needs a base keyframe).
   */
  clearKeyframe() {
    if (!this.inLayerTimeline() || this.gesture) return;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    const track = this.getActiveTrack();
    if (!track) return;
    const col = clamp(this.activeColumn, 0, Math.max(0, this.layerFrameCount - 1));
    const kf = track.keyframes.find((k) => k.frame === col);
    if (!kf) {
      this.callbacks.onToast?.('This is a held frame. Insert a keyframe first to edit it on its own.', 'info');
      return;
    }
    const prev = this.snapshot();
    if (col === 0) {
      kf.layer.canvas = makeCanvas(this.width, this.height);
      kf.layer.kind = 'layer';
      kf.layer.vectorText = undefined;
      this.ghostKey = '';
      this.pushHistory('Clear keyframe', prev, this.layerBytes());
    } else {
      track.keyframes = track.keyframes.filter((k) => k.frame !== col);
      this.ghostKey = '';
      this.pushHistory('Clear keyframe', prev, 0);
    }
  }

  /**
   * Change how many frame columns a keyframe stays on screen (its hold).
   * Extending inserts held frames after the keyframe and shifts later
   * keyframes on the same row right; shrinking removes held frames and shifts
   * them left. Other rows are untouched except that the timeline grows/shrinks
   * so every row still fits. Undoable as one history step.
   */
  setKeyframeDuration(duration: number, frame?: number, trackId?: string): boolean {
    if (!this.inLayerTimeline() || this.gesture) return false;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    const track = trackId ? this.layerTracks.find((t) => t.id === trackId) : this.getActiveTrack();
    if (!track) return false;
    const col = clamp(Math.round(frame ?? this.activeColumn), 0, Math.max(0, this.layerFrameCount - 1));
    const sorted = track.keyframes.slice().sort((a, b) => a.frame - b.frame);
    const kf = sorted.find((k) => k.frame === col) ?? this.resolveTrackKeyframe(track, col);
    if (!kf) return false;
    const idx = sorted.findIndex((k) => k.id === kf.id);
    const next = sorted[idx + 1];
    const oldDuration = Math.max(1, (next ? next.frame : this.layerFrameCount) - kf.frame);
    const rawTarget = Math.round(Number.isFinite(duration) ? duration : oldDuration);
    if (!Number.isFinite(rawTarget) || rawTarget === oldDuration) return false;
    let desired = clamp(rawTarget, 1, MAX_LAYER_FRAMES);
    let delta = desired - oldDuration;
    if (delta > 0) {
      const laterBase = sorted.slice(idx + 1).reduce((mx, k) => Math.max(mx, k.frame), -1);
      const capByTimeline = MAX_LAYER_FRAMES - this.layerFrameCount;
      const capByLater = laterBase >= 0 ? MAX_LAYER_FRAMES - 1 - laterBase : Number.POSITIVE_INFINITY;
      const capByKeyframe = MAX_LAYER_FRAMES - kf.frame - oldDuration;
      const allowed = Math.min(delta, capByTimeline, capByLater, capByKeyframe);
      if (allowed <= 0) {
        this.callbacks.onToast?.(`The timeline can hold up to ${MAX_LAYER_FRAMES} frames.`, 'info');
        return false;
      }
      delta = allowed;
      desired = oldDuration + delta;
    }
    const prev = this.snapshot();
    for (const k of track.keyframes) {
      if (k.frame > kf.frame) k.frame += delta;
    }
    track.keyframes.sort((a, b) => a.frame - b.frame);
    let maxFrameAfter = 0;
    for (const t of this.layerTracks) {
      for (const k of t.keyframes) {
        if (k.frame > maxFrameAfter) maxFrameAfter = k.frame;
      }
    }
    const nextCount =
      delta > 0
        ? Math.max(this.layerFrameCount + delta, maxFrameAfter + 1, kf.frame + desired)
        : Math.max(this.layerFrameCount + delta, maxFrameAfter + 1, 1);
    if (delta < 0 && !next && nextCount >= this.layerFrameCount) {
      this.callbacks.onToast?.('Another layer has frames at the end of the timeline, so this hold cannot shrink further.', 'info');
      return false;
    }
    this.layerFrameCount = clamp(nextCount, 1, MAX_LAYER_FRAMES);
    this.activeColumn = clamp(this.activeColumn, 0, this.layerFrameCount - 1);
    this.clearSelectionState();
    this.ghostKey = '';
    this.pushHistory('Adjust keyframe duration', prev, 0);
    return true;
  }

  /** Convenience wrapper used by keyframe duration steppers (+/- frames). */
  nudgeKeyframeDuration(deltaFrames: number, frame?: number, trackId?: string): boolean {
    if (!this.inLayerTimeline()) return false;
    const track = trackId ? this.layerTracks.find((t) => t.id === trackId) : this.getActiveTrack();
    if (!track) return false;
    const col = clamp(Math.round(frame ?? this.activeColumn), 0, Math.max(0, this.layerFrameCount - 1));
    const sorted = track.keyframes.slice().sort((a, b) => a.frame - b.frame);
    const kf = sorted.find((k) => k.frame === col) ?? this.resolveTrackKeyframe(track, col);
    if (!kf) return false;
    const idx = sorted.findIndex((k) => k.id === kf.id);
    const next = sorted[idx + 1];
    const cur = Math.max(1, (next ? next.frame : this.layerFrameCount) - kf.frame);
    return this.setKeyframeDuration(cur + Math.round(deltaFrames), kf.frame, track.id);
  }

  /** Insert a plain frame column after the playhead, shifting later keyframes right (F5). */
  insertFrameColumn() {
    if (!this.inLayerTimeline() || this.gesture) return;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    if (this.layerFrameCount >= MAX_LAYER_FRAMES) {
      this.callbacks.onToast?.(`The timeline can hold up to ${MAX_LAYER_FRAMES} frames.`, 'info');
      return;
    }
    const prev = this.snapshot();
    const pos = clamp(this.activeColumn + 1, 0, this.layerFrameCount);
    for (const track of this.layerTracks) {
      for (const k of track.keyframes) {
        if (k.frame >= pos) k.frame++;
      }
      track.keyframes.sort((a, b) => a.frame - b.frame);
    }
    this.layerFrameCount++;
    this.activeColumn = clamp(pos, 0, this.layerFrameCount - 1);
    this.clearSelectionState();
    this.ghostKey = '';
    this.pushHistory('Insert frame', prev, 0);
  }

  /** Delete a frame column from the layer timeline, shifting later keyframes left. */
  removeFrameColumn(column?: number) {
    if (!this.inLayerTimeline() || this.gesture) return;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    if (this.layerFrameCount <= 1) {
      this.callbacks.onToast?.('An animation needs at least one frame.', 'info');
      return;
    }
    const col = clamp(Math.round(column ?? this.activeColumn), 0, this.layerFrameCount - 1);
    const prev = this.snapshot();
    for (const track of this.layerTracks) {
      track.keyframes = track.keyframes.filter((k) => k.frame !== col);
      for (const k of track.keyframes) {
        if (k.frame > col) k.frame--;
      }
      track.keyframes.sort((a, b) => a.frame - b.frame);
      // Every row keeps a base keyframe at frame 1. If removing the first frame
      // removed it, the next keyframe has shifted to 0; otherwise add a blank
      // base keyframe (e.g. a row that only existed at frame 1).
      if (!track.keyframes.some((k) => k.frame === 0)) {
        track.keyframes.push(this.makeTrackKeyframe(track, 0));
        track.keyframes.sort((a, b) => a.frame - b.frame);
      }
      this.syncWholeTrack(track);
    }
    this.layerFrameCount = Math.max(1, this.layerFrameCount - 1);
    this.activeColumn = clamp(this.activeColumn > col ? this.activeColumn - 1 : this.activeColumn, 0, this.layerFrameCount - 1);
    this.clearSelectionState();
    this.ghostKey = '';
    this.pushHistory('Delete frame', prev, 0);
  }

  /**
   * Add a frame after the current one. The new
   * frame copies the current frame's separate animation layers by default so
   * you can tweak the previous drawing; pass false for an empty frame.
   */
  addFrame(duplicate = true) {
    if (this.mode !== 'animate' || !this.animationInitialized) return;
    if (this.inLayerTimeline()) return;
    if (this.gesture) return;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    const curIdx = this.getActiveFrameIndex();
    const cur = this.getActiveFrame();
    const prev = this.snapshot();
    let frame: InternalFrame;
    if (duplicate) {
      const idMap = new Map<string, string>();
      const layers = cur.layers.map((l) => {
        const nid = uid('ly');
        idMap.set(l.id, nid);
        return { ...l, id: nid, parentId: l.parentId ?? null, locked: false, canvas: this.isFolder(l) ? makeCanvas(1, 1) : l.canvas, ...(l.vectorText ? { vectorText: cloneVectorText(l.vectorText) } : {}) };
      });
      cur.layers.forEach((l, i) => {
        layers[i].parentId = l.parentId ? idMap.get(l.parentId) ?? null : null;
      });
      frame = {
        id: uid('fr'),
        layers,
        activeLayerId: idMap.get(cur.activeLayerId) ?? ([...layers].reverse().find((l) => !this.isFolder(l)) ?? layers[layers.length - 1]).id,
      };
    } else {
      frame = this.createBlankAnimationFrame();
    }
    this.frames.splice(curIdx + 1, 0, frame);
    this.activeFrameId = frame.id;
    this.clearSelectionState();
    this.pushHistory(duplicate ? 'Add frame' : 'Add blank frame', prev, duplicate ? 0 : this.layerBytes());
  }

  duplicateFrame(id?: string) {
    if (this.mode !== 'animate' || !this.animationInitialized) return;
    if (this.inLayerTimeline()) return;
    if (this.gesture) return;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    const srcId = id ?? this.activeFrameId;
    const curIdx = this.frames.findIndex((f) => f.id === srcId);
    if (curIdx < 0) return;
    const src = this.frames[curIdx];
    const prev = this.snapshot();
    const idMap = new Map<string, string>();
    const layers = src.layers.map((l) => {
      const nid = uid('ly');
      idMap.set(l.id, nid);
      return { ...l, id: nid, parentId: l.parentId ?? null, locked: false, canvas: this.isFolder(l) ? makeCanvas(1, 1) : l.canvas, ...(l.vectorText ? { vectorText: cloneVectorText(l.vectorText) } : {}) };
    });
    src.layers.forEach((l, i) => {
      layers[i].parentId = l.parentId ? idMap.get(l.parentId) ?? null : null;
    });
    const frame: InternalFrame = {
      id: uid('fr'),
      layers,
      activeLayerId: idMap.get(src.activeLayerId) ?? ([...layers].reverse().find((l) => !this.isFolder(l)) ?? layers[layers.length - 1]).id,
    };
    this.frames.splice(curIdx + 1, 0, frame);
    this.activeFrameId = frame.id;
    this.clearSelectionState();
    this.pushHistory('Duplicate frame', prev, 0);
  }

  deleteFrame(id?: string) {
    if (this.mode !== 'animate' || !this.animationInitialized) return;
    if (this.inLayerTimeline()) return;
    if (this.gesture) return;
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    if (this.frames.length <= 1) {
      this.callbacks.onToast?.('An animation needs at least one frame.', 'info');
      return;
    }
    const targetId = id ?? this.activeFrameId;
    const idx = this.frames.findIndex((f) => f.id === targetId);
    if (idx < 0) return;
    const prev = this.snapshot();
    this.frames.splice(idx, 1);
    if (this.activeFrameId === targetId) {
      const next = this.frames[Math.min(idx, this.frames.length - 1)];
      this.activeFrameId = next.id;
    }
    this.clearSelectionState();
    this.pushHistory('Delete frame', prev, 0);
  }

  moveFrame(from: number, to: number) {
    if (this.mode !== 'animate' || !this.animationInitialized) return;
    if (this.inLayerTimeline()) return;
    if (this.gesture) return;
    this.stopPlaybackInternal();
    const n = this.frames.length;
    if (from === to || from < 0 || from >= n) return;
    const target = clamp(to, 0, n - 1);
    if (target === from) return;
    this.closePendingBeforeAction();
    const prev = this.snapshot();
    const [f] = this.frames.splice(from, 1);
    this.frames.splice(target, 0, f);
    this.pushHistory('Reorder frames', prev, 0);
  }

  stepFrame(dir: 1 | -1) {
    const n = this.getAnimationFrameCount();
    if (this.mode !== 'animate' || !this.animationInitialized || n < 2) return;
    if (this.playback.playing) this.stopPlaybackInternal();
    const idx = (this.getActiveFrameIndex() + dir + n) % n;
    if (this.inLayerTimeline()) this.setActiveColumn(idx);
    else this.setActiveFrame(this.frames[idx].id);
  }

  /** Sequence used for playback, starting at the active frame. */
  private buildPlaybackOrder(mode: PlayMode, start: number, n: number): { order: number[]; cyclic: boolean } {
    if (n <= 1) return { order: [0], cyclic: mode !== 'once' };
    const fwd: number[] = [];
    for (let i = start; i < n; i++) fwd.push(i);
    if (mode === 'loop') {
      for (let i = 0; i < start; i++) fwd.push(i);
      return { order: fwd, cyclic: true };
    }
    if (mode === 'once') return { order: fwd, cyclic: false };
    // ping-pong: forward to the end, back to 0, then up to start - 1
    const order = [...fwd];
    for (let i = n - 2; i >= 0; i--) order.push(i);
    for (let i = 1; i < start; i++) order.push(i);
    return { order, cyclic: true };
  }

  /** Sequence used for exporting an animation (always from frame 0). */
  getExportSequence(): number[] {
    if (!this.animationInitialized) return [0];
    const n = this.getAnimationFrameCount();
    if (n <= 1) return [0];
    const base = Array.from({ length: n }, (_, i) => i);
    if (this.playMode === 'pingpong') {
      return [...base, ...Array.from({ length: n - 2 }, (_, i) => n - 2 - i)];
    }
    return base;
  }

  togglePlay() {
    if (this.playback.playing) this.pausePlayback();
    else this.play();
  }

  play() {
    if (this.playback.playing) return;
    if (this.mode !== 'animate' || !this.animationInitialized || this.getAnimationFrameCount() < 2) {
      this.callbacks.onToast?.('Add a second frame to preview your animation.', 'info');
      return;
    }
    if (this.gesture) this.finishGesture();
    const n = this.getAnimationFrameCount();
    const start = this.getActiveFrameIndex();
    const { order, cyclic } = this.buildPlaybackOrder(this.playMode, start, n);
    this.playback.playing = true;
    this.playback.order = order;
    this.playback.cycleStart = 0;
    this.playback.pos = 0;
    this.playback.elapsed = 0;
    this.playback.lastTs = performance.now();
    this.playback.frameIndex = order[0];
    this.callbacks.onPlayback?.({ playing: true, frameIndex: order[0] });
    this.updateCursor();
    this.requestRender();
    this.playback.raf = requestAnimationFrame(this.playbackTick);
  }

  pausePlayback() {
    if (!this.playback.playing) return;
    this.stopPlaybackInternal();
    this.emitDoc();
    this.requestRender();
  }

  stopPlayback() {
    this.pausePlayback();
  }

  private stopPlaybackInternal() {
    const wasPlaying = this.playback.playing;
    if (this.playback.raf) cancelAnimationFrame(this.playback.raf);
    this.playback.raf = 0;
    this.playback.playing = false;
    this.playback.frameIndex = null;
    this.playback.order = [];
    this.playback.pos = 0;
    if (this.viewCanvas) this.updateCursor();
    if (wasPlaying) this.callbacks.onPlayback?.({ playing: false, frameIndex: null });
  }

  private playbackTick = (ts: number) => {
    const pb = this.playback;
    if (!pb.playing) return;
    const frameMs = 1000 / this.fps;
    const dt = Math.min(120, ts - pb.lastTs);
    pb.lastTs = ts;
    pb.elapsed += dt;
    let changed = false;
    while (pb.elapsed >= frameMs) {
      pb.elapsed -= frameMs;
      pb.pos++;
      if (pb.pos >= pb.order.length) {
        const cyclic = this.playMode !== 'once';
        // rebuild order for loop/pingpong from the appropriate start
        const n = this.getAnimationFrameCount();
        if (this.playMode === 'loop') {
          const start = this.getActiveFrameIndex();
          pb.order = this.buildPlaybackOrder('loop', start, n).order;
        } else if (this.playMode === 'pingpong') {
          const start = this.getActiveFrameIndex();
          pb.order = this.buildPlaybackOrder('pingpong', start, n).order;
        }
        pb.pos = 0;
        if (!cyclic) {
          this.pausePlayback();
          return;
        }
      }
      pb.frameIndex = pb.order[pb.pos];
      changed = true;
    }
    if (changed) {
      this.callbacks.onPlayback?.({ playing: true, frameIndex: pb.frameIndex });
      this.requestRender();
    }
    pb.raf = requestAnimationFrame(this.playbackTick);
  };

  /* ================================================================ */
  /*  Pointer input                                                   */
  /* ================================================================ */

  private onContextMenu = (e: Event) => e.preventDefault();

  private onPointerLeave = () => {
    // cursor ring is handled in React; nothing to do for the engine
  };

  private eventPressure(e: PointerEvent, fallback = 0.55): number {
    if (e.pointerType === 'pen') {
      if (e.pressure > 0.001) return clamp(e.pressure, 0.05, 1);
      return fallback;
    }
    return 0.78;
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.playback.playing) return;
    if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
      // Shift + mouse wheel rotates the canvas.
      const delta = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * 0.0022;
      this.rotateAt(e.clientX, e.clientY, delta);
    } else {
      // Mouse wheel / pinch zooms around the pointer.
      const factor = clamp(Math.exp(-e.deltaY * 0.0016), 0.45, 2.2);
      this.zoomAt(e.clientX, e.clientY, factor);
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      this.onTouchPointerDown(e);
      return;
    }
    if (e.pointerType === 'pen') {
      this.activePenPointers.add(e.pointerId);
      // A stylus always takes over from any fingers resting on the canvas.
      if (this.touchSession) {
        this.clearTouchLongPressTimer();
        this.cancelActiveGesture();
        this.touchSession = null;
      }
    }
    this.startPrimaryPointer(e);
  };

  private startPrimaryPointer(e: PointerEvent) {
    const canvas = this.viewCanvas;
    if (!canvas || this.playback.playing) return;
    if (this.gesture) return;
    // Quick Eyedropper: right-click picks a color without changing tools.
    if (e.pointerType === 'mouse' && e.button === 2) {
      e.preventDefault();
      this.pickColor(this.clientToDoc(e.clientX, e.clientY));
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const pt = this.clientToDoc(e.clientX, e.clientY);

    // Ctrl/Alt + drag changes the active brush size.
    if (
      (e.ctrlKey || e.metaKey) &&
      e.altKey &&
      (this.activeTool === 'brush' || this.activeTool === 'eraser' || this.activeTool === 'smudge' || this.activeTool === 'blur')
    ) {
      const tool = this.activeTool;
      const startSize =
        tool === 'eraser' ? this.eraser.size : tool === 'smudge' ? this.smudge.size : tool === 'blur' ? this.blur.size : this.brush.size;
      this.gesture = { kind: 'resize-brush', pointerId: e.pointerId, startX: e.clientX, startSize, tool };
      this.updateCursor();
      return;
    }

    // Hold Shift+Space (or R and drag) to rotate the canvas.
    if (this.heldKey === 'rotate' || (this.spaceDown && e.shiftKey)) {
      const rect = canvas.getBoundingClientRect();
      const ang = Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2));
      this.gesture = { kind: 'rotate', pointerId: e.pointerId, lastAngle: ang };
      this.updateCursor();
      return;
    }

    // Hold Alt+Space (or Z and drag) to zoom the canvas.
    if (this.heldKey === 'zoom' || (this.spaceDown && e.altKey)) {
      this.gesture = { kind: 'zoom-drag', pointerId: e.pointerId, lastY: e.clientY };
      this.updateCursor();
      return;
    }

    // Pan: hand tool, Space+drag, or middle mouse button
    if (this.spaceDown || this.activeTool === 'hand' || e.button === 1) {
      this.gesture = { kind: 'pan', pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
      this.updateCursor();
      return;
    }

    // Eyedropper tool, or Alt+click as a shortcut
    if (e.altKey || this.activeTool === 'eyedropper') {
      this.pickColor(pt);
      this.gesture = { kind: 'eyedrop', pointerId: e.pointerId };
      return;
    }

    if (this.activeTool === 'zoom') {
      this.zoomAt(e.clientX, e.clientY, e.altKey ? 1 / 1.4 : 1.4);
      return;
    }

    if (this.activeTool === 'select') {
      this.startSelectGesture(e, pt);
      return;
    }

    if (this.activeTool === 'text') {
      this.startTextPointer(e, pt);
      return;
    }

    const layer = this.getActiveLayer();
    if (!layer) {
      this.toastFolderSelected();
      return;
    }
    if (this.isTextLayer(layer)) {
      this.blockTextLayerForPixels(layer, 'paint on it');
      return;
    }
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked. Unlock it in the Layers panel to start drawing.', 'info');
      return;
    }
    if (this.selection && !this.isPointSelected(pt)) {
      this.callbacks.onToast?.('Your selection is active. Draw inside it, or press Ctrl+D to deselect.', 'info');
      return;
    }

    switch (this.activeTool) {
      case 'brush':
      case 'eraser':
        this.startStrokeGesture(e, pt, layer);
        break;
      case 'smudge':
        this.startSmudgeGesture(e, pt, layer);
        break;
      case 'liquify':
        this.startLiquifyGesture(e, pt, layer);
        break;
      case 'blur':
        this.startBlurGesture(e, pt, layer);
        break;
      case 'bucket':
        this.bucketFillAt(pt, layer);
        break;
      case 'gradient':
        this.startGradientGesture(e, pt, layer);
        break;
      case 'shape':
        this.startShapeGesture(e, pt, layer);
        break;
      default:
        break;
    }
    if (e.pointerType !== 'touch') this.schedulePointerHold(e);
  }

  /* ---------------- Touchscreen navigation & shortcuts ---------------- */

  private clearTouchLongPressTimer() {
    if (this.touchLongPressTimer) {
      window.clearTimeout(this.touchLongPressTimer);
      this.touchLongPressTimer = 0;
      this.clearHoldCharging('touch');
    }
  }

  private clearPointerHoldTimer() {
    if (this.pointerHoldTimer) {
      window.clearTimeout(this.pointerHoldTimer);
      this.pointerHoldTimer = 0;
      this.clearHoldCharging('pointer');
    }
  }

  private showHoldCharging(clientX: number, clientY: number, durationMs: number, source: 'touch' | 'pointer') {
    if (this.holdPickedTimer) {
      window.clearTimeout(this.holdPickedTimer);
      this.holdPickedTimer = 0;
    }
    this.holdIndicatorPhase = 'charging';
    this.holdVisualSource = source;
    this.holdPickKey++;
    this.callbacks.onHoldPick?.({ phase: 'charging', clientX, clientY, durationMs, key: this.holdPickKey });
  }

  private clearHoldCharging(source?: 'touch' | 'pointer') {
    if (this.holdIndicatorPhase !== 'charging') return;
    if (source && this.holdVisualSource !== source) return;
    this.holdIndicatorPhase = null;
    this.holdVisualSource = null;
    this.callbacks.onHoldPick?.(null);
  }

  private showHoldPicked(clientX: number, clientY: number, color: ColorValue) {
    if (this.holdPickedTimer) window.clearTimeout(this.holdPickedTimer);
    this.holdIndicatorPhase = 'picked';
    this.holdVisualSource = null;
    this.holdPickKey++;
    const key = this.holdPickKey;
    this.callbacks.onHoldPick?.({ phase: 'picked', clientX, clientY, durationMs: 750, color, key });
    this.holdPickedTimer = window.setTimeout(() => {
      this.holdPickedTimer = 0;
      if (this.holdIndicatorPhase === 'picked' && this.holdPickKey === key) {
        this.holdIndicatorPhase = null;
        this.callbacks.onHoldPick?.(null);
      }
    }, 800);
  }

  /** True for gestures that temporarily mark the canvas and can be discarded for Quick Eyedropper. */
  private isHoldPickableGesture(g: Gesture | null): boolean {
    return !!g && (g.kind === 'stroke' || g.kind === 'smudge' || g.kind === 'blur');
  }

  private quickPickAt(pt: Point): ColorValue | null {
    const picked = this.pickColor(pt);
    if (picked) {
      this.callbacks.onToast?.(
        `Quick Eyedropper picked ${rgbToHex(Math.round(picked.r), Math.round(picked.g), Math.round(picked.b))}.`,
        'info',
      );
    }
    return picked;
  }

  /** Pen and mouse press-and-hold: after the delay, discard the temporary mark and pick the color. */
  private schedulePointerHold(e: PointerEvent) {
    this.clearPointerHoldTimer();
    this.pointerHold = null;
    if (!this.touchSettings.quickEyedropper) return;
    if (this.playback.playing) return;
    if (!this.isHoldPickableGesture(this.gesture)) return;
    this.pointerHold = {
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
    };
    const delayMs = Math.round(clamp(this.touchSettings.quickEyedropperDelay, 0.1, 2) * 1000);
    // Nothing is shown while waiting: the indicator only appears once the hold time is reached.
    this.pointerHoldTimer = window.setTimeout(() => this.activatePointerHold(e.pointerId), delayMs);
  }

  private activatePointerHold(pointerId: number) {
    this.pointerHoldTimer = 0;
    const hold = this.pointerHold;
    if (!hold || hold.pointerId !== pointerId) {
      this.clearHoldCharging('pointer');
      return;
    }
    if (this.playback.playing) {
      this.pointerHold = null;
      this.clearHoldCharging('pointer');
      return;
    }
    const g = this.gesture;
    if (!g || g.pointerId !== pointerId || !this.isHoldPickableGesture(g)) {
      this.pointerHold = null;
      this.clearHoldCharging('pointer');
      return;
    }
    const pt = this.clientToDoc(hold.clientX, hold.clientY);
    const hx = hold.clientX;
    const hy = hold.clientY;
    this.cancelActiveGesture();
    this.pointerHold = null;
    const picked = this.quickPickAt(pt);
    if (picked) this.showHoldPicked(hx, hy, picked);
    else this.clearHoldCharging('pointer');
    this.updateCursor();
  }

  private updateTouchPoint(session: TouchSession, track: TouchTrack, x: number, y: number) {
    track.x = x;
    track.y = y;
    const dist = Math.hypot(x - track.startX, y - track.startY);
    if (dist > track.maxDist) track.maxDist = dist;
    if (track.maxDist > session.maxMove) session.maxMove = track.maxDist;
  }

  private normAngle(delta: number): number {
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return delta;
  }

  private onTouchPointerDown(e: PointerEvent) {
    const canvas = this.viewCanvas;
    if (!canvas || this.playback.playing) return;
    // Stylus palm rejection: while a pen is drawing, fingers do not paint or navigate.
    if (this.touchSettings.palmRejection && this.activePenPointers.size > 0) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (this.touchSession) {
      this.addTouchContact(e);
      return;
    }
    if (this.gesture) {
      // With palm rejection off, a finger can take over and cancel a stylus stroke.
      if (this.activePenPointers.size > 0) this.cancelActiveGesture();
      else return;
    }
    const now = performance.now();
    this.touchSession = {
      points: new Map(),
      maxCount: 1,
      maxMove: 0,
      startedAt: now,
      multiStartedAt: null,
      nav: null,
      moved: false,
      hadLongPress: false,
      longPressCandidate: false,
      longPressActive: false,
      primaryId: e.pointerId,
      canceled: false,
      suppressTap: false,
    };
    const track: TouchTrack = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, maxDist: 0 };
    this.touchSession.points.set(e.pointerId, track);
    this.startPrimaryPointer(e);
    const started = this.gesture as Gesture | null;
    // Long-press Quick Eyedropper (painting tools, while the temporary mark is active).
    if (
      this.touchSettings.quickEyedropper &&
      started &&
      started.pointerId === e.pointerId &&
      this.isHoldPickableGesture(started)
    ) {
      this.touchSession.longPressCandidate = true;
      const delayMs = Math.round(clamp(this.touchSettings.quickEyedropperDelay, 0.1, 2) * 1000);
      this.touchLongPressTimer = window.setTimeout(() => this.activateTouchLongPress(e.pointerId), delayMs);
    }
  }

  private addTouchContact(e: PointerEvent) {
    const s = this.touchSession;
    if (!s) return;
    const track: TouchTrack = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, maxDist: 0 };
    s.points.set(e.pointerId, track);
    s.maxCount = Math.max(s.maxCount, s.points.size);
    if (s.points.size < 2) return;
    // A second finger cancels a pending/active Quick Eyedropper & the first finger's drawing gesture.
    const wasEyedropperActive = s.longPressActive;
    this.clearTouchLongPressTimer();
    s.longPressCandidate = false;
    s.longPressActive = false;
    if (wasEyedropperActive) s.hadLongPress = true;
    if (s.points.size === 2) {
      const now = performance.now();
      s.multiStartedAt = now;
      s.primaryId = null;
      if (this.gesture) {
        // A finger that has already been drawing for a moment is being cancelled
        // by a second-finger tap ("cancel drawing"), not starting a two-finger tap undo.
        if (now - s.startedAt > 150) s.suppressTap = true;
        this.cancelActiveGesture();
      }
      this.startTouchNav(s);
    }
  }

  private startTouchNav(session: TouchSession) {
    const pts = Array.from(session.points.values());
    if (pts.length < 2) return;
    const a = pts[0];
    const b = pts[1];
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    session.nav = {
      idA: a.id,
      idB: b.id,
      startMidX: midX,
      startMidY: midY,
      startDist: dist,
      startAngle: angle,
      lastMidX: midX,
      lastMidY: midY,
      lastDist: dist,
      lastAngle: angle,
      active: false,
    };
  }

  private updateTouchNav(session: TouchSession) {
    const nav = session.nav;
    if (!nav) return;
    const a = session.points.get(nav.idA);
    const b = session.points.get(nav.idB);
    if (!a || !b) return;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const allowRotate = this.touchSettings.twoFingerRotate;
    if (!nav.active) {
      const moved = Math.hypot(midX - nav.startMidX, midY - nav.startMidY);
      const scaleChange = Math.abs(dist / nav.startDist - 1);
      const rotChange = Math.abs(this.normAngle(angle - nav.startAngle));
      // Small dead zone keeps two/three-finger taps from nudging the view.
      if (moved < 8 && scaleChange < 0.08 && (!allowRotate || rotChange < 0.09)) return;
      nav.active = true;
      session.moved = true;
    }
    const dx = midX - nav.lastMidX;
    const dy = midY - nav.lastMidY;
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
      this.panBy(dx, dy);
      nav.lastMidX = midX;
      nav.lastMidY = midY;
    }
    if (Math.abs(dist - nav.lastDist) > 0.01) {
      const factor = clamp(dist / Math.max(1, nav.lastDist), 0.5, 2);
      if (Math.abs(factor - 1) > 0.0008) this.zoomAt(midX, midY, factor);
      nav.lastDist = dist;
    }
    if (allowRotate) {
      const da = this.normAngle(angle - nav.lastAngle);
      if (Math.abs(da) > 0.0005) this.rotateAt(midX, midY, da);
    }
    nav.lastAngle = angle;
  }

  private activateTouchLongPress(pointerId: number) {
    this.touchLongPressTimer = 0;
    const s = this.touchSession;
    if (!s || s.primaryId !== pointerId || !s.longPressCandidate) {
      this.clearHoldCharging('touch');
      return;
    }
    const track = s.points.get(pointerId);
    if (!track) {
      this.clearHoldCharging('touch');
      return;
    }
    if (this.playback.playing || !['brush', 'eraser', 'smudge', 'blur'].includes(this.activeTool)) {
      s.longPressCandidate = false;
      this.clearHoldCharging('touch');
      return;
    }
    const g = this.gesture;
    if (!this.isHoldPickableGesture(g) || g!.pointerId !== pointerId) {
      s.longPressCandidate = false;
      this.clearHoldCharging('touch');
      return;
    }
    s.longPressCandidate = false;
    this.cancelActiveGesture();
    s.longPressActive = true;
    s.hadLongPress = true;
    const picked = this.quickPickAt(this.clientToDoc(track.x, track.y));
    if (picked) this.showHoldPicked(track.startX, track.startY, picked);
    else this.clearHoldCharging('touch');
    this.updateCursor();
  }

  /** Discard the current gesture without committing history or a timelapse capture. */
  private cancelActiveGesture() {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    let selectionChanged = false;
    switch (g.kind) {
      case 'stroke':
        this.settleMixerStroke(g, true);
        g.layer.canvas = g.original;
        break;
      case 'smudge':
      case 'liquify':
      case 'blur':
      case 'shape':
      case 'gradient':
        g.layer.canvas = g.original;
        break;
      case 'select-transform':
        g.layer.canvas = g.original;
        this.restoreSelectionState(g.previousSel);
        selectionChanged = true;
        break;
      case 'text-transform':
        g.layer.vectorText = g.original;
        g.layer.canvas = g.originalCanvas;
        this.ghostKey = '';
        break;
      case 'select-new':
        this.restoreSelectionState(g.previous);
        selectionChanged = true;
        break;
      default:
        break;
    }
    this.updateCursor();
    if (selectionChanged) this.emitDoc();
    this.requestRender();
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.pointerHold && this.pointerHold.pointerId === e.pointerId) {
      const moved = Math.hypot(e.clientX - this.pointerHold.startX, e.clientY - this.pointerHold.startY);
      if (moved > 10) {
        this.clearPointerHoldTimer();
        this.pointerHold = null;
      } else {
        this.pointerHold.clientX = e.clientX;
        this.pointerHold.clientY = e.clientY;
      }
    }
    if (e.pointerType === 'touch') {
      const s = this.touchSession;
      if (s) {
        const track = s.points.get(e.pointerId);
        if (track) this.updateTouchPoint(s, track, e.clientX, e.clientY);
        if (s.nav && (e.pointerId === s.nav.idA || e.pointerId === s.nav.idB)) {
          this.updateTouchNav(s);
          return;
        }
        if (s.longPressCandidate && track && track.maxDist > 10) {
          this.clearTouchLongPressTimer();
          s.longPressCandidate = false;
        }
        if (s.longPressActive) return;
        if (s.nav) return;
      }
    }
    if (!this.gesture && !e.buttons && this.activeTool === 'select' && this.selection && !this.playback.playing) {
      this.updateSelectionHoverCursor(e);
    }
    if (!this.gesture && !e.buttons && this.activeTool === 'text' && !this.playback.playing && e.pointerType !== 'touch') {
      this.updateTextHoverCursor(e);
    }
    this.handleGestureMove(e);
  };

  private updateSelectionHoverCursor(e: PointerEvent) {
    const canvas = this.viewCanvas;
    if (!canvas) return;
    const pt = this.clientToDoc(e.clientX, e.clientY);
    const hit = this.hitTestTransformHandles(pt, e.pointerType);
    if (hit) {
      if (hit.mode === 'rotate') canvas.style.cursor = 'grab';
      else if (hit.mode === 'perspective') canvas.style.cursor = 'crosshair';
      else if (hit.handle < 4) canvas.style.cursor = hit.handle === 0 || hit.handle === 2 ? 'nwse-resize' : 'nesw-resize';
      else canvas.style.cursor = hit.handle === 4 || hit.handle === 6 ? 'ns-resize' : 'ew-resize';
    } else if (this.isPointSelected(pt)) {
      canvas.style.cursor = 'move';
    } else {
      canvas.style.cursor = 'crosshair';
    }
  }

  private handleGestureMove(e: PointerEvent) {
    const g = this.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    switch (g.kind) {
      case 'pan': {
        const dx = e.clientX - g.lastX;
        const dy = e.clientY - g.lastY;
        g.lastX = e.clientX;
        g.lastY = e.clientY;
        this.panBy(dx, dy);
        return;
      }
      case 'stroke': {
        const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
        const events: PointerEvent[] = coalesced.length ? coalesced : [e];
        for (const ev of events) {
          const pt = this.clientToDoc(ev.clientX, ev.clientY);
          this.processStrokePoint(g, pt, this.eventPressure(ev, g.targetPressure));
        }
        if (g.dirty) this.requestRender();
        return;
      }
      case 'smudge': {
        const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
        const events: PointerEvent[] = coalesced.length ? coalesced : [e];
        for (const ev of events) this.processSmudgePoint(g, this.clientToDoc(ev.clientX, ev.clientY));
        if (g.changed) this.requestRender();
        return;
      }
      case 'liquify': {
        const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
        const events: PointerEvent[] = coalesced.length ? coalesced : [e];
        for (const ev of events) this.processLiquifyPoint(g, this.clientToDoc(ev.clientX, ev.clientY));
        if (g.changed) this.requestRender();
        return;
      }
      case 'blur': {
        const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
        const events: PointerEvent[] = coalesced.length ? coalesced : [e];
        for (const ev of events) this.processBlurPoint(g, this.clientToDoc(ev.clientX, ev.clientY));
        if (g.changed) this.requestRender();
        return;
      }
      case 'shape': {
        g.end = this.clientToDoc(e.clientX, e.clientY);
        g.shift = e.shiftKey;
        this.redrawShape(g);
        this.requestRender();
        return;
      }
      case 'gradient': {
        g.end = this.clientToDoc(e.clientX, e.clientY);
        g.shift = e.shiftKey;
        this.redrawGradient(g);
        this.requestRender();
        return;
      }
      case 'text-transform': {
        this.applyTextTransformInput(g, this.clientToDoc(e.clientX, e.clientY), e.shiftKey);
        return;
      }
      case 'select-new': {
        const pt = this.clientToDoc(e.clientX, e.clientY);
        if (g.lasso) {
          const last = g.points[g.points.length - 1];
          if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.25) g.points.push({ ...pt });
          if (g.points.length >= 3) this.setLassoSelection(g.points);
          this.requestRender();
          return;
        }
        const r = normRect(g.start, pt);
        const x = clamp(r.x, 0, this.width);
        const y = clamp(r.y, 0, this.height);
        const x2 = clamp(r.x + r.w, 0, this.width);
        const y2 = clamp(r.y + r.h, 0, this.height);
        this.selection = { x, y, w: x2 - x, h: y2 - y };
        this.requestRender();
        return;
      }
      case 'select-transform': {
        this.applyTransformInput(g, this.clientToDoc(e.clientX, e.clientY), e.shiftKey);
        return;
      }
      case 'rotate': {
        const canvas = this.viewCanvas;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const ang = Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2));
        let delta = ang - g.lastAngle;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        g.lastAngle = ang;
        this.rotateAt(e.clientX, e.clientY, delta);
        return;
      }
      case 'zoom-drag': {
        const deltaY = g.lastY - e.clientY;
        g.lastY = e.clientY;
        if (deltaY !== 0) this.zoomAt(e.clientX, e.clientY, clamp(Math.exp(deltaY * 0.006), 0.5, 2));
        return;
      }
      case 'resize-brush': {
        const maxSize = g.tool === 'smudge' || g.tool === 'blur' ? 240 : 320;
        const next = clamp(Math.round(g.startSize + (e.clientX - g.startX) * 0.4), 1, maxSize);
        this.callbacks.onResizeBrush?.(next, g.tool);
        return;
      }
      default:
        return;
    }
  }

  private onPointerUp = (e: PointerEvent) => {
    if (this.pointerHold && this.pointerHold.pointerId === e.pointerId) {
      this.clearPointerHoldTimer();
      this.pointerHold = null;
    }
    if (e.pointerType === 'touch') {
      this.onTouchPointerUp(e, false);
      return;
    }
    if (e.pointerType === 'pen') this.activePenPointers.delete(e.pointerId);
    this.handleGestureEnd(e);
    try {
      this.viewCanvas?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  private handleGestureEnd(e: PointerEvent) {
    const g = this.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    if (g.kind === 'stroke') {
      // Finalise with the exact pointer-up position. Stylus pointerup often
      // reports zero pressure; keep the last real pen pressure so the end cap
      // stays flush with the line instead of swelling into a blotch dot.
      const pt = this.clientToDoc(e.clientX, e.clientY);
      const finalPressure = e.pointerType === 'pen' ? g.targetPressure : this.eventPressure(e, g.targetPressure);
      this.processStrokePoint(g, pt, finalPressure, true);
    } else if (g.kind === 'smudge') {
      this.processSmudgePoint(g, this.clientToDoc(e.clientX, e.clientY));
    } else if (g.kind === 'liquify') {
      this.processLiquifyPoint(g, this.clientToDoc(e.clientX, e.clientY));
    } else if (g.kind === 'blur') {
      this.processBlurPoint(g, this.clientToDoc(e.clientX, e.clientY));
    } else if (g.kind === 'shape') {
      g.end = this.clientToDoc(e.clientX, e.clientY);
      this.redrawShape(g);
    } else if (g.kind === 'gradient') {
      g.end = this.clientToDoc(e.clientX, e.clientY);
      g.shift = e.shiftKey;
      this.redrawGradient(g);
    } else if (g.kind === 'text-transform') {
      this.applyTextTransformInput(g, this.clientToDoc(e.clientX, e.clientY), e.shiftKey);
    } else if (g.kind === 'select-new' && g.lasso) {
      const pt = this.clientToDoc(e.clientX, e.clientY);
      const last = g.points[g.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.5) g.points.push({ ...pt });
      if (g.points.length >= 3) this.setLassoSelection(g.points);
    } else if (g.kind === 'select-transform') {
      this.applyTransformInput(g, this.clientToDoc(e.clientX, e.clientY), e.shiftKey);
    }
    this.finishGesture();
  }

  private onPointerCancel = (e: PointerEvent) => {
    if (this.pointerHold && this.pointerHold.pointerId === e.pointerId) {
      this.clearPointerHoldTimer();
      this.pointerHold = null;
    }
    if (e.pointerType === 'touch') {
      this.onTouchPointerUp(e, true);
      return;
    }
    if (e.pointerType === 'pen') this.activePenPointers.delete(e.pointerId);
    const g = this.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    this.finishGesture();
  };

  private onTouchPointerUp(e: PointerEvent, canceled: boolean) {
    const s = this.touchSession;
    if (!s) {
      if (this.gesture && this.gesture.pointerId === e.pointerId) {
        if (canceled) this.cancelActiveGesture();
        else this.handleGestureEnd(e);
      }
      return;
    }
    const track = s.points.get(e.pointerId);
    if (track) this.updateTouchPoint(s, track, e.clientX, e.clientY);
    if (canceled) s.canceled = true;
    this.clearTouchLongPressTimer();
    s.longPressCandidate = false;
    const ownedGesture = !!this.gesture && this.gesture.pointerId === e.pointerId;
    if (ownedGesture) {
      if (canceled) this.cancelActiveGesture();
      else this.handleGestureEnd(e);
    }
    if (s.nav && (e.pointerId === s.nav.idA || e.pointerId === s.nav.idB)) {
      // Navigation ends once one of the two navigating fingers lifts; ignore remaining fingers.
      s.nav = null;
      s.primaryId = null;
    }
    s.points.delete(e.pointerId);
    try {
      this.viewCanvas?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (s.points.size > 0) return;

    // All fingers are up: detect two-finger undo / three-finger redo taps.
    const elapsed = s.multiStartedAt != null ? performance.now() - s.multiStartedAt : Number.POSITIVE_INFINITY;
    const isTap =
      !canceled &&
      !s.canceled &&
      !s.moved &&
      !s.hadLongPress &&
      !s.suppressTap &&
      s.maxCount >= 2 &&
      elapsed <= 520 &&
      s.maxMove <= 14;
    this.touchSession = null;
    if (!isTap) return;
    if (s.maxCount >= 3) {
      if (this.touchSettings.threeFingerRedo) this.redo();
    } else if (this.touchSettings.twoFingerUndo) {
      this.undo();
    }
  }

  private finishGesture() {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    switch (g.kind) {
      case 'stroke': {
        if (g.changed) {
          // Mixing strokes write directly into the working layer; only ordinary
          // strokes compose their preview buffer here.
          if (!g.mixer) this.flushStrokePreview(g);
          this.settleMixerStroke(g, false);
          // Alpha-locked, erasing, mixing and fully transparent strokes can be
          // visual no-ops. Don't pollute undo with unchanged pixels.
          const needsCheck = g.alphaLock || g.erase || g.color.a <= 0.003 || !!g.mixer;
          if (needsCheck && !this.canvasesDiffer(g.original, g.working)) {
            g.layer.canvas = g.original;
            this.requestRender();
            break;
          }
          const label = g.erase
            ? 'Eraser stroke'
            : g.mixer
              ? g.mixer.settings.colorMixing === 'pigment'
                ? 'Pigment mixing stroke'
                : 'Paint mixing stroke'
              : 'Brush stroke';
          this.pushHistory(label, g.prev, 0);
        } else {
          this.settleMixerStroke(g, false);
          g.layer.canvas = g.original;
          this.requestRender();
        }
        break;
      }
      case 'smudge': {
        if (g.changed) {
          this.pushHistory('Smudge stroke', g.prev, 0);
        } else {
          g.layer.canvas = g.original;
          this.requestRender();
        }
        break;
      }
      case 'liquify': {
        if (g.changed && this.canvasesDiffer(g.original, g.working)) {
          this.pushHistory('Liquify', g.prev, 0);
        } else {
          g.layer.canvas = g.original;
          this.requestRender();
        }
        break;
      }
      case 'blur': {
        if (g.changed) {
          this.pushHistory('Blur stroke', g.prev, 0);
        } else {
          g.layer.canvas = g.original;
          this.requestRender();
        }
        break;
      }
      case 'shape': {
        const dist = Math.hypot(g.end.x - g.start.x, g.end.y - g.start.y);
        if (dist < 1.5 || !g.changed) {
          g.layer.canvas = g.original;
          this.requestRender();
        } else {
          this.pushHistory('Shape', g.prev, 0);
        }
        break;
      }
      case 'gradient': {
        const dist = Math.hypot(g.end.x - g.start.x, g.end.y - g.start.y);
        if (dist < 1.5 || !g.changed) {
          g.layer.canvas = g.original;
          this.requestRender();
        } else {
          this.pushHistory('Gradient', g.prev, 0);
        }
        break;
      }
      case 'select-new': {
        if (!this.selection || this.selection.w < 3 || this.selection.h < 3) {
          this.restoreSelectionState(g.previous);
        } else {
          this.antsStart = performance.now();
        }
        this.emitDoc();
        this.requestRender();
        break;
      }
      case 'text-transform': {
        if (g.moved) {
          const label = g.mode === 'move' ? 'Move text' : g.mode === 'rotate' ? 'Rotate text' : 'Scale text';
          this.pushHistory(label, g.prev, 0);
        } else {
          g.layer.vectorText = g.original;
          g.layer.canvas = g.originalCanvas;
          this.requestRender();
        }
        break;
      }
      case 'select-transform': {
        if (g.moved) {
          if (g.homography) this.renderTransform(g, true);
          this.antsStart = performance.now();
          const label =
            g.mode === 'move'
              ? 'Move selection'
              : g.mode === 'rotate'
                ? 'Rotate selection'
                : g.mode === 'perspective'
                  ? 'Perspective transform'
                  : 'Scale selection';
          if (this.transformSession) {
            // Defer history until Done; Cancel restores the session baseline.
            this.transformSession.dirty = true;
            this.ghostKey = '';
            this.emitDoc();
            this.requestRender();
          } else {
            this.pushHistory(label, g.prev, 0);
          }
        } else {
          g.layer.canvas = g.original;
          this.restoreSelectionState(g.previousSel);
          this.emitDoc();
          this.requestRender();
        }
        break;
      }
      default:
        break;
    }
    this.updateCursor();
  }

  /* ---------------- Brush & eraser strokes ---------------- */

  private startStrokeGesture(e: PointerEvent, pt: Point, layer: InternalLayer) {
    const frame = this.getActiveFrame();
    const tool: StrokeTool = this.activeTool === 'eraser' ? 'eraser' : 'brush';
    const erase = tool === 'eraser';
    if (erase && layer.alphaLock) {
      this.callbacks.onToast?.('Alpha lock is on. Erasing is disabled for this layer.', 'info');
      return;
    }
    const prev = this.snapshot();
    const original = layer.canvas;
    const mixingStroke = !erase && !!this.brush.mixer?.enabled;
    const working = mixingStroke ? cloneCanvasFrequent(original) : cloneCanvas(original);
    layer.canvas = working;

    const stroke = this.ensureStroke();
    const sctx = stroke.ctx;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalAlpha = 1;
    sctx.globalCompositeOperation = 'source-over';
    sctx.shadowBlur = 0;
    sctx.shadowColor = 'transparent';
    sctx.clearRect(0, 0, this.width, this.height);

    const pressure = this.eventPressure(e, 0.5);
    let g: StrokeGesture;
    if (erase) {
      const er = this.eraser;
      g = {
        pendingStart: e.pointerType === 'pen' && e.pressure <= 0.001 && (er.pressureSize || er.pressureOpacity),
        kind: 'stroke',
        pointerId: e.pointerId,
        tool,
        prev,
        frame,
        layer,
        original,
        working,
        color: { r: 255, g: 255, b: 255, a: 1 },
        baseSize: er.size,
        opacity: er.opacity,
        flow: er.flow,
        spacing: er.spacing,
        jitter: 0,
        style: styleFromEraser(er),
        blend: 'source-over',
        pressureSize: er.pressureSize,
        pressureOpacity: er.pressureOpacity,
        erase: true,
        alphaLock: false,
        stabilizer: er.stabilizer,
        raw: { ...pt },
        smooth: { ...pt },
        smoothPrev: { ...pt },
        pressure,
        targetPressure: pressure,
        carry: 0,
        stampIndex: 0,
        changed: false,
        dirty: false,
      };
    } else {
      const b = this.brush;
      const mix = b.mixer?.enabled ? resolveMixer(b.mixer) : null;
      const carried = mix
        ? !mix.autoLoad && this.mixerReservoir
          ? { ...this.mixerReservoir }
          : { r: this.primary.r / 255, g: this.primary.g / 255, b: this.primary.b / 255, a: clamp(mix.load / 100, 0, 1) }
        : null;
      g = {
        pendingStart: e.pointerType === 'pen' && e.pressure <= 0.001 && (b.pressureSize || b.pressureOpacity),
        kind: 'stroke',
        pointerId: e.pointerId,
        tool,
        prev,
        frame,
        layer,
        original,
        working,
        color: { ...this.primary },
        baseSize: b.size,
        opacity: b.opacity,
        flow: b.flow,
        spacing: b.spacing,
        jitter: b.jitter,
        style: styleFromBrush(b),
        blend: b.blend,
        pressureSize: b.pressureSize,
        pressureOpacity: b.pressureOpacity,
        erase: false,
        alphaLock: layer.alphaLock,
        stabilizer: b.stabilizer,
        raw: { ...pt },
        smooth: { ...pt },
        smoothPrev: { ...pt },
        pressure,
        targetPressure: pressure,
        carry: 0,
        stampIndex: 0,
        changed: false,
        dirty: false,
        ...(mix && carried
          ? {
              mixer: {
                settings: mix,
                carriedR: carried.r,
                carriedG: carried.g,
                carriedB: carried.b,
                carriedA: carried.a,
                lastX: 0,
                lastY: 0,
                hasLast: false,
                prevReservoir: this.mixerReservoir ? { ...this.mixerReservoir } : null,
                emittedMix: false,
                lastMixEmit: 0,
              },
            }
          : {}),
      };
    }
    this.gesture = g;

    // Initial dab right under the pointer for a responsive start. If a stylus
    // reports no pressure yet on pointerdown, defer the first dab until the
    // first real pressure sample so the cap matches the stroke body instead of
    // stamping an oversized blotch dot.
    if (g.pendingStart) {
      g.dirty = false;
    } else if (g.mixer) {
      this.mixerDab(g, pt.x, pt.y, g.pressure);
      g.changed = true;
      g.dirty = false;
    } else {
      const r = effectiveRadius(g.baseSize, g.pressure, g.pressureSize);
      this.stampBuffer(g, pt.x, pt.y, r, g.pressure);
      g.changed = true;
      g.dirty = true;
    }
    this.requestRender();
  }

  private stampBuffer(g: StrokeGesture, x: number, y: number, r: number, pressure: number) {
    const sctx = this.strokeCtx;
    if (!sctx) return;
    const flow = effectiveFlow(g.flow, pressure, g.pressureOpacity);
    sctx.globalAlpha = flow;
    sctx.globalCompositeOperation = 'source-over';
    sctx.shadowBlur = 0;
    sctx.shadowColor = 'transparent';
    // small random seed for textured tips
    g.stampIndex++;
    const seed = (g.stampIndex * 2654435761) >>> 0;
    let sx = x;
    let sy = y;
    let sr = r;
    if (g.jitter > 0.001) {
      const amount = clamp(g.jitter, 0, 1) * r * 1.05;
      sx += (Math.random() - 0.5) * 2 * amount;
      sy += (Math.random() - 0.5) * 2 * amount;
      sr *= 1 + (Math.random() - 0.5) * 0.28 * clamp(g.jitter, 0, 1);
    }
    stampWithSymmetry(
      sctx,
      this.width,
      this.height,
      this.symmetryMode,
      this.symmetryCount,
      sx,
      sy,
      sr,
      g.color,
      g.style,
      seed,
    );
    sctx.globalAlpha = 1;
  }

  private processStrokePoint(g: StrokeGesture, raw: Point, pressure: number, final = false) {
    const pendingStartAt = g.pendingStart ? { ...g.raw } : null;
    g.raw = raw;
    g.targetPressure = clamp(pressure, 0.02, 1);
    if (pendingStartAt) {
      // First real pressure sample: lay the starting dab with the same pressure
      // as the line body, then snap pressure to it so there is no taper blob.
      g.pendingStart = false;
      g.pressure = g.targetPressure;
      if (g.mixer) {
        this.mixerDab(g, pendingStartAt.x, pendingStartAt.y, g.pressure);
        g.changed = true;
      } else {
        const startR = effectiveRadius(g.baseSize, g.pressure, g.pressureSize);
        this.stampBuffer(g, pendingStartAt.x, pendingStartAt.y, startR, g.pressure);
        g.changed = true;
        g.dirty = true;
      }
    }
    const factor = final ? 1 : 1 - clamp(g.stabilizer, 0, 0.95) * 0.94;
    g.smoothPrev = { ...g.smooth };
    g.smooth = {
      x: g.smooth.x + (raw.x - g.smooth.x) * factor,
      y: g.smooth.y + (raw.y - g.smooth.y) * factor,
    };
    g.pressure += (g.targetPressure - g.pressure) * (final ? 1 : 0.45);
    const from = g.smoothPrev;
    const to = g.smooth;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) return;
    // Multi-copy symmetry multiplies the pixel work of every mixing dab. Scale
    // dab spacing by sqrt(copies) for 3+ copies so radial/4-way wet strokes
    // keep a similar cost per frame while preserving a dense, smooth trail.
    let symmetryDabScale = 1;
    if (g.mixer) {
      const copies =
        this.symmetryMode === 'off'
          ? 1
          : this.symmetryMode === 'x' || this.symmetryMode === 'y'
            ? 2
            : this.symmetryMode === 'quad'
              ? 4
              : Math.max(2, Math.min(12, Math.round(this.symmetryCount)));
      if (copies > 2) symmetryDabScale = Math.sqrt(copies);
    }
    let traveled = 0;
    let guard = 0;
    while (guard++ < 2000) {
      const pr = g.pressure;
      const r = effectiveRadius(g.baseSize, pr, g.pressureSize);
      const step = Math.max(0.8, r * 2 * clamp(g.spacing, 0.02, 1) * symmetryDabScale);
      if (g.carry + (dist - traveled) < step) break;
      const need = step - g.carry;
      traveled += need;
      const t = clamp(traveled / dist, 0, 1);
      const x = from.x + dx * t;
      const y = from.y + dy * t;
      if (g.mixer) this.mixerDab(g, x, y, pr);
      else this.stampBuffer(g, x, y, r, pr);
      g.carry = 0;
    }
    g.carry += dist - traveled;
    if (g.carry > 400) g.carry = 0;
    g.changed = true;
    if (!g.mixer) g.dirty = true;
  }

  /* ---------------- Wet paint-mixing brush ---------------- */

  /**
   * Deposit the currently carried paint for one dab at `(x, y)`. The pickup
   * pass has already updated the reservoir; this loops the dab footprint and
   * blends each pixel using the selected colour model.
   */
  /** Refill the radial coverage LUT only when hardness or tip shape changes. */
  private fillMixCoverage(hardness: number, tip: string) {
    const h = clamp(hardness, 0, 1);
    if (this.mixCovHardness === h && this.mixCovTip === tip) return;
    this.mixCovHardness = h;
    this.mixCovTip = tip;
    const lut = this.mixCovLut;
    if (h >= 0.985) {
      lut.fill(1, 0, COV_LUT_SIZE + 1);
      lut[COV_LUT_SIZE] = 0;
      return;
    }
    const solid = h * 0.72;
    const pow = tip === 'soft' ? 1.65 : 1.35;
    const inv = 1 / (1 - solid);
    for (let i = 0; i <= COV_LUT_SIZE; i++) {
      const d = Math.sqrt(i / COV_LUT_SIZE);
      lut[i] = d <= solid ? 1 : Math.pow(1 - (d - solid) * inv, pow);
    }
    lut[COV_LUT_SIZE] = 0;
  }

  /**
   * Deposit the currently carried paint for one dab at `(x, y)`. The pickup
   * pass has already updated the reservoir; this loops the dab footprint once,
   * using a radial coverage LUT, a sparse local-field sampler, precomputed
   * bilinear weights and a fast path for opaque pixels in the selected colour
   * model so large wet strokes stay inside the frame budget.
   */
  private mixerDepositAt(
    g: StrokeGesture,
    s: MixerStrokeState,
    x: number,
    y: number,
    radius: number,
    seed: number,
    pressure: number,
  ) {
    const wctx = g.working.getContext('2d');
    if (!wctx) return;
    const settings = s.settings;
    const carriedA = s.carriedA < 0 ? 0 : s.carriedA > 1 ? 1 : s.carriedA;
    if (carriedA <= 0.0004) return;
    const cr = clamp01(s.carriedR);
    const cg = clamp01(s.carriedG);
    const cb = clamp01(s.carriedB);
    const W = this.width;
    const H = this.height;
    const flat = g.style.tip === 'flat';
    const ang = flat ? (g.style.angle * Math.PI) / 180 : 0;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const flatness = clamp(g.style.flatness, 0.08, 1);
    const invFlat = 1 / flatness;
    const ex = flat ? Math.abs(ca) * radius + Math.abs(sa) * radius * flatness : radius;
    const ey = flat ? Math.abs(sa) * radius + Math.abs(ca) * radius * flatness : radius;
    let x0 = Math.max(0, Math.floor(x - ex - 1));
    let y0 = Math.max(0, Math.floor(y - ey - 1));
    let x1 = Math.min(W, Math.ceil(x + ex + 1));
    let y1 = Math.min(H, Math.ceil(y + ey + 1));
    const sel = this.selection;
    if (sel) {
      x0 = Math.max(x0, Math.floor(sel.x));
      y0 = Math.max(y0, Math.floor(sel.y));
      x1 = Math.min(x1, Math.ceil(sel.x + sel.w));
      y1 = Math.min(y1, Math.ceil(sel.y + sel.h));
    }
    if (x1 <= x0 || y1 <= y0) return;
    const bw = x1 - x0;
    const bh = y1 - y0;
    const img = wctx.getImageData(x0, y0, bw, bh);
    const data = img.data;
    const texAmt = clamp(g.style.texture, 0, 1);
    const textured = texAmt > 0.001;
    const flow = effectiveFlow(g.flow, pressure, g.pressureOpacity);
    const master = clamp(g.opacity, 0, 1);
    const diffusion = clamp(settings.diffusion / 100, 0, 1);
    const cfg = { perceptualStrength: settings.perceptual / 100, hueBlend: settings.hueBlend / 100 };
    const out = MIX_PIXEL_OUT;
    const wetMix = settings.mixWithCanvas;
    const mode = settings.colorMixing;
    const alphaLock = g.alphaLock;
    const selMask = this.selectionMask;
    const invR2 = 1 / (radius * radius);
    const covLut = this.mixCovLut;
    const grainLut = getMixGrainLut();
    const grainOx = (seed * 13) & 255;
    const grainOy = (seed * 7) & 255;
    const needGrain = textured;
    const wetAmt = clamp01((settings.wet / 100) * 0.85 + 0.15);
    const diffBase = diffusion * (0.16 + 0.42 * wetAmt);
    const flowFactor = flow * carriedA * master;

    // Grain x-index per column once per dab instead of per pixel.
    let grainX: Uint8Array | null = null;
    if (needGrain) {
      const gx = new Uint8Array(bw);
      for (let xx = 0; xx < bw; xx++) gx[xx] = ((((x0 + xx) * 0.55) | 0) + grainOx) & 255;
      grainX = gx;
    }

    // Real-time local paint field: a small, softly blurred colour grid sampled
    // sparsely from the canvas under this dab. Feeding it into the carried
    // paint per pixel lets adjacent colours melt together inside the brush
    // footprint as the pointer moves, instead of only blending along the
    // reservoir trail.
    let blurW = 0;
    let blurH = 0;
    let blurCell = 1;
    let blurGrid: Float32Array | null = null;
    if (diffusion > 0.001) {
      blurCell = Math.max(3, Math.min(14, Math.round(radius * 0.22)));
      blurW = Math.max(1, Math.ceil(bw / blurCell));
      blurH = Math.max(1, Math.ceil(bh / blurCell));
      const cellCount = blurW * blurH;
      const sums = new Float32Array(cellCount * 4);
      const fieldStride = Math.max(1, Math.floor(blurCell / 3));
      for (let gy = 0; gy < blurH; gy++) {
        const yStart = gy * blurCell;
        const yEnd = Math.min(bh, yStart + blurCell);
        for (let gx = 0; gx < blurW; gx++) {
          const xStart = gx * blurCell;
          const xEnd = Math.min(bw, xStart + blurCell);
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let sa = 0;
          for (let yy = yStart; yy < yEnd; yy += fieldStride) {
            const row = yy * bw;
            const docY = y0 + yy;
            for (let xx = xStart; xx < xEnd; xx += fieldStride) {
              if (selMask && !selMask[docY * W + x0 + xx]) continue;
              const idx = (row + xx) * 4;
              const pa = data[idx + 3] * MIX_ONE_255;
              if (pa <= 0.004) continue;
              sr += data[idx] * MIX_ONE_255 * pa;
              sg += data[idx + 1] * MIX_ONE_255 * pa;
              sb += data[idx + 2] * MIX_ONE_255 * pa;
              sa += pa;
            }
          }
          const c = (gy * blurW + gx) * 4;
          sums[c] = sr;
          sums[c + 1] = sg;
          sums[c + 2] = sb;
          sums[c + 3] = sa;
        }
      }
      blurGrid = new Float32Array(cellCount * 4);
      for (let gy = 0; gy < blurH; gy++) {
        for (let gx = 0; gx < blurW; gx++) {
          let rr = 0;
          let gg = 0;
          let bb = 0;
          let aa = 0;
          for (let oy = -1; oy <= 1; oy++) {
            const ny = gy + oy < 0 ? 0 : gy + oy >= blurH ? blurH - 1 : gy + oy;
            const nrow = ny * blurW * 4;
            for (let ox = -1; ox <= 1; ox++) {
              const nx = gx + ox < 0 ? 0 : gx + ox >= blurW ? blurW - 1 : gx + ox;
              const c = nrow + nx * 4;
              rr += sums[c];
              gg += sums[c + 1];
              bb += sums[c + 2];
              aa += sums[c + 3];
            }
          }
          const c = (gy * blurW + gx) * 4;
          blurGrid[c] = rr;
          blurGrid[c + 1] = gg;
          blurGrid[c + 2] = bb;
          blurGrid[c + 3] = aa;
        }
      }
    }

    // Local paint field mapped to nearest field cells. Each cell gets one
    // carried colour (constant without diffusion), plus pre-quantized cache
    // keys and 8-bit carried bytes so the per-pixel loop only touches compact
    // typed arrays.
    let fieldCol: Int32Array | null = null;
    if (blurGrid) {
      fieldCol = new Int32Array(bw);
      for (let xx = 0; xx < bw; xx++) {
        const cx = (xx / blurCell) | 0;
        fieldCol[xx] = cx < blurW ? cx : blurW - 1;
      }
    }
    const cells = blurGrid ? blurW * blurH : 1;
    const cellLR = new Float32Array(cells);
    const cellLG = new Float32Array(cells);
    const cellLB = new Float32Array(cells);
    const cellR8 = new Uint8Array(cells);
    const cellG8 = new Uint8Array(cells);
    const cellB8 = new Uint8Array(cells);
    const cellKey2 = new Int32Array(cells);
    const cellTint = diffBase * 0.72;
    for (let c = 0; c < cells; c++) {
      let lr = cr;
      let lg = cg;
      let lb = cb;
      if (blurGrid) {
        const k = c * 4;
        const aa = blurGrid[k + 3];
        if (aa > 0.02) {
          const inv = 1 / aa;
          lr = cr + (blurGrid[k] * inv - cr) * cellTint;
          lg = cg + (blurGrid[k + 1] * inv - cg) * cellTint;
          lb = cb + (blurGrid[k + 2] * inv - cb) * cellTint;
        }
      }
      lr = lr < 0 ? 0 : lr > 1 ? 1 : lr;
      lg = lg < 0 ? 0 : lg > 1 ? 1 : lg;
      lb = lb < 0 ? 0 : lb > 1 ? 1 : lb;
      cellLR[c] = lr;
      cellLG[c] = lg;
      cellLB[c] = lb;
      cellR8[c] = (lr * 255 + 0.5) | 0;
      cellG8[c] = (lg * 255 + 0.5) | 0;
      cellB8[c] = (lb * 255 + 0.5) | 0;
      cellKey2[c] = ((lr * 127 + 0.5) | 0) | (((lg * 127 + 0.5) | 0) << 7) | (((lb * 127 + 0.5) | 0) << 14);
    }

    // Per-dab opaque-result cache. Keys combine destination colour, 7-bit
    // quantized coverage and 7-bit quantized carried colour; on solid fills
    // almost every pixel after the first few is a cache hit.
    let stamp = ++this.mixCacheStamp;
    if (stamp >= 0x7fffffff) {
      this.mixCacheGen.fill(0);
      this.mixCacheStamp = 1;
      stamp = 1;
    }
    const cacheK1 = this.mixCacheK1;
    const cacheK2 = this.mixCacheK2;
    const cacheRgb = this.mixCacheRgb;
    const cacheGen = this.mixCacheGen;
    // Grain is only needed when the tip is actually textured; the diffusion
    // tint now lives on smoothed field cells.
    for (let yy = 0; yy < bh; yy++) {
      const docY = y0 + yy;
      const dy = docY + 0.5 - y;
      const rowCellBase = fieldCol ? ((yy / blurCell) | 0) * blurW : 0;
      const grainRowShift = textured ? (((((docY * 0.55) | 0) + grainOy) & 255) << 8) : 0;
      const rowBase = docY * W + x0;
      for (let xx = 0; xx < bw; xx++) {
        if (selMask && !selMask[rowBase + xx]) continue;
        const dx = x0 + xx + 0.5 - x;
        let lx = dx;
        let ly = dy;
        if (flat) {
          const rx = dx * ca + dy * sa;
          const ry = -dx * sa + dy * ca;
          lx = rx;
          ly = ry * invFlat;
        }
        const q = (lx * lx + ly * ly) * invR2;
        if (q >= 1) continue;
        let cov = covLut[(q * COV_LUT_SIZE) | 0];
        if (cov <= 0.0005) continue;
        if (textured) {
          const gr = grainLut[(grainX as Uint8Array)[xx] | grainRowShift];
          const tc = 1 - texAmt * (0.25 + 0.85 * gr);
          if (tc <= 0) continue;
          cov *= tc;
        }
        let t = cov * flowFactor;
        if (t > 1) t = 1;
        if (t <= 0.0005) continue;

        const idx = (yy * bw + xx) * 4;
        const a8 = data[idx + 3];
        if (alphaLock && a8 === 0) continue;
        const cell = fieldCol ? rowCellBase + fieldCol[xx] : 0;

        if (wetMix) {
          if (a8 === 0) {
            // Transparent destination: deposit carried paint with alpha t.
            data[idx] = cellR8[cell];
            data[idx + 1] = cellG8[cell];
            data[idx + 2] = cellB8[cell];
            data[idx + 3] = (t * 255 + 0.5) | 0;
            continue;
          }
          if (a8 === 255 && !alphaLock) {
            // Opaque destination: the premultiplied volume rule reduces to a
            // straight colour blend with alpha 1 (alpha byte stays 255).
            if (mode === 'regular') {
              const pr0 = data[idx] * MIX_ONE_255;
              const pg0 = data[idx + 1] * MIX_ONE_255;
              const pb0 = data[idx + 2] * MIX_ONE_255;
              const lr0 = cellLR[cell];
              const lg0 = cellLG[cell];
              const lb0 = cellLB[cell];
              data[idx] = toByte(pr0 + (lr0 - pr0) * t);
              data[idx + 1] = toByte(pg0 + (lg0 - pg0) * t);
              data[idx + 2] = toByte(pb0 + (lb0 - pb0) * t);
              continue;
            }
            const tq = t >= 1 ? 127 : (t * 128) | 0;
            const key1 = (data[idx] | (data[idx + 1] << 8) | (data[idx + 2] << 16)) | (tq << 24);
            const key2 = cellKey2[cell];
            const mi = (Math.imul(key1 ^ Math.imul(key2, 0x9e3779b1), 0x85ebca6b) >>> 18) & 16383;
            if (cacheGen[mi] === stamp && cacheK1[mi] === key1 && cacheK2[mi] === key2) {
              const packed = cacheRgb[mi];
              data[idx] = packed & 255;
              data[idx + 1] = (packed >>> 8) & 255;
              data[idx + 2] = (packed >>> 16) & 255;
              continue;
            }
            const pr = data[idx] * MIX_ONE_255;
            const pg = data[idx + 1] * MIX_ONE_255;
            const pb = data[idx + 2] * MIX_ONE_255;
            const tc = (tq + 0.5) * (1 / 128);
            mixStraightInto(pr, pg, pb, cellLR[cell], cellLG[cell], cellLB[cell], tc, mode, cfg, MIX_STRAIGHT_OUT);
            const r8 = toByte(MIX_STRAIGHT_OUT[0]);
            const g8 = toByte(MIX_STRAIGHT_OUT[1]);
            const b8 = toByte(MIX_STRAIGHT_OUT[2]);
            data[idx] = r8;
            data[idx + 1] = g8;
            data[idx + 2] = b8;
            cacheGen[mi] = stamp;
            cacheK1[mi] = key1;
            cacheK2[mi] = key2;
            cacheRgb[mi] = r8 | (g8 << 8) | (b8 << 16);
            continue;
          }
          const pa = a8 * MIX_ONE_255;
          const pr = data[idx] * MIX_ONE_255;
          const pg = data[idx + 1] * MIX_ONE_255;
          const pb = data[idx + 2] * MIX_ONE_255;
          mixPremultipliedPixel(pr * pa, pg * pa, pb * pa, pa, cellLR[cell], cellLG[cell], cellLB[cell], 1, t, mode, cfg, out);
          const mixedA = out[3];
          const invM = 1 / (mixedA > 1e-5 ? mixedA : 1e-5);
          const outA = alphaLock ? pa : mixedA;
          data[idx] = toByte(out[0] * invM);
          data[idx + 1] = toByte(out[1] * invM);
          data[idx + 2] = toByte(out[2] * invM);
          data[idx + 3] = toByte(outA);
        } else {
          const pa = a8 * MIX_ONE_255;
          const pr = data[idx] * MIX_ONE_255;
          const pg = data[idx + 1] * MIX_ONE_255;
          const pb = data[idx + 2] * MIX_ONE_255;
          const lr = cellLR[cell];
          const lg = cellLG[cell];
          const lb = cellLB[cell];
          const paintA = alphaLock ? t * pa : t;
          const outA = paintA + pa * (1 - paintA);
          if (outA <= 1e-5) continue;
          const invOut = 1 / outA;
          const keep = pa * (1 - paintA);
          data[idx] = toByte((lr * paintA + pr * keep) * invOut);
          data[idx + 1] = toByte((lg * paintA + pg * keep) * invOut);
          data[idx + 2] = toByte((lb * paintA + pb * keep) * invOut);
          data[idx + 3] = toByte(alphaLock ? pa : outA);
        }
      }
    }
    wctx.putImageData(img, x0, y0);


  }

  /**
   * One wet-mixing dab:
   *  1. sample the paint under the tip (weighted by the dab's falloff),
   *  2. let the reservoir pick colour up and mix it in the chosen colour model,
   *  3. decay carried load with Paint carry,
   *  4. deposit the carried mixture with wet-mix or plain over blending.
   */
  private mixerDab(g: StrokeGesture, x: number, y: number, pressure: number) {
    const s = g.mixer;
    if (!s) return;
    const wctx = g.working.getContext('2d');
    if (!wctx) return;
    const settings = s.settings;
    const W = this.width;
    const H = this.height;
    let radius = effectiveRadius(g.baseSize, pressure, g.pressureSize);
    if (radius < 0.35) return;
    this.fillMixCoverage(g.style.hardness, g.style.tip);
    const covLut = this.mixCovLut;

    // Deterministic jitter so tests and timelapse replays are reproducible.
    g.stampIndex++;
    const seed = g.stampIndex;
    let sx = x;
    let sy = y;
    if (g.jitter > 0.001) {
      const rnd = (k: number) => mixerGrain(seed * 17.13 + k * 3.71, k * 11.9, seed);
      const amount = clamp(g.jitter, 0, 1) * radius * 1.05;
      sx += (rnd(1) - 0.5) * 2 * amount;
      sy += (rnd(2) - 0.5) * 2 * amount;
      radius *= 1 + (rnd(3) - 0.5) * 0.28 * clamp(g.jitter, 0, 1);
    }

    /* -------- 1. weighted pick-up from the active layer -------- */
    let pickedR = 0;
    let pickedG = 0;
    let pickedB = 0;
    let pickedA = 0;
    let sampledComposite = false;
    if (settings.sampleAllLayers && !g.erase) {
      const sample = this.sampleCompositePoint({ x: sx, y: sy });
      if (sample.a > 0.004) {
        pickedR = sample.r * MIX_ONE_255;
        pickedG = sample.g * MIX_ONE_255;
        pickedB = sample.b * MIX_ONE_255;
        pickedA = sample.a;
        sampledComposite = true;
      }
    }
    if (!sampledComposite) {
      const flat = g.style.tip === 'flat';
      const ang = flat ? (g.style.angle * Math.PI) / 180 : 0;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const flatness = clamp(g.style.flatness, 0.08, 1);
      const invFlat = 1 / flatness;
      const ex = flat ? Math.abs(ca) * radius + Math.abs(sa) * radius * flatness : radius;
      const ey = flat ? Math.abs(sa) * radius + Math.abs(ca) * radius * flatness : radius;
      let x0 = Math.max(0, Math.floor(sx - ex - 1));
      let y0 = Math.max(0, Math.floor(sy - ey - 1));
      let x1 = Math.min(W, Math.ceil(sx + ex + 1));
      let y1 = Math.min(H, Math.ceil(sy + ey + 1));
      const sel = this.selection;
      if (sel) {
        x0 = Math.max(x0, Math.floor(sel.x));
        y0 = Math.max(y0, Math.floor(sel.y));
        x1 = Math.min(x1, Math.ceil(sel.x + sel.w));
        y1 = Math.min(y1, Math.ceil(sel.y + sel.h));
      }
      if (x1 > x0 && y1 > y0) {
        const bw = x1 - x0;
        const bh = y1 - y0;
        const img = wctx.getImageData(x0, y0, bw, bh);
        const data = img.data;
        const texAmt = clamp(g.style.texture, 0, 1);
        const textured = texAmt > 0.001;
        const selMask = this.selectionMask;
        const invR2 = 1 / (radius * radius);
        // Large footprints are sampled on a coarse grid (about 15 taps across
        // the diameter); colour averages are indistinguishable and this cuts
        // pick-up work by an order of magnitude for big brushes.
        const stride = radius >= 10 ? Math.max(1, Math.floor(radius / 7)) : 1;
        const grainLut = getMixGrainLut();
        const grainOx = (seed * 13) & 255;
        const grainOy = (seed * 7) & 255;
        let covSum = 0;
        let pickedAlphaSum = 0;
        let wr = 0;
        let wg = 0;
        let wb = 0;
        let wa = 0;
        for (let yy = 0; yy < bh; yy += stride) {
          const docY = y0 + yy;
          const dy = docY + 0.5 - sy;
          const gyi = (((docY * 0.55) | 0) + grainOy) & 255;
          const grainShift = gyi << 8;
          for (let xx = 0; xx < bw; xx += stride) {
            const docX = x0 + xx;
            if (selMask && !selMask[docY * W + docX]) continue;
            const dx = docX + 0.5 - sx;
            let lx = dx;
            let ly = dy;
            if (flat) {
              const rx = dx * ca + dy * sa;
              const ry = -dx * sa + dy * ca;
              lx = rx;
              ly = ry * invFlat;
            }
            const q = (lx * lx + ly * ly) * invR2;
            if (q >= 1) continue;
            let cov = covLut[(q * COV_LUT_SIZE) | 0];
            if (cov <= 0.0005) continue;
            if (textured) {
              const gr = grainLut[((((docX * 0.55) | 0) + grainOx) & 255) | grainShift];
              const tc = 1 - texAmt * (0.25 + 0.85 * gr);
              if (tc <= 0) continue;
              cov *= tc;
            }
            covSum += cov;
            const idx = (yy * bw + xx) * 4;
            const pa = data[idx + 3] * MIX_ONE_255;
            pickedAlphaSum += pa * cov;
            if (pa <= 0.004) continue;
            const w = cov * pa;
            wr += data[idx] * MIX_ONE_255 * w;
            wg += data[idx + 1] * MIX_ONE_255 * w;
            wb += data[idx + 2] * MIX_ONE_255 * w;
            wa += w;
          }
        }
        if (wa > 1e-5) {
          pickedR = wr / wa;
          pickedG = wg / wa;
          pickedB = wb / wa;
        }
        pickedA = covSum > 1e-6 ? pickedAlphaSum / covSum : 0;
      }
    }

    /* -------- 2. reservoir pick-up and colour blend -------- */
    const diameter = Math.max(1, radius * 2);
    const dist = s.hasLast ? Math.hypot(sx - s.lastX, sy - s.lastY) : 0;
    const pickupRate = mixerPickupRate(dist, diameter, settings, !s.hasLast);
    const retention = s.hasLast ? mixerLoadRetention(dist, diameter, settings) : 1;
    const oldA = clamp01(s.carriedA * retention);
    let newR = s.carriedR;
    let newG = s.carriedG;
    let newB = s.carriedB;
    let newA = oldA;
    if (pickedA > 0.001 && pickupRate > 0.0005) {
      const mixAmt = clamp(settings.mix, 0, 100) / 100;
      const tPick = clamp(pickupRate * mixAmt, 0, 1);
      const cfg = { perceptualStrength: settings.perceptual / 100, hueBlend: settings.hueBlend / 100 };
      const out = MIX_PIXEL_OUT;
      mixPremultipliedPixel(
        s.carriedR * oldA,
        s.carriedG * oldA,
        s.carriedB * oldA,
        oldA,
        pickedR,
        pickedG,
        pickedB,
        1,
        tPick,
        settings.colorMixing,
        cfg,
        out,
      );
      const mixedA = out[3];
      if (mixedA > 1e-5) {
        const invM = 1 / mixedA;
        newR = out[0] * invM;
        newG = out[1] * invM;
        newB = out[2] * invM;
      }
      const gain = pickupRate * pickedA * (1 - oldA);
      newA = clamp01(mixedA + gain);
    }
    s.carriedR = clamp01(newR);
    s.carriedG = clamp01(newG);
    s.carriedB = clamp01(newB);
    s.carriedA = clamp01(newA);
    s.lastX = sx;
    s.lastY = sy;
    s.hasLast = true;

    // Stream the live reservoir colour to the UI (throttled) so the brush
    // indicator and colour square show what the brush is carrying right now.
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!s.emittedMix || now - s.lastMixEmit >= 45) {
      s.emittedMix = true;
      s.lastMixEmit = now;
      this.callbacks.onMixColor?.({
        r: Math.round(clamp01(s.carriedR) * 255),
        g: Math.round(clamp01(s.carriedG) * 255),
        b: Math.round(clamp01(s.carriedB) * 255),
        a: clamp(0.35 + 0.65 * s.carriedA, 0.2, 1),
      });
    }

    /* -------- 3. deposit the carried paint -------- */
    const transforms = symmetryTransforms(this.symmetryMode, this.symmetryCount);
    transforms.forEach((t, i) => {
      if (i === 0) {
        this.mixerDepositAt(g, s, sx, sy, radius, seed, pressure);
      } else {
        const p = symmetryPoint(t, W, H, sx, sy);
        this.mixerDepositAt(g, s, p.x, p.y, radius, seed, pressure);
      }
    });
  }

  /** Remember or discard the reservoir at the end of a mixing stroke. */
  private settleMixerStroke(g: StrokeGesture, canceled = false) {
    const s = g.mixer;
    if (!s) return;
    this.callbacks.onMixColor?.(null);
    if (canceled) {
      this.mixerReservoir = s.prevReservoir ? { ...s.prevReservoir } : null;
      return;
    }
    if (s.settings.autoClean) {
      this.mixerReservoir = null;
    } else {
      this.mixerReservoir = { r: s.carriedR, g: s.carriedG, b: s.carriedB, a: s.carriedA };
    }
  }

  /** Clear any paint remembered between mixing strokes. */
  cleanMixerReservoir() {
    this.mixerReservoir = null;
  }

  private canvasesDiffer(a: HTMLCanvasElement, b: HTMLCanvasElement): boolean {
    const actx = a.getContext('2d');
    const bctx = b.getContext('2d');
    if (!actx || !bctx) return true;
    const da = actx.getImageData(0, 0, this.width, this.height).data;
    const db = bctx.getImageData(0, 0, this.width, this.height).data;
    const ua = new Uint32Array(da.buffer, da.byteOffset, da.byteLength >> 2);
    const ub = new Uint32Array(db.buffer, db.byteOffset, db.byteLength >> 2);
    for (let i = 0; i < ua.length; i++) {
      if (ua[i] !== ub[i]) return true;
    }
    return false;
  }

  private flushStrokePreview(g: StrokeGesture) {
    const wctx = g.working.getContext('2d')!;
    const stroke = this.strokeCanvas;
    wctx.save();
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.globalAlpha = 1;
    wctx.globalCompositeOperation = 'source-over';
    wctx.shadowBlur = 0;
    wctx.shadowColor = 'transparent';
    wctx.clearRect(0, 0, this.width, this.height);
    wctx.drawImage(g.original, 0, 0);
    if (stroke) {
      wctx.save();
      if (this.selection) this.clipSelection(wctx);
      wctx.globalAlpha = clamp(g.opacity, 0, 1);
      if (g.erase) wctx.globalCompositeOperation = 'destination-out';
      else wctx.globalCompositeOperation = g.alphaLock ? 'source-atop' : g.blend;
      wctx.drawImage(stroke, 0, 0);
      wctx.restore();
    }
    wctx.restore();
    g.dirty = false;
  }

  /* ---------------- Smudge ---------------- */

  private sampleCompositePoint(pt: Point): ColorValue {
    const comp = this.ensureComp();
    const frame = this.getActiveFrame();
    this.renderFrameTo(frame, comp.getContext('2d')!);
    const cctx = comp.getContext('2d')!;
    const x = clamp(Math.round(pt.x), 0, this.width - 1);
    const y = clamp(Math.round(pt.y), 0, this.height - 1);
    const d = cctx.getImageData(x, y, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  }

  private startSmudgeGesture(e: PointerEvent, pt: Point, layer: InternalLayer) {
    if (layer.alphaLock) {
      this.callbacks.onToast?.('Alpha lock is on. Smudging is disabled for this layer.', 'info');
      return;
    }
    const prev = this.snapshot();
    const original = layer.canvas;
    const working = cloneCanvas(original);
    layer.canvas = working;
    const carried = this.sampleCompositePoint(pt);
    const g: SmudgeGesture = {
      kind: 'smudge',
      pointerId: e.pointerId,
      prev,
      frame: this.getActiveFrame(),
      layer,
      original,
      working,
      last: { ...pt },
      carry: 0,
      carried,
      size: this.smudge.size,
      strength: clamp(this.smudge.strength, 0.05, 1),
      changed: false,
    };
    this.gesture = g;
    this.smudgeDab(g, pt.x, pt.y);
    g.changed = true;
    this.requestRender();
  }

  private smudgeDab(g: SmudgeGesture, x: number, y: number) {
    const wctx = g.working.getContext('2d')!;
    const r = Math.max(2, g.size / 2);
    // pick up color from the layer under the cursor
    const sx = clamp(Math.round(x - 2), 0, this.width - 1);
    const sy = clamp(Math.round(y - 2), 0, this.height - 1);
    try {
      const w = Math.min(5, this.width - sx);
      const h = Math.min(5, this.height - sy);
      const d = wctx.getImageData(sx, sy, w, h).data;
      let rr = 0;
      let gg = 0;
      let bb = 0;
      let aa = 0;
      let wsum = 0;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3] / 255;
        if (a <= 0.01) continue;
        rr += d[i] * a;
        gg += d[i + 1] * a;
        bb += d[i + 2] * a;
        aa += a;
        wsum += a;
      }
      if (wsum > 0.02) {
        const k = 0.38;
        g.carried.r += (rr / wsum - g.carried.r) * k;
        g.carried.g += (gg / wsum - g.carried.g) * k;
        g.carried.b += (bb / wsum - g.carried.b) * k;
        g.carried.a += (Math.max(0.25, aa / ((d.length / 4) || 1)) - g.carried.a) * k;
      }
    } catch {
      /* sampling can fail on tainted canvases; imported images are local so this is rare */
    }
    if (g.carried.a <= 0.02) return;
    const c = g.carried;
    wctx.save();
    if (this.selection) this.clipSelection(wctx);
    wctx.globalAlpha = clamp(g.strength * 0.55, 0.02, 1);
    for (const t of symmetryTransforms(this.symmetryMode, this.symmetryCount)) {
      const p = t.mx === 1 && t.my === 1 && t.rotation === 0 ? { x, y } : symmetryPoint(t, this.width, this.height, x, y);
      const grad = wctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      grad.addColorStop(0, `rgba(${c.r}, ${c.g}, ${c.b}, ${Math.min(1, c.a)})`);
      grad.addColorStop(0.55, `rgba(${c.r}, ${c.g}, ${c.b}, ${Math.min(1, c.a) * 0.55})`);
      grad.addColorStop(1, `rgba(${c.r}, ${c.g}, ${c.b}, 0)`);
      wctx.fillStyle = grad;
      wctx.beginPath();
      wctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      wctx.fill();
    }
    wctx.restore();
  }

  private processSmudgePoint(g: SmudgeGesture, pt: Point) {
    const dx = pt.x - g.last.x;
    const dy = pt.y - g.last.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.01) return;
    const step = Math.max(1.4, g.size * 0.14);
    let traveled = 0;
    let guard = 0;
    while (guard++ < 1500) {
      const remaining = dist - traveled;
      if (g.carry + remaining < step) break;
      const need = step - g.carry;
      traveled += need;
      const t = clamp(traveled / dist, 0, 1);
      this.smudgeDab(g, g.last.x + dx * t, g.last.y + dy * t);
      g.carry = 0;
    }
    g.carry += dist - traveled;
    g.last = { ...pt };
    g.changed = true;
  }

  /* ---------------- Liquify ---------------- */

  private startLiquifyGesture(e: PointerEvent, pt: Point, layer: InternalLayer) {
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked. Unlock it in the Layers panel to use Liquify.', 'info');
      return;
    }
    const prev = this.snapshot();
    const original = layer.canvas;
    const working = cloneCanvas(original);
    layer.canvas = working;
    const mode = this.liquify.mode === 'twirl' || this.liquify.mode === 'pinch' || this.liquify.mode === 'bloat' ? this.liquify.mode : 'push';
    const W = this.width;
    const H = this.height;
    const origData = original.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H);
    const mapX = new Float32Array(W * H);
    const mapY = new Float32Array(W * H);
    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i++) {
        mapX[i] = x + 0.5;
        mapY[i] = y + 0.5;
      }
    }
    const g: LiquifyGesture = {
      kind: 'liquify',
      pointerId: e.pointerId,
      prev,
      frame: this.getActiveFrame(),
      layer,
      original,
      working,
      origData,
      mapX,
      mapY,
      last: { ...pt },
      carry: 0,
      size: clamp(this.liquify.size, 8, 240),
      strength: clamp(this.liquify.strength, 0.05, 1),
      mode,
      changed: false,
    };
    this.gesture = g;
    // Pinch and bloat act on the spot as well as along a drag so a tap is useful.
    if (mode === 'pinch' || mode === 'bloat') {
      this.liquifyDab(g, pt.x, pt.y, 0, 0);
      g.changed = true;
    }
    this.requestRender();
  }

  private processLiquifyPoint(g: LiquifyGesture, pt: Point) {
    const dx = pt.x - g.last.x;
    const dy = pt.y - g.last.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.05) return;
    const step = Math.max(2, g.size * 0.11);
    const ux = dx / dist;
    const uy = dy / dist;
    let traveled = 0;
    let guard = 0;
    while (guard++ < 1200) {
      const remaining = dist - traveled;
      if (g.carry + remaining < step) break;
      const need = step - g.carry;
      traveled += need;
      const t = clamp(traveled / dist, 0, 1);
      const px = g.last.x + dx * t;
      const py = g.last.y + dy * t;
      this.liquifyDab(g, px, py, ux * step, uy * step);
      g.carry = 0;
    }
    g.carry += dist - traveled;
    g.last = { ...pt };
    g.changed = true;
  }

  /**
   * Warp one local patch of the working layer around (cx, cy). The brush
   * footprint uses a smooth radial falloff; sampling is bilinear on
   * premultiplied alpha so transparent edges do not fringe. `moveX/moveY` is
   * the drag step for Push and drives Twirl's rotation direction/amount.
   */
  private liquifyDab(g: LiquifyGesture, cx: number, cy: number, moveX: number, moveY: number) {
    const W = this.width;
    const H = this.height;
    const r = Math.max(2, g.size / 2);
    if (cx + r < 0 || cy + r < 0 || cx - r > W || cy - r > H) return;
    const mode = g.mode;
    const stepLen = Math.hypot(moveX, moveY);
    // Region wide enough to read the pre-dab warp field at every displaced sample.
    const reach =
      mode === 'push'
        ? Math.max(r + stepLen * g.strength + 2, r * 1.05 + 2)
        : mode === 'twirl'
          ? r * 1.16 + 2
          : mode === 'pinch'
            ? r * 1.27 + 2
            : r * 1.03 + 2;
    const P = Math.ceil(reach);
    const x0 = clamp(Math.floor(cx - P), 0, W);
    const y0 = clamp(Math.floor(cy - P), 0, H);
    const x1 = clamp(Math.ceil(cx + P), 0, W);
    const y1 = clamp(Math.ceil(cy + P), 0, H);
    const pw = x1 - x0;
    const ph = y1 - y0;
    if (pw < 2 || ph < 2) return;
    const wctx = g.working.getContext('2d')!;
    let img: ImageData;
    try {
      img = wctx.getImageData(x0, y0, pw, ph);
    } catch {
      return;
    }
    const out = img.data;
    // Snapshot the old warp field for this region so every new sample composes
    // from the state before this dab instead of reading half-updated entries.
    const prevMapX = new Float32Array(pw * ph);
    const prevMapY = new Float32Array(pw * ph);
    for (let yy = 0; yy < ph; yy++) {
      const srcRow = (y0 + yy) * W + x0;
      const dstRow = yy * pw;
      prevMapX.set(g.mapX.subarray(srcRow, srcRow + pw), dstRow);
      prevMapY.set(g.mapY.subarray(srcRow, srcRow + pw), dstRow);
    }
    const orig = g.origData.data;
    const dbox = Math.ceil(r) + 1;
    const bx0 = Math.max(x0, Math.floor(cx - dbox));
    const by0 = Math.max(y0, Math.floor(cy - dbox));
    const bx1 = Math.min(x1, Math.ceil(cx + dbox));
    const by1 = Math.min(y1, Math.ceil(cy + dbox));
    const r2 = r * r;
    const angleStep = mode === 'twirl' ? clamp(moveX / Math.max(2, r * 0.6), -1, 1) * 0.55 * g.strength : 0;
    const zoomK = mode === 'pinch' ? 1 + g.strength * 0.16 : mode === 'bloat' ? 1 - g.strength * 0.14 : 1;
    const pushX = mode === 'push' ? moveX * g.strength : 0;
    const pushY = mode === 'push' ? moveY * g.strength : 0;
    const selection = this.selection;
    const alphaLock = g.layer.alphaLock;

    for (let py = by0; py < by1; py++) {
      const fy = py + 0.5;
      const oy = fy - cy;
      for (let px = bx0; px < bx1; px++) {
        const fx = px + 0.5;
        const ox = fx - cx;
        const d2 = ox * ox + oy * oy;
        if (d2 >= r2) continue;
        if (selection && !this.isPixelSelected(px, py)) continue;
        const d = Math.sqrt(d2);
        const t = 1 - d / r;
        const fall = t * t * (3 - 2 * t);
        if (fall <= 0) continue;
        // Backward displacement: where this output pixel samples the pre-dab image.
        let sx = fx;
        let sy = fy;
        if (mode === 'push') {
          sx = fx - pushX * fall;
          sy = fy - pushY * fall;
        } else if (mode === 'twirl') {
          const a = angleStep * fall;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          sx = cx + ox * ca + oy * sa;
          sy = cy - ox * sa + oy * ca;
        } else {
          const f = 1 + (zoomK - 1) * fall;
          sx = cx + ox * f;
          sy = cy + oy * f;
        }
        // Bilinear lookup in the pre-dab warp field at (sx, sy).
        const lfx = sx - x0 - 0.5;
        const lfy = sy - y0 - 0.5;
        const ix = Math.floor(lfx);
        const iy = Math.floor(lfy);
        const tx = lfx - ix;
        const ty = lfy - iy;
        let sampleX = sx;
        let sampleY = sy;
        let fieldOk = false;
        if (ix >= 0 && iy >= 0 && ix + 1 < pw && iy + 1 < ph) {
          const i00 = iy * pw + ix;
          const i10 = i00 + 1;
          const i01 = i00 + pw;
          const i11 = i01 + 1;
          const w00 = (1 - tx) * (1 - ty);
          const w10 = tx * (1 - ty);
          const w01 = (1 - tx) * ty;
          const w11 = tx * ty;
          sampleX = prevMapX[i00] * w00 + prevMapX[i10] * w10 + prevMapX[i01] * w01 + prevMapX[i11] * w11;
          sampleY = prevMapY[i00] * w00 + prevMapY[i10] * w10 + prevMapY[i01] * w01 + prevMapY[i11] * w11;
          fieldOk = true;
        }
        if (!fieldOk) {
          sampleX = clamp(sx, 0.5, W - 0.5);
          sampleY = clamp(sy, 0.5, H - 0.5);
        }
        const fieldIdx = (py - y0) * pw + (px - x0);
        g.mapX[py * W + px] = sampleX;
        g.mapY[py * W + px] = sampleY;

        // Bilinear sample of the untouched original at the accumulated field coordinate.
        const ofx = sampleX - 0.5;
        const ofy = sampleY - 0.5;
        const oix = Math.floor(ofx);
        const oiy = Math.floor(ofy);
        const otx = ofx - oix;
        const oty = ofy - oiy;
        let pr = 0;
        let pg = 0;
        let pb = 0;
        let pa = 0;
        for (let nj = 0; nj <= 1; nj++) {
          const yy = oiy + nj;
          if (yy < 0 || yy >= H) continue;
          const wy = nj === 0 ? 1 - oty : oty;
          for (let ni = 0; ni <= 1; ni++) {
            const xx = oix + ni;
            if (xx < 0 || xx >= W) continue;
            const wx = ni === 0 ? 1 - otx : otx;
            const wgt = wx * wy;
            if (wgt <= 0) continue;
            const si = (yy * W + xx) * 4;
            const a = (orig[si + 3] / 255) * wgt;
            pr += (orig[si] / 255) * a;
            pg += (orig[si + 1] / 255) * a;
            pb += (orig[si + 2] / 255) * a;
            pa += a;
          }
        }
        const di = fieldIdx * 4;
        if (alphaLock) {
          const keepA = orig[(py * W + px) * 4 + 3];
          if (keepA <= 0 || pa <= 0.0001) {
            out[di] = 0;
            out[di + 1] = 0;
            out[di + 2] = 0;
            out[di + 3] = keepA;
          } else {
            out[di] = clamp((pr / pa) * 255, 0, 255);
            out[di + 1] = clamp((pg / pa) * 255, 0, 255);
            out[di + 2] = clamp((pb / pa) * 255, 0, 255);
            out[di + 3] = keepA;
          }
        } else if (pa <= 0.0001) {
          // Pushed into transparent space: clear the pixel rather than leaving a ghost trail.
          out[di] = 0;
          out[di + 1] = 0;
          out[di + 2] = 0;
          out[di + 3] = 0;
        } else {
          out[di] = clamp((pr / pa) * 255, 0, 255);
          out[di + 1] = clamp((pg / pa) * 255, 0, 255);
          out[di + 2] = clamp((pb / pa) * 255, 0, 255);
          out[di + 3] = clamp(pa * 255, 0, 255);
        }
      }
    }
    wctx.putImageData(new ImageData(out, pw, ph), x0, y0);
  }

  /* ---------------- Blur brush ---------------- */

  /**
   * Build a full-layer Gaussian-style blur once per Blur stroke. Canvas 2D
   * filter blur runs in the browser's native raster pipeline (often GPU/Skia
   * accelerated), so per-dab work becomes a few cheap composited draws instead
   * of read-modify-write pixel loops. A thin replicated border keeps edge
   * pixels clamped like the previous box-blur implementation.
   */
  private buildBlurredSource(source: HTMLCanvasElement, kernelRadius: number): HTMLCanvasElement {
    const W = this.width;
    const H = this.height;
    const out = makeCanvas(W, H);
    const octx = out.getContext('2d')!;
    const sigma = Math.max(0.5, kernelRadius * 0.82);
    let filtered = false;
    if ('filter' in octx) {
      try {
        const pad = Math.min(96, Math.ceil(3 * sigma) + 2);
        const padded = makeCanvas(W + pad * 2, H + pad * 2);
        const pctx = padded.getContext('2d')!;
        // Center image plus replicated edge strips/corners.
        pctx.drawImage(source, pad, pad);
        pctx.drawImage(source, 0, 0, 1, H, 0, pad, pad, H);
        pctx.drawImage(source, W - 1, 0, 1, H, W + pad, pad, pad, H);
        pctx.drawImage(source, 0, 0, W, 1, pad, 0, W, pad);
        pctx.drawImage(source, 0, H - 1, W, 1, pad, H + pad, W, pad);
        pctx.drawImage(source, 0, 0, 1, 1, 0, 0, pad, pad);
        pctx.drawImage(source, W - 1, 0, 1, 1, W + pad, 0, pad, pad);
        pctx.drawImage(source, 0, H - 1, 1, 1, 0, H + pad, pad, pad);
        pctx.drawImage(source, W - 1, H - 1, 1, 1, W + pad, H + pad, pad, pad);
        octx.filter = `blur(${sigma.toFixed(2)}px)`;
        filtered = octx.filter !== 'none';
        if (filtered) octx.drawImage(padded, -pad, -pad);
        octx.filter = 'none';
      } catch {
        filtered = false;
      }
    }
    if (!filtered) {
      // Fallback for browsers without Canvas 2D filter blur.
      octx.filter = 'none';
      const data = source.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H);
      data.data.set(blurRgba(data.data, W, H, kernelRadius, 2));
      octx.putImageData(data, 0, 0);
    }
    return out;
  }

  private startBlurGesture(e: PointerEvent, pt: Point, layer: InternalLayer) {
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked. Unlock it in the Layers panel to blur.', 'info');
      return;
    }
    const prev = this.snapshot();
    const original = layer.canvas;
    const working = cloneCanvas(original);
    layer.canvas = working;
    const size = this.blur.size;
    const strength = clamp(this.blur.strength, 0.05, 1);
    const r = Math.max(2, size / 2);
    const kernelRadius = clamp(Math.round(r * (0.14 + strength * 0.42)), 1, 32);
    const blurSource = this.buildBlurredSource(original, kernelRadius);
    // Tiny alpha proxy: lets dabs in empty regions skip compositing entirely
    // and keeps blank-canvas strokes out of history without reading pixels.
    const pw = Math.max(8, Math.min(128, Math.round(this.width / 12)));
    const ph = Math.max(8, Math.min(96, Math.round(this.height / 12)));
    const proxy = makeCanvas(pw, ph);
    const pctx = proxy.getContext('2d', { willReadFrequently: true })!;
    pctx.imageSmoothingEnabled = true;
    pctx.drawImage(blurSource, 0, 0, pw, ph);
    const pdata = pctx.getImageData(0, 0, pw, ph).data;
    const proxyAlphas = new Uint8Array(pw * ph);
    let hasAny = false;
    for (let i = 0, p = 3; i < proxyAlphas.length; i++, p += 4) {
      const a = pdata[p];
      proxyAlphas[i] = a;
      if (a > 0) hasAny = true;
    }
    const scratch = makeCanvas(Math.ceil(size) + 6, Math.ceil(size) + 6);
    const g: BlurGesture = {
      kind: 'blur',
      pointerId: e.pointerId,
      prev,
      frame: this.getActiveFrame(),
      layer,
      original,
      working,
      blurSource,
      scratch,
      proxyAlphas: hasAny ? proxyAlphas : null,
      proxyW: pw,
      proxyH: ph,
      last: { ...pt },
      carry: 0,
      size,
      strength,
      changed: false,
    };
    this.gesture = g;
    this.blurDab(g, pt.x, pt.y);
    this.requestRender();
  }

  /** True when the pre-blurred source has any visible alpha under this dab. */
  private blurRegionHasContent(g: BlurGesture, x: number, y: number, r: number): boolean {
    if (!g.proxyAlphas) return false;
    const W = this.width;
    const H = this.height;
    const px0 = clamp(Math.floor(((x - r) / W) * g.proxyW), 0, g.proxyW - 1);
    const px1 = clamp(Math.floor(((x + r) / W) * g.proxyW), 0, g.proxyW - 1);
    const py0 = clamp(Math.floor(((y - r) / H) * g.proxyH), 0, g.proxyH - 1);
    const py1 = clamp(Math.floor(((y + r) / H) * g.proxyH), 0, g.proxyH - 1);
    for (let yy = py0; yy <= py1; yy++) {
      const row = yy * g.proxyW;
      for (let xx = px0; xx <= px1; xx++) {
        if (g.proxyAlphas[row + xx] > 0) return true;
      }
    }
    return false;
  }

  /**
   * Composite one feathered dab of the pre-blurred source over the working
   * layer. The blur is computed once per stroke; each dab only crops the
   * blurred source, applies a soft radial coverage mask, and draws it with
   * canvas compositing (source-atop when alpha lock is on, clipped to the
   * active selection). No pixel readback happens during the drag.
   */
  private blurDabAt(g: BlurGesture, x: number, y: number) {
    const W = this.width;
    const H = this.height;
    const r = Math.max(2, g.size / 2);
    if (!this.blurRegionHasContent(g, x, y, r)) return;
    let x0 = Math.max(0, Math.floor(x - r));
    let y0 = Math.max(0, Math.floor(y - r));
    let x1 = Math.min(W, Math.ceil(x + r));
    let y1 = Math.min(H, Math.ceil(y + r));
    const sel = this.selection;
    if (sel) {
      x0 = Math.max(x0, Math.floor(sel.x));
      y0 = Math.max(y0, Math.floor(sel.y));
      x1 = Math.min(x1, Math.ceil(sel.x + sel.w));
      y1 = Math.min(y1, Math.ceil(sel.y + sel.h));
    }
    if (x1 <= x0 || y1 <= y0) return;
    const bw = x1 - x0;
    const bh = y1 - y0;
    const sctx = g.scratch.getContext('2d')!;
    if (g.scratch.width < bw + 2 || g.scratch.height < bh + 2) {
      g.scratch.width = Math.max(g.scratch.width, bw + 2);
      g.scratch.height = Math.max(g.scratch.height, bh + 2);
    }
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
    sctx.globalAlpha = 1;
    sctx.clearRect(0, 0, g.scratch.width, g.scratch.height);
    sctx.imageSmoothingEnabled = true;
    sctx.drawImage(g.blurSource, x0, y0, bw, bh, 0, 0, bw, bh);
    // Feathered radial coverage matching the previous smooth falloff.
    const lx = x - x0;
    const ly = y - y0;
    const grad = sctx.createRadialGradient(lx, ly, 0, lx, ly, r);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.42, 'rgba(255,255,255,1)');
    grad.addColorStop(0.58, 'rgba(255,255,255,0.74)');
    grad.addColorStop(0.74, 'rgba(255,255,255,0.36)');
    grad.addColorStop(0.88, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    sctx.globalCompositeOperation = 'destination-in';
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, bw, bh);

    const wctx = g.working.getContext('2d')!;
    wctx.save();
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.selection) this.clipSelection(wctx);
    wctx.globalAlpha = clamp(g.strength * 0.68, 0.01, 1);
    wctx.globalCompositeOperation = g.layer.alphaLock ? 'source-atop' : 'source-over';
    wctx.drawImage(g.scratch, 0, 0, bw, bh, x0, y0, bw, bh);
    wctx.restore();
    g.changed = true;
  }

  private blurDab(g: BlurGesture, x: number, y: number) {
    const transforms = symmetryTransforms(this.symmetryMode, this.symmetryCount);
    transforms.forEach((t, i) => {
      const p = i === 0 ? { x, y } : symmetryPoint(t, this.width, this.height, x, y);
      this.blurDabAt(g, p.x, p.y);
    });
  }

  private processBlurPoint(g: BlurGesture, pt: Point) {
    const dx = pt.x - g.last.x;
    const dy = pt.y - g.last.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.01) return;
    const step = Math.max(2, g.size * 0.28);
    let traveled = 0;
    let guard = 0;
    while (guard++ < 1500) {
      const remaining = dist - traveled;
      if (g.carry + remaining < step) break;
      const need = step - g.carry;
      traveled += need;
      const t = clamp(traveled / dist, 0, 1);
      this.blurDab(g, g.last.x + dx * t, g.last.y + dy * t);
      g.carry = 0;
    }
    g.carry += dist - traveled;
    g.last = { ...pt };
  }

  /* ---------------- Shapes ---------------- */

  private startShapeGesture(e: PointerEvent, pt: Point, layer: InternalLayer) {
    const prev = this.snapshot();
    const original = layer.canvas;
    const working = cloneCanvas(original);
    layer.canvas = working;
    const g: ShapeGesture = {
      kind: 'shape',
      pointerId: e.pointerId,
      prev,
      frame: this.getActiveFrame(),
      layer,
      original,
      working,
      start: { ...pt },
      end: { ...pt },
      shift: e.shiftKey,
      changed: false,
    };
    this.gesture = g;
  }

  /** Resolve a Shape fill/stroke colour source against the live brush colours. */
  private resolveShapeColor(source: ShapeSettings['fillSource'], custom: string): ColorValue {
    if (source === 'primary') return { ...this.primary, a: 1 };
    if (source === 'secondary') return { ...this.secondary, a: 1 };
    const rgb = hexToRgb(custom);
    return { r: rgb.r, g: rgb.g, b: rgb.b, a: 1 };
  }

  private drawOneShape(ctx: CanvasRenderingContext2D, a: Point, b: Point, shift: boolean, mirror = false) {
    const s = this.shape;
    const fillColor = this.resolveShapeColor(s.fillSource, s.fillColor);
    const strokeColor = this.resolveShapeColor(s.strokeSource, s.strokeColor);
    const x1 = a.x;
    const y1 = a.y;
    let x2 = b.x;
    let y2 = b.y;
    if (shift) {
      if (s.kind === 'line') {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        x2 = x1 + Math.cos(ang) * len;
        y2 = y1 + Math.sin(ang) * len;
      } else {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const size = Math.max(Math.abs(dx), Math.abs(dy));
        x2 = x1 + Math.sign(dx || 1) * size;
        y2 = y1 + Math.sign(dy || 1) * size;
      }
    }
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (s.kind === 'line') {
      ctx.strokeStyle = colorToCss(strokeColor, 1);
      ctx.lineWidth = s.strokeWidth;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);
    if (s.mode === 'fill' || s.mode === 'both') {
      ctx.fillStyle = colorToCss(fillColor, 1);
      if (s.kind === 'rect') ctx.fillRect(x, y, w, h);
      else {
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (s.mode === 'stroke' || s.mode === 'both') {
      ctx.strokeStyle = colorToCss(strokeColor, 1);
      ctx.lineWidth = s.strokeWidth;
      if (s.kind === 'rect') ctx.strokeRect(x, y, w, h);
      else {
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
    void mirror;
  }

  private redrawShape(g: ShapeGesture) {
    const wctx = g.working.getContext('2d')!;
    wctx.save();
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.globalAlpha = 1;
    wctx.globalCompositeOperation = 'source-over';
    wctx.shadowBlur = 0;
    wctx.shadowColor = 'transparent';
    wctx.clearRect(0, 0, this.width, this.height);
    wctx.drawImage(g.original, 0, 0);
    wctx.globalAlpha = clamp(this.shape.opacity, 0, 1);
    if (this.selection) this.clipSelection(wctx);
    const cx = this.width / 2;
    const cy = this.height / 2;
    for (const t of symmetryTransforms(this.symmetryMode, this.symmetryCount)) {
      wctx.save();
      if (t.mx !== 1 || t.my !== 1 || t.rotation !== 0) {
        wctx.translate(cx, cy);
        if (t.rotation) wctx.rotate(t.rotation);
        wctx.scale(t.mx, t.my);
        wctx.translate(-cx, -cy);
      }
      this.drawOneShape(wctx, g.start, g.end, g.shift);
      wctx.restore();
    }
    wctx.restore();
    g.changed = true;
  }

  /* ---------------- Gradient ---------------- */

  private startGradientGesture(e: PointerEvent, pt: Point, layer: InternalLayer) {
    const prev = this.snapshot();
    const original = layer.canvas;
    const working = cloneCanvas(original);
    layer.canvas = working;
    const g: GradientGesture = {
      kind: 'gradient',
      pointerId: e.pointerId,
      prev,
      frame: this.getActiveFrame(),
      layer,
      original,
      working,
      start: { ...pt },
      end: { ...pt },
      shift: e.shiftKey,
      changed: false,
    };
    this.gesture = g;
  }

  private redrawGradient(g: GradientGesture) {
    const wctx = g.working.getContext('2d')!;
    const gs = this.gradient;
    wctx.save();
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.globalAlpha = 1;
    wctx.globalCompositeOperation = 'source-over';
    wctx.clearRect(0, 0, this.width, this.height);
    wctx.drawImage(g.original, 0, 0);

    let ex = g.end.x;
    let ey = g.end.y;
    if (g.shift) {
      // constrain to horizontal, vertical or 45Ã‚Â° like most art tools
      const dx = ex - g.start.x;
      const dy = ey - g.start.y;
      const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      ex = g.start.x + Math.cos(ang) * len;
      ey = g.start.y + Math.sin(ang) * len;
    }
    const dist = Math.hypot(ex - g.start.x, ey - g.start.y);
    if (dist >= 1) {
      let grad: CanvasGradient;
      if (gs.type === 'linear') {
        grad = wctx.createLinearGradient(g.start.x, g.start.y, ex, ey);
      } else {
        grad = wctx.createRadialGradient(g.start.x, g.start.y, 0, g.start.x, g.start.y, dist);
      }
      const c1 = colorToCss(this.primary, 1);
      const c2 =
        gs.mode === 'primary-transparent' ? colorToCss(this.primary, 0) : colorToCss(this.secondary, 1);
      grad.addColorStop(0, gs.reverse ? c2 : c1);
      grad.addColorStop(1, gs.reverse ? c1 : c2);
      wctx.globalAlpha = clamp(gs.opacity, 0, 1);
      if (this.selection) this.clipSelection(wctx);
      wctx.fillStyle = grad;
      wctx.fillRect(0, 0, this.width, this.height);
    }
    wctx.restore();
    g.changed = true;
  }

  /* ---------------- Bucket fill ---------------- */

  private bucketFillAt(pt: Point, layer: InternalLayer) {
    const sx = Math.floor(pt.x);
    const sy = Math.floor(pt.y);
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) return;
    if (this.selection && !this.isPointSelected(pt)) return;
    const prev = this.snapshot();
    const working = cloneCanvas(layer.canvas);
    const changed = this.floodFill(working, sx, sy);
    if (!changed) return;
    layer.canvas = working;
    this.pushHistory('Bucket fill', prev, 0);
  }

  private floodFill(canvas: HTMLCanvasElement, sx: number, sy: number): boolean {
    const W = this.width;
    const H = this.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const img = ctx.getImageData(0, 0, W, H);
    const data = img.data;
    let x0 = 0;
    let y0 = 0;
    let x1 = W;
    let y1 = H;
    if (this.selection) {
      const r = rectFromSel(this.selection, W, H);
      x0 = r.x;
      y0 = r.y;
      x1 = r.x + r.w;
      y1 = r.y + r.h;
    }
    if (sx < x0 || sy < y0 || sx >= x1 || sy >= y1) return false;
    const si = (sy * W + sx) * 4;
    const tr = data[si];
    const tg = data[si + 1];
    const tb = data[si + 2];
    const ta = data[si + 3];
    const fr = Math.round(clamp(this.primary.r, 0, 255));
    const fg = Math.round(clamp(this.primary.g, 0, 255));
    const fb = Math.round(clamp(this.primary.b, 0, 255));
    const fa = Math.round(clamp(this.primary.a, 0, 1) * 255);
    if (tr === fr && tg === fg && tb === fb && ta === fa) return false;

    const tol = (clamp(this.bucket.tolerance, 0, 100) / 100) * 442;
    const tol2 = tol * tol;
    const matches = (i: number): boolean => {
      const a = data[i + 3];
      if (a === 0 || ta === 0) {
        if (a === 0 && ta === 0) return true;
        // transparent matches only transparent even at maximum tolerance? At tol=100 allow blending/filling everything.
        if (tol >= 441) return true;
        return false;
      }
      const dr = data[i] - tr;
      const dg = data[i + 1] - tg;
      const db = data[i + 2] - tb;
      const da = (a - ta) * 1.1;
      return dr * dr + dg * dg + db * db + da * da <= tol2;
    };

    const setPixel = (p: number) => {
      const i = p * 4;
      data[i] = fr;
      data[i + 1] = fg;
      data[i + 2] = fb;
      data[i + 3] = fa;
    };

    const mask = this.selectionMask;
    const allowed = (p: number) => !mask || mask[p] === 1;
    let changed = false;
    if (!this.bucket.contiguous) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = y * W + x;
          if (allowed(p) && matches(p * 4)) {
            setPixel(p);
            changed = true;
          }
        }
      }
    } else {
      const startP = sy * W + sx;
      if (!allowed(startP) || !matches(si)) return false;
      const visited = new Uint8Array(W * H);
      const stack = new Int32Array(W * H);
      let top = 0;
      stack[top++] = startP;
      visited[startP] = 1;
      while (top > 0) {
        const p = stack[--top];
        setPixel(p);
        changed = true;
        const x = p % W;
        const y = (p / W) | 0;
        if (x > x0) {
          const n = p - 1;
          if (!visited[n] && allowed(n) && matches(n * 4)) {
            visited[n] = 1;
            stack[top++] = n;
          }
        }
        if (x < x1 - 1) {
          const n = p + 1;
          if (!visited[n] && allowed(n) && matches(n * 4)) {
            visited[n] = 1;
            stack[top++] = n;
          }
        }
        if (y > y0) {
          const n = p - W;
          if (!visited[n] && allowed(n) && matches(n * 4)) {
            visited[n] = 1;
            stack[top++] = n;
          }
        }
        if (y < y1 - 1) {
          const n = p + W;
          if (!visited[n] && allowed(n) && matches(n * 4)) {
            visited[n] = 1;
            stack[top++] = n;
          }
        }
      }
    }
    if (changed) ctx.putImageData(img, 0, 0);
    return changed;
  }

  /* ---------------- Eyedropper ---------------- */

  private pickColor(pt: Point): ColorValue | null {
    if (pt.x < 0 || pt.y < 0 || pt.x >= this.width || pt.y >= this.height) return null;
    const x = clamp(Math.floor(pt.x), 0, this.width - 1);
    const y = clamp(Math.floor(pt.y), 0, this.height - 1);
    let d: Uint8ClampedArray;
    if (this.eyedropper.composite) {
      const comp = this.ensureComp();
      const cctx = comp.getContext('2d')!;
      this.renderFrameTo(this.getActiveFrame(), cctx);
      d = cctx.getImageData(x, y, 1, 1).data;
    } else {
      const layer = this.getActiveLayer();
      if (!layer) return null;
      d = layer.canvas.getContext('2d')!.getImageData(x, y, 1, 1).data;
    }
    const color: ColorValue = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    if (color.a < 0.02) {
      this.callbacks.onToast?.('That spot is transparent â€” try sampling an opaque pixel.', 'info');
      return null;
    }
    this.primary = { ...color, a: color.a < 0.98 ? 1 : color.a };
    this.callbacks.onPickedColor?.(this.primary);
    return { ...this.primary };
  }

  /* ---------------- Selection ---------------- */

  /** Clear the rectangle/freehand outline, raster mask and floating-move helper. */
  private clearSelectionState() {
    this.selection = null;
    this.selectionPoints = null;
    this.selectionQuad = null;
    this.selectionPath = null;
    this.selectionMask = null;
    this.selectionMaskCanvas = null;
    this.selectionInverted = false;
  }

  private captureSelectionState(): SelectionSnapshot {
    return {
      rect: this.selection ? { ...this.selection } : null,
      points: this.selectionPoints ? this.selectionPoints.map((p) => ({ ...p })) : null,
      quad: this.selectionQuad ? cloneQuad(this.selectionQuad) : null,
      path: this.selectionPath,
      mask: this.selectionMask,
      maskCanvas: this.selectionMaskCanvas,
      inverted: this.selectionInverted,
    };
  }

  private restoreSelectionState(snap: SelectionSnapshot | null) {
    if (!snap) {
      this.clearSelectionState();
      return;
    }
    this.selection = snap.rect ? { ...snap.rect } : null;
    this.selectionPoints = snap.points ? snap.points.map((p) => ({ ...p })) : null;
    this.selectionQuad = snap.quad ? cloneQuad(snap.quad) : null;
    this.selectionPath = snap.path;
    this.selectionMask = snap.mask;
    this.selectionMaskCanvas = snap.maskCanvas;
    this.selectionInverted = snap.inverted;
  }

  /** Oriented selection frame [TL, TR, BR, BL]; falls back to the bounding rect. */
  private getSelectionQuad(): Point[] | null {
    if (!this.selection) return null;
    if (this.selectionQuad && this.selectionQuad.length === 4) return cloneQuad(this.selectionQuad);
    return quadFromRect(this.selection);
  }

  /** Build a freehand lasso / transformed polygon selection from document-space points. */
  private setLassoSelection(points: Point[], quad: Point[] | null = null) {
    if (points.length < 3) {
      this.clearSelectionState();
      return;
    }
    const W = this.width;
    const H = this.height;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const x0 = clamp(minX, 0, W);
    const y0 = clamp(minY, 0, H);
    const x1 = clamp(maxX, 0, W);
    const y1 = clamp(maxY, 0, H);
    if (x1 - x0 < 2 || y1 - y0 < 2) {
      this.clearSelectionState();
      return;
    }
    const path = buildPolygonPath(points);
    const rect: Rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const r = rectFromSel(rect, W, H);
    if (r.w <= 0 || r.h <= 0) {
      this.clearSelectionState();
      return;
    }
    // Rasterise the outline into an alpha mask cropped to the bounding box.
    const maskCanvas = makeCanvas(r.w, r.h);
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
    mctx.translate(-r.x, -r.y);
    mctx.fillStyle = '#ffffff';
    mctx.fill(path);
    const md = mctx.getImageData(0, 0, r.w, r.h).data;
    const mask = new Uint8Array(W * H);
    let any = false;
    for (let yy = 0; yy < r.h; yy++) {
      const row = (r.y + yy) * W + r.x;
      for (let xx = 0; xx < r.w; xx++) {
        if (md[(yy * r.w + xx) * 4 + 3] > 0) {
          mask[row + xx] = 1;
          any = true;
        }
      }
    }
    if (!any) {
      this.clearSelectionState();
      return;
    }
    this.selection = rect;
    this.selectionPoints = points.map((p) => ({ ...p }));
    this.selectionQuad = quad && quad.length === 4 ? cloneQuad(quad) : null;
    this.selectionPath = path;
    this.selectionMask = mask;
    this.selectionMaskCanvas = maskCanvas;
    this.selectionInverted = false;
  }

  /** True when a document-space point lies inside the active selection. */
  private isPointSelected(pt: Point): boolean {
    if (!this.selection) return false;
    if (this.selectionMask) {
      const x = Math.floor(pt.x);
      const y = Math.floor(pt.y);
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
      return this.selectionMask[y * this.width + x] === 1;
    }
    if (this.selectionPoints) return pointInPolygon(this.selectionPoints, pt);
    return pointInRect(pt, this.selection);
  }

  /** True when an integer pixel is inside the active selection (fast per-pixel path). */
  private isPixelSelected(x: number, y: number): boolean {
    if (!this.selection) return false;
    if (this.selectionMask) {
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
      return this.selectionMask[y * this.width + x] === 1;
    }
    return x >= this.selection.x && y >= this.selection.y && x <= this.selection.x + this.selection.w && y <= this.selection.y + this.selection.h;
  }

  /** Clip subsequent drawing to the active rectangular or freehand selection. */
  private clipSelection(ctx: CanvasRenderingContext2D) {
    if (!this.selection) return;
    if (this.selectionPath) {
      // Even-odd lets inverted selections clip out their inner hole.
      ctx.clip(this.selectionPath, 'evenodd');
    } else {
      const r = rectFromSel(this.selection, this.width, this.height);
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
    }
  }

  /** Screen-constant positions for the selection frame's rotate handle and edge grips. */
  private transformHandleGeometry(quad: Point[], scale: number) {
    const center = quadCenter(quad);
    const topMid = quadMid(quad[0], quad[1]);
    const edges = [quadMid(quad[0], quad[1]), quadMid(quad[1], quad[2]), quadMid(quad[2], quad[3]), quadMid(quad[3], quad[0])];
    let nx = topMid.x - center.x;
    let ny = topMid.y - center.y;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const off = 32 / Math.max(0.05, scale);
    const rotate = { x: topMid.x + nx * off, y: topMid.y + ny * off };
    return { center, topMid, edges, rotate };
  }

  private hitTestTransformHandles(
    pt: Point,
    pointerType: string,
  ): { mode: 'scale' | 'rotate' | 'perspective'; handle: number } | null {
    if (!this.selection) return null;
    const quad = this.getSelectionQuad();
    if (!quad) return null;
    const scale = Math.max(0.05, this.view.scale || 1);
    const geo = this.transformHandleGeometry(quad, scale);
    const hitR = (pointerType === 'touch' ? 22 : 13) / scale;
    if (distPoints(pt, geo.rotate) <= hitR * 1.05) return { mode: 'rotate', handle: -1 };
    if (this.transformMode === 'perspective') {
      for (let k = 0; k < 4; k++) {
        if (distPoints(pt, quad[k]) <= hitR) return { mode: 'perspective', handle: k };
      }
      return null;
    }
    for (let k = 0; k < 4; k++) {
      if (distPoints(pt, quad[k]) <= hitR) return { mode: 'scale', handle: k };
    }
    for (let e = 0; e < 4; e++) {
      if (distPoints(pt, geo.edges[e]) <= hitR * 0.85) return { mode: 'scale', handle: 4 + e };
    }
    return null;
  }

  /** Cut the selected pixels into a floating canvas and prepare a transform session. */
  private liftSelectionForTransform(): SelectionTransformBase | null {
    if (!this.selection) return null;
    if (this.selectionInverted) {
      this.callbacks.onToast?.('Invert Selection is active. Invert it back or deselect before transforming.', 'info');
      return null;
    }
    const baseQuad = this.getSelectionQuad();
    if (!baseQuad || !quadIsConvex(baseQuad)) return null;
    const frame = this.getActiveFrame();
    const layer = this.getActiveLayer(frame);
    if (!layer) {
      this.toastFolderSelected();
      return null;
    }
    if (this.isTextLayer(layer)) {
      this.blockTextLayerForPixels(layer, 'move or transform its pixels');
      return null;
    }
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked. Unlock it to move or transform pixels.', 'info');
      return null;
    }
    const sr = rectFromSel(this.selection, this.width, this.height);
    if (sr.w <= 0 || sr.h <= 0) return null;
    const previousSel = this.captureSelectionState();
    const prev = this.snapshot();
    const original = layer.canvas;
    const working = cloneCanvas(original);
    layer.canvas = working;
    const plainRect = !this.selectionPath && !this.selectionMaskCanvas;
    const baseMask = plainRect ? null : this.selectionMaskCanvas;
    const basePoints = plainRect ? null : this.selectionPoints ? this.selectionPoints.map((p) => ({ ...p })) : cloneQuad(baseQuad);
    const floatCanvas = makeCanvas(Math.max(1, sr.w), Math.max(1, sr.h));
    const fctx = floatCanvas.getContext('2d')!;
    if (baseMask) {
      // Cut pixels through the freehand/polygon mask instead of the bounding box.
      fctx.drawImage(original, -sr.x, -sr.y);
      fctx.globalCompositeOperation = 'destination-in';
      fctx.drawImage(baseMask, 0, 0);
      fctx.globalCompositeOperation = 'source-over';
    } else {
      fctx.drawImage(original, sr.x, sr.y, sr.w, sr.h, 0, 0, sr.w, sr.h);
    }
    return {
      prev,
      previousSel,
      frame,
      layer,
      original,
      working,
      floatCanvas,
      baseRect: sr,
      baseSel: { ...this.selection },
      baseQuad,
      basePoints,
      baseMask,
      plainRect,
    };
  }

  private beginSelectionTransform(e: PointerEvent, pt: Point, mode: SelectTransformGesture['mode'], handle: number) {
    const base = this.liftSelectionForTransform();
    if (!base) return;
    const center = quadCenter(base.baseQuad);
    this.gesture = {
      kind: 'select-transform',
      pointerId: e.pointerId,
      ...base,
      mode,
      handle,
      start: { ...pt },
      startAngle: Math.atan2(pt.y - center.y, pt.x - center.x),
      center,
      moved: false,
      quad: cloneQuad(base.baseQuad),
      affine: null,
      homography: null,
    };
    this.updateCursor();
  }

  private updateSelectionFromTransform(
    base: SelectionTransformBase,
    quad: Point[],
    affine: Affine | null,
    homography: number[] | null,
    pureMove: { dx: number; dy: number } | null,
  ) {
    if (base.plainRect && pureMove) {
      this.selection = { ...base.baseSel, x: base.baseSel.x + pureMove.dx, y: base.baseSel.y + pureMove.dy };
      this.selectionQuad = cloneQuad(quad);
      return;
    }
    if (base.plainRect && affine && !homography) {
      // A scale that keeps the rectangle axis-aligned stays a plain rect selection.
      const q = quad;
      const axisAligned =
        Math.abs(q[0].y - q[1].y) < 0.001 &&
        Math.abs(q[2].y - q[3].y) < 0.001 &&
        Math.abs(q[0].x - q[3].x) < 0.001 &&
        Math.abs(q[1].x - q[2].x) < 0.001;
      if (axisAligned) {
        const xs = q.map((p) => p.x);
        const ys = q.map((p) => p.y);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        this.selection = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
        this.selectionQuad = cloneQuad(q);
        return;
      }
    }
    const srcPts = base.basePoints ?? cloneQuad(base.baseQuad);
    const mapPt = (p: Point) => (homography ? applyHomography(homography, p) : applyAffine(affine!, p));
    const pts = srcPts.map(mapPt);
    this.setLassoSelection(pts, quad);
  }

  private applyTransformInput(g: SelectTransformGesture, pt: Point, shiftKey: boolean) {
    const bq = g.baseQuad;
    let quad: Point[] | null = null;
    let affine: Affine | null = null;
    let homography: number[] | null = null;
    let pureMove: { dx: number; dy: number } | null = null;
    if (g.mode === 'move') {
      const dx = Math.round(pt.x - g.start.x);
      const dy = Math.round(pt.y - g.start.y);
      affine = [1, 0, 0, 1, dx, dy];
      quad = bq.map((p) => applyAffine(affine!, p));
      pureMove = { dx, dy };
      g.moved = dx !== 0 || dy !== 0;
    } else if (g.mode === 'rotate') {
      let delta = Math.atan2(pt.y - g.center.y, pt.x - g.center.x) - g.startAngle;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      if (shiftKey) {
        const step = Math.PI / 12;
        delta = Math.round(delta / step) * step;
      }
      affine = rotationAffine(g.center, delta);
      quad = bq.map((p) => applyAffine(affine!, p));
      g.moved = Math.abs(delta) > 0.0015;
    } else if (g.mode === 'perspective') {
      const k = clamp(Math.round(g.handle), 0, 3);
      const nextQuad = cloneQuad(bq);
      nextQuad[k] = { x: pt.x, y: pt.y };
      if (!quadIsConvex(nextQuad)) return;
      const H = solveHomography(bq, nextQuad);
      if (!H) return;
      quad = nextQuad;
      homography = H;
      g.moved = quadChanged(bq, quad);
    } else {
      const handle = clamp(Math.round(g.handle), 0, 7);
      const minFactor = 0.04;
      const maxFactor = 60;
      if (handle < 4) {
        // Corner grip: scale both axes around the opposite corner (Shift = uniform).
        const k = handle;
        const anchor = bq[(k + 2) % 4];
        const adjA = bq[(k + 1) % 4];
        const adjB = bq[(k + 3) % 4];
        const u = { x: adjA.x - anchor.x, y: adjA.y - anchor.y };
        const v = { x: adjB.x - anchor.x, y: adjB.y - anchor.y };
        const desired = { x: pt.x - anchor.x, y: pt.y - anchor.y };
        const uu = u.x * u.x + u.y * u.y;
        const vv = v.x * v.x + v.y * v.y;
        if (uu < 1e-6 || vv < 1e-6) return;
        let su = (desired.x * u.x + desired.y * u.y) / uu;
        let sv = (desired.x * v.x + desired.y * v.y) / vv;
        if (shiftKey) {
          const diag = { x: u.x + v.x, y: u.y + v.y };
          const dd = diag.x * diag.x + diag.y * diag.y;
          const s = dd > 1e-6 ? (desired.x * diag.x + desired.y * diag.y) / dd : (su + sv) / 2;
          su = s;
          sv = s;
        }
        su = clamp(su, minFactor, maxFactor);
        sv = clamp(sv, minFactor, maxFactor);
        affine = affineFromOriginBasis(anchor, u, v, { x: u.x * su, y: u.y * su }, { x: v.x * sv, y: v.y * sv });
      } else {
        // Edge grip: scale one axis while the opposite edge stays fixed.
        const e = handle - 4;
        const pairs: [number, number, number, number][] = [
          [0, 1, 3, 2], // top edge, anchored by bottom
          [1, 2, 0, 3], // right edge, anchored by left
          [2, 3, 1, 0], // bottom edge, anchored by top
          [3, 0, 2, 1], // left edge, anchored by right
        ];
        const [a, b, c, d] = pairs[e];
        const anchorMid = quadMid(bq[c], bq[d]);
        const moveMid = quadMid(bq[a], bq[b]);
        const U = { x: bq[d].x - bq[c].x, y: bq[d].y - bq[c].y };
        const V = { x: moveMid.x - anchorMid.x, y: moveMid.y - anchorMid.y };
        const vv = V.x * V.x + V.y * V.y;
        if (vv < 1e-6) return;
        const desired = { x: pt.x - anchorMid.x, y: pt.y - anchorMid.y };
        const factor = clamp((desired.x * V.x + desired.y * V.y) / vv, minFactor, maxFactor);
        affine = affineFromOriginBasis(anchorMid, U, V, U, { x: V.x * factor, y: V.y * factor });
      }
      quad = bq.map((p) => applyAffine(affine!, p));
      g.moved = quadChanged(bq, quad);
    }
    if (!quad) return;
    g.quad = quad;
    g.affine = affine;
    g.homography = homography;
    this.updateSelectionFromTransform(g, quad, affine, homography, pureMove);
    this.renderTransform(g, false);
    this.requestRender();
  }

  private renderTransform(
    base: SelectionTransformBase & { quad: Point[]; affine: Affine | null; homography: number[] | null },
    exact: boolean,
  ) {
    const wctx = base.working.getContext('2d')!;
    const W = this.width;
    const H = this.height;
    const sr = base.baseRect;
    wctx.save();
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.globalAlpha = 1;
    wctx.globalCompositeOperation = 'source-over';
    wctx.filter = 'none';
    wctx.shadowBlur = 0;
    wctx.clearRect(0, 0, W, H);
    wctx.drawImage(base.original, 0, 0);
    if (base.baseMask) {
      wctx.globalCompositeOperation = 'destination-out';
      wctx.drawImage(base.baseMask, sr.x, sr.y);
      wctx.globalCompositeOperation = 'source-over';
    } else {
      wctx.clearRect(sr.x, sr.y, sr.w, sr.h);
    }
    if (base.homography) {
      if (exact) this.warpHomographyExact(wctx, base, base.homography);
      else this.warpHomographyMesh(wctx, base, base.homography);
    } else if (base.affine) {
      const a = base.affine;
      wctx.save();
      wctx.imageSmoothingEnabled = true;
      wctx.imageSmoothingQuality = 'high';
      wctx.transform(a[0], a[1], a[2], a[3], a[4], a[5]);
      wctx.drawImage(base.floatCanvas, sr.x, sr.y);
      wctx.restore();
    }
    wctx.restore();
  }

  /** Fast textured-triangle mesh preview for a perspective quadrant drag. */
  private warpHomographyMesh(wctx: CanvasRenderingContext2D, base: SelectionTransformBase, H: number[]) {
    const sr = base.baseRect;
    if (sr.w <= 0 || sr.h <= 0) return;
    const tex = base.floatCanvas;
    const N = 14;
    const grid: Point[][] = [];
    for (let j = 0; j <= N; j++) {
      const row: Point[] = [];
      for (let i = 0; i <= N; i++) {
        row.push(applyHomography(H, { x: sr.x + (sr.w * i) / N, y: sr.y + (sr.h * j) / N }));
      }
      grid.push(row);
    }
    const drawTri = (s0: Point, s1: Point, s2: Point, d0: Point, d1: Point, d2: Point) => {
      const ux = s1.x - s0.x;
      const uy = s1.y - s0.y;
      const vx = s2.x - s0.x;
      const vy = s2.y - s0.y;
      const det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-9) return;
      // Slightly inflate the clip triangle around its centroid to hide hairline seams.
      const cx = (d0.x + d1.x + d2.x) / 3;
      const cy = (d0.y + d1.y + d2.y) / 3;
      const inflate = (p: Point) => ({ x: cx + (p.x - cx) * 1.015, y: cy + (p.y - cy) * 1.015 });
      const c0 = inflate(d0);
      const c1 = inflate(d1);
      const c2 = inflate(d2);
      const Ux = d1.x - d0.x;
      const Uy = d1.y - d0.y;
      const Vx = d2.x - d0.x;
      const Vy = d2.y - d0.y;
      const m00 = (Ux * vy - Vx * uy) / det;
      const m01 = (-Ux * vx + Vx * ux) / det;
      const m10 = (Uy * vy - Vy * uy) / det;
      const m11 = (-Uy * vx + Vy * ux) / det;
      const e = d0.x - (m00 * s0.x + m01 * s0.y);
      const f = d0.y - (m10 * s0.x + m11 * s0.y);
      wctx.save();
      wctx.beginPath();
      wctx.moveTo(c0.x, c0.y);
      wctx.lineTo(c1.x, c1.y);
      wctx.lineTo(c2.x, c2.y);
      wctx.closePath();
      wctx.clip();
      wctx.transform(m00, m10, m01, m11, e, f);
      wctx.drawImage(tex, sr.x, sr.y);
      wctx.restore();
    };
    wctx.save();
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const sx0 = sr.x + (sr.w * i) / N;
        const sx1 = sr.x + (sr.w * (i + 1)) / N;
        const sy0 = sr.y + (sr.h * j) / N;
        const sy1 = sr.y + (sr.h * (j + 1)) / N;
        const s00 = { x: sx0, y: sy0 };
        const s10 = { x: sx1, y: sy0 };
        const s01 = { x: sx0, y: sy1 };
        const s11 = { x: sx1, y: sy1 };
        const d00 = grid[j][i];
        const d10 = grid[j][i + 1];
        const d01 = grid[j + 1][i];
        const d11 = grid[j + 1][i + 1];
        drawTri(s00, s10, s11, d00, d10, d11);
        drawTri(s00, s11, s01, d00, d11, d01);
      }
    }
    wctx.restore();
  }

  /** Pixel-exact inverse-homography resample used when a perspective drag commits. */
  private warpHomographyExact(
    wctx: CanvasRenderingContext2D,
    base: SelectionTransformBase & { quad: Point[] },
    H: number[],
  ) {
    const Hinv = solveHomography(base.quad, base.baseQuad);
    const sr = base.baseRect;
    if (!Hinv || sr.w <= 0 || sr.h <= 0) {
      this.warpHomographyMesh(wctx, base, H);
      return;
    }
    const W = this.width;
    const Hh = this.height;
    const srcCorners = [
      { x: sr.x, y: sr.y },
      { x: sr.x + sr.w, y: sr.y },
      { x: sr.x + sr.w, y: sr.y + sr.h },
      { x: sr.x, y: sr.y + sr.h },
    ];
    const projected = srcCorners.map((p) => applyHomography(H, p));
    if (projected.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
      this.warpHomographyMesh(wctx, base, H);
      return;
    }
    const x0 = clamp(Math.floor(Math.min(...projected.map((p) => p.x))) - 1, 0, W);
    const y0 = clamp(Math.floor(Math.min(...projected.map((p) => p.y))) - 1, 0, Hh);
    const x1 = clamp(Math.ceil(Math.max(...projected.map((p) => p.x))) + 1, 0, W);
    const y1 = clamp(Math.ceil(Math.max(...projected.map((p) => p.y))) + 1, 0, Hh);
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (bw <= 0 || bh <= 0) return;
    const bg = wctx.getImageData(x0, y0, bw, bh);
    const out = bg.data;
    const tw = base.floatCanvas.width;
    const th = base.floatCanvas.height;
    const tex = base.floatCanvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, tw, th).data;
    for (let py = 0; py < bh; py++) {
      const docY = y0 + py + 0.5;
      for (let px = 0; px < bw; px++) {
        const docX = x0 + px + 0.5;
        const sp = applyHomography(Hinv, { x: docX, y: docY });
        const u = sp.x - sr.x;
        const v = sp.y - sr.y;
        if (u < -0.5 || v < -0.5 || u > tw + 0.5 || v > th + 0.5) continue;
        const fx = u - 0.5;
        const fy = v - 0.5;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = fx - ix;
        const ty = fy - iy;
        // Bilinear premultiplied sample; out-of-texture neighbours stay transparent.
        let pr = 0;
        let pg = 0;
        let pb = 0;
        let pa = 0;
        for (let nj = 0; nj <= 1; nj++) {
          const sy = iy + nj;
          if (sy < 0 || sy >= th) continue;
          const wy = nj === 0 ? 1 - ty : ty;
          for (let ni = 0; ni <= 1; ni++) {
            const sx = ix + ni;
            if (sx < 0 || sx >= tw) continue;
            const wx = ni === 0 ? 1 - tx : tx;
            const wgt = wx * wy;
            if (wgt <= 0) continue;
            const ti = (sy * tw + sx) * 4;
            const a = (tex[ti + 3] / 255) * wgt;
            pr += (tex[ti] / 255) * a;
            pg += (tex[ti + 1] / 255) * a;
            pb += (tex[ti + 2] / 255) * a;
            pa += a;
          }
        }
        if (pa <= 0.0001) continue;
        const di = (py * bw + px) * 4;
        const da = out[di + 3] / 255;
        if (da <= 0.0001) {
          out[di] = clamp((pr / pa) * 255, 0, 255);
          out[di + 1] = clamp((pg / pa) * 255, 0, 255);
          out[di + 2] = clamp((pb / pa) * 255, 0, 255);
          out[di + 3] = clamp(pa * 255, 0, 255);
        } else {
          const dr = (out[di] / 255) * da;
          const dg = (out[di + 1] / 255) * da;
          const db = (out[di + 2] / 255) * da;
          const oa = pa + da * (1 - pa);
          out[di] = clamp(((pr + dr * (1 - pa)) / oa) * 255, 0, 255);
          out[di + 1] = clamp(((pg + dg * (1 - pa)) / oa) * 255, 0, 255);
          out[di + 2] = clamp(((pb + db * (1 - pa)) / oa) * 255, 0, 255);
          out[di + 3] = clamp(oa * 255, 0, 255);
        }
      }
    }
    wctx.putImageData(bg, x0, y0);
  }

  private runSelectionTransform(
    label: string,
    build: (base: SelectionTransformBase) => { quad: Point[]; affine: Affine; homography: number[] | null } | null,
  ): boolean {
    if (this.gesture) return false;
    if (!this.selection) {
      this.callbacks.onToast?.('Select an area first (M).', 'info');
      return false;
    }
    this.closePendingBeforeAction();
    this.stopPlaybackInternal();
    const base = this.liftSelectionForTransform();
    if (!base) return false;
    const next = build(base);
    if (!next) {
      base.layer.canvas = base.original;
      this.requestRender();
      return false;
    }
    const state = { ...base, ...next };
    this.updateSelectionFromTransform(base, next.quad, next.affine, next.homography, null);
    this.renderTransform(state, true);
    this.antsStart = performance.now();
    if (this.transformSession) {
      this.transformSession.dirty = true;
      this.ghostKey = '';
      this.emitDoc();
      this.requestRender();
    } else {
      this.pushHistory(label, base.prev, 0);
    }
    return true;
  }

  /** Rotate the active selection contents by a fixed angle around the frame centre. */
  rotateSelection(degrees: number): boolean {
    const deg = Number.isFinite(degrees) ? degrees : 0;
    if (Math.abs(deg) < 0.01) return false;
    return this.runSelectionTransform('Rotate selection', (base) => {
      const center = quadCenter(base.baseQuad);
      const affine = rotationAffine(center, (deg * Math.PI) / 180);
      return { quad: base.baseQuad.map((p) => applyAffine(affine, p)), affine, homography: null };
    });
  }

  scaleSelection(factor: number, axis: 'both' | 'x' | 'y' = 'both'): boolean {
    const f = clamp(Number.isFinite(factor) ? factor : 1, 0.04, 60);
    if (Math.abs(f - 1) < 0.001) return false;
    const sx = axis === 'y' ? 1 : f;
    const sy = axis === 'x' ? 1 : f;
    return this.runSelectionTransform('Scale selection', (base) => {
      const center = quadCenter(base.baseQuad);
      const affine: Affine = [sx, 0, 0, sy, center.x - sx * center.x, center.y - sy * center.y];
      return { quad: base.baseQuad.map((p) => applyAffine(affine, p)), affine, homography: null };
    });
  }

  flipSelection(axis: 'horizontal' | 'vertical'): boolean {
    return this.runSelectionTransform('Flip selection', (base) => {
      const center = quadCenter(base.baseQuad);
      const affine: Affine = axis === 'horizontal' ? [-1, 0, 0, 1, 2 * center.x, 0] : [1, 0, 0, -1, 0, 2 * center.y];
      return { quad: base.baseQuad.map((p) => applyAffine(affine, p)), affine, homography: null };
    });
  }

  private startSelectGesture(e: PointerEvent, pt: Point) {
    if (this.selection) {
      const hit = this.hitTestTransformHandles(pt, e.pointerType);
      if (hit) {
        this.beginSelectionTransform(e, pt, hit.mode, hit.handle);
        return;
      }
      if (this.isPointSelected(pt)) {
        this.beginSelectionTransform(e, pt, 'move', -1);
        return;
      }
    }
    if (this.transformSession) {
      this.callbacks.onToast?.('Finish the transform with Done (Enter) or Cancel (Esc) before making a new selection.', 'info');
      return;
    }
    // Start a new rectangle or freehand lasso selection.
    const previous = this.captureSelectionState();
    if (this.selection) {
      this.clearSelectionState();
      this.emitDoc();
    }
    this.gesture = {
      kind: 'select-new',
      pointerId: e.pointerId,
      start: { ...pt },
      lasso: this.selectMode === 'lasso',
      points: [{ ...pt }],
      previous,
    };
    this.requestRender();
  }

  deselect() {
    if (this.transformSession) this.finishTransformSession(true);
    if (!this.selection) return;
    this.clearSelectionState();
    this.emitDoc();
    this.requestRender();
  }

  selectAll() {
    if (this.transformSession) this.finishTransformSession(true);
    if (this.gesture) return;
    this.clearSelectionState();
    this.selection = { x: 0, y: 0, w: this.width, h: this.height };
    this.antsStart = performance.now();
    this.emitDoc();
    this.requestRender();
  }

  /**
   * Toggle Invert Selection: the area outside the current outline becomes the
   * active region (and toggling again restores the original shape). The
   * combined even-odd path drives marching ants, clipping and pixel masks.
   */
  invertSelection(): boolean {
    if (this.gesture) return false;
    if (this.transformSession) {
      this.callbacks.onToast?.('Finish or cancel the transform before inverting the selection.', 'info');
      return false;
    }
    if (!this.selection) {
      this.callbacks.onToast?.('Select an area first (M), then invert it.', 'info');
      return false;
    }
    const W = this.width;
    const H = this.height;
    const outer = new Path2D();
    outer.rect(0, 0, W, H);
    let region: Path2D;
    if (this.selectionPath) {
      region = this.selectionPath;
    } else {
      region = new Path2D();
      const r = rectFromSel(this.selection, W, H);
      region.rect(r.x, r.y, r.w, r.h);
    }
    const next = new Path2D();
    next.addPath(outer);
    next.addPath(region);
    // Rasterise the even-odd complement into a full-canvas mask.
    const maskCanvas = makeCanvas(W, H);
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
    mctx.fillStyle = '#ffffff';
    mctx.fill(next, 'evenodd');
    const md = mctx.getImageData(0, 0, W, H).data;
    const mask = new Uint8Array(W * H);
    let any = false;
    for (let i = 0, p = 3; i < mask.length; i++, p += 4) {
      if (md[p] > 0) {
        mask[i] = 1;
        any = true;
      }
    }
    if (!any) {
      this.callbacks.onToast?.('Inverting removes the whole selection here. Use Deselect instead.', 'info');
      return false;
    }
    this.selection = { x: 0, y: 0, w: W, h: H };
    this.selectionPoints = null;
    this.selectionQuad = null;
    this.selectionPath = next;
    this.selectionMask = mask;
    this.selectionMaskCanvas = maskCanvas;
    this.selectionInverted = !this.selectionInverted;
    this.antsStart = performance.now();
    this.emitDoc();
    this.requestRender();
    return true;
  }

  /** Fill the active selection with the primary color (or a supplied color) as one undoable step. */
  fillSelection(color: ColorValue = this.primary, label = 'Fill selection'): boolean {
    if (this.transformSession) {
      this.callbacks.onToast?.('Finish or cancel the transform before filling the selection.', 'info');
      return false;
    }
    if (!this.selection) {
      this.callbacks.onToast?.('Select an area first (M).', 'info');
      return false;
    }
    const frame = this.getActiveFrame();
    const layer = this.getActiveLayer(frame);
    if (!layer) {
      this.toastFolderSelected();
      return false;
    }
    if (this.isTextLayer(layer)) {
      this.blockTextLayerForPixels(layer, 'fill the selection on it');
      return false;
    }
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked.', 'info');
      return false;
    }
    const prev = this.snapshot();
    const working = cloneCanvas(layer.canvas);
    const wctx = working.getContext('2d')!;
    wctx.save();
    this.clipSelection(wctx);
    wctx.globalAlpha = clamp(Number.isFinite(color.a) ? color.a : 1, 0, 1);
    wctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'source-over';
    wctx.fillStyle = colorToCss(color, 1);
    wctx.fillRect(0, 0, this.width, this.height);
    wctx.restore();
    layer.canvas = working;
    this.ghostKey = '';
    this.pushHistory(label, prev, 0);
    return true;
  }

  /**
   * Enter a persistent transform session for the active selection. Handles,
   * quick Rotate/Scale/Flip and body drags preview freely; Done commits one
   * undoable/timelapse-aware Transform selection step and Cancel restores the
   * original pixels and selection.
   */
  beginTransformSession(): boolean {
    if (this.transformSession) return true;
    if (this.gesture) return false;
    if (!this.selection) {
      this.callbacks.onToast?.('Select an area first (M).', 'info');
      return false;
    }
    if (this.selectionInverted) {
      this.callbacks.onToast?.('Invert Selection is active. Invert it back or deselect before transforming.', 'info');
      return false;
    }
    const frame = this.getActiveFrame();
    const layer = this.getActiveLayer(frame);
    if (!layer) {
      this.toastFolderSelected();
      return false;
    }
    if (this.isTextLayer(layer)) {
      this.blockTextLayerForPixels(layer, 'move or transform its pixels');
      return false;
    }
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked. Unlock it to move or transform pixels.', 'info');
      return false;
    }
    const baseQuad = this.getSelectionQuad();
    if (!baseQuad || !quadIsConvex(baseQuad)) return false;
    const baseline = this.snapshot();
    this.transformSession = {
      baseline,
      layer,
      originalCanvas: layer.canvas,
      previousSel: this.captureSelectionState(),
      dirty: false,
    };
    if (this.activeTool !== 'select') {
      this.activeTool = 'select';
      this.callbacks.onToolChange?.('select');
    }
    this.updateCursor();
    this.emitDoc();
    this.requestRender();
    return true;
  }

  getTransformSessionActive(): boolean {
    return !!this.transformSession;
  }

  /** Commit or discard the active transform session. */
  finishTransformSession(commit = true): boolean {
    const session = this.transformSession;
    if (!session) return false;
    if (this.gesture) this.finishGesture();
    if (!commit) {
      session.layer.canvas = session.originalCanvas;
      this.restoreSelectionState(session.previousSel);
      this.transformSession = null;
      this.ghostKey = '';
      this.emitDoc();
      this.requestRender();
      return true;
    }
    this.transformSession = null;
    if (session.dirty) {
      // The session baseline is the pre-transform snapshot; the current layer
      // already holds the final preview pixels, so one history entry covers it.
      this.pushHistory('Transform selection', session.baseline, 0);
    } else {
      this.emitDoc();
      this.requestRender();
    }
    return true;
  }

  cancelTransformSession(): boolean {
    return this.finishTransformSession(false);
  }

  copySelection(): boolean {
    if (!this.selection) {
      this.callbacks.onToast?.('Select an area first (M).', 'info');
      return false;
    }
    const frame = this.getActiveFrame();
    const layer = this.getActiveLayer(frame);
    if (!layer) return false;
    const sr = rectFromSel(this.selection, this.width, this.height);
    const c = makeCanvas(Math.max(1, sr.w), Math.max(1, sr.h));
    if (sr.w > 0 && sr.h > 0) {
      const cctx = c.getContext('2d')!;
      if (this.selectionMaskCanvas) {
        // Freehand selection: copy only pixels inside the lasso outline.
        cctx.drawImage(layer.canvas, -sr.x, -sr.y);
        cctx.globalCompositeOperation = 'destination-in';
        cctx.drawImage(this.selectionMaskCanvas, 0, 0);
        cctx.globalCompositeOperation = 'source-over';
      } else {
        cctx.drawImage(layer.canvas, sr.x, sr.y, sr.w, sr.h, 0, 0, sr.w, sr.h);
      }
    }
    this.clipboard = { canvas: c };
    // best-effort system clipboard copy
    try {
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        c.toBlob((blob) => {
          if (blob) navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(() => {});
        }, 'image/png');
      }
    } catch {
      /* ignore */
    }
    return true;
  }

  cutSelection() {
    if (this.transformSession) {
      this.callbacks.onToast?.('Finish or cancel the transform before cutting the selection.', 'info');
      return;
    }
    if (!this.selection) {
      this.callbacks.onToast?.('Select an area first (M).', 'info');
      return;
    }
    const frame = this.getActiveFrame();
    const layer = this.getActiveLayer(frame);
    if (!layer) return;
    if (this.isTextLayer(layer)) {
      this.blockTextLayerForPixels(layer, 'cut pixels from it');
      return;
    }
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked.', 'info');
      return;
    }
    if (!this.copySelection()) return;
    this.clearSelectionPixels('Cut selection', true);
  }

  clearSelectionPixels(label = 'Clear selection', keepSelection = true) {
    if (this.transformSession) {
      this.callbacks.onToast?.('Finish or cancel the transform before clearing selected pixels.', 'info');
      return;
    }
    if (!this.selection) return;
    const frame = this.getActiveFrame();
    const layer = this.getActiveLayer(frame);
    if (!layer) return;
    if (this.isTextLayer(layer)) {
      this.blockTextLayerForPixels(layer, 'clear pixels from it');
      return;
    }
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked.', 'info');
      return;
    }
    const sr = rectFromSel(this.selection, this.width, this.height);
    if (sr.w <= 0 || sr.h <= 0) return;
    const prev = this.snapshot();
    const working = cloneCanvas(layer.canvas);
    const wctx = working.getContext('2d')!;
    wctx.save();
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.selectionMaskCanvas) {
      // Clear only lasso-selected pixels; the rest of the bounding box stays intact.
      wctx.globalCompositeOperation = 'destination-out';
      wctx.drawImage(this.selectionMaskCanvas, sr.x, sr.y);
    } else {
      wctx.globalCompositeOperation = 'source-over';
      wctx.clearRect(sr.x, sr.y, sr.w, sr.h);
    }
    wctx.restore();
    layer.canvas = working;
    if (!keepSelection) this.clearSelectionState();
    this.pushHistory(label, prev, 0);
  }

  hasClipboard(): boolean {
    return !!this.clipboard;
  }

  pasteClipboard() {
    if (this.transformSession) {
      this.callbacks.onToast?.('Finish or cancel the transform before pasting.', 'info');
      return;
    }
    if (!this.clipboard) {
      this.callbacks.onToast?.('Nothing to paste yet. Copy a selection first (Ctrl+C) or paste an image from your clipboard.', 'info');
      return;
    }
    const frame = this.getActiveFrame();
    const layer = this.getActiveLayer(frame);
    if (!layer) return;
    if (this.isTextLayer(layer)) {
      this.blockTextLayerForPixels(layer, 'paste pixels onto it');
      return;
    }
    if (layer.locked) {
      this.callbacks.onToast?.('This layer is locked.', 'info');
      return;
    }
    const clip = this.clipboard.canvas;
    const prev = this.snapshot();
    const working = cloneCanvas(layer.canvas);
    const wctx = working.getContext('2d')!;
    let px: number;
    let py: number;
    if (this.selection) {
      px = Math.round(this.selection.x);
      py = Math.round(this.selection.y);
    } else {
      px = Math.round((this.width - clip.width) / 2);
      py = Math.round((this.height - clip.height) / 2);
    }
    wctx.drawImage(clip, px, py);
    layer.canvas = working;
    this.clearSelectionState();
    this.selection = {
      x: clamp(px, -clip.width, this.width),
      y: clamp(py, -clip.height, this.height),
      w: clip.width,
      h: clip.height,
    };
    this.antsStart = performance.now();
    this.pushHistory('Paste', prev, 0);
  }

  /** Paste an image from the system clipboard or drop as a new layer. */
  async importImage(file: Blob, name = 'Imported image') {
    try {
      const img = await decodeBlob(file);
      const iw = 'width' in img ? img.width : 0;
      const ih = 'height' in img ? img.height : 0;
      if (!iw || !ih) throw new Error('Empty image');
      this.closePendingBeforeAction();
      const prev = this.snapshot();
      const cleanName = name.slice(0, 40) || 'Imported image';
      const drawImported = (target: HTMLCanvasElement) => {
        const ctx = target.getContext('2d')!;
        const scale = Math.min(1, this.width / iw, this.height / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (this.width - dw) / 2, (this.height - dh) / 2, dw, dh);
      };
      if (this.inLayerTimeline()) {
        if (this.layerTracks.length >= MAX_LAYER_TRACKS) {
          if ('close' in img && typeof (img as ImageBitmap).close === 'function') (img as ImageBitmap).close();
          this.callbacks.onToast?.(`A layer timeline can hold up to ${MAX_LAYER_TRACKS} layers.`, 'info');
          return;
        }
        const canvas = makeCanvas(this.width, this.height);
        drawImported(canvas);
        if ('close' in img && typeof (img as ImageBitmap).close === 'function') (img as ImageBitmap).close();
        const activeIdx = this.layerTracks.findIndex((t) => t.id === this.activeTrackId);
        const track: InternalLayerTrack = {
          id: uid('trk'),
          name: cleanName,
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          locked: false,
          alphaLock: false,
          clipping: false,
          keyframes: [],
        };
        const col = clamp(this.activeColumn, 0, Math.max(0, this.layerFrameCount - 1));
        if (col > 0) track.keyframes.push(this.makeTrackKeyframe(track, 0));
        track.keyframes.push(this.makeTrackKeyframe(track, col, canvas));
        this.syncWholeTrack(track);
        this.layerTracks.splice(activeIdx + 1, 0, track);
        this.activeTrackId = track.id;
        this.clearSelectionState();
        this.ghostKey = '';
        this.pushHistory('Import image', prev, this.layerBytes());
        this.callbacks.onToast?.(`Added â€œ${cleanName}â€ as a new layer.`, 'success');
        return;
      }
      const frame = this.getActiveFrame();
      const layer = this.createBlankLayer(cleanName);
      drawImported(layer.canvas);
      if ('close' in img && typeof (img as ImageBitmap).close === 'function') (img as ImageBitmap).close();
      const tree = this.buildLayerTree(frame);
      const active = frame.layers.find((l) => l.id === frame.activeLayerId);
      if (active && this.isFolder(active)) {
        active.collapsed = false;
        layer.parentId = active.id;
        const end = this.subtreeEndIndex(frame, tree, active);
        frame.layers.splice(end + 1, 0, layer);
      } else if (active) {
        layer.parentId = active.parentId ?? null;
        frame.layers.splice(frame.layers.indexOf(active) + 1, 0, layer);
      } else {
        frame.layers.push(layer);
      }
      frame.activeLayerId = layer.id;
      this.clearSelectionState();
      this.ghostKey = '';
      this.pushHistory('Import image', prev, this.layerBytes());
      this.callbacks.onToast?.(`Added â€œ${cleanName}â€ as a new layer.`, 'success');
    } catch (err) {
      console.error(err);
      this.callbacks.onToast?.('That file could not be read as an image.', 'error');
    }
  }

  /* ================================================================ */
  /*  Text                                                            */
  /* ================================================================ */

  /** Vector text source of the active text layer (or a specific text layer id), as a defensive copy. */
  getVectorText(layerId?: string): VectorTextData | null {
    const frame = this.getActiveFrame();
    const id = layerId ?? frame.activeLayerId;
    const layer = frame.layers.find((l) => l.id === id);
    if (!layer || !this.isTextLayer(layer)) return null;
    return cloneVectorText(layer.vectorText);
  }

  /** Oriented world-space bounding quad [TL, TR, BR, BL] of the active text piece, for UI/tests. */
  getActiveTextQuad(layerId?: string): Point[] | null {
    const data = this.getVectorText(layerId);
    return data ? vectorTextQuad(data) : null;
  }

  /** Open the text editor for an existing vector text layer. */
  editTextLayer(layerId?: string) {
    const frame = this.getActiveFrame();
    const id = layerId ?? frame.activeLayerId;
    const layer = frame.layers.find((l) => l.id === id);
    if (!layer || !this.isTextLayer(layer)) {
      this.callbacks.onToast?.('Select a vector text layer to edit its text.', 'info');
      return;
    }
    this.callbacks.onEditText?.(layer.id);
  }

  /**
   * Create a new vector text layer above the active node, or update an existing
   * vector text layer's content/style (keeping its move/rotate/scale transform).
   * The string stays editable and sharp until the layer is explicitly rasterized.
   */
  commitText(opts: TextOptions, editLayerId?: string | null) {
    if (!opts.text.trim()) return;
    this.closePendingBeforeAction();
    if (editLayerId) {
      if (this.updateVectorTextLayer(editLayerId, opts)) this.callbacks.onToolChange?.('text');
      return;
    }
    const data = this.vectorTextFromOptions(opts);
    if (this.inLayerTimeline()) {
      // Layer-keyframe timeline: a new text piece becomes its own editable layer row.
      if (this.layerTracks.length >= MAX_LAYER_TRACKS) {
        this.callbacks.onToast?.(`A layer timeline can hold up to ${MAX_LAYER_TRACKS} layers.`, 'info');
        return;
      }
      const prev = this.snapshot();
      const track: InternalLayerTrack = {
        id: uid('trk'),
        name: textLayerName(opts.text).slice(0, 44),
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        locked: false,
        alphaLock: false,
        clipping: false,
        keyframes: [],
      };
      const col = clamp(this.activeColumn, 0, Math.max(0, this.layerFrameCount - 1));
      if (col > 0) track.keyframes.push(this.makeTrackKeyframe(track, 0));
      const kf = this.makeTrackKeyframe(track, col);
      this.setVectorTextLayer(kf.layer, data);
      track.keyframes.push(kf);
      const activeIdx = this.layerTracks.findIndex((t) => t.id === this.activeTrackId);
      this.layerTracks.splice(activeIdx >= 0 ? activeIdx + 1 : this.layerTracks.length, 0, track);
      this.syncWholeTrack(track);
      this.activeTrackId = track.id;
      this.lastTextTap = null;
      this.clearSelectionState();
      this.ghostKey = '';
      this.pushHistory('Add text', prev, 0);
      this.callbacks.onToolChange?.('text');
      return;
    }
    const frame = this.getActiveFrame();
    const active = frame.layers.find((l) => l.id === frame.activeLayerId) ?? null;
    const prev = this.snapshot();
    const layer: InternalLayer = {
      ...this.createBlankLayer(textLayerName(opts.text)),
      kind: 'text',
      vectorText: data,
      canvas: this.renderVectorTextCanvas(data),
    };
    const tree = this.buildLayerTree(frame);
    if (active && this.isFolder(active)) {
      active.collapsed = false;
      layer.parentId = active.id;
      const end = this.subtreeEndIndex(frame, tree, active);
      frame.layers.splice(end + 1, 0, layer);
    } else if (active) {
      layer.parentId = active.parentId ?? null;
      const idx = frame.layers.indexOf(active);
      frame.layers.splice(idx + 1, 0, layer);
    } else {
      frame.layers.push(layer);
    }
    frame.activeLayerId = layer.id;
    this.lastTextTap = null;
    this.clearSelectionState();
    this.ghostKey = '';
    this.pushHistory('Add text', prev, 0);
    this.callbacks.onToolChange?.('text');
  }

  /** Update a vector text layer from editor options while preserving its transform. */
  updateVectorTextLayer(layerId: string, opts: TextOptions, label = 'Edit text'): boolean {
    const frame = this.getActiveFrame();
    const layer = frame.layers.find((l) => l.id === layerId);
    if (!layer || !this.isTextLayer(layer)) return false;
    if (layer.locked) {
      this.callbacks.onToast?.('This text layer is locked. Unlock it to edit.', 'info');
      return false;
    }
    const old = layer.vectorText;
    const merged: VectorTextData = {
      ...old,
      x: old.x,
      y: old.y,
      rotation: old.rotation,
      scaleX: old.scaleX,
      scaleY: old.scaleY,
      text: opts.text,
      fontFamily: opts.fontFamily,
      fontSize: opts.fontSize,
      bold: opts.bold,
      italic: opts.italic,
      color: opts.color,
      align: opts.align,
      outline: opts.outline,
      strokeColor: opts.strokeColor ?? this.secondary,
      strokeWidth: opts.strokeWidth,
      vertical: opts.vertical,
      letterSpacing: opts.letterSpacing,
      lineSpacing: opts.lineSpacing,
      background: opts.background ?? null,
    };
    const next = sanitizeVectorText(merged);
    if (!next) return false;
    this.closePendingBeforeAction();
    const prev = this.snapshot();
    this.setVectorTextLayer(layer, next);
    this.ghostKey = '';
    this.pushHistory(label, prev, 0);
    return true;
  }

  /** Move, scale or rotate a vector text layer programmatically (used by tests/quick actions). */
  transformVectorText(layerId: string, patch: Partial<Pick<VectorTextData, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY'>>, label = 'Transform text'): boolean {
    const frame = this.getActiveFrame();
    const layer = frame.layers.find((l) => l.id === layerId);
    if (!layer || !this.isTextLayer(layer)) return false;
    if (layer.locked) {
      this.callbacks.onToast?.('This text layer is locked. Unlock it to transform.', 'info');
      return false;
    }
    const next = sanitizeVectorText({ ...layer.vectorText, ...patch });
    if (!next) return false;
    const prev = this.snapshot();
    this.setVectorTextLayer(layer, next);
    this.ghostKey = '';
    this.pushHistory(label, prev, 0);
    return true;
  }

  /** Freeze a vector text layer into ordinary pixels; the source text is dropped permanently (undo restores it). */
  rasterizeTextLayer(layerId?: string): boolean {
    this.closePendingBeforeAction();
    const frame = this.getActiveFrame();
    const id = layerId ?? frame.activeLayerId;
    const layer = frame.layers.find((l) => l.id === id);
    if (!layer || !this.isTextLayer(layer)) {
      this.callbacks.onToast?.('Select a vector text layer to rasterize.', 'info');
      return false;
    }
    if (layer.locked) {
      this.callbacks.onToast?.('This text layer is locked. Unlock it first.', 'info');
      return false;
    }
    const prev = this.snapshot();
    layer.kind = 'layer';
    (layer as InternalLayer).vectorText = undefined;
    this.ghostKey = '';
    this.pushHistory('Rasterize text', prev, 0);
    this.callbacks.onToast?.('Text rasterized to pixels. It can now be painted, filtered or perspective-transformed.', 'success');
    return true;
  }

  /** Top-most visible vector text layer under a document point, if any. */
  private textLayerAt(frame: InternalFrame, pt: Point): InternalLayer | null {
    const rows = this.layerDisplayRows(frame);
    for (const l of rows) {
      if (!l.visible || !this.isTextLayer(l)) continue;
      if (pointInVectorText(l.vectorText, pt)) return l;
    }
    return null;
  }

  /**
   * Text tool pointer behavior: press an existing text piece to select and move
   * it, drag its handles to scale/rotate, double-click/double-tap to edit the
   * string and styling, or click empty canvas to create a new vector text piece.
   */
  private startTextPointer(e: PointerEvent, pt: Point) {
    const frame = this.getActiveFrame();
    const active = this.getActiveLayer(frame);
    const now = performance.now();
    // Handles of the currently selected text piece (kept outside glyph bounds for the rotate grip).
    if (active && this.isTextLayer(active) && !active.locked) {
      const hit = hitTestVectorTextHandle(active.vectorText, pt, this.view.scale || 1, e.pointerType);
      if (hit) {
        this.beginTextTransformGesture(e, pt, active, hit.mode, hit.handle);
        return;
      }
    }
    const hitLayer = this.textLayerAt(frame, pt);
    if (hitLayer && this.isTextLayer(hitLayer)) {
      const isDouble =
        (e.pointerType === 'mouse' && e.detail >= 2) ||
        !!(
          this.lastTextTap &&
          this.lastTextTap.layerId === hitLayer.id &&
          now - this.lastTextTap.time < 380 &&
          Math.hypot(e.clientX - this.lastTextTap.x, e.clientY - this.lastTextTap.y) < 12
        );
      if (hitLayer.id !== frame.activeLayerId) {
        frame.activeLayerId = hitLayer.id;
        this.ghostKey = '';
        this.emitDoc();
      }
      if (isDouble) {
        this.lastTextTap = null;
        this.callbacks.onEditText?.(hitLayer.id);
        this.requestRender();
        return;
      }
      this.lastTextTap = { time: now, layerId: hitLayer.id, x: e.clientX, y: e.clientY };
      if (hitLayer.locked) {
        this.callbacks.onToast?.('This text layer is locked. Unlock it to move, scale or edit it.', 'info');
        this.requestRender();
        return;
      }
      this.beginTextTransformGesture(e, pt, hitLayer, 'move', -1);
      return;
    }
    if (!active) {
      this.toastFolderSelected();
      return;
    }
    if (active.locked) {
      this.callbacks.onToast?.('This layer is locked. Unlock it in the Layers panel to add text.', 'info');
      return;
    }
    this.lastTextTap = null;
    this.callbacks.onRequestText?.({ x: pt.x, y: pt.y });
  }

  private beginTextTransformGesture(
    e: PointerEvent,
    pt: Point,
    layer: InternalLayer,
    mode: 'move' | 'scale' | 'rotate',
    handle: number,
  ) {
    if (!this.isTextLayer(layer)) return;
    if (layer.locked) {
      this.callbacks.onToast?.('This text layer is locked. Unlock it to transform it.', 'info');
      return;
    }
    const frame = this.getActiveFrame();
    const prev = this.snapshot();
    const working = makeCanvas(this.width, this.height);
    const data = cloneVectorText(layer.vectorText);
    this.gesture = {
      kind: 'text-transform',
      pointerId: e.pointerId,
      prev,
      frame,
      layer,
      original: cloneVectorText(data),
      originalCanvas: layer.canvas,
      working,
      startData: cloneVectorText(data),
      mode,
      handle,
      start: { ...pt },
      moved: false,
    };
    this.updateCursor();
  }

  private applyTextTransformInput(g: TextTransformGesture, pt: Point, shiftKey: boolean) {
    const next = applyVectorTextDrag(g.startData, g.mode, g.handle, g.start, pt, shiftKey);
    const a = g.startData;
    const changed =
      Math.abs(next.x - a.x) > 0.001 ||
      Math.abs(next.y - a.y) > 0.001 ||
      Math.abs(next.rotation - a.rotation) > 0.0005 ||
      Math.abs(next.scaleX - a.scaleX) > 0.0005 ||
      Math.abs(next.scaleY - a.scaleY) > 0.0005;
    if (!changed) return;
    g.moved = true;
    g.layer.vectorText = next;
    const ctx = g.working.getContext('2d')!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    renderVectorText(ctx, next);
    ctx.restore();
    g.layer.canvas = g.working;
    this.ghostKey = '';
    this.requestRender();
  }

  private updateTextHoverCursor(e: PointerEvent) {
    const canvas = this.viewCanvas;
    if (!canvas) return;
    const frame = this.getActiveFrame();
    const active = this.getActiveLayer(frame);
    const pt = this.clientToDoc(e.clientX, e.clientY);
    if (active && this.isTextLayer(active)) {
      const hit = hitTestVectorTextHandle(active.vectorText, pt, this.view.scale || 1, e.pointerType);
      if (hit) {
        if (hit.mode === 'rotate') canvas.style.cursor = 'grab';
        else if (hit.handle < 4) canvas.style.cursor = hit.handle === 0 || hit.handle === 2 ? 'nwse-resize' : 'nesw-resize';
        else canvas.style.cursor = hit.handle === 4 || hit.handle === 6 ? 'ns-resize' : 'ew-resize';
        return;
      }
    }
    const over = this.textLayerAt(frame, pt);
    canvas.style.cursor = over ? 'move' : 'text';
  }

  /* ================================================================ */
  /*  Filters & adjustments (live preview + undoable apply)           */
  /* ================================================================ */

  /** Compute a filtered copy of the active layer for on-canvas preview. */
  previewFilter(filter: FilterId, params: FilterParams): boolean {
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || this.isTextLayer(layer)) {
      this.filterPreview = null;
      this.requestRender();
      return false;
    }
    if (this.gesture) this.finishGesture();
    const source = layer.canvas;
    let result = applyFilter(source, filter, params);
    const rctx = result.getContext('2d', { willReadFrequently: true })!;
    if (layer.alphaLock) {
      // Alpha lock keeps the original silhouette while colours are adjusted.
      const sdata = source.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, this.width, this.height);
      const rimg = rctx.getImageData(0, 0, this.width, this.height);
      for (let i = 3; i < rimg.data.length; i += 4) rimg.data[i] = sdata.data[i];
      rctx.putImageData(rimg, 0, 0);
    }
    if (this.selection) {
      // Filters respect rectangular and freehand selections.
      const clipped = makeCanvas(this.width, this.height);
      const cctx = clipped.getContext('2d')!;
      cctx.drawImage(source, 0, 0);
      cctx.save();
      this.clipSelection(cctx);
      cctx.drawImage(result, 0, 0);
      cctx.restore();
      result = clipped;
    }
    this.filterPreview = { layerId: layer.id, source, result, filter, params: { ...params } };
    this.requestRender();
    return true;
  }

  /** Commit the current live filter preview as one undoable, timelapse-aware step. */
  applyFilterPreview(): boolean {
    const preview = this.filterPreview;
    if (!preview) return false;
    const layer = this.getActiveLayer();
    if (!layer || layer.locked || this.isTextLayer(layer) || layer.id !== preview.layerId || layer.canvas !== preview.source) {
      this.cancelFilterPreview();
      return false;
    }
    const prev = this.snapshot();
    this.filterPreview = null;
    layer.canvas = preview.result;
    this.pushHistory(`Filter: ${FILTER_LABELS[preview.filter] ?? preview.filter}`, prev, 0);
    return true;
  }

  /** Discard the live preview without changing layer pixels. */
  cancelFilterPreview() {
    if (!this.filterPreview) return;
    this.filterPreview = null;
    this.requestRender();
  }

  hasFilterPreview(): boolean {
    return !!this.filterPreview;
  }

  /* ================================================================ */
  /*  Projects: new / save / load / demo                              */
  /* ================================================================ */

  newProject(opts: NewProjectOptions) {
    const startAnimate = opts.mode === 'animate';
    this.mode = startAnimate ? 'animate' : 'illustrate';
    this.initBlankDoc(opts.name, opts.width, opts.height, opts.background, false, opts.backgroundColor);
    if (startAnimate) {
      // Animation documents get their own blank timeline frame and layer stack.
      this.initializeAnimationWorkspace(true, opts.background);
      if (opts.timelineStyle === 'layers') {
        // Start directly in the separated layer-keyframe timeline: the blank
        // frame becomes the base row/keyframe; history stays empty.
        this.enterLayerTimelineFromFrames();
        this.resetHist('animate');
      }
    }
    this.fitView();
    this.timelapse.reset();
    this.captureSeq = 0;
    this.enqueueTimelapse('New canvas', null, 0);
    this.emitDoc();
    this.requestRender();
  }

  async loadDemo() {
    this.busyStart('Painting the demo artworkÃ¢â‚¬Â¦');
    try {
      const demo = await buildDemoArtwork();
      if (this.gesture) this.gesture = null;
      this.width = demo.width;
      this.height = demo.height;
      this.title = demo.title;
      this.fps = demo.fps;
      this.playMode = demo.playMode;
      this.onion = { ...demo.onion };
      this.background = { mode: 'white', color: '#f7f3ea' };
      this.clearSelectionState();
      this.transformSession = null;
      this.lastTextTap = null;
      this.clipboard = null;
      this.resetSymmetryState();
      this.filterPreview = null;
      this.pendingInteraction = null;
      this.stopPlaybackInternal();
      this.layerCounter = 8;
      this.frames = demo.frames.map((df) => {
        const layers: InternalLayer[] = df.layers.map((dl) => ({
          id: uid('ly'),
          name: dl.name,
          visible: dl.visible,
          opacity: dl.opacity,
          blendMode: dl.blendMode as BlendMode,
          locked: dl.locked,
          alphaLock: dl.alphaLock,
          clipping: dl.clipping,
          canvas: dl.canvas,
        }));
        const active = layers.find((l) => l.name === 'Sky Lanterns') ?? layers[layers.length - 1];
        return { id: uid('fr'), layers, activeLayerId: active.id };
      });
      this.illustrationFrame = this.cloneFrameDeep(this.frames[0]);
      this.animationInitialized = true;
      this.activeFrameId = this.frames[0].id;
      this.mode = 'animate';
      this.timelineStyle = 'frames';
      this.layerTracks = [];
      this.layerFrameCount = 1;
      this.activeTrackId = '';
      this.activeColumn = 0;
      this.resetHist('illustrate');
      this.resetHist('animate');
      this.captureSeq = demo.timelapse.length;
      this.frameThumbCache.clear();
      this.docVersion++;
      this.ghostKey = '';
      this.invalidateScratch();
      this.viewInitialized = false;
      this.fitView();
      this.timelapse.reset();
      this.timelapse.loadSeed(
        demo.timelapse.map((blob, i) => ({
          blob,
          label: i === 0 ? 'Blank canvas' : 'Painting stage',
          workspace: 'animate',
          seq: i + 1,
        })),
      );
      this.emitDoc();
      this.callbacks.onView?.(this.getViewInfo());
      this.requestRender();
    } finally {
      this.busyEnd();
    }
  }

  /* ---------------- Serialization ---------------- */

  private async frameToData(frame: InternalFrame): Promise<ProjectFrameData> {
    const layers: ProjectLayerData[] = [];
    const hierarchy = this.frameHasFolders(frame);
    let activeIndex = 0;
    for (let i = 0; i < frame.layers.length; i++) {
      const l = frame.layers[i];
      if (l.id === frame.activeLayerId) activeIndex = i;
      const textLayer = this.isTextLayer(l);
      const kind: LayerKind = this.isFolder(l) ? 'folder' : textLayer ? 'text' : 'layer';
      const extra: Partial<ProjectLayerData> = {
        ...(hierarchy
          ? {
              id: l.id,
              parentId: l.parentId ?? null,
              collapsed: this.isFolder(l) ? l.collapsed === true : false,
            }
          : {}),
        ...(hierarchy || kind !== 'layer' ? { kind } : {}),
        ...(textLayer ? { text: cloneVectorText(l.vectorText) } : {}),
      };
      if (this.isFolder(l)) {
        layers.push({
          name: l.name,
          visible: l.visible,
          opacity: l.opacity,
          blendMode: l.blendMode,
          locked: l.locked,
          alphaLock: l.alphaLock,
          clipping: l.clipping,
          png: '',
          ...extra,
        });
        continue;
      }
      const blob = await canvasToBlob(l.canvas, 'image/png');
      layers.push({
        name: l.name,
        visible: l.visible,
        opacity: l.opacity,
        blendMode: l.blendMode,
        locked: l.locked,
        alphaLock: l.alphaLock,
        clipping: l.clipping,
        png: await blobToDataUrl(blob),
        ...extra,
      });
    }
    return { layers, activeLayerIndex: activeIndex };
  }

  private async decodeFrameData(df: ProjectFrameData | undefined, w: number, h: number): Promise<InternalFrame> {
    const raw = Array.isArray(df?.layers) ? df!.layers.slice(0, 96) : [];
    const layers: InternalLayer[] = [];
    const serializedIds: (string | null)[] = [];
    const serializedParents: (string | null)[] = [];
    const idMap = new Map<string, string>();
    for (const dl of raw) {
      if (!dl || typeof dl !== 'object') continue;
      const folder = dl.kind === 'folder';
      const vector = !folder && dl.kind === 'text' ? sanitizeVectorText(dl.text) : null;
      const canvas = folder ? makeCanvas(1, 1) : makeCanvas(w, h);
      if (vector) {
        // Vector text is the source of truth: regenerate crisp pixels in the current fonts.
        renderVectorText(canvas.getContext('2d')!, vector);
      } else if (!folder && dl.png) {
        const blob = await dataUrlToBlob(dl.png);
        const img = await decodeBlob(blob);
        canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
        if ('close' in img && typeof (img as ImageBitmap).close === 'function') (img as ImageBitmap).close();
      }
      const rawOpacity = Number(dl.opacity);
      const nid = uid('ly');
      const sid = typeof dl.id === 'string' && dl.id ? dl.id : null;
      if (sid) idMap.set(sid, nid);
      serializedIds.push(sid);
      serializedParents.push(typeof dl.parentId === 'string' && dl.parentId ? dl.parentId : null);
      layers.push({
        id: nid,
        name: String(dl.name || (folder ? 'Folder' : 'Layer')).slice(0, 48),
        visible: dl.visible !== false,
        opacity: clamp(Number.isFinite(rawOpacity) ? rawOpacity : 1, 0, 1),
        blendMode: (BLEND_MODES.some((b) => b.id === dl.blendMode) ? dl.blendMode : 'source-over') as BlendMode,
        locked: !!dl.locked,
        alphaLock: !!dl.alphaLock,
        clipping: !!dl.clipping,
        canvas,
        kind: folder ? 'folder' : vector ? 'text' : 'layer',
        parentId: null,
        collapsed: folder ? dl.collapsed === true : false,
        ...(vector ? { vectorText: vector } : {}),
      });
    }
    if (layers.length) {
      // Remap serialized parent ids to the fresh ids; drop parent links that
      // reference missing layers or plain (non-folder) layers.
      const byId = new Map(layers.map((l) => [l.id, l]));
      layers.forEach((l, i) => {
        const sp = serializedParents[i];
        const pid = sp ? idMap.get(sp) : undefined;
        const parent = pid ? byId.get(pid) : undefined;
        l.parentId = parent && parent.id !== l.id && this.isFolder(parent) ? parent.id : null;
      });
      // Break any cycles and normalise preorder by rebuilding the tree once.
      const normalized = this.buildLayerTree({ id: 'decode', layers, activeLayerId: layers[0].id });
      const flat = this.flattenLayerTree(normalized.roots);
      layers.splice(0, layers.length, ...flat);
    }
    if (!layers.length) {
      layers.push({
        id: uid('ly'),
        name: 'Layer 1',
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        locked: false,
        alphaLock: false,
        clipping: false,
        canvas: makeCanvas(w, h),
        kind: 'layer',
        parentId: null,
        collapsed: false,
      });
    }
    const ai = clamp(Math.round(Number(df?.activeLayerIndex) || 0), 0, layers.length - 1);
    return { id: uid('fr'), layers, activeLayerId: layers[ai].id };
  }

  /** Serialize the separated layer-keyframe timeline: every keyframe owns its drawing PNG. */
  private async serializeLayerTimelineData(
    tick: () => void,
  ): Promise<ProjectLayerTimelineData> {
    const tracks: ProjectLayerTrackData[] = [];
    for (const t of this.layerTracks) {
      const keyframes: ProjectTrackKeyframeData[] = [];
      for (const k of t.keyframes.slice().sort((a, b) => a.frame - b.frame)) {
        const blob = await canvasToBlob(k.layer.canvas, 'image/png');
        keyframes.push({
          frame: k.frame,
          png: await blobToDataUrl(blob),
          ...(this.isTextLayer(k.layer) ? { kind: 'text' as const, text: cloneVectorText(k.layer.vectorText) } : {}),
        });
        tick();
      }
      tracks.push({
        name: t.name,
        visible: t.visible,
        opacity: t.opacity,
        blendMode: t.blendMode,
        locked: t.locked,
        alphaLock: t.alphaLock,
        clipping: t.clipping,
        keyframes,
      });
    }
    const frameCount = clamp(this.layerFrameCount, 1, MAX_LAYER_FRAMES);
    return {
      frameCount,
      activeColumn: clamp(this.activeColumn, 0, Math.max(0, frameCount - 1)),
      activeTrackIndex: Math.max(
        0,
        this.layerTracks.findIndex((t) => t.id === this.activeTrackId),
      ),
      tracks,
    };
  }

  /** Build a portable project manifest. No busy indicator, so autosave can call it silently. */
  async serializeProject(onProgress?: (done: number, total: number) => void): Promise<ProjectFileData> {
    const layerTimelineMode = this.animationInitialized && this.timelineStyle === 'layers';
    const animFrames = this.animationInitialized && !layerTimelineMode ? this.frames : [];
    const keyframeCount = layerTimelineMode ? this.layerTracks.reduce((sum, t) => sum + t.keyframes.length, 0) : 0;
    const layerCount =
      (this.illustrationFrame?.layers.length ?? 0) +
      animFrames.reduce((sum, f) => sum + f.layers.length, 0) +
      keyframeCount;
    const total = Math.max(1, layerCount + this.timelapse.frames.length);
    let done = 0;
    const tick = () => onProgress?.(++done, total);

    const illustration = await this.frameToData(this.illustrationFrame!);
    tick();
    const frames: ProjectFrameData[] = [];
    let layerTimeline: ProjectLayerTimelineData | undefined;
    if (layerTimelineMode) {
      // Layer-keyframe documents store each keyframe once in layerTimeline.
      // The frame list stays empty so keyframes are not duplicated as frames.
      layerTimeline = await this.serializeLayerTimelineData(tick);
    } else {
      for (const f of animFrames) {
        for (let i = 0; i < f.layers.length; i++) tick();
        frames.push(await this.frameToData(f));
      }
    }
    const tlFrames = [];
    for (const f of this.timelapse.frames) {
      tlFrames.push({
        webp: await blobToDataUrl(f.blob),
        label: f.label,
        workspace: f.workspace,
        seq: f.seq,
      });
      tick();
    }
    return {
      format: 'the-free-2d-app',
      version: 2,
      title: this.title,
      width: this.width,
      height: this.height,
      fps: this.fps,
      playMode: this.playMode,
      onion: { ...this.onion },
      background: { ...this.background },
      mode: this.mode,
      animationInitialized: this.animationInitialized,
      activeFrameIndex: layerTimelineMode
        ? layerTimeline!.activeColumn
        : this.animationInitialized
          ? this.getActiveFrameIndex()
          : 0,
      timelineStyle: layerTimelineMode ? 'layers' : 'frames',
      illustration,
      frames,
      ...(layerTimeline ? { layerTimeline } : {}),
      timelapse: { fps: TL_FPS, frames: tlFrames },
    };
  }

  async saveProject(): Promise<Blob> {
    this.busyStart('Packing projectÃ¢â‚¬Â¦');
    try {
      const manifest = await this.serializeProject((done, total) => this.busyProgress(done / total));
      return new Blob([JSON.stringify(manifest)], { type: 'application/json' });
    } finally {
      this.busyEnd();
    }
  }

  async saveProjectAndDownload() {
    try {
      const blob = await this.saveProject();
      downloadBlob(blob, `${safeFilename(this.title)}.f2d`);
      this.callbacks.onToast?.(`Project downloaded as ${safeFilename(this.title)}.f2d`, 'success');
    } catch (err) {
      console.error(err);
      this.callbacks.onToast?.('Could not save the project.', 'error');
    }
  }

  /** Decode and load a project manifest (v2, or legacy v1) into the studio. Throws on corrupt data. */
  async loadProjectData(input: unknown): Promise<void> {
    this.busyStart('Opening artworkÃ¢â‚¬Â¦');
    try {
      const anyData = input as (ProjectFileData | LegacyProjectFileData | null) & Record<string, unknown>;
      if (!anyData || anyData.format !== 'the-free-2d-app' || (anyData.version !== 2 && anyData.version !== 1)) {
        throw new Error('Not a valid The Free 2D App project');
      }
      const isV2 = anyData.version === 2;
      const v2 = anyData as unknown as ProjectFileData;
      const v1 = anyData as unknown as LegacyProjectFileData;
      const w = clamp(Math.round(Number(anyData.width) || 0), 16, 4096);
      const h = clamp(Math.round(Number(anyData.height) || 0), 16, 4096);
      if (!Number.isFinite(w) || !Number.isFinite(h) || w < 16 || h < 16) throw new Error('Invalid canvas size');

      let illustrationData: ProjectFrameData;
      let frameDataList: ProjectFrameData[] = [];
      let layerTlRaw: ProjectLayerTimelineData | undefined;
      let animInit = false;
      let mode: StudioMode = 'illustrate';
      if (isV2) {
        illustrationData = v2.illustration;
        frameDataList = Array.isArray(v2.frames) ? v2.frames.slice(0, 240) : [];
        const rawLT = (v2 as unknown as { layerTimeline?: unknown }).layerTimeline as ProjectLayerTimelineData | undefined;
        if (rawLT && typeof rawLT === 'object' && Array.isArray(rawLT.tracks) && rawLT.tracks.length > 0) {
          layerTlRaw = rawLT;
        }
        const hasLayerTl = !!layerTlRaw;
        animInit = !!v2.animationInitialized && (hasLayerTl || frameDataList.length > 0);
        mode = v2.mode === 'animate' && animInit ? 'animate' : 'illustrate';
        if (!illustrationData || !Array.isArray(illustrationData.layers)) throw new Error('Missing illustration layers');
      } else {
        frameDataList = Array.isArray(v1.frames) ? v1.frames.slice(0, 240) : [];
        if (!frameDataList.length) throw new Error('Project has no frames');
        illustrationData = frameDataList[0];
        animInit = frameDataList.length > 1;
        mode = animInit ? 'animate' : 'illustrate';
      }
      const useLayerTL = isV2 && animInit && !!layerTlRaw;
      const rawTrackList = useLayerTL && layerTlRaw ? layerTlRaw.tracks.slice(0, MAX_LAYER_TRACKS) : [];
      const rawKeyframeCount = rawTrackList.reduce(
        (sum, t) => sum + (Array.isArray(t?.keyframes) ? Math.min(t.keyframes.length, MAX_TRACK_KEYFRAMES) : 0),
        0,
      );
      const layerCount =
        (Array.isArray(illustrationData.layers) ? illustrationData.layers.length : 0) +
        frameDataList.reduce((sum, f) => sum + (Array.isArray(f?.layers) ? f.layers.length : 0), 0) +
        rawKeyframeCount;
      const tlRaw = anyData.timelapse && Array.isArray((anyData.timelapse as { frames?: unknown[] }).frames)
        ? ((anyData.timelapse as { frames: unknown[] }).frames as unknown[])
        : [];
      let step = 0;
      const totalSteps = Math.max(1, layerCount + frameDataList.length + rawKeyframeCount + tlRaw.length + 3);
      const tick = () => this.busyProgress(++step / totalSteps);

      // Decode everything before touching the live engine state.
      const illustrationFrame = await this.decodeFrameData(illustrationData, w, h);
      tick();
      const decodedFrames: InternalFrame[] = [];
      if (animInit && !useLayerTL) {
        for (const df of frameDataList) {
          decodedFrames.push(await this.decodeFrameData(df, w, h));
          tick();
        }
      }

      // Layer-keyframe timeline: decode every keyframe drawing PNG. Any damaged
      // PNG throws here so the gallery can recover the artwork from the journal.
      const decodedTracks: InternalLayerTrack[] = [];
      let decodedFrameCount = 1;
      let decodedActiveColumn = 0;
      let decodedActiveTrackIndex = 0;
      if (useLayerTL && layerTlRaw) {
        decodedFrameCount = clamp(Math.round(Number(layerTlRaw.frameCount) || 1), 1, MAX_LAYER_FRAMES);
        decodedActiveColumn = Math.max(0, Math.round(Number(layerTlRaw.activeColumn) || 0));
        decodedActiveTrackIndex = Math.max(0, Math.round(Number(layerTlRaw.activeTrackIndex) || 0));
        for (const td of rawTrackList) {
          if (!td || typeof td !== 'object') continue;
          const trackId = uid('trk');
          const cleanName = String((td as ProjectLayerTrackData).name || 'Layer').trim().slice(0, 48) || 'Layer';
          const rawOpacity = Number(td.opacity);
          const track: InternalLayerTrack = {
            id: trackId,
            name: cleanName,
            visible: td.visible !== false,
            opacity: clamp(Number.isFinite(rawOpacity) ? rawOpacity : 1, 0, 1),
            blendMode: (BLEND_MODES.some((b) => b.id === td.blendMode) ? td.blendMode : 'source-over') as BlendMode,
            locked: !!td.locked,
            alphaLock: !!td.alphaLock,
            clipping: !!td.clipping,
            keyframes: [],
          };
          const kfs = Array.isArray(td.keyframes) ? td.keyframes.slice(0, MAX_TRACK_KEYFRAMES) : [];
          const usedFrames = new Set<number>();
          for (const kd of kfs) {
            if (!kd || typeof kd !== 'object') throw new Error('Invalid keyframe data');
            const vector = kd.kind === 'text' ? sanitizeVectorText(kd.text) : null;
            if (!vector && (typeof kd.png !== 'string' || !kd.png)) throw new Error('Invalid keyframe data');
            let frame = Math.round(Number(kd.frame));
            if (!Number.isFinite(frame)) frame = 0;
            frame = clamp(frame, 0, MAX_LAYER_FRAMES - 1);
            if (usedFrames.has(frame)) continue;
            const canvas = makeCanvas(w, h);
            if (vector) {
              renderVectorText(canvas.getContext('2d')!, vector);
            } else {
              const blob = await dataUrlToBlob(kd.png);
              const img = await decodeBlob(blob);
              canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
              if ('close' in img && typeof (img as ImageBitmap).close === 'function') (img as ImageBitmap).close();
            }
            usedFrames.add(frame);
            const layer: InternalLayer = {
              id: trackId,
              name: cleanName,
              visible: track.visible,
              opacity: track.opacity,
              blendMode: track.blendMode,
              locked: track.locked,
              alphaLock: track.alphaLock,
              clipping: track.clipping,
              canvas,
              kind: vector ? 'text' : 'layer',
              ...(vector ? { vectorText: vector } : {}),
            };
            track.keyframes.push({ id: uid('kf'), frame, layer });
            decodedFrameCount = Math.max(decodedFrameCount, frame + 1);
            tick();
          }
          track.keyframes.sort((a, b) => a.frame - b.frame);
          if (!track.keyframes.some((k) => k.frame === 0)) {
            track.keyframes.unshift(this.makeTrackKeyframe(track, 0));
          }
          this.syncWholeTrack(track);
          decodedTracks.push(track);
        }
        if (!decodedTracks.length) throw new Error('Missing layer timeline tracks');
        decodedFrameCount = clamp(decodedFrameCount, 1, MAX_LAYER_FRAMES);
        decodedActiveColumn = clamp(decodedActiveColumn, 0, Math.max(0, decodedFrameCount - 1));
      }
      const tlSeeds: TLSeedFrame[] = [];
      let seedIndex = 0;
      for (const item of tlRaw.slice(-TL_MAX_FRAMES)) {
        seedIndex++;
        const url = typeof item === 'string' ? item : typeof (item as { webp?: unknown })?.webp === 'string' ? (item as { webp: string }).webp : '';
        if (!url) continue;
        try {
          const blob = await dataUrlToBlob(url);
          if (blob.size === 0) continue;
          // Validate that the frame is decodable; skip corrupt frames individually.
          const img = await decodeBlob(blob);
          const dims = 'width' in img ? [img.width, img.height] : [0, 0];
          if ('close' in img && typeof (img as ImageBitmap).close === 'function') (img as ImageBitmap).close();
          if (!dims[0] || !dims[1]) continue;
          const obj = typeof item === 'object' && item ? (item as { label?: string; workspace?: string; seq?: number }) : {};
          tlSeeds.push({
            blob,
            label: obj.label,
            workspace: obj.workspace,
            seq: typeof obj.seq === 'number' ? obj.seq : seedIndex,
          });
        } catch (err) {
          console.warn('[project] skipped undecodable timelapse frame', err);
        }
        tick();
      }
      tlSeeds.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));

      // Apply atomically to the engine.
      if (this.gesture) this.gesture = null;
      this.width = w;
      this.height = h;
      this.title = String(anyData.title || 'Untitled').slice(0, 80) || 'Untitled';
      this.fps = clamp(Math.round(Number(anyData.fps) || 12), 1, 30);
      this.playMode = anyData.playMode === 'pingpong' || anyData.playMode === 'once' ? anyData.playMode : 'loop';
      this.onion = { ...DEFAULT_ONION, ...(anyData.onion || {}) };
      // Projects from v2.4+ store the canvas background explicitly. Older files
      // baked white/warm paper into a Paper layer, so falling back to a
      // transparent background keeps their original appearance unchanged.
      const rawBg = isV2 ? (v2 as unknown as { background?: Partial<BackgroundSettings> }).background : undefined;
      this.background = rawBg && typeof rawBg === 'object'
        ? this.normalizeBackground(rawBg, { mode: 'transparent', color: '#f7f3ea' })
        : { mode: 'transparent', color: '#f7f3ea' };
      this.illustrationFrame = illustrationFrame;
      this.frames = animInit && !useLayerTL ? decodedFrames : [];
      this.animationInitialized = animInit;
      this.timelineStyle = useLayerTL ? 'layers' : 'frames';
      this.layerTracks = useLayerTL ? decodedTracks : [];
      this.layerFrameCount = useLayerTL ? decodedFrameCount : 1;
      this.activeTrackId = useLayerTL
        ? (decodedTracks[clamp(decodedActiveTrackIndex, 0, decodedTracks.length - 1)]?.id ?? '')
        : '';
      this.activeColumn = useLayerTL ? decodedActiveColumn : 0;
      this.activeFrameId =
        animInit && !useLayerTL
          ? this.frames[clamp(Math.round(Number(anyData.activeFrameIndex) || 0), 0, this.frames.length - 1)].id
          : '';
      this.mode = mode;
      this.clearSelectionState();
      this.transformSession = null;
      this.lastTextTap = null;
      this.clipboard = null;
      this.resetSymmetryState();
      this.filterPreview = null;
      this.pendingInteraction = null;
      this.stopPlaybackInternal();
      this.resetHist('illustrate');
      this.resetHist('animate');
      this.frameThumbCache.clear();
      this.docVersion++;
      this.ghostKey = '';
      this.invalidateScratch();
      this.viewInitialized = false;
      this.fitView();
      const maxSeed = tlSeeds.reduce((m, f) => Math.max(m, f.seq ?? 0), 0);
      this.captureSeq = tlSeeds.length ? maxSeed : 0;
      this.timelapse.reset();
      if (tlSeeds.length) {
        this.timelapse.loadSeed(tlSeeds);
      } else {
        this.captureSeq = 0;
        this.enqueueTimelapse('Opened artwork', null, 0);
      }
      this.emitDoc();
      this.callbacks.onView?.(this.getViewInfo());
      this.requestRender();
    } finally {
      this.busyEnd();
    }
  }

  async loadProjectFile(file: File) {
    try {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('Not a valid project file');
      }
      await this.loadProjectData(data);
      this.callbacks.onToast?.(`Opened Ã¢â‚¬Å“${this.title}Ã¢â‚¬Â.`, 'success');
    } catch (err) {
      console.error(err);
      this.callbacks.onToast?.(
        `Could not open that project: ${err instanceof Error ? err.message : 'invalid file'}`,
        'error',
      );
    }
  }

  getGalleryThumbnail(): string {
    const c = makeCanvas(480, 300);
    const ctx = c.getContext('2d')!;
    // Transparent canvases preview on white in the gallery; white/custom
    // backgrounds keep their colour through the frame render.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 480, 300);
    const tmp = makeCanvas(this.width, this.height);
    this.renderFrameTo(this.getActiveFrame(), tmp.getContext('2d')!);
    const s = Math.min(456 / this.width, 276 / this.height);
    const dw = this.width * s;
    const dh = this.height * s;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tmp, (480 - dw) / 2, (300 - dh) / 2, dw, dh);
    return c.toDataURL('image/jpeg', 0.86);
  }

  /* ================================================================ */
  /*  Busy indicator & export                                         */
  /* ================================================================ */

  private busyStart(label: string) {
    this.busyDepth++;
    this.busyCancelFlag = false;
    this.busyLabel = label;
    this.callbacks.onBusy?.({ label, progress: 0 });
  }

  private busyProgress(fraction: number, stage?: string) {
    if (stage) this.busyLabel = stage;
    this.callbacks.onBusy?.({ label: this.busyLabel, progress: clamp(fraction, 0, 1) });
  }

  private busyEnd() {
    this.busyDepth = Math.max(0, this.busyDepth - 1);
    if (this.busyDepth === 0) this.callbacks.onBusy?.(null);
  }

  cancelBusy() {
    this.busyCancelFlag = true;
  }

  /** Update the busy label while keeping progress. */
  private setBusyStage(label: string, progress: number) {
    this.busyLabel = label;
    this.callbacks.onBusy?.({ label, progress: clamp(progress, 0, 1) });
  }

  async exportStill(type: 'png' | 'jpeg') {
    const frame = this.getActiveFrame();
    const c = makeCanvas(this.width, this.height);
    const ctx = c.getContext('2d')!;
    // JPEG has no alpha, so a transparent canvas falls back to white.
    // PNG and JPEG otherwise follow the document background.
    const background = type === 'jpeg' ? this.backgroundFillCss() ?? '#ffffff' : undefined;
    this.renderFrameTo(frame, ctx, { background });
    const blob = await canvasToBlob(c, type === 'png' ? 'image/png' : 'image/jpeg', 0.93);
    downloadBlob(blob, `${safeFilename(this.title)}${type === 'png' ? '' : '-jpeg'}.${type === 'png' ? 'png' : 'jpg'}`);
    const transparent = this.background.mode === 'transparent';
    this.callbacks.onToast?.(
      type === 'png'
        ? transparent
          ? 'Transparent PNG exported.'
          : 'PNG exported with the document background.'
        : 'JPEG exported.',
      'success',
    );
  }

  async exportAnimationVideo() {
    const seq = this.getExportSequence();
    if (seq.length < 2) {
      this.callbacks.onToast?.('Add a second frame in Animate mode to export an animation.', 'info');
      return;
    }
    const fps = clamp(this.fps, 1, 30);
    const { width, height } = evenSize(Math.min(this.width, 2560), Math.min(this.height, 2560));
    this.busyStart('Preparing animationÃ¢â‚¬Â¦');
    try {
      const result = await exportVideo({
        width,
        height,
        fps,
        totalFrames: seq.length,
        onProgress: (f, stage) => this.setBusyStage(stage ?? 'Encoding animation', f),
        isCancelled: () => this.busyCancelFlag,
        renderFrame: (index, ctx) => {
          const frame = this.getFrameForExport(seq[index]);
          ctx.save();
          ctx.scale(width / this.width, height / this.height);
          this.renderFrameTo(frame, ctx, { background: this.backgroundFillCss() ?? '#ffffff' });
          ctx.restore();
        },
      });
      downloadBlob(result.blob, `${safeFilename(this.title)}-animation.${result.extension}`);
      this.callbacks.onToast?.(
        `Animation exported as ${result.extension.toUpperCase()} ${result.method === 'webcodecs' ? '(fast H.264)' : '(browser recorder)'}.`,
        'success',
      );
    } catch (err) {
      if (String(err).includes('cancelled')) this.callbacks.onToast?.('Export cancelled.', 'info');
      else {
        console.error(err);
        this.callbacks.onToast?.('Animation export failed in this browser. Try GIF export instead.', 'error');
      }
    } finally {
      this.busyEnd();
    }
  }

  async exportAnimationGif() {
    const seq = this.getExportSequence();
    if (seq.length < 2) {
      this.callbacks.onToast?.('Add a second frame in Animate mode to export an animation.', 'info');
      return;
    }
    const { width, height } = fitSize(this.width, this.height, 720);
    const delay = Math.round(1000 / clamp(this.fps, 1, 30));
    this.busyStart('Encoding GIFÃ¢â‚¬Â¦');
    try {
      const blob = await exportGif({
        width,
        height,
        totalFrames: seq.length,
        delayMs: Math.max(20, delay),
        onProgress: (f, stage) => this.setBusyStage(stage ?? 'Encoding GIF', f),
        isCancelled: () => this.busyCancelFlag,
        renderFrame: (index, ctx) => {
          const frame = this.getFrameForExport(seq[index]);
          ctx.save();
          ctx.scale(width / this.width, height / this.height);
          this.renderFrameTo(frame, ctx, { background: this.backgroundFillCss() ?? '#ffffff' });
          ctx.restore();
        },
      });
      downloadBlob(blob, `${safeFilename(this.title)}-animation.gif`);
      this.callbacks.onToast?.('Animated GIF exported.', 'success');
    } catch (err) {
      if (String(err).includes('cancelled')) this.callbacks.onToast?.('Export cancelled.', 'info');
      else {
        console.error(err);
        this.callbacks.onToast?.('GIF export failed.', 'error');
      }
    } finally {
      this.busyEnd();
    }
  }

  getTimelapseFrames(): TLFrame[] {
    return this.timelapse.frames;
  }

  /** Render the current state onto a private snapshot canvas for the timelapse journal. */
  private createTimelapseCanvas(): HTMLCanvasElement {
    const comp = this.ensureComp();
    this.renderFrameTo(this.getActiveFrame(), comp.getContext('2d')!);
    const { width, height } = fitSize(this.width, this.height, TL_MAX_SIDE);
    const c = makeCanvas(width, height);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(comp, 0, 0, this.width, this.height, 0, 0, width, height);
    return c;
  }

  private enqueueTimelapse(label: string, token: string | null, seq: number) {
    const canvas = this.createTimelapseCanvas();
    this.timelapse.enqueue({ token, seq, workspace: this.mode, label, canvas });
  }

  private async encodeTimelapseCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
    try {
      return await canvasToBlob(canvas, 'image/webp', 0.82);
    } catch {
      return await canvasToBlob(canvas, 'image/png');
    }
  }

  private makeSequentialTimelapseRenderer(outW: number, outH: number) {
    let lastIdx = -1;
    let lastBitmap: ImageBitmap | HTMLImageElement | null = null;
    return async (index: number, ctx: CanvasRenderingContext2D) => {
      const frames = this.timelapse.frames;
      if (!frames.length) return;
      const srcIdx = clamp(index, 0, frames.length - 1);
      if (srcIdx !== lastIdx) {
        if (lastBitmap && 'close' in lastBitmap && typeof (lastBitmap as ImageBitmap).close === 'function') {
          try {
            (lastBitmap as ImageBitmap).close();
          } catch {
            /* ignore */
          }
        }
        lastBitmap = await decodeBlob(frames[srcIdx].blob);
        lastIdx = srcIdx;
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      if (lastBitmap) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(lastBitmap, 0, 0, outW, outH);
      }
      ctx.restore();
    };
  }

  async exportTimelapseVideo() {
    const count = this.timelapse.frames.length;
    if (count < 2) {
      this.callbacks.onToast?.('Make a few strokes first Ã¢â‚¬â€ the timelapse needs at least two captures.', 'info');
      return;
    }
    const base = fitSize(this.width, this.height, TL_MAX_SIDE);
    const { width, height } = evenSize(base.width, base.height);
    const hold = 2; // two 20fps output frames per capture = 10 captures per second
    const fps = TL_FPS * hold;
    const render = this.makeSequentialTimelapseRenderer(width, height);
    this.busyStart('Preparing timelapseÃ¢â‚¬Â¦');
    try {
      const result = await exportVideo({
        width,
        height,
        fps,
        totalFrames: count * hold,
        onProgress: (f, stage) => this.setBusyStage(stage ?? 'Encoding timelapse', f),
        isCancelled: () => this.busyCancelFlag,
        renderFrame: async (index, ctx) => {
          await render(Math.floor(index / hold), ctx);
        },
      });
      downloadBlob(result.blob, `${safeFilename(this.title)}-timelapse.${result.extension}`);
      this.callbacks.onToast?.(
        `Timelapse exported as ${result.extension.toUpperCase()} ${result.method === 'webcodecs' ? '(fast H.264)' : '(browser recorder)'}.`,
        'success',
      );
    } catch (err) {
      if (String(err).includes('cancelled')) this.callbacks.onToast?.('Export cancelled.', 'info');
      else {
        console.error(err);
        this.callbacks.onToast?.('Timelapse video export failed. Try the GIF export instead.', 'error');
      }
    } finally {
      this.busyEnd();
    }
  }

  async exportTimelapseGif() {
    const count = this.timelapse.frames.length;
    if (count < 2) {
      this.callbacks.onToast?.('Make a few strokes first Ã¢â‚¬â€ the timelapse needs at least two captures.', 'info');
      return;
    }
    const { width, height } = fitSize(this.width, this.height, 640);
    const render = this.makeSequentialTimelapseRenderer(width, height);
    this.busyStart('Encoding timelapse GIFÃ¢â‚¬Â¦');
    try {
      const blob = await exportGif({
        width,
        height,
        totalFrames: count,
        delayMs: Math.round(1000 / TL_FPS),
        onProgress: (f, stage) => this.setBusyStage(stage ?? 'Encoding timelapse GIF', f),
        isCancelled: () => this.busyCancelFlag,
        renderFrame: (index, ctx) => render(index, ctx),
      });
      downloadBlob(blob, `${safeFilename(this.title)}-timelapse.gif`);
      this.callbacks.onToast?.('Timelapse GIF exported.', 'success');
    } catch (err) {
      if (String(err).includes('cancelled')) this.callbacks.onToast?.('Export cancelled.', 'info');
      else {
        console.error(err);
        this.callbacks.onToast?.('Timelapse GIF export failed.', 'error');
      }
    } finally {
      this.busyEnd();
    }
  }
}

export type { TLFrame };
export { TL_MEMORY_BUDGET };
export type { BrushSettings, EraserSettings, SmudgeSettings, BucketSettings, GradientSettings, ShapeSettings, EyedropperSettings };
