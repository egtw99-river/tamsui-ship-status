// AIS 船舶種類代碼（0–99）逐一對應中文名稱，不使用「其他」合併
// 回傳 { label, group, sort }：label 顯示用，group 決定地圖顏色，sort 排序用
(function (root) {
  const HAZ = { 1: '（危險品 A 類）', 2: '（危險品 B 類）', 3: '（危險品 C 類）', 4: '（危險品 D 類）' };

  function shipType(code) {
    const t = Number(code) || 0;
    const d = t % 10;
    const mk = (label, group) => ({ label, group, sort: t });
    if (t === 0) return { label: '未回報種類', group: 'none', sort: 1000 };
    if (t < 20) return mk(`保留代碼 ${t}`, 'none');
    if (t < 30) return mk('地效翼船' + (HAZ[d] ?? ''), 'fast');
    switch (t) {
      case 30: return mk('漁船', 'fishing');
      case 31: return mk('拖船（拖曳作業）', 'tug');
      case 32: return mk('拖船（拖曳長度逾 200 公尺）', 'tug');
      case 33: return mk('疏浚／水下作業船', 'tug');
      case 34: return mk('潛水作業船', 'tug');
      case 35: return mk('軍事船艦', 'tug');
      case 36: return mk('帆船', 'pleasure');
      case 37: return mk('遊艇', 'pleasure');
      case 38: case 39: return mk(`保留代碼 ${t}`, 'none');
      case 50: return mk('引水船', 'tug');
      case 51: return mk('搜救船', 'tug');
      case 52: return mk('拖船（港勤）', 'tug');
      case 53: return mk('港務補給船', 'tug');
      case 54: return mk('防污染船', 'tug');
      case 55: return mk('執法船', 'tug');
      case 56: case 57: return mk(`地方船舶（代碼 ${t}）`, 'tug');
      case 58: return mk('醫療運輸船', 'tug');
      case 59: return mk('非戰鬥公務船', 'tug');
    }
    if (t < 50) return mk('高速船' + (HAZ[d] ?? ''), 'fast');
    if (t < 70) return mk('客船' + (HAZ[d] ?? ''), 'passenger');
    if (t < 80) return mk('貨船' + (HAZ[d] ?? ''), 'cargo');
    if (t < 90) return mk('油輪' + (HAZ[d] ?? ''), 'tanker');
    if (t < 100) return mk(`未細分船種（代碼 ${t}${HAZ[d] ? '・' + HAZ[d].slice(1, -1) : ''}）`, 'none');
    return mk(`無效代碼 ${t}`, 'none');
  }

  const GROUP_COLOR = {
    cargo: '#8cc850', tanker: '#e63c3c', passenger: '#2878f0', fishing: '#f0966e',
    tug: '#3cc8c8', fast: '#fae63c', pleasure: '#e650e6', none: '#c8c8c8', buoy: '#9a9a9a',
  };

  // MMSI 前三碼（MID）→ 船籍
  const MID = {};
  const add = (name, ...ids) => ids.forEach((i) => (MID[i] = name));
  add('中國大陸', 412, 413, 414); add('台灣', 416); add('香港', 477); add('澳門', 453);
  add('日本', 431, 432); add('南韓', 440, 441); add('北韓', 445); add('菲律賓', 548); add('越南', 574);
  add('泰國', 567); add('馬來西亞', 533); add('印尼', 525); add('新加坡', 563, 564, 565, 566);
  add('柬埔寨', 514, 515); add('緬甸', 506); add('印度', 419); add('孟加拉', 405); add('斯里蘭卡', 417);
  add('巴拿馬', 351, 352, 353, 354, 355, 356, 357, 370, 371, 372, 373, 374);
  add('賴比瑞亞', 636, 637); add('馬紹爾群島', 538); add('馬爾他', 215, 229, 248, 249, 256);
  add('賽普勒斯', 209, 210, 212); add('希臘', 237, 239, 240, 241); add('巴哈馬', 308, 309, 311);
  add('美國', 303, 338, 366, 367, 368, 369); add('英國', 232, 233, 234, 235); add('德國', 211, 218);
  add('丹麥', 219, 220); add('挪威', 257, 258, 259); add('荷蘭', 244, 245, 246); add('法國', 226, 227, 228);
  add('義大利', 247); add('俄羅斯', 273); add('澳洲', 503); add('紐西蘭', 512); add('加拿大', 316);
  add('聖文森', 375, 376, 377); add('貝里斯', 312); add('獅子山', 667); add('多哥', 671); add('葛摩', 616);
  add('坦尚尼亞', 674, 677); add('帛琉', 511); add('吐瓦魯', 572); add('萬那杜', 576, 577);
  add('庫克群島', 518); add('紐埃', 542); add('聖克里斯多福', 341); add('安地卡', 304, 305);
  add('巴貝多', 314); add('牙買加', 339); add('蒙古', 457); add('吉里巴斯', 529); add('斐濟', 520);
  add('阿聯', 470, 471); add('沙烏地阿拉伯', 403); add('土耳其', 271); add('葡萄牙', 255, 263);
  add('西班牙', 224, 225); add('比利時', 205); add('瑞典', 265, 266); add('芬蘭', 230);

  function flagOf(mmsi) {
    const s = String(mmsi);
    if (s.length !== 9 || s[0] === '0' || s[0] === '1' || s[0] === '8' || s[0] === '9')
      return { name: '非一般船舶 MMSI', mid: null };
    const mid = Number(s.slice(0, 3));
    return { name: MID[mid] ?? `未知（MID ${mid}）`, mid };
  }

  root.ShipTypes = { shipType, GROUP_COLOR, flagOf };
})(typeof window !== 'undefined' ? window : globalThis);
