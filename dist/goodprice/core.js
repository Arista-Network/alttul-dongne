// 공공데이터포털 착한가격업소 현황은 분기(3개월)마다 갱신되는 파일데이터다.
// 앱에 묶인 정적 자료라 '내려받은 지 며칠 지났는지'는 신선도와 무관하므로,
// 공식 자료 기준일(referenceDate)이 9개월을 넘길 때만 오래된 자료로 본다.
const NINE_MONTHS_MS = 275 * 86400000;
export const DATA_MAX_AGE_MS = NINE_MONTHS_MS;
// 결제수단·혜택 안내 자료(benefits/payments/eligibility)의 기준 시각 검사에도 같은 기준을 쓴다.
export const CHECK_MAX_AGE_MS = NINE_MONTHS_MS;

export const norm = value => String(value || '').normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, ' ').trim();
export function matchingMenus(shop, query) {
  const q = norm(query);
  return q ? shop.menus.filter(menu => norm(menu.name).includes(q)) : shop.menus;
}
export function relevantPrice(shop, query) {
  const menuMatches = matchingMenus(shop, query);
  const menus = menuMatches.length ? menuMatches : shop.menus;
  const values = menus.map(menu => menu.price).filter(value => Number.isFinite(value) && value > 0);
  return values.length ? Math.min(...values) : null;
}
export function filterShops(shops, state) {
  const q = norm(state.query);
  const selected = shops.filter(shop => {
    if (state.regions.size && !state.regions.has(shop.region)) return false;
    if (state.district) {
      const [region, district] = state.district.includes('|') ? state.district.split('|') : ['', state.district];
      if ((region && shop.region !== region) || shop.district !== district) return false;
    }
    if (state.category && shop.category !== state.category) return false;
    if (state.savedOnly && !state.favorites.has(shop.id)) return false;
    if (q && !norm([shop.name, shop.address, shop.region, shop.district, ...shop.menus.map(m => m.name)].join(' ')).includes(q)) return false;
    const price = relevantPrice(shop, q);
    if (state.budget && (price === null || price > Number(state.budget))) return false;
    return true;
  });
  if (state.sort !== 'name') selected.sort((a, b) => {
    const pa = relevantPrice(a, q), pb = relevantPrice(b, q);
    if (pa === null) return pb === null ? 0 : 1;
    if (pb === null) return -1;
    return state.sort === 'price-desc' ? pb - pa : pa - pb;
  });
  return selected;
}
