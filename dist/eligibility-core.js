import { CHECK_MAX_AGE_MS } from './core.js';
import { sourceHealth, shopInScope } from './benefits-core.js';

// Inclusion in a dated official list is evidence, not a payment guarantee.
export function membership(shop, benefit, audit, shopMeta, noticeSource, at = new Date()) {
  if (!shopInScope(shop, benefit)) return 'outside';
  const meta = audit?.meta;
  if (!meta?.shopsSha256 || meta.shopsSha256 !== shopMeta?.sourceSha256 || meta.benefitTerms?.[benefit.id] !== benefit.termsFingerprint || sourceHealth(noticeSource, at).key !== 'ok') return 'unverified';
  const relation = audit.relations?.[benefit.id]?.[shop.id];
  const list = audit.sources?.find(s => s.id === relation?.listId && s.benefitIds?.includes(benefit.id));
  const age = at.getTime() - Date.parse(list?.checkedAt);
  if (!list || list.state !== 'ok' || !Number.isFinite(age) || age < -300000 || age > CHECK_MAX_AGE_MS) return 'unverified';
  return ['listed', 'excluded'].includes(relation?.state) ? relation.state : 'unverified';
}
