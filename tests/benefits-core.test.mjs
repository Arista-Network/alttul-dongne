import test from 'node:test';
import assert from 'node:assert/strict';
import { koreanToday, timing, sourceHealth, interested, shopInScope, selectBenefits } from '../dist/benefits-core.js';
const b = { id: 'b', regions: ['경기도'], districts: ['안양시'], paymentIds: ['anyang'], startDate: '2026-12-01', endDate: '2026-12-05' };
test('Korean date boundary and inclusive end date', () => {
  assert.equal(koreanToday(new Date('2026-12-04T15:01:00Z')), '2026-12-05');
  assert.equal(timing(b, '2026-12-05').label, '예정 마감 오늘');
  assert.equal(timing(b, '2026-12-06').key, 'ended');
  assert.equal(timing(b, '2026-11-30').key, 'upcoming');
  assert.equal(timing({ ...b, endDate: null }, '2026-12-05').key, 'unknown');
});
test('deadline considers 7 day boundary', () => {
  assert.equal(timing({ ...b, endDate: '2026-12-12' }, '2026-12-05').key, 'deadline');
  assert.equal(timing({ ...b, endDate: '2026-12-13' }, '2026-12-05').key, 'scheduled');
});
test('province, district and payment must not imply merchant eligibility', () => {
  assert.equal(shopInScope({ region: '경기도', district: '안양시 동안구' }, b), true);
  assert.equal(shopInScope({ region: '경기도', district: '의정부시' }, b), false);
  assert.equal(interested(b, { regions: ['경기도'], payments: ['shinhan'] }, []), false);
  assert.equal(interested(b, { regions: ['강원특별자치도'], payments: ['anyang'] }, [{ region: '경기도', district: '안양시 만안구' }]), true);
});
test('default preferences show candidates; national guide matches selected region', () => {
  assert.equal(interested(b, { regions: [], payments: [] }, []), true);
  assert.equal(interested({ ...b, regions: [], districts: [] }, { regions: ['부산광역시'], payments: ['anyang'] }, []), true);
});
test('unknown and stale source cannot be called reviewed', () => {
  const at = new Date('2026-12-05T08:00:00Z');
  const source = { state: 'ok', fingerprint: 'a', reviewedFingerprint: 'a', lastSuccessAt: at.toISOString() };
  assert.equal(sourceHealth(source, at).key, 'ok');
  assert.equal(sourceHealth({ ...source, fingerprint: 'b' }, at).key, 'review');
  assert.equal(sourceHealth({ ...source, state: 'error' }, at).key, 'error');
  assert.equal(sourceHealth({ ...source, lastSuccessAt: '2026-11-30T00:00:00Z' }, at).key, 'ok');
  assert.equal(sourceHealth({ ...source, lastSuccessAt: '2026-11-26T00:00:00Z' }, at).key, 'stale');
});
test('ended offers excluded from current view and included in history view', () => {
  const data = { benefits: [b] }, prefs = { regions: [], payments: [] };
  assert.equal(selectBenefits(data, prefs, [], 'mine', '2026-12-06').length, 0);
  assert.equal(selectBenefits(data, prefs, [], 'ended', '2026-12-06').length, 1);
  assert.equal(selectBenefits(data, prefs, [], 'all', '2026-12-06').length, 1);
});
