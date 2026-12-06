import test from 'node:test';
import assert from 'node:assert/strict';
import { filterShops, relevantPrice } from '../dist/core.js';
const shops = [
  { id: 'a', region: '강원', district: '춘천', category: '한식', name: '첫집', address: '춘천', menus: [{ name: '국수', price: 6000 }, { name: '공기밥', price: 1000 }] },
  { id: 'b', region: '충북', district: '청주', category: '한식', name: '둘집', address: '청주', menus: [{ name: '국수', price: 4000 }] },
  { id: 'c', region: '강원', district: '강릉', category: '한식', name: '셋집', address: '강릉', menus: [] }
];
const state = overrides => ({ query: '', regions: new Set(), district: '', category: '', budget: '', sort: 'name', savedOnly: false, favorites: new Set(), ...overrides });
test('menu budget uses matching noodles, not cheaper rice', () => {
  assert.deepEqual(filterShops(shops, state({ query: '국수', budget: '5000' })).map(s => s.id), ['b']);
  assert.equal(relevantPrice(shops[0], '국수'), 6000);
});
test('name search uses available menu prices', () => assert.deepEqual(filterShops(shops, state({ query: '첫집', budget: '2000' })).map(s => s.id), ['a']));
test('multiple regions and district filters intersect', () => {
  assert.equal(filterShops(shops, state({ regions: new Set(['강원', '충북']) })).length, 3);
  assert.deepEqual(filterShops(shops, state({ regions: new Set(['강원']), district: '춘천' })).map(s => s.id), ['a']);
});
test('unknown price excluded from budget and last in both sorts', () => {
  assert.equal(filterShops(shops, state({ budget: '10000' })).length, 2);
  assert.deepEqual(filterShops(shops, state({ sort: 'price-desc' })).map(s => s.id), ['b', 'a', 'c']);
});
test('favorites intersect current filters', () => assert.deepEqual(filterShops(shops, state({ savedOnly: true, favorites: new Set(['a', 'b']), regions: new Set(['충북']) })).map(s => s.id), ['b']));
