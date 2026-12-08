// 書籤程式本體：由書籤（載入器）在航港局網頁中載入執行。
// 在航港局網頁裡用它自己的資料網址要資料，只把紅框內的船交給統計頁。
// 修改紅框時，docs/index.html 的 CFG.polygon 也要一起改。
(() => {
  const BASE = new URL('.', document.currentScript ? document.currentScript.src : 'https://egtw99-river.github.io/tamsui-ship-status/').href;
  const O = new URL(BASE).origin;
  const win0 = window.__tamsuiWin;

  if (location.hostname !== 'mpbais.motcmpb.gov.tw') {
    if (win0 && !win0.closed) win0.close();
    alert('請先開啟交通部航港局「臺灣海域船舶動態資訊系統」，等地圖載入後再點這個書籤。');
    location.href = 'https://mpbais.motcmpb.gov.tw/aismpb/';
    return;
  }

  const P = [[25.24822, 121.37909], [25.19395, 121.41228], [25.16248, 121.34931], [25.21669, 121.31603]];
  const inP = (y, x) => {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [a, b] = P[i], [d, e] = P[j];
      if (a > y !== d > y && x < ((e - b) * (y - a)) / (d - a) + b) c = !c;
    }
    return c;
  };
  const K = ['MMSI', 'ShipName', 'Call_Sign', 'IMO_Number', 'Ship_and_Cargo_Type', 'Latitude', 'Longitude', 'SOG', 'COG', 'Record_Time'];
  const get = async () => {
    const r = await fetch('/aismpb/tools/geojsonais.ashx', { cache: 'no-store' });
    const j = await r.json();
    const a = j.features || [];
    return {
      type: 'tamsui-mpb-data', at: Date.now(), total: a.length, keys: K,
      rows: a.map((f) => f.properties).filter((p) => inP(+p.Latitude, +p.Longitude)).map((p) => K.map((k) => p[k])),
    };
  };

  // 統計頁按「立即更新」或每 60 秒自動更新時，會向這個分頁要資料
  if (!window.__tamsuiHooked) {
    window.__tamsuiHooked = true;
    addEventListener('message', async (ev) => {
      if (ev.origin !== O || !ev.data || ev.data.type !== 'tamsui-request') return;
      let m;
      try { m = await get(); } catch (er) { m = { type: 'tamsui-mpb-data', error: '航港局資料讀取失敗：' + er }; }
      ev.source.postMessage(m, O);
    });
  }

  (async () => {
    let m;
    try { m = await get(); } catch (er) {
      if (win0 && !win0.closed) win0.close();
      alert('航港局資料讀取失敗：' + er);
      return;
    }
    const u = BASE + '#d=' + encodeURIComponent(JSON.stringify(m));
    if (win0 && !win0.closed) win0.location.href = u;
    else location.href = u;
  })();
})();
