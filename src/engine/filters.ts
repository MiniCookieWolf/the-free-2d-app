import { clamp, cloneCanvas, makeCanvas, type FilterId, type FilterParams } from './types';

/**
 * CPU canvas filters used by the Filter Studio. Every filter renders into a
 * fresh canvas of the same size so live previews can be shown without touching
 * the layer pixels until the user applies the effect.
 */

function resetImage(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return { canvas, ctx };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s <= 0) {
    const v = l * 255;
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    let v = t;
    if (v < 0) v += 1;
    if (v > 1) v -= 1;
    if (v < 1 / 6) return p + (q - p) * 6 * v;
    if (v < 1 / 2) return q;
    if (v < 2 / 3) return p + (q - p) * (2 / 3 - v) * 6;
    return p;
  };
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
}

function boxBlurPremultiplied(data: Float32Array, tmp: Float32Array, w: number, h: number, radius: number, passes = 3) {
  if (radius <= 0) return;
  const win = radius * 2 + 1;
  const row = w * 4;
  // Horizontal pass: data -> tmp
  for (let y = 0; y < h; y++) {
    const base = y * row;
    for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const kx = clamp(k, 0, w - 1);
        sum += data[base + kx * 4 + c];
      }
      for (let x = 0; x < w; x++) {
        tmp[base + x * 4 + c] = sum;
        const add = clamp(x + radius + 1, 0, w - 1);
        const sub = clamp(x - radius, 0, w - 1);
        sum += data[base + add * 4 + c] - data[base + sub * 4 + c];
      }
    }
  }
  // Vertical pass: tmp -> data (each horizontal sum is divided by win here,
  // and the vertical sum is divided by win at the same time).
  const inv = 1 / (win * win);
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const ky = clamp(k, 0, h - 1);
        sum += tmp[(ky * w + x) * 4 + c];
      }
      for (let y = 0; y < h; y++) {
        data[(y * w + x) * 4 + c] = sum * inv;
        const add = clamp(y + radius + 1, 0, h - 1);
        const sub = clamp(y - radius, 0, h - 1);
        sum += tmp[(add * w + x) * 4 + c] - tmp[(sub * w + x) * 4 + c];
      }
    }
  }
  if (passes > 1) {
    // Remaining passes reuse the same two buffers.
    const nextTmp = new Float32Array(data.length);
    for (let p = 1; p < passes; p++) {
      for (let y = 0; y < h; y++) {
        const base = y * row;
        for (let c = 0; c < 4; c++) {
          let sum = 0;
          for (let k = -radius; k <= radius; k++) sum += data[base + clamp(k, 0, w - 1) * 4 + c];
          for (let x = 0; x < w; x++) {
            nextTmp[base + x * 4 + c] = sum;
            sum += data[base + clamp(x + radius + 1, 0, w - 1) * 4 + c] - data[base + clamp(x - radius, 0, w - 1) * 4 + c];
          }
        }
      }
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 4; c++) {
          let sum = 0;
          for (let k = -radius; k <= radius; k++) sum += nextTmp[(clamp(k, 0, h - 1) * w + x) * 4 + c];
          for (let y = 0; y < h; y++) {
            data[(y * w + x) * 4 + c] = sum * inv;
            sum += nextTmp[(clamp(y + radius + 1, 0, h - 1) * w + x) * 4 + c] - nextTmp[(clamp(y - radius, 0, h - 1) * w + x) * 4 + c];
          }
        }
      }
    }
    void tmp;
  }
}

function toPremultiplied(src: { data: Uint8ClampedArray }): Float32Array {
  const d = src.data;
  const out = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    out[i] = d[i] * a;
    out[i + 1] = d[i + 1] * a;
    out[i + 2] = d[i + 2] * a;
    out[i + 3] = d[i + 3];
  }
  return out;
}

function unpremultiply(buf: Float32Array): Uint8ClampedArray {
  const d = new Uint8ClampedArray(buf.length);
  for (let i = 0; i < d.length; i += 4) {
    const a = buf[i + 3];
    if (a <= 0.5) continue;
    const inv = 255 / a;
    d[i] = clamp(Math.round(buf[i] * inv), 0, 255);
    d[i + 1] = clamp(Math.round(buf[i + 1] * inv), 0, 255);
    d[i + 2] = clamp(Math.round(buf[i + 2] * inv), 0, 255);
    d[i + 3] = clamp(Math.round(a), 0, 255);
  }
  return d;
}

function fromPremultiplied(buf: Float32Array, target: ImageData) {
  target.data.set(unpremultiply(buf));
}

/**
 * Blur an RGBA region in place and return fresh pixels. Used by the Blur
 * brush so each dab softens only the area under its footprint.
 */
export function blurRgba(data: Uint8ClampedArray, w: number, h: number, radius: number, passes = 2): Uint8ClampedArray {
  const buf = toPremultiplied({ data });
  const tmp = new Float32Array(buf.length);
  boxBlurPremultiplied(buf, tmp, w, h, Math.max(1, Math.min(40, Math.round(radius))), Math.max(1, Math.min(3, passes)));
  return unpremultiply(buf);
}

function blurCanvas(source: HTMLCanvasElement, radius: number): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = resetImage(w, h);
  const sctx = source.getContext('2d', { willReadFrequently: true })!;
  const src = sctx.getImageData(0, 0, w, h);
  const buf = toPremultiplied(src);
  const tmp = new Float32Array(buf.length);
  boxBlurPremultiplied(buf, tmp, w, h, radius, 3);
  const img = out.ctx.createImageData(w, h);
  fromPremultiplied(buf, img);
  out.ctx.putImageData(img, 0, 0);
  return out.canvas;
}

