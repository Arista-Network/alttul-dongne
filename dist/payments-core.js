import { CHECK_MAX_AGE_MS } from './core.js';

export const ONNURI_LINKS = {
  guide: 'https://www.onnuri.gift/voucher',
  stores: 'https://www.onnuri.gift/place/place-search',
  notices: 'https://www.onnuri.gift/news/notice'
};
export const key = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
export function currencySearch(entries, { regions = [], query = '' } = {}) {
  const q = key(query);
  return entries.filter(c => (!regions.length || regions.includes(c.region)) && (!q || key(c.name + c.issuer + c.region).includes(q)));
}
export function currenciesForShop(shop, entries) {
  return entries.filter(c => c.region === shop.region && (c.issuer === shop.region || c.issuer === shop.district || shop.district.startsWith(c.issuer + ' ')));
}
export function searchOnnuri(entries, { regions = [], query = '', type = 'digital' } = {}) {
  const q = key(query);
  if (!q && !regions.length) return [];
  return entries.filter(r => (!regions.length || regions.includes(r[2])) && (type === 'all' || r[type === 'paper' ? 4 : 5] === 1) && (!q || key(r[0] + ' ' + r[1] + ' ' + r[3]).includes(q)));
}
export function paymentChoices(base, currencies) {
  const names = new Map(base);
  for (const c of currencies) names.set(c.id, c.name);
  return [...names];
}
export function paymentDataFresh(meta, at = new Date()) {
  const age = at.getTime() - Date.parse(meta?.lastSuccessAt);
  return meta?.state === 'ok' && Number.isFinite(age) && age >= -300000 && age <= CHECK_MAX_AGE_MS;
}
