import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STATUS, taiwanToday, termsState, activeOperators, mergeLots, nearestLots, formatDistance, parseAddress, placeQueries, pickPlaces, parseCoordinates, directionsUrl, circlePolygon, distanceM } from '../site/logic.js';
import { toLot } from '../scripts/lots.mjs';
import { decodeHtml, decodeMht, parseStations, toDodoLots } from '../scripts/dodo.mjs';
import { parseTps, toTpsLots } from '../scripts/tps.mjs';
import { readHistory, writeHistory, addEntry, removeEntry } from '../site/history.js';
import { parseList, toMochiLots } from '../scripts/mochi.mjs';

const json = (f) => JSON.parse(readFileSync(new URL(`../site/data/${f}`, import.meta.url)));
const lots = [...json('lots.json').lots, ...json('dodo.json').lots, ...json('tps.json').lots, ...json('mochi.json').lots];
const benefit = json('benefit.json');

test('場站資料完整', () => {
  assert.ok(lots.length > 100);
  assert.equal(new Set(lots.map((l) => l.id)).size, lots.length);
  for (const l of lots) {
    assert.ok(l.name && l.address && l.status in STATUS, JSON.stringify(l));
    assert.ok(l.lat > 21.5 && l.lat < 26.5 && l.lng > 118 && l.lng < 122.5, `${l.name}: 座標錯誤`);
    if (/^無配合信用卡/.test(l.note || '')) assert.equal(l.status, 'none', l.name);
  }
});

test('分類規則', () => {
  const lot = (title, payment_method = '信用卡,信用卡折抵', extra) => toLot({ id: 1, title, payment_method, is_car: 1, is_temp: 1, latitude: '25', longitude: '121', ...extra });
  assert.equal(lot('甲場').status, 'ok');
  assert.equal(lot('甲場', '現金').status, 'unknown');
  assert.equal(lot('甲場', null).status, 'unknown');
  assert.equal(lot('甲場(不支援線上繳費)(無配合信用卡優惠)').status, 'none');
  assert.equal(lot('甲場(卸貨車無配合信用卡優惠)').status, 'ok');
  assert.equal(lot('甲場(信用卡每小時折抵20元)').status, 'limited');
  assert.equal(lot('甲場(僅快速通提供信用卡免費停車）', '現金').status, 'limited');
  assert.equal(lot('甲場(不支援線上繳費)').name, '甲場');
  assert.equal(lot('甲場', '', { is_car: 0, is_moto: 1 }), null);
  assert.equal(lot('甲場(純月租場)'), null);
  assert.equal(lot('甲場', undefined, { is_car: 0, is_temp: 0 }).status, 'ok');
});

test('條款期限與業者終止日', () => {
  assert.equal(termsState(benefit, '2027-01-02'), 'active');
  assert.equal(termsState(benefit, '2027-12-31'), 'ending');
  assert.equal(termsState(benefit, '2028-01-01'), 'expired');
  assert.deepEqual(benefit.operators.map((o) => o.name), ['台灣聯通', '中興嘟嘟房', '24TPS 永固便利', '車麻吉 Autopass']);
  const sample = { operators: [{ name: '甲' }, { name: '乙', until: '2026-12-31' }] };
  assert.equal(activeOperators(sample, '2026-12-31').length, 2);
  assert.equal(activeOperators(sample, '2027-01-01').length, 1);
  assert.equal(taiwanToday(new Date('2026-12-31T16:00:00Z')), '2027-01-01');
});

test('依距離排序，預設隱藏不適用，並可依車高篩選', () => {
  const at = (id, lat, status, height) => ({ id, lat, lng: 121, status, height });
  const data = [at(1, 25.02, 'ok', 1.55), at(2, 25.01, 'none'), at(3, 25.03, 'limited'), at(4, 25.005, 'unknown')];
  const ids = (o) => nearestLots(data, { lat: 25, lng: 121 }, o).map((l) => l.id);
  assert.deepEqual(ids({ showAll: false }), [1, 3]);
  assert.deepEqual(ids({ showAll: true }), [4, 2, 1, 3]);
  assert.deepEqual(ids({ showAll: false, minHeight: 1.8 }), [3]);
  assert.equal(formatDistance(444), '440 公尺');
  assert.equal(formatDistance(1530), '1.5 公里');
});

