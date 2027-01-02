const CTBC = 'parkinglot_promo_ctbc';
const nfkc = (s) => (s || '').normalize('NFKC').replace(/臺/g, '台');
const nameKey = (s) => nfkc(s).replace(/\(原.*?\)/g, '').replace(/[\s\-~()。,、_]|停車場|地下|站$/g, '');
const addressKey = (s) => {
  const a = nfkc(s).replace(/^\d{3,6}/, '').replace(/^..[縣市]/, '').replace(/\s|[^區鄉鎮市]{1,3}里(?=.+[路街])/g, '');
  return (a.match(/.*?\d+(?:[-之]\d+)?號/)?.[0] ?? a).replace('之', '-');
};
const cell = (s) => s.replace(/<[^>]+>/g, '').replace(/\\(.)/g, '$1').trim();

// 說明頁清單：HTML 表格與 Markdown 表格混用
export function parseList(markdown) {
  const rows = [];
  for (const section of markdown.split(/^### /m).slice(1)) {
    const area = section.split('\n', 1)[0].trim();
    const cells = [
      ...[...section.matchAll(/<tr>(.*?)<\/tr>/gs)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/gs)].map((c) => cell(c[1]))),
      ...section.split('\n').filter((l) => l.startsWith('|') && !/^\|[\s:|-]+\|$/.test(l)).map((l) => l.trim().slice(1, -1).split('|').map(cell)),
    ];
    let column = -1;
    for (const row of cells) {
      if (row[0] === '場站') column = row.indexOf('中信');
      else if (column > 0) rows.push({ area, name: row[0], address: row[1], ctbc: row[column] === '✅' });
    }
  }
  return rows;
}

// 說明頁寫「嘟嘟房石潭站停車場」，嘟嘟房官網寫「石潭站」
export const dodoKey = (s) => nfkc(s).replace(/\(.*?\)|嘟嘟房|(?<!地下)停車場|[\s-]/g, '').replace(/地下停車場$|[站段]$/, '');

export function toMochiLots(parkinglots, collections, list) {
  const tag = collections.find((c) => c.id_description === CTBC)?.id;
  if (!tag) throw new Error('找不到中國信託標籤');
  const group = (key) => Map.groupBy(parkinglots, key);
  const byName = group((p) => nameKey(p.name));
  const byAddress = group((p) => addressKey(p.detail.address));
  const listed = new Map();
  const dodoNames = new Map();
  const unmatched = [];
  for (const row of list) {
    const near = (p) => row.area.includes(p.detail.city.slice(0, 2));
    let found = (byName.get(nameKey(row.name)) ?? []).filter(near);
    if (!found.length) found = (byAddress.get(addressKey(row.address)) ?? []).filter(near);
    if (!found.length) unmatched.push(row);
    for (const p of found) {
      listed.set(p.id, [...(listed.get(p.id) ?? []), row.ctbc]);
      if (row.name.startsWith('嘟嘟房')) dodoNames.set(p.id, dodoKey(row.name));
    }
  }
  const lots = [];
  const invalid = [];
  for (const p of parkinglots) {
    if (p.cooperation_state !== 'in_cooperated') continue;
    const tagged = p.collection_ids.includes(tag);
    const marks = listed.get(p.id) ?? [];
    if (!(p.lat > 21.5 && p.lat < 26.5 && p.lng > 118 && p.lng < 122.5)) { invalid.push(p.name); continue; }
    if (!tagged && !marks.length) continue; // 沒有任何中信標示的據點不收錄
    const agrees = tagged ? marks.length > 0 && marks.every(Boolean) : false;
    const refused = !tagged && marks.every((m) => !m);
    const lot = {
      id: `m-${p.id.slice(0, 8)}`,
      name: p.name.replace(/(?<!地下)停車場$/, '').trim() || p.name,
      county: p.detail.city,
      address: nfkc(p.detail.address).startsWith(p.detail.city.slice(0, 2)) ? p.detail.address : p.detail.city + p.detail.address,
      lat: p.lat, lng: p.lng,
      status: agrees ? 'ok' : refused ? 'none' : 'unknown',
    };
    if (lot.status === 'unknown') lot.note = '車麻吉的地圖與說明頁標示不一致，請以 App 地圖上的「免」字為準';
    if (lot.status === 'ok' && /詮營/.test(p.name)) { lot.status = 'limited'; lot.note = '詮營不在中信 2027 年合作業者名單，但車麻吉仍標示適用，請以 App 地圖上的「免」字為準'; }
    const { price, charge_mode: mode } = p.current_price ?? {};
    const unit = { per_hour: '小時', per_use: '次' }[mode];
    if (Number(price) > 0 && unit) lot.rate = `參考費率 ${Number(price)} 元/${unit}`;
    if (dodoNames.has(p.id)) lot.dodo = dodoNames.get(p.id);
    lots.push(lot);
  }
  return { lots, unmatched, invalid };
}
