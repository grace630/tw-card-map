// 純計算邏輯，不碰 DOM，方便測試。
export const OPERATORS = {
  taiwan: { name: '台灣聯通', color: '#00697a', how: '出場時用實體卡在繳費機過卡' },
  dodo: { name: '嘟嘟房', color: '#b0286a', how: '出場時用實體卡在繳費機過卡' },
  tps: { name: '24TPS', color: '#2563b8', how: '出場時用實體卡在繳費機過卡' },
  mochi: { name: '車麻吉', color: '#6d3fb0', how: '先在車麻吉 App 綁車牌和中信卡，開啟自動折抵；離場直接開到閘門，不要先操作繳費機' },
};

export const STATUS = {
  ok: { label: '可信用卡折抵', color: '#00697a' },
  limited: { label: '折抵有限制', color: '#b25b00' },
  unknown: { label: '未標示，請先確認', color: '#6b7a80' },
  none: { label: '不適用', color: '#a32113' },
};

export function taiwanToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function termsState(benefit, today) {
  if (today > benefit.validUntil) return 'expired';
  return today.slice(0, 7) === benefit.validUntil.slice(0, 7) ? 'ending' : 'active';
}

export const activeOperators = (benefit, today) => benefit.operators.filter((o) => !o.until || o.until >= today);

export function distanceM(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

export const formatDistance = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} 公尺` : `${(m / 1000).toFixed(1)} 公里`);

export function nearestLots(lots, center, { showAll, minHeight = 0, operators }) {
  return lots
    .filter((l) => (!operators || operators.has(l.op) || (l.mochi && operators.has('mochi'))) && (showAll || l.status === 'ok' || l.status === 'limited') && !(l.height && l.height < minHeight))
    .map((l) => ({ ...l, distance: distanceM(center, l) }))
    .sort((a, b) => a.distance - b.distance);
}

const normalize = (s) => s.normalize('NFKC').replace(/臺/g, '台').replace(/[\s,，、]+/g, ' ').trim();
const inTaiwan = (p) => p.lat > 21.5 && p.lat < 26.5 && p.lng > 118 && p.lng < 122.5;

// 支援「25.03, 121.56」與 Google 地圖的完整網址
export function parseCoordinates(input) {
  const text = input.normalize('NFKC').trim();
  const m = /^https?:/.test(text)
    ? text.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || text.match(/[?&](?:q|query|destination)=(-?\d+\.\d+)(?:,|%2C)\+?(-?\d+\.\d+)/i)
    : text.match(/^\(?(-?\d+\.\d+)[,\s]+(-?\d+\.\d+)\)?$/);
  const p = m && { lat: Number(m[1]), lng: Number(m[2]) };
  return p && inTaiwan(p) ? p : null;
}

export function parseAddress(input) {
  const m = normalize(input).replace(/ /g, '')
    .match(/^(?:\d{3,6})?(?:台灣)?([^縣市\d]{2}[縣市])?([^區\d]{1,3}[區鄉鎮市])?(?:[^\d路街里]{1,3}[里村](?=[^路街]+(?:路|街|大道)))?(?:\d+鄰)?(.*?(?:路|街|大道|巷|弄)(?:[一二三四五六七八九十\d]+段)?(?:\d+巷)?(?:\d+弄)?)(\d+(?:[-之]\d+)?)號/);
  if (!m) return null;
  const road = m[3].replace(/(\d)段/, (_, d) => `${'零一二三四五六七八九'[d]}段`);
  return { county: m[1], district: m[2], road, number: m[4].replace('之', '-') };
}

// 依序嘗試的查詢。Nominatim 找台灣門牌時，號碼要放在路名前面。
export function placeQueries(input) {
  const text = normalize(input);
  if (text.length < 2) return [];
  const address = parseAddress(text);
  if (address) {
    const { county, district, road, number } = address;
    const area = [district, county].filter(Boolean);
    const main = road.replace(/\d+巷.*$/, '');
    return [
      { kind: 'address', q: [`${number} ${road}`, ...area].join(', '), road, number },
      { kind: 'road', q: [road, ...area].join(', '), road },
      ...(main !== road ? [{ kind: 'road', q: [main, ...area].join(', '), road: main }] : []),
    ];
  }
  const queries = [{ kind: 'exact', q: text }];
  const isBranch = /[^商書飯酒]店$/.test(text);
  const base = isBranch ? text.slice(0, -1) : text;
  if (!isBranch && !/[路街道區站]$/.test(text)) queries.push({ kind: 'exact', q: `${text}店` });
  const parts = base.split(' ');
  const [brand, hint] = parts.length > 1 ? [parts.slice(0, -1).join(' '), parts.at(-1)] : [base.slice(0, -2), base.slice(-2)];
  if (brand.length > 1 && (isBranch || parts.length > 1 || base.length >= 5)) {
    queries.push({ kind: 'branch', q: `${brand} ${hint}`, hint }, { kind: 'branch', q: brand, hint });
  }
  return queries.filter((x, i) => queries.findIndex((y) => y.q === x.q) === i);
}

// 把搜尋結果整理成地點，並剔除路名不符的結果。precise 為 false 代表只找到大概位置。
export function pickPlaces(results, query) {
  const seen = new Set();
  const places = [];
  for (const r of results) {
    const a = r.address || {};
    const road = normalize(a.road || '');
    const number = (a.house_number || '').replace('之', '-').replace('號', '');
    if (query.road && road !== query.road) continue;
    const p = { lat: Number(r.lat), lng: Number(r.lon) };
    if (!inTaiwan(p)) continue;
    const area = [a.city || a.county || a.state, a.suburb || a.city_district || a.town || a.village].filter(Boolean).map(normalize).join('');
    const street = road + (number && road ? `${number}號` : '');
    const precise = query.kind === 'exact' || (query.kind === 'address' && number === query.number);
    const name = query.road ? (precise ? street : road) : r.name || street || area;
    const detail = query.road ? area + (precise ? street : road) : `${name}（${area}${street}）`;
    const key = precise || !query.road ? detail : `${area}${road}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push({ ...p, name, detail, precise });
  }
  const score = (p) => (p.precise ? 2 : 0) + (query.hint && p.detail.includes(`${query.hint}區`) ? 1 : 0);
  return places.sort((x, y) => score(y) - score(x));
}

// 只知道大概位置時，把名稱和地址交給 Google 地圖找
export const directionsUrl = (lot) => `https://www.google.com/maps/dir/?api=1&destination=${lot.approx ? encodeURIComponent(`${lot.name}停車場 ${lot.address.replace(/[(（].*$/, '')}`) : `${lot.lat},${lot.lng}`}&travelmode=driving`;

// 嘟嘟房和車麻吉是同一個停車場時，只留嘟嘟房那筆
export function mergeLots(taiwan, dodo, mochi, tps = []) {
  const twins = new Set(dodo.map((l) => l.twin).filter(Boolean));
  return [
    ...taiwan.map((l) => ({ ...l, op: 'taiwan' })),
    ...dodo.map((l) => ({ ...l, op: 'dodo' })),
    ...tps.map((l) => ({ ...l, op: 'tps' })),
    ...mochi.filter((l) => !twins.has(l.id)).map((l) => ({ ...l, op: 'mochi' })),
  ];
}

export function circlePolygon(center, radius, steps = 72) {
  const dLat = radius / 111195;
  const dLng = dLat / Math.cos((center.lat * Math.PI) / 180);
  const ring = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((i % steps) / steps) * 2 * Math.PI;
    return [center.lng + dLng * Math.cos(angle), center.lat + dLat * Math.sin(angle)];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
