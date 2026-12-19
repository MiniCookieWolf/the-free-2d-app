import { mixStraightRgb, resolveMixer } from './colorMix';
import {
  clamp,
  colorToCss,
  lerp,
  type BrushSettings,
  type ColorValue,
  type EraserSettings,
  type MixerSettings,
  type SymmetryMode,
  type TipType,
} from './types';

export interface BrushPreset {
  id: string;
  name: string;
  group: 'Inking' | 'Sketch' | 'Paint' | 'Mix' | 'Effects';
  tagline: string;
  settings: BrushSettings;
}

function preset(
  id: string,
  name: string,
  group: BrushPreset['group'],
  tagline: string,
  s: Partial<BrushSettings> & Pick<BrushSettings, 'tip' | 'size'>,
): BrushPreset {
  return {
    id,
    name,
    group,
    tagline,
    settings: {
      presetId: id,
      tip: s.tip,
      size: s.size,
      opacity: s.opacity ?? 1,
      flow: s.flow ?? 0.9,
      hardness: s.hardness ?? 0.85,
      spacing: s.spacing ?? 0.08,
      texture: s.texture ?? 0,
      jitter: s.jitter ?? 0,
      angle: s.angle ?? 35,
      flatness: s.flatness ?? 0.45,
      stabilizer: s.stabilizer ?? 0.25,
      pressureSize: s.pressureSize ?? true,
      pressureOpacity: s.pressureOpacity ?? false,
      blend: s.blend ?? 'source-over',
      glow: s.glow ?? 0,
      ...(s.mixer ? { mixer: resolveMixer(s.mixer) } : {}),
    },
  };
}

function mixer(overrides: Partial<MixerSettings>): MixerSettings {
  return resolveMixer({ enabled: true, ...overrides });
}

