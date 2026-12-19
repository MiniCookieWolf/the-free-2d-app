export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'
  | 'lighter';

export const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: 'source-over', label: 'Normal' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'darken', label: 'Darken' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'color-dodge', label: 'Color Dodge' },
  { id: 'color-burn', label: 'Color Burn' },
  { id: 'hard-light', label: 'Hard Light' },
  { id: 'soft-light', label: 'Soft Light' },
  { id: 'difference', label: 'Difference' },
  { id: 'exclusion', label: 'Exclusion' },
  { id: 'hue', label: 'Hue' },
  { id: 'saturation', label: 'Saturation' },
  { id: 'color', label: 'Color' },
  { id: 'luminosity', label: 'Luminosity' },
  { id: 'lighter', label: 'Add' },
];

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

export type TipType = 'round' | 'soft' | 'flat' | 'texture' | 'neon';

export type ColorMixingMode = 'regular' | 'perceptual' | 'pigment';

/**
 * Wet paint-mixing brush controls.
 *
 * The brush carries a reservoir of paint. Each dab picks up colour from the
 * artwork, blends it into the reservoir and deposits the mixed paint, so a
 * stroke can carry one colour into another and blend wet edges like real paint.
 */
export interface MixerSettings {
  enabled: boolean;
  /** How strongly the brush picks up colour from the canvas (0–100). */
  wet: number;
  /** How much paint is loaded at the start of a stroke (0–100, 0 = clean brush). */
  load: number;
  /** How thoroughly picked-up colour blends into the carried paint (0–100). */
  mix: number;
  /** Colour mixing model used by pickup and deposit. */
  colorMixing: ColorMixingMode;
  /** Perceptual blend amount for the perceptual model (0–100). */
  perceptual: number;
  /** How long carried paint lasts while travelling (0–100). */
  paintLife: number;
  /** Local per-pixel color exchange for bristle-like streaks (0–100). */
  diffusion: number;
  /** Extra hue-arc vividness for pigment blends (0–100). */
  hueBlend: number;
  /** Reload the brush colour at the start of each stroke. */
  autoLoad: boolean;
  /** Discard the carried paint when a stroke ends. */
  autoClean: boolean;
  /** Sample the merged artwork rather than only the active layer. */
  sampleAllLayers: boolean;
  /** Wet-mix the deposit with paint already on the layer instead of a plain over. */
  mixWithCanvas: boolean;
}

export const DEFAULT_MIXER_SETTINGS: MixerSettings = {
  enabled: false,
  wet: 60,
  load: 75,
  mix: 65,
  colorMixing: 'pigment',
  perceptual: 70,
  paintLife: 65,
  diffusion: 35,
  hueBlend: 25,
  autoLoad: true,
  autoClean: true,
  sampleAllLayers: false,
  mixWithCanvas: true,
};

export interface BrushSettings {
  presetId: string;
  tip: TipType;
  size: number;
  opacity: number;
  flow: number;
  hardness: number;
  spacing: number;
  texture: number;
  jitter: number;
  angle: number;
  flatness: number;
  stabilizer: number;
  pressureSize: boolean;
  pressureOpacity: boolean;
  blend: BlendMode;
  glow: number;
  /** Optional wet paint-mixing reservoir. Omitted or disabled = ordinary brush. */
  mixer?: MixerSettings;
}

export interface EraserSettings {
  size: number;
  opacity: number;
  flow: number;
  hardness: number;
  spacing: number;
  stabilizer: number;
  pressureSize: boolean;
  pressureOpacity: boolean;
}

export interface SmudgeSettings {
  size: number;
  strength: number;
}

/** Soft blur brush controls. */
export interface BlurSettings {
  size: number;
  strength: number;
}

/** Liquify tool warp modes. */
export type LiquifyMode = 'push' | 'twirl' | 'pinch' | 'bloat';

/** Liquify brush controls: warp mode, brush diameter in document pixels and warp strength (0.05 – 1). */
export interface LiquifySettings {
  mode: LiquifyMode;
  size: number;
  strength: number;
}

export const DEFAULT_LIQUIFY_SETTINGS: LiquifySettings = {
  mode: 'push',
  size: 110,
  strength: 0.6,
};

/** Shape used by the Select tool. */
export type SelectionMode = 'rect' | 'lasso';
/** Select tool handle mode: free scale/rotate, or per-corner perspective. */
export type SelectionTransformMode = 'free' | 'perspective';

/** Cursor indicator shown while Quick Eyedropper charges and right after it picks a color. */
export interface HoldPickIndicator {
  phase: 'charging' | 'picked';
  clientX: number;
  clientY: number;
  /** Charging duration or picked-flash duration in milliseconds. */
  durationMs: number;
  color?: ColorValue;
  key: number;
}

