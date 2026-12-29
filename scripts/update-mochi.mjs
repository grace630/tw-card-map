// 更新車麻吉場站：node scripts/update-mochi.mjs [pois.json collections.json list.md]
// 在需要代理的環境請加上 NODE_USE_ENV_PROXY=1
import { readFileSync, writeFileSync } from 'node:fs';
import { parseList, toMochiLots } from './mochi.mjs';

const LIST = 'https://help.carmochi.com/cityparking/available';
const SOURCES = [
  'https://user-api.mochipay.xyz/v1/pois?cooperation_states=in_cooperated,coming_soon&store_types=Parkinglot',
  'https://api.autopass.xyz/v3/poi_collections',
  `${LIST}.md`,
];
const files = process.argv.slice(2);
const texts = await Promise.all(SOURCES.map(async (url, i) => {
  if (files[i]) return readFileSync(files[i], 'utf8');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}));
const { lots, unmatched, invalid } = toMochiLots(JSON.parse(texts[0]).data.parkinglots, JSON.parse(texts[1]).data, parseList(texts[2]));
if (lots.length < 300) throw new Error(`只有 ${lots.length} 站，資料可能不完整，未更新`);
lots.sort((a, b) => (a.id < b.id ? -1 : 1));
const updated = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
writeFileSync(new URL('../site/data/mochi.json', import.meta.url), `{"updated":"${updated}","source":"${LIST}","lots":[\n${lots.map((l) => JSON.stringify(l)).join(',\n')}\n]}\n`);
const count = Object.entries(Object.groupBy(lots, (l) => l.status)).map(([k, v]) => `${k} ${v.length}`);
console.log(`${lots.length} 站：${count.join('、')}；清單中 ${unmatched.length} 站找不到座標`);
if (invalid.length) console.log('  座標無效，未收錄：', invalid.join('、'));
for (const u of unmatched) console.log('  未收錄', u.name, u.address, u.ctbc);
