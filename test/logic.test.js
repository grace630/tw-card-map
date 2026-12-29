import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STATUS, taiwanToday, termsState, activeOperators, nearestLots, formatDistance, addressQueries, parsePlaces, directionsUrl, circlePolygon, distanceM } from '../site/logic.js';
import { toLot } from '../scripts/lots.mjs';

const json = (f) => JSON.parse(readFileSync(new URL(`../site/data/${f}`, import.meta.url)));
const { lots } = json('lots.json');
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

test('條款期限與詮營終止日', () => {
  assert.equal(termsState(benefit, '2026-06-01'), 'active');
  assert.equal(termsState(benefit, '2026-12-31'), 'ending');
  assert.equal(termsState(benefit, '2027-01-01'), 'expired');
  const has = (d) => activeOperators(benefit, d).some((o) => o.name === '詮營');
  assert.ok(has('2026-12-31') && !has('2027-01-01'));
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

test('地址逐步簡化，並標示約略位置', () => {
  assert.deepEqual(addressQueries('臺北市信義區市府路４５號１樓'), [
    { q: '台北市信義區市府路45號1樓', approximate: false },
    { q: '台北市信義區市府路45號', approximate: false },
    { q: '台北市信義區市府路', approximate: true },
  ]);
  assert.deepEqual(addressQueries('台中市西區五權三街10巷5之2號').map((x) => x.q), ['台中市西區五權三街10巷5之2號', '台中市西區五權三街10巷', '台中市西區五權三街']);
  assert.deepEqual(addressQueries('鼎泰豐 信義店'), [{ q: '鼎泰豐 信義店', approximate: false }]);
  assert.deepEqual(addressQueries(' '), []);
});

test('搜尋結果去除重複，導航連結正確', () => {
  const r = { name: '台北101', display_name: '台北101, 7號, 信義路五段', lat: '25.0336', lon: '121.5648' };
  assert.deepEqual(parsePlaces([r, { ...r }]).map((p) => p.name), ['台北101']);
  assert.equal(parsePlaces([{ ...r, name: '' }])[0].name, '台北101');
  assert.equal(directionsUrl({ lat: 25, lng: 121 }), 'https://www.google.com/maps/dir/?api=1&destination=25,121&travelmode=driving');
});

test('範圍圈半徑正確且封閉', () => {
  const c = { lat: 25, lng: 121.5 };
  const [ring] = circlePolygon(c, 1000).geometry.coordinates;
  assert.deepEqual(ring[0], ring.at(-1));
  for (const [lng, lat] of ring) assert.ok(Math.abs(distanceM(c, { lat, lng }) - 1000) < 5);
});