/** Ruler symmetry presets. */
export type SymmetryMode = 'off' | 'x' | 'y' | 'quad' | 'radial';

export interface SymmetrySettings {
  mode: SymmetryMode;
  /** Number of wedge copies when mode is `radial` (2-12). */
  radialCount: number;
}

export const DEFAULT_SYMMETRY: SymmetrySettings = { mode: 'off', radialCount: 6 };

/** Layer filter/adjustment identifiers. */
export type FilterId = 'blur' | 'sharpen' | 'light' | 'color' | 'posterize' | 'invert' | 'grayscale' | 'sepia';

export interface FilterParams {
  radius: number;
  amount: number;
  brightness: number;
  contrast: number;
  hue: number;
  saturation: number;
  lightness: number;
  levels: number;
}

export const DEFAULT_FILTER_PARAMS: FilterParams = {
  radius: 8,
  amount: 100,
  brightness: 0,
  contrast: 0,
  hue: 0,
  saturation: 0,
  lightness: 0,
  levels: 6,
};

export function filterDefaults(id: FilterId): FilterParams {
  switch (id) {
    case 'blur':
      return { ...DEFAULT_FILTER_PARAMS, radius: 8 };
    case 'sharpen':
      return { ...DEFAULT_FILTER_PARAMS, amount: 65 };
    case 'posterize':
      return { ...DEFAULT_FILTER_PARAMS, levels: 6 };
    case 'invert':
    case 'grayscale':
    case 'sepia':
      return { ...DEFAULT_FILTER_PARAMS, amount: 100 };
    case 'light':
    case 'color':
    default:
      return { ...DEFAULT_FILTER_PARAMS };
  }
}

export interface BucketSettings {
  tolerance: number;
  contiguous: boolean;
}

export type GradientType = 'linear' | 'radial';
export type GradientMode = 'primary-transparent' | 'primary-secondary';

export interface GradientSettings {
  type: GradientType;
  mode: GradientMode;
  reverse: boolean;
  opacity: number;
}

export type ShapeKind = 'line' | 'rect' | 'ellipse';
export type ShapeMode = 'stroke' | 'fill' | 'both';

export type ShapeColorSource = 'primary' | 'secondary' | 'custom';

export interface ShapeSettings {
  kind: ShapeKind;
  mode: ShapeMode;
  strokeWidth: number;
  opacity: number;
  /** Where the fill colour comes from. `primary` follows the current brush colour. */
  fillSource: ShapeColorSource;
  /** Hex colour used when `fillSource` is `custom`. */
  fillColor: string;
  /** Where the outline (or line) colour comes from. `primary` follows the brush colour. */
  strokeSource: ShapeColorSource;
  /** Hex colour used when `strokeSource` is `custom`. */
  strokeColor: string;
}

export const DEFAULT_SHAPE_SETTINGS: ShapeSettings = {
  kind: 'line',
  mode: 'stroke',
  strokeWidth: 6,
  opacity: 1,
  fillSource: 'primary',
  fillColor: '#38bdf8',
  strokeSource: 'primary',
  strokeColor: '#0f172a',
};

export interface EyedropperSettings {
  composite: boolean;
}

export interface ColorValue {
  r: number;
  g: number;
  b: number;
  a: number;
}

export type LayerKind = 'layer' | 'folder' | 'text';

export interface LayerInfo {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  locked: boolean;
  alphaLock: boolean;
  clipping: boolean;
  thumbnail: string;
  /** Folders group children; text layers hold editable vector text until rasterized. */
  kind: LayerKind;
  /** Immediate parent folder id (null for root-level layers/folders). */
  parentId: string | null;
  /** Visual indent level, 0 for root nodes (display order top -> bottom). */
  depth: number;
  /** Folder expanded state (always false for plain layers). */
  collapsed: boolean;
  /** Number of direct children (0 for plain layers). */
  childCount: number;
  /** Number of all descendants (0 for plain layers). */
  descendantCount: number;
  /** Editable vector text source (only present while kind === 'text'). */
  text?: VectorTextData;
}

export interface FrameInfo {
  id: string;
  thumbnail: string;
  layerCount: number;
}

/**
 * Animation timeline presentation:
 * - `frames`  — frame strip; every frame owns its own stack of layers.
 * - `layers`  — classic layer-keyframe timeline (Flash-style); layers are rows
 *               and each layer row holds keyframes across the frame columns.
 */
export type TimelineStyle = 'frames' | 'layers';

export interface TrackKeyframeInfo {
  id: string;
  /** Zero-based frame column. */
  frame: number;
  /** How many frame columns this keyframe stays on screen (holds) before the next keyframe or the timeline end. */
  duration: number;
}

