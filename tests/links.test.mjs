import test from 'node:test';
import assert from 'node:assert/strict';
import { mapLinks, benefitApp } from '../dist/links.js';
test('map links encode shop name and address without accepting URL parameters', () => {
  const shop = { name: '가게 & test?x=1', address: '경기도 의정부시 1' };
  const links = mapLinks(shop, 'https://example.com');
  assert.equal(new URL(links.naverApp).searchParams.get('query'), `${shop.name} ${shop.address}`);
  assert.equal(new URL(links.naverApp).searchParams.get('appname'), 'https://example.com');
  assert.equal(new URL(links.kakaoApp).searchParams.get('q'), `${shop.name} ${shop.address}`);
  assert.equal(new URL(links.kakao).origin, 'https://map.kakao.com');
  assert.equal(new URL(links.naver).origin, 'https://map.naver.com');
});
test('only verified app destinations are offered, not fabricated issuer deep links', () => {
  assert.equal(benefitApp({ paymentIds: ['shinhan'] }), null);
  const app = benefitApp({ paymentIds: ['anyang'] });
  assert.equal(app.name, '경기지역화폐');
  assert.equal(new URL(app.android).searchParams.get('id'), 'gov.gyeonggi.ggcard');
  assert.equal(new URL(app.ios).hostname, 'apps.apple.com');
});