export const BRUSH_PRESETS: BrushPreset[] = [
  preset('ink', 'Ink Liner', 'Inking', 'Crisp, confident linework', {
    tip: 'round',
    size: 6,
    hardness: 0.97,
    flow: 0.95,
    spacing: 0.06,
    stabilizer: 0.32,
    pressureSize: true,
    pressureOpacity: false,
  }),
  preset('dip', 'Dip Pen', 'Inking', 'Expressive pressure taper', {
    tip: 'round',
    size: 12,
    hardness: 0.82,
    flow: 0.9,
    spacing: 0.07,
    stabilizer: 0.24,
    pressureSize: true,
    pressureOpacity: true,
  }),
  preset('pencil', 'Soft Pencil', 'Sketch', 'Grainy graphite shading', {
    tip: 'texture',
    size: 10,
    hardness: 0.55,
    flow: 0.55,
    spacing: 0.1,
    texture: 0.58,
    jitter: 0.25,
    stabilizer: 0.2,
    pressureSize: true,
    pressureOpacity: true,
  }),
  preset('charcoal', 'Charcoal', 'Sketch', 'Dry, broken texture', {
    tip: 'texture',
    size: 34,
    hardness: 0.3,
    flow: 0.5,
    spacing: 0.14,
    texture: 0.86,
    jitter: 0.85,
    stabilizer: 0.15,
    pressureSize: true,
    pressureOpacity: true,
  }),
  preset('marker', 'Studio Marker', 'Inking', 'Flat, even chisel strokes', {
    tip: 'flat',
    size: 28,
    hardness: 0.98,
    flow: 0.72,
    spacing: 0.045,
    flatness: 0.5,
    angle: 38,
    stabilizer: 0.18,
    pressureSize: false,
    pressureOpacity: false,
  }),
  preset('calligraphy', 'Calligraphy', 'Inking', 'Angled nib with thick & thin', {
    tip: 'flat',
    size: 24,
    hardness: 0.96,
    flow: 0.92,
    spacing: 0.04,
    flatness: 0.2,
    angle: -35,
    stabilizer: 0.3,
    pressureSize: false,
    pressureOpacity: false,
  }),
  preset('airbrush', 'Airbrush', 'Paint', 'Feathered, buildable mist', {
    tip: 'soft',
    size: 130,
    hardness: 0,
    flow: 0.075,
    spacing: 0.09,
    stabilizer: 0.2,
    pressureSize: true,
    pressureOpacity: true,
  }),
  preset('gouache', 'Gouache', 'Paint', 'Opaque paint with tooth', {
    tip: 'texture',
    size: 26,
    hardness: 0.88,
    flow: 0.62,
    spacing: 0.055,
    texture: 0.3,
    jitter: 0.2,
    stabilizer: 0.2,
    pressureSize: true,
    pressureOpacity: false,
  }),
  preset('watercolor', 'Watercolor', 'Paint', 'Wet, mottled washes', {
    tip: 'texture',
    size: 54,
    hardness: 0.16,
    flow: 0.2,
    spacing: 0.075,
    texture: 0.5,
    jitter: 0.5,
    stabilizer: 0.2,
    pressureSize: true,
    pressureOpacity: true,
  }),
  preset('pigment', 'Pigment Mixer', 'Mix', 'Wet paint that blends with canvas colors', {
    tip: 'round',
    size: 44,
    hardness: 0.72,
    flow: 0.84,
    spacing: 0.09,
    stabilizer: 0.18,
    pressureSize: true,
    pressureOpacity: false,
    mixer: mixer({
      colorMixing: 'pigment',
      wet: 58,
      load: 78,
      mix: 68,
      paintLife: 68,
      diffusion: 38,
      hueBlend: 42,
      perceptual: 70,
    }),
  }),
  preset('wet-oil', 'Wet Oil Blend', 'Mix', 'Buttery paint with long color carry', {
    tip: 'texture',
    size: 52,
    hardness: 0.62,
    flow: 0.78,
    spacing: 0.085,
    texture: 0.22,
    jitter: 0.08,
    stabilizer: 0.2,
    pressureSize: true,
    pressureOpacity: false,
    mixer: mixer({
      colorMixing: 'pigment',
      wet: 78,
      load: 68,
      mix: 82,
      paintLife: 82,
      diffusion: 56,
      hueBlend: 55,
    }),
  }),
  preset('water-blend', 'Watercolor Blend', 'Mix', 'Loose wet washes that melt together', {
    tip: 'soft',
    size: 64,
    hardness: 0.18,
    flow: 0.4,
    spacing: 0.08,
    texture: 0.32,
    jitter: 0.12,
    stabilizer: 0.15,
    pressureSize: true,
    pressureOpacity: true,
    mixer: mixer({
      colorMixing: 'pigment',
      wet: 92,
      load: 42,
      mix: 92,
      paintLife: 44,
      diffusion: 72,
      hueBlend: 32,
    }),
  }),
  preset('clean-blender', 'Clean Blender', 'Mix', 'A paint-free brush that smears and blends', {
    tip: 'round',
    size: 48,
    hardness: 0.42,
    flow: 0.9,
    spacing: 0.085,
    stabilizer: 0.22,
    pressureSize: true,
    pressureOpacity: false,
    mixer: mixer({
      colorMixing: 'pigment',
      wet: 95,
      load: 0,
      mix: 100,
      paintLife: 48,
      diffusion: 60,
      hueBlend: 35,
    }),
  }),
  preset('luminous-mix', 'Perceptual Glaze', 'Mix', 'Bright optical blends for glazing and light', {
    tip: 'round',
    size: 38,
    hardness: 0.58,
    flow: 0.7,
    spacing: 0.09,
    stabilizer: 0.2,
    pressureSize: true,
    pressureOpacity: true,
    mixer: mixer({
      colorMixing: 'perceptual',
      wet: 64,
      load: 62,
      mix: 74,
      paintLife: 62,
      diffusion: 26,
      perceptual: 85,
      hueBlend: 20,
    }),
  }),
  preset('neon', 'Neon Glow', 'Effects', 'Luminous light trail', {
    tip: 'neon',
    size: 9,
    hardness: 0.55,
    flow: 0.82,
    spacing: 0.06,
    glow: 1.1,
    stabilizer: 0.3,
    pressureSize: true,
    pressureOpacity: false,
    blend: 'lighter',
  }),
];

export function getPreset(id: string): BrushPreset {
  return BRUSH_PRESETS.find((p) => p.id === id) ?? BRUSH_PRESETS[0];
}

export function brushFromPreset(id: string): BrushSettings {
  const source = getPreset(id).settings;
  return { ...source, ...(source.mixer ? { mixer: { ...source.mixer } } : {}) };
}

export const DEFAULT_ERASER: EraserSettings = {
  size: 36,
  opacity: 1,
  flow: 0.9,
  hardness: 0.75,
  spacing: 0.07,
  stabilizer: 0.2,
  pressureSize: true,
  pressureOpacity: false,
};

