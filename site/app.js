import { STATUS, taiwanToday, termsState, activeOperators, nearestLots, formatDistance, addressQueries, parsePlaces, directionsUrl } from './logic.js';

const L = window.L;
const MAX_LIST = 40;
const NEARBY_M = 1000;
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function link(text, href) {
  const a = el('a', '', text);
  a.href = href; a.target = '_blank'; a.rel = 'noopener';
  return a;
}
function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

const map = L.map('map', { zoomControl: false }).setView([25.0478, 121.517], 15); // 預設台北車站
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者',
}).addTo(map);
L.control.zoom({ position: 'bottomright', zoomInTitle: '放大', zoomOutTitle: '縮小' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
const pins = L.markerClusterGroup({
  maxClusterRadius: 44,
  disableClusteringAtZoom: 16,
  showCoverageOnHover: false,
  iconCreateFunction: (c) => L.divIcon({ className: 'cluster', html: `<span>${c.getChildCount()}</span>`, iconSize: [42, 42] }),
}).addTo(map);
const lotIcons = Object.fromEntries(Object.keys(STATUS).map((status) => [status, L.divIcon({
  className: `lot-pin ${status}`, html: '<span>P</span>', iconSize: [32, 32], iconAnchor: [16, 38], popupAnchor: [0, -36],
})]));
const placeIcon = L.divIcon({ className: 'place-pin', html: '<span></span>', iconSize: [22, 22] });
const placePin = L.layerGroup().addTo(map);

let lots = [];
let center = { lat: 25.0478, lng: 121.517 };
let origin = '地圖中心';
let place = null;
let approximate = false;

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

function badge(lot) {
  const node = el('p', 'badge', STATUS[lot.status].label);
  node.style.color = STATUS[lot.status].color;
  return node;
}

function goLink(lot, text) {
  const a = link(text, directionsUrl(lot));
  a.className = 'go';
  a.setAttribute('aria-label', `用 Google 地圖導航到${lot.name}`);
  return a;
}

function popup(lot) {
  const box = el('div', 'popup');
  box.append(el('h2', '', `台灣聯通 ${lot.name}`), badge(lot));
  if (lot.note) box.append(el('p', '', lot.note));
  const info = el('div');
  info.append(el('p', '', lot.address));
  const limits = [lot.height && `限高 ${lot.height} 公尺`, lot.tower && '機械車塔'].filter(Boolean);
  if (limits.length) info.append(el('p', 'sub', limits.join('・')));
  box.append(info);
  if (lot.rate) { const rate = el('div'); rate.append(el('p', 'sub', lot.rate)); box.append(rate); }
  box.append(goLink(lot, '用 Google 地圖導航'));
  return box;
}

function render() {
  pins.clearLayers();
  $('list').replaceChildren();
  const found = nearestLots(lots, center, { showAll: $('showAll').checked, minHeight: Number($('height').value) });
  const nearby = found.filter((l) => l.distance <= NEARBY_M).length;
  const summary = !found.length ? '沒有符合條件的場站'
    : nearby ? `${origin}附近 1 公里內有 ${nearby} 個場站`
      : `${origin}附近 1 公里內沒有場站，最近的在 ${formatDistance(found[0].distance)}外`;
  setStatus(`${summary}（直線距離）${approximate ? '。找不到完整門牌，目前是大概位置' : ''}`);
  found.forEach((lot, i) => {
    const pin = L.marker([lot.lat, lot.lng], { icon: lotIcons[lot.status], title: lot.name, alt: `${lot.name}，${STATUS[lot.status].label}` })
      .bindPopup(() => popup(lot), { minWidth: 220, maxWidth: 260, maxHeight: 240, autoPanPaddingTopLeft: [10, 64] })
      .addTo(pins);
    if (i >= MAX_LIST) return;
    const li = el('li');
    pin.on('popupopen', () => li.classList.add('active')).on('popupclose', () => li.classList.remove('active'));
    const button = el('button');
    button.type = 'button';
    const state = el('span', 'sub', lot.status === 'ok' ? '' : STATUS[lot.status].label);
    state.style.color = STATUS[lot.status].color;
    button.append(el('span', 'name', lot.name), el('span', 'amount', formatDistance(lot.distance)), el('span', 'sub', lot.address), state);
    button.addEventListener('click', () => { map.setView(pin.getLatLng(), Math.max(map.getZoom(), 16), { animate: false }); pins.zoomToShowLayer(pin, () => pin.openPopup()); });
    li.append(button, goLink(lot, '導航'));
    $('list').append(li);
  });
}

function setOrigin(point, label, options = {}) {
  center = { lat: point.lat, lng: point.lng };
  origin = label;
  place = options.place ?? null;
  approximate = options.approximate ?? false;
  placePin.clearLayers();
  if (origin !== '地圖中心') {
    L.circle(center, { radius: NEARBY_M, color: '#1f6feb', weight: 1.5, dashArray: '5 6', fillOpacity: 0.05, interactive: false }).addTo(placePin);
    const name = place?.name ?? '我的位置';
    L.marker(center, { icon: placeIcon, title: name, alt: name, zIndexOffset: 1000 })
      .bindTooltip(name, { permanent: true, direction: 'top', offset: [0, -12] }).addTo(placePin);
  }
  if (!options.keepChoices) $('choices').hidden = true;
  render();
}

function choosePlace(places, chosen, isApproximate) {
  setOrigin(chosen, `「${chosen.name}」`, { place: chosen, approximate: isApproximate, keepChoices: true });
  const found = nearestLots(lots, center, { showAll: $('showAll').checked, minHeight: Number($('height').value) });
  const near = found.filter((l) => l.distance <= NEARBY_M);
  const view = near.length ? near : found.slice(0, 1);
  map.fitBounds(L.latLngBounds([center, ...view]), { padding: [30, 60], maxZoom: 16, animate: false });
  const others = places.filter((p) => p !== chosen);
  $('choices').hidden = !others.length;
  $('choices').querySelector('ul').replaceChildren(...others.map((p) => {
    const li = el('li');
    const button = el('button', '', p.detail);
    button.type = 'button';
    button.addEventListener('click', () => choosePlace(places, p, isApproximate));
    li.append(button);
    return li;
  }));
}

async function geocode(q) {
  const params = new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'tw', limit: '5', 'accept-language': 'zh-TW' });
  const res = await fetch(`${NOMINATIM}?${params}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parsePlaces(await res.json());
}

async function findPlace(text) {
  const queries = addressQueries(text);
  if (!queries.length) return setStatus('請輸入至少兩個字。', true);
  $('placeButton').disabled = true;
  $('choices').hidden = true;
  setStatus('正在搜尋地點…');
  try {
    for (const [i, { q, approximate: isApproximate }] of queries.entries()) {
      if (i) await new Promise((r) => { setTimeout(r, 1100); }); // Nominatim 規定每秒最多 1 次
      const places = await geocode(q);
      if (places.length) return choosePlace(places, places[0], isApproximate);
    }
    setStatus('找不到這個地點。可以加上縣市，或改用附近路名、地標。', true);
  } catch (err) {
    console.error(err);
    setStatus('地點搜尋暫時無法使用，請稍後再試，或直接移動地圖。', true);
  } finally { $('placeButton').disabled = false; }
}

function locate() {
  if (!navigator.geolocation) return setStatus('這個瀏覽器不支援定位，請直接移動地圖。', true);
  setStatus('正在取得位置…');
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    setOrigin({ lat: coords.latitude, lng: coords.longitude }, '你');
    map.setView(center, 15);
  }, () => setStatus('無法取得位置，請允許定位，或移動地圖後按「以此處排序」。', true), { timeout: 10000, maximumAge: 60000 });
}

function showBenefit(benefit, today) {
  const state = termsState(benefit, today);
  const until = benefit.validUntil.replaceAll('-', '/');
  if (state !== 'active') {
    $('terms').textContent = state === 'expired'
      ? `以下條件只到 ${until}，尚未確認新年度內容。停車前請先查看官方條款。`
      : `以下條件到 ${until} 為止，下一年度尚未確認。`;
    $('terms').hidden = false;
  }
  $('thresholds').append(...benefit.thresholds.map((t) => el('li', '', t)));
  $('source').href = benefit.source;
  $('eligibility').href = benefit.eligibility;
  for (const o of activeOperators(benefit, today).filter((x) => !x.mapped)) {
    const li = el('li');
    li.append(link(o.name, o.url));
    if (o.note) li.append(`：${o.note}`);
    $('operators').append(li);
  }
}

try {
  const [benefit, data] = await Promise.all([getJson('data/benefit.json'), getJson('data/lots.json')]);
  lots = data.lots;
  showBenefit(benefit, taiwanToday());
  $('footer').append('場站資料：', link('台灣聯通官網', data.source), `，${data.updated} 更新。「可信用卡折抵」依業者標示，未區分銀行，實際以現場與銀行公告為準。搜尋的文字會送到 OpenStreetMap 查詢。非中國信託或台灣聯通官方網站。`);
  $('filters').addEventListener('submit', (e) => e.preventDefault());
  $('height').addEventListener('change', render);
  $('showAll').addEventListener('change', render);
  $('search').addEventListener('click', () => setOrigin(map.getCenter(), '地圖中心'));
  $('placeForm').addEventListener('submit', (e) => { e.preventDefault(); findPlace($('place').value); });
  $('locate').addEventListener('click', locate);
  render();
} catch (err) {
  console.error(err);
  setStatus('停車場資料載入失敗，請重新整理頁面。', true);
}
