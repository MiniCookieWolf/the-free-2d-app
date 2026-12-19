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

/**
 * sRGB transfer LUT for the hot per-pixel output path. Interpolating a
 * 4096-entry table is far cheaper than three Math.pow calls per mixed pixel
 * and matches the exact transfer curve to well below 8-bit precision.
 */
const SRGB_LUT_SIZE = 4096;
const SRGB_LUT = new Float32Array(SRGB_LUT_SIZE + 2);
(function buildSrgbLut() {
  for (let i = 0; i <= SRGB_LUT_SIZE + 1; i++) {
    const c = Math.min(1, i / SRGB_LUT_SIZE);
    SRGB_LUT[i] = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  }
})();

export function linearToSrgb(c: number): number {
  if (c <= 0) return 0;
  if (c >= 1) return 1;
  const x = c * SRGB_LUT_SIZE;
  const i = x | 0;
  return SRGB_LUT[i] + (SRGB_LUT[i + 1] - SRGB_LUT[i]) * (x - i);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

type ColorTriple = [number, number, number] | number[] | Float64Array | Float32Array;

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

/**
 * Direct-mapped OKLab/OKLCh cache keyed by 8-bit RGB. Typed arrays avoid Map
 * lookups and per-colour object allocations in the per-pixel mixing loops.
 * Values are cached as L, a, b, chroma and hue so pigment mixing does not
 * repeat cbrt/atan2/hypot work for colours already seen.
 */
const LAB_CACHE_SIZE = 32768;
const LAB_CACHE_MASK = LAB_CACHE_SIZE - 1;
const labKeys = new Int32Array(LAB_CACHE_SIZE).fill(-1);
const labL = new Float64Array(LAB_CACHE_SIZE);
const labA = new Float64Array(LAB_CACHE_SIZE);
const labB = new Float64Array(LAB_CACHE_SIZE);
const labC = new Float64Array(LAB_CACHE_SIZE);
const labH = new Float64Array(LAB_CACHE_SIZE);
const TWO_PI = Math.PI * 2;

function labSlot(r: number, g: number, b: number): number {
  const r8 = (clamp01(r) * 255 + 0.5) | 0;
  const g8 = (clamp01(g) * 255 + 0.5) | 0;
  const b8 = (clamp01(b) * 255 + 0.5) | 0;
  const key = (r8 << 16) | (g8 << 8) | b8;
  const idx = (Math.imul(key, 0x9e3779b1) >>> 17) & LAB_CACHE_MASK;
  if (labKeys[idx] === key) return idx;
  const lab = linearToOklab(srgbToLinear(r8 / 255), srgbToLinear(g8 / 255), srgbToLinear(b8 / 255));
  const c = Math.hypot(lab.a, lab.b);
  let h = Math.atan2(lab.b, lab.a);
  if (h < 0) h += TWO_PI;
  labKeys[idx] = key;
  labL[idx] = lab.L;
  labA[idx] = lab.a;
  labB[idx] = lab.b;
  labC[idx] = c;
  labH[idx] = h;
  return idx;
}

export function rgbToOklch(r: number, g: number, b: number): { l: number; c: number; h: number } {
  const i = labSlot(r, g, b);
  return { l: labL[i], c: labC[i], h: (labH[i] * 180) / Math.PI };
}

function oklabToSrgb(L: number, a: number, b: number, out: ColorTriple) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  out[0] = clamp01(linearToSrgb(clamp01(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)));
  out[1] = clamp01(linearToSrgb(clamp01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)));
  out[2] = clamp01(linearToSrgb(clamp01(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)));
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
  out: ColorTriple,
) {
  const ai = labSlot(aR, aG, aB);
  const bi = labSlot(bR, bG, bB);
  oklabToSrgb(
    labL[ai] + (labL[bi] - labL[ai]) * t,
    labA[ai] + (labA[bi] - labA[ai]) * t,
    labB[ai] + (labB[bi] - labB[ai]) * t,
    out,
  );
}

/**
 * Pigment-style subtractive blend. Mixes lightness and chroma in OKLCh, carries
 * hue along the shorter arc and darkens dense mid-blends the way two pigments
 * do when they absorb each other's reflected light. Wider hue arcs desaturate
 * more, so complementary paint mixes settle toward a deep chromatic neutral
 * instead of glowing like light.
 *
 * `hueBlend` (0-1) keeps the blend more chromatic and pushes hue transitions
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
  out: ColorTriple,
) {
  const ai = labSlot(aR, aG, aB);
  const bi = labSlot(bR, bG, bB);
  const cA = labC[ai];
  const cB = labC[bi];
  const LA = labL[ai];
  const LB = labL[bi];
  const aA = labA[ai];
  const aB2 = labA[bi];
  const bA = labB[ai];
  const bB2 = labB[bi];
  const taper = 4 * t * (1 - t);
  const hb = clamp01(hueBlend);

  if (cA < 0.002 && cB < 0.002) {
    oklabToSrgb(LA + (LB - LA) * t, aA + (aB2 - aA) * t, bA + (bB2 - bA) * t, out);
    return;
  }

  const hA = labH[ai];
  const hB = labH[bi];
  let hC = hA;
  let arc = 0;
  let crossGreen = false;
  if (cA < 0.002) {
    hC = hB;
  } else if (cB < 0.002) {
    hC = hA;
  } else {
    let delta = hB - hA;
    if (delta > Math.PI) delta -= TWO_PI;
    else if (delta < -Math.PI) delta += TWO_PI;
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
  const cmax = cA > cB ? cA : cB;
  const maxC = cmax < 0.22 ? cmax : 0.22;
  const chroma = cA + (cB - cA) * t;
  const C = Math.max(0, chroma * (1 - (0.03 + 0.3 * arc) * taper + 0.16 * hb * taper) * (1 - 0.9 * mute * taper));
  let L = LA + (LB - LA) * t - (0.045 + 0.085 * arc) * taper * maxC * (1 - 0.2 * hb) - 0.12 * mute * taper * maxC;
  if (L < 0.02) L = 0.02;
  else if (L > 0.99) L = 0.99;
  const useC = cA < 0.002 || cB < 0.002 ? chroma : C;
  oklabToSrgb(L, useC * Math.cos(hC), useC * Math.sin(hC), out);
}

export interface MixColorOptions {
  /** Perceptual blend amount, 0-1 (only used by the perceptual mode). */
  perceptualStrength?: number;
  /** Hue-arc vividness, 0-1 (only used by the pigment mode). */
  hueBlend?: number;
}