/* ------------------------------------------------------------------ */
/*  Grain texture                                                      */
/* ------------------------------------------------------------------ */

let grainCanvas: HTMLCanvasElement | null = null;
let grainPattern: CanvasPattern | null = null;

function getGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (!grainCanvas) {
    const size = 160;
    grainCanvas = document.createElement('canvas');
    grainCanvas.width = size;
    grainCanvas.height = size;
    const gctx = grainCanvas.getContext('2d')!;
    const img = gctx.createImageData(size, size);
    // deterministic pseudo-random so brushes feel consistent
    let seed = 74291;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const fiber = (Math.sin(x * 0.37 + y * 0.11) + Math.sin(y * 0.51 - x * 0.07) + 2) / 4;
        const blotch = (Math.sin(x * 0.09) * Math.cos(y * 0.08) + 1) / 2;
        const n = rnd();
        const v = clamp(n * 0.62 + fiber * 0.2 + blotch * 0.18, 0, 1);
        const a = Math.pow(v, 1.35) * 255;
        img.data[i] = 0;
        img.data[i + 1] = 0;
        img.data[i + 2] = 0;
        img.data[i + 3] = a;
      }
    }
    gctx.putImageData(img, 0, 0);
  }
  if (!grainPattern) grainPattern = ctx.createPattern(grainCanvas, 'repeat');
  return grainPattern;
}

/* ------------------------------------------------------------------ */
/*  Stamp rendering                                                    */
/* ------------------------------------------------------------------ */

let dabCanvas: HTMLCanvasElement | null = null;
let dabCtx: CanvasRenderingContext2D | null = null;

export interface StampStyle {
  tip: TipType;
  hardness: number;
  texture: number;
  angle: number;
  flatness: number;
  glow: number;
}

function gradientFor(
  ctx: CanvasRenderingContext2D,
  r: number,
  color: ColorValue,
  hardness: number,
): string | CanvasGradient {
  const h = clamp(hardness, 0, 1);
  if (h >= 0.985) return colorToCss(color, 1);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  const solidEnd = h * 0.72;
  if (solidEnd > 0.002) {
    g.addColorStop(0, colorToCss(color, 1));
    g.addColorStop(solidEnd, colorToCss(color, 1));
  } else {
    g.addColorStop(0, colorToCss(color, 1));
  }
  const mid = clamp(solidEnd + (1 - solidEnd) * 0.34, 0.01, 0.985);
  g.addColorStop(mid, colorToCss(color, h < 0.4 ? 0.55 : 0.78));
  const late = clamp(solidEnd + (1 - solidEnd) * 0.68, mid + 0.005, 0.995);
  g.addColorStop(late, colorToCss(color, 0.22));
  g.addColorStop(1, colorToCss(color, 0));
  return g;
}

/**
 * Draw one brush tip at (x, y) onto a context. The context is expected to be
 * the current stroke buffer and globalAlpha should already include flow.
 */
/** One copy produced by the active ruler symmetry. */
export interface SymmetryTransform {
  /** -1 reflects across the vertical centre line. */
  mx: 1 | -1;
  /** -1 reflects across the horizontal centre line. */
  my: 1 | -1;
  /** Clockwise rotation around the document centre, in radians. */
  rotation: number;
}

/** Ordered list of symmetry copies (the first entry is always the original). */
export function symmetryTransforms(mode: SymmetryMode, count = 6): SymmetryTransform[] {
  if (mode === 'x') return [{ mx: 1, my: 1, rotation: 0 }, { mx: -1, my: 1, rotation: 0 }];
  if (mode === 'y') return [{ mx: 1, my: 1, rotation: 0 }, { mx: 1, my: -1, rotation: 0 }];
  if (mode === 'quad') {
    return [
      { mx: 1, my: 1, rotation: 0 },
      { mx: -1, my: 1, rotation: 0 },
      { mx: 1, my: -1, rotation: 0 },
      { mx: -1, my: -1, rotation: 0 },
    ];
  }
  if (mode === 'radial') {
    const n = clamp(Math.round(count), 2, 12);
    return Array.from({ length: n }, (_, i) => ({ mx: 1 as const, my: 1 as const, rotation: (i * Math.PI * 2) / n }));
  }
  return [{ mx: 1, my: 1, rotation: 0 }];
}