test('拆解台灣地址', () => {
  const show = (t) => { const a = parseAddress(t); return a && [a.county, a.district, a.road, a.number].map((x) => x ?? '').join('|'); };
  assert.equal(show('臺北市信義區市府路４５號１樓'), '台北市|信義區|市府路|45');
  assert.equal(show('台北市中山區市民大道三段8號'), '台北市|中山區|市民大道三段|8');
  assert.equal(show('桃園市平鎮區中豐路10號'), '桃園市|平鎮區|中豐路|10');
  assert.equal(show('新竹縣竹北市光明六路10號'), '新竹縣|竹北市|光明六路|10');
  assert.equal(show('110台北市信義區信義路5段7號'), '台北市|信義區|信義路五段|7');
  assert.equal(show('台中市西區五權三街10巷5弄3之2號'), '台中市|西區|五權三街10巷5弄|3-2');
  assert.equal(show('242新北市新莊區榮和里新莊路218號'), '新北市|新莊區|新莊路|218');
  assert.equal(show('台北市信義區西村里8鄰市府路45號'), '台北市|信義區|市府路|45');
  assert.equal(show('台中市大里區大里路1號'), '台中市|大里區|大里路|1');
  assert.equal(show('新北市八里區中山路二段1號'), '新北市|八里區|中山路二段|1');
  assert.equal(show('市府路45號'), '||市府路|45');
  assert.equal(show('鼎泰豐信義店'), null);
});

test('查詢順序', () => {
  const q = (t) => placeQueries(t).map((x) => x.q);
  assert.deepEqual(q('台北市信義區市府路45號'), ['45 市府路, 信義區, 台北市', '市府路, 信義區, 台北市']);
  assert.deepEqual(q('鼎泰豐信義店'), ['鼎泰豐信義店', '鼎泰豐 信義', '鼎泰豐']);
  assert.deepEqual(q('誠品生活松菸'), ['誠品生活松菸', '誠品生活松菸店', '誠品生活 松菸', '誠品生活']);
  assert.deepEqual(q('鼎泰豐'), ['鼎泰豐', '鼎泰豐店']);
  assert.deepEqual(q(' '), []);
});

test('剔除路名不符的結果，精確門牌優先', () => {
  const r = (road, house_number, suburb = '信義區', name = '') => ({ name, lat: '25.03', lon: '121.56', address: { road, house_number, suburb, city: '臺北市' } });
  const [query] = placeQueries('台北市信義區市府路45號');
  assert.deepEqual(pickPlaces([r('基隆路一段', '45')], query), []);
  const found = pickPlaces([r('市府路'), r('市府路', '45', '信義區', '甲店'), r('市府路', '45', '信義區', '乙店')], query);
  assert.deepEqual(found.map((p) => [p.detail, p.precise]), [['台北市信義區市府路45號', true], ['台北市信義區市府路', false]]);
  const branch = { kind: 'branch', q: '鼎泰豐 信義', hint: '信義' };
  assert.match(pickPlaces([r('信義路二段', '194', '大安區', '鼎泰豐'), r('松高路', '19', '信義區', '鼎泰豐')], branch)[0].detail, /信義區松高路19號/);
});

test('座標與 Google 地圖網址', () => {
  assert.deepEqual(parseCoordinates('25.0336, 121.5648'), { lat: 25.0336, lng: 121.5648 });
  assert.deepEqual(parseCoordinates('https://www.google.com/maps/place/x/@25.1,121.1,17z/data=!3d25.2!4d121.2'), { lat: 25.2, lng: 121.2 });
  assert.equal(parseCoordinates('https://maps.app.goo.gl/abc'), null);
  assert.equal(parseCoordinates('35.68, 139.76'), null);
  assert.equal(parseCoordinates('台北101'), null);
  assert.equal(directionsUrl({ lat: 25, lng: 121 }), 'https://www.google.com/maps/dir/?api=1&destination=25,121&travelmode=driving');
});