const scratch: [number, number, number] = [0, 0, 0];
const scratchPlain: [number, number, number] = [0, 0, 0];

/**
 * Mix straight colours into an existing out triple without allocating an
 * array. This is the hot path for opaque pixels in the wet-mixing brush.
 */
export function mixStraightInto(
  aR: number,
  aG: number,
  aB: number,
  bR: number,
  bG: number,
  bB: number,
  t: number,
  mode: ColorMixingMode,
  config: MixColorOptions,
  out: [number, number, number] | Float64Array | Float32Array | number[],
): void {
  const tt = t <= 0 ? 0 : t >= 1 ? 1 : t;
  if (tt <= 0) {
    out[0] = clamp01(aR);
    out[1] = clamp01(aG);
    out[2] = clamp01(aB);
    return;
  }
  if (tt >= 1) {
    out[0] = clamp01(bR);
    out[1] = clamp01(bG);
    out[2] = clamp01(bB);
    return;
  }
  // Quantisation-tolerant equality: mixing a colour with a copy of itself must
  // be an exact no-op so repeated wet passes never accumulate subtractive
  // darkening from tiny floating-point differences.
  if (Math.abs(aR - bR) + Math.abs(aG - bG) + Math.abs(aB - bB) < 1e-4) {
    out[0] = clamp01(aR);
    out[1] = clamp01(aG);
    out[2] = clamp01(aB);
    return;
  }
  if (mode === 'pigment') {
    mixPigmentFull(aR, aG, aB, bR, bG, bB, tt, config.hueBlend ?? 0.25, scratch);
    out[0] = scratch[0];
    out[1] = scratch[1];
    out[2] = scratch[2];
    return;
  }
  if (mode === 'perceptual') {
    const strength = clamp01(config.perceptualStrength ?? 0.7);
    mixPerceptualFull(aR, aG, aB, bR, bG, bB, tt, out);
    if (strength < 0.999) {
      const r0 = aR + (bR - aR) * tt;
      const g0 = aG + (bG - aG) * tt;
      const b0 = aB + (bB - aB) * tt;
      out[0] = r0 + (out[0] - r0) * strength;
      out[1] = g0 + (out[1] - g0) * strength;
      out[2] = b0 + (out[2] - b0) * strength;
    }
    return;
  }
  out[0] = clamp01(aR + (bR - aR) * tt);
  out[1] = clamp01(aG + (bG - aG) * tt);
  out[2] = clamp01(aB + (bB - aB) * tt);
}

/**
 * Mix two straight (non-premultiplied) colours in the chosen model.
 * Inputs and outputs are 0-1 sRGB channels.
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
  mixStraightInto(aR, aG, aB, bR, bG, bB, t, mode, config, scratch);
  return [scratch[0], scratch[1], scratch[2]];
}

/**
 * Mix two premultiplied RGBA pixels (all channels 0-1) with a model-aware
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
  const tt = t <= 0 ? 0 : t >= 1 ? 1 : t;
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
  // Fast path for two fully opaque pixels: alpha stays 1 and the chromatic
  // share equals t, so this reduces to a straight colour blend.
  if (aA >= 0.999999 && bA >= 0.999999) {
    if (Math.abs(aR - bR) + Math.abs(aG - bG) + Math.abs(aB - bB) < 1e-4) {
      out[0] = plainR;
      out[1] = plainG;
      out[2] = plainB;
      out[3] = 1;
      return;
    }
    if (mode === 'pigment') {
      mixPigmentFull(aR, aG, aB, bR, bG, bB, tt, config.hueBlend ?? 0.25, scratch);
      out[0] = scratch[0];
      out[1] = scratch[1];
      out[2] = scratch[2];
      out[3] = 1;
      return;
    }
    const strength = clamp01(config.perceptualStrength ?? 0.7);
    mixPerceptualFull(aR, aG, aB, bR, bG, bB, tt, scratch);
    if (strength < 0.999) {
      out[0] = plainR + (scratch[0] - plainR) * strength;
      out[1] = plainG + (scratch[1] - plainG) * strength;
      out[2] = plainB + (scratch[2] - plainB) * strength;
    } else {
      out[0] = scratch[0];
      out[1] = scratch[1];
      out[2] = scratch[2];
    }
    out[3] = 1;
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
  const invA = 1 / aA;
  const invB = 1 / bA;
  const aSR = aR * invA;
  const aSG = aG * invA;
  const aSB = aB * invA;
  const bSR = bR * invB;
  const bSG = bG * invB;
  const bSB = bB * invB;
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
  const lim = alpha > 0 ? alpha : 0;
  out[0] = r < 0 ? 0 : r > lim ? lim : r;
  out[1] = g < 0 ? 0 : g > lim ? lim : g;
  out[2] = b < 0 ? 0 : b > lim ? lim : b;
  out[3] = alpha > 1 ? 1 : alpha;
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
