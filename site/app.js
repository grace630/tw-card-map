import { STATUS, taiwanToday, termsState, activeOperators, nearestLots, formatDistance } from './logic.js';

const L = window.L;
const MAX_LIST = 40;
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

const map = L.map('map').setView([25.0478, 121.517], 15); // 預設台北車站
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者',
}).addTo(map);
const pins = L.layerGroup().addTo(map);

let lots = [];
let center = { lat: 25.0478, lng: 121.517 };
let fromUser = false;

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
  box.append(link('用 Google 地圖導航', `https://www.google.com/maps/dir/?api=1&destination=${lot.lat},${lot.lng}`));
  return box;
}

function render() {
  pins.clearLayers();
  $('list').replaceChildren();
  const found = nearestLots(lots, center, { showAll: $('showAll').checked, minHeight: Number($('height').value) });
  setStatus(`${found.length} 個場站，列出離${fromUser ? '你' : '地圖中心'}最近的 ${Math.min(found.length, MAX_LIST)} 個`);
  found.forEach((lot, i) => {
    const pin = L.circleMarker([lot.lat, lot.lng], { radius: 9, color: '#fff', weight: 2, fillColor: STATUS[lot.status].color, fillOpacity: 1 })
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
    button.addEventListener('click', () => { map.setView(pin.getLatLng(), Math.max(map.getZoom(), 16), { animate: false }); pin.openPopup(); });
    li.append(button);
    $('list').append(li);
  });
}

function locate() {
  if (!navigator.geolocation) return setStatus('這個瀏覽器不支援定位，請直接移動地圖。', true);
  setStatus('正在取得位置…');
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    center = { lat: coords.latitude, lng: coords.longitude };
    fromUser = true;
    map.setView(center, 15);
    render();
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
  $('footer').append('場站資料：', link('台灣聯通官網', data.source), `，${data.updated} 更新。「可信用卡折抵」依業者標示，未區分銀行，實際以現場與銀行公告為準。非中國信託或台灣聯通官方網站。`);
  $('filters').addEventListener('submit', (e) => e.preventDefault());
  $('height').addEventListener('change', render);
  $('showAll').addEventListener('change', render);
  $('search').addEventListener('click', () => { center = map.getCenter(); fromUser = false; render(); });
  $('locate').addEventListener('click', locate);
  render();
} catch (err) {
  console.error(err);
  setStatus('停車場資料載入失敗，請重新整理頁面。', true);
}
