export function findParkings(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node.parkings)) return node.parkings;
  for (const value of Object.values(node)) {
    const found = findParkings(value);
    if (found) return found;
  }
  return null;
}

// status：ok 標示可折抵、limited 有特殊限制、unknown 未標示、none 明確不適用
export function toLot(p) {
  // is_car 和 is_temp 常漏填，不能單獨當依據；只排除純月租與只停機車的場站
  if (p.title.includes('純月租') || (!Number(p.is_car) && Number(p.is_moto))) return null;
  const notes = [...p.title.matchAll(/[(（]([^)）]*)[)）]/g)].map((m) => m[1]);
  const cardNotes = notes.filter((n) => n.includes('信用卡') || n.includes('休場'));
  let status = (p.payment_method || '').includes('信用卡折抵') ? 'ok' : 'unknown';
  if (cardNotes.some((n) => /^無配合信用卡/.test(n))) status = 'none';
  else if (cardNotes.some((n) => /折抵\d+元|僅快速通/.test(n))) status = 'limited';
  const lot = {
    id: Number(p.id),
    name: p.title.replace(/[(（][^)）]*[)）]/g, '').trim(),
    county: p.county,
    address: (p.address || '').replace(/<br *\/?>/g, '；').trim(),
    lat: Number(p.latitude),
    lng: Number(p.longitude),
    status,
  };
  if (cardNotes.length) lot.note = cardNotes.join('；');
  if (p.temp_description) lot.rate = p.temp_description.trim();
  if (Number(p.max_height) > 0) lot.height = Number(p.max_height);
  if (Number(p.is_tower)) lot.tower = true;
  return lot;
}
