// 開網頁當下才連線 Open Waters AIS，取得紅框一帶「目前」的船隻快照後就斷線（不累積資料）
const POSITION_TYPES = new Set(['PositionReport', 'StandardClassBPositionReport', 'ExtendedClassBPositionReport']);
const cleanName = (s) => (s ? String(s).replace(/@+/g, '').trim() || null : null);
const parseTime = (s) => {
  const t = Date.parse(s ?? '');
  return Number.isFinite(t) ? Math.min(t, Date.now()) : Date.now();
};

function bbox(cfg) {
  const lats = cfg.polygon.map((p) => p.lat);
  const lons = cfg.polygon.map((p) => p.lon);
  const m = cfg.subscribeMarginDeg;
  return [Math.min(...lats) - m, Math.min(...lons) - m, Math.max(...lats) + m, Math.max(...lons) + m];
}

function apply(vessels, ev) {
  const mmsi = Number(ev.mmsi);
  if (!mmsi) return;
  const type = ev.msg_type;
  const m = ev.message ?? {};
  const ts = parseTime(ev.time);
  const v = vessels.get(mmsi) ?? { mmsi, name: null, shipType: null, ts: 0, callSign: null, destination: null };
  let name = null;
  let shipType = null;

  if (POSITION_TYPES.has(type)) {
    if (type === 'ExtendedClassBPositionReport') (name = cleanName(m.Name)), (shipType = m.Type || null);
    const { Latitude: lat, Longitude: lon } = m;
    if (lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && ts >= v.ts) {
      Object.assign(v, { ts, lat, lon, sog: m.Sog ?? null, cog: m.Cog ?? null, heading: m.TrueHeading ?? null });
    }
  } else if (type === 'ShipStaticData') {
    name = cleanName(m.Name);
    shipType = m.Type || null;
    v.callSign = cleanName(m.CallSign) ?? v.callSign;
    v.destination = cleanName(m.Destination) ?? v.destination;
  } else if (type === 'StaticDataReport') {
    if (m.ReportA?.Valid) name = cleanName(m.ReportA.Name);
    if (m.ReportB?.Valid) (shipType = m.ReportB.ShipType || null), (v.callSign = cleanName(m.ReportB.CallSign) ?? v.callSign);
  } else return;

  if (name) v.name = name;
  if (shipType) v.shipType = shipType;
  vessels.set(mmsi, v);
}

/**
 * 連線 → 訂閱（snapshot:true 會先送出區域內目前所有船的最新資料）→ 資料停止湧入後斷線。
 * 回傳 { vessels: Map, fetchedAt, connected, error }
 */
export function fetchLiveSnapshot(cfg, { idleMs = 2500, maxMs = 12000 } = {}) {
  return new Promise((resolve) => {
    const vessels = new Map();
    const out = { vessels, fetchedAt: Date.now(), connected: false, error: null, messages: 0 };
    let idleTimer = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(idleTimer);
      clearTimeout(maxTimer);
      try { ws.close(); } catch {}
      out.fetchedAt = Date.now();
      resolve(out);
    };
    const maxTimer = setTimeout(finish, maxMs);
    const ws = new WebSocket(cfg.ais.url, { headers: { 'User-Agent': cfg.ais.userAgent } });
    ws.binaryType = 'arraybuffer';
    ws.addEventListener('open', () => {
      out.connected = true;
      ws.send(JSON.stringify({ type: 'subscribe', bbox: [bbox(cfg)], snapshot: true }));
      idleTimer = setTimeout(finish, idleMs * 2);
    });
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
        if (msg.type === 'error') out.error = String(msg.error);
        if (msg.type !== 'event') return;
        out.messages++;
        apply(vessels, msg);
        clearTimeout(idleTimer);
        idleTimer = setTimeout(finish, idleMs);
      } catch {}
    });
    ws.addEventListener('error', () => { out.error ??= '無法連線 AIS 服務'; });
    ws.addEventListener('close', finish);
  });
}