/** One layer row in the layer-keyframe timeline, as seen by the UI (top -> bottom). */
export interface LayerTrackInfo {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  locked: boolean;
  alphaLock: boolean;
  clipping: boolean;
  /** Thumbnail of the drawing shown by this layer at the active frame column. */
  thumbnail: string;
  /** Sorted keyframe columns for this layer row. */
  keyframes: TrackKeyframeInfo[];
}

export interface OnionSettings {
  enabled: boolean;
  count: number;
  opacity: number;
  showPast: boolean;
  showFuture: boolean;
  pastColor: string;
  futureColor: string;
}

export type PlayMode = 'loop' | 'pingpong' | 'once';

/** Touchscreen canvas gesture settings (mirrors the reference app's gesture toggles). */
export interface TouchGestureSettings {
  /** Tap the canvas with two fingers to undo. */
  twoFingerUndo: boolean;
  /** Tap the canvas with three fingers to redo. */
  threeFingerRedo: boolean;
  /** Allow two-finger rotation of the canvas view. Two-finger pan/pinch stay enabled. */
  twoFingerRotate: boolean;
  /** Hold still on the canvas with a painting tool (touch, pen or mouse) to pick a color (Quick Eyedropper). */
  quickEyedropper: boolean;
  /** Seconds to hold before Quick Eyedropper activates (0.1 – 2.0; default 0.6). */
  quickEyedropperDelay: number;
  /** Ignore finger touches while a stylus/pen is drawing. */
  palmRejection: boolean;
}

export const DEFAULT_TOUCH_SETTINGS: TouchGestureSettings = {
  twoFingerUndo: true,
  threeFingerRedo: true,
  twoFingerRotate: true,
  quickEyedropper: true,
  quickEyedropperDelay: 0.6,
  palmRejection: true,
};

export type BackgroundMode = 'white' | 'transparent' | 'color';

/**
 * Document canvas background. It is rendered behind every layer and is not a
 * layer itself, so erasing, hiding or deleting layers never removes it.
 */
export interface BackgroundSettings {
  mode: BackgroundMode;
  /** Hex colour used when mode is `color`. */
  color: string;
}

export const DEFAULT_BACKGROUND: BackgroundSettings = { mode: 'white', color: '#f7f3ea' };

export interface DocInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  background: BackgroundSettings;
  frames: FrameInfo[];
  activeFrameIndex: number;
  /** Timeline presentation currently used by the Animation workspace. */
  timelineStyle: TimelineStyle;
  /** Number of frame columns in the layer-keyframe timeline (1 in frame-strip docs). */
  layerFrameCount: number;
  /** Playhead column in the layer-keyframe timeline (0 outside animate layer mode). */
  activeColumn: number;
  /** Selected layer row id in the layer-keyframe timeline (null outside animate layer mode). */
  activeTrackId: string | null;
  /** Layer rows of the layer-keyframe timeline, top-most first. Empty in frame-strip mode. */
  layerTracks: LayerTrackInfo[];
  activeLayerId: string | null;
  layers: LayerInfo[];
  fps: number;
  playMode: PlayMode;
  onion: OnionSettings;
  /** True once the Animation workspace has its own frame timeline. */
  animationInitialized: boolean;
  /** Workspace that owns the layers shown in the Layers panel right now. */
  workspace: 'illustrate' | 'animate';
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  selectionActive: boolean;
  /** True while a pending selection/layer transform session is open (Done/Cancel bar). */
  transformActive: boolean;
  symmetry: boolean;
  symmetryMode: SymmetryMode;
  symmetryCount: number;
  undoCount: number;
  historyMb: number;
}

export interface ViewInfo {
  zoom: number;
  panX: number;
  panY: number;
  rotation: number;
}

export interface TimelapseStats {
  frames: number;
  bytes: number;
  durationSec: number;
  fps: number;
  version: number;
  memoryBudget: number;
  thumbnails: string[];
}

export interface PlaybackState {
  playing: boolean;
  frameIndex: number | null;
}

export interface NewProjectOptions {
  name: string;
  width: number;
  height: number;
  background: 'white' | 'paper' | 'transparent' | 'color';
  /** Hex colour used when `background` is `'color'`. */
  backgroundColor?: string;
  /** Animation documents open with their own blank frame timeline. */
  mode?: 'illustrate' | 'animate';
  /** Timeline presentation for animation documents (defaults to the frame strip). */
  timelineStyle?: TimelineStyle;
}

export type WorkspaceMode = 'illustrate' | 'animate';