/** Map a point through a symmetry transform around the document centre. */
export function symmetryPoint(
  t: SymmetryTransform,
  docWidth: number,
  docHeight: number,
  x: number,
  y: number,
): { x: number; y: number } {
  const cx = docWidth / 2;
  const cy = docHeight / 2;
  const dx = (x - cx) * t.mx;
  const dy = (y - cy) * t.my;
  if (!t.rotation) return { x: cx + dx, y: cy + dy };
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
}

/** Transform a nib angle so mirrored and radial stamps keep a natural orientation. */
function symmetryAngle(baseAngle: number, t: SymmetryTransform): number {
  const c = Math.cos(baseAngle);
  const s = Math.sin(baseAngle);
  const mx = c * t.mx;
  const my = s * t.my;
  const cr = Math.cos(t.rotation);
  const sr = Math.sin(t.rotation);
  return Math.atan2(mx * sr + my * cr, mx * cr - my * sr);
}

export function drawStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: ColorValue,
  style: StampStyle,
  seed = 0,
  transform?: SymmetryTransform,
) {
  if (r <= 0.05) return;
  const textured = style.texture > 0.001;
  const flat = style.tip === 'flat';
  const baseAngle = (style.angle * Math.PI) / 180;
  const angle = transform ? symmetryAngle(baseAngle, transform) : baseAngle;
  const flatness = clamp(style.flatness, 0.08, 1);

  if (!textured) {
    ctx.save();
    ctx.translate(x, y);
    if (flat) {
      ctx.rotate(angle);
      ctx.scale(1, flatness);
    }
    if (style.tip === 'neon' && style.glow > 0) {
      ctx.shadowColor = colorToCss(color, 0.95);
      ctx.shadowBlur = r * style.glow * 2.6;
    }
    ctx.fillStyle = gradientFor(ctx, r, color, style.hardness);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Textured tips are masked with the grain pattern inside a small reusable canvas.
  const pad = 2;
  const size = Math.ceil(r * 2 + pad * 2);
  if (!dabCanvas) {
    dabCanvas = document.createElement('canvas');
    dabCtx = dabCanvas.getContext('2d')!;
  }
  if (dabCanvas.width !== size || dabCanvas.height !== size) {
    dabCanvas.width = size;
    dabCanvas.height = size;
  }
  const d = dabCtx!;
  d.setTransform(1, 0, 0, 1, 0, 0);
  d.globalCompositeOperation = 'source-over';
  d.globalAlpha = 1;
  d.clearRect(0, 0, size, size);
  d.translate(size / 2, size / 2);
  if (style.tip === 'neon' && style.glow > 0) {
    d.shadowColor = colorToCss(color, 0.8);
    d.shadowBlur = r * style.glow * 2.2;
  }
  d.fillStyle = gradientFor(d, r, color, style.hardness);
  d.beginPath();
  d.arc(0, 0, r, 0, Math.PI * 2);
  d.fill();
  d.shadowBlur = 0;
  d.shadowColor = 'transparent';
  // knock out grains
  d.setTransform(1, 0, 0, 1, 0, 0);
  d.globalCompositeOperation = 'destination-out';
  const pat = getGrainPattern(d);
  if (pat) {
    d.fillStyle = pat;
    d.globalAlpha = clamp(style.texture * 1.08, 0, 1);
    const ox = ((seed * 37) % 160 + 160) % 160;
    const oy = ((seed * 71) % 160 + 160) % 160;
    d.translate(-ox, -oy);
    d.fillRect(ox, oy, size, size);
  }
  d.setTransform(1, 0, 0, 1, 0, 0);
  d.globalAlpha = 1;
  d.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.translate(x, y);
  if (flat) {
    ctx.rotate(angle);
    ctx.scale(1, flatness);
  }
  ctx.drawImage(dabCanvas, -size / 2, -size / 2);
  ctx.restore();
}

/** Draws the original stamp plus every copy required by the active symmetry ruler. */
export function stampWithSymmetry(
  ctx: CanvasRenderingContext2D,
  docWidth: number,
  docHeight: number,
  symmetryMode: SymmetryMode,
  symmetryCount: number,
  x: number,
  y: number,
  r: number,
  color: ColorValue,
  style: StampStyle,
  seed: number,
) {
  const transforms = symmetryTransforms(symmetryMode, symmetryCount);
  transforms.forEach((t, i) => {
    const p = i === 0 ? { x, y } : symmetryPoint(t, docWidth, docHeight, x, y);
    drawStamp(ctx, p.x, p.y, r, color, style, seed + (i === 0 ? 0 : i * 97 + 17), i === 0 ? undefined : t);
  });
}

export function styleFromBrush(b: { tip: TipType; hardness: number; texture: number; angle: number; flatness: number; glow: number }): StampStyle {
  return {
    tip: b.tip,
    hardness: b.hardness,
    texture: b.texture,
    angle: b.angle,
    flatness: b.flatness,
    glow: b.glow,
  };
}

export function styleFromEraser(e: EraserSettings): StampStyle {
  return {
    tip: 'round',
    hardness: e.hardness,
    texture: 0,
    angle: 0,
    flatness: 1,
    glow: 0,
  };
}

/** Pressure mapping used by both engine and previews. */
export function effectiveRadius(baseSize: number, pressure: number, pressureSize: boolean): number {
  const p = clamp(pressure, 0, 1);
  const factor = pressureSize ? lerp(0.22, 1, Math.pow(p, 1.15)) : 1;
  return Math.max(0.35, (baseSize / 2) * factor);
}

export function effectiveFlow(flow: number, pressure: number, pressureOpacity: boolean): number {
  const p = clamp(pressure, 0, 1);
  const factor = pressureOpacity ? lerp(0.16, 1, p) : 1;
  return clamp(flow * factor, 0.002, 1);
}

/* ------------------------------------------------------------------ */
/*  Brush previews for the preset library                              */
/* ------------------------------------------------------------------ */

function previewPaintColor(color: ColorValue): ColorValue {
  const lum = (0.299 * color.r + 0.587 * color.g + 0.114 * color.b) / 255;
  const darken = lum > 0.68 ? clamp((lum - 0.55) * 1.4, 0, 0.7) : 0;
  return {
    r: lerp(color.r, 31, darken),
    g: lerp(color.g, 41, darken),
    b: lerp(color.b, 55, darken),
    a: 1,
  };
}

const MIX_PREVIEW_PALETTE: ColorValue[] = [
  { r: 244, g: 208, b: 86, a: 1 },
  { r: 230, g: 104, b: 96, a: 1 },
  { r: 78, g: 132, b: 224, a: 1 },
  { r: 244, g: 208, b: 86, a: 1 },
];

function paletteAt(t: number): ColorValue {
  const x = clamp(t, 0, 1) * (MIX_PREVIEW_PALETTE.length - 1);
  const i = Math.min(MIX_PREVIEW_PALETTE.length - 2, Math.floor(x));
  const f = x - i;
  const a = MIX_PREVIEW_PALETTE[i];
  const b = MIX_PREVIEW_PALETTE[i + 1];
  return { r: lerp(a.r, b.r, f), g: lerp(a.g, b.g, f), b: lerp(a.b, b.b, f), a: 1 };
}

/**
 * Preview for a mixing brush: a band of several paint colours is laid down
 * first, then the brush travels across it carrying and blending its own load.
 */
function renderMixerPreview(ctx: CanvasRenderingContext2D, W: number, H: number, b: BrushSettings, color: ColorValue) {
  const m = resolveMixer(b.mixer);
  const col = previewPaintColor(color);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(7, 13, W - 14, 26, 7);
  const band = ctx.createLinearGradient(7, 0, W - 7, 0);
  MIX_PREVIEW_PALETTE.forEach((c, i) => band.addColorStop(i / (MIX_PREVIEW_PALETTE.length - 1), `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`));
  ctx.fillStyle = band;
  ctx.fill();
  ctx.restore();

  const style: StampStyle = styleFromBrush(b);
  const previewRadius = clamp(b.size * 0.14, 2.6, 10);
  const p0 = { x: 12, y: 35 };
  const p1 = { x: 46, y: -5 };
  const p2 = { x: 74, y: 58 };
  const p3 = { x: W - 12, y: 20 };
  const bez = (t: number) => {
    const u = 1 - t;
    return {
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    };
  };
  const steps = 76;
  const pickup = clamp((m.wet / 100) * (m.mix / 100) * 0.26, 0, 0.75);
  let carried = { r: col.r, g: col.g, b: col.b };
  const cfg = { perceptualStrength: m.perceptual / 100, hueBlend: m.hueBlend / 100 };
  let first = true;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = bez(t);
    const sample = paletteAt((pt.x - 8) / (W - 16));
    if (first) {
      first = false;
      if (m.load <= 0.001) carried = { r: sample.r, g: sample.g, b: sample.b };
    } else {
      const [r, g, bl] = mixStraightRgb(
        carried.r / 255,
        carried.g / 255,
        carried.b / 255,
        sample.r / 255,
        sample.g / 255,
        sample.b / 255,
        pickup,
        m.colorMixing,
        cfg,
      );
      carried = { r: r * 255, g: g * 255, b: bl * 255 };
    }
    if (i % 2 !== 0) continue;
    const pressure = 0.3 + 0.7 * Math.pow(Math.sin(Math.PI * clamp(t * 1.03, 0, 1)), 0.75);
    const r = previewRadius * (b.pressureSize ? 0.55 + 0.45 * pressure : 1);
    ctx.globalAlpha = clamp(effectiveFlow(b.flow, pressure, b.pressureOpacity) * 0.5, 0.08, 1);
    drawStamp(ctx, pt.x, pt.y, r, { ...carried, a: 1 }, style, i * 11);
  }
  ctx.globalAlpha = 1;
}

