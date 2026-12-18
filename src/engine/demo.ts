import { makeCanvas, type ColorValue, type OnionSettings, type PlayMode } from './types';
import { canvasToBlob } from './exporters';

export const DEMO_W = 1280;
export const DEMO_H = 800;
export const DEMO_FRAMES = 4;

export interface DemoLayer {
  name: string;
  canvas: HTMLCanvasElement;
  visible: boolean;
  opacity: number;
  blendMode: GlobalCompositeOperation;
  locked: boolean;
  alphaLock: boolean;
  clipping: boolean;
}

export interface DemoFrame {
  name: string;
  layers: DemoLayer[];
}

export interface DemoResult {
  title: string;
  width: number;
  height: number;
  fps: number;
  playMode: PlayMode;
  onion: OnionSettings;
  frames: DemoFrame[];
  timelapse: Blob[];
}

/* deterministic RNG */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HORIZON = 500;

/* ------------------------------------------------------------------ */
/*  Sky                                                                */
/* ------------------------------------------------------------------ */

function drawSkyBase(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 0, 0, 560);
  g.addColorStop(0, '#050b22');
  g.addColorStop(0.28, '#122152');
  g.addColorStop(0.52, '#3b3679');
  g.addColorStop(0.72, '#8f4a7f');
  g.addColorStop(0.86, '#d76a72');
  g.addColorStop(0.96, '#f29a6c');
  g.addColorStop(1, '#f7b26b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, DEMO_W, 560);

  // Warm horizon bloom
  const bloom = ctx.createRadialGradient(600, 520, 10, 600, 520, 520);
  bloom.addColorStop(0, 'rgba(255, 170, 108, 0.42)');
  bloom.addColorStop(0.4, 'rgba(244, 125, 110, 0.16)');
  bloom.addColorStop(1, 'rgba(244, 125, 110, 0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, DEMO_W, 560);

  // Top vignette
  const top = ctx.createLinearGradient(0, 0, 0, 190);
  top.addColorStop(0, 'rgba(2, 5, 18, 0.55)');
  top.addColorStop(1, 'rgba(2, 5, 18, 0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, DEMO_W, 190);
}

function drawMilkyWay(ctx: CanvasRenderingContext2D) {
  const rnd = mulberry32(1337);
  ctx.save();
  ctx.translate(560, 250);
  ctx.rotate(-0.52);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 80; i++) {
    const x = (rnd() - 0.5) * 1100;
    const y = (rnd() + rnd() + rnd() - 1.5) * 70;
    const r = 26 + rnd() * 110;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tint = rnd();
    const col = tint > 0.65 ? '150, 190, 255' : tint > 0.3 ? '205, 170, 255' : '255, 190, 170';
    g.addColorStop(0, `rgba(${col}, ${0.035 + rnd() * 0.045})`);
    g.addColorStop(1, `rgba(${col}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 260; i++) {
    const x = (rnd() - 0.5) * 1050;
    const y = (rnd() + rnd() + rnd() - 1.5) * 80;
    ctx.fillStyle = `rgba(225, 235, 255, ${0.12 + rnd() * 0.45})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.4 + rnd() * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMoon(ctx: CanvasRenderingContext2D) {
  const mx = 972;
  const my = 164;
  // cool outer glow
  let g = ctx.createRadialGradient(mx, my, 20, mx, my, 360);
  g.addColorStop(0, 'rgba(160, 196, 255, 0.30)');
  g.addColorStop(0.32, 'rgba(140, 176, 255, 0.11)');
  g.addColorStop(1, 'rgba(140, 176, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(mx, my, 360, 0, Math.PI * 2);
  ctx.fill();

  // warm halo
  g = ctx.createRadialGradient(mx, my, 40, mx, my, 160);
  g.addColorStop(0, 'rgba(255, 229, 176, 0.46)');
  g.addColorStop(0.5, 'rgba(255, 196, 128, 0.16)');
  g.addColorStop(1, 'rgba(255, 196, 128, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(mx, my, 160, 0, Math.PI * 2);
  ctx.fill();

  // disc
  const R = 62;
  ctx.save();
  ctx.shadowColor = 'rgba(255, 226, 170, 0.85)';
  ctx.shadowBlur = 26;
  g = ctx.createLinearGradient(mx - R, my - R, mx + R, my + R);
  g.addColorStop(0, '#fffdf2');
  g.addColorStop(0.48, '#ffefc8');
  g.addColorStop(1, '#ffd08d');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(mx, my, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // surface details clipped to disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(mx, my, R - 0.5, 0, Math.PI * 2);
  ctx.clip();
  const rnd = mulberry32(88);
  const seas = [
    [-16, -18, 22, 14, -0.4],
    [12, -6, 26, 17, 0.3],
    [-6, 18, 20, 11, 0.2],
    [22, 22, 12, 9, -0.2],
    [-28, 10, 10, 16, 0.6],
  ];
  for (const [dx, dy, rx, ry, rot] of seas) {
    ctx.save();
    ctx.translate(mx + dx, my + dy);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(196, 148, 104, 0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 15; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * (R - 8);
    const x = mx + Math.cos(a) * d;
    const y = my + Math.sin(a) * d;
    const r = 1.3 + rnd() * 3.2;
    ctx.fillStyle = 'rgba(181, 132, 92, 0.24)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 250, 232, 0.4)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(x - 1.2, y - 1.2, r, 0.4, 2.2);
    ctx.stroke();
  }
  // bottom-right shading gives the moon volume
  const shade = ctx.createRadialGradient(mx - 22, my - 26, 10, mx, my, R + 20);
  shade.addColorStop(0, 'rgba(255, 255, 255, 0)');
  shade.addColorStop(0.62, 'rgba(150, 94, 70, 0.04)');
  shade.addColorStop(1, 'rgba(120, 70, 60, 0.3)');
  ctx.fillStyle = shade;
  ctx.fillRect(mx - R, my - R, R * 2, R * 2);
  ctx.restore();
}

interface StarDef {
  x: number;
  y: number;
  size: number;
  phase: number;
  alpha: number;
  hero: boolean;
}

const STARS: StarDef[] = (() => {
  const rnd = mulberry32(9001);
  const arr: StarDef[] = [];
  for (let i = 0; i < 150; i++) {
    const x = rnd() * DEMO_W;
    const y = Math.pow(rnd(), 1.3) * 445;
    const size = 0.55 + Math.pow(rnd(), 2.2) * 1.9;
    const fade = 1 - Math.max(0, (y - 300) / 150) * 0.6;
    arr.push({ x, y, size, phase: rnd() * Math.PI * 2, alpha: (0.45 + rnd() * 0.55) * fade, hero: false });
  }
  const hero: [number, number][] = [
    [88, 72],
    [320, 58],
    [548, 108],
    [706, 56],
    [1118, 96],
    [1196, 236],
    [238, 212],
    [866, 330],
    [432, 292],
  ];
  for (const [x, y] of hero) {
    arr.push({ x, y, size: 2.2 + rnd() * 1.2, phase: rnd() * Math.PI * 2, alpha: 0.95, hero: true });
  }
  return arr;
})();

function drawStars(ctx: CanvasRenderingContext2D, frame: number) {
  const step = (frame / DEMO_FRAMES) * Math.PI * 2;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of STARS) {
    const tw = Math.sin(s.phase + step * (s.hero ? 1 : 2));
    const k = 0.55 + 0.45 * tw;
    const a = s.alpha * k;
    if (a <= 0.02) continue;
    if (s.hero) {
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.size * 5);
      g.addColorStop(0, `rgba(255, 244, 214, ${a * 0.55})`);
      g.addColorStop(1, 'rgba(255, 244, 214, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * 5, 0, Math.PI * 2);
      ctx.fill();
      // cross flare
      ctx.strokeStyle = `rgba(255, 248, 230, ${a * 0.8})`;
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      const l = s.size * (2.2 + 2.2 * (k - 0.5));
      ctx.beginPath();
      ctx.moveTo(s.x - l, s.y);
      ctx.lineTo(s.x + l, s.y);
      ctx.moveTo(s.x, s.y - l);
      ctx.lineTo(s.x, s.y + l);
      ctx.stroke();
    }
    ctx.fillStyle = s.size > 1.4 ? `rgba(255, 247, 226, ${a})` : `rgba(214, 228, 255, ${a})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Mountains                                                          */
/* ------------------------------------------------------------------ */

type Pt = [number, number];

function poly(ctx: CanvasRenderingContext2D, pts: Pt[], fill: string | CanvasGradient) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function snowCap(ctx: CanvasRenderingContext2D, peak: Pt, left: Pt, right: Pt, depth = 0.36, color = 'rgba(255, 227, 222, 0.9)') {
  const l: Pt = [peak[0] + (left[0] - peak[0]) * depth, peak[1] + (left[1] - peak[1]) * depth];
  const r: Pt = [peak[0] + (right[0] - peak[0]) * depth, peak[1] + (right[1] - peak[1]) * depth * 0.86];
  const m1: Pt = [peak[0] + (l[0] - peak[0]) * 0.55, r[1] + 4];
  const m2: Pt = [peak[0] + (peak[0] - left[0]) * 0.08, l[1] - 2];
  const m3: Pt = [peak[0] + (r[0] - peak[0]) * 0.55, r[1] + 5];
  poly(ctx, [peak, r, m3, m2, m1, l], color);
}

const FAR_PTS: Pt[] = [
  [-30, 500], [38, 464], [104, 434], [162, 450], [216, 398], [268, 326], [314, 374], [362, 394],
  [412, 420], [468, 384], [518, 404], [576, 356], [610, 296], [650, 356], [700, 376], [760, 346],
  [820, 406], [880, 392], [940, 432], [1000, 405], [1050, 450], [1110, 424], [1170, 442], [1230, 412],
  [1310, 474], [1310, 580], [-30, 580],
];

const MID_PTS: Pt[] = [
  [-30, 550], [44, 480], [106, 442], [158, 472], [218, 436], [280, 460], [338, 418], [398, 454],
  [458, 478], [518, 438], [578, 454], [638, 418], [698, 450], [758, 430], [818, 460], [888, 426],
  [948, 454], [1008, 410], [1068, 446], [1128, 428], [1188, 460], [1248, 438], [1310, 468],
  [1310, 590], [-30, 590],
];

const NEAR_LEFT: Pt[] = [
  [-30, 570], [0, 524], [56, 486], [112, 464], [174, 494], [236, 474], [300, 508], [370, 498],
  [450, 532], [530, 570], [530, 610], [-30, 610],
];

const NEAR_RIGHT: Pt[] = [
  [750, 570], [816, 534], [878, 512], [940, 488], [1000, 470], [1062, 484], [1120, 456], [1182, 474],
  [1242, 452], [1310, 474], [1310, 610], [750, 610],
];

function drawFarRidge(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 300, 0, 520);
  g.addColorStop(0, '#564a8e');
  g.addColorStop(0.55, '#413b7c');
  g.addColorStop(1, '#5a4887');
  poly(ctx, FAR_PTS, g);
  snowCap(ctx, [268, 326], [216, 398], [314, 374], 0.42, 'rgba(255, 228, 224, 0.92)');
  snowCap(ctx, [610, 296], [576, 356], [650, 356], 0.44, 'rgba(255, 231, 226, 0.95)');
  snowCap(ctx, [760, 346], [700, 376], [820, 406], 0.28, 'rgba(255, 220, 216, 0.78)');
  snowCap(ctx, [1110, 424], [1050, 450], [1170, 442], 0.27, 'rgba(255, 220, 216, 0.62)');
}

function drawMidRidge(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 400, 0, 545);
  g.addColorStop(0, '#2c2a62');
  g.addColorStop(0.6, '#1f2150');
  g.addColorStop(1, '#171a3f');
  poly(ctx, MID_PTS, g);
  snowCap(ctx, [1008, 410], [948, 454], [1068, 446], 0.32, 'rgba(205, 205, 240, 0.5)');
  snowCap(ctx, [638, 418], [578, 454], [698, 450], 0.26, 'rgba(200, 200, 238, 0.4)');
}

function drawNearRidge(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 450, 0, 560);
  g.addColorStop(0, '#151a43');
  g.addColorStop(1, '#0a0e27');
  poly(ctx, NEAR_LEFT, g);
  poly(ctx, NEAR_RIGHT, g);
}

function drawMist(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 392, 0, 536);
  g.addColorStop(0, 'rgba(255, 160, 140, 0)');
  g.addColorStop(0.42, 'rgba(255, 168, 142, 0.2)');
  g.addColorStop(0.6, 'rgba(255, 190, 170, 0.24)');
  g.addColorStop(0.82, 'rgba(210, 160, 190, 0.1)');
  g.addColorStop(1, 'rgba(210, 160, 190, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 392, DEMO_W, 146);
}

/* ------------------------------------------------------------------ */
/*  Lake                                                               */
/* ------------------------------------------------------------------ */

function drawLakeBase(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, HORIZON, 0, DEMO_H);
  g.addColorStop(0, '#3d3d7e');
  g.addColorStop(0.16, '#262c65');
  g.addColorStop(0.45, '#121b45');
  g.addColorStop(0.78, '#090f2a');
  g.addColorStop(1, '#050817');
  ctx.fillStyle = g;
  ctx.fillRect(0, HORIZON, DEMO_W, DEMO_H - HORIZON);

  // horizon line
  const hg = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 26);
  hg.addColorStop(0, 'rgba(255, 176, 120, 0.4)');
  hg.addColorStop(0.3, 'rgba(255, 140, 118, 0.14)');
  hg.addColorStop(1, 'rgba(255, 140, 118, 0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, HORIZON, DEMO_W, 28);

  // warm glow on left horizon
  const wg = ctx.createRadialGradient(280, HORIZON + 6, 4, 280, HORIZON + 6, 330);
  wg.addColorStop(0, 'rgba(255, 168, 110, 0.24)');
  wg.addColorStop(1, 'rgba(255, 168, 110, 0)');
  ctx.fillStyle = wg;
  ctx.fillRect(0, HORIZON, 660, 170);
}

function drawMoonReflection(ctx: CanvasRenderingContext2D) {
  const rnd = mulberry32(404);
  const mx = 972;
  // soft ribbon
  const ribbon = ctx.createLinearGradient(0, HORIZON, 0, 790);
  ribbon.addColorStop(0, 'rgba(255, 240, 206, 0.46)');
  ribbon.addColorStop(0.35, 'rgba(255, 222, 168, 0.2)');
  ribbon.addColorStop(0.75, 'rgba(255, 200, 140, 0.06)');
  ribbon.addColorStop(1, 'rgba(255, 200, 140, 0)');
  ctx.fillStyle = ribbon;
  ctx.beginPath();
  ctx.moveTo(mx - 16, HORIZON);
  ctx.lineTo(mx + 16, HORIZON);
  ctx.quadraticCurveTo(mx + 66, 650, mx + 86, 800);
  ctx.lineTo(mx - 86, 800);
  ctx.quadraticCurveTo(mx - 66, 650, mx - 16, HORIZON);
  ctx.closePath();
  ctx.fill();

  // shimmering strokes
  for (let ly = HORIZON + 5; ly < 780; ly += 8.5) {
    const t = (ly - HORIZON) / 290;
    const rows = 1 + Math.floor(t * 2 + rnd() * 1.6);
    for (let k = 0; k < rows; k++) {
      const cx = mx + (rnd() - 0.5) * (22 + t * 112);
      const w = 6 + rnd() * (18 + t * 78);
      const h = 1.1 + rnd() * (1.1 + t * 2.2);
      const a = (0.42 - t * 0.28) * (0.45 + rnd() * 0.55);
      ctx.fillStyle = `rgba(255, 237, 200, ${a})`;
      ctx.beginPath();
      ctx.ellipse(cx, ly + (rnd() - 0.5) * 4, w, h, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawLakeWaves(ctx: CanvasRenderingContext2D) {
  const rnd = mulberry32(777);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 90; i++) {
    const y = HORIZON + 8 + rnd() * 280;
    const t = (y - HORIZON) / 290;
    const x = rnd() * DEMO_W;
    const w = 20 + rnd() * (50 + t * 120);
    const h = 0.7 + rnd() * (0.8 + t * 1.4);
    const a = (0.025 + rnd() * 0.055) * (0.6 + t * 0.8);
    ctx.fillStyle = i % 4 === 0 ? `rgba(255, 170, 132, ${a * 1.2})` : `rgba(156, 182, 255, ${a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Foreground                                                         */
/* ------------------------------------------------------------------ */

const HILL_LEFT: Pt[] = [
  [-30, 820], [-30, 690], [0, 676], [58, 654], [118, 668], [188, 704], [258, 724], [324, 760],
  [372, 802], [372, 820],
];
const HILL_RIGHT: Pt[] = [
  [900, 820], [930, 778], [986, 744], [1052, 720], [1114, 696], [1180, 674], [1234, 650], [1284, 666],
  [1310, 720], [1310, 820],
];

function drawForegroundHills(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 640, 0, 820);
  g.addColorStop(0, '#0c1128');
  g.addColorStop(0.5, '#070a1c');
  g.addColorStop(1, '#040612');
  poly(ctx, HILL_LEFT, g);
  poly(ctx, HILL_RIGHT, g);

  // faint warm rim on the ridges facing the horizon
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 172, 122, 0.22)';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  const rim = (pts: Pt[], from: number, to: number) => {
    ctx.beginPath();
    pts.slice(from, to).forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  };
  rim(HILL_LEFT, 1, 9);
  rim(HILL_RIGHT, 1, 9);
  ctx.restore();
}

function drawPine(ctx: CanvasRenderingContext2D, x: number, baseY: number, h: number, lean = 0) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.rotate(lean);
  // trunk
  ctx.fillStyle = '#050815';
  ctx.fillRect(-h * 0.025, -h * 0.2, h * 0.05, h * 0.22);
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const topY = -h * (1 - t * 0.64);
    const bottomY = topY + h * (0.34 - t * 0.025);
    const halfW = h * (0.11 + t * 0.17);
    ctx.beginPath();
    ctx.moveTo(0, topY);
    ctx.quadraticCurveTo(-halfW * 0.28, topY + (bottomY - topY) * 0.62, -halfW, bottomY + h * 0.025);
    ctx.quadraticCurveTo(-halfW * 0.45, bottomY - h * 0.015, 0, bottomY);
    ctx.quadraticCurveTo(halfW * 0.45, bottomY - h * 0.015, halfW, bottomY + h * 0.025);
    ctx.quadraticCurveTo(halfW * 0.28, topY + (bottomY - topY) * 0.62, 0, topY);
    ctx.closePath();
    const g = ctx.createLinearGradient(-halfW, 0, halfW, 0);
    g.addColorStop(0, '#0d122b');
    g.addColorStop(0.55, '#070a1b');
    g.addColorStop(1, '#040612');
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();
}

function drawPines(ctx: CanvasRenderingContext2D) {
  drawPine(ctx, 28, 690, 132, -0.03);
  drawPine(ctx, 68, 702, 194, 0.015);
  drawPine(ctx, 130, 720, 152, 0.04);
  drawPine(ctx, 190, 730, 86, 0.04);
  drawPine(ctx, 1132, 724, 96, -0.04);
  drawPine(ctx, 1208, 702, 190, -0.02);
  drawPine(ctx, 1262, 680, 232, 0.025);
}

function drawReeds(ctx: CanvasRenderingContext2D) {
  const rnd = mulberry32(5150);
  const clump = (bx: number, by: number, dir: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const ox = bx + (rnd() - 0.5) * 46;
      const h = 46 + rnd() * 76;
      const bend = dir * (10 + rnd() * 34) * (rnd() > 0.2 ? 1 : -0.4);
      const tx = ox + bend;
      const ty = by - h;
      ctx.strokeStyle = '#050817';
      ctx.lineWidth = 1.4 + rnd() * 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox, by);
      ctx.quadraticCurveTo(ox + bend * 0.2, by - h * 0.55, tx, ty);
      ctx.stroke();
      if (rnd() > 0.62) {
        ctx.save();
        ctx.translate(tx, ty + 6);
        ctx.rotate(Math.atan2(-(ty - by), bend || 1) * -0.35 + bend * 0.006);
        ctx.fillStyle = '#060919';
        ctx.beginPath();
        ctx.ellipse(0, 0, 3, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  };
  clump(296, 782, 0.7, 16);
  clump(346, 806, 0.6, 12);
  clump(894, 786, -0.6, 14);
  clump(940, 800, -0.5, 10);
}

function drawBoat(ctx: CanvasRenderingContext2D) {
  ctx.save();
  // hull
  const hull: Pt[] = [
    [392, 566], [408, 596], [458, 604], [512, 596], [530, 566],
  ];
  ctx.beginPath();
  ctx.moveTo(392, 566);
  ctx.quadraticCurveTo(458, 580, 530, 566);
  ctx.lineTo(512, 596);
  ctx.quadraticCurveTo(458, 606, 408, 596);
  ctx.closePath();
  const hg = ctx.createLinearGradient(0, 566, 0, 604);
  hg.addColorStop(0, '#10152f');
  hg.addColorStop(1, '#040612');
  ctx.fillStyle = hg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 176, 122, 0.4)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(392, 566);
  ctx.quadraticCurveTo(458, 580, 530, 566);
  ctx.stroke();

  // boatman silhouette + pole
  ctx.fillStyle = '#040612';
  ctx.beginPath();
  ctx.ellipse(438, 558, 9, 15, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(440, 540, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#040612';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(446, 550);
  ctx.lineTo(462, 530);
  ctx.stroke();
  // lantern hook
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(462, 530);
  ctx.lineTo(462, 540);
  ctx.stroke();
  // boat wake
  ctx.strokeStyle = 'rgba(180, 200, 255, 0.2)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(458, 610 + i * 7, 54 + i * 26, 5 + i * 2.5, 0, 0.08, Math.PI - 0.08);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Lanterns                                                           */
/* ------------------------------------------------------------------ */

interface LanternDef {
  x: number;
  y: number;
  s: number;
  phase: number;
}

const LANTERNS: LanternDef[] = [
  { x: 240, y: 292, s: 1.05, phase: 0.2 },
  { x: 724, y: 232, s: 0.82, phase: 1.5 },
  { x: 556, y: 388, s: 0.6, phase: 2.7 },
  { x: 1126, y: 338, s: 0.5, phase: 3.6 },
  { x: 104, y: 170, s: 0.46, phase: 4.4 },
  { x: 420, y: 138, s: 0.36, phase: 5.3 },
];

function drawSkyLantern(ctx: CanvasRenderingContext2D, l: LanternDef, frame: number, idx: number) {
  const step = (frame / DEMO_FRAMES) * Math.PI * 2;
  const dx = Math.sin(l.phase + step) * 16 * l.s;
  const dy = Math.cos(l.phase + step) * 7 * l.s;
  const x = l.x + dx;
  const y = l.y + dy;
  const s = l.s;
  const flicker = 0.9 + 0.1 * Math.sin(frame * 1.9 + idx * 2.1);

  // glow
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glowR = 92 * s * flicker;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, glowR);
  glow.addColorStop(0, 'rgba(255, 196, 110, 0.4)');
  glow.addColorStop(0.35, 'rgba(255, 150, 74, 0.16)');
  glow.addColorStop(1, 'rgba(255, 140, 60, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, Math.PI * 2);
  ctx.fill();

  // reflection on the lake
  const refY = HORIZON + 12 + ((y - 120) / 320) * 136;
  for (let j = 0; j < 6; j++) {
    const rw = (15 + j * 5.2) * s * (1 + 0.08 * Math.sin(frame + idx + j));
    const ry = refY + j * 6.5 * s;
    const a = (0.3 - j * 0.042) * s * flicker;
    ctx.fillStyle = `rgba(255, 178, 96, ${Math.max(0, a)})`;
    ctx.beginPath();
    ctx.ellipse(x + Math.sin(idx * 2 + j) * 5 * s, ry, rw, 1.8 * s + j * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // lantern body
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.shadowColor = 'rgba(255, 160, 72, 0.85)';
  ctx.shadowBlur = 22;
  const body = ctx.createLinearGradient(0, -26, 0, 24);
  body.addColorStop(0, '#fff3c9');
  body.addColorStop(0.35, '#ffd27c');
  body.addColorStop(0.72, '#ffaa55');
  body.addColorStop(1, '#f07932');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-7, -25);
  ctx.quadraticCurveTo(0, -29, 7, -25);
  ctx.quadraticCurveTo(15, -8, 14, 8);
  ctx.quadraticCurveTo(12, 22, 6, 25);
  ctx.lineTo(-6, 25);
  ctx.quadraticCurveTo(-12, 22, -14, 8);
  ctx.quadraticCurveTo(-15, -8, -7, -25);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  // inner flame core
  const core = ctx.createRadialGradient(0, 1, 0, 0, 1, 13);
  core.addColorStop(0, 'rgba(255, 255, 238, 0.95)');
  core.addColorStop(0.55, 'rgba(255, 230, 160, 0.4)');
  core.addColorStop(1, 'rgba(255, 190, 100, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.ellipse(0, 2, 9, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // rims and ribs
  ctx.strokeStyle = 'rgba(112, 45, 18, 0.72)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-7, -25);
  ctx.quadraticCurveTo(0, -28.5, 7, -25);
  ctx.stroke();
  ctx.fillStyle = 'rgba(92, 34, 14, 0.85)';
  ctx.beginPath();
  ctx.ellipse(0, 25, 5.5, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150, 72, 28, 0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-10, -10);
  ctx.quadraticCurveTo(-5, 2, -8, 18);
  ctx.moveTo(10, -10);
  ctx.quadraticCurveTo(5, 2, 8, 18);
  ctx.stroke();
  ctx.restore();
}

function drawBoatLantern(ctx: CanvasRenderingContext2D, frame: number) {
  const step = (frame / DEMO_FRAMES) * Math.PI * 2;
  const x = 462 + Math.sin(step + 1) * 1.8;
  const y = 542 + Math.cos(step) * 1.2;
  const flick = 0.92 + 0.08 * Math.sin(frame * 2.4);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 1, x, y, 46 * flick);
  g.addColorStop(0, 'rgba(255, 224, 150, 0.82)');
  g.addColorStop(0.28, 'rgba(255, 170, 84, 0.3)');
  g.addColorStop(1, 'rgba(255, 150, 70, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, 46 * flick, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff5d4';
  ctx.beginPath();
  ctx.arc(x, y, 4.2 * flick, 0, Math.PI * 2);
  ctx.fill();
  // reflection below the boat
  for (let j = 0; j < 5; j++) {
    ctx.fillStyle = `rgba(255, 184, 104, ${0.26 - j * 0.045})`;
    ctx.beginPath();
    ctx.ellipse(x + Math.sin(frame + j) * 3, 602 + j * 6.5, 10 + j * 3.2, 1.6 + j * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLanternsRange(ctx: CanvasRenderingContext2D, frame: number, from: number, to: number) {
  for (let i = from; i < Math.min(to, LANTERNS.length); i++) {
    drawSkyLantern(ctx, LANTERNS[i], frame, i);
  }
}

/* ------------------------------------------------------------------ */
/*  Assembly                                                           */
/* ------------------------------------------------------------------ */

async function blobOf(canvas: HTMLCanvasElement): Promise<Blob> {
  try {
    return await canvasToBlob(canvas, 'image/webp', 0.82);
  } catch {
    return await canvasToBlob(canvas, 'image/png');
  }
}

export async function buildDemoArtwork(): Promise<DemoResult> {
  const W = DEMO_W;
  const H = DEMO_H;

  const paint = (
    name: string,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ): HTMLCanvasElement => {
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d')!;
    draw(ctx);
    return c;
  };

  // Static plates (shared by reference across all animation frames — copy-on-write
  // in the engine keeps them immutable until a frame is edited).
  const nightSky = paint('sky', (ctx) => {
    drawSkyBase(ctx);
    drawMilkyWay(ctx);
    drawMoon(ctx);
  });
  const mountains = paint('mountains', (ctx) => {
    drawFarRidge(ctx);
    drawMidRidge(ctx);
    drawNearRidge(ctx);
    drawMist(ctx);
  });
  const lake = paint('lake', (ctx) => {
    drawLakeBase(ctx);
    drawMoonReflection(ctx);
    drawLakeWaves(ctx);
  });
  const foreground = paint('foreground', (ctx) => {
    drawForegroundHills(ctx);
    drawPines(ctx);
    drawReeds(ctx);
    drawBoat(ctx);
  });

  // Animated plates: twinkling stars, drifting lanterns.
  const starPlates = Array.from({ length: DEMO_FRAMES }, (_, f) =>
    paint(`stars-${f}`, (ctx) => drawStars(ctx, f)),
  );
  const lanternPlates = Array.from({ length: DEMO_FRAMES }, (_, f) =>
    paint(`lanterns-${f}`, (ctx) => {
      drawBoatLantern(ctx, f);
      drawLanternsRange(ctx, f, 0, LANTERNS.length);
    }),
  );

  // First frame is used for timelapse stages.
  const staticLayers: { [key: string]: HTMLCanvasElement } = {
    sky: nightSky,
    mountains,
    lake,
    foreground,
    stars: starPlates[0],
    lanterns: lanternPlates[0],
  };

  // -------- Timelapse: record the painting being built, stage by stage --------
  const stage = makeCanvas(W, H);
  const sctx = stage.getContext('2d')!;
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(0, 0, W, H);
  const timelapse: Blob[] = [await blobOf(stage)];

  const steps: { draw: (ctx: CanvasRenderingContext2D) => void; snapshot: boolean }[] = [
    { draw: drawSkyBase, snapshot: true },
    { draw: drawMilkyWay, snapshot: true },
    { draw: drawMoon, snapshot: true },
    { draw: (ctx) => drawStars(ctx, 0), snapshot: true },
    { draw: drawFarRidge, snapshot: true },
    { draw: (ctx) => snowCap(ctx, [268, 326], [216, 398], [314, 374], 0.42, 'rgba(255, 228, 224, 0.92)'), snapshot: false },
    { draw: (ctx) => snowCap(ctx, [610, 296], [576, 356], [650, 356], 0.44, 'rgba(255, 231, 226, 0.95)'), snapshot: false },
    { draw: (ctx) => snowCap(ctx, [760, 346], [700, 376], [820, 406], 0.28, 'rgba(255, 220, 216, 0.78)'), snapshot: false },
    { draw: (ctx) => snowCap(ctx, [1110, 424], [1050, 450], [1170, 442], 0.27, 'rgba(255, 220, 216, 0.62)'), snapshot: true },
    { draw: drawMidRidge, snapshot: true },
    { draw: drawNearRidge, snapshot: true },
    { draw: drawMist, snapshot: true },
    { draw: drawLakeBase, snapshot: true },
    { draw: drawMoonReflection, snapshot: true },
    { draw: drawLakeWaves, snapshot: true },
    { draw: drawForegroundHills, snapshot: true },
    { draw: drawPines, snapshot: true },
    { draw: drawReeds, snapshot: true },
    { draw: drawBoat, snapshot: true },
    { draw: (ctx) => drawBoatLantern(ctx, 0), snapshot: true },
    { draw: (ctx) => drawLanternsRange(ctx, 0, 0, 2), snapshot: true },
    { draw: (ctx) => drawLanternsRange(ctx, 0, 2, 4), snapshot: true },
    { draw: (ctx) => drawLanternsRange(ctx, 0, 4, LANTERNS.length), snapshot: true },
  ];
  for (const st of steps) {
    st.draw(sctx);
    if (st.snapshot) timelapse.push(await blobOf(stage));
  }

  const mkFrame = (index: number): DemoFrame => {
    const staticMeta = { visible: true, opacity: 1, blendMode: 'source-over' as GlobalCompositeOperation, locked: false, alphaLock: false, clipping: false };
    return {
      name: `Frame ${index + 1}`,
      layers: [
        { name: 'Night Sky', canvas: staticLayers.sky, ...staticMeta },
        { name: 'Mountains', canvas: staticLayers.mountains, ...staticMeta },
        { name: 'Lake & Moonlight', canvas: staticLayers.lake, ...staticMeta },
        { name: 'Twinkling Stars', canvas: starPlates[index], ...staticMeta },
        { name: 'Sky Lanterns', canvas: lanternPlates[index], ...staticMeta },
        { name: 'Foreground', canvas: staticLayers.foreground, ...staticMeta },
      ],
    };
  };

  return {
    title: 'Moonlit Lake',
    width: W,
    height: H,
    fps: 8,
    playMode: 'loop',
    onion: {
      enabled: true,
      count: 1,
      opacity: 0.35,
      showPast: true,
      showFuture: true,
      pastColor: '#ff5d7a',
      futureColor: '#39dcc8',
    },
    frames: Array.from({ length: DEMO_FRAMES }, (_, i) => mkFrame(i)),
    timelapse,
  };
}
