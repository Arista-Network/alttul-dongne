import { CHECK_MAX_AGE_MS } from './core.js';

export const PAYMENTS = [
  ['uijeongbu', '의정부사랑카드'], ['anyang', '안양사랑페이'], ['onnuri', '디지털 온누리상품권'],
  ['shinhan', '신한카드'], ['kb', 'KB국민카드'], ['nh', 'NH농협카드'], ['lotte', '롯데카드'],
  ['bc', 'BC카드'], ['samsung', '삼성카드'], ['woori', '우리카드'], ['hana', '하나카드'], ['hyundai', '현대카드']
];
export function koreanToday(at = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}
export function timing(benefit, today = koreanToday()) {
  if (benefit.endDate && benefit.endDate < today) return { key: 'ended', label: '기간 종료', days: -1 };
  if (benefit.startDate && benefit.startDate > today) return { key: 'upcoming', label: '시작 예정', days: null };
  if (!benefit.endDate) return { key: 'unknown', label: '기간 확인 필요', days: null };
  const days = Math.round((Date.parse(benefit.endDate + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
  return { key: days <= 7 ? 'deadline' : 'scheduled', label: days === 0 ? '예정 마감 오늘' : days <= 7 ? `예정 마감 D-${days}` : '공고상 기간 내', days };
}
export function sourceHealth(source, at = new Date()) {
  if (!source || source.state === 'error') return { key: 'error', label: '원문 확인 실패' };
  if (source.state !== 'ok' || !source.reviewedFingerprint || source.fingerprint !== source.reviewedFingerprint) return { key: 'review', label: '원문 변경·검토 필요' };
  const age = at.getTime() - Date.parse(source.lastSuccessAt);
  if (!Number.isFinite(age) || age < -300000 || age > CHECK_MAX_AGE_MS) return { key: 'stale', label: '갱신 확인 필요' };
  return { key: 'ok', label: '원문 대조 완료' };
}
export function shopInScope(shop, benefit) {
  if (benefit.regions.length && !benefit.regions.includes(shop.region)) return false;
  return !benefit.districts.length || benefit.districts.some(d => shop.district === d || shop.district.startsWith(d + ' '));
}
export function interested(benefit, preferences, favorites) {
  const hasRegion = preferences.regions.length > 0;
  const hasFavorites = favorites.length > 0;
  const locationMatch = (!benefit.regions.length || preferences.regions.some(r => benefit.regions.includes(r))) || favorites.some(s => shopInScope(s, benefit));
  const paymentMatch = !preferences.payments.length || !benefit.paymentIds.length || preferences.payments.some(p => benefit.paymentIds.includes(p));
  return ((!hasRegion && !hasFavorites) || locationMatch) && paymentMatch;
}
export function benefitsForShop(shop, benefits) {
  return benefits.filter(b => shopInScope(shop, b)); // candidate only, never an eligibility assertion
}
export function selectBenefits(data, preferences, favorites, mode, today = koreanToday()) {
  return data.benefits.filter(b => {
    const t = timing(b, today);
    if (mode === 'all') return true;
    if (!interested(b, preferences, favorites)) return false;
    if (mode === 'ended') return t.key === 'ended';
    if (t.key === 'ended') return false;
    if (mode === 'deadline') return t.key === 'deadline';
    return true;
  }).sort((a, b) => {
    const ta = timing(a, today), tb = timing(b, today);
    if (ta.key === 'ended' && tb.key !== 'ended') return 1;
    if (tb.key === 'ended' && ta.key !== 'ended') return -1;
    return (a.endDate || '9999').localeCompare(b.endDate || '9999');
  });
}