export function renderBrushPreview(
  canvas: HTMLCanvasElement,
  b: BrushSettings,
  color: ColorValue,
  variant: 'brush' | 'eraser' = 'brush',
) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(1, Math.round(156));
  const H = Math.max(1, Math.round(52));
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  if (variant === 'brush' && b.mixer?.enabled) {
    renderMixerPreview(ctx, W, H, b, color);
    return;
  }

  const style: StampStyle =
    variant === 'eraser'
      ? styleFromEraser({ ...DEFAULT_ERASER, hardness: b.hardness, spacing: b.spacing })
      : styleFromBrush(b);

  // preview scale compresses large brushes so every preset fits the card
  const previewRadius = clamp(b.size * 0.17, 2.6, 14);
  const baseSize = previewRadius * 2;
  // Previews sit on a light swatch, so very bright paint is gently darkened while
  // keeping its hue. On the canvas itself the true paint color is always used.
  let col: ColorValue;
  if (variant === 'eraser') {
    col = { r: 100, g: 116, b: 139, a: 1 };
  } else {
    const lum = (0.299 * color.r + 0.587 * color.g + 0.114 * color.b) / 255;
    const darken = lum > 0.68 ? clamp((lum - 0.55) * 1.4, 0, 0.7) : 0;
    col = {
      r: lerp(color.r, 31, darken),
      g: lerp(color.g, 41, darken),
      b: lerp(color.b, 55, darken),
      a: 1,
    };
  }

  // cubic S-curve
  const p0 = { x: 14, y: 36 };
  const p1 = { x: 48, y: -2 };
  const p2 = { x: 72, y: 56 };
  const p3 = { x: W - 14, y: 16 };
  const bez = (t: number) => {
    const u = 1 - t;
    const x = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
    const y = u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
    return { x, y };
  };
  const steps = 82;
  let last = bez(0);
  let carry = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = bez(t);
    const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
    last = pt;
    carry += dist;
    const pressure = 0.28 + 0.72 * Math.pow(Math.sin(Math.PI * clamp(t * 1.04, 0, 1)), 0.8);
    const r = effectiveRadius(baseSize, pressure, b.pressureSize);
    const spacing = Math.max(0.7, r * 0.34);
    if (carry >= spacing || i === 0) {
      carry = 0;
      const flow = Math.min(1, effectiveFlow(b.flow, pressure, b.pressureOpacity) * 1.25);
      ctx.globalAlpha = flow;
      drawStamp(ctx, pt.x, pt.y, r, col, style, i * 13);
    }
  }
  ctx.globalAlpha = 1;

  if (variant === 'eraser') {
    // draw a faint band under the eraser preview so it reads clearly
    const eraseCanvas = canvas;
    const ec = eraseCanvas.getContext('2d')!;
    ec.globalCompositeOperation = 'destination-over';
    ec.setTransform(dpr, 0, 0, dpr, 0, 0);
    ec.fillStyle = 'rgba(255,255,255,0.07)';
    ec.fillRect(8, 14, W - 16, 24);
    ec.globalCompositeOperation = 'source-over';
    ec.setTransform(1, 0, 0, 1, 0, 0);
  }
}
