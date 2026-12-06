import { PAYMENTS as BASE_PAYMENTS, koreanToday, timing, sourceHealth, selectBenefits, benefitsForShop, shopInScope, interested } from './benefits-core.js';
import { paymentChoices, currencySearch, ONNURI_LINKS } from './payments-core.js';
import { loadCurrencies } from './payments.js';
import { membership } from './eligibility-core.js';
import { dismissOnBackdrop } from './dialogs.js';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const labelDate = value => value ? value.replaceAll('-', '.') : '미확정';
function read(key, fallback) { try { const value = JSON.parse(localStorage.getItem('goodprice:' + key)); return value ?? fallback; } catch { return fallback; } }
let PAYMENTS = BASE_PAYMENTS, currencies = [];
let prefs = read('preferences', { regions: [], payments: [] });
prefs = { regions: Array.isArray(prefs.regions) ? prefs.regions.filter(x => typeof x === 'string') : [], payments: Array.isArray(prefs.payments) ? prefs.payments.filter(x => typeof x === 'string') : [] };
let data, auditData, shopMeta, shops = [], mode = 'mine', sourceById = new Map();
let favoriteIds = new Set();
function storage(key, value) { try { localStorage.setItem('goodprice:' + key, JSON.stringify(value)); } catch { $('benefit-feedback').textContent = '저장 공간을 사용할 수 없어 이번 화면에서만 설정을 유지합니다.'; } }
function favoriteShops() { return shops.filter(s => favoriteIds.has(s.id)); }
function setView(view) {
  const benefits = view === 'benefits';
  $('benefit-section').hidden = !benefits;
  $('search-section').hidden = benefits;
  $('results').hidden = benefits;
  $('health').classList.toggle('view-hidden', benefits);
  $('benefits-nav').classList.toggle('active', benefits);
  $('benefits-nav').setAttribute('aria-pressed', String(benefits));
  if (benefits) { $('browse').classList.remove('active'); $('saved').classList.remove('active'); render(); }
  document.body.classList.toggle('view-benefits', benefits);
}
function detail(id) {
  const b = data?.benefits.find(b => b.id === id); if (!b) return;

  const source = sourceById.get(b.sourceId), health = sourceHealth(source), t = timing(b);
  $('benefit-dialog-content').innerHTML = `<p class="eyebrow">${esc(source.provider)}</p><h2>${esc(b.title)}</h2><div class="benefit-badges"><span class="benefit-badge ${t.key}">${esc(t.label)}</span></div><p class="modal-intro">${esc(b.summary)}</p><p class="benefit-amount">${esc(b.amountLabel)}</p><dl class="source-list"><dt>행사 기간</dt><dd>${labelDate(b.startDate)} ~ ${labelDate(b.endDate)}</dd><dt>지역</dt><dd>${esc([...b.regions, ...b.districts].join(' · ') || '전국 안내')}</dd><dt>결제수단</dt><dd>${esc(b.paymentIds.map(id => PAYMENTS.find(p => p[0] === id)?.[1] || id).join(', '))}</dd></dl>${health.key !== 'ok' ? '<p class="notice warning">안내가 변경됐거나 업데이트 확인이 필요합니다. 이용 전 공식 행사에서 최신 조건을 확인해 주세요.</p>' : ''}<div class="modal-actions"><a class="primary link-button" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">혜택 확인하기</a></div>`;
  if ($('modal').open) $('modal').close();
  if (!$('benefit-dialog').open) $('benefit-dialog').showModal();
}
function render() {
  if (!data) return;
  const favorites = favoriteShops();
  const entries = selectBenefits(data, prefs, favorites, mode);
  const havePrefs = prefs.regions.length || prefs.payments.length || favorites.length;
  $('preference-summary').textContent = `${prefs.regions.join(' · ') || '관심 지역 미설정'} / ${prefs.payments.length ? prefs.payments.map(id => PAYMENTS.find(p => p[0] === id)?.[1]).join(' · ') : '결제수단 미설정'} / 관심 업소 ${favorites.length}곳`;
  $('benefit-filter-note').textContent = havePrefs ? '내 관심 지역·업소와 결제수단에 관련된 안내입니다. 실제 적용 여부는 행사 조건을 확인해 주세요.' : '관심 설정을 선택하면 나와 관련된 안내만 모을 수 있습니다.';
  const showOnnuri = !['ended', 'deadline'].includes(mode) && (!prefs.payments.length || prefs.payments.includes('onnuri') || mode === 'all');
  $('benefit-total').textContent = entries.length + Number(showOnnuri);
  const relevant = data.benefits.filter(b => interested(b, prefs, favorites));
  $('deadline-total').textContent = relevant.filter(b => timing(b).key === 'deadline').length;
  const errors = data.sources.filter(s => sourceHealth(s).key !== 'ok');
  $('benefit-source-warning').hidden = !errors.length;
  $('benefit-source-warning').textContent = '일부 혜택은 최신 조건 확인이 필요합니다. 이용 전 행사 안내를 확인해 주세요.';
  $('benefit-cards').innerHTML = entries.map(b => {
    const source = sourceById.get(b.sourceId), t = timing(b), h = sourceHealth(source);
    const matched = favorites.filter(s => shopInScope(s, b));
    return `<article class="benefit-card"><div class="benefit-card-top"><span>${esc(source.provider)}</span><span class="benefit-badge ${esc(t.key)}">${esc(t.label)}</span></div><h3><button type="button" data-benefit="${b.id}">${esc(b.title)}</button></h3><p class="benefit-amount">${esc(b.amountLabel)}</p><p class="benefit-summary">${esc(b.summary)}</p><p class="benefit-period">${labelDate(b.startDate)} ~ ${labelDate(b.endDate)}${b.endDate ? ' · 예산 소진 시 조기 종료 가능' : ''}</p><div class="benefit-match">${matched.length ? `관심 업소 ${matched.length}곳의 지역 행사 · 적용 확인 필요` : '개별 업소의 혜택 적용은 확인이 필요합니다'}</div><div class="benefit-card-bottom"><span class="source-small">${h.key !== 'ok' ? '최신 조건 확인 필요' : ''}</span><button type="button" class="detail-link" data-benefit="${b.id}">혜택 안내</button></div></article>`;
  }).join('') || '<div class="empty"><h3>조건에 맞는 안내가 없습니다</h3><p>현재 추적 범위에 없을 수 있습니다. 해당 지역에 혜택이 없다는 뜻은 아닙니다.</p><button type="button" class="secondary" data-mode="all">전체 안내 보기</button></div>';
  if (showOnnuri) {
    if (!entries.length) $('benefit-cards').innerHTML = '';
    $('benefit-cards').insertAdjacentHTML('afterbegin', `<article class="benefit-card"><div class="benefit-card-top"><span>온누리상품권</span><span class="benefit-badge">이용 안내</span></div><h3>온누리상품권 구매 혜택</h3><p class="benefit-amount">구매·충전 할인과 환급 행사</p><p class="benefit-summary">현재 할인율과 구매 한도는 공식 안내에서 확인하세요.</p><div class="benefit-card-bottom"><span class="source-small">전국 안내 · 업소 가맹 여부 별도 확인</span><a class="detail-link" href="${ONNURI_LINKS.guide}" target="_blank" rel="noopener noreferrer">온누리 확인하기</a></div></article>`);
  }
  document.querySelectorAll('[data-mode]').forEach(button => { const active = button.dataset.mode === mode; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); });
}
function openPreferences() {
  const regions = [...new Set(shops.map(s => s.region))].sort((a, b) => a.localeCompare(b, 'ko'));
  $('preference-regions').innerHTML = regions.map(r => `<label><input type="checkbox" name="interest-region" value="${esc(r)}"${prefs.regions.includes(r) ? ' checked' : ''}><span>${esc(r)}</span></label>`).join('');
  $('preference-payments').innerHTML = PAYMENTS.map(([id, label]) => `<label><input type="checkbox" name="payment" value="${id}"${prefs.payments.includes(id) ? ' checked' : ''}><span>${esc(label)}</span></label>`).join('');
  $('payment-option-query').value = '';
  filterPaymentOptions();
  $('preferences-dialog').showModal();
}
function filterPaymentOptions() {
  const regions = [...document.querySelectorAll('[name="interest-region"]:checked')].map(e => e.value);
  const allowed = new Set(currencySearch(currencies, { regions }).map(c => c.id));
  const q = $('payment-option-query').value.trim().toLowerCase();
  $('preference-payments').querySelectorAll('label').forEach(label => {
    const input = label.querySelector('input');
    const local = currencies.some(c => c.id === input.value);
    label.hidden = ((local && !allowed.has(input.value) && !input.checked) || !label.textContent.toLowerCase().includes(q));
  });
}
function bind() {
  $('preference-regions').addEventListener('change', filterPaymentOptions);
  $('payment-option-query').addEventListener('input', filterPaymentOptions);
  $('benefits-nav').onclick = () => setView('benefits');
  $('browse').addEventListener('click', () => setView('shops'));
  $('saved').addEventListener('click', () => setView('shops'));
  $('open-preferences').onclick = openPreferences;
  $('close-preferences').onclick = () => $('preferences-dialog').close();
  $('close-benefit-dialog').onclick = () => $('benefit-dialog').close();
  dismissOnBackdrop($('benefit-dialog'));
  dismissOnBackdrop($('preferences-dialog'));
  $('preferences-form').onsubmit = event => {
    event.preventDefault();
    prefs = { regions: [...document.querySelectorAll('[name="interest-region"]:checked')].map(e => e.value), payments: [...document.querySelectorAll('[name="payment"]:checked')].map(e => e.value) };
    storage('preferences', prefs); $('preferences-dialog').close(); render();
    $('benefit-feedback').textContent = '관심 설정을 저장했습니다.';
  };
  $('clear-preferences').onclick = () => { $('preferences-form').querySelectorAll('input[type="checkbox"]').forEach(i => i.checked = false); filterPaymentOptions(); };
  document.addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button) return;
    if (button.dataset.mode) { mode = button.dataset.mode; render(); }
    if (button.dataset.benefit) detail(button.dataset.benefit);
    if (button.id === 'retry-benefits') load();
  });
  window.addEventListener('goodprice:shops', event => { shops = event.detail.shops; shopMeta = event.detail.meta; favoriteIds = event.detail.favorites; render(); });
  window.addEventListener('goodprice:favorites', event => { favoriteIds = event.detail; render(); });
}
async function load() {
  try {
    const response = await fetch('data/benefits.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('혜택 자료 없음');
    const value = await response.json();
    if (!Array.isArray(value.benefits) || !Array.isArray(value.sources) || !Array.isArray(value.events)) throw new Error('형식 오류');
    try { const r = await fetch('data/eligibility.json', { cache: 'no-store' }); auditData = r.ok ? await r.json() : null; } catch { auditData = null; }
    currencies = await loadCurrencies();
    PAYMENTS = paymentChoices(BASE_PAYMENTS, currencies);
    data = value; sourceById = new Map(data.sources.map(s => [s.id, s])); render();
  } catch {
    $('benefit-cards').innerHTML = '<div class="empty"><h3>혜택 자료를 불러오지 못했습니다</h3><p>업소 검색은 계속 사용할 수 있습니다.</p><button type="button" class="secondary" id="retry-benefits">다시 불러오기</button></div>';
  }
}
bind(); load();
// Re-evaluate deadlines after midnight, including when returning to a background tab.
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
setInterval(() => { if (!document.hidden && !$('benefit-section').hidden) render(); }, 60000);
export function shopBenefitsHTML(shop) {
  if (!data) return '<p class="source-small"> 혜택 자료를 아직 불러오지 못했습니다. </p>';
  const candidates = benefitsForShop(shop, data.benefits).filter(b => timing(b).key !== 'ended').map(b => ({ b, state: membership(shop, b, auditData, shopMeta, sourceById.get(b.sourceId)) }));
  return `<section class="shop-benefit-links"><h3>관련 혜택</h3>${candidates.map(({b, state}) => `<button class="candidate-link" type="button" data-benefit="${esc(b.id)}"><span>${esc(b.title)}</span><small>${esc(b.amountLabel)} · ${state === 'listed' ? '공식 대상 명단 포함 · 결제조건 확인' : state === 'excluded' ? '공식 명단상 미가맹' : '업소 적용 확인 필요'}</small></button>`).join('') || '<p class="source-small">현재 등록된 관련 혜택이 없습니다.</p>'}</section>`;
}
export { setView };
