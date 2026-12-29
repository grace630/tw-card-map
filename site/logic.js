// 純計算邏輯，不碰 DOM，方便測試。
export const TYPES = { rebate: '刷卡回饋', discount: '店家折扣', redeem: '點數折抵' };

const POI_AMENITIES = new Set(['cafe', 'fast_food', 'restaurant', 'fuel', 'cinema', 'pharmacy']);

export function taiwanToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function isActive(offer, today) {
  return (!offer.start || offer.start <= today) && (!offer.end || offer.end >= today);
}

export function estimate(offer, spend) {
  if (spend < (offer.minSpend || 0)) return 0;
  const raw = Math.floor((spend * offer.percent) / 100);
  return offer.cap == null ? raw : Math.min(raw, offer.cap);
}

// 依品牌整理出可用優惠。點數折抵是花掉自己的點數，不算省錢，所以排在回饋和折扣之後。
export function offersForBrand(data, brandId, { cards, types, spend, today }) {
  return data.offers
    .filter((o) => o.brands.includes(brandId) && cards.has(o.card) && types.has(o.type) && isActive(o, today))
    .map((o) => ({ ...o, amount: estimate(o, spend), eligible: spend >= (o.minSpend || 0) }))
    .sort(compareOffers);
}

export function compareOffers(a, b) {
  return b.eligible - a.eligible
    || (a.type === 'redeem') - (b.type === 'redeem')
    || b.amount - a.amount;
}

export function rankStores(stores, data, options) {
  return stores
    .map((s) => ({ ...s, offers: offersForBrand(data, s.brand.id, options) }))
    .filter((s) => s.offers.length)
    .sort((a, b) => compareOffers(a.offers[0], b.offers[0]) || a.distance - b.distance);
}

export function matchBrand(tags, brands) {
  const names = [tags.brand, tags.name, tags['name:zh'], tags['brand:en'], tags['name:en']]
    .filter(Boolean).map((n) => n.toLowerCase());
  return brands.find((b) => b.match.some((m) => names.some((n) => n.startsWith(m.toLowerCase()))));
}

export function distanceM(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

export function overpassQuery(brands, center, radius) {
  const names = brands.flatMap((b) => b.match).map((m) => m.replace(/[.*+?^${}()|[\]\\"]/g, '.')).join('|');
  const area = `(around:${radius},${center.lat.toFixed(5)},${center.lng.toFixed(5)})`;
  return `[out:json][timeout:20];(nwr["brand"~"^(${names})",i]${area};nwr["name"~"^(${names})",i]${area};);out center tags 500;`;
}

export function parseStores(json, brands, center) {
  const stores = [];
  for (const el of json.elements || []) {
    const tags = el.tags || {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null || !(tags.shop || POI_AMENITIES.has(tags.amenity))) continue;
    const brand = matchBrand(tags, brands);
    if (!brand) continue;
    const name = tags.branch && !(tags.name || '').includes(tags.branch) ? `${tags.name || brand.name} ${tags.branch}` : tags.name || brand.name;
    stores.push({ id: `${el.type}/${el.id}`, brand, name, lat, lng, distance: distanceM(center, { lat, lng }) });
  }
  return stores;
}
