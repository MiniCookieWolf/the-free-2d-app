import { fontStackFor } from '../fonts';
import { clamp, colorToCss, type TextOptions } from './types';

export interface TextBlockBounds {
  /** Bounding box of the lettering itself (without background margins). */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Shared text renderer used by the canvas engine and by the live preview in
 * the text editor. Supports horizontal and vertical writing, letter/row
 * spacing, outline thickness and colour, and an optional background plate
 * with adjustable opacity and padding.
 */
export function renderTextBlock(ctx: CanvasRenderingContext2D, opts: TextOptions): TextBlockBounds {
  const lines = (opts.text ?? '').split('\n');
  const fontSize = Math.max(1, opts.fontSize);
  const family = fontStackFor(opts.fontFamily);
  const vertical = !!opts.vertical;
  const letterSpacing = clamp(Number.isFinite(opts.letterSpacing) ? Number(opts.letterSpacing) : 0, -fontSize * 0.5, fontSize * 2);
  const lineSpacing = clamp(Number.isFinite(opts.lineSpacing) ? Number(opts.lineSpacing) : 1, 0.4, 3);
  const align: 'left' | 'center' | 'right' = opts.align === 'center' ? 'center' : opts.align === 'right' || opts.align === 'end' ? 'right' : 'left';
  const strokeColor = opts.strokeColor ?? { r: 0, g: 0, b: 0, a: 1 };
  const autoStroke = Math.max(1.5, fontSize * 0.06);
  const outerStroke = opts.outline ? clamp(Number.isFinite(opts.strokeWidth) ? Number(opts.strokeWidth) : autoStroke, 0, fontSize * 0.6) : 0;

  ctx.save();
  ctx.font = `${opts.italic ? 'italic ' : ''}${opts.bold ? '700' : '500'} ${fontSize}px ${family}`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const charLists = lines.map((l) => Array.from(l));
  const charWidths = charLists.map((arr) => arr.map((ch) => ctx.measureText(ch).width));
  const lineWidths = lines.map((line, i) => {
    if (letterSpacing !== 0) {
      const sum = charWidths[i].reduce((a, b) => a + b, 0);
      return sum + Math.max(0, charLists[i].length - 1) * letterSpacing;
    }
    return ctx.measureText(line).width;
  });
  const maxW = Math.max(0, ...lineWidths);
  const lineHeight = fontSize * 1.22 * lineSpacing;
  const vAdvance = fontSize * 1.06 + letterSpacing;
  const colHeights = charLists.map((arr) => (arr.length ? arr.length * vAdvance - letterSpacing : 0));
  const maxColH = Math.max(0, ...colHeights);
  const colPitch = fontSize * 1.28;
  const n = lines.length;

  // Layout bounds of the glyph block.
  let x0: number;
  let x1: number;
  let y0: number;
  let y1: number;
  let colRight = 0;
  let verticalTop = 0;
  let horizontalFirstY = 0;

  if (!vertical) {
    const totalH = (n - 1) * lineHeight;
    horizontalFirstY = opts.y - totalH / 2;
    y0 = horizontalFirstY - fontSize * 0.62;
    y1 = horizontalFirstY + totalH + fontSize * 0.62;
    x0 = align === 'left' ? opts.x : align === 'center' ? opts.x - maxW / 2 : opts.x - maxW;
    x1 = x0 + maxW;
  } else {
    colRight = opts.x + ((n - 1) * colPitch) / 2;
    verticalTop = align === 'left' ? opts.y : align === 'center' ? opts.y - maxColH / 2 : opts.y - maxColH;
    x0 = colRight - (n - 1) * colPitch - maxW / 2;
    x1 = colRight + maxW / 2;
    y0 = verticalTop;
    y1 = verticalTop + maxColH;
  }

  // Optional background plate.
  const bg = opts.background;
  if (bg && bg.opacity > 0.001) {
    const mx = Math.max(0, bg.marginX || 0);
    const my = Math.max(0, bg.marginY || 0);
    ctx.save();
    ctx.fillStyle = colorToCss(bg.color, clamp(bg.opacity, 0, 1));
    ctx.fillRect(x0 - mx, y0 - my, x1 - x0 + mx * 2, y1 - y0 + my * 2);
    ctx.restore();
  }

  const strokeWidthPx = outerStroke > 0.01 ? outerStroke * 2 : 0;

  if (!vertical) {
    const drawLinePass = (pass: 'stroke' | 'fill') => {
      ctx.textAlign = 'left';
      for (let i = 0; i < n; i++) {
        const line = lines[i];
        const y = horizontalFirstY + i * lineHeight;
        const lineW = lineWidths[i];
        const left = align === 'left' ? opts.x : align === 'center' ? opts.x - lineW / 2 : opts.x - lineW;
        if (pass === 'stroke') {
          ctx.strokeStyle = colorToCss(strokeColor, 1);
          ctx.lineWidth = strokeWidthPx;
        } else {
          ctx.fillStyle = colorToCss(opts.color, 1);
        }
        if (letterSpacing === 0) {
          if (pass === 'stroke') ctx.strokeText(line, left, y);
          else ctx.fillText(line, left, y);
        } else {
          let cursor = left;
          const arr = charLists[i];
          for (let k = 0; k < arr.length; k++) {
            if (pass === 'stroke') ctx.strokeText(arr[k], cursor, y);
            else ctx.fillText(arr[k], cursor, y);
            cursor += charWidths[i][k] + letterSpacing;
          }
        }
      }
    };
    if (strokeWidthPx > 0) drawLinePass('stroke');
    drawLinePass('fill');
  } else {
    // Vertical writing: columns progress right-to-left, characters stack top-to-bottom.
    const drawVerticalPass = (pass: 'stroke' | 'fill') => {
      ctx.textAlign = 'center';
      for (let i = 0; i < n; i++) {
        const colX = colRight - i * colPitch;
        const arr = charLists[i];
        for (let k = 0; k < arr.length; k++) {
          const cy = verticalTop + k * vAdvance + fontSize * 0.53;
          if (pass === 'stroke') {
            ctx.strokeStyle = colorToCss(strokeColor, 1);
            ctx.lineWidth = strokeWidthPx;
            ctx.strokeText(arr[k], colX, cy);
          } else {
            ctx.fillStyle = colorToCss(opts.color, 1);
            ctx.fillText(arr[k], colX, cy);
          }
        }
      }
    };
    if (strokeWidthPx > 0) drawVerticalPass('stroke');
    drawVerticalPass('fill');
  }

  ctx.restore();
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