test('範圍圈半徑正確且封閉', () => {
  const c = { lat: 25, lng: 121.5 };
  const [ring] = circlePolygon(c, 1000).geometry.coordinates;
  assert.deepEqual(ring[0], ring.at(-1));
  for (const [lng, lat] of ring) assert.ok(Math.abs(distanceM(c, { lat, lng }) - 1000) < 5);
});

test('車麻吉：兩份標示一致才算可折抵', () => {
  const md = `### 台北市\n\n| 場站 | 地址 | 上海 | 中信 |\n| -- | -- | -- | -- |\n| 甲停車場 | 信義區市府路1號 | ❌ | ✅ |\n| 乙停車場 | 信義區市府路2號 | ✅ | ❌ |\n\n### 基隆市\n\n<table><tbody><tr><th>場站</th><th>地址</th><th>中信</th></tr><tr><td>丙</td><td>仁愛區仁二路3號</td><td align="center">✅</td></tr></tbody></table>`;
  const list = parseList(md);
  assert.deepEqual(list.map((r) => [r.name, r.ctbc]), [['甲停車場', true], ['乙停車場', false], ['丙', true]]);
  const poi = (id, name, city, address, tagged, lat = 25) => ({ id: `${id}-------`, name, cooperation_state: 'in_cooperated', lat, lng: 121.5, detail: { city, address }, collection_ids: tagged ? ['t'] : [] });
  const { lots: out, unmatched, invalid } = toMochiLots([
    poi('1', '甲停車場', '台北市', '台北市信義區市府路1號', true), poi('2', '乙停車場', '台北市', '信義區市府路2號', false),
    poi('3', '別名', '基隆市', '基隆市仁愛區仁二路3號', false), poi('4', '無標示', '台北市', 'x', false), poi('5', '壞座標', '台北市', 'y', true, 0),
  ], [{ id: 't', id_description: 'parkinglot_promo_ctbc' }], list);
  assert.deepEqual(out.map((l) => [l.name, l.status]), [['甲', 'ok'], ['乙', 'none'], ['別名', 'unknown']]);
  assert.equal(out[1].address, '台北市信義區市府路2號');
  assert.deepEqual([unmatched.length, invalid], [0, ['壞座標']]);
});

test('嘟嘟房：解析官網表格並與車麻吉合併', () => {
  const row = (...c) => `<tr>${c.map((x) => `<td>${x}</td>`).join('')}</tr>`;
  const html = `<table>${row('站名', '地址', '電話', '備註', '可用銀行')}${row('甲站', '台北市信義區市府路1段1號B1', '', '', '台新,<br>中國信託')}${row('乙站', '台北市信義區市府路2號', '', '', '無')}${row('丙站', '台北市中正區南昌路二段2巷空地', '', '', '中國信託')}${row('丁(機車)站', '台北市信義區市府路3號', '', '', '中國信託')}${row('戊站', '台北市信義區市府路5號旁', '', '', '中國信託')}</table>`;
  const mht = `MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="x"\r\n\r\n--x\r\nContent-Type: text/html\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n<meta charset=3D"big5">=A4=A4=\r\n=B0=EA\r\n--x--\r\n`;
  assert.match(decodeMht(mht), /中國/);
  assert.match(decodeHtml(Buffer.from('<meta charset="utf-8">中國')), /中國/);
  const mochi = [
    { id: 'm-1', name: '市府', address: '臺北市信義區市府路一段1號', lat: 25.03, lng: 121.56, status: 'ok' },
    { id: 'm-2', name: 'ViVi PARK 市府', address: '台北市信義區市府路5號', lat: 25.04, lng: 121.56, status: 'ok' },
    { id: 'm-3', name: '無門牌', address: '台南市東區某路口', lat: 23, lng: 120.2, status: 'ok' },
  ];
  const { lots: out, missing } = toDodoLots(parseStations(html), {}, mochi);
  assert.deepEqual(out.map((l) => [l.name, l.lat, l.twin]), [['嘟嘟房 甲站', 25.03, 'm-1'], ['嘟嘟房 戊站', 25.04, undefined]]);
  assert.deepEqual(missing.map((s) => s.name), ['丙站']);
  const merged = mergeLots([], out, mochi);
  assert.deepEqual(merged.map((l) => l.id), ['d-甲站', 'd-戊站', 'm-2', 'm-3']);
  assert.equal(nearestLots(merged, { lat: 25, lng: 121.5 }, { operators: new Set(['mochi']) }).length, 3);
  assert.match(directionsUrl({ name: '嘟嘟房 丙站', address: '南昌路二段', lat: 1, lng: 2, approx: true }), /destination=%E5/);
});

