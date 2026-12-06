// A scheduled weekly check can be delayed by a day.
export const CHECK_MAX_AGE_MS = 8 * 86400000;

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
    if (state.district && shop.district !== state.district) return false;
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
