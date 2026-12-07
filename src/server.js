// 淡水河外海船隻現況：開網頁即顯示統計表、中國大陸籍船隻、即時船位圖
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { fetchLiveSnapshot } from './ais.js';
import { renderSnapshot } from './map.js';
import { shipCategory, CATEGORY_ORDER } from './shiptypes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const log = (...a) => console.log(`[${fmtTime(Date.now())}]`, ...a);

function fmtTime(ts) {
  const d = new Date(ts + (cfg.timezoneOffsetHours ?? 8) * 3600e3);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function inPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.lat > p.lat !== b.lat > p.lat && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon)
      inside = !inside;
  }
  return inside;
}

fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });

// 同一份快照供表格與圖片共用；20 秒內重複開網頁不重新連線
let live = { at: 0, pending: null, data: null };
async function getLive() {
  if (live.data && Date.now() - live.at < 20e3) return live.data;
  live.pending ??= fetchLiveSnapshot(cfg).then((d) => {
    live = { at: Date.now(), pending: null, data: d };
    log(`即時快照：收到 ${d.messages} 則訊息、${d.vessels.size} 艘${d.error ? '，錯誤：' + d.error : ''}`);
    return d;
  });
  return live.pending;
}

async function buildReport() {
  const snapLive = await getLive();
  const now = snapLive.fetchedAt;
  const all = [...snapLive.vessels.values()];
  const activeMs = cfg.aisActiveMinutes * 60e3;
  const showMs = cfg.showWithinMinutes * 60e3;
  const ships = [];
  for (const v of all) {
    if (v.lat == null || now - v.ts > showMs || !inPolygon(v, cfg.polygon)) continue;
    const mid = String(v.mmsi).slice(0, 3);
    ships.push({
      ...v,
      category: shipCategory(v.shipType),
      isChina: cfg.chinaMids.includes(mid) && String(v.mmsi).length === 9,
      active: now - v.ts <= activeMs,
      minutesAgo: Math.round((now - v.ts) / 60e3),
      lastSeen: fmtTime(v.ts),
    });
  }

  const byType = {};
  for (const s of ships) {
    const r = (byType[s.category] ??= { category: s.category, active: 0, lost: 0, total: 0 });
    s.active ? r.active++ : r.lost++;
    r.total++;
  }
  const types = CATEGORY_ORDER.filter((c) => byType[c]).map((c) => byType[c]);
  const china = ships
    .filter((s) => s.isChina)
    .sort((a, b) => a.minutesAgo - b.minutesAgo)
    .map((s) => ({
      name: s.name, mmsi: s.mmsi, callSign: s.callSign ?? null, category: s.category, shipType: s.shipType,
      active: s.active, lastSeen: s.lastSeen, minutesAgo: s.minutesAgo,
      lat: s.lat, lon: s.lon, sog: s.sog, cog: s.cog, destination: s.destination ?? null,
    }));

  return {
    title: cfg.title,
    generatedAt: fmtTime(now),
    polygon: cfg.polygon,
    rules: { aisActiveMinutes: cfg.aisActiveMinutes, showWithinMinutes: cfg.showWithinMinutes },
    source: { name: 'Open Waters AIS', connected: snapLive.connected, error: snapLive.error },
    totals: {
      total: ships.length,
      active: ships.filter((s) => s.active).length,
      lost: ships.filter((s) => !s.active).length,
      china: china.length,
    },
    types,
    china,
    ships: ships.map((s) => ({
      mmsi: s.mmsi, name: s.name, category: s.category, isChina: s.isChina, active: s.active,
      lat: s.lat, lon: s.lon, sog: s.sog, cog: s.cog, lastSeen: s.lastSeen,
    })),
    _render: ships,
  };
}

async function getSnapshot() {
  const r = await buildReport();
  const png = await renderSnapshot(cfg, r._render, { timeText: r.generatedAt });
  fs.writeFileSync(path.join(ROOT, 'data', 'snapshot-latest.png'), png);
  return png;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(ROOT, 'public', 'index.html')));
    }
    if (url.pathname === '/api/report') {
      const { _render, ...r } = await buildReport();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(r));
    }
    if (url.pathname === '/snapshot.png') {
      const png = await getSnapshot();
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      return res.end(png);
    }
    res.writeHead(404).end('not found');
  } catch (e) {
    log('錯誤：', e?.stack ?? e);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(String(e?.message ?? e));
  }
});

server.listen(cfg.port, () => log(`網頁已啟動：http://localhost:${cfg.port}`));

