import { CHECK_MAX_AGE_MS, filterShops, matchingMenus, relevantPrice } from './core.js';
import { shopBenefitsHTML } from './benefits.js';
import { loadCurrencies, loadShopPaymentMatches, paymentBadges, shopPaymentHTML } from './payments.js';
import { mapLinks } from './links.js';
import { dismissOnBackdrop } from './dialogs.js';
const $ = id => document.getElementById(id);
const money = value => value === null ? '가격 미기재' : value.toLocaleString('ko-KR') + '원';
const date = value => value ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', ...(value.includes('T') ? { timeStyle: 'short', timeZone: 'Asia/Seoul' } : {}) }).format(new Date(value.includes('T') ? value : value + 'T00:00:00+09:00')) : '기록 없음';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
function readIds(key) { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return new Set(Array.isArray(v) ? v.filter(x => typeof x === 'string') : []); } catch { return new Set(); } }
const state = { query: '', regions: new Set(), district: '', category: '', budget: '', sort: 'name', savedOnly: false, favorites: readIds('goodprice:favorites'), comparison: readIds('goodprice:compare'), page: 1 };
let shops = [], meta, status, filtered = [], toastTimer, loaded = false;
const PAGE_SIZE = 24;
function persist(key, ids) { try { localStorage.setItem('goodprice:' + key, JSON.stringify([...ids])); } catch { toast('브라우저 저장 공간을 사용할 수 없어 이번 화면에서만 유지됩니다.'); } }
function toast(text) { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 3500); }
function mapActions(shop, compact = false) {
  const links = mapLinks(shop, window.location.origin);
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  return `<div class="map-actions${compact ? ' compact' : ''}"><div class="modal-actions"><a class="secondary link-button map-kakao" href="${escape(links.kakao)}" target="_blank" rel="noopener noreferrer">카카오맵</a><a class="secondary link-button map-naver" href="${escape(links.naver)}" target="_blank" rel="noopener noreferrer">네이버지도</a></div>${mobile && !compact ? `<div class="map-app-actions"><a href="${escape(links.kakaoApp)}">카카오맵 앱 열기</a><a href="${escape(links.naverApp)}">네이버지도 앱 열기</a></div><p class="source-small">앱이 열리지 않으면 위 웹 지도 버튼을 이용해 주세요.</p>` : ''}</div>`;
}
function modal(content) { $('modal-content').innerHTML = content; if (!$('modal').open) $('modal').showModal(); }
function badge(category) { return ['미용업', '이용업'].includes(category) ? '✂' : ['세탁업', '숙박업', '목욕업', '기타비요식업'].includes(category) ? '◇' : '◉'; }
function menuHTML(menu, highlight = false) { return `<li${highlight ? ' class="menu-match"' : ''}><span>${escape(menu.name)}</span><strong>${escape(menu.price === null && menu.rawPrice ? menu.rawPrice + ' · 확인 필요' : money(menu.price))}</strong></li>`; }
function render() {
  if (!loaded) return;
  filtered = filterShops(shops, state);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  state.page = Math.min(state.page, pages);
  $('result-count').textContent = filtered.length.toLocaleString('ko-KR');
  $('view-caption').textContent = state.savedOnly ? '내 브라우저에 저장한 관심 업소' : state.regions.size ? [...state.regions].join(' · ') : '전국의 좋은 가격을 모았습니다';
  $('saved-count').textContent = state.favorites.size;
  $('saved').classList.toggle('active', state.savedOnly);
  $('saved').setAttribute('aria-pressed', String(state.savedOnly));
  $('browse').classList.toggle('active', !state.savedOnly);
  $('cards').setAttribute('aria-busy', 'false');
  $('cards').innerHTML = filtered.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE).map(shop => {
    const matches = matchingMenus(shop, state.query);
    const menus = [...matches, ...shop.menus.filter(m => !matches.includes(m))].slice(0, 3);
    return `<article class="shop-card"><div class="card-top"><span class="category-badge"><span aria-hidden="true">${badge(shop.category)}</span> ${escape(shop.category)}</span><button class="favorite icon-button${state.favorites.has(shop.id) ? ' selected' : ''}" data-favorite="${shop.id}" type="button" aria-label="${escape(shop.name)} 관심 업소" aria-pressed="${state.favorites.has(shop.id)}">${state.favorites.has(shop.id) ? '♥' : '♡'}</button></div><p class="location">${escape(shop.region)} · ${escape(shop.district)}</p><h3><button class="title-button" data-detail="${shop.id}" type="button">${escape(shop.name)}</button></h3><p class="address">${escape(shop.address)}</p>${paymentBadges(shop)}<div class="menu-heading"><span>${state.query && matches.length ? '검색한 메뉴 기준 최저가' : '등록 메뉴 기준 최저가'}</span><strong>${money(relevantPrice(shop, state.query))}</strong></div><ul class="menu-list">${menus.length ? menus.map(menu => menuHTML(menu, Boolean(state.query && matches.includes(menu)))).join('') : '<li class="no-menu">등록된 메뉴 정보가 없습니다.</li>'}</ul><div class="card-bottom"><label class="compare-check"><input type="checkbox" data-compare="${shop.id}" ${state.comparison.has(shop.id) ? 'checked' : ''}> 비교 담기</label><button class="detail-link" data-detail="${shop.id}" type="button">상세 보기</button></div></article>`;
  }).join('') || `<div class="empty"><span aria-hidden="true">⌕</span><h3>${state.savedOnly ? '조건에 맞는 관심 업소가 없습니다' : '조건에 맞는 업소가 없습니다'}</h3><p>${state.savedOnly ? '하트를 눌러 업소를 저장하거나 필터를 초기화해 보세요.' : '지역, 검색어 또는 메뉴 예산을 바꿔 보세요. 가격이 없는 메뉴는 예산 검색에서 제외됩니다.'}</p><button class="secondary" id="empty-reset" type="button">필터 초기화</button></div>`;
  $('pagination').hidden = pages <= 1;
  $('prev').disabled = state.page === 1;
  $('next').disabled = state.page === pages;
  $('page-info').textContent = `${state.page} / ${pages} 페이지`;
  updateCompare();
  window.dispatchEvent(new CustomEvent('goodprice:favorites', { detail: state.favorites }));
}
function updateCompare() {
  const selected = shops.filter(s => state.comparison.has(s.id));
  $('compare-bar').hidden = !selected.length;
  document.body.classList.toggle('has-compare', Boolean(selected.length));
  $('compare-count').textContent = `${selected.length}곳 선택`;
  $('compare-names').textContent = selected.map(s => s.name).join(' · ');
}
function renderRegions() {
  const counts = new Map();
  shops.forEach(s => counts.set(s.region, (counts.get(s.region) || 0) + 1));
  $('region-options').innerHTML = [...counts].sort(([a], [b]) => a.localeCompare(b, 'ko')).map(([region, count]) => `<label><input type="checkbox" value="${escape(region)}"${state.regions.has(region) ? ' checked' : ''}><span>${escape(region)}</span><small>${count.toLocaleString('ko-KR')}</small></label>`).join('');
  $('region-count').textContent = state.regions.size ? `${state.regions.size}개 지역` : '전국';
  $('selected-regions').innerHTML = [...state.regions].map(r => `<button type="button" data-remove-region="${escape(r)}">${escape(r)} <span aria-hidden="true">×</span><span class="sr-only"> 선택 해제</span></button>`).join('');
  const available = [...new Set(shops.filter(s => state.regions.has(s.region)).map(s => s.district).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  if (state.regions.size !== 1 || !available.includes(state.district)) state.district = '';
  $('district').disabled = state.regions.size !== 1;
  $('district').title = state.regions.size !== 1 ? '지역을 한 곳 선택하면 시·군·구를 선택할 수 있습니다' : '';
  $('district').innerHTML = '<option value="">전체</option>' + available.map(d => `<option${state.district === d ? ' selected' : ''}>${escape(d)}</option>`).join('');
}
function refresh() { state.page = 1; render(); }
function reset() { Object.assign(state, { query: '', district: '', category: '', budget: '', sort: 'name', page: 1 }); state.regions.clear(); $('query').value = ''; for (const key of ['category', 'budget', 'sort']) $(key).value = state[key]; renderRegions(); render(); }
function showDetail(id) {
  const shop = shops.find(s => s.id === id); if (!shop) return;
  modal(`<p class="location">${escape(shop.region)} · ${escape(shop.district)} · ${escape(shop.category)}</p><h2>${escape(shop.name)}</h2><p class="modal-intro">${escape(shop.address)}</p>${mapActions(shop)}<button class="text-button" data-copy="${shop.id}" type="button">주소 복사</button><h3>메뉴·가격</h3><ul class="menu-list detail-menus">${shop.menus.length ? shop.menus.map(m => menuHTML(m)).join('') : '<li>등록된 메뉴 정보가 없습니다.</li>'}</ul><p class="source-small">${date(meta.referenceDate)} 기준 · 방문 전 가격과 영업 여부를 확인해 주세요.</p>${shopPaymentHTML(shop)}${shopBenefitsHTML(shop)}`);
}
function showComparison() {
  const selected = shops.filter(s => state.comparison.has(s.id));
  if (!selected.length) return;
  modal(`<h2>선택한 업소 비교</h2><p class="modal-intro">품목·인분·수량이 같은지 살펴보세요.</p><div class="comparison-grid">${selected.map(shop => `<article><p class="location">${escape(shop.region)} · ${escape(shop.district)}</p><h3>${escape(shop.name)}</h3><p>${escape(shop.category)}</p><ul class="menu-list">${shop.menus.map(m => menuHTML(m)).join('') || '<li>메뉴 미기재</li>'}</ul>${mapActions(shop, true)}</article>`).join('')}</div><p class="source-small">${date(meta.referenceDate)} 기준</p>`);
}
document.addEventListener('click', async event => {
  const button = event.target.closest('button'); if (!button) return;
  if (button.dataset.favorite) {
    const id = button.dataset.favorite;
    state.favorites.has(id) ? state.favorites.delete(id) : state.favorites.add(id);
    persist('favorites', state.favorites); render();
    // Rendering cards replaces the focused button; restore keyboard focus.
    document.querySelector(`[data-favorite="${id}"]`)?.focus({ preventScroll: true });
  }
  if (button.dataset.detail) showDetail(button.dataset.detail);
  if (button.dataset.removeRegion) { state.regions.delete(button.dataset.removeRegion); renderRegions(); refresh(); }
  if (button.dataset.copy) {
    const shop = shops.find(s => s.id === button.dataset.copy);
    try { await navigator.clipboard.writeText(shop.address); toast('주소를 복사했습니다.'); } catch { toast('주소 복사를 사용할 수 없습니다. 상세 화면의 주소를 선택해 주세요.'); }
  }
  if (button.id === 'empty-reset') reset();
});
$('cards').addEventListener('change', event => {
  const id = event.target.dataset.compare; if (!id) return;
  if (event.target.checked && state.comparison.size >= 3) { event.target.checked = false; toast('한 번에 3곳까지 비교할 수 있습니다.'); return; }
  event.target.checked ? state.comparison.add(id) : state.comparison.delete(id);
  persist('compare', state.comparison); updateCompare();
});
$('region-options').addEventListener('change', event => { const input = event.target; if (input.type !== 'checkbox') return; input.checked ? state.regions.add(input.value) : state.regions.delete(input.value); renderRegions(); refresh(); });
$('clear-regions').onclick = () => { state.regions.clear(); renderRegions(); refresh(); };
$('search-form').onsubmit = event => { event.preventDefault(); state.query = $('query').value.trim(); refresh(); };
let searchTimer;
$('query').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.query = $('query').value.trim(); refresh(); }, 180); });
for (const key of ['district', 'category', 'budget', 'sort']) $(key).onchange = () => { state[key] = $(key).value; refresh(); };
$('reset').onclick = reset;
$('saved').onclick = () => { state.savedOnly = !state.savedOnly; refresh(); };
$('browse').onclick = () => { state.savedOnly = false; refresh(); };

