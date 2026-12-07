// 產生「指定區域當下的即時船位圖」：衛星底圖 + 紅框 + 船隻（PNG）
import { Jimp, loadFont } from 'jimp';
import { SANS_16_WHITE, SANS_8_WHITE } from 'jimp/fonts';
import { CATEGORY_COLOR } from './shiptypes.js';

const TILE = 256;
const tileCache = new Map();

function project(lat, lon, z) {
  const s = TILE * 2 ** z;
  const sin = Math.sin((lat * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
}

function blendPx(img, x, y, [r, g, b, a = 255]) {
  x = Math.round(x);
  y = Math.round(y);
  const { width, height, data } = img.bitmap;
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const i = (y * width + x) * 4;
  const al = a / 255;
  data[i] = data[i] * (1 - al) + r * al;
  data[i + 1] = data[i + 1] * (1 - al) + g * al;
  data[i + 2] = data[i + 2] * (1 - al) + b * al;
  data[i + 3] = 255;
}
function fillCircle(img, cx, cy, rad, color) {
  for (let y = -rad; y <= rad; y++)
    for (let x = -rad; x <= rad; x++) if (x * x + y * y <= rad * rad) blendPx(img, cx + x, cy + y, color);
}
function ring(img, cx, cy, rad, w, color) {
  for (let y = -rad; y <= rad; y++)
    for (let x = -rad; x <= rad; x++) {
      const d = Math.hypot(x, y);
      if (d <= rad && d > rad - w) blendPx(img, cx + x, cy + y, color);
    }
}
function drawLine(img, x0, y0, x1, y1, width, color) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5));
  const r = width / 2;
  const seen = new Set();
  for (let s = 0; s <= steps; s++) {
    const cx = x0 + ((x1 - x0) * s) / steps;
    const cy = y0 + ((y1 - y0) * s) / steps;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const k = x * 100003 + y;
        if (seen.has(k) || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
        seen.add(k);
        blendPx(img, x, y, color);
      }
  }
}
// 船型三角形（指向航向）
function fillTriangle(img, pts, color) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
      let inside = false;
      for (let i = 0, j = 2; i < 3; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) blendPx(img, x, y, color);
    }
}
function fillRect(img, x, y, w, h, color) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) blendPx(img, x + i, y + j, color);
}

async function getTile(url, ua) {
  if (tileCache.has(url)) return tileCache.get(url);
  const res = await fetch(url, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const t = await Jimp.read(Buffer.from(await res.arrayBuffer()));
  tileCache.set(url, t);
  return t;
}

/** ships: [{ lat, lon, cog, heading, category, isChina, active, name }] */
export async function renderSnapshot(cfg, ships, { width = 900, height = 760, timeText = '' } = {}) {
  const poly = cfg.polygon;
  let z = 15;
  for (; z > 9; z--) {
    const px = poly.map((p) => project(p.lat, p.lon, z));
    const w = Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x));
    const h = Math.max(...px.map((p) => p.y)) - Math.min(...px.map((p) => p.y));
    if (w <= width - 80 && h <= height - 120) break;
  }
  const px = poly.map((p) => project(p.lat, p.lon, z));
  const cx = (Math.max(...px.map((p) => p.x)) + Math.min(...px.map((p) => p.x))) / 2;
  const cy = (Math.max(...px.map((p) => p.y)) + Math.min(...px.map((p) => p.y))) / 2 - 15;
  const ox = cx - width / 2;
  const oy = cy - height / 2;
  const P = (p) => {
    const q = project(p.lat, p.lon, z);
    return [q.x - ox, q.y - oy];
  };

  const img = new Jimp({ width, height, color: 0x0b1a2eff });
  const jobs = [];
  for (let tx = Math.floor(ox / TILE); tx <= Math.floor((ox + width) / TILE); tx++)
    for (let ty = Math.floor(oy / TILE); ty <= Math.floor((oy + height) / TILE); ty++) {
      const url = cfg.mapTiles.url.replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
      jobs.push(getTile(url, cfg.ais.userAgent).then((t) => ({ t, tx, ty })));
    }
  let tilesOk = false;
  for (const r of await Promise.allSettled(jobs)) {
    if (r.status !== 'fulfilled') continue;
    img.composite(r.value.t, Math.round(r.value.tx * TILE - ox), Math.round(r.value.ty * TILE - oy));
    tilesOk = true;
  }
  // 讓底圖暗一點，船比較明顯
  fillRect(img, 0, 0, width, height, [0, 10, 30, 70]);

  // 紅框
  const corners = poly.map(P);
  for (let i = 0; i < corners.length; i++) {
    const [a, b] = [corners[i], corners[(i + 1) % corners.length]];
    drawLine(img, a[0], a[1], b[0], b[1], 3, [255, 30, 30, 255]);
  }

  // 船：AIS 中斷的畫成灰色空心圓；中國大陸籍加白框紅色
  const order = [...ships].sort((a, b) => (a.isChina ? 1 : 0) - (b.isChina ? 1 : 0));
  for (const s of order) {
    const [x, y] = P(s);
    if (!s.active) {
      ring(img, x, y, 6, 2, [170, 170, 170, 230]);
      continue;
    }
    const color = s.isChina ? [255, 20, 20, 255] : CATEGORY_COLOR[s.category] ?? [200, 200, 200];
    const dir = s.heading != null && s.heading < 360 ? s.heading : s.cog != null && s.cog < 360 && s.sog > 0.5 ? s.cog : null;
    const size = s.isChina ? 11 : 8;
    if (dir == null) {
      fillCircle(img, x, y, Math.round(size * 0.6) + 2, [0, 0, 0, 160]);
      fillCircle(img, x, y, Math.round(size * 0.6), color);
    } else {
      const r = (dir * Math.PI) / 180;
      const pt = (ang, len) => [x + Math.sin(r + ang) * len, y - Math.cos(r + ang) * len];
      const tri = [pt(0, size * 1.4), pt(2.5, size), pt(-2.5, size)];
      fillTriangle(img, tri.map(([a, b]) => [a + 1, b + 1]), [0, 0, 0, 160]);
      fillTriangle(img, tri, color);
    }
    if (s.isChina) ring(img, x, y, 16, 2, [255, 255, 255, 255]);
  }

  try {
    const f16 = await loadFont(SANS_16_WHITE);
    const f8 = await loadFont(SANS_8_WHITE);
    fillRect(img, 0, 0, width, 28, [0, 0, 0, 170]);
    img.print({ font: f16, x: 10, y: 5, text: `Tamsui River offshore - live AIS  ${timeText} (UTC+8)` });
    for (const s of ships.filter((s) => s.isChina)) {
      const [x, y] = P(s);
      const label = (s.name || `MMSI ${s.mmsi}`).replace(/[^\x20-\x7e]/g, '');
      fillRect(img, x + 18, y - 9, label.length * 9 + 8, 20, [180, 0, 0, 200]);
      img.print({ font: f16, x: x + 22, y: y - 8, text: label });
    }
    fillRect(img, width - 100, height - 16, 100, 16, [0, 0, 0, 140]);
    img.print({ font: f8, x: width - 94, y: height - 13, text: tilesOk ? cfg.mapTiles.attribution : 'Basemap unavailable' });
  } catch {}

  return img.getBuffer('image/png');
}
