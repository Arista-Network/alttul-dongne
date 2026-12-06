import { currencySearch, currenciesForShop, searchOnnuri, paymentDataFresh, ONNURI_LINKS } from './payments-core.js';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
let currencies = [], sourceMeta, currencyError = false, onnuri, loading, prefs = { regions: [], payments: [] }, currencyLimit = 12, merchantLimit = 20, merchantMatches = [], merchantQuery = null;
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
  try {
    const r = await fetch('data/currencies.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('not found');
    const v = await r.json();
    if (!Array.isArray(v.entries) || !v.meta) throw new Error('schema');
    currencies = v.entries; sourceMeta = v.meta; currencyError = false;
    $('currency-region').innerHTML = '<option value="">전국</option>' + [...new Set(currencies.map(c => c.region))].sort((a,b) => a.localeCompare(b,'ko')).map(r => `<option>${esc(r)}</option>`).join('');
    $('onnuri-region').innerHTML = $('currency-region').innerHTML;
    window.dispatchEvent(new CustomEvent('goodprice:currencies', { detail: currencies }));
    renderCurrencies();
  } catch {
    currencyError = true;
    $('currency-results').innerHTML = '<p>지역화폐 안내를 불러오지 못했습니다. <button class="text-button" id="retry-currencies" type="button">다시 시도</button></p>';
  }
  return currencies;
}
export function setPaymentPreferences(value) {
  prefs = value;
  renderCurrencies();
}
function renderCurrencies() {
  if (currencyError) return;
  const selected = $('currency-region').value;
  const rows = currencySearch(currencies, { regions: selected ? [selected] : prefs.regions, query: $('currency-query').value });
  const relevant = prefs.payments.filter(id => currencies.some(c => c.id === id));
  const filtered = $('currency-owned').checked && relevant.length ? rows.filter(c => relevant.includes(c.id)) : $('currency-owned').checked ? [] : rows;
  $('currency-count').textContent = `${filtered.length}개`;
  $('currency-status').textContent = !paymentDataFresh(sourceMeta) ? '안내 업데이트가 지연되고 있습니다. 각 지역의 공식 안내에서 확인해 주세요.' : '지역화폐별 구매 혜택과 사용처는 공식 안내에서 확인하세요.';
  $('currency-results').innerHTML = filtered.slice(0, currencyLimit).map(c => `<article class="currency-card"><p class="location">${esc(c.region)} · ${esc(c.issuer)}</p><h4>${esc(c.name)}</h4><p class="source-small">${esc(c.forms.join(' · ') || '이용 방식은 공식 안내에서 확인')}</p><a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">혜택·사용처 확인</a></article>`).join('') || '<p class="source-small">조건에 맞는 지역화폐가 없습니다. 지역이나 검색어를 바꿔 보세요.</p>';
  $('more-currencies').hidden = filtered.length <= currencyLimit;
}
async function loadOnnuri() {
  if (onnuri) return onnuri;
  if (!loading) loading = (async () => {
    const r = await fetch('data/onnuri.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('not found');
    const v = await r.json();
    if (!Array.isArray(v.entries) || !v.meta?.referenceDate) throw new Error('schema');
    onnuri = v;
    return v;
  })().finally(() => { loading = null; });
  return loading;
}
let searchVersion = 0;
async function runMerchantSearch(query = null) {
  const version = ++searchVersion;
  merchantQuery = query || { regions: $('onnuri-region').value ? [$('onnuri-region').value] : [], query: $('onnuri-query').value.trim(), type: $('onnuri-type').value };
  if (!merchantQuery.query && !merchantQuery.regions.length) {
    merchantMatches = []; $('onnuri-results').innerHTML = ''; $('onnuri-count').textContent = ''; $('more-onnuri').hidden = true;
    $('onnuri-status').textContent = '지역 또는 가게·시장 이름을 입력해 주세요.'; return;
  }
  $('onnuri-status').textContent = '온누리 가맹점 자료를 불러오고 있습니다.';
  $('onnuri-search-button').disabled = true;
  try {
    const data = await loadOnnuri();
    if (version !== searchVersion) return;
    merchantMatches = searchOnnuri(data.entries, merchantQuery); merchantLimit = 20;
    $('onnuri-status').textContent = `${data.meta.referenceDate.replaceAll('-', '.')} 명단 · 상세주소가 없어 같은 이름의 가게인지 공식 지도에서 확인해 주세요.${!paymentDataFresh(data.meta) ? ' 자료 업데이트가 지연되고 있습니다.' : ''}`;
    renderMerchants();
  } catch {
    if (version !== searchVersion) return;
    merchantMatches = []; $('onnuri-results').innerHTML = ''; $('onnuri-count').textContent = ''; $('more-onnuri').hidden = true;
    $('onnuri-status').textContent = '가맹점 자료를 불러오지 못했습니다. 다시 검색하거나 공식 사용처 찾기를 이용해 주세요.';
  } finally { if (version === searchVersion) $('onnuri-search-button').disabled = false; }
}
function renderMerchants() {
  $('onnuri-count').textContent = `명단 ${merchantMatches.length.toLocaleString('ko-KR')}건`;
  $('onnuri-results').innerHTML = merchantMatches.slice(0, merchantLimit).map(r => `<article class="currency-card"><p class="location">${esc(r[2])} · ${esc(r[1])}</p><h4>${esc(r[0])}</h4><p class="source-small">${esc(r[3] || '품목 미기재')}</p><p class="merchant-types">디지털 ${r[5] ? '가맹' : '미가맹'} · 지류 ${r[4] ? '가맹' : '미가맹'}</p><a href="${ONNURI_LINKS.stores}" target="_blank" rel="noopener noreferrer">공식 지도에서 확인</a></article>`).join('') || '<p class="source-small">명단에서 찾지 못했습니다. 사용 불가를 뜻하지는 않습니다. 공식 사용처 찾기에서도 확인해 보세요.</p>';
  $('more-onnuri').hidden = merchantMatches.length <= merchantLimit;
}
export function shopPaymentHTML(shop) {
  const related = currenciesForShop(shop, currencies);
  const currencyLinks = related.map(c => {
    const directLookup = c.id === 'local-8c7ab11556cb' ? 'https://search.konacard.co.kr/payable-merchants/gangneung' : null;
    return `<a class="candidate-link" href="${esc(directLookup ?? c.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(c.name)} · ${directLookup ? '공식 사용처 열기' : '공식 안내 열기'}</span><small>${esc(shopPaymentStatus(c.id, shop.id))}</small></a>`;
  }).join('');
  return `<section class="shop-benefit-links"><h3>지역화폐·온누리</h3>${currencyLinks}
    <a class="candidate-link" href="${ONNURI_LINKS.stores}" target="_blank" rel="noopener noreferrer"><span>온누리 공식 사용처 열기</span><small>${esc(shopPaymentStatus('onnuri', shop.id))}</small></a>
    <button class="text-button" type="button" data-onnuri-shop="${esc(shop.id)}">앱에서 온누리 명단 검색</button>
  </section>`;
}
function shopPaymentStatus(paymentId, shopId) {
  const api = apiMatches?.[shopId]?.[paymentId];
  if (api) return `공식 API 가맹점 일치 · ${api.form} · ${api.recordDate} 기록`;
  const source = shopMatches?.sources[paymentId];
  const result = shopMatches?.relations[paymentId]?.[shopId];
  if (source?.state !== 'ok' || !result || result.state === 'unavailable') return '가맹 여부는 공식 사용처에서 확인';
  if (result.state === 'review') return '가맹점 후보 있음 · 동일 업소 확인 필요';
  if (result.state === 'not_found') return '공개 명단에서 찾지 못함 · 공식 사용처에서 확인';
  if (result.state !== 'matched' || !result.match) return '가맹 여부 확인 필요';
  const forms = paymentId === 'onnuri'
    ? [result.match.paper && '지류', result.match.digital && '디지털'].filter(Boolean)
    : result.match.forms ?? [];
  return ['공식 명단 가맹점 일치', ...forms, source.referenceDate && `${source.referenceDate} 기준`].filter(Boolean).join(' · ');
}
export function showShopOnnuri(shop) {
  $('currency-panel').hidden = true; $('onnuri-panel').hidden = false;
  $('payment-tabs').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.paymentTab === 'onnuri')));
  $('onnuri-query').value = shop.name;
  $('onnuri-region').value = [...$('onnuri-region').options].some(o => o.value === shop.region) ? shop.region : '';
  $('onnuri-type').value = 'all';
  $('payment-directory').scrollIntoView({ behavior: 'smooth', block: 'start' });
  runMerchantSearch({ regions: [shop.region], query: shop.name, type: 'all' });
}
export function bindPayments() {
  $('currency-form').onsubmit = e => { e.preventDefault(); currencyLimit = 12; renderCurrencies(); };
  $('currency-region').onchange = () => { currencyLimit = 12; renderCurrencies(); };
  $('currency-owned').onchange = () => { currencyLimit = 12; renderCurrencies(); };
  $('more-currencies').onclick = () => { currencyLimit += 12; renderCurrencies(); };
  $('onnuri-form').onsubmit = e => { e.preventDefault(); runMerchantSearch(); };
  $('more-onnuri').onclick = () => { merchantLimit += 20; renderMerchants(); };
  $('payment-tabs').onclick = e => {
    const b = e.target.closest('[data-payment-tab]'); if (!b) return;
    $('currency-panel').hidden = b.dataset.paymentTab !== 'currencies'; $('onnuri-panel').hidden = b.dataset.paymentTab !== 'onnuri';
    $('payment-tabs').querySelectorAll('button').forEach(t => t.setAttribute('aria-pressed', String(t === b)));
  };
  document.addEventListener('click', e => { if (e.target.closest('#retry-currencies')) loadCurrencies(); });
}
