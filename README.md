# tw-card-map

中國信託鼎極卡市區停車優惠的停車場地圖。純靜態網頁，不需要 API key。非官方網站。

## 使用

- 本機執行：`npm start`，開啟 http://localhost:8000
- 測試：`npm test`
- 部署：推送到 `main` 後由 GitHub Actions 發布到 GitHub Pages

## 資料

| 檔案 | 內容 | 更新方式 |
|---|---|---|
| `site/data/benefit.json` | 優惠條件、期限、合作業者 | 依中信官方條款手動更新 |
| `site/data/lots.json` | 台灣聯通汽車臨停場站 | `node scripts/update-lots.mjs`（需要 Playwright） |
| `site/data/mochi.json` | 車麻吉中信適用場站 | `node scripts/update-mochi.mjs` |

場站狀態：`ok` 業者標示可信用卡折抵、`limited` 站名註明限制、`unknown` 未標示、`none` 註明無配合信用卡優惠。

## 地圖

MapLibre GL JS（BSD-3-Clause）搭配 OpenFreeMap 向量底圖，免費、免 key，但公用服務不保證可用性。

## 限制

- 地點搜尋使用 OpenStreetMap Nominatim 公用服務（每秒最多 1 次、不可做輸入中自動完成）。門牌與店名並不完整，找不到時可貼上 Google 地圖座標。
- 目前收錄台灣聯通與車麻吉。嘟嘟房、24TPS 永固便利的場站尚未收錄。
- 台灣聯通的「信用卡折抵」是業者的整體標示，沒有區分銀行。
- 優惠條件為 2026 年版本，2027 年條件確認後需更新 `benefit.json`。
