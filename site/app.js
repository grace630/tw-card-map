import { STATUS, taiwanToday, termsState, activeOperators, nearestLots, formatDistance, addressQueries, parsePlaces, directionsUrl } from './logic.js';
import { createMap } from './map.js';

const MAX_LIST = 30;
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

let map = null; // 底圖載入失敗時維持 null，清單和導航仍可使用
let lots = [];
let center = { lat: 25.0478, lng: 121.517 };
let origin = '地圖中心';
let approximate = false;
let placeName = '我的位置';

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
  if (lot.rate) { const rate = el('div', 'rate'); rate.append(el('p', 'sub', lot.rate)); box.append(rate); }
  box.append(goLink(lot, '用 Google 地圖導航'));
  return box;
}

function visibleLots() {
  return nearestLots(lots, center, { showAll: $('showAll').checked, minHeight: Number($('height').value) });
}

function fitNearby() {
  const found = visibleLots();
  const near = found.filter((l) => l.distance <= NEARBY_M);
  map?.fit([center, ...(near.length ? near : found.slice(0, 1))]);
}

function render() {
  const found = visibleLots();
  const nearby = found.filter((l) => l.distance <= NEARBY_M).length;
  const summary = !found.length ? '沒有符合條件的場站'
    : nearby ? `${origin}附近 1 公里內有 ${nearby} 個場站`
      : `${origin}附近 1 公里內沒有場站，最近的在 ${formatDistance(found[0].distance)}外`;
  setStatus(`${summary}（直線距離）${approximate ? '。找不到完整門牌，目前是大概位置' : ''}`);
  map?.setLots(found);
  $('list').replaceChildren(...found.slice(0, MAX_LIST).map((lot) => {
    const li = el('li');
    li.dataset.id = lot.id;
    const button = el('button');
    button.type = 'button';
    button.append(el('span', 'name', lot.name), el('span', 'sub', lot.address));
    const meta = el('span', 'meta', formatDistance(lot.distance));
    if (lot.height) meta.append(el('span', 'sub', `限高 ${lot.height} 公尺`));
    if (lot.status !== 'ok') {
      const tag = el('span', 'tag', STATUS[lot.status].label);
      tag.style.color = STATUS[lot.status].color;
      meta.append(tag);
    }
    button.append(meta);
    button.addEventListener('click', () => map?.focus(lot));
    li.append(button, goLink(lot, '導航'));
    return li;
  }));
}

function markActive(id) {
  document.body.classList.toggle('popup-open', id != null);
  for (const li of $('list').children) li.classList.toggle('active', id != null && li.dataset.id === String(id));
}

function setOrigin(point, label, options = {}) {
  center = { lat: point.lat, lng: point.lng };
  origin = label;
  placeName = options.name ?? '我的位置';
  approximate = options.approximate ?? false;
  map?.setPlace(label === '地圖中心' ? null : center, placeName, NEARBY_M);
  if (!options.keepChoices) $('choices').hidden = true;
  render();
}

function choosePlace(places, chosen, isApproximate) {
  setOrigin(chosen, `「${chosen.name}」`, { name: chosen.name, approximate: isApproximate, keepChoices: true });
  fitNearby();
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
    fitNearby();
  }, () => setStatus('無法取得位置，請允許定位，或移動地圖後按「搜尋這一帶」。', true), { timeout: 10000, maximumAge: 60000 });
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
  $('search').addEventListener('click', () => map && setOrigin(map.getCenter(), '地圖中心'));
  $('placeForm').addEventListener('submit', (e) => { e.preventDefault(); findPlace($('place').value); });
  $('locate').addEventListener('click', locate);
  render();
  try {
    map = await createMap($('map'), center, { popupFor: popup, onPopup: markActive });
    $('map').classList.add('ready');
    if (origin === '地圖中心') map.setLots(visibleLots());
    else { map.setPlace(center, placeName, NEARBY_M); map.setLots(visibleLots()); fitNearby(); }
  } catch (err) {
    console.error(err);
    $('mapError').hidden = false;
  }
} catch (err) {
  console.error(err);
  setStatus('停車場資料載入失敗，請重新整理頁面。', true);
}
