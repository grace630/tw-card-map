import { TYPES, taiwanToday, rankStores, overpassQuery, parseStores } from './logic.js';

const L = window.L;
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const STORAGE_KEY = 'tw-card-map:cards';
const MAX_LIST = 60;
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const map = L.map('map').setView([25.0478, 121.517], 15); // 預設台北車站
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者',
}).addTo(map);
const pins = L.layerGroup().addTo(map);

let data;
let stores = null;
let origin = null;
let pending = null;

function savedCards() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { return null; }
}
function saveCards(ids) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ids)); } catch { /* 無痕模式等情況，不儲存也能用 */ }
}

function chips(container, items, checked) {
  for (const { value, label } of items) {
    const wrap = el('label');
    const input = el('input');
    input.type = 'checkbox';
    input.value = value;
    input.checked = checked(value);
    wrap.append(input, el('span', '', label));
    container.append(wrap);
  }
}
const selected = (id) => new Set([...$(id).querySelectorAll('input:checked')].map((i) => i.value));

function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

const cardName = (id) => { const c = data.cards.find((x) => x.id === id); return `${c.bank} ${c.name}`; };
const amountText = (o) => !o.eligible ? `滿 ${o.minSpend} 元適用` : `${o.type === 'redeem' ? '可折抵' : '約省'} ${o.amount} 元`;

function popup(store) {
  const box = el('div', 'popup');
  box.append(el('h2', '', store.name));
  for (const o of store.offers) {
    const item = el('div');
    item.append(el('p', 'name', cardName(o.card)), el('p', 'amount', amountText(o)));
    const terms = [`${TYPES[o.type]} ${o.percent}%`];
    if (o.cap != null) terms.push(`上限 ${o.cap} 元`);
    if (o.minSpend) terms.push(`最低消費 ${o.minSpend} 元`);
    if (o.registration) terms.push('需登錄');
    if (o.end) terms.push(`至 ${o.end}`);
    item.append(el('p', 'sub', terms.join('・')));
    if (o.note) item.append(el('p', 'sub', o.note));
    if (/^https:\/\//.test(o.source || '')) {
      const a = el('a', '', '優惠來源'); a.href = o.source; a.target = '_blank'; a.rel = 'noopener'; item.append(a);
    }
    box.append(item);
  }
  const nav = el('a', '', '用 Google 地圖開啟');
  nav.href = `https://www.google.com/maps/search/?api=1&query=${store.lat},${store.lng}`;
  nav.target = '_blank'; nav.rel = 'noopener';
  box.append(nav);
  return box;
}

function render() {
  pins.clearLayers();
  $('list').replaceChildren();
  if (!stores) return;
  const cards = selected('cards');
  const types = selected('types');
  if (!cards.size || !types.size) return setStatus('請至少選一張卡和一種優惠類型。');
  const spend = Math.max(0, Number($('spend').value) || 0);
  const ranked = rankStores(stores, data, { cards, types, spend, today: taiwanToday() });
  if (!ranked.length) return setStatus('這個範圍沒有符合條件的店家，可以放大範圍或移動地圖再搜尋。');
  setStatus(`找到 ${ranked.length} 家${ranked.length > MAX_LIST ? `，列出前 ${MAX_LIST} 家` : ''}，依優惠金額排序`);

  ranked.slice(0, MAX_LIST).forEach((store) => {
    const best = store.offers[0];
    const color = !best.eligible ? '#7a898e' : best.type === 'redeem' ? '#b25b00' : '#00697a';
    const li = el('li');
    const pin = L.circleMarker([store.lat, store.lng], { radius: 9, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 })
      .bindPopup(() => popup(store), { maxWidth: 260, maxHeight: 240, autoPanPaddingTopLeft: [10, 64] })
      .on('popupopen', () => li.classList.add('active'))
      .on('popupclose', () => li.classList.remove('active'))
      .addTo(pins);
    const button = el('button');
    button.type = 'button';
    button.append(
      el('span', 'name', store.name), el('span', 'amount', amountText(best)),
      el('span', 'sub', `${cardName(best.card)}・${TYPES[best.type]}`), el('span', 'sub', `${Math.round(store.distance)} 公尺`),
    );
    button.addEventListener('click', () => { map.setView(pin.getLatLng(), Math.max(map.getZoom(), 16), { animate: false }); pin.openPopup(); });
    li.append(button);
    $('list').append(li);
  });
}

async function search(center = map.getCenter()) {
  pending?.abort();
  const request = pending = new AbortController();
  const timer = setTimeout(() => request.abort(), 25000);
  origin = { lat: center.lat, lng: center.lng };
  stores = null;
  render();
  setStatus('正在搜尋附近店家…');
  $('search').disabled = true;
  try {
    const res = await fetch(OVERPASS, {
      method: 'POST',
      body: new URLSearchParams({ data: overpassQuery(data.brands, origin, Number($('radius').value)) }),
      signal: request.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    // Overpass 逾時會回 200，但在 remark 說明錯誤
    if (json.remark && !json.elements?.length) throw new Error(json.remark);
    if (request !== pending) return;
    stores = parseStores(json, data.brands, origin);
    render();
  } catch (err) {
    if (request !== pending) return;
    console.error(err);
    setStatus('店家資料暫時讀不到，請稍後按「搜尋此區域」再試。', true);
  } finally {
    clearTimeout(timer);
    if (request === pending) $('search').disabled = false;
  }
}

function locate() {
  if (!navigator.geolocation) return setStatus('這個瀏覽器不支援定位，請直接移動地圖。', true);
  setStatus('正在取得位置…');
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    const here = { lat: coords.latitude, lng: coords.longitude };
    map.setView(here, 16);
    search(here);
  }, () => setStatus('無法取得位置，請允許定位，或移動地圖後按「搜尋此區域」。', true), { timeout: 10000, maximumAge: 60000 });
}

try {
  const res = await fetch('data/offers.json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  data = await res.json();
  $('sample').hidden = !data.isSample;
  const saved = savedCards();
  chips($('cards'), data.cards.map((c) => ({ value: c.id, label: `${c.bank} ${c.name}` })), (id) => !Array.isArray(saved) || saved.includes(id));
  chips($('types'), Object.entries(TYPES).map(([value, label]) => ({ value, label })), () => true);
  $('filters').addEventListener('submit', (e) => e.preventDefault());
  $('cards').addEventListener('change', () => { saveCards([...selected('cards')]); render(); });
  $('types').addEventListener('change', render);
  $('spend').addEventListener('input', render);
  $('radius').addEventListener('change', () => search(origin || undefined));
  $('search').addEventListener('click', () => search());
  $('locate').addEventListener('click', locate);
  search();
} catch (err) {
  console.error(err);
  setStatus('優惠資料載入失敗，請重新整理頁面。', true);
}
