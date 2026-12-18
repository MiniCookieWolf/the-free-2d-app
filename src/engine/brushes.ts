import {
  clamp,
  colorToCss,
  lerp,
  type BrushSettings,
  type ColorValue,
  type EraserSettings,
  type TipType,
} from './types';

export interface BrushPreset {
  id: string;
  name: string;
  group: 'Inking' | 'Sketch' | 'Paint' | 'Effects';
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
    },
  };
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
  return { ...getPreset(id).settings };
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
export function drawStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: ColorValue,
  style: StampStyle,
  seed = 0,
) {
  if (r <= 0.05) return;
  const textured = style.texture > 0.001;
  const flat = style.tip === 'flat';
  const angle = (style.angle * Math.PI) / 180;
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

/** Mirrors a stamp when horizontal symmetry is enabled. */
export function stampWithSymmetry(
  ctx: CanvasRenderingContext2D,
  docWidth: number,
  symmetry: boolean,
  x: number,
  y: number,
  r: number,
  color: ColorValue,
  style: StampStyle,
  seed: number,
) {
  drawStamp(ctx, x, y, r, color, style, seed);
  if (symmetry) drawStamp(ctx, docWidth - x, y, r, color, style, seed + 17);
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
