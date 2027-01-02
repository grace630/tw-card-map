import { dodoKey } from './mochi.mjs';

const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// 官網是 Big5
export function decodeHtml(bytes) {
  const charset = bytes.toString('latin1').match(/charset="?([\w-]+)/i)?.[1] ?? 'big5';
  return new TextDecoder(charset).decode(bytes);
}

export function decodeMht(raw) {
  const part = raw.split(/\r?\n--[^\r\n]*\r?\n/).find((s) => /^Content-Type: text\/html/im.test(s) && !/^Content-Type: multipart/im.test(s));
  const [head, ...body] = part.split(/\r?\n\r?\n/);
  const html = body.join('\n\n');
  if (/quoted-printable/i.test(head)) {
    const bytes = html.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return decodeHtml(Buffer.from(bytes, 'latin1'));
  }
  return decodeHtml(Buffer.from(html, /base64/i.test(head) ? 'base64' : 'latin1'));
}

// 「信用卡付費一覽表」：站名、地址、電話、備註、可用銀行
export function parseStations(html) {
  return [...html.matchAll(/<tr[^>]*>((?:(?!<tr)[\s\S])*?)<\/tr>/gi)]
    .map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => text(c[1])))
    .filter((c) => c.length === 5 && c[0] !== '站名')
    .map(([name, address, , note, banks]) => ({ name, address, note, ctbc: banks.includes('中國信託') }));
}

const plain = (s) => s.normalize('NFKC').replace(/臺/g, '台').replace(/\s/g, '');
const addressKey = (s) => {
  const m = plain(s).replace(/(\d)段/g, (_, d) => `${'零一二三四五六七八九'[d]}段`).replace(/臨(?=\d)/, '')
    .match(/([^市縣區鄉鎮里村號]*(?:路|街|大道)[^號]*?\d+(?:[-之]\d+)?)號/);
  return m && plain(s).slice(0, 2) + m[1];
};
const OTHER_BRAND = /^(ViVi|城市車旅|詮營|和雲|國雲|千斗|歐特儀|大日)/i;

// 同一個停車場也在車麻吉清單時合併成一筆：座標與 App 折抵資訊取自車麻吉
export function toDodoLots(stations, coords, mochiLots) {
  const byAddress = new Map(mochiLots.map((l) => [addressKey(l.address), l]).filter(([key]) => key));
  const byName = new Map(mochiLots.filter((l) => l.dodo).map((l) => [l.dodo, l]));
  // 高架橋下等沒有門牌的場站，用完整地址比對
  const byFullAddress = new Map(mochiLots.map((l) => [plain(l.address), l]));
  const lots = [];
  const missing = [];
  const merged = [];
  for (const s of stations) {
    if (!s.ctbc || /機車/.test(s.name)) continue;
    const same = byName.get(dodoKey(s.name)) ?? byAddress.get(addressKey(s.address)) ?? byFullAddress.get(plain(s.address));
    const at = same ?? coords[s.address];
    const twin = same && !OTHER_BRAND.test(same.name) ? same : null; // 地址相同但業者不同，只借用座標
    if (!at) { missing.push(s); continue; }
    const lot = { id: `d-${s.name}`, name: `嘟嘟房 ${s.name}`, address: s.address, lat: at.lat, lng: at.lng, status: 'ok' };
    if (!same && at.approx) lot.approx = true;
    if (!same && at.status) lot.status = at.status;
    if (!same && at.note) lot.note = at.note;
    if (twin) {
      merged.push(twin.id);
      lot.twin = twin.id;
      if (twin.status === 'ok') lot.mochi = true;
      if (twin.rate) lot.rate = twin.rate;
    }
    lots.push(lot);
  }
  return { lots, missing, merged };
}
