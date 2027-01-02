import { readHistory, writeHistory, addEntry, removeEntry } from './history.js';
import { OPERATORS, STATUS, mergeLots, taiwanToday, termsState, activeOperators, nearestLots, formatDistance, placeQueries, pickPlaces, parseCoordinates, directionsUrl } from './logic.js';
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
let caveat = '';
let placeName = '我的位置';

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

function operatorTag(op) {
  const node = el('span', 'operator', OPERATORS[op].name);
  node.style.setProperty('--op', OPERATORS[op].color);
  return node;
}

const operatorTags = (lot) => [lot.op, ...(lot.mochi ? ['mochi'] : [])].map(operatorTag);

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
  box.append(el('h2', '', lot.name), ...operatorTags(lot), badge(lot));
  if (lot.note) box.append(el('p', '', lot.note));
  if (lot.approx) box.append(el('p', '', '圖釘是大概位置，導航會改用地址'));
  if (lot.mochi) box.append(el('p', 'sub how', '用實體卡過卡，或用已綁卡的車麻吉 App 自動折抵，擇一'));
  else if (lot.status !== 'none') box.append(el('p', 'sub how', OPERATORS[lot.op].how));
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
  const operators = new Set([...document.querySelectorAll('#operatorFilter input:checked')].map((i) => i.value));
  return nearestLots(lots, center, { showAll: $('showAll').checked, minHeight: Number($('height').value), operators });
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
  setStatus(`${summary}（直線距離）${caveat && `。${caveat}`}`);
  map?.setLots(found);
  $('list').replaceChildren(...found.slice(0, MAX_LIST).map((lot) => {
    const li = el('li');
    li.dataset.id = lot.id;
    const button = el('button');
    button.type = 'button';
    button.append(el('span', 'name', lot.name), el('span', 'sub', lot.address));
    const meta = el('span', 'meta', formatDistance(lot.distance));
    meta.append(...operatorTags(lot));
    if (lot.approx) meta.append(el('span', 'sub', '大概位置'));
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
  caveat = options.caveat ?? '';
  map?.setPlace(label === '地圖中心' ? null : center, placeName, NEARBY_M);
  if (!options.keepChoices) $('choices').hidden = true;
  render();
}

const CAVEATS = {
  address: '找不到這個門牌，目前是同一條路的大概位置',
  road: '找不到這個門牌，目前是同一條路的大概位置',
  branch: '找不到完全相同的店名，請確認是不是這家',
};

const storage = () => localStorage;
let history = readHistory(storage);

function saveHistory(list) {
  history = list;
  writeHistory(storage, list);
  renderHistory();
}

function remember(text, place, note = '') {
  saveHistory(addEntry(history, { text: text.trim(), name: place.name, lat: place.lat, lng: place.lng, caveat: note, at: Date.now() }));
}

function renderHistory() {
  const box = $('history');
  box.hidden = !history.length;
  const time = new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  box.querySelector('ul').replaceChildren(...history.map((e) => {
    const li = el('li');
    const again = el('button', 'again');
    again.type = 'button';
    again.append(el('span', 'name', e.text), el('span', 'sub', time.format(e.at)));
    again.addEventListener('click', () => {
      $('place').value = e.text;
      box.open = false;
      setOrigin(e, `「${e.name}」`, { name: e.name, caveat: e.caveat });
      fitNearby();
      saveHistory(addEntry(history, { ...e, at: Date.now() }));
    });
    const remove = el('button', 'remove', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', `刪除紀錄：${e.text}`);
    remove.addEventListener('click', () => saveHistory(removeEntry(history, e.text)));
    li.append(again, remove);
    return li;
  }));
}

function choosePlace(places, chosen, kind, text) {
  remember(text, chosen, chosen.precise ? '' : CAVEATS[kind]);
  setOrigin(chosen, `「${chosen.name}」`, { name: chosen.name, caveat: chosen.precise ? '' : CAVEATS[kind], keepChoices: true });
  fitNearby();
  const others = places.filter((p) => p !== chosen);
  $('choices').hidden = !others.length;
  $('choices').querySelector('ul').replaceChildren(...others.map((p) => {
    const li = el('li');
    const button = el('button', '', p.detail);
    button.type = 'button';
    button.addEventListener('click', () => choosePlace(places, p, kind, text));
    li.append(button);
    return li;
  }));
}

const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function geocode(query) {
  const params = new URLSearchParams({ q: query.q, format: 'jsonv2', countrycodes: 'tw', limit: '8', addressdetails: '1', 'accept-language': 'zh-TW' });
  const request = () => fetch(`${NOMINATIM}?${params}`, { signal: AbortSignal.timeout(10000) });
  const res = await request().catch(async () => { await pause(1500); return request(); });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return pickPlaces(await res.json(), query);
}

async function findPlace(text) {
  const point = parseCoordinates(text);
  if (point) {
    setOrigin(point, '這個位置', { name: '指定位置' });
    remember(text, { ...point, name: '指定位置' });
    return fitNearby();
  }
  if (/^\s*https?:/.test(text)) return setStatus('這個網址讀不到位置。請在 Google 地圖長按地點，複製座標後貼到這裡。', true);
  const queries = placeQueries(text);
  if (!queries.length) return setStatus('請輸入至少兩個字。', true);
  $('placeButton').disabled = true;
  $('choices').hidden = true;
  setStatus('正在搜尋地點…');
  try {
    for (const [i, query] of queries.entries()) {
      if (i) await pause(1100); // Nominatim 規定每秒最多 1 次
      const places = await geocode(query);
      if (places.length) return choosePlace(places, places[0], query.kind, text);
    }
    setStatus('找不到這個地點。可以改用地址或附近地標，或在 Google 地圖長按地點，複製座標貼到這裡。', true);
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
  $('period').textContent = `適用期間：${benefit.validFrom.replaceAll('-', '/')} 到 ${until}`;
  $('thresholds').append(...benefit.thresholds.map((t) => el('li', '', t)));
  $('source').href = benefit.source;
  $('eligibility').href = benefit.eligibility;
  for (const o of activeOperators(benefit, today).filter((x) => !x.mapped)) {
    const li = el('li');
    li.append(link(o.name, o.url));
    if (o.note) li.append(`：${o.note}`);
    $('operators').append(li);
  }
  $('operators').parentElement.hidden = !$('operators').children.length;
}

try {
  const [benefit, taiwan, dodo, mochi, tps] = await Promise.all(['benefit', 'lots', 'dodo', 'mochi', 'tps'].map((f) => getJson(`data/${f}.json`)));
  lots = mergeLots(taiwan.lots, dodo.lots, mochi.lots, tps.lots);
  for (const [id, { name, color }] of Object.entries(OPERATORS)) {
    const label = el('label');
    label.style.setProperty('--op', color);
    const input = el('input');
    input.type = 'checkbox'; input.value = id; input.checked = true;
    label.append(input, name);
    $('operatorFilter').append(label);
  }
  $('operatorFilter').addEventListener('change', render);
  showBenefit(benefit, taiwanToday());
  $('footer').append('場站資料：', link('台灣聯通', taiwan.source), `（${taiwan.updated}，標示未區分銀行）、`, link('嘟嘟房', dodo.source), `（${dodo.updated}，可用銀行含中信）、`, link('24TPS', tps.source), `（${tps.updated}，標示未區分銀行）、`, link('車麻吉', mochi.source), `（${mochi.updated}，標示適用中信）。實際以現場、App 與銀行公告為準。搜尋的文字會送到 OpenStreetMap 查詢；搜尋紀錄只存在你的瀏覽器。非中國信託或停車場業者的官方網站。`);
  $('filters').addEventListener('submit', (e) => e.preventDefault());
  $('height').addEventListener('change', render);
  $('showAll').addEventListener('change', render);
  $('search').addEventListener('click', () => map && setOrigin(map.getCenter(), '地圖中心'));
  $('placeForm').addEventListener('submit', (e) => { e.preventDefault(); findPlace($('place').value); });
  $('locate').addEventListener('click', locate);
  $('fold').addEventListener('click', () => {
    const folded = document.body.classList.toggle('folded');
    $('fold').textContent = folded ? '展開' : '收合';
    $('fold').setAttribute('aria-expanded', String(!folded));
    window.scrollTo(0, 0);
  });
  $('clearHistory').addEventListener('click', () => saveHistory([]));
  renderHistory();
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
