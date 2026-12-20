import { currenciesForShop, ONNURI_LINKS } from './payments-core.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
let currencies = [];
let currencyRequest;
let shopMatches;
let apiMatches;

export async function loadShopPaymentMatches(shopsSha256) {
  shopMatches = undefined;
  apiMatches = undefined;
  if (!shopsSha256) return;
  async function readMatches(url) {
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) return undefined;
      const data = await response.json();
      return data.meta?.shopsSha256 === shopsSha256 ? data : undefined;
    } catch { return undefined; }
  }
  const [file, api] = await Promise.all([
    readMatches('data/payment-matches.json'),
    readMatches('data/payment-api-matches.json')
  ]);
  if (file?.sources && file.relations) shopMatches = file;
  if (api?.matches) apiMatches = api.matches;
}
export async function loadCurrencies() {
  if (currencies.length) return currencies;
  if (!currencyRequest) {
    currencyRequest = (async () => {
      try {
        const response = await fetch('data/currencies.json', { cache: 'no-store' });
        if (!response.ok) return [];
        const data = await response.json();
        if (Array.isArray(data.entries)) currencies = data.entries;
      } catch { /* The shop list can still render. */ }
      return currencies;
    })().finally(() => { currencyRequest = undefined; });
  }
  return currencyRequest;
}

function confirmedMatch(paymentId, shopId) {
  const source = shopMatches?.sources[paymentId];
  const result = shopMatches?.relations[paymentId]?.[shopId];
  return source?.state === 'ok' && result?.state === 'matched' ? result.match : undefined;
}

function paymentLabels(shop) {
  const labels = [];
  for (const currency of currenciesForShop(shop, currencies)) {
    if (apiMatches?.[shop.id]?.[currency.id] || confirmedMatch(currency.id, shop.id)) {
      labels.push(currency.name);
    }
  }
  const onnuri = confirmedMatch('onnuri', shop.id);
  if (onnuri?.digital) labels.push('디지털 온누리');
  if (onnuri?.paper) labels.push('지류 온누리');
  return labels;
}

export function paymentBadges(shop) {
  const labels = paymentLabels(shop);
  return labels.length ? '<ul class="shop-payment-badges" aria-label="공식 명단 기준 결제수단">' +
    labels.map(label => '<li>' + esc(label) + '</li>').join('') + '</ul>' : '';
}

export function shopPaymentHTML(shop) {
  const badges = paymentBadges(shop);
  const unconfirmed = currenciesForShop(shop, currencies).filter(currency =>
    !apiMatches?.[shop.id]?.[currency.id] && !confirmedMatch(currency.id, shop.id)
  ).map(currency => ({
    name: currency.name,
    url: currency.id === 'local-8c7ab11556cb' ? 'https://search.konacard.co.kr/payable-merchants/gangneung' : currency.url,
  }));
  const onnuri = confirmedMatch('onnuri', shop.id);
  if (!onnuri?.digital && !onnuri?.paper) unconfirmed.push({ name: '온누리상품권', url: ONNURI_LINKS.stores });
  const officialCheck = unconfirmed.length ? '<details class="payment-check"><summary>공식 사용처 확인</summary><ul>' +
    unconfirmed.map(item => '<li><a href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">' +
      esc(item.name) + '</a></li>').join('') + '</ul></details>' : '';
  return '<section class="shop-benefit-links"><h3>결제수단</h3>' + badges +
    (badges ? '<p class="payment-basis">공식 가맹점 자료 기준</p>' : '') +
    officialCheck + '</section>';
}
