export function mapLinks(shop, origin = 'https://goodprice.example') {
  const query = encodeURIComponent(`${shop.name} ${shop.address}`.trim());
  return {
    kakao: `https://map.kakao.com/link/search/${query}`,
    naver: `https://map.naver.com/p/search/${query}`,
    kakaoApp: `kakaomap://search?q=${query}`,
    naverApp: `nmap://search?query=${query}&appname=${encodeURIComponent(origin)}`
  };
}

// Only publicly verified destinations. No invented issuer app schemes.
export function benefitApp(benefit) {
  if (!benefit.paymentIds.some(id => ['uijeongbu', 'anyang'].includes(id))) return null;
  return {
    name: '경기지역화폐',
    official: 'https://www.gmoney.or.kr/',
    android: 'https://play.google.com/store/apps/details?id=gov.gyeonggi.ggcard',
    ios: 'https://apps.apple.com/kr/app/id1451774088'
  };
}
