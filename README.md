# tw-card-map

在地圖上看附近的店，該用哪張信用卡。純靜態網頁，不需要 API key。

> 目前卡片與優惠都是虛構範例，請勿作為消費依據。

## 使用

- 本機執行：`npm start`，開啟 http://localhost:8000
- 測試：`npm test`（也會檢查優惠資料格式）
- 部署：Settings → Pages → Source 選 **GitHub Actions**，之後推送到 `main` 會自動發布

## 更新優惠

只需要改 `site/data/offers.json`。

| 欄位 | 說明 |
|---|---|
| `type` | `rebate` 刷卡回饋、`discount` 店家折扣、`redeem` 點數折抵 |
| `percent` | 回饋、折扣或可折抵的百分比（打 9 折填 10） |
| `cap` | 金額上限（元），沒有填 `null` |
| `minSpend` | 最低消費（元） |
| `start` / `end` | `YYYY-MM-DD`，含當天，不限填 `null` |
| `registration` | 是否需登錄 |
| `source` | 優惠來源網址 |

換成真實優惠後，把 `isSample` 改成 `false`，測試會要求每筆都有來源。

## 限制

- 店家位置由瀏覽器直接向 OpenStreetMap 的 Overpass 公用服務查詢，可能有缺漏或暫時無法使用。
- 以品牌判斷優惠，無法得知個別分店（百貨專櫃、加盟店）是否適用。
- 金額是單筆估算，不計算每月累計上限或多項優惠疊加。
- 持卡選擇只存在瀏覽器，不需要也不應輸入卡號。
