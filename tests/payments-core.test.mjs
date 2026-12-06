import test from 'node:test';
import assert from 'node:assert/strict';
import { currencySearch, currenciesForShop, searchOnnuri, paymentChoices, paymentDataFresh } from '../dist/payments-core.js';

const currencies = [
  { id: 'suwon', name: '수원페이', issuer: '수원시', region: '경기도' },
  { id: 'busan', name: '동백전', issuer: '부산광역시', region: '부산광역시' },
  { id: 'anyang', name: '안양사랑페이', issuer: '안양시', region: '경기도' }
];
test('regional directory combines region and query; existing payment IDs remain stable', () => {
  assert.deepEqual(currencySearch(currencies, { regions: ['경기도'], query: '수원' }).map(c => c.id), ['suwon']);
  assert.deepEqual(currencySearch(currencies, { regions: ['경기도'], query: '동백' }), []);
  assert.deepEqual(currenciesForShop({ region: '경기도', district: '안양시 만안구' }, currencies).map(c => c.id), ['anyang']);
  assert.deepEqual(currenciesForShop({ region: '경기도', district: '안양시민' }, currencies), []);
  assert.deepEqual(paymentChoices([['anyang', 'old'], ['onnuri', '온누리']], currencies).filter(([id]) => id === 'anyang'), [['anyang', '안양사랑페이']]);
});
test('Onnuri search preserves same-name candidates and payment types without asserting shop identity', () => {
  const rows = [['좋은식당', '중앙시장', '경기도', '음식', 1, 0], ['좋은식당', '남부시장', '경기도', '음식', 0, 1], ['좋은식당', '부산시장', '부산광역시', '음식', 1, 1]];
  assert.equal(searchOnnuri(rows, { regions: ['경기도'], query: '좋은 식당', type: 'all' }).length, 2);
  assert.equal(searchOnnuri(rows, { regions: ['경기도'], query: '좋은식당', type: 'digital' })[0][1], '남부시장');
  assert.equal(searchOnnuri(rows, { query: '중앙시장', type: 'paper' }).length, 1);
  assert.deepEqual(searchOnnuri(rows, {}), []);
  assert.deepEqual(searchOnnuri(rows, { query: '없는업소' }), []);
});
test('daily source health cannot turn an old snapshot into real-time membership', () => {
  const at = new Date('2026-12-05T00:00:00Z');
  assert.equal(paymentDataFresh({ state: 'ok', lastSuccessAt: at.toISOString() }, at), true);
  assert.equal(paymentDataFresh({ state: 'ok', lastSuccessAt: '2026-12-01' }, at), true);
  assert.equal(paymentDataFresh({ state: 'ok', lastSuccessAt: '2026-11-25' }, at), false);
  assert.equal(paymentDataFresh({ state: 'error', lastSuccessAt: at.toISOString() }, at), false);
  assert.equal(paymentDataFresh({ state: 'ok', lastSuccessAt: 'invalid' }, at), false);
});
