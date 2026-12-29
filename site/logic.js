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