$('close-modal').onclick = () => $('modal').close();
dismissOnBackdrop($('modal'));
document.addEventListener('click', event => { if (!event.target.closest('#region-picker')) $('region-picker').open = false; });
document.addEventListener('keydown', event => { if (event.key === 'Escape') $('region-picker').open = false; });
$('clear-compare').onclick = () => { state.comparison.clear(); persist('compare', state.comparison); render(); };
$('open-compare').onclick = showComparison;
for (const [id, delta] of [['prev', -1], ['next', 1]]) $(id).onclick = () => { state.page += delta; render(); $('results').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('results').focus({ preventScroll: true }); };
async function load() {
  try {
    const response = await fetch('data/shops.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('data unavailable');
    const data = await response.json();
    if (!Array.isArray(data.shops) || !data.meta?.referenceDate) throw new Error('invalid data');
    shops = data.shops; meta = data.meta;
    await Promise.all([loadCurrencies(), loadShopPaymentMatches(meta.sourceSha256), (async () => {
      try { const r = await fetch('data/status.json', { cache: 'no-store' }); if (r.ok) status = await r.json(); } catch { /* data remains available */ }
    })()]);
    const ids = new Set(shops.map(s => s.id));
    state.favorites = new Set([...state.favorites].filter(id => ids.has(id)));
    state.comparison = new Set([...state.comparison].filter(id => ids.has(id)).slice(0, 3));
    const age = status?.lastSuccessAt ? Date.now() - Date.parse(status.lastSuccessAt) : Infinity;
    if (status?.state === 'error' || age > CHECK_MAX_AGE_MS) { $('health').hidden = false; $('health').textContent = '일부 정보의 업데이트가 늦어지고 있습니다. 방문 전 확인해 주세요.'; }
    const categories = [...new Set(shops.map(s => s.category))].sort((a, b) => a.localeCompare(b, 'ko'));
    $('category').innerHTML += categories.map(c => `<option>${escape(c)}</option>`).join('');
    loaded = true; window.dispatchEvent(new CustomEvent('goodprice:shops', { detail: { shops, meta, favorites: state.favorites } })); renderRegions(); render();
  } catch {
    $('cards').setAttribute('aria-busy', 'false');
    $('cards').innerHTML = '<div class="empty"><h3>공식 데이터를 불러오지 못했습니다</h3><p>연결을 확인하고 다시 시도해 주세요. 임의의 예시 데이터는 표시하지 않습니다.</p><button id="retry" class="primary" type="button">다시 불러오기</button></div>';
    $('retry').onclick = load;
  }
}
load();
