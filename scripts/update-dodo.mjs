// 更新嘟嘟房場站。官網擋自動連線，請先用瀏覽器開啟下面的網頁並另存成 .mht 或 .html：
//   https://www.dodohome.com.tw/menu09/actparktable.asp
// 再執行：node scripts/update-dodo.mjs 檔案路徑
// 官網沒有座標，座標存在 scripts/dodo-coords.json（地址 → 位置）；新場站要先補座標。
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeHtml, decodeMht, parseStations, toDodoLots } from './dodo.mjs';

const url = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(url(p), 'utf8'));
const bytes = readFileSync(process.argv[2]);
const raw = bytes.toString('latin1');
const stations = parseStations(/^MIME-Version/im.test(raw.slice(0, 2000)) ? decodeMht(raw) : decodeHtml(bytes));
if (stations.length < 300) throw new Error(`只讀到 ${stations.length} 站，資料可能不完整，未更新`);
const { lots, missing, merged } = toDodoLots(stations, json('dodo-coords.json'), json('../site/data/mochi.json').lots);
const updated = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const source = 'https://www.dodohome.com.tw/menu09/actparktable.asp';
writeFileSync(url('../site/data/dodo.json'), `{"updated":"${updated}","source":"${source}","lots":[\n${lots.map((l) => JSON.stringify(l)).join(',\n')}\n]}\n`);
console.log(`官網 ${stations.length} 站，適用中信 ${stations.filter((s) => s.ctbc).length}；收錄 ${lots.length}（約略位置 ${lots.filter((l) => l.approx).length}、與車麻吉合併 ${merged.length}）`);
for (const s of missing) console.log('  沒有座標，未收錄', s.name, s.address);
