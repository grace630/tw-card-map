// 從台灣聯通官網公開頁面取得場站清單，整理成 site/data/lots.json。
// 用法：node scripts/update-lots.mjs [已存檔的原始 JSON]（不給檔案時需要 Playwright）
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { toLot, findParkings } from './lots.mjs';

const SOURCE = 'https://www.taiwan-parking.com.tw/#/parking-lots';

async function capture() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const result = new Promise((resolve, reject) => {
      setTimeout(() => reject(new Error('30 秒內沒有收到場站清單')), 30000).unref();
      page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
        const text = String(payload);
        if (!text.includes('"parkings"')) return;
        const list = findParkings(JSON.parse(text));
        if (list?.length > 100) resolve(list);
      }));
    });
    await Promise.all([page.goto(SOURCE, { waitUntil: 'domcontentloaded' }), result]);
    return await result;
  } finally { await browser.close(); }
}

const file = process.argv[2];
const raw = file ? findParkings(JSON.parse(readFileSync(file, 'utf8'))) : await capture();
const lots = raw.map(toLot).filter(Boolean).sort((a, b) => a.id - b.id);
if (lots.length < 100) throw new Error(`只有 ${lots.length} 站，資料可能不完整，未更新`);
const updated = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
writeFileSync(new URL('../site/data/lots.json', import.meta.url),
  `{"updated":"${updated}","source":"${SOURCE}","lots":[\n${lots.map((l) => JSON.stringify(l)).join(',\n')}\n]}\n`);
const count = Object.groupBy(lots, (l) => l.status);
console.log(`${lots.length} 站`, Object.fromEntries(Object.entries(count).map(([k, v]) => [k, v.length])));