test('24TPS：去掉郵遞區號，沒有座標就不收錄', () => {
  const rows = parseTps('<tr align="left"><td>忠孝三</td><td>115.台北市南港區忠孝東路7段528號</td></tr><tr align="left"><td>三重三</td><td>241新北市三重區中正北路 29 號地下 1層</td></tr>');
  assert.deepEqual(rows.map((r) => r.address), ['台北市南港區忠孝東路7段528號', '新北市三重區中正北路29號地下1層']);
  const { lots: out, missing } = toTpsLots(rows, { [rows[0].address]: { lat: 25.05, lng: 121.6, approx: true } });
  assert.deepEqual([out[0].name, out[0].approx, missing.length], ['24TPS 忠孝三', true, 1]);
});

test('搜尋紀錄：去重、上限、壞資料與無法儲存', () => {
  const entry = (text, at) => ({ text, name: text, lat: 25, lng: 121, at });
  let list = [];
  for (let i = 0; i < 25; i++) list = addEntry(list, entry(`地點${i}`, i));
  assert.equal(list.length, 20);
  list = addEntry(list, entry('地點10', 99));
  assert.deepEqual([list.length, list[0].text, list.filter((e) => e.text === '地點10').length], [20, '地點10', 1]);
  assert.equal(removeEntry(list, '地點10').length, 19);
  const data = {};
  const store = () => ({ getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } });
  writeHistory(store, list);
  assert.deepEqual(readHistory(store), list);
  writeHistory(store, []);
  assert.deepEqual(data, {});
  data.searchHistory = '[{"text":1},null]';
  assert.deepEqual(readHistory(store), []);
  const blocked = () => { throw new Error('SecurityError'); };
  assert.deepEqual(readHistory(blocked), []);
  writeHistory(blocked, list);
});

test('沒有門牌的嘟嘟房場站用完整地址與車麻吉合併', () => {
  const address = '台北市大安區建國南路高架橋下停車場(忠孝東路-和平東路)';
  const mochi = [{ id: 'm-1', name: '建南高架站', address, lat: 25, lng: 121, status: 'ok' }];
  const { lots, missing } = toDodoLots([{ name: '建南站', address, note: '', ctbc: true }, { name: '別站', address: '台北市某高架橋下', note: '', ctbc: true }], {}, mochi);
  assert.equal(lots[0].twin, 'm-1');
  assert.deepEqual(missing.map((s) => s.name), ['別站']);
});

test('座標檔的提醒會帶進場站資料', () => {
  const at = { lat: 24, lng: 120, approx: true, status: 'limited', note: '施工封閉' };
  const [d] = toDodoLots([{ name: '甲', address: 'A', note: '', ctbc: true }], { A: at }, []).lots;
  assert.deepEqual([d.status, d.note, d.approx], ['limited', '施工封閉', true]);
  const [t] = toTpsLots([{ name: '乙', address: 'B' }], { B: { lat: 23, lng: 120, approx: true, note: '位置推估' } }).lots;
  assert.deepEqual([t.status, t.note, t.approx], ['ok', '位置推估', true]);
});
