// 24TPS「信用卡專屬優惠場站」頁（UTF-8），只有名稱與地址，未區分銀行
export function parseTps(raw) {
  return [...raw.matchAll(/<tr align="left"><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)]
    .map(([, name, address]) => ({ name: name.trim(), address: address.normalize('NFKC').replace(/^\d{3}\.?\s*/, '').replace(/\s/g, '') }));
}

export function toTpsLots(stations, coords) {
  const lots = [];
  const missing = [];
  for (const s of stations) {
    const at = coords[s.address];
    if (!at) { missing.push(s); continue; }
    lots.push({ id: `t-${s.name}`, name: `24TPS ${s.name}`, address: s.address, lat: at.lat, lng: at.lng, status: 'ok', ...(at.approx && { approx: true }), ...(at.note && { note: at.note }) });
  }
  return { lots, missing };
}