export interface ProjectLayerData {
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  locked: boolean;
  alphaLock: boolean;
  clipping: boolean;
  png: string;
  /** Layer metadata is emitted when a frame has folders or vector text layers. */
  id?: string;
  kind?: LayerKind;
  parentId?: string | null;
  collapsed?: boolean;
  /** Vector text source, present while kind === 'text'. */
  text?: VectorTextData;
}

export interface ProjectFrameData {
  layers: ProjectLayerData[];
  activeLayerIndex: number;
}

export interface ProjectTimelapseFrame {
  webp: string;
  label?: string;
  workspace?: string;
  seq?: number;
}

/** One keyframe of a layer row: it owns its own drawing (PNG data URL). */
export interface ProjectTrackKeyframeData {
  /** Zero-based frame column. */
  frame: number;
  png: string;
  /** Present when this keyframe is an editable vector text piece. */
  kind?: 'layer' | 'text';
  text?: VectorTextData;
}

/** One layer row of the layer-keyframe timeline (Flash-style). */
export interface ProjectLayerTrackData {
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  locked: boolean;
  alphaLock: boolean;
  clipping: boolean;
  keyframes: ProjectTrackKeyframeData[];
}

/** Layer-keyframe timeline presentation (optional v2 extension). */
export interface ProjectLayerTimelineData {
  frameCount: number;
  activeColumn: number;
  activeTrackIndex: number;
  /** Bottom -> top stacking order, same as layer arrays in frames. */
  tracks: ProjectLayerTrackData[];
}

/** Portable project file written by The Free 2D App. */
export interface ProjectFileData {
  format: 'the-free-2d-app';
  version: 2;
  title: string;
  width: number;
  height: number;
  fps: number;
  playMode: PlayMode;
  onion: OnionSettings;
  /** Document canvas background, independent of the layer stack (v2.4+). */
  background?: BackgroundSettings;
  mode: WorkspaceMode;
  animationInitialized: boolean;
  activeFrameIndex: number;
  illustration: ProjectFrameData;
  /** Present in frame-strip animation documents. Empty when layerTimeline is used. */
  frames: ProjectFrameData[];
  /** Present when the animation uses the separated layer-keyframe timeline. */
  layerTimeline?: ProjectLayerTimelineData;
  /** Presentation of the stored animation timeline. */
  timelineStyle?: TimelineStyle;
  timelapse: { fps: number; frames: ProjectTimelapseFrame[] };
}

/** Legacy version-1 project shape, accepted for backwards compatibility. */
export interface LegacyProjectFileData {
  format: 'the-free-2d-app';
  version: 1;
  title: string;
  width: number;
  height: number;
  fps: number;
  playMode: PlayMode;
  onion: OnionSettings;
  activeFrameIndex: number;
  frames: ProjectFrameData[];
  timelapse: { fps: number; frames: string[] };
}

export interface TextBackgroundOptions {
  color: ColorValue;
  /** 0 = transparent, 1 = solid. */
  opacity: number;
  marginX: number;
  marginY: number;
}

export interface TextOptions {
  x: number;
  y: number;
  text: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: ColorValue;
  align: CanvasTextAlign;
  /** Outline/stroke toggle (kept as `outline` for project and shortcut compatibility). */
  outline: boolean;
  strokeColor?: ColorValue;
  /** Outer outline thickness in document pixels (0/undefined = automatic). */
  strokeWidth?: number;
  /** Stack characters top-to-bottom in right-to-left columns. */
  vertical?: boolean;
  /** Extra spacing between characters in pixels. */
  letterSpacing?: number;
  /** Line height multiplier (1 = default). */
  lineSpacing?: number;
  /** Optional rectangular plate drawn behind the text. */
  background?: TextBackgroundOptions | null;
}

/**
 * Persistent vector text source owned by a text layer. The text is always laid
 * out locally with the anchor at (0, 0) and then placed with `x`, `y`,
 * `rotation` and `scaleX/scaleY`, so moving, rotating, scaling, restyling or
 * changing the string keeps the glyphs sharp until Rasterize is used.
 */
export interface VectorTextData extends TextOptions {
  /** Counter-clockwise rotation in radians. */
  rotation: number;
  /** Horizontal scale factor (0.05 – 50). */
  scaleX: number;
  /** Vertical scale factor (0.05 – 50). */
  scaleY: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  return c;
}

export function colorToCss(c: ColorValue, alphaOverride?: number): string {
  const a = alphaOverride ?? c.a;
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${clamp(a, 0, 1)})`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((ch) => ch + ch).join('');
  if (h.length !== 6 || /[^0-9a-f]/i.test(h)) return { r: 0, g: 0, b: 0 };
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  if (m > 0) return `${m}:${s.toFixed(1).padStart(4, '0')}`;
  return `${s.toFixed(1)}s`;
}