function sharpenCanvas(source: HTMLCanvasElement, amount: number): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = resetImage(w, h);
  const sctx = source.getContext('2d', { willReadFrequently: true })!;
  const src = sctx.getImageData(0, 0, w, h);
  const blurred = blurCanvas(source, 1).getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h);
  const d = src.data;
  const b = blurred.data;
  const k = (clamp(amount, 0, 100) / 100) * 2.4;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = clamp(Math.round(d[i] + (d[i] - b[i]) * k), 0, 255);
    d[i + 1] = clamp(Math.round(d[i + 1] + (d[i + 1] - b[i + 1]) * k), 0, 255);
    d[i + 2] = clamp(Math.round(d[i + 2] + (d[i + 2] - b[i + 2]) * k), 0, 255);
  }
  out.ctx.putImageData(src, 0, 0);
  return out.canvas;
}

/** Apply one filter to source pixels and return a new canvas. */
export function applyFilter(source: HTMLCanvasElement, filter: FilterId, p: FilterParams): HTMLCanvasElement {
  if (filter === 'blur') {
    const radius = clamp(Math.round(p.radius), 0, 40);
    if (radius <= 0) return cloneCanvas(source);
    return blurCanvas(source, radius);
  }
  if (filter === 'sharpen') {
    const amount = clamp(p.amount, 0, 100);
    if (amount <= 0) return cloneCanvas(source);
    return sharpenCanvas(source, amount);
  }

  const w = source.width;
  const h = source.height;
  const out = resetImage(w, h);
  const sctx = source.getContext('2d', { willReadFrequently: true })!;
  const img = sctx.getImageData(0, 0, w, h);
  const d = img.data;

  switch (filter) {
    case 'invert': {
      const t = clamp(p.amount, 0, 100) / 100;
      if (t <= 0) break;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        d[i] = Math.round(d[i] + (255 - d[i] - d[i]) * t);
        d[i + 1] = Math.round(d[i + 1] + (255 - d[i + 1] - d[i + 1]) * t);
        d[i + 2] = Math.round(d[i + 2] + (255 - d[i + 2] - d[i + 2]) * t);
      }
      break;
    }
    case 'grayscale': {
      const t = clamp(p.amount, 0, 100) / 100;
      if (t <= 0) break;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        d[i] = Math.round(d[i] + (lum - d[i]) * t);
        d[i + 1] = Math.round(d[i + 1] + (lum - d[i + 1]) * t);
        d[i + 2] = Math.round(d[i + 2] + (lum - d[i + 2]) * t);
      }
      break;
    }
    case 'sepia': {
      const t = clamp(p.amount, 0, 100) / 100;
      if (t <= 0) break;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const sr = 0.393 * r + 0.769 * g + 0.189 * b;
        const sg = 0.349 * r + 0.686 * g + 0.168 * b;
        const sb = 0.272 * r + 0.534 * g + 0.131 * b;
        d[i] = clamp(Math.round(r + (sr - r) * t), 0, 255);
        d[i + 1] = clamp(Math.round(g + (sg - g) * t), 0, 255);
        d[i + 2] = clamp(Math.round(b + (sb - b) * t), 0, 255);
      }
      break;
    }
    case 'light': {
      const bright = clamp(p.brightness, -100, 100) * 2.55;
      const con = clamp(p.contrast, -100, 100);
      if (Math.abs(bright) < 0.001 && Math.abs(con) < 0.001) break;
      const factor = con >= 0 ? 1 + con / 55 : 1 + con / 100;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        d[i] = clamp(Math.round((d[i] + bright - 128) * factor + 128), 0, 255);
        d[i + 1] = clamp(Math.round((d[i + 1] + bright - 128) * factor + 128), 0, 255);
        d[i + 2] = clamp(Math.round((d[i + 2] + bright - 128) * factor + 128), 0, 255);
      }
      break;
    }
    case 'color': {
      const hueShift = clamp(p.hue, -180, 180) / 360;
      const sat = clamp(p.saturation, -100, 100) / 100;
      const light = clamp(p.lightness, -100, 100) / 100;
      if (Math.abs(hueShift) < 0.0001 && Math.abs(sat) < 0.0001 && Math.abs(light) < 0.0001) break;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        let r = d[i] / 255;
        let g = d[i + 1] / 255;
        let b = d[i + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const l = (max + min) / 2;
        const delta = max - min;
        let s = 0;
        let h = 0;
        if (delta > 0.00001) {
          s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
          if (max === r) h = (g - b) / delta + (g < b ? 6 : 0);
          else if (max === g) h = (b - r) / delta + 2;
          else h = (r - g) / delta + 4;
          h /= 6;
        }
        h = (h + hueShift + 1) % 1;
        s = clamp(s * (1 + sat), 0, 1);
        const l2 = light >= 0 ? l + (1 - l) * light : l * (1 + light);
        const [rr, gg, bb] = hslToRgb(h, s, clamp(l2, 0, 1));
        d[i] = clamp(Math.round(rr), 0, 255);
        d[i + 1] = clamp(Math.round(gg), 0, 255);
        d[i + 2] = clamp(Math.round(bb), 0, 255);
      }
      break;
    }
    case 'posterize': {
      const levels = clamp(Math.round(p.levels), 2, 16);
      const step = 255 / (levels - 1);
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        d[i] = clamp(Math.round(Math.round(d[i] / step) * step), 0, 255);
        d[i + 1] = clamp(Math.round(Math.round(d[i + 1] / step) * step), 0, 255);
        d[i + 2] = clamp(Math.round(Math.round(d[i + 2] / step) * step), 0, 255);
      }
      break;
    }
    default:
      break;
  }
  out.ctx.putImageData(img, 0, 0);
  return out.canvas;
}
