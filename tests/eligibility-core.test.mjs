import test from 'node:test';
import assert from 'node:assert/strict';
import { membership } from '../dist/eligibility-core.js';

test('list evidence requires matching data, current checked list and reviewed notice', () => {
  const at = new Date('2026-12-05T03:00:00Z');
  const shop = { id: 's', region: '경기도', district: '안양시 만안구' };
  const benefit = { id: 'b', regions: ['경기도'], districts: ['안양시'], termsFingerprint: 'terms' };
  const shopMeta = { sourceSha256: 'shops' };
  const notice = { state: 'ok', fingerprint: 'page', reviewedFingerprint: 'page', lastSuccessAt: at.toISOString() };
  const audit = { meta: { shopsSha256: 'shops', benefitTerms: { b: 'terms' } }, relations: { b: { s: { state: 'listed', listId: 'list' } } }, sources: [{ id: 'list', state: 'ok', benefitIds: ['b'], checkedAt: at.toISOString() }] };
  const check = (a = audit, b = benefit, n = notice) => membership(shop, b, a, shopMeta, n, at);
  assert.equal(check(), 'listed');
  assert.equal(check(undefined, { ...benefit, termsFingerprint: 'new' }), 'unverified');
  assert.equal(check({ ...audit, meta: { ...audit.meta, shopsSha256: 'other' } }), 'unverified');
  assert.equal(check({ ...audit, sources: [{ ...audit.sources[0], state: 'error' }] }), 'unverified');
  assert.equal(check({ ...audit, sources: [{ ...audit.sources[0], checkedAt: '2026-11-25T00:00:00Z' }] }), 'unverified');
  assert.equal(check(undefined, undefined, { ...notice, fingerprint: 'changed' }), 'unverified');
  assert.equal(check({ ...audit, relations: {} }), 'unverified');
  assert.equal(check({ ...audit, relations: { b: { s: { state: 'excluded', listId: 'list' } } } }), 'excluded');
});
