// 純計算邏輯，不碰 DOM，方便測試。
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

export function nearestLots(lots, center, { showAll, minHeight = 0 }) {
  return lots
    .filter((l) => (showAll || l.status === 'ok' || l.status === 'limited') && !(l.height && l.height < minHeight))
    .map((l) => ({ ...l, distance: distanceM(center, l) }))
    .sort((a, b) => a.distance - b.distance);
}

// OpenStreetMap 的台灣門牌不完整，找不到時依序去掉樓層、門牌、巷弄再查。
export function addressQueries(input) {
  const full = input.normalize('NFKC').replace(/臺/g, '台').replace(/\s+/g, ' ').trim();
  const noFloor = full.replace(/(號(?:之\d+)?).*$/, '$1');
  const noNumber = noFloor.replace(/\d+(?:[-之]\d+)?號(?:之\d+)?$/, '');
  const roadOnly = noNumber.replace(/\d+巷.*$/, '');
  return [...new Set([full, noFloor, noNumber, roadOnly].map((q) => q.trim()).filter((q) => q.length > 1))]
    .map((q, i) => ({ q, approximate: i > 0 && q !== noFloor }));
}

export function parsePlaces(results) {
  const seen = new Set();
  return results.map((r) => {
    const parts = r.display_name.split(',').map((s) => s.trim());
    return { name: r.name || parts[0], detail: parts.slice(0, 5).join(', '), lat: Number(r.lat), lng: Number(r.lon) };
  }).filter((p) => {
    const key = `${p.name}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`;
    return Number.isFinite(p.lat) && Number.isFinite(p.lng) && !seen.has(key) && seen.add(key);
  });
}

export const directionsUrl = (lot) => `https://www.google.com/maps/dir/?api=1&destination=${lot.lat},${lot.lng}&travelmode=driving`;

export function circlePolygon(center, radius, steps = 72) {
  const dLat = radius / 111195;
  const dLng = dLat / Math.cos((center.lat * Math.PI) / 180);
  const ring = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((i % steps) / steps) * 2 * Math.PI;
    return [center.lng + dLng * Math.cos(angle), center.lat + dLat * Math.sin(angle)];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
