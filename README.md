# 淡水河外海船隻現況（tamsui-snapshot）

打開網頁的當下，程式才向 Open Waters AIS 取得紅框內「當下」的船隻快照（約 3–10 秒），顯示：標題、資料時間、紅框水域即時船位圖、各類型船隻統計（AIS 正常／中斷／小計／總計）、中國大陸籍船隻明細。不累積歷史資料，按「立即更新」會重新取得。


## 啟動

```powershell
node D:\myaidata\tamsui-snapshot\src\server.js
```

然後開啟 http://localhost:8770 。

## 設定（config.json）

| 欄位 | 用途 |
|---|---|
| `polygon` | 紅框四個角的座標（依 MarineTraffic 截圖估算，可微調） |
| `aisActiveMinutes` | 幾分鐘內有回報算「AIS 正常」（預設 30） |
| `showWithinMinutes` | 超過正常時間但在此時間內算「AIS 中斷」；再久不列入（預設 180） |
| `chinaMids` | 判定中國大陸籍的 MMSI 前三碼 |
| `port` | 網頁埠號 |

## 限制

- MarineTraffic 網站有 Cloudflare 防機器人保護，自動程式連線會被擋（HTTP 403），且其使用條款禁止抓取，所以資料改用 Open Waters AIS，船位圖由程式自行以衛星底圖繪製。船數會比 MarineTraffic 少。要和 MarineTraffic 一樣多，需要購買 MarineTraffic API，或在淡水／八里自架 AIS 接收器。
- 完全沒開 AIS 的船不會出現在任何 AIS 資料中，「AIS 中斷」只表示之前有回報、後來沒有再收到。
