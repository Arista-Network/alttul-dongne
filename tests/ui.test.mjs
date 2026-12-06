import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
test('app integration: filters, favorites, comparison, preferences, concise benefits and backdrop dismissal', async () => {
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost:4173/' });
  const { window } = dom;
  Object.defineProperty(window.navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', configurable: true });
  const intervals = [];
  const originals = {};
  for (const key of ['window', 'document', 'localStorage', 'CustomEvent', 'navigator', 'fetch', 'setInterval']) originals[key] = Object.getOwnPropertyDescriptor(globalThis, key);
  for (const key of ['window', 'document', 'localStorage', 'CustomEvent', 'navigator']) Object.defineProperty(globalThis, key, { value: key === 'window' ? window : window[key], configurable: true, writable: true });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  const actual = JSON.parse(await readFile(new URL('../dist/data/shops.json', import.meta.url), 'utf8'));
  const eligibilityData = JSON.parse(await readFile(new URL('../dist/data/eligibility.json', import.meta.url), 'utf8'));
  eligibilityData.sources.forEach(s => { s.checkedAt = new Date().toISOString(); });
  const uijeongbu = actual.shops.find(s => eligibilityData.relations['uijeongbu-extra-2026']?.[s.id]?.state === 'listed');
  const anyang = actual.shops.find(s => s.region === '경기도' && s.district.startsWith('안양시'));
  assert.ok(uijeongbu && anyang, 'official data contains integration sample locations');
  const dataset = { ...actual, shops: [uijeongbu, anyang, actual.shops[0]] };
  const benefitData = JSON.parse(await readFile(new URL('../dist/data/benefits.json', import.meta.url), 'utf8'));
  // Deterministic UI fixture: do not let the date of running tests disable task controls.
  benefitData.sources.forEach(s => { s.lastSuccessAt = new Date().toISOString(); s.state = 'ok'; s.fingerprint = s.reviewedFingerprint; });
  benefitData.benefits.find(b => b.id === 'uijeongbu-extra-2026').endDate = '2099-12-31';
  // Malformed stored data must not crash the app.
  window.localStorage.setItem('goodprice:seenChanges', '{}');
  const currencyData = JSON.parse(await readFile(new URL('../dist/data/currencies.json', import.meta.url), 'utf8'));
  const onnuriFixture = { meta: { state: 'ok', referenceDate: '2026-07-31', lastSuccessAt: new Date().toISOString() }, entries: [['테스트식당', '테스트시장', '경기도', '음식', 1, 0], ['테스트식당', '다른시장', '경기도', '음식', 0, 1]] };
  const requests = [];
  const paymentMatches = {
    meta: { shopsSha256: dataset.meta.sourceSha256 },
    sources: { onnuri: { state: 'ok', referenceDate: '2026-07-31' } },
    relations: { onnuri: {
      [uijeongbu.id]: { state: 'matched', match: { paper: true, digital: false } },
      [anyang.id]: { state: 'review' }
    } }
  };
  globalThis.fetch = async url => { requests.push(url); return ({ ok: true, json: async () => url.includes('shops.json') ? dataset : url.includes('benefits.json') ? benefitData : url.includes('eligibility.json') ? eligibilityData : url.includes('currencies.json') ? currencyData : url.includes('onnuri.json') ? onnuriFixture : url.includes('payment-matches.json') ? paymentMatches : { state: 'ok', lastSuccessAt: new Date().toISOString() } }); };
  globalThis.setInterval = fn => { intervals.push(fn); return 1; };
  const $ = id => window.document.getElementById(id);
  const click = selector => { const element = window.document.querySelector(selector); assert.ok(element, selector); element.click(); return element; };
  try {
    await import('../dist/app.js');
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal($('result-count').textContent, '3');
    assert.equal($('about'), null);
    assert.equal($('source-info'), null);
    assert.equal($('footer-source'), null);
    assert.equal($('reference-date'), null);
    assert.ok(!window.document.body.textContent.includes('이 기기에만'));
    click(`[data-favorite="${uijeongbu.id}"]`);
    assert.equal($('saved-count').textContent, '1');
    assert.deepEqual(JSON.parse(window.localStorage.getItem('goodprice:favorites')), [uijeongbu.id]);
    click(`[data-compare="${uijeongbu.id}"]`);
    click(`[data-compare="${anyang.id}"]`);
    click('#open-compare');
    assert.equal($('modal').open, true);
    assert.equal($('modal-content').querySelectorAll('.comparison-grid article').length, 2);
    click('#close-modal');
    click('#benefits-nav');
    assert.equal($('search-section').hidden, true);
    assert.equal($('benefit-section').hidden, false);
    click('#open-preferences');
    click('[name="interest-region"][value="경기도"]');
    click('[name="payment"][value="uijeongbu"]');
    $('preferences-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal($('preferences-dialog').open, false);
    assert.ok($('benefit-cards').textContent.includes('의정부'));
    assert.ok(!$('benefit-cards').textContent.includes('안양사랑페이'));
    assert.deepEqual(JSON.parse(window.localStorage.getItem('goodprice:preferences')).payments, ['uijeongbu']);
    click('[data-mode="all"]');
    assert.equal($('benefit-cards').querySelectorAll('.benefit-card').length, 5);
    click('[data-benefit="uijeongbu-extra-2026"]');
    assert.equal($('benefit-dialog').open, true);
    assert.ok($('benefit-dialog-content').querySelector('a').textContent.includes('혜택 확인하기'));
    assert.equal($('benefit-dialog-content').querySelector('[data-task]'), null);
    assert.equal($('benefit-dialog-content').querySelector('[data-history]'), null);
    assert.equal($('benefit-dialog-content').querySelector('a[href^="https://play.google.com/"]'), null);
    assert.equal($('benefit-dialog-content').lastElementChild.className, 'modal-actions');
    const dialog = $('benefit-dialog');
    dialog.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 500 });
    // Interior clicks and a drag starting inside must not dismiss the dialog.
    dialog.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 200, clientY: 200 }));
    dialog.dispatchEvent(new window.MouseEvent('click', { clientX: 0, clientY: 0 }));
    assert.equal(dialog.open, true);
    dialog.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 0, clientY: 0 }));
    dialog.dispatchEvent(new window.MouseEvent('click', { clientX: 0, clientY: 0 }));
    assert.equal(dialog.open, false);
    click('#mark-all-read');
    assert.equal($('change-total').textContent, '0');
    click('#browse');
    assert.equal($('benefit-section').hidden, true);
    assert.equal($('results').hidden, false);
    click(`[data-detail="${uijeongbu.id}"]`);
    const onnuriOfficial = $('modal-content').querySelector('a[href="https://www.onnuri.gift/place/place-search"]');
    assert.match(onnuriOfficial.textContent, /온누리 공식 사용처 열기/);
    assert.match(onnuriOfficial.textContent, /공식 명단 가맹점 일치 · 지류 · 2026-07-31 기준/);
    assert.ok($('modal-content').querySelector('a[href^="https://map.kakao.com/link/search/"]'));
    assert.ok($('modal-content').querySelector('a[href^="https://map.naver.com/p/search/"]'));
    assert.ok($('modal-content').querySelector('a[href^="kakaomap://search?"]'));
    assert.ok($('modal-content').querySelector('a[href^="nmap://search?"]'));
    assert.ok($('modal-content').textContent.includes('업소 적용 확인 필요'));
    assert.ok($('modal-content').textContent.includes('공식 대상 명단 포함 · 결제조건 확인'));
    assert.ok($('modal-content').querySelector('[data-benefit="uijeongbu-extra-2026"]'));
    click('#modal-content [data-benefit="uijeongbu-extra-2026"]');
    assert.equal($('modal').open, false);
    assert.equal($('benefit-dialog').open, true);
    click('#close-benefit-dialog');
    assert.ok(!requests.some(url => url.includes('onnuri.json')), 'large merchant snapshot is lazy loaded');
    const dongbaek = currencyData.entries.find(c => c.name === '동백전');
    click('#open-preferences');
    const dongbaekInput = document.querySelector(`[name="payment"][value="${dongbaek.id}"]`);
    assert.equal(dongbaekInput.closest('label').hidden, true, 'Busan choice is hidden for Gyeonggi interest');
    click('#close-preferences');
    $('currency-region').value = '부산광역시';
    $('currency-region').dispatchEvent(new window.Event('change'));
    $('currency-query').value = '동백전';
    $('currency-form').dispatchEvent(new window.Event('submit', { cancelable: true }));
    assert.ok($('currency-results').textContent.includes('동백전'));
    assert.ok(!$('currency-results').textContent.includes('수원페이'));
    click('[data-payment-tab="onnuri"]');
    assert.equal($('onnuri-panel').hidden, false);
    $('onnuri-query').value = '테스트식당';
    $('onnuri-region').value = '경기도';
    $('onnuri-type').value = 'digital';
    $('onnuri-form').dispatchEvent(new window.Event('submit', { cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal($('onnuri-results').querySelectorAll('article').length, 1);
    assert.ok($('onnuri-results').textContent.includes('다른시장'));
    assert.ok($('onnuri-status').textContent.includes('상세주소가 없어'));
    assert.equal($('onnuri-search-button').disabled, false);
  } finally {
    window.close();
    for (const [key, descriptor] of Object.entries(originals)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  }
});
