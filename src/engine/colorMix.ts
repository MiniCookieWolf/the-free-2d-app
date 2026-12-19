import {
  DEFAULT_MIXER_SETTINGS,
  clamp,
  type ColorMixingMode,
  type ColorValue,
  type MixerSettings,
} from './types';

/* ------------------------------------------------------------------ */
/*  Colour-space helpers                                               */
/* ------------------------------------------------------------------ */

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

interface Lab {
  L: number;
  a: number;
  b: number;
}

function linearToOklab(r: number, g: number, b: number): Lab {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  return {
    L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

function oklabToLinear(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const labCache = new Map<number, Lab>();

/** OKLab values for an sRGB colour, cached by its 8-bit representation. */
function cachedLab(r: number, g: number, b: number): Lab {
  const r8 = Math.round(clamp01(r) * 255);
  const g8 = Math.round(clamp01(g) * 255);
  const b8 = Math.round(clamp01(b) * 255);
  const key = (r8 << 16) | (g8 << 8) | b8;
  let hit = labCache.get(key);
  if (!hit) {
    hit = linearToOklab(srgbToLinear(r8 / 255), srgbToLinear(g8 / 255), srgbToLinear(b8 / 255));
    if (labCache.size > 12288) labCache.clear();
    labCache.set(key, hit);
  }
  return hit;
}

export function rgbToOklch(r: number, g: number, b: number): { l: number; c: number; h: number } {
  const lab = cachedLab(clamp01(r), clamp01(g), clamp01(b));
  const c = Math.hypot(lab.a, lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: lab.L, c, h };
}

function oklabToSrgb(L: number, a: number, b: number, out: [number, number, number]) {
  const lin = oklabToLinear(L, a, b);
  out[0] = clamp01(linearToSrgb(clamp01(lin[0])));
  out[1] = clamp01(linearToSrgb(clamp01(lin[1])));
  out[2] = clamp01(linearToSrgb(clamp01(lin[2])));
}

/** Plain channel-wise interpolation in sRGB (the classic digital brush lerp). */
function mixRegular(
  aR: number,
  aG: number,
  aB: number,
  bR: number,
  bG: number,
  bB: number,
  t: number,
  out: [number, number, number],
) {
  out[0] = aR + (bR - aR) * t;
  out[1] = aG + (bG - aG) * t;
  out[2] = aB + (bB - aB) * t;
}

/** Linear OKLab interpolation. Avoids the muddy grey dip of plain sRGB blends. */
function mixPerceptualFull(
  aR: number,
  aG: number,
  aB: number,
  bR: number,
  bG: number,
  bB: number,
  t: number,
  out: [number, number, number],
) {
  const A = cachedLab(aR, aG, aB);
  const B = cachedLab(bR, bG, bB);
  oklabToSrgb(A.L + (B.L - A.L) * t, A.a + (B.a - A.a) * t, A.b + (B.b - A.b) * t, out);
}

/**
 * Pigment-style subtractive blend. Mixes lightness and chroma in OKLCh, carries
 * hue along the shorter arc and darkens dense mid-blends the way two pigments
 * do when they absorb each other's reflected light. Wider hue arcs desaturate
 * more, so complementary paint mixes settle toward a deep chromatic neutral
 * instead of glowing like light.
 *
 * `hueBlend` (0–1) keeps the blend more chromatic and pushes hue transitions
 * through the green/teal side of the wheel for classic blue + yellow mixtures.
 */
function mixPigmentFull(
  aR: number,
  aG: number,
  aB: number,
  bR: number,
  bG: number,
  bB: number,
  t: number,
  hueBlend: number,
  out: [number, number, number],
) {
  const A = cachedLab(aR, aG, aB);
  const B = cachedLab(bR, bG, bB);
  const cA = Math.hypot(A.a, A.b);
  const cB = Math.hypot(B.a, B.b);
  const taper = 4 * t * (1 - t);
  const hb = clamp01(hueBlend);

  if (cA < 0.002 && cB < 0.002) {
    oklabToSrgb(A.L + (B.L - A.L) * t, A.a + (B.a - A.a) * t, A.b + (B.b - A.b) * t, out);
    return;
  }

  const twoPi = Math.PI * 2;
  const wrapHue = (h: number) => ((h % twoPi) + twoPi) % twoPi;
  const hA = wrapHue(Math.atan2(A.b, A.a));
  const hB = wrapHue(Math.atan2(B.b, B.a));
  let hC = hA;
  let arc = 0;
  let crossGreen = false;
  if (cA < 0.002) {
    hC = hB;
  } else if (cB < 0.002) {
    hC = hA;
  } else {
    let delta = hB - hA;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    arc = Math.abs(delta) / Math.PI;
    // When the shorter arc starts in the blue region and travels toward a
    // warm colour through green, bend the midpoint toward green. This gives
    // the classic blue + yellow -> green paint transition instead of a cyan
    // detour (OKLab's hue angles sit about 90 degrees from artist wheels).
    crossGreen = hA > 3.7 && hB > 0.7 && hB < 2.1 && delta < 0;
    const bend = crossGreen ? -0.46 * taper * (0.35 + 0.65 * hb) : 0;
    hC = hA + delta * t + bend;
  }

  // Nearly opposite hues that do not take the green route behave like
  // complementary pigments: their mix collapses toward a deep muted neutral
  // instead of staying as vivid as a light-based blend.
  const mute = !crossGreen && arc > 0.86 ? clamp01((arc - 0.8) / 0.2) : 0;
  const C = Math.max(0, (cA + (cB - cA) * t) * (1 - (0.03 + 0.3 * arc) * taper + 0.16 * hb * taper) * (1 - 0.9 * mute * taper));
  const L = clamp(
    A.L + (B.L - A.L) * t - (0.045 + 0.085 * arc) * taper * Math.min(Math.max(cA, cB), 0.22) * (1 - 0.2 * hb) - 0.12 * mute * taper * Math.min(Math.max(cA, cB), 0.22),
    0.02,
    0.99,
  );
  const chroma = cA + (cB - cA) * t;
  const useC = cA < 0.002 || cB < 0.002 ? chroma : C;
  oklabToSrgb(L, useC * Math.cos(hC), useC * Math.sin(hC), out);
}

export interface MixColorOptions {
  /** Perceptual blend amount, 0–1 (only used by the perceptual mode). */
  perceptualStrength?: number;
  /** Hue-arc vividness, 0–1 (only used by the pigment mode). */
  hueBlend?: number;
}

const scratch: [number, number, number] = [0, 0, 0];
const scratchPlain: [number, number, number] = [0, 0, 0];

/**
 * Mix two straight (non-premultiplied) colours in the chosen model.
 * Inputs and outputs are 0–1 sRGB channels.
 */
export function mixStraightRgb(
  aR: number,
  aG: number,
  aB: number,
  bR: number,
  bG: number,
  bB: number,
  t: number,
  mode: ColorMixingMode,
  config: MixColorOptions = {},
): [number, number, number] {
  const tt = clamp01(t);
  if (tt <= 0) return [clamp01(aR), clamp01(aG), clamp01(aB)];
  if (tt >= 1) return [clamp01(bR), clamp01(bG), clamp01(bB)];
  // Quantisation-tolerant equality: mixing a colour with a copy of itself must
  // be an exact no-op so repeated wet passes never accumulate subtractive
  // darkening from tiny floating-point differences.
  if (Math.abs(aR - bR) + Math.abs(aG - bG) + Math.abs(aB - bB) < 1e-4) return [clamp01(aR), clamp01(aG), clamp01(aB)];
  if (mode === 'pigment') {
    mixPigmentFull(aR, aG, aB, bR, bG, bB, tt, config.hueBlend ?? 0.25, scratch);
    return [scratch[0], scratch[1], scratch[2]];
  }
  if (mode === 'perceptual') {
    const strength = clamp01(config.perceptualStrength ?? 0.7);
    mixPerceptualFull(aR, aG, aB, bR, bG, bB, tt, scratch);
    if (strength < 0.999) {
      mixRegular(aR, aG, aB, bR, bG, bB, tt, scratchPlain);
      scratch[0] = scratchPlain[0] + (scratch[0] - scratchPlain[0]) * strength;
      scratch[1] = scratchPlain[1] + (scratch[1] - scratchPlain[1]) * strength;
      scratch[2] = scratchPlain[2] + (scratch[2] - scratchPlain[2]) * strength;
    }
    return [scratch[0], scratch[1], scratch[2]];
  }
  return [clamp01(aR + (bR - aR) * tt), clamp01(aG + (bG - aG) * tt), clamp01(aB + (bB - aB) * tt)];
}

/**
 * Mix two premultiplied RGBA pixels (all channels 0–1) with a model-aware
 * colour blend. The alpha partition follows the same volume-preserving rule as
 * wet paint: each paint keeps its own alpha share and the chromatic blend is
 * weighted by those shares, so a thin glaze over opaque paint does not replace
 * the colour of the whole layer.
 *
 * `out` receives premultiplied `[r, g, b, a]`.
 */
export function mixPremultipliedPixel(
  aR: number,
  aG: number,
  aB: number,
  aA: number,
  bR: number,
  bG: number,
  bB: number,
  bA: number,
  t: number,
  mode: ColorMixingMode,
  config: MixColorOptions,
  out: Float64Array | Float32Array | number[],
) {
  const tt = clamp01(t);
  const plainR = aR + (bR - aR) * tt;
  const plainG = aG + (bG - aG) * tt;
  const plainB = aB + (bB - aB) * tt;
  const plainA = aA + (bA - aA) * tt;
  if (mode === 'regular' || aA <= 1e-6 || bA <= 1e-6) {
    out[0] = plainR;
    out[1] = plainG;
    out[2] = plainB;
    out[3] = plainA;
    return;
  }
  const sA = aA * (1 - tt);
  const sB = bA * tt;
  const alpha = sA + sB;
  if (alpha <= 1e-6) {
    out[0] = plainR;
    out[1] = plainG;
    out[2] = plainB;
    out[3] = plainA;
    return;
  }
  const aSR = aR / aA;
  const aSG = aG / aA;
  const aSB = aB / aA;
  const bSR = bR / bA;
  const bSG = bG / bA;
  const bSB = bB / bA;
  if (Math.abs(aSR - bSR) + Math.abs(aSG - bSG) + Math.abs(aSB - bSB) < 1e-4) {
    out[0] = plainR;
    out[1] = plainG;
    out[2] = plainB;
    out[3] = plainA;
    return;
  }
  const wB = sB / alpha;
  let r: number;
  let g: number;
  let b: number;
  if (mode === 'pigment') {
    mixPigmentFull(aSR, aSG, aSB, bSR, bSG, bSB, wB, config.hueBlend ?? 0.25, scratch);
    r = scratch[0] * alpha;
    g = scratch[1] * alpha;
    b = scratch[2] * alpha;
  } else {
    // Perceptual: interpolate in OKLab weighted by alpha shares, then blend
    // toward the plain result by perceptualStrength, matching wetMixBase.
    mixPerceptualFull(aSR, aSG, aSB, bSR, bSG, bSB, wB, scratch);
    const strength = clamp01(config.perceptualStrength ?? 0.7);
    r = plainR + (scratch[0] * alpha - plainR) * strength;
    g = plainG + (scratch[1] * alpha - plainG) * strength;
    b = plainB + (scratch[2] * alpha - plainB) * strength;
  }
  out[0] = clamp(r, 0, Math.max(alpha, 0));
  out[1] = clamp(g, 0, Math.max(alpha, 0));
  out[2] = clamp(b, 0, Math.max(alpha, 0));
  out[3] = clamp(alpha, 0, 1);
}

/** Convenience wrapper for full colour values (0–255 sRGB, alpha ignored). */
export function mixColorRgb(
  a: Pick<ColorValue, 'r' | 'g' | 'b'>,
  b: Pick<ColorValue, 'r' | 'g' | 'b'>,
  t: number,
  mode: ColorMixingMode,
  opts: MixColorOptions = {},
): { r: number; g: number; b: number } {
  const [r, g, bl] = mixStraightRgb(
    a.r / 255,
    a.g / 255,
    a.b / 255,
    b.r / 255,
    b.g / 255,
    b.b / 255,
    t,
    mode,
    opts,
  );
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(bl * 255) };
}

/* ------------------------------------------------------------------ */
/*  Mixing brush reservoir helpers                                     */
/* ------------------------------------------------------------------ */

const MIX_MODES: ColorMixingMode[] = ['regular', 'perceptual', 'pigment'];

function clampPct(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, 0, 100) : fallback;
}

/** Merge partial settings with defaults and clamp every numeric control. */
export function resolveMixer(partial?: Partial<MixerSettings> | null): MixerSettings {
  const src = partial ?? {};
  const d = DEFAULT_MIXER_SETTINGS;
  return {
    enabled: src.enabled ?? d.enabled,
    wet: clampPct(src.wet, d.wet),
    load: clampPct(src.load, d.load),
    mix: clampPct(src.mix, d.mix),
    colorMixing: src.colorMixing && MIX_MODES.includes(src.colorMixing) ? src.colorMixing : d.colorMixing,
    perceptual: clampPct(src.perceptual, d.perceptual),
    paintLife: clampPct(src.paintLife, d.paintLife),
    diffusion: clampPct(src.diffusion, d.diffusion),
    hueBlend: clampPct(src.hueBlend, d.hueBlend),
    autoLoad: src.autoLoad ?? d.autoLoad,
    autoClean: src.autoClean ?? d.autoClean,
    sampleAllLayers: src.sampleAllLayers ?? d.sampleAllLayers,
    mixWithCanvas: src.mixWithCanvas ?? d.mixWithCanvas,
  };
}

/**
 * Fraction of the carried paint that survives a dab travelling `distance`
 * document pixels with a brush of `diameter` pixels. Higher Paint carry keeps
 * the reservoir loaded for longer; zero Paint carry behaves like a short-lived
 * wet dab. Mirrors an exponential load curve so long strokes never run dry.
 */
export function mixerLoadRetention(distance: number, diameter: number, mixer: MixerSettings): number {
  const life = 0.25 + (clamp(mixer.paintLife, 0, 100) / 100) * 30;
  return Math.exp(-Math.max(0, distance) / Math.max(1, diameter * life));
}

/**
 * Pick-up rate for one dab relative to the distance since the previous dab.
 * The first contact samples a full brush width. Wetness scales the rate
 * exponentially, so 50% picks up roughly a sixth of the visible colour on an
 * average dab while 100% wets and lifts paint aggressively.
 */
export function mixerPickupRate(
  distance: number,
  diameter: number,
  mixer: MixerSettings,
  first: boolean,
): number {
  const wet = clamp(mixer.wet, 0, 100) / 100;
  if (wet <= 0.0001) return 0;
  const travel = first ? 1 : clamp(distance / Math.max(1, diameter), 0, 1.4);
  return 1 - Math.exp(-travel * wet * 2.8);
}

/** Deterministic hash-to-unit noise used by bristle texture on mixing dabs. */
export function mixerGrain(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let h =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(seed | 0, 1274126177) +
    0x9e3779b9;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967295;
}
