import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TYPES, estimate, isActive, rankStores, parseStores, overpassQuery, taiwanToday } from '../site/logic.js';

const data = JSON.parse(readFileSync(new URL('../site/data/offers.json', import.meta.url)));

test('優惠資料欄位正確', () => {
  const cards = new Set(data.cards.map((c) => c.id));
  const brands = new Set(data.brands.map((b) => b.id));
  assert.equal(new Set(data.offers.map((o) => o.id)).size, data.offers.length, '優惠 id 重複');
  for (const o of data.offers) {
    assert.ok(cards.has(o.card), `${o.id}: 找不到卡片 ${o.card}`);
    assert.ok(o.brands.length && o.brands.every((b) => brands.has(b)), `${o.id}: 品牌錯誤`);
    assert.ok(o.type in TYPES, `${o.id}: 類型錯誤`);
    assert.ok(o.percent > 0 && o.percent <= 100, `${o.id}: 百分比錯誤`);
    for (const d of [o.start, o.end]) assert.ok(d === null || /^\d{4}-\d{2}-\d{2}$/.test(d), `${o.id}: 日期格式錯誤`);
    if (!data.isSample) assert.match(o.source || '', /^https:\/\//, `${o.id}: 正式資料必須附來源`);
  }
});

test('上限與最低消費', () => {
  const o = { percent: 5, cap: 100, minSpend: 500 };
  assert.equal(estimate(o, 499), 0);
  assert.equal(estimate(o, 500), 25);
  assert.equal(estimate(o, 9000), 100);
  assert.equal(estimate({ ...o, cap: null }, 9000), 450);
});

test('期限含首尾兩天，並以台灣日期判斷', () => {
  const o = { start: '2026-01-01', end: '2026-01-31' };
  assert.ok(isActive(o, '2026-01-01') && isActive(o, '2026-01-31'));
  assert.ok(!isActive(o, '2025-12-31') && !isActive(o, '2026-02-01'));
  assert.equal(taiwanToday(new Date('2026-01-31T17:00:00Z')), '2026-02-01');
});

test('回饋排在點數折抵前，未選的卡不出現', () => {
  const brand = (id) => data.brands.find((b) => b.id === id);
  const stores = ['starbucks', 'seven', 'pxmart'].map((id, i) => ({ id, brand: brand(id), distance: i }));
  const opt = { types: new Set(Object.keys(TYPES)), spend: 400, today: '2026-06-01' };
  const all = rankStores(stores, data, { ...opt, cards: new Set(['demo-a', 'demo-b', 'demo-c']) });
  assert.deepEqual(all.map((s) => s.id), ['starbucks', 'seven', 'pxmart']);
  assert.equal(all[2].offers[0].type, 'redeem');
  assert.deepEqual(rankStores(stores, data, { ...opt, cards: new Set(['demo-c']) }).map((s) => s.id), ['starbucks']);
});

test('解析店家並排除 ATM 與無關店名', () => {
  const at = { lat: 25, lon: 121.5 };
  const json = { elements: [
    { type: 'node', id: 1, ...at, tags: { shop: 'convenience', brand: '7-ELEVEN', name: '7-Eleven', branch: '站前門市' } },
    { type: 'way', id: 2, center: at, tags: { amenity: 'cafe', name: '星巴克' } },
    { type: 'node', id: 3, ...at, tags: { amenity: 'atm', name: '7-ELEVEN' } },
    { type: 'node', id: 4, ...at, tags: { shop: 'shoes', name: '全家福鞋店' } },
  ] };
  const stores = parseStores(json, data.brands, { lat: 25, lng: 121.5 });
  assert.deepEqual(stores.map((s) => s.name), ['7-Eleven 站前門市', '星巴克']);
  assert.match(overpassQuery(data.brands, { lat: 25, lng: 121.5 }, 500), /around:500,25\.00000,121\.50000/);
});
