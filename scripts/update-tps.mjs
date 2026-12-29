// 更新 24TPS 場站。請先用瀏覽器開啟下面的網頁並另存，再執行：node scripts/update-tps.mjs 檔案路徑
//   http://www.24tps.com.tw/OtherServiceADV/CreditCardParkList.aspx
// 官網沒有座標，座標存在 scripts/tps-coords.json（地址 → 位置）。
import { readFileSync, writeFileSync } from 'node:fs';
import { parseTps, toTpsLots } from './tps.mjs';

const url = (p) => new URL(p, import.meta.url);
const stations = parseTps(readFileSync(process.argv[2], 'utf8'));
if (stations.length < 15) throw new Error(`只讀到 ${stations.length} 站，資料可能不完整，未更新`);
const { lots, missing } = toTpsLots(stations, JSON.parse(readFileSync(url('tps-coords.json'), 'utf8')));
const updated = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const source = 'http://www.24tps.com.tw/OtherServiceADV/CreditCardParkList.aspx';
writeFileSync(url('../site/data/tps.json'), `{"updated":"${updated}","source":"${source}","lots":[\n${lots.map((l) => JSON.stringify(l)).join(',\n')}\n]}\n`);
console.log(`官網 ${stations.length} 站；收錄 ${lots.length}（約略位置 ${lots.filter((l) => l.approx).length}）`);
for (const s of missing) console.log('  沒有座標，未收錄', s.name, s.address);
