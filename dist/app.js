const view = document.querySelector('#view');
const provinceNames = '서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주 전남광주통합특별시'.split(' ');
const fullNames = '서울특별시 부산광역시 대구광역시 인천광역시 광주광역시 대전광역시 울산광역시 세종특별자치시 경기도 강원특별자치도 충청북도 충청남도 전북특별자치도 전라남도 경상북도 경상남도 제주특별자치도 전남광주통합특별시'.split(' ');
const embed = { events: 'local-events', shops: 'goodprice', spaces: 'public-facilities' };
const REGION_KEY = 'gonggongmoa:regions';
const DISTRICT_KEY = 'gonggongmoa:district';
const provinceLabel = name => ({ '전남광주통합특별시': '전남·광주', '경기': '경기', '강원': '강원' }[name] || name);
const fullNameOf = name => {
  const index = provinceNames.indexOf(name);
  return index > -1 ? fullNames[index] : name;
};
const regionStore = {};
try { Object.assign(regionStore, JSON.parse(localStorage.getItem(REGION_KEY) || '{}')); } catch {}
if (typeof regionStore.shared !== 'string') {
  // 1.1.8 이하에서 탭별로 저장해 둔 값 중 하나를 이어받는다(값이 하나뿐이던 사용자는 그대로 유지).
  const inherited = ['shops', 'spaces', 'events', 'support', 'home'].map(key => regionStore[key]).find(Boolean) || '';
  let legacy = '';
  try { legacy = localStorage.getItem('neighborhood:region') || ''; } catch {}
  regionStore.shared = inherited || legacy;
}
const persistRegions = () => {
  for (const key of ['home', 'events', 'shops', 'spaces', 'support']) regionStore[key] = regionStore.shared;
  try { localStorage.setItem(REGION_KEY, JSON.stringify(regionStore)); } catch {}
};
// 콜드 스타트(앱을 완전히 껐다 켬)에서 GPS 로 잡힌 지역은 남기지 않는다.
// 사용자가 직접 고른 지역(source: 'manual')은 그대로 이어서 쓴다.
if (window.gonggongmoaColdStart && regionStore.source === 'gps') {
  regionStore.shared = '';
  regionStore.source = '';
  persistRegions();
  // GPS 로 찾은 시·군·구도 함께 지운다(헤더에 동네 이름이 남지 않도록).
  try { localStorage.removeItem(DISTRICT_KEY); } catch {}
}
let activeRegionKey = 'shared';
const region = {
  get value() { return regionStore.shared || ''; },
  set value(value) {
    regionStore.shared = value || '';
    regionStore.source = value ? 'manual' : '';
    persistRegions();
    setSharedDistrict('');
  },
};
let myPlace = null;
try { myPlace = JSON.parse(localStorage.getItem('gonggongmoa:place') || 'null'); } catch {}
let sharedDistrict = '';
try { sharedDistrict = localStorage.getItem(DISTRICT_KEY) || ''; } catch {}
function setSharedDistrict(district) {
  sharedDistrict = district || '';
  try {
    if (sharedDistrict) localStorage.setItem(DISTRICT_KEY, sharedDistrict);
    else localStorage.removeItem(DISTRICT_KEY);
  } catch {}
}
let districtRequest = { key: '', district: '' };
const titles = { home: '둘러보기', all: '전체 카테고리', support: '지원사업', free: '무료로 이용하기', events: '행사마당', shops: '착한가격', spaces: '동네공간', classes: '강좌·체험', convenience: '주변 편의', nearby: '주변', training: '국비교육' };
const resources = {
  training: 'https://m.work24.go.kr/hr/a/a/1100/trnnCrsInf2.do?action=trnnCrsInf2Post.do&programMenuIdentification=EBG020000000310',
};
const datasets = new Map();
const todayInKorea = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const tabRegionKey = () => 'shared';
let tab;
let freeOnly = false;
let providerQuery = '';
// 1.1.16 — 홈 미리보기에서 고른 다른 지역 행사를 열 때 행사 탭의 지역 필터를 잠시 푼다(?scope=all).
// 또 곧 시작하는 행사를 열면 행사 탭을 '예정된 행사'(stage=future)로 맞춘다.
let eventAllRegions = false;
let eventStageFuture = false;
let frameObserver;
let supportMode = 'gov24';
let rentalMode = false;
let request = 0;
// 1.1.16 — 다중 탭 중분류 허브: 착한가격만 바로 목록, 지원사업·생활시설·행사·강좌는 중분류 카드를 먼저 보여 준다.
let supportHub = false;
let eventsHub = false;
// 1.1.18 — 주변 탭: 지도·목록 보기와 필터 칩 상태(해시 #nearby?filter=…&view=… 에서 읽는다).
let nearbyRoute = { filter: 'all', view: 'map', query: '', free: false };
const NEARBY_FILTER_KEYS = ['all', 'shops', 'parking', 'toilets', 'facilities', 'rental', 'energy'];
// 1.1.16 — 즐겨찾기(관심 사업) · 관심 키워드 · 새 혜택/변경 알림.
const FAVORITES_KEY = 'gonggongmoa:favorites';
const KEYWORDS_KEY = 'gonggongmoa:interest-keywords';
const SEEN_KEY = 'gonggongmoa:seen-benefits';
let favoriteAlerts = { changed: new Map(), fresh: new Map(), total: 0 };
let alertRefreshSeq = 0;

function element(tag, text, parent) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  parent?.append(node);
  return node;
}
function gpsIcon(parent) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'gps-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const parts = [
    ['circle', { cx: '12', cy: '12', r: '6.3' }],
    ['path', { d: 'M12 2v3.4M12 18.6V22M2 12h3.4M18.6 12H22' }],
    ['circle', { cx: '12', cy: '12', r: '1.5', class: 'gps-dot' }],
  ];
  for (const [tag, attrs] of parts) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    svg.append(node);
  }
  parent?.append(svg);
  return svg;
}
// 1.1.15 — 내 조건 칩(⚙) 아이콘.
function gearIcon(parent) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const [tag, attrs] of [
    ['path', { d: 'M4 7h9M17 7h3M4 12h3M11 12h9M4 17h9M17 17h3' }],
    ['circle', { cx: '15', cy: '7', r: '2' }],
    ['circle', { cx: '9', cy: '12', r: '2' }],
    ['circle', { cx: '15', cy: '17', r: '2' }],
  ]) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    svg.append(node);
  }
  parent?.append(svg);
  return svg;
}
// 1.1.10 — '카카오맵 ↗'처럼 글자 화살표를 붙이던 자리를 인라인 SVG(arrow-up-right)로 바꾼다.
function externalIcon(parent) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'ext-icon');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of ['M5.1 10.9 10.9 5.1', 'M6.3 4.5h5.2v5.2']) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  parent?.append(svg);
  return svg;
}
function link(parent, text, url) {
  if (!/^https?:\/\//i.test(url || '')) return;
  const raw = String(text || '');
  const wasArrow = /\s*[↗➚➜→]\s*$/.test(raw);
  const node = element('a', raw.replace(/\s*[↗➚➜→]\s*$/, ''), parent);
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  // 글자 화살표로 외부 링크임을 표시하던 자리는 SVG 아이콘으로 대체한다.
  if (wasArrow) externalIcon(node);
}
function fields(card, entries) {
  for (const [label, value] of entries) if (value) element('p', label + ' · ' + value, card);
}
function factList(parent, entries) {
  const list = element('dl', '', parent);
  list.className = 'program-facts';
  for (const [label, value] of entries) {
    if (!value) continue;
    const group = element('div', '', list);
    element('dt', label, group);
    element('dd', value, group);
  }
  return list.children.length ? list : null;
}
function telLink(parent, phone, label) {
  const digits = String(phone || '').replace(/[^0-9+]/g, '');
  if (digits.length < 8 && !/^1\d{2,3}$/.test(digits)) return null;
  const node = element('a', label || '전화 ' + phone, parent);
  node.href = 'tel:' + digits;
  return node;
}
function mapLinks(parent, query) {
  if (!query || !String(query).trim()) return null;
  const wrap = element('div', '', parent);
  wrap.className = 'map-links';
  link(wrap, '카카오맵 ↗', 'https://map.kakao.com/link/search/' + encodeURIComponent(query));
  link(wrap, '네이버지도 ↗', 'https://map.naver.com/p/search/' + encodeURIComponent(query));
  return wrap;
}
function toast(message, icon) {
  let node = document.querySelector('.toast');
  if (!node) {
    node = element('div', '', document.body);
    node.className = 'toast';
    node.setAttribute('role', 'status');
  }
  node.replaceChildren();
  if (icon === 'gps') gpsIcon(node).classList.add('toast-gps');
  node.append(message);
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 4600);
}
const metroNames = new Set(fullNames);
const provinceAliases = {
  서울: '서울', 부산: '부산', 대구: '대구', 인천: '인천', 광주: '광주', 대전: '대전', 울산: '울산',
  세종: '세종', 경기: '경기', 강원: '강원', 충북: '충북', 충남: '충남', 전북: '전북', 전남: '전남',
  경북: '경북', 경남: '경남', 제주: '제주', 전남광주통합특별시: '전남광주통합특별시',
};
function shortProvince(name) {
  if (!name) return '';
  const index = fullNames.indexOf(name);
  if (index > -1) return provinceNames[index];
  if (provinceAliases[name]) return provinceAliases[name];
  for (const [key, value] of [['세종', '세종'], ['서울', '서울'], ['부산', '부산'], ['대구', '대구'], ['인천', '인천'],
    ['울산', '울산'], ['전남광주', '전남광주통합특별시'], ['광주', '광주'], ['대전', '대전'], ['경기', '경기'],
    ['강원', '강원'], ['충청북', '충북'], ['충청남', '충남'], ['전북', '전북'], ['전라남', '전남'],
    ['경상북', '경북'], ['경상남', '경남'], ['제주', '제주']]) {
    if (name.includes(key)) return value;
  }
  return '';
}
async function jsonWithTimeout(url, milliseconds) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), milliseconds);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function onlinePlace(latitude, longitude) {
  // Nominatim은 CORS 허용 헤더가 없어 WebView fetch가 막혀, 무료·키 없는 BigDataCloud 역지오코딩을 먼저 쓴다.
  const query = new URLSearchParams({ latitude: latitude.toFixed(6), longitude: longitude.toFixed(6), localityLanguage: 'ko' });
  const data = await jsonWithTimeout('https://api.bigdatacloud.net/data/reverse-geocode-client?' + query, 4500);
  if (!data || data.countryCode !== 'KR') return null;
  const province = shortProvince(data.principalSubdivision || '');
  if (!province) return null;
  const admin = (data.localityInfo?.administrative || [])
    .filter(entry => /(시|군|구)$/.test(entry.name || '') && !metroNames.has(entry.name))
    .sort((a, b) => (a.adminLevel || 0) - (b.adminLevel || 0));
  const deepest = admin.at(-1);
  let district = '';
  if (deepest) {
    district = deepest.name;
    if (/구$/.test(district)) {
      const parent = admin.filter(entry => /시$/.test(entry.name) && (entry.adminLevel || 0) < (deepest.adminLevel || 0)).at(-1);
      if (parent) district = parent.name + ' ' + district;
    }
  }
  return { province, district, label: fullNameOf(province) + (district ? ' ' + district : ''), source: 'gps' };
}
let centroids;
async function nearestPlace(latitude, longitude, provinceOnly) {
  try {
    if (!centroids) {
      const response = await fetch('place-centroids.json');
      if (!response.ok) throw new Error('no centroids');
      centroids = (await response.json()).points;
    }
  } catch {
    return null;
  }
  const scale = Math.cos(latitude * Math.PI / 180);
  let best = null;
  let distance = Infinity;
  for (const [province, district, lat, lon] of centroids) {
    if (provinceOnly && province !== provinceOnly) continue;
    const dy = lat - latitude;
    const dx = (lon - longitude) * scale;
    const square = dy * dy + dx * dx;
    if (square < distance) { distance = square; best = { province, district }; }
  }
  if (!best) return null;
  return { ...best, label: fullNameOf(best.province) + (best.district ? ' ' + best.district : ''), source: 'nearest' };
}
async function placeFromCoords(latitude, longitude) {
  const online = await onlinePlace(latitude, longitude);
  if (online?.district) return online;
  const nearest = await nearestPlace(latitude, longitude, online?.province);
  if (online && nearest?.province === online.province && nearest.district) {
    return { ...online, district: nearest.district, label: fullNameOf(online.province) + ' ' + nearest.district };
  }
  return online || (await nearestPlace(latitude, longitude));
}
function requestDistrict(key, district) {
  districtRequest = { key, district: district || '' };
  setSharedDistrict(district || '');
}
function defaultDistrict() {
  // 직접 고른 시·군·구가 있으면 그것이 우선, 없으면 GPS 로 찾은 동네를 쓴다.
  if (sharedDistrict) return sharedDistrict;
  if (myPlace && myPlace.province === region.value) return myPlace.district || '';
  return '';
}
function currentDistrict() {
  if (districtRequest.key === activeRegionKey && districtRequest.district) return districtRequest.district;
  return defaultDistrict();
}
function applyDistrict(select) {
  const wanted = currentDistrict();
  if (!wanted) return;
  const match = [...select.options].find(option => option.value === wanted ||
    option.value.split('|')[1] === wanted || option.dataset.name === wanted);
  if (match) {
    select.value = match.value;
    if (districtRequest.key === activeRegionKey) requestDistrict('', '');
  }
}
function headerRegionText(full) {
  const district = currentDistrict();
  if (full) {
    if (district) return (region.value ? fullNameOf(region.value) + ' ' : '') + district;
    return region.value ? fullNameOf(region.value) : '전국';
  }
  // 당근처럼 왼쪽 위에는 동네 이름만 짧게 보여 준다(시·군·구 → 없으면 시·도).
  if (district) return district;
  return region.value ? fullNameOf(region.value) : '전국';
}
function requestPlace(button) {
  if (!navigator.geolocation) {
    toast('이 기기에서는 위치 기능을 쓸 수 없어요. 지역을 직접 골라 주세요.');
    return;
  }
  const label = button && button.querySelector ? button.querySelector('.locate-label') : null;
  if (button && button.dataset.busy) return;
  if (button) {
    button.dataset.busy = '1';
    button.disabled = true;
  }
  if (label) label.textContent = '위치 확인 중…';
  const restore = () => {
    if (!button) return;
    delete button.dataset.busy;
    button.disabled = false;
    if (label) label.textContent = '내 위치';
  };
  const timeout = setTimeout(() => restore(), 16000);
  navigator.geolocation.getCurrentPosition(async position => {
    try {
      const place = await placeFromCoords(position.coords.latitude, position.coords.longitude);
      if (!place) {
        toast('현재 위치를 지역으로 확인하지 못했어요. 지역을 직접 골라 주세요.');
        return;
      }
      applyPlace(place);
      toast(place.label + ' 기준으로 불러왔어요', 'gps');
    } finally {
      clearTimeout(timeout);
      restore();
    }
  }, error => {
    clearTimeout(timeout);
    restore();
    toast(error && error.code === 1
      ? '위치 권한이 꺼져 있어요. 설정에서 위치 접근을 허용한 뒤 다시 눌러 주세요.'
      : '현재 위치를 확인하지 못했어요. 지역을 직접 골라 주세요.');
  }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
}
function applyPlace(place) {
  myPlace = place;
  try { localStorage.setItem('gonggongmoa:place', JSON.stringify(place)); } catch {}
  // 내 위치로 찾은 지역도 모든 탭에 함께 적용한다(출처는 gps 로 남겨 콜드 스타트 때 지운다).
  regionStore.shared = place.province || '';
  regionStore.source = 'gps';
  persistRegions();
  requestDistrict(activeRegionKey, place.district);
  render();
}
function districtChoices(select, rows, provinceName) {
  select.replaceChildren(new Option('시·군·구 전체', ''));
  select.disabled = false;
  const seen = new Map();
  for (const row of rows) {
    if (!row.district || (provinceName && row.region !== provinceName)) continue;
    const label = provinceName ? row.district : row.region + ' ' + row.district;
    const value = provinceName ? row.district : row.region + '|' + row.district;
    if (!seen.has(label)) seen.set(label, value);
  }
  for (const [label, value] of [...seen].sort((a, b) => a[0].localeCompare(b[0], 'ko'))) {
    select.add(new Option(label, value));
  }
}
function districtMatches(row, value) {
  if (!value) return true;
  return value.includes('|') ? row.region + '|' + row.district === value : row.district === value;
}
const courseTopics = [
  ['공예·만들기', /손\s*바느질|바느질|뜨개|재봉|자수|퀼트|가죽공예|공예|도예|목공|라탄|캘리그라피/],
  ['운동·건강', /요가|필라테스|수영|체조|스트레칭|댄스|배드민턴|탁구|걷기|건강/],
  ['디지털', /스마트폰|컴퓨터|코딩|챗GPT|디지털|엑셀|영상편집|인공지능/i],
  ['언어·인문', /영어|중국어|일본어|한글|독서|문학|인문|역사|글쓰기/],
  ['음악·미술', /피아노|기타\s*연주|노래|합창|악기|음악|미술|수채화|드로잉/],
  ['요리·생활', /요리|베이킹|제과|제빵|바리스타|정리수납|반찬/],
];
const courseTopic = name => courseTopics.find(([, pattern]) => pattern.test(name))?.[0] || '기타';
const isFreeCourse = fee => /^(?:무료|0\s*원?)$/.test(fee || '');
function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
function courseStatus(row, today) {
  if (validDate(row.closes) && row.closes < today) return '접수 기간 종료';
  if (validDate(row.opens) && row.opens > today) return '접수 예정';
  if (validDate(row.opens) && validDate(row.closes) && row.opens <= today && today <= row.closes) {
    return '접수 기간 중';
  }
  return '접수 일정 확인 필요';
}
function dateRange(start, end) {
  if (validDate(start) && validDate(end) && start <= end) {
    return start === end ? start : start + ' ~ ' + end;
  }
  if (validDate(start) && !validDate(end)) return '시작 ' + start;
  if (validDate(end) && !validDate(start)) return '종료 ' + end;
  return '공식 안내 확인';
}
function openCourseDetail(row) {
  const fee = isFreeCourse(row.fee) ? '무료' : /^\d+$/.test(row.fee)
    ? Number(row.fee).toLocaleString('ko-KR') + '원' : row.fee || '공식 안내 확인';
  const conditions = (row.description || '').split(/[\n;；]/).filter(line => /할인|감면|선착순|한정/.test(line)).map(cleanText);
  openDetailSheet({
    title: row.name,
    badge: courseStatus(row, todayInKorea()),
    badgeState: courseStatus(row, todayInKorea()) === '접수 기간 중' ? 'open' : 'closed',
    type: courseTopic(row.name),
    subtitle: [row.institution, row.address].filter(Boolean).join(' · '),
    sections: [
      {
        label: '접수·수업 일정',
        rows: [
          ['접수 기간', dateRange(row.opens, row.closes)],
          ['수업 일정', dateRange(row.start, row.end)],
          ['모집 방식', row.selection || '공식 안내 확인'],
          ['모집 정원', /^\d+$/.test(row.capacity) && Number(row.capacity) > 0 && !/^9{4,}$/.test(row.capacity)
            ? Number(row.capacity).toLocaleString('ko-KR') + '명' : '정원 확인 필요'],
          ['접수 방법', row.method || '공식 안내 확인'],
        ],
      },
      { label: '수강료 안내', rows: [['수강료', fee]], copy: conditions.length ? '모집·할인 · ' + conditions.join(' / ') : '' },
      { label: '대상·이용 조건', rows: [['대상', row.audience]] },
      {
        label: '기관 정보',
        rows: [['운영기관', row.institution], ['주소', row.address], ['전화', row.phone]],
      },
    ],
    footnote: '접수 기간 표시와 실제 잔여석은 다를 수 있습니다. 신청 전 운영기관 안내를 확인하세요.',
    actions: group => {
      link(group, row.urlSource ? '기관 강좌 페이지 ↗' : '운영기관 안내 ↗', row.url);
      telLink(group, row.phone, '전화 문의');
      mapLinks(group, [row.institution, row.address].filter(Boolean).join(' '));
    },
  });
}
function courseCard(row, card, today) {
  card.className = 'feed-item course-card';
  const thumb = element('span', '', card);
  thumb.className = 'feed-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  categoryIcon(thumb, 'classes');
  const body = element('div', '', card);
  body.className = 'feed-body';
  const status = courseStatus(row, today);
  const labels = element('div', '', body);
  labels.className = 'course-labels';
  element('span', courseTopic(row.name), labels);
  const badge = element('strong', status, labels);
  if (status === '접수 기간 중') badge.className = 'open';
  element('h3', row.name, body);
  element('p', [row.institution, row.address].filter(Boolean).join(' · '), body).className = 'course-place';
  const fee = isFreeCourse(row.fee) ? '무료' : /^\d+$/.test(row.fee)
    ? Number(row.fee).toLocaleString('ko-KR') + '원' : row.fee || '공식 안내 확인';
  entryFacts(body, [
    ['수강료', fee],
    ['접수 기간', dateRange(row.opens, row.closes)],
    ['수업 일정', dateRange(row.start, row.end)],
  ]);
  const actions = element('div', '', body);
  actions.className = 'card-actions provider-links';
  detailButton(actions, () => openCourseDetail(row));
  link(actions, row.urlSource ? '기관 강좌 페이지 ↗' : '운영기관 안내 ↗', row.url);
}

function showEntry(row, kind, parent, today) {
  const card = element('article', '', parent);
  if (kind === 'classes') { courseCard(row, card, today); return; }
  card.className = 'feed-item amenity-card';
  const thumb = element('span', '', card);
  thumb.className = 'feed-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  categoryIcon(thumb, 'convenience');
  const body = element('div', '', card);
  body.className = 'feed-body';
  const title = element('div', '', body);
  title.className = 'amenity-title';
  element('h3', row.name, title);
  if (kind === 'parking') {
    const badge = element('span', row.fee === '유료' ? '유료 주차' : row.fee === '무료' ? '무료 주차' :
      row.fee === '혼합' ? '시간대별 요금' : '요금 확인', title);
    badge.className = row.fee === '유료' ? 'amenity-badge paid' : 'amenity-badge';
  }
  element('p', row.address, body).className = 'amenity-address';
  const facts = element('dl', '', body);
  facts.className = 'amenity-facts';
  const add = (label, value) => {
    if (!value) return;
    const entry = element('div', '', facts);
    element('dt', label, entry);
    element('dd', value, entry);
  };
  const hours = pair => pair?.every(time => /^\d{2}:\d{2}$/.test(time)) &&
    pair[0] !== pair[1] ? pair.join(' ~ ') : '';
  if (kind === 'parking') {
    if (row.fee !== '무료') add('기본 요금', Number(row.baseTime) > 0 && Number(row.baseFee) > 0 ?
      '첫 ' + row.baseTime + '분 ' + Number(row.baseFee).toLocaleString('ko-KR') + '원' : '금액 확인 필요');
    const schedules = [['평일', hours(row.weekday)], ['토요일', hours(row.saturday)], ['공휴일', hours(row.holiday)]];
    const grouped = new Map();
    for (const [day, time] of schedules) {
      if (time) grouped.set(time, [...(grouped.get(time) || []), day]);
    }
    for (const [time, days] of grouped) add(days.join('·'), time);
    if (!grouped.size) add('운영 시간', row.hours?.replaceAll('+','·') || '현장 확인');
    add('이용 조건', row.notes);
  } else {
    add('개방 시간', row.hours || '현장 확인');
    add('개설 여부', row.accessible ? '장애인용 화장실 설치' : '장애인용 화장실 정보 없음');
  }
  const amenityLinks = mapLinks(body, [row.name, row.address].filter(Boolean).join(' '));
  if (amenityLinks) {
    const copy = element('button', '주소 복사', amenityLinks);
    copy.type = 'button';
    copy.className = 'address-copy';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(row.address || ''); toast('주소를 복사했어요'); }
      catch { toast('주소를 복사할 수 없어요. 주소를 길게 눌러 선택해 주세요.'); }
    };
  }
  if (row.reference) element('p', '기준일 ' + row.reference, body).className = 'amenity-ref';
}
/* ══ 1.1.17 — 앱 안 지도 보기(🗺️ 지도) 도우미 ══════════════════════════════ */
let centroidPointList;
async function centroidPoints() {
  if (centroidPointList) return centroidPointList;
  try {
    const response = await fetch('place-centroids.json');
    const data = await response.json();
    centroidPointList = Array.isArray(data.points) ? data.points : [];
  } catch {
    centroidPointList = [];
  }
  return centroidPointList;
}
async function mapCenterFor(province, district) {
  return GonggongmoaMap.centerFor(await centroidPoints(), province, district);
}
function hoursPair(pair) {
  return pair?.every(time => /^\d{2}:\d{2}$/.test(time)) && pair[0] !== pair[1] ? pair.join(' ~ ') : '';
}
function parkingFeeText(row) {
  if (row.fee === '무료') return '무료';
  const base = Number(row.baseTime) > 0 && Number(row.baseFee) > 0
    ? '첫 ' + row.baseTime + '분 ' + Number(row.baseFee).toLocaleString('ko-KR') + '원' : '';
  const label = row.fee === '유료' ? '유료' : row.fee === '혼합' ? '시간대별 요금' : (row.fee || '요금 확인');
  return [label, base].filter(Boolean).join(' · ');
}
function parkingHoursText(row) {
  const groups = [['평일', row.weekday], ['토', row.saturday], ['공휴일', row.holiday]];
  const parts = [];
  for (const [label, pair] of groups) {
    const time = hoursPair(pair);
    if (time) parts.push(label + ' ' + time);
  }
  return parts.length ? parts.join(' / ') : (row.hours ? String(row.hours).replaceAll('+', '·') : '현장 확인');
}
function courseFeeText(row) {
  return isFreeCourse(row.fee) ? '무료' : /^\d+$/.test(row.fee)
    ? Number(row.fee).toLocaleString('ko-KR') + '원' : (row.fee || '공식 안내 확인');
}
function openAmenityDetail(row, kind) {
  const parking = kind === 'parking';
  openDetailSheet({
    title: row.name,
    badge: parking ? (row.fee === '무료' ? '무료 주차' : row.fee === '유료' ? '유료 주차' : '요금 확인') : '공중화장실',
    badgeState: 'open',
    type: parking ? '공영주차장' : '공중화장실',
    subtitle: row.address,
    sections: parking ? [
      { label: '요금·운영', rows: [['요금', parkingFeeText(row)], ['운영 시간', parkingHoursText(row)], ['이용 조건', row.notes]] },
      { label: '기관 정보', rows: [['관리 기관', row.operator], ['전화', row.phone], ['주소', row.address], ['기준일', row.reference]] },
    ] : [
      { label: '이용 정보', rows: [['개방 시간', row.hours || '현장 확인'], ['장애인용 화장실', row.accessible ? '설치' : '정보 없음']] },
      { label: '기관 정보', rows: [['관리 기관', row.operator], ['전화', row.phone], ['주소', row.address], ['기준일', row.reference]] },
    ],
    footnote: '현장 사정에 따라 운영 시간·요금이 달라질 수 있습니다. 방문 전 확인하세요.',
    actions: group => {
      telLink(group, row.phone, '전화 문의');
      mapLinks(group, [row.name, row.address].filter(Boolean).join(' '));
    },
  });
}
function openProviderDetail(row, kind) {
  openDetailSheet({
    title: row.name,
    badge: kind === 'culture' ? '문화누리카드 이용처' : '스포츠강좌이용권 시설',
    badgeState: 'open',
    type: row.category || '이용처',
    subtitle: row.address,
    sections: [
      { label: '이용처 정보', rows: [['분류', row.category], ['주소', row.address], ['전화', row.phone]] },
    ],
    footnote: '가맹점·이용처 정보는 수집 시점 기준입니다. 방문 전 확인하세요.',
    actions: group => {
      telLink(group, row.phone, '전화 문의');
      mapLinks(group, [row.name, row.address].filter(Boolean).join(' '));
    },
  });
}
function openEnergyDetail(row) {
  const price = Number(row.price || 0);
  const kinds = String(row.products || '').split(',').map(code => ({ C004: '등유', K015: 'LPG' }[code.trim()])).filter(Boolean);
  openDetailSheet({
    title: row.name,
    badge: row.category || '에너지바우처 가맹점',
    badgeState: 'open',
    type: '에너지바우처 가맹점',
    subtitle: row.address,
    sections: [
      { label: '가맹점 정보', rows: [
        ['취급 카드사', row.category],
        ['등유 가격', price > 0 ? price.toLocaleString('ko-KR') + '원/L' : ''],
        ['판매 연료', kinds.join(' · ')],
        ['전화', row.phone],
        ['주소', row.address],
      ] },
    ],
    footnote: '등유 가격은 한국에너지공단 가맹점 조회 기준(당일 오전 8시)입니다. 방문 전 실제 가격과 영업 여부를 확인하세요.',
    actions: group => {
      telLink(group, row.phone, '전화 문의');
      mapLinks(group, [row.name, row.address].filter(Boolean).join(' '));
    },
  });
}
function openRentalDetail(row) {
  openDetailSheet({
    title: row.name,
    badge: row.category || '물품 대여',
    badgeState: 'open',
    type: row.region,
    subtitle: row.address,
    sections: [
      { label: '대여 정보', rows: [['운영 기관', row.operator], ['주소', row.address], ['이용료', row.fee], ['신청 방법', row.method]] },
    ],
    footnote: '예약 가능일과 대여 조건은 공유누리에서 확인하세요.',
    actions: group => {
      link(group, '물품 상세·예약 ↗', row.url);
      mapLinks(group, [row.name, row.address].filter(Boolean).join(' '));
    },
  });
}
async function list(kind, section) {
  const active = ++request;
  const controls = element('div', '', section);
  controls.className = 'controls';
  const query = element('input', '', controls);
  query.type = 'search';
  query.value = providerQuery;
  query.placeholder = kind === 'classes' ? '강좌명, 주제, 기관 검색' : '이름 또는 주소 검색';
  query.setAttribute('aria-label', query.placeholder);
  let topic;
  if (kind === 'classes') {
    topic = element('select', '', controls);
    topic.setAttribute('aria-label', '강좌 주제');
    topic.add(new Option('전체 주제', ''));
    for (const [name] of courseTopics) topic.add(new Option(name));
    topic.add(new Option('기타'));
  }
  // 1.1.13 — 생활편의(주차장·화장실)에도 지역(시·도·시·군·구)과 주소를 고르는 필터를 둔다.
  const amenity = kind === 'parking' || kind === 'toilets';
  let provincePick, districtPick;
  if (amenity) {
    provincePick = element('select', '', controls);
    provincePick.setAttribute('aria-label', '시·도 선택');
    provincePick.add(new Option('시·도 전체', ''));
    for (const name of provinceNames) provincePick.add(new Option(provinceLabel(name), name));
    if (region.value) provincePick.value = region.value;
    districtPick = element('select', '', controls);
    districtPick.setAttribute('aria-label', '시·군·구 선택');
    districtPick.disabled = !provincePick.value;
    districtPick.add(new Option(provincePick.value ? '시·군·구 전체' : '시·도를 먼저 선택', ''));
  }
  const onlyOpen = kind === 'classes' ? element('label', '접수 기간 중', controls).appendChild(document.createElement('input')) : null;
  if (onlyOpen) {
    onlyOpen.type = 'checkbox';
    element('p', '접수 기간 표시와 실제 잔여석은 다를 수 있습니다.', section).className = 'course-disclosure';
  }
  const mapBar = element('div', '', section);
  mapBar.className = 'mv-bar';
  const status = element('p', '공식 자료를 불러오는 중입니다.', section);
  status.setAttribute('role', 'status');
  const results = element('div', '', section);
  results.id = 'results';
  const more = element('button', '더 보기', section);
  more.id = 'more';
  more.hidden = true;
  const mapHost = element('div', '', section);
  mapHost.className = 'mv-host';
  mapHost.hidden = true;
  const mapView = GonggongmoaMap.createView({
    host: mapHost,
    mapLabel: kind === 'classes' ? '강좌 위치 지도' : kind === 'parking' ? '공영주차장 지도' : '공중화장실 지도',
    center: async () => amenity
      ? mapCenterFor(provincePick.value, districtPick.value)
      : mapCenterFor(region.value, currentDistrict()),
    toast: message => toast(message),
    emptyText: '이 조건에 지도에 표시할 장소가 없어요.',
  });
  let currentFiltered = [];
  let mapTimer = 0;
  let refreshList = null;
  function mapItems(rows) {
    return rows.map((row, index) => kind === 'classes' ? {
      id: 'class:' + index, name: row.name, address: row.address, lat: row.lat, lng: row.lng,
      badge: courseStatus(row, todayInKorea()),
      facts: [
        ['수업 일정', dateRange(row.start, row.end)],
        ['접수 기간', dateRange(row.opens, row.closes)],
        ['수강료', courseFeeText(row)],
        ['기관', row.institution],
        ['전화', row.phone],
      ],
      detail: () => openCourseDetail(row),
    } : {
      id: kind + ':' + index, name: row.name, address: row.address, lat: row.lat, lng: row.lng,
      badge: kind === 'parking' ? '공영주차장' : '공중화장실',
      facts: kind === 'parking'
        ? [['요금', parkingFeeText(row)], ['운영', parkingHoursText(row)], ['전화', row.phone]]
        : [['개방 시간', row.hours || '현장 확인'], ['장애인용', row.accessible ? '설치됨' : '정보 없음'], ['전화', row.phone]],
      detail: () => openAmenityDetail(row, kind),
    });
  }
  const mapToggle = GonggongmoaMap.createToggle(mapBar, view => {
    const mapMode = view === 'map';
    results.hidden = mapMode;
    mapHost.hidden = !mapMode;
    if (mapMode) {
      more.hidden = true;
      mapView.show();
      mapView.setItems(mapItems(currentFiltered), { total: currentFiltered.length });
    } else {
      mapView.hide();
      if (refreshList) refreshList();
    }
  });
  try {
    if (!datasets.has(kind)) {
      const response = await fetch('data/' + kind + '.json');
      if (!response.ok) throw new Error('Data unavailable');
      datasets.set(kind, await response.json());
    }
    if (active !== request) return;
    const {rows} = datasets.get(kind);
    if (kind === 'classes') results.className = 'course-results';
    const today = todayInKorea();
    let limit = 30;
    const inProvince = (row, name) => !name ||
      (name === '전남광주통합특별시' ? ['전남광주통합특별시', '전남', '광주'].includes(row.region) : row.region === name);
    const districtOfAddress = row => {
      const token = String(row.address || '').trim().split(/\s+/)[1] || '';
      return /[시군구]$/.test(token) ? token : '';
    };
    function fillAmenityDistricts() {
      if (!provincePick) return;
      const wanted = provincePick.value;
      districtPick.replaceChildren(new Option(wanted ? '시·군·구 전체' : '시·도를 먼저 선택', ''));
      districtPick.disabled = !wanted;
      if (!wanted) return;
      const names = new Set();
      for (const row of rows) if (inProvince(row, wanted)) {
        const district = districtOfAddress(row);
        if (district) names.add(district);
      }
      for (const name of [...names].sort((a, b) => a.localeCompare(b, 'ko'))) districtPick.add(new Option(name));
    }
    if (amenity) fillAmenityDistricts();
    function render() {
      const keyword = query.value.trim().toLowerCase();
      const filtered = rows.filter(row => (amenity
        ? inProvince(row, provincePick.value) && (!districtPick.value || districtOfAddress(row) === districtPick.value)
        : (!region.value || row.region === region.value)) &&
        (!keyword || [row.name, row.address, row.institution, kind === 'classes' ? courseTopic(row.name) : ''].join(' ').toLowerCase().includes(keyword)) &&
        (kind !== 'classes' || (validDate(row.end) && row.end >= today && (!freeOnly || isFreeCourse(row.fee)) &&
          (!topic.value || courseTopic(row.name) === topic.value))) &&
        (!onlyOpen?.checked || courseStatus(row, today) === '접수 기간 중'));
      if (kind === 'classes') {
        const ranks = {'접수 기간 중': 0, '접수 예정': 1, '접수 일정 확인 필요': 2, '접수 기간 종료': 3};
        filtered.sort((a, b) => ranks[courseStatus(a, today)] - ranks[courseStatus(b, today)] ||
          (a.start || '').localeCompare(b.start || '') || a.name.localeCompare(b.name, 'ko'));
      }
      status.textContent = filtered.length ? filtered.length.toLocaleString('ko-KR') + '건' : '조건에 맞는 정보가 없습니다.';
      currentFiltered = filtered;
      results.replaceChildren();
      filtered.slice(0, limit).forEach(row => showEntry(row, kind, results, today));
      more.hidden = mapToggle.view === 'map' || filtered.length <= limit;
      if (mapToggle.view === 'map') {
        clearTimeout(mapTimer);
        mapTimer = setTimeout(() => {
          if (mapToggle.view === 'map') mapView.setItems(mapItems(currentFiltered), { total: currentFiltered.length });
        }, 220);
      }
    }
    function resetLimit() { limit = 30; render(); }
    query.oninput = resetLimit;
    if (onlyOpen) onlyOpen.onchange = resetLimit;
    if (topic) topic.onchange = resetLimit;
    if (provincePick) provincePick.onchange = () => { fillAmenityDistricts(); resetLimit(); };
    if (districtPick) districtPick.onchange = resetLimit;
    more.onclick = () => { limit += 30; render(); };
    refreshList = render;
    render();
  } catch {
    if (active === request) status.textContent = '공식 자료를 불러오지 못했습니다.';
  }
}
function categoryIcon(container, key) {
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', 'category-icons.svg#' + (key === 'training' ? 'support' : key));
  icon.append(use);
  container.replaceChildren(icon);
}

function tile(parent, title, description, destination, icon) {
  const card = element('a', '', parent);
  card.className = 'feature';
  const key = icon || (destination.includes('mode=rental') ? 'rental' : destination.split('?')[0]);
  card.dataset.destination = key;
  card.href = '#' + destination;
  const mark = element('span', '', card);
  categoryIcon(mark, key);
  mark.className = 'feature-symbol';
  mark.setAttribute('aria-hidden', 'true');
  element('strong', title, card);
  element('span', description, card).className = 'feature-copy';
  const arrow = element('span', '', card);
  arrow.className = 'feature-arrow';
  categoryIcon(arrow, 'chevron');
  return card;
}

function categoryGrid(parent, showTitle = true) {
  const categories = element('section', '', parent);
  categories.className = 'home-categories';
  if (showTitle) element('h2', '카테고리', categories);
  const grid = element('div', '', categories);
  grid.className = 'discovery-grid';
  tile(grid, '주변 지도', '내 주변 한눈에', 'nearby', 'nearby');
  tile(grid, '착한가격', '착한가격업소와 메뉴', 'nearby?filter=shops&view=list', 'shops');
  tile(grid, '공공시설', '체육관·회의실 대관', 'nearby?filter=facilities&view=list', 'spaces');
  tile(grid, '행사·강좌', '행사마당·강좌·체험', 'events', 'events');
  tile(grid, '지원사업', '혜택·국비교육·이용처', 'support', 'support');
  tile(grid, '주차·화장실', '공영주차장·공중화장실', 'nearby?filter=parking&view=list', 'convenience');
}

function feedRow(parent, { panel, icon, title, meta, price }) {
  const row = element('a', '', parent);
  row.className = 'feed-row';
  row.href = '#' + panel;
  const thumb = element('span', '', row);
  thumb.className = 'feed-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  categoryIcon(thumb, icon);
  const body = element('span', '', row);
  body.className = 'feed-body';
  element('strong', title, body).className = 'feed-title';
  element('span', meta, body).className = 'feed-meta';
  if (price) element('span', price, body).className = 'feed-price';
  return row;
}

function feedSection(parent, title, note) {
  const feed = element('section', '', parent);
  feed.className = 'feed';
  const head = element('div', '', feed);
  head.className = 'feed-head';
  element('h2', title, head);
  if (note) element('span', note, head);
  return feed;
}

// 홈(첫 화면) 본문 — 1.1.8의 3×2 카테고리 그리드 + 바로 찾기 대시보드 구조를
// 화이트/블랙 팔레트에 맞춰 되살린다. 상단 지역 ⌄·검색·관심·메뉴와 각 탭의 피드 목록은 그대로 둔다.
// 1.1.9 재빌드 — 상단 헤더(지역 ⌄·검색·내 위치 시트)와 겹치던 `공공정보 찾기` 검색 박스는 홈에서 뺐다.
function home() {
  const content = element('div', '', view);
  content.className = 'content home';

  // 1.1.16 — 즐겨찾기 변경·관심 조건 새 혜택 배너(알림이 있을 때만 보인다)
  const alertHost = element('div', '', content);
  alertHost.className = 'alert-host home-alert-host';
  alertHost.dataset.alertHost = '';
  fillAlertBanner(alertHost);

  // 1) 내 위치로 찾은 지역 — GPS 로 찾았을 때만(1.1.8과 같음)
  if (myPlace?.province) {
    const nearby = element('section', '', content);
    nearby.className = 'my-place';
    const head = element('div', '', nearby);
    head.className = 'my-place-head';
    gpsIcon(head).classList.add('my-place-pin');
    element('strong', myPlace.label, element('div', '', head));
    element('span', '내 위치로 찾은 지역', head).className = 'my-place-note';
    const clear = element('button', '지우기', head);
    clear.type = 'button';
    clear.className = 'my-place-clear';
    clear.onclick = () => {
      myPlace = null;
      try { localStorage.removeItem('gonggongmoa:place'); } catch {}
      regionStore.shared = '';
      regionStore.source = '';
      persistRegions();
      requestDistrict('', '');
      render();
      toast('내 위치 기록을 지웠어요');
    };
    const links = element('div', '', nearby);
    links.className = 'my-place-links';
    for (const [key, label] of [['nearby', '주변'], ['events', '행사·강좌'], ['support', '지원사업']]) {
      const anchor = element('a', label, links);
      anchor.href = '#' + key + '?near=1';
    }
  }

  // 2) 3×2 카테고리 아이콘 그리드
  categoryGrid(content);

  // 3) 바로 찾기
  const quick = element('section', '', content);
  quick.className = 'home-shortcuts';
  element('h2', '바로 찾기', quick);
  const shortcuts = element('div', '', quick);
  shortcuts.className = 'shortcut-grid';
  tile(shortcuts, '무료 이용', '행사·공간·강좌', 'free');
  tile(shortcuts, '물품 대여', '생활용품·공구', 'nearby?filter=rental&view=list', 'rental');
  tile(shortcuts, '교육 모집', '내일배움카드 과정', 'support?mode=training', 'support');

  // 4) 미리보기 ① ⏰ 마감 임박 혜택 (최대 3건) — 누르면 홈에서 바로 상세 시트를 연다.
  const benefits = element('section', '', content);
  benefits.className = 'home-preview';
  benefits.setAttribute('aria-label', '마감 임박 혜택');
  const benefitsHead = element('div', '', benefits);
  benefitsHead.className = 'home-preview-head';
  element('h2', '⏰ 마감 임박 혜택', benefitsHead);
  homePreviewMore(benefitsHead, '마감 임박 혜택 전체보기', () => { location.hash = 'support?situation=urgent&sort=deadline'; });
  const benefitsList = element('div', '', benefits);
  benefitsList.className = 'home-preview-list';
  const benefitsState = element('p', '불러오는 중…', benefitsList);
  benefitsState.className = 'home-preview-state';
  fillHomeBenefits(benefits, benefitsList);

  // 5) 미리보기 ② 🎉 우리 동네 행사·강좌 (최대 3건) — 누르면 행사·강좌 탭에서 그 행사를 찾아 보여 준다.
  const events = element('section', '', content);
  events.className = 'home-preview';
  events.setAttribute('aria-label', '우리 동네 행사·강좌');
  const eventsHead = element('div', '', events);
  eventsHead.className = 'home-preview-head';
  element('h2', '🎉 우리 동네 행사·강좌', eventsHead);
  homePreviewMore(eventsHead, '행사·강좌 전체보기', () => { location.hash = 'events'; });
  const eventsList = element('div', '', events);
  eventsList.className = 'home-preview-list';
  const eventsState = element('p', '불러오는 중…', eventsList);
  eventsState.className = 'home-preview-state';
  fillHomeEvents(events, eventsList);
  // 1.1.12 — 홈 맨 아래 '공공정보 안내' 상자는 뺐다(바로 찾기에서 화면이 끝난다).
}

/* ══ 1.1.16 — 홈 미리보기: ⏰ 마감 임박 혜택 · 🎉 우리 동네 행사·강좌 ══════════ */
function homePreviewMore(parent, label, onclick) {
  const button = element('button', '전체보기', parent);
  button.type = 'button';
  button.className = 'home-preview-more';
  button.setAttribute('aria-label', label);
  const chev = element('span', '', button);
  chev.className = 'home-preview-chev';
  chev.setAttribute('aria-hidden', 'true');
  categoryIcon(chev, 'chevron');
  button.onclick = onclick;
  return button;
}
function homePreviewChevron(row) {
  const chev = element('span', '', row);
  chev.className = 'home-preview-chev';
  chev.setAttribute('aria-hidden', 'true');
  categoryIcon(chev, 'chevron');
  return chev;
}
// 마감일이 가까운 유효한 미래 마감(D-0~D-30 우선, 그다음 먼 마감) → 상시 → 기한 확인 순.
// 같은 마감일이면 내 지역 혜택을 먼저, 그다음 조회수가 많은 순으로 고른다.
// 행정안전부 시연용 테스트 공고 1건은 홈에서 빼 컨디션 좋게 보여 준다.
function homeUrgentBenefits(rows) {
  const deadlineDays = b => {
    const days = gov24DaysLeft(b.endDate);
    return b.status === 'open' && days !== null && days >= 0 ? days : null;
  };
  const rank = b => {
    const days = deadlineDays(b);
    if (days !== null) return days <= 30 ? 0 : 1;
    if (b.status === 'always') return 2;
    return 3;
  };
  const localFirst = b => (b.province && sameProvinceName(b.province, region.value)) ? 0 : 1;
  return rows
    .filter(b => b && typeof b.id === 'string' && typeof b.name === 'string' && b.name.trim() && !/테스트/.test(b.name))
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank) return byRank;
      const da = deadlineDays(a), db = deadlineDays(b);
      if (da !== null && db !== null && da !== db) return da - db;
      if (region.value && rank(a) <= 1) {
        const byLocal = localFirst(a) - localFirst(b);
        if (byLocal) return byLocal;
      }
      return (b.views || 0) - (a.views || 0) || String(a.name).localeCompare(String(b.name), 'ko');
    })
    .slice(0, 3);
}
async function fillHomeBenefits(section, list) {
  try {
    const data = await loadGov24();
    if (!section.isConnected) return;
    const rows = (data.benefits || []).filter(b => b && supportRegionMatches(b));
    const picked = homeUrgentBenefits(rows);
    if (!picked.length) { section.remove(); return; }
    gov24Meta = data.meta || gov24Meta;
    list.replaceChildren(...picked.map(homeBenefitRow));
  } catch {
    if (section.isConnected) section.remove();
  }
}
function homeBenefitRow(b) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'home-preview-row';
  const badge = gov24Badge(b);
  const tone = badge.tone === 'urgent' ? 'urgent' : badge.tone === 'unknown' ? 'calm' : 'soon';
  element('span', badge.text, row).className = 'home-preview-badge ' + tone;
  const main = element('span', '', row);
  main.className = 'home-preview-main';
  element('strong', b.name, main).className = 'home-preview-title';
  const meta = element('span', '', main);
  meta.className = 'home-preview-meta';
  element('span', gov24OrgLine(b), meta).className = 'home-preview-meta-text';
  homePreviewChevron(row);
  row.setAttribute('aria-label', b.name + ' · ' + badge.text + ' · 상세 보기');
  row.onclick = () => openGov24Detail(b);
  return row;
}
async function loadHomeEvents() {
  const key = 'home-events';
  if (datasets.has(key)) return datasets.get(key);
  const response = await fetch('local-events/data/events.json');
  if (!response.ok) throw new Error('events data unavailable');
  const data = await response.json();
  const events = Array.isArray(data.events) ? data.events : [];
  datasets.set(key, events);
  return events;
}
// 진행 중이거나 90일 안에 시작하는 행사만 후보로 둔다.
// 곧 시작(14일 안) → 진행 중(곧 끝나는 순) → 조금 뒤 시작(90일 안) 순.
function homePreviewEvents(events, today) {
  const valid = /^\d{4}-\d{2}-\d{2}$/;
  const dayGap = date => Math.round((Date.parse(date + 'T00:00:00+09:00') - Date.parse(today + 'T00:00:00+09:00')) / 86400000);
  const alive = (events || []).filter(e => e && e.name && valid.test(e.start || '') && valid.test(e.end || '') && e.end >= today);
  const startGap = e => dayGap(e.start);
  const endGap = e => dayGap(e.end);
  const rank = e => {
    const start = startGap(e);
    if (start > 0) return start <= 14 ? 0 : start <= 90 ? 2 : 4;
    return 1;
  };
  const compare = (a, b) => {
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 0 || ra === 2) return startGap(a) - startGap(b) || endGap(a) - endGap(b) || String(a.name).localeCompare(String(b.name), 'ko');
    if (ra === 1) return endGap(a) - endGap(b) || startGap(b) - startGap(a) || String(a.name).localeCompare(String(b.name), 'ko');
    return String(a.name).localeCompare(String(b.name), 'ko');
  };
  const province = region.value;
  const district = currentDistrict();
  const districtOfEvent = e => {
    const token = String(e.address || '').trim().split(/\s+/)[1] || '';
    return /[시군구]$/.test(token) ? token : '';
  };
  const inProvince = e => !province || sameProvinceName(e.region, province);
  const inDistrict = e => Boolean(district) && sameDistrictName(districtOfEvent(e), district);
  const pool = alive.filter(e => rank(e) <= 2);
  if (!pool.length) return [];
  const districtRows = province && district ? pool.filter(e => inProvince(e) && inDistrict(e)) : [];
  // 시·군·구를 골랐어도 그 동네 행사가 없으면 행사 탭처럼 시·도 전체를 본다.
  const local = districtRows.length ? districtRows : (province ? pool.filter(inProvince) : []);
  const hasDistrictFilter = districtRows.length > 0;
  const inScope = e => !province || (inProvince(e) && (!hasDistrictFilter || inDistrict(e)));
  const source = local.length ? local : pool;
  return [...source].sort(compare).slice(0, 3).map(event => ({ event, inScope: inScope(event) }));
}
function homeEventStatus(event, today) {
  if (event.start > today) {
    const days = Math.round((Date.parse(event.start + 'T00:00:00+09:00') - Date.parse(today + 'T00:00:00+09:00')) / 86400000);
    if (days <= 0) return { text: '오늘 시작', tone: 'urgent' };
    return { text: 'D-' + days, tone: days <= 7 ? 'urgent' : days <= 30 ? 'soon' : 'calm' };
  }
  return { text: '진행 중', tone: 'soon' };
}
function homeEventDateLabel(event, today) {
  const short = (value, withYear) => {
    const [year, month, day] = value.split('-');
    return (withYear ? year + '.' : '') + month + '.' + day;
  };
  const year = today.slice(0, 4);
  if (event.start === event.end) return short(event.start, event.start.slice(0, 4) !== year);
  return short(event.start, event.start.slice(0, 4) !== year) + ' ~ ' + short(event.end, event.end.slice(0, 4) !== year);
}
async function fillHomeEvents(section, list) {
  try {
    const events = await loadHomeEvents();
    if (!section.isConnected) return;
    const today = todayInKorea();
    const picked = homePreviewEvents(events, today);
    if (!picked.length) { section.remove(); return; }
    list.replaceChildren(...picked.map(item => homeEventRow(item.event, today, item.inScope)));
  } catch {
    if (section.isConnected) section.remove();
  }
}
function homeEventRow(event, today, inScope) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'home-preview-row';
  const status = homeEventStatus(event, today);
  element('span', status.text, row).className = 'home-preview-badge ' + status.tone;
  const main = element('span', '', row);
  main.className = 'home-preview-main';
  element('strong', event.name, main).className = 'home-preview-title';
  const meta = element('span', '', main);
  meta.className = 'home-preview-meta';
  if (event.cost === 'free') element('span', '무료', meta).className = 'home-preview-free';
  const place = event.venue || event.address || '장소 확인 필요';
  element('span', homeEventDateLabel(event, today) + ' · ' + place, meta).className = 'home-preview-meta-text';
  homePreviewChevron(row);
  row.setAttribute('aria-label', event.name + ' · ' + status.text + ' · 행사·강좌에서 보기');
  // 내 지역 필터에 걸리는 행사는 그대로, 다른 지역에서 대신 보여 준 행사는 지역 필터를 풀고 찾아 준다.
  const target = 'events?query=' + encodeURIComponent(event.name) + (inScope ? '' : '&scope=all') + (event.start > today ? '&stage=future' : '');
  row.onclick = () => { location.hash = target; };
  return row;
}

function free(section) {
  const feed = feedSection(section, '무료로 이용하기', '공식 자료 기준');
  feedRow(feed, { panel: 'events?free', icon: 'events', title: '무료 행사', meta: '공식 자료에서 무료로 분류된 행사', price: '무료' });
  feedRow(feed, { panel: 'spaces?free', icon: 'spaces', title: '무료 공공시설', meta: '공식 자료에서 무료로 분류된 공간', price: '무료' });
  feedRow(feed, { panel: 'classes?free', icon: 'classes', title: '무료 강좌·체험', meta: '수강료가 무료로 등록된 강좌', price: '무료' });
}

// ══ 1.1.11 — 카드에는 핵심만, 나머지 상세 정보는 '상세보기' 시트에서 ══════════
// 공고 원문의 '☞ · ※ · - ' 표기를 그대로 붙이지 않고, 사람이 읽는 문장으로 다듬는다.
function cleanText(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}
function clampCopy(text, limit) {
  const value = cleanText(text);
  if (value.length <= limit) return value;
  const cut = value.slice(0, limit);
  const sentence = cut.lastIndexOf('. ');
  return (sentence > limit * 0.5 ? cut.slice(0, sentence + 1) : cut.trim()).replace(/\s*…$/, '') + ' …';
}
function clampLine(value, limit = 40) {
  const text = cleanText(value).replace(/[,·ㆍ/]\s*$/, '');
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  let boundary = -1;
  for (const character of [',', '·', 'ㆍ', '/', ' ']) boundary = Math.max(boundary, cut.lastIndexOf(character));
  return (boundary > limit * 0.45 ? cut.slice(0, boundary) : cut).trim().replace(/[-–—•·,]$/, '') + '…';
}
function briefLine(text) {
  return cleanText(text)
    .replace(/※[^※☞]*/g, ' ')
    .replace(/[「『][^」』]*[」』]\s*(?:상|에\s*따른|및\s*시행령\s*제\d+조)?\s*/g, '')
    .replace(/^\s*제\s*\d+\s*조[^,]*,\s*/, '')
    .replace(/^[-–—•·,:;]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const GENERIC_TARGETS = ['업체', '기업', '기관', '자', '대상', '사업자', '법인', '개인', '단체'];
function businessTarget(row, limit = 40) {
  const segments = cleanText(row.summary).split('☞');
  if (segments.length < 2) return clampLine(briefLine(segments[0]), limit);
  const head = segments[1].split(/※|\s+[-–—]\s*|[①②③④⑤]/)[0];
  let value = briefLine(head).replace(/^(?:및|또는)\s+/, '');
  const tail = value.match(/해당(?:하는|한)\s+(.+)$/);
  if (tail && tail[1].length > 5) value = tail[1];
  if (!value || value.length < 3 || GENERIC_TARGETS.includes(value)) value = briefLine(head);
  return clampLine(value, limit);
}
function businessApply(row, limit = 40) {
  const chunks = cleanText(row.howToApply).replace(/^[-–—•·]\s*/, '')
    .split(/[①②③④⑤]|※|\s+[-–—]\s+|,\s*(?=[가-힣])/);
  const noisy = /모두|반드시|간주|참고|아래|절차|바랍니다/;
  const channel = /접수|이메일|온라인|방문|우편|팩스|시스템|포털|홈페이지|메일/;
  let pick = '';
  for (const chunk of chunks) {
    const candidate = chunk.trim().replace(/^[.\s·]+|[.\s·]+$/g, '');
    if (candidate.length < 3) continue;
    if (noisy.test(candidate) && !channel.test(candidate.replace('신청', ''))) continue;
    pick = candidate;
    break;
  }
  return clampLine(briefLine(pick || chunks[0] || ''), limit);
}
function businessBlocks(row) {
  const raw = cleanText(row.summary);
  const notes = [...raw.matchAll(/※\s*([^☞※]+?)(?=\s+[-–—]\s|\s*☞|\s*※|$)/g)]
    .map(match => match[1].trim()).filter(Boolean);
  const body = raw.replace(/※\s*[^☞※]+?(?=\s+[-–—]\s|\s*☞|\s*※|$)/g, ' ');
  const parts = body.split('☞').map(part => part.trim());
  const groups = [];
  for (const part of parts.slice(1)) {
    const items = part.split(/\s+[-–—]\s*/).map(item => item.trim()).filter(Boolean);
    if (items.length) groups.push({ head: items[0], items: items.slice(1) });
  }
  return { outline: parts[0], groups, notes };
}
function applicationSteps(row) {
  const notes = [];
  const body = cleanText(row.howToApply).replace(/※\s*([^※]+)/g, (match, note) => {
    notes.push(cleanText(note));
    return ' ';
  });
  const items = body.split(/[①②③④⑤⑥⑦]/)
    .flatMap(chunk => chunk.split(/\s+[-–—]\s*/))
    .map(item => cleanText(item).replace(/^[.\s·]+|[.\s·]+$/g, ''))
    .filter(Boolean);
  return { lead: items.shift() || '', steps: items, notes };
}
function documentLines(row) {
  return cleanText([row.summary, row.howToApply].filter(Boolean).join(' '))
    .split(/☞|※|①②③④⑤⑥|\s+[-–—]\s+|(?<=[.다])\s+/)
    .map(line => cleanText(line))
    .filter(line => line.length > 4 && /제출\s*서류|구비\s*서류|신청서|사업계획서/.test(line))
    .slice(0, 6);
}
function goalParts(text) {
  const [lead, rest] = cleanText(text).split(/능력단위별\s*목표/);
  const bullets = (rest || '').split('*').map(item => cleanText(item)).filter(item => item.length > 8).slice(0, 6);
  return { lead: clampCopy(lead || '', 320), bullets };
}
function wonText(value) {
  const digits = String(value == null ? '' : value).replace(/[^0-9]/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('ko-KR') + '원';
}
function seatsText(row) {
  return [row.capacity ? '모집 ' + Number(row.capacity).toLocaleString('ko-KR') + '명' : '',
    row.applied ? '신청 ' + Number(row.applied).toLocaleString('ko-KR') + '명' : ''].filter(Boolean).join(' · ');
}
function trainingLinkLabel(row) {
  if (row.status === '모집중') return '고용24에서 수강 신청 ↗';
  if (row.status === '모집마감') return '고용24에서 다음 회차 확인 ↗';
  return '고용24에서 과정 검색 ↗';
}
function detailButton(parent, onclick, label = '상세보기') {
  const button = element('button', label, parent);
  button.type = 'button';
  button.className = 'detail-button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.onclick = onclick;
  return button;
}
// 값 끝의 괄호 주석('(고용24 표시)' 등)은 흐린 색으로 떼어 라벨·값 대비를 살린다.
function factCell(parent, value) {
  const cell = element('dd', '', parent);
  const trailing = /^(.*?)\s(\([^()]*\))$/.exec(value);
  if (trailing) {
    cell.append(document.createTextNode(trailing[1] + ' '));
    element('span', trailing[2], cell).className = 'fact-note';
  } else {
    cell.append(document.createTextNode(value));
  }
  return cell;
}
function entryFacts(parent, rows, brief) {
  const list = element('dl', '', parent);
  list.className = 'entry-facts';
  for (const [label, value] of rows) {
    if (!value) continue;
    const group = element('div', '', list);
    element('dt', label, group);
    const cell = factCell(group, value);
    if (brief && brief.includes(label)) cell.className = 'entry-brief';
  }
  return list;
}
function detailSection(parent, { label, rows, copy, bullets, lead }) {
  const shown = (rows || []).filter(([, value]) => value);
  const items = bullets || [];
  if (!shown.length && !copy && !items.length && !lead) return;
  const section = element('section', '', parent);
  section.className = 'detail-section';
  element('h3', label, section);
  if (lead) element('p', lead, section).className = 'detail-copy';
  if (shown.length) {
    const list = element('dl', '', section);
    list.className = 'detail-rows';
    for (const [name, value] of shown) {
      const group = element('div', '', list);
      element('dt', name, group);
      factCell(group, value);
    }
  }
  if (copy) element('p', copy, section).className = 'detail-copy';
  if (items.length) {
    const list = element('ul', '', section);
    list.className = 'detail-bullets';
    for (const line of items) element('li', line, list);
  }
}
function openDetailSheet({ title, badge, badgeState, type, subtitle, sections, footnote, actions }) {
  openSheet({
    title,
    detail: true,
    build: body => {
      const head = element('div', '', body);
      head.className = 'detail-head';
      if (badge) element('strong', badge, head).className = 'entry-status ' + (badgeState || '');
      if (type) element('span', type, head).className = 'program-label';
      if (subtitle) element('p', subtitle, head).className = 'detail-sub';
      for (const section of sections) if (section) detailSection(body, section);
      if (footnote) element('p', footnote, body).className = 'detail-footnote';
      if (actions) {
        const row = element('div', '', body);
        row.className = 'detail-actions';
        actions(row);
      }
    },
  });
}
function openTrainingDetail(row) {
  const start = row.detailStart || row.start;
  const end = row.detailEnd || row.end;
  const rhythm = [row.daynight, row.weekend].filter(Boolean).join(' · ');
  const goal = goalParts(row.goal);
  const costNote = row.feeOriginal
    ? '자비담액은 훈련유형과 참여유형(국민취업지원제도·내일배움카드 잔액 등)에 따라 달라집니다. 고용24 ‘자비부담액보기’에서 확인하세요.'
      .replace('자비담액', '자비부담액')
    : '';
  openDetailSheet({
    title: row.title,
    badge: row.status,
    badgeState: row.status === '모집중' ? 'open' : 'closed',
    type: row.type,
    subtitle: [row.institution, [row.region, row.district].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
    sections: [
      {
        label: '수업 정보',
        rows: [
          ['수업 기간', dateRange(start, end)],
          ['주야·요일', rhythm],
          ['훈련 시간', row.hours],
          ['모집·신청', seatsText(row)],
          ['수록 회차', row.detailStart && row.detailStart !== row.start ? '처음 수록 ' + dateRange(row.start, row.end) : ''],
        ],
      },
      {
        label: '비용',
        rows: [
          ['훈련비', wonText(row.feeOriginal)],
          ['본인부담', row.feeDiscount ? wonText(row.feeDiscount) + ' (고용24 표시)' : ''],
        ],
        copy: costNote,
      },
      {
        label: '훈련 대상·자격',
        rows: [['선수학습', row.prereq], ['직무경력', row.career], ['기취득자격', row.certReq]],
      },
      {
        label: '훈련 내용',
        rows: [
          ['NCS 직무', row.ncs],
          ['NCS 수준', row.ncsLevel],
          ['취업률', row.employment === '해당없음' ? '' : row.employment],
          ['만족도', row.satisfaction],
        ],
        copy: goal.lead,
        bullets: goal.bullets,
      },
      {
        label: '기관 정보',
        rows: [['훈련기관', row.institution], ['주소', row.place], ['전화', row.phone]],
      },
    ],
    footnote: [row.detailChecked ? row.detailChecked + ' 고용24 상세 확인' : '', row.statusNote || ''].filter(Boolean).join(' · '),
    actions: group => {
      link(group, trainingLinkLabel(row), row.url);
      telLink(group, row.phone, '훈련기관 문의');
      mapLinks(group, [row.institution, row.place].filter(Boolean).join(' '));
    },
  });
}
function openBusinessDetail(row) {
  const { outline, groups, notes } = businessBlocks(row);
  const application = applicationSteps(row);
  const documents = documentLines(row);
  const target = groups[0] || { head: '', items: [] };
  const support = groups[1] || { head: '', items: [] };
  openDetailSheet({
    title: row.title,
    badge: row.category,
    badgeState: 'plain',
    subtitle: [row.ministry, row.operator || row.agency].filter(Boolean).join(' · '),
    sections: [
      { label: '사업 개요', copy: clampCopy(outline, 420) },
      { label: '지원 대상', copy: target.head, bullets: target.items },
      { label: '지원 내용', copy: support.head, bullets: support.items },
      { label: '신청 방법', copy: application.lead, bullets: application.steps },
      documents.length ? { label: '제출 서류', bullets: documents } : null,
      (notes.length || row.earlyClose) ? {
        label: '확인 사항',
        bullets: notes.concat(row.earlyClose ? ['조기마감 · ' + row.earlyClose] : []),
      } : null,
      {
        label: '문의처',
        rows: [
          ['수행기관', row.operator || row.agency],
          ['연락처', row.contact],
          ['신청 기간', row.applyPeriod || dateRange(row.start, row.end)],
        ],
      },
    ],
    footnote: row.detailChecked ? row.detailChecked + ' 기업마당 상세 확인' : '',
    actions: group => {
      link(group, '공고문 상세 ↗', row.url);
      link(group, '온라인 신청 바로가기 ↗', row.applyUrl);
      telLink(group, (row.contact || '').match(/0\d{1,2}-\d{3,4}-\d{4}/)?.[0], '문의 전화');
    },
  });
}

function trainingCard(row, parent) {
  const card = element('article', '', parent);
  card.className = 'training-entry';
  const labels = element('div', '', card);
  labels.className = 'entry-labels';
  element('span', [row.region, row.district].filter(Boolean).join(' '), labels).className = 'program-label';
  if (row.status) {
    element('strong', row.status, labels).className = 'entry-status ' + (row.status === '모집중' ? 'open' : 'closed');
  }
  element('h3', row.title, card);
  element('p', row.institution, card).className = 'training-institution';
  const rhythm = [row.daynight, row.weekend].filter(Boolean).join(' · ');
  entryFacts(card, [
    ['수업 기간', dateRange(row.detailStart || row.start, row.detailEnd || row.end) + (rhythm ? ' · ' + rhythm : '')],
    ['훈련 시간', row.hours],
    ['모집·신청', seatsText(row)],
    ['훈련비', wonText(row.feeOriginal)],
    ['본인부담', row.feeDiscount ? wonText(row.feeDiscount) + ' (고용24 표시)' : ''],
  ]);
  if (row.detailChecked) element('p', '기준일 ' + row.detailChecked, card).className = 'reference-note';
  const actions = element('div', '', card);
  actions.className = 'provider-links';
  detailButton(actions, () => openTrainingDetail(row));
  link(actions, trainingLinkLabel(row), row.url);
}

async function trainingOpenings(section, initialQuery) {
  section.className = 'inline-training';
  const heading = element('h3', '고용24 모집 중인 훈련과정', section);
  heading.className = 'openings-heading';
  const enrollment = element('div', '', section);
  enrollment.className = 'enrollment-link';
  link(enrollment, '국민내일배움카드 발급 신청 ↗', 'https://www.work24.go.kr/hr/h/a/1100/selectIssuGudn.do');
  const filters = element('div', '', section);
  filters.className = 'controls';
  const search = element('input', '', filters);
  search.type = 'search';
  search.placeholder = '과정명·훈련기관 검색';
  search.setAttribute('aria-label', search.placeholder);
  search.value = initialQuery;
  const district = element('select', '', filters);
  district.setAttribute('aria-label', '훈련지역 시·군·구');
  district.add(new Option('시·군·구 전체', ''));
  const status = element('p', '모집 공고를 불러오는 중입니다.', section);
  status.setAttribute('role', 'status');
  const results = element('div', '', section);
  results.className = 'training-directory';
  const more = element('button', '모집 공고 더 보기', section);
  more.type = 'button';
  more.hidden = true;
  const actions = element('div', '', section);
  actions.className = 'directory-footer';
  link(actions, '고용24에서 전국 과정 검색·신청 ↗', 'https://www.work24.go.kr/hr/a/a/1100/trnnCrsInf.do');
  try {
    if (!datasets.has('training-openings')) {
      const response = await fetch('training-openings.json');
      if (!response.ok) throw new Error('Training openings unavailable');
      datasets.set('training-openings', await response.json());
    }
    if (!results.isConnected) return;
    const {rows, checkedDate, detailCheckedDate} = datasets.get('training-openings');
    const today = todayInKorea();
    const checkedLabel = detailCheckedDate || checkedDate;
    districtChoices(district, rows, region.value);
    applyDistrict(district);
    let limit = 12;
    function renderOpenings() {
      const query = search.value.trim().toLowerCase();
      const conditions = row => (!region.value || row.region === region.value) && districtMatches(row, district.value) &&
        [row.title, row.institution, row.district].join(' ').toLowerCase().includes(query);
      // 1.1.13 — 신청 가능한(모집중) 과정만 보여 준다. 모집마감·정보 없음 과정은 뺀다.
      const matches = rows.filter(row => conditions(row) && row.status === '모집중' && row.end >= today);
      matches.sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.title.localeCompare(b.title, 'ko'));
      results.replaceChildren();
      status.textContent = matches.length
        ? '모집 중 ' + matches.length.toLocaleString('ko-KR') + '건 · ' + checkedLabel + ' 고용24 확인'
        : '이 조건에 맞는 모집 중인 과정이 없습니다(' + checkedLabel + ' 확인). 고용24에서 전체 과정을 찾을 수 있습니다.';
      more.hidden = matches.length <= limit;
      for (const row of matches.slice(0, limit)) trainingCard(row, results);
    }
    search.oninput = district.onchange = () => { limit = 12; renderOpenings(); };
    more.onclick = () => { limit += 12; renderOpenings(); };
    renderOpenings();
  } catch {
    if (status.isConnected) status.textContent = '공고를 불러오지 못했습니다. 고용24에서 검색할 수 있습니다.';
  }
}

async function showProviderDirectory(parent, kind) {
  const key = kind + '-directory';
  const status = element('p', '목록을 불러오는 중입니다.', parent);
  status.setAttribute('role', 'status');
  try {
    if (!datasets.has(key)) {
      const response = await fetch(key + '.json');
      if (!response.ok) throw new Error('Directory unavailable');
      datasets.set(key, await response.json());
    }
    if (!parent.isConnected) return;
    const { rows, total, checkedDate } = datasets.get(key);
    if (rows.length !== total) status.textContent = '수집 시점에 따라 공식 조회 건수와 달라질 수 있습니다.';
    else status.remove();
    const filters = element('div', '', parent);
    filters.className = 'controls provider-directory';
    const search = element('input', '', filters);
    search.type = 'search';
    search.placeholder = '이름·주소 검색';
    search.setAttribute('aria-label', search.placeholder);
    const district = element('select', '', filters);
    district.setAttribute('aria-label', '시·군·구');
    district.add(new Option('시·군·구 전체', ''));
    const aliases = {
      경남: ['경상남도'], 경북: ['경상북도'], 충남: ['충청남도'], 충북: ['충청북도'],
      전남: ['전라남도'], 전북: ['전라북도'],
      전남광주통합특별시: ['광주', '전남', '전라남도'],
    };
    const prefixes = [region.value, ...(aliases[region.value] || [])];
    const inRegion = rows.filter(row => !region.value || prefixes.some(prefix => row.address.startsWith(prefix)));
    const districtOf = row => row.address.trim().split(/\s+/)[1] || '';
    const districtKey = row => region.value ? districtOf(row) : 'r:' + row.address.trim().split(/\s+/).slice(0, 2).join(' ');
    const districtLabel = key => key.startsWith('r:') ? key.slice(2) : key;
    const districtNames = new Map();
    for (const row of inRegion) {
      if (!/[시군구]$/.test(districtOf(row))) continue;
      const key = districtKey(row);
      if (!districtNames.has(key)) districtNames.set(key, districtLabel(key));
    }
    for (const key of [...districtNames.keys()].sort((a, b) => districtLabel(a).localeCompare(districtLabel(b), 'ko'))) {
      district.add(new Option(districtNames.get(key), key));
    }
    applyDistrict(district);
    const mapBar = element('div', '', parent);
    mapBar.className = 'mv-bar';
    const inDistrict = row => !district.value ||
      (district.value.startsWith('r:') ? row.address.trim().startsWith(district.value.slice(2)) : districtOf(row) === district.value);
    const count = element('p', '', parent);
    count.setAttribute('role', 'status');
    const results = element('ul', '', parent);
    results.className = 'provider-list';
    const more = element('button', '더 보기', parent);
    more.type = 'button';
    let limit = 20;
    const mapHost = element('div', '', parent);
    mapHost.className = 'mv-host';
    mapHost.hidden = true;
    const mapView = GonggongmoaMap.createView({
      host: mapHost,
      mapLabel: kind === 'culture' ? '문화누리카드 이용처 지도' : '스포츠강좌이용권 시설 지도',
      center: () => mapCenterFor(region.value, district.value),
      toast: message => toast(message),
      emptyText: '지도에 표시할 이용처가 없어요.',
    });
    let currentMatches = [];
    let mapTimer = 0;
    let refreshDirectory = null;
    function mapItems(rows) {
      return rows.map((row, index) => ({
        id: kind + ':' + index, name: row.name, address: row.address, lat: row.lat, lng: row.lng,
        badge: kind === 'culture' ? '문화누리카드 이용처' : '스포츠강좌이용권 시설',
        facts: [['분류', row.category], ['전화', row.phone]],
        detail: () => openProviderDetail(row, kind),
      }));
    }
    const mapToggle = GonggongmoaMap.createToggle(mapBar, view => {
      const mapMode = view === 'map';
      results.hidden = mapMode;
      mapHost.hidden = !mapMode;
      if (mapMode) {
        more.hidden = true;
        mapView.show();
        mapView.setItems(mapItems(currentMatches), { total: currentMatches.length });
      } else {
        mapView.hide();
        if (refreshDirectory) refreshDirectory();
      }
    });

    function renderDirectory() {
      const keyword = search.value.trim().toLowerCase();
      const matches = inRegion.filter(row => inDistrict(row) &&
        [row.name, row.address, row.category].join(' ').toLowerCase().includes(keyword));
      currentMatches = matches;
      count.textContent = matches.length ? matches.length.toLocaleString('ko-KR') + '곳' + (checkedDate ? ' · 기준일 ' + checkedDate : '') : '수록된 목록에 해당 결과가 없습니다.';
      results.replaceChildren();
      more.hidden = mapToggle.view === 'map' || matches.length <= limit;
      for (const row of matches.slice(0,limit)) {
        const item = element('li', '', results);
        element('strong', row.name, item);
        element('span', [row.category, row.address].filter(Boolean).join(' · '), item);
        if (/^[0-9-]+$/.test(row.phone || '')) {
          const phone = element('a', row.phone, item);
          phone.href = 'tel:' + row.phone;
        }
        if (row.address) mapLinks(item, [row.name, row.address].filter(Boolean).join(' '));
      }
      if (mapToggle.view === 'map') {
        clearTimeout(mapTimer);
        mapTimer = setTimeout(() => {
          if (mapToggle.view === 'map') mapView.setItems(mapItems(currentMatches), { total: currentMatches.length });
        }, 220);
      }
    }

    search.oninput = district.onchange = () => { limit = 20; renderDirectory(); };
    more.onclick = () => { limit += 20; renderDirectory(); };
    refreshDirectory = renderDirectory;
    renderDirectory();
  } catch {
    if (parent.isConnected) status.textContent = '목록을 불러오지 못했습니다.';
  }
}

async function showEnergyDirectory(parent) {
  const form = element('form', '', parent);
  form.className = 'controls provider-directory energy-filters';
  const search = element('input', '', form);
  search.type = 'search';
  search.placeholder = '가맹점명·주소 검색';
  search.setAttribute('aria-label', search.placeholder);
  const card = element('select', '', form);
  card.setAttribute('aria-label', '카드사');
  for (const [label, value] of [['전체 카드사', ''], ['BC', 'BC'], ['롯데', 'LT'], ['삼성', 'SA'],
    ['KB국민', 'KB'], ['신한', 'SN'], ['현대', 'HD']]) card.add(new Option(label, value));
  const district = element('select', '', form);
  district.setAttribute('aria-label', '시·군·구');
  district.add(new Option('시·군·구 전체', ''));
  const sort = element('select', '', form);
  sort.setAttribute('aria-label', '정렬');
  sort.add(new Option('등유 낮은 가격순', '1'));
  sort.add(new Option('등유 높은 가격순', '2'));
  element('button', '검색', form).type = 'submit';
  const note = element('p', '등유 가격은 한국에너지공단 가맹점 조회 기준(당일 오전 8시)입니다. 방문 전 실제 가격과 영업 여부를 확인하세요.', parent);
  note.className = 'directory-note';
  const mapBar = element('div', '', parent);
  mapBar.className = 'mv-bar';
  const count = element('p', '', parent);
  count.setAttribute('role', 'status');
  const results = element('ul', '', parent);
  results.className = 'provider-list';
  const more = element('button', '더 보기', parent);
  more.type = 'button';
  more.hidden = true;
  let filters;
  let page = 0;
  let sequence = 0;
  const mapHost = element('div', '', parent);
  mapHost.className = 'mv-host';
  mapHost.hidden = true;
  const mapView = GonggongmoaMap.createView({
    host: mapHost,
    mapLabel: '에너지바우처 가맹점 지도',
    center: () => mapCenterFor(region.value, district.selectedOptions[0]?.dataset?.name || ''),
    toast: message => toast(message),
    emptyText: '지도에 표시할 가맹점이 없어요.',
  });
  let currentMatches = [];
  let lastMoreHidden = true;
  let mapTimer = 0;
  function mapItems(rows) {
    return rows.map((row, index) => {
      const price = Number(row.price || 0);
      const kinds = String(row.products || '').split(',')
        .map(code => ({ C004: '등유', K015: 'LPG' }[code.trim()])).filter(Boolean);
      return {
        id: 'energy:' + index, name: row.name, address: row.address, lat: row.lat, lng: row.lng,
        badge: row.category || '에너지바우처 가맹점',
        facts: [
          ['취급 카드', row.category],
          ['등유', price > 0 ? price.toLocaleString('ko-KR') + '원/L' : ''],
          ['판매 연료', kinds.join(' · ')],
          ['전화', row.phone],
        ],
        detail: () => openEnergyDetail(row),
      };
    });
  }
  const mapToggle = GonggongmoaMap.createToggle(mapBar, view => {
    const mapMode = view === 'map';
    results.hidden = mapMode;
    mapHost.hidden = !mapMode;
    more.hidden = mapMode || lastMoreHidden;
    if (mapMode) {
      mapView.show();
      mapView.setItems(mapItems(currentMatches), { total: currentMatches.length });
    } else {
      mapView.hide();
    }
  });

  try {
    if (!datasets.has('energy-areas')) {
      const response = await fetch('energy-areas.json');
      if (response.ok) datasets.set('energy-areas', await response.json());
    }
  } catch {}
  function fillDistricts() {
    district.replaceChildren(new Option('시·군·구 전체', ''));
    const areas = datasets.get('energy-areas');
    if (!areas) return;
    const alias = { 광주: '전남광주통합특별시', 전남: '전남광주통합특별시' };
    const sido = alias[region.value] || region.value;
    for (const group of areas.sido) {
      if (sido && group.name !== sido) continue;
      if (!group.districts.length) continue;
      const section = document.createElement('optgroup');
      section.label = group.name;
      for (const item of group.districts) {
        const option = new Option(sido ? item.name : group.name + ' ' + item.name, item.code);
        option.dataset.name = item.name;
        section.append(option);
      }
      district.append(section);
    }
    district.disabled = district.options.length === 1;
    applyDistrict(district);
  }
  fillDistricts();

  async function load(reset) {
    const current = ++sequence;
    if (reset) {
      page = 0;
      filters = { region: region.value, keyword: search.value.trim(), card: card.value,
        district: district.value, sort: sort.value };
      results.replaceChildren();
      currentMatches = [];
      lastMoreHidden = true;
      more.hidden = true;
    }
    more.disabled = true;
    count.textContent = '가맹점을 조회하는 중입니다.';
    try {
      const query = new URLSearchParams({ ...filters, page: page + 1 });
      const response = await fetch('api/energy-directory?' + query, { cache: 'no-store' });
      if (!response.ok) throw new Error('Energy directory unavailable');
      const payload = await response.json();
      if (current !== sequence || !parent.isConnected) return;
      let rows, total, fallback = null;
      if (payload && payload.staticFallback) {
        // 정적 웹(GitHub Pages·Cloudflare Pages)에는 앱의 네이티브 가맹점 조회(/api/energy-directory)가 없다.
        // 배포에 함께 넣은 공개 표본(api/energy-directory)을 브라우저에서 골라 보여 주고, 전체 조회는 앱으로 안내한다.
        const PAGE_SIZE = 20;
        const all = Array.isArray(payload.rows) ? payload.rows : [];
        const provincePrefixes = {
          '서울': ['서울'], '부산': ['부산'], '대구': ['대구'], '인천': ['인천'], '광주': ['광주', '전남광주통합특별시'], '대전': ['대전'],
          '울산': ['울산'], '세종': ['세종'], '경기': ['경기'], '강원': ['강원'], '충북': ['충청북도', '충북'],
          '충남': ['충청남도', '충남'], '전북': ['전북', '전라북도'], '전남': ['전라남도', '전남'],
          '경북': ['경상북도', '경북'], '경남': ['경상남도', '경남'], '제주': ['제주'],
          '전남광주통합특별시': ['전남광주통합특별시', '광주', '전라남도', '전남'],
        };
        const cardNames = { BC: 'BC카드', LT: '롯데카드', SA: '삼성카드', KB: 'KB국민카드', SN: '신한카드', HD: '현대카드' };
        let districtName = '';
        if (filters.district) {
          const areas = datasets.get('energy-areas');
          for (const group of (areas && areas.sido) || []) {
            for (const item of group.districts || []) {
              if (String(item.code) === String(filters.district)) districtName = item.name;
            }
          }
        }
        const prefixes = filters.region ? (provincePrefixes[filters.region] || [filters.region]) : null;
        const cardName = cardNames[filters.card] || '';
        const keyword = filters.keyword.toLowerCase();
        const matches = all.filter(row => {
          const address = row.address || '';
          if (prefixes && !prefixes.some(prefix => address.startsWith(prefix))) return false;
          if (districtName && !address.includes(districtName) && !address.includes(districtName.split(' ').pop())) return false;
          if (cardName && !String(row.category || '').split(',').map(s => s.trim()).includes(cardName)) return false;
          if (keyword && ![row.name, row.address, row.category].join(' ').toLowerCase().includes(keyword)) return false;
          return true;
        });
        const start = page * PAGE_SIZE;
        rows = matches.slice(start, start + PAGE_SIZE);
        total = matches.length;
        currentMatches = matches;
        page++;
        fallback = { start, totalMatches: total, allCount: all.length, checkedDate: payload.checkedDate || '', fullTotal: Number(payload.total || 0) };
      } else {
        rows = payload.rows;
        total = payload.total;
        currentMatches = currentMatches.concat(rows);
        page++;
      }
      for (const row of rows) {
        const item = element('li', '', results);
        element('strong', row.name, item);
        element('span', [row.category, row.address].filter(Boolean).join(' · '), item);
        const price = Number(row.price || 0);
        const kinds = String(row.products || '').split(',')
          .map(code => ({ C004: '등유', K015: 'LPG' }[code.trim()])).filter(Boolean);
        if (price > 0 || kinds.length) {
          const meter = element('span', '', item);
          meter.className = 'energy-meter';
          if (price > 0) element('b', '등유 ' + price.toLocaleString('ko-KR') + '원/L', meter);
          for (const kind of kinds) element('em', kind, meter);
        }
        if (/^[0-9-]+$/.test(row.phone)) {
          const phone = element('a', row.phone, item);
          phone.href = 'tel:' + row.phone;
        }
        // 1.1.13 — 에너지바우처 가맹점 주소로 카카오맵·네이버지도 검색 링크를 붙인다.
        if (row.address) mapLinks(item, [row.name, row.address].filter(Boolean).join(' '));
      }
      if (fallback) {
        count.textContent = fallback.totalMatches
          ? '전체 ' + (fallback.fullTotal || fallback.allCount).toLocaleString('ko-KR') + '곳 중 수록 표본 ' + fallback.totalMatches.toLocaleString('ko-KR') + '곳'
          : '수록된 표본에 해당하는 가맹점이 없습니다.';
        note.textContent = '웹에서는 수록된 표본 ' + fallback.allCount.toLocaleString('ko-KR') + '곳' +
          (fallback.checkedDate ? '(기준일 ' + fallback.checkedDate + ')' : '') + '만 보여 드려요. 전체 가맹점 조회는 공공모아 앱에서 할 수 있어요.';
        lastMoreHidden = !rows.length || fallback.start + rows.length >= fallback.totalMatches;
        more.hidden = mapToggle.view === 'map' || lastMoreHidden;
      } else {
        count.textContent = total ? total.toLocaleString('ko-KR') + '건 · ' +
          results.children.length.toLocaleString('ko-KR') + '건 표시' : '조건에 맞는 가맹점이 없습니다.';
        lastMoreHidden = !rows.length || results.children.length >= total;
        more.hidden = mapToggle.view === 'map' || lastMoreHidden;
      }
      if (mapToggle.view === 'map') {
        clearTimeout(mapTimer);
        mapTimer = setTimeout(() => {
          if (mapToggle.view === 'map') mapView.setItems(mapItems(currentMatches), { total: currentMatches.length });
        }, 160);
      }
    } catch {
      if (current !== sequence || !parent.isConnected) return;
      count.textContent = '가맹점 조회에 실패했습니다. 다시 검색해 주세요.';
    } finally {
      if (current === sequence) more.disabled = false;
    }
  }
  form.onsubmit = event => { event.preventDefault(); load(true); };
  card.onchange = district.onchange = sort.onchange = () => load(true);
  more.onclick = () => load(false);
  await load(true);
}


function programProviders(card, use) {
  const section = element('section', '', card);
  section.className = 'provider-details provider-actions';
  if (use.key === 'childcare') showChildcareDirectory(section);
  else if (use.key === 'energy') showEnergyDirectory(section);
  else showProviderDirectory(section, use.key);
}

async function showChildcareDirectory(parent) {
  const directory = element('div', '', parent);
  directory.className = 'provider-directory';
  const status = element('p', '제공기관을 불러오는 중입니다.', directory);
  status.setAttribute('role', 'status');
  try {
    if (!datasets.has('childcare')) {
      const response = await fetch('childcare-providers.json');
      if (!response.ok) throw new Error('Provider data unavailable');
      datasets.set('childcare', await response.json());
    }
    const {rows, reference} = datasets.get('childcare');
    if (!parent.isConnected) return;
    const filters = element('div', '', directory);
    filters.className = 'controls';
    const province = element('select', '', filters);
    province.setAttribute('aria-label', '아이돌봄 제공기관 시·도');
    const district = element('select', '', filters);
    district.setAttribute('aria-label', '아이돌봄 제공기관 시·군·구');
    province.add(new Option('전국', ''));
    for (const value of [...new Set(rows.map(row => row.region))].sort((a,b) => a.localeCompare(b,'ko'))) {
      province.add(new Option(value));
    }
    if ([...province.options].some(option => option.value === region.value)) province.value = region.value;
    const results = element('ul', '', directory);
    results.className = 'provider-list';
    const more = element('button', '제공기관 더 보기', directory);
    more.type = 'button';
    let limit = 12;
    more.onclick = () => { limit += 12; renderProviders(); };
    function renderProviders() {
      results.replaceChildren();
      const matches = rows.filter(row => (!province.value || row.region === province.value) &&
        districtMatches(row, district.value));
      more.hidden = matches.length <= limit;
      status.textContent = matches.length + '개 제공기관' + (reference ? ' · 기준일 ' + reference : '');
      for (const row of matches.slice(0, limit)) {
        const item = element('li', '', results);
        element('strong', row.name, item);
        element('span', row.region + ' ' + row.district, item);
        if (/^[\d-]+$/.test(row.phone)) {
          const phone = element('a', row.phone, item);
          phone.href = 'tel:' + row.phone;
          phone.setAttribute('aria-label', row.name + ' 전화 ' + row.phone);
        }
        if (row.address) mapLinks(item, [row.name, row.address].filter(Boolean).join(' '));
        else mapLinks(item, [row.name, row.region, row.district].filter(Boolean).join(' '));
      }
    }
    function updateDistricts() {
      limit = 12;
      districtChoices(district, rows, province.value);
      applyDistrict(district);
      renderProviders();
    }
    province.onchange = updateDistricts;
    district.onchange = () => { limit = 12; renderProviders(); };
    updateDistricts();
  } catch {
    status.textContent = '제공기관 목록을 불러오지 못했습니다.';
  }
}


async function businessOpenings(panel) {
  const official = 'https://www.bizinfo.go.kr/web/lay1/bbs/S1T122C128/AS/74/list.do';
  const controls = element('div', '', panel);
  controls.className = 'controls';
  const search = element('input', '', controls);
  search.type = 'search';
  search.placeholder = '사업명·기관 검색';
  search.setAttribute('aria-label', search.placeholder);
  const category = element('select', '', controls);
  category.setAttribute('aria-label', '사업자 지원 분야');
  category.add(new Option('전체 분야', ''));
  // 1.1.13 — 사업자 지원에도 지역(주소) 필터를 둔다. 데이터에는 시·도 단위 지역만 있다.
  const area = element('select', '', controls);
  area.setAttribute('aria-label', '지역(시·도)');
  area.add(new Option('전체 지역', ''));
  if (region.value) area.value = region.value;
  const status = element('p', '사업자 공고를 불러오는 중입니다.', panel);
  status.setAttribute('role', 'status');
  const results = element('div', '', panel);
  results.className = 'training-directory';
  const more = element('button', '사업자 공고 더 보기', panel);
  more.type = 'button';
  more.hidden = true;
  const actions = element('div', '', panel);
  actions.className = 'directory-footer';
  link(actions, '기업마당 전체 공고 보기 ↗', official);
  try {
    if (!datasets.has('business-openings')) {
      const response = await fetch('business-openings.json');
      if (!response.ok) throw new Error('Business notices unavailable');
      datasets.set('business-openings', await response.json());
    }
    if (!results.isConnected) return;
    const today = todayInKorea();
    const {rows, detailCheckedDate} = datasets.get('business-openings');
    const checkedLabel = detailCheckedDate || today;
    const areaNames = [...new Set(rows.flatMap(row => String(row.region || '').split(/[·ㆍ,\/]/).map(value => value.trim()).filter(Boolean)))]
      .sort((a, b) => a.localeCompare(b, 'ko'));
    for (const value of areaNames) area.add(new Option(provinceLabel(value), value));
    if (region.value) area.value = region.value;
    const inArea = (row, value) => !value || String(row.region || '').split(/[·ㆍ,\/]/).map(item => item.trim()).includes(value) ||
      (value === '전남광주통합특별시' && ['전남', '광주', '전남광주통합특별시'].includes(row.region));
    const available = rows.filter(row => row.start <= today && row.end >= today);
    for (const value of [...new Set(available.map(row => row.category).filter(Boolean))].sort((a,b) => a.localeCompare(b,'ko'))) {
      category.add(new Option(value));
    }
    let limit = 18;
    function renderNotices() {
      const keyword = search.value.trim().toLowerCase();
      const matches = available.filter(row => inArea(row, area.value) && (!category.value || row.category === category.value) &&
        [row.title, row.agency].join(' ').toLowerCase().includes(keyword));
      results.replaceChildren();
      status.textContent = matches.length ? '신청 기간 중인 공고 ' + matches.length.toLocaleString('ko-KR') + '건 · ' + checkedLabel + ' 상세 확인' :
        '이 조건에 맞는 사업자 공고가 없습니다.';
      for (const row of matches.slice(0, limit)) {
        const card = element('article', '', results);
        card.className = 'training-entry business-entry';
        const labels = element('div', '', card);
        labels.className = 'entry-labels';
        element('span', [row.category, row.region || '지역 요건 확인'].filter(Boolean).join(' · '), labels).className = 'program-label';
        element('h3', row.title, card);
        element('p', [row.ministry, row.operator || row.agency].filter(Boolean).join(' · '), card).className = 'training-institution';
        entryFacts(card, [
          ['신청 기간', dateRange(row.start, row.end)],
          ['지원 대상', businessTarget(row)],
          ['신청 방법', businessApply(row)],
        ], ['지원 대상', '신청 방법']);
        element('p', '기준일 ' + (row.detailChecked || checkedLabel), card).className = 'reference-note';
        const actions = element('div', '', card);
        actions.className = 'provider-links';
        detailButton(actions, () => openBusinessDetail(row));
        link(actions, '공고문 상세 ↗', row.url);
        link(actions, '온라인 신청 바로가기 ↗', row.applyUrl);
      }
      more.hidden = matches.length <= limit;
    }
    search.oninput = category.onchange = area.onchange = () => { limit = 18; renderNotices(); };
    more.onclick = () => { limit += 18; renderNotices(); };
    renderNotices();
  } catch {
    if (status.isConnected) status.textContent = '공고를 불러오지 못했습니다.';
  }
}

/* ══ 1.1.14 — 지원사업: 정부24 공공서비스(혜택) + 상황·내 조건·마감 ═════════ */
const SUPPORT_MODES = ['gov24', 'education', 'training', 'business', 'culture', 'sports', 'childcare', 'energy', 'manual'];
const SUPPORT_PERSONAL_MODES = [
  ['gov24', '정부24 혜택'],
  ['education', '내일배움카드'],
  ['culture', '문화누리카드'],
  ['sports', '스포츠 강좌이용권'],
  ['childcare', '아이돌봄 서비스'],
  ['energy', '에너지바우처'],
  ['training', '국비교육'],
  ['manual', '매뉴얼'],
];
const SUPPORT_BUSINESS_MODES = [['business', '사업자 공고'], ['manual', '매뉴얼']];
const SUPPORT_CONDITIONS_KEY = 'gonggongmoa:support-conditions';
const SUPPORT_AGE_BANDS = [['10', '10대', 10, 19], ['20', '20대', 20, 29], ['30', '30대', 30, 39], ['40', '40대', 40, 49], ['50', '50대', 50, 59], ['60', '60대', 60, 69], ['70', '70대 이상', 70, 120]];
const SUPPORT_TAG_GROUPS = ['일·학교', '집·가족', '지원 필요'];
const SUPPORT_TAGS = [
  { group: '일·학교', key: 'job', label: '구직 중', codes: ['0327'] },
  { group: '일·학교', key: 'work', label: '직장인', codes: ['0326'] },
  { group: '일·학교', key: 'student', label: '학생', codes: ['0317', '0318', '0319', '0320'] },
  { group: '일·학교', key: 'startup', label: '창업 준비', codes: ['1101'] },
  { group: '일·학교', key: 'smallbiz', label: '소상공인·자영업', codes: ['1102', '1201', '1202', '1299'] },
  { group: '일·학교', key: 'farmer', label: '농림어업인', codes: ['0313', '0314', '0315', '0316'] },
  { group: '집·가족', key: 'single', label: '1인 가구', codes: ['0404'] },
  { group: '집·가족', key: 'multichild', label: '다자녀', codes: ['0411'] },
  { group: '집·가족', key: 'singleparent', label: '한부모·조손', codes: ['0403'] },
  { group: '집·가족', key: 'multicultural', label: '다문화', codes: ['0401'] },
  { group: '집·가족', key: 'pregnant', label: '임신·출산·난임', codes: ['0301', '0302', '0303'] },
  { group: '집·가족', key: 'nohouse', label: '무주택', codes: ['0412'] },
  { group: '집·가족', key: 'newmove', label: '신규 전입', codes: ['0413'] },
  { group: '집·가족', key: 'refugee', label: '북한이탈주민', codes: ['0402'] },
  { group: '지원 필요', key: 'disability', label: '장애', codes: ['0328'] },
  { group: '지원 필요', key: 'lowincome', label: '저소득·기초생활', codes: ['0201', '0202', '0203', '0204'] },
  { group: '지원 필요', key: 'veteran', label: '국가보훈', codes: ['0329'] },
  { group: '지원 필요', key: 'illness', label: '질병·질환', codes: ['0330'] },
  { group: '지원 필요', key: 'closingbiz', label: '폐업 예정·생계 곤란', codes: ['1103'] },
];
const SUPPORT_TAG_MAP = new Map(SUPPORT_TAGS.map(tag => [tag.key, tag]));
const SUPPORT_METHOD_LABELS = { online: '온라인 신청', visit: '방문 신청', mail: '우편 신청', phone: '전화 신청', other: '직접 신청', none: '신청 없이 받아요' };
const SUPPORT_SORTS = [['default', '조회·기본순'], ['deadline', '마감 임박순'], ['latest', '최신순']];
const SUPPORT_SITUATIONS = [
  ['youth-single', '청년 1인 가구', b => (jaCodesOf(b).has('0404') || /1인\s*가구|독거/.test(supportHay(b))) && (overlapsAge(b, 19, 39) || /청년/.test(supportHay(b)))],
  ['job', '구직 중', b => jaCodesOf(b).has('0327') || /구직|취업|실업|재취업|내일배움|직업훈련/.test(supportHay(b))],
  ['birth', '임신·출산', b => ['0301', '0302', '0303'].some(code => jaCodesOf(b).has(code)) || /임신|임산부|출산|난임|입양|산모|신생아|영아|부모급여/.test(supportHay(b))],
  ['multi', '다자녀', b => jaCodesOf(b).has('0411') || /다자녀|다둥이|셋째|둘째|세\s*자녀|2자녀|3자녀/.test(supportHay(b))],
  ['senior', '어르신', b => { const range = ageRangeOf(b); return Boolean((range && range[0] >= 60) || /어르신|노인|기초연금|장기요양|고령/.test(supportHay(b))); }],
  ['biz', '소상공인', b => ['1101', '1102', '1103', '1201', '1202', '1299'].some(code => jaCodesOf(b).has(code)) || /소상공인|자영업|사업자|창업|점포|전통시장/.test(supportHay(b))],
  ['low', '저소득', b => ['0201', '0202', '0203', '0204'].some(code => jaCodesOf(b).has(code)) || /기초생활|차상위|저소득|수급자|중위소득|생계급여|의료급여/.test(supportHay(b))],
  ['disabled', '장애', b => jaCodesOf(b).has('0328') || /장애/.test(supportHay(b))],
];
const SUPPORT_SITUATION_MAP = new Map(SUPPORT_SITUATIONS.map(([key, label, test]) => [key, { key, label, test }]));
const SUPPORT_URGENT_FILTER = b => { const days = gov24DaysLeft(b.endDate); return b.status === 'open' && days !== null && days >= 0 && days <= 30; };
let supportPersonalMode = 'gov24';
let gov24FilterHook = null;
let gov24FilterPanel = null;
let gov24Meta = null;
let supportConditions = readSupportConditions();

function readSupportConditions() {
  try {
    const raw = JSON.parse(localStorage.getItem(SUPPORT_CONDITIONS_KEY) || '{}');
    const age = Number.isInteger(raw.age) && raw.age >= 0 && raw.age <= 120 ? raw.age : null;
    const band = SUPPORT_AGE_BANDS.some(([key]) => key === raw.band) ? raw.band : null;
    const tags = Array.isArray(raw.tags) ? [...new Set(raw.tags.filter(key => typeof key === 'string' && SUPPORT_TAG_MAP.has(key)))] : [];
    return { age, band, tags };
  } catch { return { age: null, band: null, tags: [] }; }
}
function persistSupportConditions() {
  try { localStorage.setItem(SUPPORT_CONDITIONS_KEY, JSON.stringify(supportConditions)); } catch {}
}
function supportHay(b) {
  return [b.name, b.summary, b.target, b.content, b.field, b.org].join(' ');
}
function searchHay(b) {
  return [b.name, b.summary, b.target, b.content, b.field, b.org, b.receive].join(' ').toLowerCase();
}
function jaCodesOf(b) {
  const set = new Set(String(b?.ja || '').split(',').map(value => value.trim()).filter(Boolean));
  if (set.has('0322')) for (const code of [...set]) if (code.startsWith('03')) set.delete(code);
  if (set.has('0410')) for (const code of [...set]) if (code.startsWith('04')) set.delete(code);
  if (['0201', '0202', '0203', '0204', '0205'].every(code => set.has(code))) for (const code of [...set]) if (code.startsWith('02')) set.delete(code);
  return set;
}
function conditionGroup(code) {
  if (code.startsWith('02')) return 'income';
  if (code.startsWith('03')) return 'person';
  if (code.startsWith('04')) return 'house';
  if (code.startsWith('11') || code.startsWith('12')) return 'business';
  if (code.startsWith('21') || code.startsWith('22')) return 'corp';
  return 'other';
}
function ageRangeOf(b) {
  const min = Number.isInteger(b.ageMin) ? b.ageMin : null;
  const max = Number.isInteger(b.ageMax) ? b.ageMax : null;
  if (min === null && max === null) return null;
  return [min ?? 0, max ?? 120];
}
function overlapsAge(b, min, max) {
  const range = ageRangeOf(b);
  return Boolean(range && range[0] <= max && range[1] >= min);
}
function ageRangeLabel(range) {
  if (range[1] >= 120) return range[0] + '세 이상';
  if (range[0] <= 0) return range[1] + '세 이하';
  return range[0] + '~' + range[1] + '세';
}
function myAgeRange() {
  if (Number.isInteger(supportConditions.age)) return [supportConditions.age, supportConditions.age];
  const band = SUPPORT_AGE_BANDS.find(([key]) => key === supportConditions.band);
  return band ? [band[2], band[3]] : null;
}
function myAgeLabel() {
  if (Number.isInteger(supportConditions.age)) return '만 ' + supportConditions.age + '세';
  const band = SUPPORT_AGE_BANDS.find(([key]) => key === supportConditions.band);
  return band ? band[1] : '';
}
function normalProvinceName(name) {
  return ['전남', '광주', '전남광주통합특별시'].includes(name) ? '전남광주통합특별시' : name;
}
function sameProvinceName(a, b) { return normalProvinceName(a) === normalProvinceName(b); }
function sameDistrictName(a, b) {
  const x = String(a || '').trim();
  const y = String(b || '').trim();
  return Boolean(x && y) && (x === y || x.endsWith(' ' + y) || y.endsWith(' ' + x) || x.startsWith(y + ' ') || y.startsWith(x + ' '));
}
function scopeText(b) {
  if (!b.province) return '전국';
  return fullNameOf(b.province) + (b.district ? ' ' + b.district : '');
}
function gov24OrgLine(b) {
  const scope = scopeText(b);
  const org = String(b.org || '').trim();
  if (!org) return scope;
  if (!b.province) return org;
  if (org === scope) return org;
  return scope + ' · ' + org;
}
function gov24DateKey(value) {
  const match = String(value || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return match ? match[1] + '-' + match[2].padStart(2, '0') + '-' + match[3].padStart(2, '0') : '';
}
function gov24DaysLeft(endDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate || '')) return null;
  const today = todayInKorea();
  return Math.round((Date.parse(endDate + 'T00:00:00+09:00') - Date.parse(today + 'T00:00:00+09:00')) / 86400000);
}
function gov24Badge(b) {
  const days = gov24DaysLeft(b.endDate);
  if (b.status === 'open' && days !== null) {
    if (days <= 0) return { text: '오늘 마감', tone: 'urgent' };
    return { text: 'D-' + days, tone: days <= 7 ? 'urgent' : days <= 30 ? 'soon' : 'normal' };
  }
  if (b.status === 'always') return { text: (b.methods || []).includes('none') ? '신청 불필요' : '상시 신청', tone: 'always' };
  return { text: '기한 확인', tone: 'unknown' };
}
function methodLabelsOf(b) {
  return [...new Set((b.methods || []).map(method => SUPPORT_METHOD_LABELS[method]).filter(Boolean))];
}
function gov24DeadlineText(b) {
  const days = gov24DaysLeft(b.endDate);
  const suffix = b.status === 'open' && days !== null ? (days <= 0 ? '오늘 마감' : days + '일 남음') : '';
  const raw = b.deadline || (b.status === 'always' ? '상시신청' : '공식 안내 확인');
  return suffix ? raw + ' (' + suffix + ')' : raw;
}
function hasMyConditions() {
  return Boolean(region.value || currentDistrict() || supportConditions.age !== null || supportConditions.band || supportConditions.tags.length);
}
function supportConditionSummary() {
  const parts = [region.value ? headerRegionText(true) : '전국'];
  const age = myAgeLabel();
  if (age) parts.push(age);
  if (supportConditions.tags.length) parts.push(supportConditions.tags.length + '개 조건');
  return parts.join(' · ');
}
function supportRegionMatches(b) {
  const province = region.value;
  if (!province) return true;
  if (!b.province) return true;
  if (!sameProvinceName(b.province, province)) return false;
  const district = currentDistrict();
  if (district && b.district && !sameDistrictName(b.district, district)) return false;
  return true;
}
function supportAgeMismatch(b) {
  const range = myAgeRange();
  if (!range) return false;
  const target = ageRangeOf(b);
  if (!target) return false;
  return range[1] < target[0] || range[0] > target[1];
}
function supportConditionMismatch(b) {
  const selected = supportConditions.tags.map(key => SUPPORT_TAG_MAP.get(key)).filter(Boolean);
  if (!selected.length) return false;
  const ja = jaCodesOf(b);
  for (const group of ['person', 'house', 'income', 'business']) {
    const benefitCodes = [...ja].filter(code => conditionGroup(code) === group);
    if (!benefitCodes.length) continue;
    const mine = new Set(selected.flatMap(tag => tag.codes).filter(code => conditionGroup(code) === group));
    if (!mine.size) continue;
    if (!benefitCodes.some(code => mine.has(code))) return true;
  }
  return false;
}
function supportMatchesMyConditions(b) {
  return supportRegionMatches(b) && !supportAgeMismatch(b) && !supportConditionMismatch(b);
}
function supportSituationMatches(key, b) {
  if (key === 'urgent') return SUPPORT_URGENT_FILTER(b);
  const situation = SUPPORT_SITUATION_MAP.get(key);
  return situation ? situation.test(b) : true;
}
// 1.1.16 — 홈 미리보기 '전체보기 >' 와 상세 시트 '더 보기'가 지원사업 탭에 필터를 넘기는 주소(?situation=·&sort=·&query=).
function readingSupportFilter() {
  const [requested, filter] = location.hash.slice(1).split('?');
  if (!filter || (requested !== 'support' && requested !== 'providers')) return null;
  const params = new URLSearchParams(filter);
  const situation = params.get('situation') || '';
  const sort = params.get('sort') || '';
  if (!situation && !sort) return null;
  return { situation, sort };
}
function openGov24Filter(change) {
  if (gov24FilterHook && gov24FilterPanel?.isConnected) { gov24FilterHook(change); return; }
  const params = new URLSearchParams();
  if (change.situation) params.set('situation', change.situation);
  if (change.sort) params.set('sort', change.sort);
  if (change.query) params.set('query', change.query);
  const qs = params.toString();
  const target = 'support?mode=gov24' + (qs ? '&' + qs : '');
  if (location.hash.slice(1) === target) render();
  else location.hash = target;
}
function sortGov24(list, sort) {
  const copy = [...list];
  if (sort === 'deadline') {
    const deadlineRank = b => {
      const days = gov24DaysLeft(b.endDate);
      return b.status === 'open' && days !== null && days >= 0 ? days : Infinity;
    };
    copy.sort((a, b) => deadlineRank(a) - deadlineRank(b) || (b.views || 0) - (a.views || 0) || String(a.name).localeCompare(String(b.name), 'ko'));
  } else if (sort === 'latest') {
    copy.sort((a, b) => gov24DateKey(b.registered || b.modified).localeCompare(gov24DateKey(a.registered || a.modified)) || (b.views || 0) - (a.views || 0));
  }
  return copy;
}
function judgeBenefit(b) {
  const items = [];
  const province = region.value;
  const district = currentDistrict();
  const selected = supportConditions.tags.map(key => SUPPORT_TAG_MAP.get(key)).filter(Boolean);
  const range = myAgeRange();
  if (!province && !district && !range && !selected.length) return null;
  if (!province) items.push({ state: 'check', text: '사는 곳이 전국으로 되어 있어 지역 조건은 비교하지 않았어요.' });
  else if (!b.province) items.push({ state: 'ok', text: '전국 대상 사업이에요.' });
  else if (sameProvinceName(b.province, province)) {
    if (b.district && district && !sameDistrictName(b.district, district)) items.push({ state: 'no', text: fullNameOf(b.province) + ' ' + b.district + ' 대상이라 내 지역(' + district + ')과 달라요.' });
    else if (b.district && !district) items.push({ state: 'check', text: fullNameOf(b.province) + ' ' + b.district + ' 대상이에요. 시·군·구를 고르면 더 정확히 볼 수 있어요.' });
    else items.push({ state: 'ok', text: '거주 지역(' + fullNameOf(province) + (district ? ' ' + district : '') + ') 대상에 포함돼요.' });
  } else items.push({ state: 'no', text: fullNameOf(b.province) + ' 대상이라 내 지역(' + fullNameOf(province) + ')과 달라요.' });
  const target = ageRangeOf(b);
  if (target) {
    const label = ageRangeLabel(target);
    if (!range) items.push({ state: 'check', text: '대상 연령은 ' + label + '이에요. 나이를 입력하면 비교해 드려요.' });
    else if (range[1] < target[0] || range[0] > target[1]) items.push({ state: 'no', text: '대상 연령(' + label + ')과 내 나이(' + myAgeLabel() + ')가 달라요.' });
    else items.push({ state: 'ok', text: '대상 연령(' + label + ')에 내 나이(' + myAgeLabel() + ')가 들어요.' });
  }
  const ja = jaCodesOf(b);
  for (const tag of selected) {
    const group = conditionGroup(tag.codes[0]);
    const benefitCodes = [...ja].filter(code => conditionGroup(code) === group);
    const tagCodes = tag.codes.filter(code => conditionGroup(code) === group);
    if (!benefitCodes.length) items.push({ state: 'check', text: "'" + tag.label + "' 조건이 지원조건 코드에 따로 표시되지 않았어요(원문 확인)." });
    else if (tagCodes.some(code => ja.has(code))) items.push({ state: 'ok', text: "'" + tag.label + "' 조건이 이 사업의 대상 조건에 들어 있어요." });
    else items.push({ state: 'check', text: '이 사업의 ' + tag.label + ' 조건은 원문에서 확인해 주세요.' });
  }
  items.push({ state: 'check', text: '소득·재산 등 세부 선정 기준은 정부24 원문에서 확인하세요.' });
  return items;
}
async function shareBenefit(b) {
  const title = b.name || '';
  const summary = [scopeText(b), gov24DeadlineText(b)].filter(Boolean).join(' · ');
  const url = b.url || '';
  try {
    if (navigator.share) {
      await navigator.share({ title, text: title + '\n' + summary, url });
      return;
    }
  } catch (error) {
    if (error && error.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText([title, summary, url].filter(Boolean).join('\n'));
    toast('혜택 정보를 복사했어요. 원하는 곳에 붙여넣어 공유하세요.');
  } catch {
    toast('공유할 수 없어요. 상세 화면의 내용을 길게 눌러 복사해 주세요.');
  }
}
function openGov24Detail(b) {
  if (b && b.id && (favoriteAlerts.fresh.has(b.id) || favoriteAlerts.changed.has(b.id))) acknowledgeBenefit(b);
  const meta = gov24Meta || {};
  openSheet({
    title: b.name,
    detail: true,
    build: body => {
      const head = element('div', '', body);
      head.className = 'detail-head';
      const badge = gov24Badge(b);
      element('strong', badge.text, head).className = 'entry-status ' + (['urgent', 'soon', 'normal'].includes(badge.tone) ? 'open' : 'plain');
      for (const label of methodLabelsOf(b)) element('span', label, head).className = 'gov24-method';
      if (b.field) element('span', b.field, head).className = 'program-label';
      element('p', gov24OrgLine(b), head).className = 'detail-sub';

      const judge = judgeBenefit(b);
      const judgeSection = element('section', '', body);
      judgeSection.className = 'detail-section gov24-judge';
      element('h3', '내 조건 판정', judgeSection);
      if (judge) {
        const list = element('ul', '', judgeSection);
        list.className = 'judge-list';
        for (const item of judge) {
          const li = element('li', '', list);
          li.className = 'judge-' + item.state;
          element('span', item.state === 'ok' ? '✓' : item.state === 'no' ? '✕' : '·', li).className = 'judge-mark';
          element('span', item.text, li);
        }
        element('p', '공공데이터포털의 대상 연령·지원조건 코드와 내 조건을 비교한 참고 결과예요. 최종 수혜 자격은 담당 기관 심사로 정해집니다.', judgeSection).className = 'detail-footnote';
      } else {
        element('p', '나이·가구·지역 조건을 저장하면 이 혜택이 내 조건에 맞는지 정리해 드려요. 저장한 조건은 이 기기에만 보관합니다.', judgeSection).className = 'detail-copy';
        const setButton = element('button', '내 조건 설정하기', judgeSection);
        setButton.type = 'button';
        setButton.className = 'gov24-cond-open';
        setButton.onclick = () => {
          closeSheet();
          openSupportConditionsSheet(() => { if (tab === 'support') render(); else location.hash = 'support'; });
        };
      }

      detailSection(body, {
        label: '지원 대상',
        lead: b.target || b.criteria || '지원 대상은 정부24 원문에서 확인해 주세요.',
        rows: [['선정 기준', b.criteria]],
      });
      detailSection(body, {
        label: '지원 내용',
        lead: b.content || '지원 내용은 정부24 원문에서 확인해 주세요.',
        rows: [['지원 형태', b.supportType]],
      });
      detailSection(body, {
        label: '신청 방법·신청 기한',
        rows: [
          ['신청 방법', methodLabelsOf(b).join(' · ') || '공식 안내 확인'],
          ['신청 기한', gov24DeadlineText(b)],
          ['접수 기관', [b.receive, b.dept].filter(Boolean).join(' ').trim()],
          ['문의', b.contact],
        ],
        copy: b.how ? b.how.replaceAll('||', ' / ') : '',
      });
      if (b.tel) {
        const phone = element('p', '', body);
        phone.className = 'gov24-tel';
        phone.append('전화 문의 ');
        telLink(phone, b.tel, b.tel);
      }
      detailSection(body, {
        label: '기관·주소 정보',
        rows: [
          ['소관 기관', [b.org, b.orgType].filter(Boolean).join(' · ')],
          ['접수 기관', [b.receive, b.dept].filter(Boolean).join(' ') || '공식 안내 확인'],
          ['주소', addressTextForBenefit(b)],
          ['지역 범위', scopeText(b)],
          ['자료 기준', [b.registered ? '등록 ' + b.registered : '', b.modified ? '수정 ' + b.modified : ''].filter(Boolean).join(' · ')],
        ],
      });
      element('p', [meta.checkedDate ? '정부24 공공서비스 정보 · ' + meta.checkedDate + ' 기준' : '', '최종 자격과 신청 기한은 담당 기관 안내에서 확인하세요.'].filter(Boolean).join(' · '), body).className = 'detail-footnote';
      const actions = element('div', '', body);
      actions.className = 'detail-actions';
      const fav = element('button', favoriteToggleLabel(b.id), actions);
      fav.type = 'button';
      fav.className = 'fav-toggle' + (isFavorite(b.id) ? ' is-on' : '');
      fav.setAttribute('aria-pressed', String(isFavorite(b.id)));
      fav.onclick = () => {
        const on = toggleFavorite({ id: b.id, kind: 'gov24', name: b.name, hash: benefitHash(b), modified: b.modified || '' });
        fav.textContent = on ? '★ 즐겨찾기 됨' : '★ 즐겨찾기';
        fav.setAttribute('aria-pressed', String(on));
        fav.classList.toggle('is-on', on);
        toast(on ? '즐겨찾기에 추가했어요. 변경·새 소식을 알려 드릴게요.' : '즐겨찾기에서 뺐어요');
      };
      link(actions, '정부24 원문 보기 ↗', b.url);
      mapLinks(actions, mapQueryForBenefit(b));
      if (b.tel) telLink(actions, b.tel, '전화 문의');
      const share = element('button', '공유하기', actions);
      share.type = 'button';
      share.onclick = () => shareBenefit(b);

      const more = element('section', '', body);
      more.className = 'detail-section gov24-more';
      element('h3', '이 지역·대상 혜택 더 보기', more);
      const moreLinks = element('div', '', more);
      moreLinks.className = 'card-actions gov24-more-links';
      const addMore = (label, change) => {
        const button = element('button', label, moreLinks);
        button.type = 'button';
        button.onclick = () => { closeSheet(); openGov24Filter(change); };
      };
      if (region.value) addMore(headerRegionText(true) + ' 혜택 더 보기', { situation: '', query: '' });
      else addMore('전체 혜택 더 보기', { situation: '', query: '' });
      const topSituation = SUPPORT_SITUATIONS.find(([key, , test]) => key !== 'urgent' && test(b));
      if (topSituation) addMore(topSituation[1] + ' 혜택 더 보기', { situation: topSituation[0], query: '' });
      if (b.status === 'open' && gov24DaysLeft(b.endDate) !== null) addMore('마감 임박 혜택 더 보기', { situation: 'urgent', query: '', sort: 'deadline' });
      if (b.field) addMore(b.field + ' 분야 더 보기', { situation: '', query: b.field });
    },
  });
}
function openSupportConditionsSheet(onApply) {
  const draft = { province: region.value || '', district: currentDistrict() || '', age: supportConditions.age, band: supportConditions.band, tags: new Set(supportConditions.tags) };
  const provinceChoices = provinceNames.filter(name => name !== '전남광주통합특별시' || name === draft.province);
  openSheet({
    title: '내 조건',
    build: body => {
      element('p', '입력한 조건은 이 기기(브라우저 저장소)에만 저장되고 서버로 보내지 않아요. 사는 곳은 헤더의 지역 선택과 함께 바뀝니다.', body).className = 'sheet-note';

      sheetLabel(body, '사는 곳');
      const regionRow = element('div', '', body);
      regionRow.className = 'cond-region';
      const provinceSelect = element('select', '', regionRow);
      provinceSelect.setAttribute('aria-label', '시·도');
      provinceSelect.add(new Option('전국', ''));
      for (const name of provinceChoices) provinceSelect.add(new Option(fullNameOf(name), name));
      provinceSelect.value = draft.province;
      const districtSelect = element('select', '', regionRow);
      districtSelect.setAttribute('aria-label', '시·군·구');
      async function fillDistricts() {
        const wanted = draft.province;
        districtSelect.replaceChildren(new Option(wanted ? '시·군·구 전체' : '시·도를 먼저 선택', ''));
        districtSelect.disabled = !wanted;
        if (!wanted) { draft.district = ''; return; }
        const map = await districtMap();
        if (!districtSelect.isConnected) return;
        const names = map.get(wanted) || [];
        for (const name of names) districtSelect.add(new Option(name, name));
        if (draft.district && !names.includes(draft.district)) districtSelect.add(new Option(draft.district, draft.district));
        if (draft.district) districtSelect.value = draft.district;
      }
      fillDistricts();
      provinceSelect.onchange = () => { draft.province = provinceSelect.value; draft.district = ''; fillDistricts(); };
      districtSelect.onchange = () => { draft.district = districtSelect.value; };

      sheetLabel(body, '나이');
      const ageWrap = element('div', '', body);
      ageWrap.className = 'cond-age-wrap';
      const ageInput = element('input', '', ageWrap);
      ageInput.type = 'number';
      ageInput.min = '0';
      ageInput.max = '120';
      ageInput.inputMode = 'numeric';
      ageInput.placeholder = '만 나이 직접 입력';
      ageInput.setAttribute('aria-label', '만 나이');
      ageInput.className = 'cond-age-input';
      ageInput.value = draft.age !== null ? String(draft.age) : '';
      const ageChips = element('div', '', ageWrap);
      ageChips.className = 'sheet-chips cond-age-chips';
      ageChips.setAttribute('role', 'group');
      ageChips.setAttribute('aria-label', '나이대');
      const bandButtons = [];
      function syncBands() {
        for (const button of bandButtons) button.setAttribute('aria-pressed', String(draft.age === null && draft.band === button.dataset.band));
      }
      for (const [key, label] of SUPPORT_AGE_BANDS) {
        const button = element('button', label, ageChips);
        button.type = 'button';
        button.dataset.band = key;
        button.setAttribute('aria-pressed', String(draft.age === null && draft.band === key));
        button.onclick = () => {
          draft.band = draft.band === key && draft.age === null ? null : key;
          draft.age = null;
          ageInput.value = '';
          syncBands();
        };
        bandButtons.push(button);
      }
      ageInput.oninput = () => {
        const digits = ageInput.value.replace(/[^0-9]/g, '');
        if (!digits) { draft.age = null; syncBands(); return; }
        const value = Math.min(120, Number(digits));
        ageInput.value = String(value);
        draft.age = value;
        draft.band = null;
        syncBands();
      };

      for (const group of SUPPORT_TAG_GROUPS) {
        sheetLabel(body, group);
        const chips = element('div', '', body);
        chips.className = 'sheet-chips cond-tag-chips';
        chips.setAttribute('role', 'group');
        chips.setAttribute('aria-label', group);
        for (const tag of SUPPORT_TAGS.filter(item => item.group === group)) {
          const button = element('button', tag.label, chips);
          button.type = 'button';
          button.dataset.tag = tag.key;
          button.setAttribute('aria-pressed', String(draft.tags.has(tag.key)));
          button.onclick = () => {
            if (draft.tags.has(tag.key)) draft.tags.delete(tag.key); else draft.tags.add(tag.key);
            button.setAttribute('aria-pressed', String(draft.tags.has(tag.key)));
          };
        }
      }

      const actions = element('div', '', body);
      actions.className = 'cond-actions';
      const reset = element('button', '초기화', actions);
      reset.type = 'button';
      reset.onclick = () => {
        draft.province = '';
        draft.district = '';
        draft.age = null;
        draft.band = null;
        draft.tags.clear();
        provinceSelect.value = '';
        ageInput.value = '';
        fillDistricts();
        syncBands();
        for (const button of body.querySelectorAll('.cond-tag-chips button')) button.setAttribute('aria-pressed', 'false');
      };
      const apply = element('button', '적용', actions);
      apply.type = 'button';
      apply.className = 'primary';
      apply.onclick = () => {
        supportConditions = { age: draft.age, band: draft.band, tags: [...draft.tags] };
        persistSupportConditions();
        region.value = draft.province || '';
        if (draft.province) requestDistrict('shared', draft.district || '');
        else requestDistrict('', '');
        syncHeader();
        closeSheet();
        if (typeof onApply === 'function') onApply();
        resetSeenForInterest();
        syncBridgeState();
        toast('내 조건을 저장했어요. 이 기기에만 보관합니다.');
      };
    },
  });
}
function gov24Programs(rows, openMode) {
  const section = element('section', '');
  section.className = 'gov24-programs';
  element('h3', '공공모아가 정리한 대표 지원사업', section);
  const modeByKey = { training: 'training', culture: 'culture', sports: 'sports', childcare: 'childcare', energy: 'energy' };
  for (const row of rows) {
    if (!row?.use?.key || !modeByKey[row.use.key]) continue;
    const card = element('article', '', section);
    card.className = 'gov24-program';
    const labels = element('div', '', card);
    labels.className = 'gov24-program-labels';
    element('span', [row.category, row.audience].filter(Boolean).join(' · '), labels).className = 'program-label';
    const name = element('button', row.name, card);
    name.type = 'button';
    name.className = 'gov24-program-name';
    name.onclick = () => openMode(modeByKey[row.use.key]);
    if (row.summary) element('p', row.summary, card).className = 'gov24-program-summary';
    if (row.deadline) element('p', '신청 기한 · ' + row.deadline, card).className = 'gov24-program-deadline';
    const actions = element('div', '', card);
    actions.className = 'card-actions';
    const go = element('button', row.use.key === 'training' ? '국비교육 과정 보기' : '이용처 보기', actions);
    go.type = 'button';
    go.className = 'detail-button';
    go.onclick = () => openMode(modeByKey[row.use.key]);
    link(actions, '공식 안내 ↗', row.url);
  }
  return section;
}
const GOV24_REGION_FILES = {
  서울: 'seoul', 부산: 'busan', 대구: 'daegu', 인천: 'incheon', 광주: 'jeonnamgwangju', 대전: 'daejeon',
  울산: 'ulsan', 세종: 'sejong', 경기: 'gyeonggi', 강원: 'gangwon', 충북: 'chungbuk', 충남: 'chungnam',
  전북: 'jeonbuk', 전남: 'jeonnamgwangju', 경북: 'gyeongbuk', 경남: 'gyeongnam', 제주: 'jeju',
  전남광주통합특별시: 'jeonnamgwangju',
};
async function loadGov24() {
  const province = region.value || '';
  const fileKey = province ? (GOV24_REGION_FILES[province] || '') : '';
  const cacheKey = 'gov24:' + (province ? fileKey || province : 'national');
  if (datasets.has(cacheKey)) return datasets.get(cacheKey);
  const getJson = async url => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('gov24 data unavailable: ' + url);
    return response.json();
  };
  const national = await getJson('data/gov24-benefits.json');
  if (!Array.isArray(national.benefits)) throw new Error('invalid gov24 data');
  let benefits = [...national.benefits];
  const meta = { ...(national.meta || {}) };
  if (fileKey) {
    try {
      const regional = await getJson('data/gov24-benefits-' + fileKey + '.json');
      if (Array.isArray(regional.benefits)) benefits = benefits.concat(regional.benefits);
    } catch { /* 시·도 파일이 아직 없으면 전국 목록만 보여 준다 */ }
  }
  meta.loadedProvince = province;
  const data = { meta, benefits };
  datasets.set(cacheKey, data);
  return data;
}
function gov24Card(b) {
  const card = element('article', '');
  card.className = 'gov24-card';
  card.dataset.benefitId = b.id;
  card.dataset.benefitName = b.name;
  const top = element('div', '', card);
  top.className = 'gov24-card-top';
  const badge = gov24Badge(b);
  element('span', badge.text, top).className = 'gov24-dday ' + badge.tone;
  for (const label of methodLabelsOf(b)) element('span', label, top).className = 'gov24-method';
  const alertBadge = favoriteBadgeFor(b.id);
  if (alertBadge) element('span', alertBadge[0], top).className = 'fav-alert-badge ' + alertBadge[1];
  if (b.field) element('span', b.field, top).className = 'gov24-field';
  const star = element('button', isFavorite(b.id) ? '★' : '☆', top);
  star.type = 'button';
  star.className = 'gov24-star' + (isFavorite(b.id) ? ' is-on' : '');
  star.setAttribute('aria-pressed', String(isFavorite(b.id)));
  star.setAttribute('aria-label', (isFavorite(b.id) ? '즐겨찾기 해제: ' : '즐겨찾기 추가: ') + b.name);
  star.onclick = event => {
    event.stopPropagation();
    const on = toggleFavorite({ id: b.id, kind: 'gov24', name: b.name, hash: benefitHash(b), modified: b.modified || '' });
    star.textContent = on ? '★' : '☆';
    star.classList.toggle('is-on', on);
    star.setAttribute('aria-pressed', String(on));
    star.setAttribute('aria-label', (on ? '즐겨찾기 해제: ' : '즐겨찾기 추가: ') + b.name);
    toast(on ? '즐겨찾기에 추가했어요' : '즐겨찾기에서 뺐어요');
  };
  const title = element('button', b.name, card);
  title.type = 'button';
  title.className = 'gov24-title';
  title.onclick = () => openGov24Detail(b);
  element('p', gov24OrgLine(b), card).className = 'gov24-org';
  element('p', b.summary || b.target || '정부24 원문에서 내용을 확인하세요.', card).className = 'gov24-summary';
  // 1.1.15 — '상시 신청' 배지가 이미 기한을 말해 주므로 같은 문장을 또 쓰지 않는다(D-day 때만 기한 줄을 남긴다).
  if (badge.tone !== 'always') element('p', '신청 기한 · ' + gov24DeadlineText(b), card).className = 'gov24-deadline';
  const actions = element('div', '', card);
  actions.className = 'card-actions gov24-actions';
  const detail = element('button', '상세보기', actions);
  detail.type = 'button';
  detail.className = 'detail-button';
  detail.setAttribute('aria-haspopup', 'dialog');
  detail.onclick = () => openGov24Detail(b);
  link(actions, '정부24 원문 ↗', b.url);
  return card;
}
async function gov24Benefits(panel, openMode, bar) {
  // 1.1.16 — 홈 미리보기 '전체보기 >'(마감 임박 칩 + 마감 임박순) 같은 필터를 주소에서 이어받는다.
  const seed = readingSupportFilter();
  const seedSort = seed?.sort || (seed?.situation === 'urgent' ? 'deadline' : '');
  const state = {
    situation: seed && (seed.situation === 'urgent' || SUPPORT_SITUATION_MAP.has(seed.situation)) ? seed.situation : '',
    sort: SUPPORT_SORTS.some(([key]) => key === seedSort) ? seedSort : 'default',
    query: providerQuery || '',
    limit: 16,
  };
  const wrap = element('div', '', panel);
  wrap.className = 'gov24';

  // 2줄: ⚙ 내 조건 칩 + 상황 칩 가로 스크롤 (support()가 만든 자리에 붙인다)
  const myButton = element('button', '', bar.condSlot);
  myButton.type = 'button';
  myButton.className = 'support-cond-btn';
  myButton.setAttribute('aria-haspopup', 'dialog');
  const gear = element('span', '', myButton);
  gear.className = 'cond-ico';
  gear.setAttribute('aria-hidden', 'true');
  gearIcon(gear);
  element('span', '내 조건', myButton).className = 'cond-label';
  const condDot = element('span', '', myButton);
  condDot.className = 'cond-dot';
  condDot.setAttribute('aria-hidden', 'true');
  function refreshMyButton() {
    const on = hasMyConditions();
    myButton.classList.toggle('is-set', on);
    myButton.title = supportConditionSummary();
    myButton.setAttribute('aria-label', '내 조건 · ' + myButton.title);
  }
  myButton.onclick = () => openSupportConditionsSheet(() => { refreshMyButton(); reloadGov24(); });
  refreshMyButton();

  const chips = bar.chipsSlot;
  const orderedSituations = [
    ...SUPPORT_SITUATIONS.slice(0, 2),
    ['urgent', '마감 임박', SUPPORT_URGENT_FILTER],
    ...SUPPORT_SITUATIONS.slice(2),
  ];
  for (const [key, label] of orderedSituations) {
    const chip = element('button', label, chips);
    chip.type = 'button';
    chip.dataset.situation = key;
    chip.setAttribute('aria-pressed', 'false');
    chip.onclick = () => {
      if (state.situation === key) state.situation = '';
      else {
        state.situation = key;
        if (key === 'urgent' && state.sort === 'default') { state.sort = 'deadline'; updateSortButton(); }
      }
      state.limit = 16;
      syncChips();
      renderList();
    };
  }
  function syncChips() {
    for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip.dataset.situation === state.situation));
  }
  syncChips();

  // 1줄: 정렬 필 — '정렬' 버튼을 누르면 조회·기본순 / 마감 임박순 / 최신순을 고른다.
  const sortButton = element('button', '', bar.sortSlot);
  sortButton.type = 'button';
  sortButton.className = 'support-pill support-sort';
  sortButton.setAttribute('aria-haspopup', 'dialog');
  element('span', '정렬', sortButton).className = 'support-pill-label';
  const sortCaret = element('span', '', sortButton);
  sortCaret.className = 'support-pill-caret';
  sortCaret.setAttribute('aria-hidden', 'true');
  function sortName(value) {
    return (SUPPORT_SORTS.find(([key]) => key === value) || SUPPORT_SORTS[0])[1];
  }
  function updateSortButton() {
    sortButton.classList.toggle('is-set', state.sort !== 'default');
    sortButton.title = '정렬: ' + sortName(state.sort);
    sortButton.setAttribute('aria-label', '정렬: ' + sortName(state.sort));
  }
  updateSortButton();
  sortButton.onclick = () => {
    openSheet({
      title: '정렬',
      build: body => {
        for (const [value, label] of SUPPORT_SORTS) {
          const row = sheetRow(body, { label });
          row.setAttribute('aria-pressed', String(value === state.sort));
          row.onclick = () => { state.sort = value; state.limit = 16; updateSortButton(); closeSheet(); renderList(); };
        }
      },
    });
  };

  let rows = [];
  let meta = null;
  function applyFooter() {
    notice.textContent = [meta?.notice, meta?.source ? '출처: ' + meta.source + ' (공공데이터포털 · 정부24)' : ''].filter(Boolean).join(' ');
  }
  async function reloadGov24() {
    try {
      const data = await loadGov24();
      if (!panel.isConnected) return;
      rows = data.benefits.filter(b => b && typeof b.id === 'string' && typeof b.name === 'string' && b.name.trim());
      meta = data.meta || {};
      gov24Meta = meta;
      applyFooter();
      renderList();
      refreshAlerts();
    } catch {
      if (panel.isConnected) renderList();
    }
  }

  // 목록 위 한 줄 요약: 왼쪽 결과 수 · 오른쪽 기준일
  const metaRow = element('div', '', wrap);
  metaRow.className = 'gov24-meta-row';
  const status = element('p', '', metaRow);
  status.className = 'gov24-status';
  status.setAttribute('role', 'status');
  const queryChip = element('div', '', wrap);
  queryChip.className = 'gov24-query-chip';
  queryChip.hidden = true;
  const list = element('div', '', wrap);
  list.className = 'gov24-list';
  const more = element('button', '혜택 더 보기', wrap);
  more.type = 'button';
  more.className = 'gov24-more';
  more.hidden = true;
  const notice = element('p', '', wrap);
  notice.className = 'gov24-notice';
  const programsHost = element('div', '', wrap);
  programsHost.className = 'gov24-programs-host';

  more.onclick = () => { state.limit += 16; renderList(); };

  function renderList() {
    if (!meta) return;
    const keyword = state.query.toLowerCase();
    let filtered = rows.filter(b => supportMatchesMyConditions(b) && (!state.situation || supportSituationMatches(state.situation, b)));
    if (keyword) filtered = filtered.filter(b => searchHay(b).includes(keyword));
    filtered = sortGov24(filtered, state.sort);
    status.replaceChildren();
    if (filtered.length) {
      const main = element('span', '', status);
      main.className = 'gov24-status-main';
      main.append((meta.sample ? '샘플 데이터 · ' : '') + '조건에 맞는 정부24 혜택 ');
      element('b', filtered.length.toLocaleString('ko-KR') + '건', main);
      if (meta.checkedDate) element('span', meta.checkedDate + ' 기준', status).className = 'gov24-status-date';
    } else {
      status.textContent = '조건에 맞는 정부24 혜택이 없습니다.';
    }
    queryChip.replaceChildren();
    queryChip.hidden = !state.query;
    if (state.query) {
      element('span', '검색 “' + state.query + '”', queryChip);
      const clearQuery = element('button', '✕', queryChip);
      clearQuery.type = 'button';
      clearQuery.className = 'query-clear';
      clearQuery.setAttribute('aria-label', '검색어 지우기');
      clearQuery.onclick = () => { state.query = ''; state.limit = 16; renderList(); };
    }
    list.replaceChildren();
    for (const b of filtered.slice(0, state.limit)) list.append(gov24Card(b));
    more.hidden = filtered.length <= state.limit;
    if (!filtered.length) {
      const empty = element('div', '', list);
      empty.className = 'gov24-empty';
      element('strong', '내 조건이나 상황 칩에 맞는 혜택이 없어요', empty);
      element('p', '조건을 줄이거나 검색어를 지우면 더 많이 볼 수 있어요.', empty);
      const clear = element('button', '상황·검색 초기화', empty);
      clear.type = 'button';
      clear.className = 'secondary';
      clear.onclick = () => { state.situation = ''; state.query = ''; state.limit = 16; syncChips(); renderList(); };
    }
  }

  gov24FilterHook = change => {
    if (!panel.isConnected) return;
    if (typeof change.situation === 'string') state.situation = change.situation;
    if (typeof change.query === 'string') state.query = change.query;
    if (typeof change.sort === 'string') { state.sort = change.sort; updateSortButton(); }
    state.limit = 16;
    syncChips();
    renderList();
    wrap.scrollIntoView({ block: 'start' });
  };
  gov24FilterPanel = panel;

  let programsRequested = false;
  async function showPrograms() {
    if (programsRequested) return;
    programsRequested = true;
    try {
      const supportRows = await loadSupportRows();
      if (!programsHost.isConnected) return;
      programsHost.append(gov24Programs(supportRows, openMode));
    } catch { if (programsHost.isConnected) programsHost.replaceChildren(); }
  }

  try {
    const data = await loadGov24();
    if (!panel.isConnected) return;
    providerQuery = '';
    rows = data.benefits.filter(b => b && typeof b.id === 'string' && typeof b.name === 'string' && b.name.trim());
    meta = data.meta || {};
    gov24Meta = meta;
    applyFooter();
    renderList();
    refreshAlerts();
    showPrograms();
  } catch {
    if (!panel.isConnected) return;
    status.textContent = '정부24 혜택 목록을 아직 불러오지 못했습니다. 아래 대표 지원사업을 확인해 주세요.';
    showPrograms();
  }
}
function openSupportSourceSheet(options, current, onPick) {
  openSheet({
    title: '출처 선택',
    build: body => {
      element('p', '보고 싶은 지원사업 자료를 고르면 그 목록으로 바뀝니다.', body).className = 'sheet-note';
      for (const [key, label] of options) {
        const row = sheetRow(body, { label });
        row.setAttribute('aria-pressed', String(key === current));
        row.onclick = () => { closeSheet(); onPick(key); };
      }
    },
  });
}
function support(section) {
  section.classList.add('support-view');
  // 1.1.16 — 중분류 허브에서 들어온 목록 화면은 상단에 '← 지원사업' 뒤로가기를 둔다.
  backBar(section, '지원사업', '#support');
  const alertHost = element('div', '', section);
  alertHost.className = 'alert-host';
  alertHost.dataset.alertHost = '';
  fillAlertBanner(alertHost);
  const bar = element('div', '', section);
  bar.className = 'support-toolbar';

  // 1줄: 개인 혜택 / 사업자·기관 지원 세그먼트 + 출처 필 + (gov24일 때) 정렬 필
  const row1 = element('div', '', bar);
  row1.className = 'support-row support-row-1';
  const tracks = element('div', '', row1);
  tracks.className = 'support-track';
  tracks.setAttribute('role', 'group');
  tracks.setAttribute('aria-label', '지원사업 구분');
  const personalButton = element('button', '개인 혜택', tracks);
  personalButton.type = 'button';
  personalButton.dataset.track = 'personal';
  const businessButton = element('button', '사업자·기관 지원', tracks);
  businessButton.type = 'button';
  businessButton.dataset.track = 'business';
  const spacer = element('span', '', row1);
  spacer.className = 'support-row-spacer';
  spacer.setAttribute('aria-hidden', 'true');
  const sourceButton = element('button', '', row1);
  sourceButton.type = 'button';
  sourceButton.className = 'support-pill support-source';
  sourceButton.setAttribute('aria-haspopup', 'dialog');
  const sourceLabel = element('span', '정부24 혜택', sourceButton);
  sourceLabel.className = 'support-pill-label';
  const sourceCaret = element('span', '', sourceButton);
  sourceCaret.className = 'support-pill-caret';
  sourceCaret.setAttribute('aria-hidden', 'true');
  const sortSlot = element('span', '', row1);
  sortSlot.className = 'support-sort-slot';

  // 2줄: ⚙ 내 조건 + 상황 칩 (gov24 혜택 화면에서만 보인다)
  const row2 = element('div', '', bar);
  row2.className = 'support-row support-row-2';
  const condSlot = element('div', '', row2);
  condSlot.className = 'support-cond-slot';
  const vsep = element('span', '', row2);
  vsep.className = 'support-vsep';
  vsep.setAttribute('aria-hidden', 'true');
  const chipsSlot = element('div', '', row2);
  chipsSlot.className = 'support-situation-chips';
  chipsSlot.setAttribute('role', 'group');
  chipsSlot.setAttribute('aria-label', '상황별 빠른 조건');

  const panel = element('div', '', section);
  const slots = { row2, condSlot, chipsSlot, sortSlot };

  function selectMode(mode) {
    if (!SUPPORT_MODES.includes(mode)) mode = 'gov24';
    supportMode = mode;
    const business = mode === 'business';
    if (!business) supportPersonalMode = mode;
    personalButton.setAttribute('aria-pressed', String(!business));
    businessButton.setAttribute('aria-pressed', String(business));
    const list = business ? SUPPORT_BUSINESS_MODES : SUPPORT_PERSONAL_MODES;
    const current = list.find(([key]) => key === mode) || [mode, mode];
    sourceLabel.textContent = current[1];
    sourceButton.setAttribute('aria-label', '출처 선택: ' + current[1]);
    const isGov24 = mode === 'gov24';
    row2.hidden = !isGov24;
    sortSlot.hidden = !isGov24;
    condSlot.replaceChildren();
    chipsSlot.replaceChildren();
    sortSlot.replaceChildren();
    panel.replaceChildren();
    const body = element('section', '', panel);
    if (mode === 'gov24') gov24Benefits(body, selectMode, slots);
    if (mode === 'education' || mode === 'training') trainingOpenings(element('section', '', body), providerQuery);
    if (mode === 'business') {
      const notices = element('section', '', body);
      notices.className = 'business-openings';
      element('h3', '사업자 지원 모집 공고', notices).className = 'openings-heading';
      businessOpenings(notices);
    }
    if (['culture', 'sports', 'childcare', 'energy'].includes(mode)) supportProviders(body, mode);
    if (mode === 'manual') supportManual(body);
  }
  sourceButton.onclick = () => {
    const list = supportMode === 'business' ? SUPPORT_BUSINESS_MODES : SUPPORT_PERSONAL_MODES;
    openSupportSourceSheet(list, supportMode, key => selectMode(key));
  };
  personalButton.onclick = () => {
    if (supportMode !== 'business') return;
    selectMode(supportPersonalMode || 'gov24');
  };
  businessButton.onclick = () => { if (supportMode !== 'business') selectMode('business'); };
  selectMode(supportMode);
}

async function loadSupportRows() {
  if (!datasets.has('support-providers')) {
    const response = await fetch('support.json');
    if (!response.ok) throw new Error('Support unavailable');
    datasets.set('support-providers', await response.json());
  }
  return datasets.get('support-providers');
}

async function supportProviders(panel, mode) {
  const status = element('p', '목록을 불러오는 중입니다.', panel);
  status.setAttribute('role', 'status');
  const cards = element('div', '', panel);
  cards.className = 'training-directory';
  try {
    const supportRows = await loadSupportRows();
    if (!panel.isConnected || !status.isConnected) return;
    status.remove();
    for (const row of supportRows) {
      if (row.use?.key !== mode) continue;
      // 1.1.13 — 설명·자격·안내문은 '매뉴얼'로 옮기고, 이 화면에는 이용처 목록만 깔끔하게 보여 준다.
      const card = element('article', '', cards);
      card.className = 'feed-item support-card support-list-card';
      const head = element('div', '', card);
      head.className = 'support-list-head';
      element('h3', row.name + ' 이용처', head);
      // 1.1.16 — 소관기관·접수기관·주소를 카드에 정리해 함께 보여 준다.
      const facts = factList(card, [
        ['소관 기관', row.org],
        ['접수 기관', row.receive],
        ['주소', row.address],
        ['문의', row.contact],
      ]);
      if (facts) facts.classList.add('support-org-facts');
      const extra = element('div', '', card);
      extra.className = 'support-extra';
      programProviders(extra, row.use);
      const actions = element('div', '', card);
      actions.className = 'card-actions support-footer';
      const favId = 'support:' + row.use.key;
      const fav = element('button', favoriteToggleLabel(favId), actions);
      fav.type = 'button';
      fav.className = 'fav-toggle' + (isFavorite(favId) ? ' is-on' : '');
      fav.setAttribute('aria-pressed', String(isFavorite(favId)));
      fav.onclick = () => {
        const on = toggleFavorite({ id: favId, kind: 'support', name: row.name, hash: supportHash(row), modified: '' });
        fav.textContent = on ? '★ 즐겨찾기 됨' : '★ 즐겨찾기';
        fav.setAttribute('aria-pressed', String(on));
        fav.classList.toggle('is-on', on);
        toast(on ? '즐겨찾기에 추가했어요' : '즐겨찾기에서 뺐어요');
      };
      link(actions, '공식 안내·신청 ↗', row.url);
      for (const item of row.use?.links || []) link(actions, item.label + ' ↗', item.url);
      if (row.address) mapLinks(actions, row.address);
    }
  } catch {
    if (status.isConnected) status.textContent = '이용처 목록을 불러오지 못했습니다.';
  }
}

// 1.1.13 — 지원사업마다 흩어져 있던 설명·자격·이용 안내(매뉴얼)를 한곳에 모은다.
async function supportManual(panel) {
  const status = element('p', '매뉴얼을 불러오는 중입니다.', panel);
  status.setAttribute('role', 'status');
  try {
    const supportRows = await loadSupportRows();
    if (!status.isConnected) return;
    status.remove();
    const intro = element('p', '지원사업마다 지원 대상·신청 자격·이용처 안내를 한곳에 모았습니다. 실제 목록은 각 탭에서 조회하세요.', panel);
    intro.className = 'manual-intro';
    const list = element('div', '', panel);
    list.className = 'manual-list';
    const order = ['training', 'business', 'culture', 'sports', 'childcare', 'energy'];
    for (const key of order) {
      const row = supportRows.find(item => item.use?.key === key);
      const card = element('article', '', list);
      card.className = 'manual-card';
      if (row) {
        element('h3', row.name, card);
        const head = element('div', '', card);
        head.className = 'manual-head';
        element('span', [row.category, row.scope].filter(Boolean).join(' · '), head).className = 'program-label';
        if (row.deadline) element('span', row.deadline, head).className = 'support-deadline';
        if (row.summary) element('p', row.summary, card).className = 'manual-summary';
        factList(card, [
          ['지원 대상', row.audience],
          ['신청 자격', row.eligibility],
          ['소관 기관', row.org],
          ['접수 기관', row.receive],
          ['주소', row.address],
          ['문의', row.contact],
          ['운영 기관', row.agency],
        ]);
        if (row.use?.title) element('h4', row.use.title, card).className = 'manual-title';
        if (row.use?.description) element('p', row.use.description, card).className = 'manual-desc';
        if (key === 'training') {
          element('p', '목록에는 신청 가능한(모집 중) 과정만 보여 줍니다. 접수 기간 표시와 실제 잔여석은 다를 수 있습니다.', card).className = 'manual-note';
        }
        const links = element('div', '', card);
        links.className = 'card-actions';
        const favId = 'support:' + key;
        const fav = element('button', favoriteToggleLabel(favId), links);
        fav.type = 'button';
        fav.className = 'fav-toggle' + (isFavorite(favId) ? ' is-on' : '');
        fav.setAttribute('aria-pressed', String(isFavorite(favId)));
        fav.onclick = () => {
          const on = toggleFavorite({ id: favId, kind: 'support', name: row.name, hash: supportHash(row), modified: '' });
          fav.textContent = on ? '★ 즐겨찾기 됨' : '★ 즐겨찾기';
          fav.setAttribute('aria-pressed', String(on));
          fav.classList.toggle('is-on', on);
          toast(on ? '즐겨찾기에 추가했어요' : '즐겨찾기에서 뺐어요');
        };
        const goList = element('a', key === 'training' ? '국비교육 과정 보기' : '이용처 목록 보기', links);
        goList.href = '#support?mode=' + key;
        link(links, '공식 안내·신청 ↗', row.url);
        for (const item of row.use?.links || []) link(links, item.label + ' ↗', item.url);
        if (row.address) mapLinks(links, row.address);
      } else if (key === 'business') {
        element('span', '사업자·기업', card).className = 'program-label';
        element('h3', '사업자 지원', card);
        element('p', '기업마당에 올라온 사업자 지원 모집 공고 중 신청 기간이 남은 공고를 모아 보여 줍니다. 공고별 지원 대상·신청 방법·제출 서류는 각 공고의 상세보기와 공고문에서 확인하세요.', card).className = 'manual-summary';
        element('h4', '지역(주소) 필터는 어디까지 되나요?', card).className = 'manual-title';
        element('p', '기업마당 공고에 적힌 시·도 단위 지역으로 거릅니다. 여러 지역에 걸친 공고는 그 지역 모두에서 찾을 수 있습니다.', card).className = 'manual-desc';
        const links = element('div', '', card);
        links.className = 'card-actions';
        link(links, '기업마당 전체 공고 보기 ↗', 'https://www.bizinfo.go.kr/web/lay1/bbs/S1T122C128/AS/74/list.do');
      }
    }
  } catch {
    if (status.isConnected) status.textContent = '매뉴얼을 불러오지 못했습니다.';
  }
}

function serviceLinks(section, label, items) {
  const modes = element('nav', '', section);
  modes.className = 'space-modes';
  modes.setAttribute('aria-label', label);
  for (const [label, href, active] of items) {
    const control = element('a', label, modes);
    control.href = href;
    if (active) control.setAttribute('aria-current', 'page');
  }
}

async function showRentals(section) {
  const filters = element('div', '', section);
  filters.className = 'controls';
  const search = element('input', '', filters);
  search.type = 'search';
  search.placeholder = '물품 이름이나 기관 검색';
  search.setAttribute('aria-label', search.placeholder);
  const mapBar = element('div', '', section);
  mapBar.className = 'mv-bar';
  const status = element('p', '물품 정보를 불러오는 중입니다.', section);
  status.setAttribute('role', 'status');
  const results = element('div', '', section);
  results.className = 'training-directory';
  const mapHost = element('div', '', section);
  mapHost.className = 'mv-host';
  mapHost.hidden = true;
  const mapView = GonggongmoaMap.createView({
    host: mapHost,
    mapLabel: '물품 대여 기관 지도',
    center: () => mapCenterFor(region.value, currentDistrict()),
    toast: message => toast(message),
    emptyText: '지도에 표시할 대여 기관이 없어요.',
  });
  let currentRows = [];
  let mapTimer = 0;
  let refreshRentals = null;
  function mapItems(rows) {
    return rows.map((row, index) => ({
      id: 'rental:' + index, name: row.name, address: row.address, lat: row.lat, lng: row.lng,
      badge: [row.region, row.category].filter(Boolean).join(' · ') || '물품 대여',
      facts: [['운영 기관', row.operator], ['이용료', row.fee], ['신청', row.method]],
      detail: () => openRentalDetail(row),
    }));
  }
  const mapToggle = GonggongmoaMap.createToggle(mapBar, view => {
    const mapMode = view === 'map';
    results.hidden = mapMode;
    mapHost.hidden = !mapMode;
    if (mapMode) {
      mapView.show();
      mapView.setItems(mapItems(currentRows), { total: currentRows.length });
    } else {
      mapView.hide();
      if (refreshRentals) refreshRentals();
    }
  });
  const actions = element('div', '', section);
  actions.className = 'directory-footer';
  link(actions, '공유누리 전국 물품 대여 검색 ↗', 'https://www.eshare.go.kr/UserPortal/adv/resources/AdvEsSearchResourcesMainView.do?rsrcClsCd=020000');
  try {
    if (!datasets.has('rental-items')) {
      const response = await fetch('rental-items.json');
      if (!response.ok) throw new Error('Rental items unavailable');
      datasets.set('rental-items', await response.json());
    }
    if (!section.isConnected) return;
    const local = datasets.get('rental-items').filter(row => !region.value || row.region === region.value);
    function renderRentals() {
      const query = search.value.trim().toLowerCase();
      const rows = local.filter(row => [row.name, row.operator, row.address].join(' ').toLowerCase().includes(query));
      currentRows = rows;
      results.replaceChildren();
      status.textContent = rows.length ? '앱에 등록된 물품 ' + rows.length + '건 · 예약 가능일은 상세에서 확인' :
        '이 조건의 등록 물품이 없습니다. 전국 검색에서 더 찾아볼 수 있습니다.';
      for (const row of rows) {
        const card = element('article', '', results);
        card.className = 'training-entry';
        element('span', [row.region, row.category].filter(Boolean).join(' · '), card).className = 'program-label';
        element('h3', row.name, card);
        element('p', row.operator, card);
        element('p', row.address, card).className = 'training-address';
        fields(card, [['이용료', row.fee], ['신청', row.method]]);
        link(card, '물품 상세·예약 ↗', row.url);
      }
      if (mapToggle.view === 'map') {
        clearTimeout(mapTimer);
        mapTimer = setTimeout(() => {
          if (mapToggle.view === 'map') mapView.setItems(mapItems(currentRows), { total: currentRows.length });
        }, 220);
      }
    }
    search.oninput = renderRentals;
    refreshRentals = renderRentals;
    renderRentals();
  } catch {
    if (section.isConnected) status.textContent = '앱에 등록한 물품을 불러오지 못했습니다.';
  }
}


/* ══ 1.1.18 — 주변 탭: 지도·목록·필터 칩 통합 ══════════════════════════════
   생활시설(공공시설·물품대여·주차장·화장실)·착한가격·에너지바우처를 한 화면에 모은다.
   기본은 🗺️ 지도, 같은 화면 상단 토글로 목록 전환. 목록은 기존 화면(착한가격·공공시설 iframe,
   주차장·화장실·에너지바우처·물품대여·전체)을 그대로 쓴다. */
const NEARBY_FILTERS = [
  ['all', '전체'],
  ['shops', '착한가격'],
  ['parking', '주차장'],
  ['toilets', '화장실'],
  ['facilities', '공공시설'],
  ['rental', '물품대여'],
  ['energy', '에너지바우처'],
];
const NEARBY_LABELS = Object.fromEntries(NEARBY_FILTERS);
const NEARBY_ORDER = ['shops', 'parking', 'toilets', 'facilities', 'rental', 'energy'];
const NEARBY_PROVINCE_ALIASES = {
  서울: ['서울', '서울특별시'], 부산: ['부산', '부산광역시'], 대구: ['대구', '대구광역시'], 인천: ['인천', '인천광역시'],
  광주: ['광주', '광주광역시', '전남광주통합특별시'], 대전: ['대전', '대전광역시'], 울산: ['울산', '울산광역시'],
  세종: ['세종', '세종특별자치시'], 경기: ['경기', '경기도'], 강원: ['강원', '강원도', '강원특별자치도'],
  충북: ['충북', '충청북도'], 충남: ['충남', '충청남도'], 전북: ['전북', '전라북도', '전북특별자치도'],
  전남: ['전남', '전라남도', '전남광주통합특별시'], 경북: ['경북', '경상북도'], 경남: ['경남', '경상남도'],
  제주: ['제주', '제주특별자치도'],
  전남광주통합특별시: ['전남광주통합특별시', '광주', '광주광역시', '전남', '전라남도'],
};
const nearbyCache = new Map();
const nearbyItemCache = new Map();

async function nearbyLoad(cat) {
  if (nearbyCache.has(cat)) return nearbyCache.get(cat);
  const request = (async () => {
    if (cat === 'shops') {
      const response = await fetch('goodprice/data/shops.json');
      if (!response.ok) throw new Error('shops unavailable');
      const data = await response.json();
      return { rows: data.shops || [], meta: data.meta || {} };
    }
    if (cat === 'parking' || cat === 'toilets') {
      const response = await fetch('data/' + cat + '.json');
      if (!response.ok) throw new Error(cat + ' unavailable');
      const data = await response.json();
      return { rows: data.rows || [] };
    }
    if (cat === 'facilities') {
      const response = await fetch('public-facilities/data/facilities.json');
      if (!response.ok) throw new Error('facilities unavailable');
      const data = await response.json();
      return { rows: data.entries || [] };
    }
    if (cat === 'energy') {
      const response = await fetch('energy-directory.json');
      if (!response.ok) throw new Error('energy unavailable');
      const data = await response.json();
      return { rows: data.rows || [], total: data.total || 0, checkedDate: data.checkedDate || '' };
    }
    const response = await fetch('rental-items.json');
    if (!response.ok) throw new Error('rental unavailable');
    return { rows: await response.json() };
  })();
  nearbyCache.set(cat, request);
  request.catch(() => nearbyCache.delete(cat));
  return request;
}

function nearbyAddressDistrict(address) {
  const tokens = String(address || '').trim().split(/\s+/);
  const first = tokens[1] || '';
  const second = tokens[2] || '';
  if (/[시]$/.test(first) && /[구]$/.test(second)) return first + ' ' + second;
  return /[시군구]$/.test(first) ? first : '';
}
function nearbyProvinceMatch(item, province) {
  const wanted = String(province || '').trim();
  if (!wanted) return true;
  const aliases = NEARBY_PROVINCE_ALIASES[wanted] || [wanted];
  const itemRegion = String(item.region || '').trim();
  if (itemRegion && aliases.includes(itemRegion)) return true;
  const address = String(item.address || '').trim();
  return aliases.some(alias => address === alias || address.startsWith(alias + ' '));
}
function nearbyDistrictMatch(item, district) {
  const wanted = String(district || '').replace(/\s+/g, ' ').trim();
  if (!wanted) return true;
  const address = String(item.address || '').trim();
  const tokens = address.split(/\s+/);
  const first = tokens[1] || '';
  const second = tokens[2] || '';
  const pair = /[시]$/.test(first) && /[구]$/.test(second) ? first + ' ' + second : '';
  if (pair) return pair === wanted || pair.startsWith(wanted + ' ') || wanted.startsWith(pair + ' ');
  if (first === wanted) return true;
  const rowDistrict = String(item.district || '').trim();
  if (!rowDistrict) return false;
  return rowDistrict === wanted || rowDistrict.startsWith(wanted + ' ') || wanted.startsWith(rowDistrict + ' ') || rowDistrict === wanted.split(' ')[0];
}
function nearbyHasCoords(item) {
  const lat = Number(item.lat), lng = Number(item.lng);
  return item.lat !== null && item.lat !== '' && item.lng !== null && item.lng !== '' &&
    Number.isFinite(lat) && Number.isFinite(lng) && lat >= 32.5 && lat <= 39.5 && lng >= 124 && lng <= 132.5;
}
function nearbySort(items, center) {
  if (!center) return items.slice();
  const [lat, lng] = center;
  const scale = Math.cos(lat * Math.PI / 180);
  return items.map(item => {
    const key = nearbyHasCoords(item) ? (Number(item.lat) - lat) ** 2 + ((Number(item.lng) - lng) * scale) ** 2 : Infinity;
    return { item, key };
  }).sort((a, b) => a.key - b.key).map(entry => entry.item);
}
// 전국(중심 없음)처럼 넓은 범위는 한쪽 지역만 몰리지 않도록 고르게 띄엄띄엄 고른다.
function nearbyStride(list, limit) {
  if (list.length <= limit) return list.slice();
  const picked = [];
  for (let index = 0; index < limit; index++) picked.push(list[Math.floor(index * list.length / limit)]);
  return picked;
}
function nearbyMatchesQuery(item, query) {
  const word = String(query || '').trim().toLowerCase();
  if (!word) return true;
  return String(item.search || '').toLowerCase().includes(word);
}
function nearbyMoney(value) {
  return value === null || value === undefined || !Number.isFinite(Number(value)) ? '가격 미기재' : Number(value).toLocaleString('ko-KR') + '원';
}
function nearbyShopPrices(shop) {
  return (Array.isArray(shop.menus) ? shop.menus : []).map(menu => Number(menu.price)).filter(price => Number.isFinite(price) && price > 0);
}
function nearbyShopRange(shop) {
  const prices = nearbyShopPrices(shop);
  if (!prices.length) return '가격 미기재';
  const low = Math.min(...prices), high = Math.max(...prices);
  return low === high ? nearbyMoney(low) : nearbyMoney(low) + ' ~ ' + nearbyMoney(high);
}
function nearbyEnergyCards(row) {
  return [...new Set(String(row.category || '').split(',').map(name => name.trim()).filter(Boolean))];
}
function openShopDetail(shop) {
  const menus = Array.isArray(shop.menus) ? shop.menus : [];
  const bullets = menus.map(menu => (menu.name || '메뉴') + ' · ' +
    (menu.price === null && menu.rawPrice ? menu.rawPrice + ' · 확인 필요' : nearbyMoney(menu.price)));
  openDetailSheet({
    title: shop.name,
    badge: shop.category || '착한가격업소',
    badgeState: 'open',
    type: '착한가격업소',
    subtitle: shop.address,
    sections: [
      { label: '업소 정보', rows: [
        ['지역', [shop.region, shop.district].filter(Boolean).join(' ')],
        ['주소', shop.address],
        ['메뉴', menus.length ? '메뉴 ' + menus.length + '개 · ' + nearbyShopRange(shop) : '등록된 메뉴 정보 없음'],
      ] },
      { label: '메뉴·가격', bullets: bullets.slice(0, 60), copy: menus.length ? '방문 전 가격과 영업 여부를 확인해 주세요.' : '' },
    ],
    footnote: '행정안전부·지방자치단체 착한가격업소 공개자료 기준입니다. 방문 전 현재 가격과 영업 여부를 확인하세요.',
    actions: group => {
      mapLinks(group, [shop.name, shop.address].filter(Boolean).join(' '));
    },
  });
}
function facilityWeekendHours(f) {
  const closed = String(f.closed || '').replace(/\s/g, '').split(/[+,/·]/);
  const allWeekend = /주말|토요일[~∼–-]일요일|토[~∼–-]일/.test(f.closed || '')
    || (closed.some(day => /^토(요일)?$/.test(day)) && closed.some(day => /^일(요일)?$/.test(day)));
  return allWeekend ? '' : hoursPair(f.weekend);
}
function facilityFeeText(f) {
  if (f.cost === 'free') return '무료';
  if (f.cost === 'unknown') return '공식 안내 확인';
  const amounts = String(f.fee || '').match(/^([\d,]+)(?:\s*[~～–-]\s*([\d,]+))?\s*(?:원)?$/);
  const fee = amounts
    ? amounts.slice(1).filter(Boolean).map(value => Number(value.replaceAll(',', '')).toLocaleString('ko-KR')).join('~') + '원' : String(f.fee || '');
  if (!fee || /^(0|0원|무료)$/.test(fee)) return '유료 · 금액 확인';
  const basis = /^\d+(?:\.\d+)?$/.test(f.feeHours || '') && Number(f.feeHours) > 0 ? f.feeHours + '시간 기준' : '';
  return [fee, basis].filter(Boolean).join(' · ');
}
function openFacilityDetail(f) {
  openDetailSheet({
    title: f.name,
    badge: f.cost === 'free' ? '무료' : f.cost === 'paid' ? '유료' : '요금 확인',
    badgeState: 'open',
    type: f.category || '공공시설·대관',
    subtitle: f.address,
    sections: [
      { label: '이용 정보', rows: [
        ['주소', f.address], ['이용료', facilityFeeText(f)], ['평일 개방', hoursPair(f.weekday)], ['주말 개방', facilityWeekendHours(f)],
        ['휴관일', f.closed], ['수용 인원', Number(f.capacity) > 0 ? Number(f.capacity).toLocaleString('ko-KR') + '명' : ''],
        ['시설 안내', f.amenities], ['신청 방법', f.booking],
      ] },
      { label: '기관 정보', rows: [
        ['관리 기관', [f.operator, f.department].filter(Boolean).join(' ')], ['전화', f.phone], ['홈페이지', f.website], ['기준일', f.reference],
      ] },
    ],
    footnote: '휴관일, 이용 자격과 예약 가능 여부는 운영기관에서 확인하세요.',
    actions: group => {
      if (/^https?:\/\//i.test(f.website || '')) link(group, '운영기관 홈페이지 ↗', f.website);
      telLink(group, f.phone, '전화 문의');
      mapLinks(group, [f.name, f.address].filter(Boolean).join(' '));
    },
  });
}

function nearbyItems(cat, payload) {
  if (nearbyItemCache.has(cat)) return nearbyItemCache.get(cat);
  const rows = (payload && payload.rows) || [];
  let items = [];
  if (cat === 'shops') {
    items = rows.map((row, index) => ({
      cat, id: 'shops:' + (row.id || index), name: row.name || '', address: row.address || '',
      lat: row.lat, lng: row.lng, badge: row.category || '착한가격업소', region: row.region || '', district: row.district || '',
      search: [row.name, row.address, row.category].filter(Boolean).join(' ').toLowerCase(),
      facts: [
        ['지역', [row.region, row.district].filter(Boolean).join(' ')],
        ['최저가', nearbyMoney(nearbyShopPrices(row).length ? Math.min(...nearbyShopPrices(row)) : null)],
        ['메뉴', (row.menus || []).length ? '메뉴 ' + row.menus.length + '개 · ' + nearbyShopRange(row) : '등록된 메뉴 정보 없음'],
      ],
      detail: () => openShopDetail(row),
      raw: row,
    }));
  } else if (cat === 'parking') {
    items = rows.map((row, index) => ({
      cat, id: 'parking:' + index, name: row.name || '', address: row.address || '',
      lat: row.lat, lng: row.lng, badge: '공영주차장', region: row.region || '', district: nearbyAddressDistrict(row.address),
      search: [row.name, row.address, row.operator].filter(Boolean).join(' ').toLowerCase(),
      facts: [['요금', parkingFeeText(row)], ['운영', parkingHoursText(row)], ['전화', row.phone]],
      detail: () => openAmenityDetail(row, 'parking'),
      raw: row,
    }));
  } else if (cat === 'toilets') {
    items = rows.map((row, index) => ({
      cat, id: 'toilets:' + index, name: row.name || '', address: row.address || '',
      lat: row.lat, lng: row.lng, badge: '공중화장실', region: row.region || '', district: nearbyAddressDistrict(row.address),
      search: [row.name, row.address, row.operator].filter(Boolean).join(' ').toLowerCase(),
      facts: [['개방 시간', row.hours || '현장 확인'], ['장애인용', row.accessible ? '설치됨' : '정보 없음'], ['전화', row.phone]],
      detail: () => openAmenityDetail(row, 'toilets'),
      raw: row,
    }));
  } else if (cat === 'facilities') {
    items = rows.map((row, index) => ({
      cat, id: 'facilities:' + (row.id || index), name: row.name || '', address: row.address || '',
      lat: row.lat, lng: row.lng, badge: row.category || '공공시설', region: row.region || '', district: row.district || '',
      search: [row.name, row.place, row.category, row.address, row.region, row.district].filter(Boolean).join(' ').toLowerCase().replaceAll('배드맨턴', '배드민턴'),
      facts: [['평일', hoursPair(row.weekday)], ['주말', facilityWeekendHours(row)], ['이용료', facilityFeeText(row)], ['전화', row.phone]],
      detail: () => openFacilityDetail(row),
      raw: row,
    }));
  } else if (cat === 'energy') {
    items = rows.map((row, index) => {
      const cards = nearbyEnergyCards(row);
      return {
        cat, id: 'energy:' + index, name: row.name || '', address: row.address || '',
        lat: row.lat, lng: row.lng, badge: cards.length ? '에너지바우처 · ' + cards[0] : '에너지바우처 가맹점',
        region: '', district: nearbyAddressDistrict(row.address),
        search: [row.name, row.address, row.category].filter(Boolean).join(' ').toLowerCase(),
        facts: [['취급 카드', cards.join(' · ')], ['전화', row.phone]],
        detail: () => openEnergyDetail(row),
        raw: row,
      };
    });
  } else if (cat === 'rental') {
    items = rows.map((row, index) => ({
      cat, id: 'rental:' + index, name: row.name || '', address: row.address || '',
      lat: row.lat, lng: row.lng, badge: '물품 대여' + (row.category ? ' · ' + row.category : ''),
      region: row.region || '', district: nearbyAddressDistrict(row.address),
      search: [row.name, row.operator, row.address, row.category].filter(Boolean).join(' ').toLowerCase(),
      facts: [['운영 기관', row.operator], ['이용료', row.fee], ['신청', row.method]],
      detail: () => openRentalDetail(row),
      raw: row,
    }));
  }
  nearbyItemCache.set(cat, items);
  return items;
}

function mountSubApp(parent, app, title, params, hooks) {
  const frame = element('iframe', '', parent);
  frame.title = title;
  const search = new URLSearchParams(params || undefined);
  search.set('hub', '1');
  frame.src = app + '/?' + search.toString();
  const options = hooks || {};
  const resize = () => { try { frame.style.height = Math.max(540, frame.contentDocument.body.scrollHeight) + 'px'; } catch (error) {} };
  frame.onload = () => {
    frameObserver?.disconnect();
    if (!frame.isConnected || !frame.contentDocument?.body) return;
    frame.contentDocument.body.dataset.hub = 'true';
    if (options.bodyClass) frame.contentDocument.body.classList.add(options.bodyClass);
    var frameNight = document.documentElement.getAttribute('data-night') === '1';
    if (frameNight) frame.contentDocument.documentElement.setAttribute('data-night', '1');
    else frame.contentDocument.documentElement.removeAttribute('data-night');
    const theme = frame.contentDocument.createElement('link');
    theme.rel = 'stylesheet';
    theme.href = '../hub.css';
    frame.contentDocument.head.append(theme);
    // 1.1.11 — 카드 액션 버튼 규격(38px 알약)은 hub.css 뒤에 와야 최종값이 된다.
    const buttons = frame.contentDocument.createElement('link');
    buttons.rel = 'stylesheet';
    buttons.href = '../buttons.css';
    frame.contentDocument.head.append(buttons);
    styleSelectMenus(frame.contentDocument);
    // 임베드 화면은 iframe 높이를 내용 높이에 맞추므로, iframe 안의 <dialog>는
    // iframe 전체(수천 px) 기준으로 가운데 정렬돼 화면 밖에 뜬다. 열릴 때 보이는 위치로 옮긴다.
    const dialogProto = frame.contentWindow && frame.contentWindow.HTMLDialogElement && frame.contentWindow.HTMLDialogElement.prototype;
    if (dialogProto && !dialogProto.gonggongmoaPatched) {
      const showModal = dialogProto.showModal;
      dialogProto.showModal = function () {
        showModal.call(this);
        const frameRect = frame.getBoundingClientRect();
        const header = document.querySelector('.app-header');
        const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
        const nav = document.querySelector('.mobile-nav');
        const navRect = nav ? nav.getBoundingClientRect() : null;
        const navTop = navRect && navRect.height ? navRect.top : window.innerHeight;
        const topPx = Math.round(Math.max(0, headerBottom + 10 - frameRect.top));
        this.style.position = 'fixed';
        this.style.top = topPx + 'px';
        this.style.bottom = 'auto';
        this.style.left = '50%';
        this.style.margin = '0';
        this.style.transform = 'translateX(-50%)';
        this.style.maxHeight = Math.max(220, Math.round(navTop - headerBottom - 20)) + 'px';
        this.style.overflow = 'auto';
      };
      dialogProto.gonggongmoaPatched = true;
    }
    frameObserver = new ResizeObserver(resize);
    frameObserver.observe(frame.contentDocument.body);
    resize();
    if (typeof options.onReady === 'function') {
      try { options.onReady(frame); } catch (error) {}
    }
  };
  return frame;
}

function nearbyHash(state) {
  const params = new URLSearchParams();
  if (state.filter && state.filter !== 'all') params.set('filter', state.filter);
  if (state.view === 'list') params.set('view', 'list');
  if (state.query) params.set('query', state.query);
  if (state.free) params.set('free', '1');
  const query = params.toString();
  return 'nearby' + (query ? '?' + query : '');
}
function nearbyBalancePools(pools, limit) {
  // 전체 지도: 카테고리별로 가까운 곳부터 고르게 돌아가며 최대 80곳.
  // 좌표가 없어 주소 지오코딩이 필요한 착한가격(10)·물품대여(4)는 상한을 둔다.
  const caps = { shops: 10, rental: 4 };
  const picked = [];
  let round = 0;
  while (picked.length < limit) {
    let added = false;
    for (const cat of NEARBY_ORDER) {
      if (picked.length >= limit) break;
      const pool = pools[cat] || [];
      const max = Math.min(pool.length, caps[cat] || Infinity);
      if (round < max) { picked.push(pool[round]); added = true; }
    }
    if (!added) break;
    round++;
  }
  return picked;
}
function nearbyCard(item, parent) {
  const card = element('article', '', parent);
  card.className = 'nearby-card';
  const top = element('div', '', card);
  top.className = 'nearby-card-top';
  element('span', item.badge || NEARBY_LABELS[item.cat] || '주변', top).className = 'nearby-card-badge';
  const area = item.district || nearbyAddressDistrict(item.address);
  if (area) element('span', area, top).className = 'nearby-card-area';
  element('h3', item.name, card).className = 'nearby-card-title';
  if (item.address) element('p', item.address, card).className = 'nearby-card-address';
  const facts = (item.facts || []).filter(([, value]) => value !== undefined && value !== null && String(value).trim());
  if (facts.length) {
    const list = element('dl', '', card);
    list.className = 'nearby-card-facts';
    for (const [label, value] of facts.slice(0, 4)) {
      const group = element('div', '', list);
      element('dt', label, group);
      element('dd', String(value), group);
    }
  }
  const actions = element('div', '', card);
  actions.className = 'nearby-card-actions';
  detailButton(actions, () => item.detail(), '상세보기');
  mapLinks(actions, [item.name, item.address].filter(Boolean).join(' '));
  return card;
}

function nearbyView(section) {
  section.classList.add('nearby-view');
  const state = {
    filter: NEARBY_FILTER_KEYS.includes(nearbyRoute.filter) ? nearbyRoute.filter : 'all',
    view: nearbyRoute.view === 'list' ? 'list' : 'map',
    query: nearbyRoute.query || '',
    free: Boolean(nearbyRoute.free),
    origin: null,
  };
  const payloads = new Map();
  let mapRequest = 0;
  let listRequest = 0;
  let listFilter = null;

  function syncHash() {
    nearbyRoute = { filter: state.filter, view: state.view, query: state.query, free: state.free };
    try { history.replaceState(null, '', '#' + nearbyHash(state)); } catch (error) {}
  }
  function scopeLabel() {
    if (state.origin && !region.value && !currentDistrict()) return '내 위치 주변';
    return headerRegionText(true) + ' 기준';
  }
  function paintScope(extra) {
    scopeNote.textContent = scopeLabel() + (extra ? ' · ' + extra : '');
  }

  // 상단 필터 칩
  const chips = element('div', '', section);
  chips.className = 'nearby-chips';
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', '주변 장소 분류');
  const chipButtons = new Map();
  for (const [key, label] of NEARBY_FILTERS) {
    const chip = element('button', label, chips);
    chip.type = 'button';
    chip.dataset.filter = key;
    chip.setAttribute('aria-pressed', String(key === state.filter));
    chip.onclick = () => { if (state.filter !== key) switchFilter(key); };
    chipButtons.set(key, chip);
  }
  // 보기 전환(지도 | 목록) + 현재 기준 안내
  const toolbar = element('div', '', section);
  toolbar.className = 'nearby-toolbar';
  const toggle = GonggongmoaMap.createToggle(toolbar, view => {
    state.view = view === 'list' ? 'list' : 'map';
    syncHash();
    if (state.view === 'list') showList(); else showMap();
  }, { label: '지도·목록 보기', order: ['map', 'list'], initial: state.view });
  const scopeNote = element('p', '', toolbar);
  scopeNote.className = 'nearby-scope';
  scopeNote.setAttribute('role', 'status');

  const mapHost = element('div', '', section);
  mapHost.className = 'mv-host nearby-map-host';
  const listHost = element('div', '', section);
  listHost.className = 'nearby-list';
  listHost.hidden = state.view !== 'list';

  const mapView = GonggongmoaMap.createView({
    host: mapHost,
    mapLabel: '주변 지도',
    center: async () => state.origin || await mapCenterFor(region.value, currentDistrict()),
    toast: message => toast(message),
    emptyText: '이 조건에 주변 장소가 없어요.',
    onLocate: (lat, lng) => {
      state.origin = [lat, lng];
      if (state.view === 'map') refreshMap();
    },
  });

  async function loadCats(cats) {
    await Promise.all(cats.map(async cat => {
      try { payloads.set(cat, await nearbyLoad(cat)); }
      catch (error) { payloads.set(cat, null); }
    }));
  }
  function poolFor(cat, center, district) {
    const payload = payloads.get(cat);
    if (!payload) return [];
    const wantedDistrict = district === undefined ? currentDistrict() : district;
    const items = nearbyItems(cat, payload).filter(item =>
      nearbyProvinceMatch(item, region.value) &&
      nearbyDistrictMatch(item, wantedDistrict) &&
      nearbyMatchesQuery(item, state.query) &&
      (!state.free || cat !== 'facilities' || item.raw.cost === 'free'));
    return nearbySort(items, center);
  }
  async function buildMap() {
    const cats = state.filter === 'all' ? NEARBY_ORDER : [state.filter];
    await loadCats(cats);
    if (!section.isConnected) return null;
    const center = state.origin || await mapCenterFor(region.value, currentDistrict());
    const pools = {};
    let total = 0;
    for (const cat of cats) {
      const list = poolFor(cat, center);
      pools[cat] = list;
      total += list.length;
    }
    const limit = GonggongmoaMap.PIN_LIMIT || 80;
    let items;
    if (cats.length === 1) {
      items = center ? pools[cats[0]].slice(0, limit) : nearbyStride(pools[cats[0]], limit);
    } else if (center) {
      items = nearbyBalancePools(pools, limit);
    } else {
      const sampled = {};
      for (const cat of cats) sampled[cat] = nearbyStride(pools[cat], 30);
      items = nearbyBalancePools(sampled, limit);
    }
    return { items, total };
  }
  async function refreshMap() {
    const requestId = ++mapRequest;
    const cats = state.filter === 'all' ? NEARBY_ORDER : [state.filter];
    const missing = cats.some(cat => !payloads.has(cat));
    paintScope(missing ? '불러오는 중…' : '');
    const built = await buildMap();
    if (!built || requestId !== mapRequest || !section.isConnected || state.view !== 'map') return;
    const failed = cats.filter(cat => !payloads.get(cat));
    paintScope(failed.length ? '일부 정보를 불러오지 못했어요' : '');
    mapView.setItems(built.items, { total: built.total });
  }
  function showMap() {
    mapHost.hidden = false;
    listHost.hidden = true;
    mapView.show();
    refreshMap();
  }
  function showList() {
    mapHost.hidden = true;
    listHost.hidden = false;
    mapView.hide();
    renderList();
  }
  function switchFilter(key) {
    state.filter = key;
    state.query = '';
    state.free = false;
    for (const [name, chip] of chipButtons) chip.setAttribute('aria-pressed', String(name === key));
    syncHash();
    if (state.view === 'list') { listFilter = null; renderList(); }
    else refreshMap();
  }
  function mountNearbyFrame(filter) {
    const app = filter === 'shops' ? 'goodprice' : 'public-facilities';
    const params = new URLSearchParams();
    if (region.value) {
      params.set('province', region.value);
      params.set('provinceFull', fullNameOf(region.value));
    }
    if (currentDistrict()) params.set('district', currentDistrict());
    if (state.query) params.set('query', state.query);
    if (filter === 'facilities' && state.free) params.set('free', '1');
    mountSubApp(listHost, app, filter === 'shops' ? '착한가격' : '공공시설·대관', params, filter === 'shops' ? {
      bodyClass: 'in-nearby-list',
      onReady: frame => {
        if (savedRequest) {
          savedRequest = false;
          try { frame.contentDocument.getElementById('saved')?.click(); } catch (error) {}
        }
      },
    } : { bodyClass: 'in-nearby-list' });
  }
  function widenBox(host, filter, payload) {
    const box = element('div', '', host);
    box.className = 'nearby-empty';
    element('p', filter === 'all' ? '선택한 동네에 표시할 주변 장소가 없습니다.' : '선택한 동네에 표시할 ' + NEARBY_LABELS[filter] + ' 정보가 없습니다.', box);
    if (region.value && currentDistrict() && payload) {
      const wider = nearbyItems(filter, payload).filter(item => nearbyProvinceMatch(item, region.value) && nearbyMatchesQuery(item, state.query)).length;
      if (wider > 0) {
        const button = element('button', fullNameOf(region.value) + ' 전체에서 ' + wider.toLocaleString('ko-KR') + '곳 보기', box);
        button.type = 'button';
        button.className = 'nearby-widen';
        button.onclick = () => applyRegionPick(region.value, '');
      }
    }
    return box;
  }
  function renderFilterList(host, filter, payload, center, requestId) {
    if (requestId !== listRequest || !section.isConnected) return;
    const base = nearbyItems(filter, payload).filter(item =>
      nearbyProvinceMatch(item, region.value) && nearbyDistrictMatch(item, currentDistrict()));
    const controls = element('div', '', host);
    controls.className = 'nearby-list-controls';
    const search = element('input', '', controls);
    search.type = 'search';
    search.value = state.query;
    search.placeholder = filter === 'energy' ? '가맹점명·주소 검색' : filter === 'rental' ? '물품 이름·기관 검색' : '이름·주소 검색';
    search.setAttribute('aria-label', search.placeholder);
    let cardSelect = null;
    if (filter === 'energy') {
      cardSelect = element('select', '', controls);
      cardSelect.setAttribute('aria-label', '카드사');
      cardSelect.add(new Option('전체 카드사', ''));
      const cards = [...new Set(base.flatMap(item => nearbyEnergyCards(item.raw)))].sort((a, b) => a.localeCompare(b, 'ko'));
      for (const name of cards) cardSelect.add(new Option(name, name));
    }
    const count = element('p', '', host);
    count.className = 'nearby-count';
    count.setAttribute('role', 'status');
    const results = element('div', '', host);
    results.className = 'nearby-cards';
    const footer = element('div', '', host);
    footer.className = 'nearby-list-footer';
    if (filter === 'energy' && payload.total) {
      element('p', '웹에서는 수록된 표본 ' + (payload.rows || []).length.toLocaleString('ko-KR') + '곳' +
        (payload.checkedDate ? '(기준일 ' + payload.checkedDate + ')' : '') + '만 보여 드려요. 전체 ' +
        Number(payload.total).toLocaleString('ko-KR') + '곳 조회는 공공모아 앱에서 할 수 있어요.', footer).className = 'nearby-note';
    }
    if (filter === 'rental') {
      link(footer, '공유누리 전국 물품 대여 검색 ↗', 'https://www.eshare.go.kr/UserPortal/adv/resources/AdvEsSearchResourcesMainView.do?rsrcClsCd=020000');
    }
    const more = element('button', '더 보기', host);
    more.type = 'button';
    more.className = 'nearby-more';
    more.hidden = true;
    const emptyHost = element('div', '', host);
    let limit = 30;
    function paint() {
      const word = search.value.trim().toLowerCase();
      const card = cardSelect ? cardSelect.value : '';
      let list = base.filter(item => (!word || item.search.includes(word)) && (!card || nearbyEnergyCards(item.raw).includes(card)));
      list = nearbySort(list, center);
      count.textContent = list.length ? list.length.toLocaleString('ko-KR') + '곳' : '조건에 맞는 장소가 없습니다.';
      results.replaceChildren();
      for (const item of list.slice(0, limit)) nearbyCard(item, results);
      more.hidden = list.length <= limit;
      emptyHost.replaceChildren();
      if (!list.length) widenBox(emptyHost, filter, payload);
    }
    search.oninput = () => {
      state.query = search.value.trim();
      syncHash();
      limit = 30;
      paint();
    };
    if (cardSelect) cardSelect.onchange = () => { limit = 30; paint(); };
    more.onclick = () => { limit += 30; paint(); };
    paint();
  }
  function renderAllList(host, center, requestId) {
    if (requestId !== listRequest || !section.isConnected) return;
    const groups = [];
    const emptyCats = [];
    for (const cat of NEARBY_ORDER) {
      const payload = payloads.get(cat);
      if (!payload) continue;
      const items = poolFor(cat, center);
      if (items.length) groups.push({ cat, items });
      else emptyCats.push(cat);
    }
    if (!groups.length) {
      widenBox(host, state.filter, payloads.get(state.filter === 'all' ? 'parking' : state.filter));
      return;
    }
    element('p', '분류를 고르면 전체 목록을 볼 수 있어요. 지도에서는 가까운 곳부터 최대 80곳을 보여 드려요.', host).className = 'nearby-note';
    for (const { cat, items } of groups) {
      const group = element('section', '', host);
      group.className = 'nearby-group';
      const head = element('div', '', group);
      head.className = 'nearby-group-head';
      const title = element('h3', '', head);
      element('span', NEARBY_LABELS[cat], title);
      element('small', items.length.toLocaleString('ko-KR') + '곳', title);
      const all = element('button', '전체 목록', head);
      all.type = 'button';
      all.className = 'nearby-group-more';
      all.setAttribute('aria-label', NEARBY_LABELS[cat] + ' 전체 목록 보기');
      all.onclick = () => switchFilter(cat);
      const rows = element('div', '', group);
      rows.className = 'nearby-rows';
      for (const item of items.slice(0, 3)) {
        const row = element('button', '', rows);
        row.type = 'button';
        row.className = 'nearby-row';
        element('span', item.badge || NEARBY_LABELS[cat], row).className = 'nearby-row-badge';
        const body = element('span', '', row);
        body.className = 'nearby-row-body';
        element('strong', item.name, body);
        element('span', item.address || '', body).className = 'nearby-row-address';
        row.setAttribute('aria-label', item.name + ' 상세 보기');
        row.onclick = () => item.detail();
      }
    }
    if (emptyCats.length) {
      element('p', '이 지역에 수록된 곳이 없는 분류: ' + emptyCats.map(cat => NEARBY_LABELS[cat]).join(' · '), host).className = 'nearby-note nearby-note-muted';
    }
  }
  function renderList() {
    if (listFilter === state.filter) return;
    listFilter = state.filter;
    const requestId = ++listRequest;
    const filter = state.filter;
    frameObserver?.disconnect();
    listHost.replaceChildren();
    paintScope('');
    if (filter === 'shops' || filter === 'facilities') {
      mountNearbyFrame(filter);
      return;
    }
    const loading = element('p', '주변 정보를 불러오는 중입니다.', listHost);
    loading.className = 'nearby-loading';
    loading.setAttribute('role', 'status');
    const cats = filter === 'all' ? NEARBY_ORDER : [filter];
    loadCats(cats).then(async () => {
      if (requestId !== listRequest || !section.isConnected) return;
      loading.remove();
      if (filter === 'all' && cats.some(cat => !payloads.get(cat))) {
        paintScope('일부 정보를 불러오지 못했어요');
      }
      if (filter !== 'all' && !payloads.get(filter)) {
        const failed = element('p', '정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.', listHost);
        failed.className = 'nearby-empty';
        return;
      }
      const center = state.origin || await mapCenterFor(region.value, currentDistrict());
      if (requestId !== listRequest || !section.isConnected) return;
      if (filter === 'all') renderAllList(listHost, center, requestId);
      else renderFilterList(listHost, filter, payloads.get(filter), center, requestId);
    });
  }

  syncHash();
  paintScope('');
  if (state.view === 'list') showList();
  else showMap();
}

function pageHeading(parent, name, key) {
  const heading = element('h2', '', parent);
  heading.className = 'page-heading';
  const icon = element('span', '', heading);
  categoryIcon(icon, key === 'spaces' && rentalMode ? 'rental' : key);
  icon.className = 'page-symbol';
  icon.setAttribute('aria-hidden', 'true');
  element('span', name, heading);
}

/* ── 상단 탑 바: 지역·검색·관심·메뉴 ─────────────────────────── */
const headerName = document.getElementById('regionName');
const regionPickBtn = document.getElementById('regionPick');
let sheetDialog = null;
let savedRequest = false;
let centroidRows = null;

function isNight() { return document.documentElement.getAttribute('data-night') === '1'; }

function syncHeader() {
  if (!headerName) return;
  headerName.textContent = headerRegionText();
  if (regionPickBtn) regionPickBtn.title = headerRegionText(true) + ' · 지역 선택';
}

function openSheet({ title, back, build, detail }) {
  closeSheet();
  const dialog = document.createElement('dialog');
  dialog.className = detail ? 'sheet sheet-detail' : 'sheet';
  const grip = element('span', '', dialog);
  grip.className = 'sheet-grip';
  grip.setAttribute('aria-hidden', 'true');
  const bar = element('div', '', dialog);
  bar.className = 'sheet-bar';
  if (back) {
    const backButton = element('button', '', bar);
    backButton.type = 'button';
    backButton.className = 'sheet-back';
    backButton.setAttribute('aria-label', '뒤로');
    backButton.onclick = back;
  }
  element('h2', title, bar);
  const close = element('button', '', bar);
  close.type = 'button';
  close.className = 'sheet-close';
  close.setAttribute('aria-label', '닫기');
  close.onclick = closeSheet;
  const body = element('div', '', dialog);
  body.className = 'sheet-body';
  dialog.addEventListener('click', event => { if (event.target === dialog) closeSheet(); });
  dialog.addEventListener('cancel', closeSheet);
  document.body.append(dialog);
  sheetDialog = dialog;
  build(body);
  dialog.showModal();
  return dialog;
}
function closeSheet() {
  if (!sheetDialog) return;
  const dialog = sheetDialog;
  sheetDialog = null;
  dialog.close();
  dialog.remove();
}
function sheetRow(parent, { label, note, value, icon }) {
  const row = element('button', '', parent);
  row.type = 'button';
  row.className = 'sheet-row';
  if (icon) {
    const box = element('span', '', row);
    box.className = 'row-icon';
    box.setAttribute('aria-hidden', 'true');
    icon(box);
  }
  const text = element('span', '', row);
  text.className = 'row-text';
  element('span', label, text);
  if (note) element('span', note, text).className = 'row-note';
  if (value) element('span', value, row).className = 'row-value';
  return row;
}
function sheetLabel(parent, text) {
  const label = element('p', text, parent);
  label.className = 'sheet-label';
  return label;
}

async function districtMap() {
  if (centroidRows) return centroidRows;
  const map = new Map();
  try {
    const response = await fetch('place-centroids.json');
    const data = await response.json();
    for (const [province, district] of data.points || []) {
      if (!province || !district) continue;
      if (!map.has(province)) map.set(province, []);
      map.get(province).push(district);
    }
  } catch {}
  centroidRows = map;
  return map;
}

function applyRegionPick(province, district) {
  region.value = province;
  requestDistrict('', district);
  closeSheet();
  render();
  toast((district || fullNameOf(province) || '전국') + ' 기준으로 열었어요');
}

function openRegionSheet() {
  openSheet({
    title: '지역 선택',
    build: body => {
      // 1.1.13 — 시·도를 먼저 골라야 시·군·구를 고를 수 있다는 안내를 먼저 보여 준다.
      element('p', '시·도를 먼저 고르면 그 아래 시·군·구를 고를 수 있어요.', body).className = 'sheet-note';
      const locate = sheetRow(body, { label: '내 위치로 찾기', note: myPlace ? myPlace.label + ' 기준' : '지금 있는 동네로 바꿔요', icon: gpsIcon });
      locate.onclick = () => { closeSheet(); requestPlace(null); };
      if (myPlace) {
        const clear = sheetRow(body, { label: '내 위치 지우기', note: 'GPS 로 찾은 지역 기록을 지워요' });
        clear.onclick = () => {
          myPlace = null;
          try { localStorage.removeItem('gonggongmoa:place'); } catch {}
          regionStore.shared = '';
          regionStore.source = '';
          persistRegions();
          requestDistrict('', '');
          render();
          closeSheet();
          toast('내 위치 기록을 지웠어요');
        };
      }
      sheetLabel(body, '시·도');
      const all = sheetRow(body, { label: '전국', note: '지역 제한 없이 보기' });
      all.setAttribute('aria-pressed', String(!region.value));
      all.onclick = () => applyRegionPick('', '');
      for (const province of provinceNames.filter(name => name !== '전남광주통합특별시')) {
        const row = sheetRow(body, { label: fullNameOf(province) });
        row.setAttribute('aria-pressed', String(region.value === province));
        row.onclick = () => openDistrictSheet(province);
      }
    },
  });
}

async function openDistrictSheet(province) {
  const districts = (await districtMap()).get(province) || [];
  openSheet({
    title: fullNameOf(province),
    back: openRegionSheet,
    build: body => {
      const all = sheetRow(body, { label: '시·군·구 전체', note: fullNameOf(province) + ' 전체에서 찾기' });
      all.setAttribute('aria-pressed', String(region.value === province && !currentDistrict()));
      all.onclick = () => applyRegionPick(province, '');
      if (!districts.length) {
        element('p', '이 지역의 시·군·구 목록은 각 탭의 자료에서 직접 골라 주세요.', body).className = 'sheet-note';
        return;
      }
      const picked = region.value === province ? currentDistrict() : '';
      for (const district of districts) {
        const row = sheetRow(body, { label: district });
        row.setAttribute('aria-pressed', String(picked === district));
        row.onclick = () => applyRegionPick(province, district);
      }
    },
  });
}

function openSearchSheet() {
  openSheet({
    title: '검색',
    build: body => {
      const form = element('form', '', body);
      form.className = 'sheet-search';
      form.setAttribute('role', 'search');
      const input = element('input', '', form);
      input.type = 'search';
      input.placeholder = '행사·가게·시설 이름';
      input.setAttribute('aria-label', '검색어');
      const submit = element('button', '검색', form);
      submit.type = 'submit';
      let scope = 'events';
      const chips = element('div', '', body);
      chips.className = 'sheet-chips';
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', '검색 대상');
      for (const [key, label] of [['events', '행사'], ['shops', '착한가격'], ['facilities', '시설'], ['classes', '강좌'], ['support', '지원사업']]) {
        const chip = element('button', label, chips);
        chip.type = 'button';
        chip.dataset.scope = key;
        chip.setAttribute('aria-pressed', String(key === scope));
        chip.onclick = () => {
          scope = key;
          for (const other of chips.children) other.setAttribute('aria-pressed', String(other === chip));
          input.focus();
        };
      }
      form.onsubmit = event => {
        event.preventDefault();
        const query = input.value.trim();
        if (!query) { input.focus(); return; }
        closeSheet();
        const params = new URLSearchParams({ query }).toString();
        const hash = (scope === 'shops' || scope === 'facilities')
          ? 'nearby?filter=' + scope + '&view=list&' + params
          : scope + '?' + params;
        if (location.hash === '#' + hash) selectTab(); else location.hash = hash;
      };
      setTimeout(() => input.focus(), 80);
    },
  });
}

/* ══ 1.1.16 — 중분류 허브 · 주소/지도 · 즐겨찾기 알림 ══════════════════════════ */
function backBar(parent, label, hash) {
  const bar = element('div', '', parent);
  bar.className = 'hub-back-bar';
  const back = element('a', '← ' + label, bar);
  back.className = 'hub-back';
  back.href = hash;
  back.setAttribute('aria-label', label + ' 중분류로 돌아가기');
  return bar;
}
function hubHeader(parent, title, subtitle) {
  const head = element('div', '', parent);
  head.className = 'hub-head';
  element('h2', title, head);
  if (subtitle) element('p', subtitle, head).className = 'hub-sub';
  return head;
}
function hubTile(parent, { href, icon, title, desc, tag, alert }) {
  const card = element('a', '', parent);
  card.className = 'hub-tile';
  card.href = href;
  card.dataset.hub = href.split('?')[0].replace('#', '');
  const mark = element('span', '', card);
  mark.className = 'hub-tile-icon';
  categoryIcon(mark, icon);
  mark.setAttribute('aria-hidden', 'true');
  const body = element('span', '', card);
  body.className = 'hub-tile-body';
  element('strong', title, body);
  if (desc) element('span', desc, body).className = 'hub-tile-desc';
  if (tag) {
    const badge = element('span', tag, card);
    badge.className = 'hub-tile-tag';
    if (alert) badge.dataset.alertTile = alert;
  }
  const chev = element('span', '', card);
  chev.className = 'hub-tile-chev';
  chev.setAttribute('aria-hidden', 'true');
  categoryIcon(chev, 'chevron');
  return card;
}
function hubLinkRow(parent, items) {
  const row = element('div', '', parent);
  row.className = 'hub-links';
  for (const [label, href] of items) {
    const anchor = element('a', label, row);
    anchor.href = href;
  }
  return row;
}
function supportHubView(section) {
  section.classList.add('hub-view', 'support-hub');
  hubHeader(section, '지원사업', '어떤 지원사업을 찾으세요?');
  const alertHost = element('div', '', section);
  alertHost.dataset.alertHost = '';
  fillAlertBanner(alertHost);
  const group1 = element('section', '', section);
  group1.className = 'hub-group';
  element('h3', '혜택·신청', group1);
  const grid1 = element('div', '', group1);
  grid1.className = 'hub-grid';
  hubTile(grid1, { href: '#support?mode=gov24', icon: 'support', title: '정부24 개인 혜택', desc: '상황·내 조건·마감으로 8,959건 찾기', tag: '개인', alert: 'gov24' });
  hubTile(grid1, { href: '#support?mode=business', icon: 'support', title: '사업자·기관 지원', desc: '기업마당 모집 공고 보기' });
  hubTile(grid1, { href: '#support?mode=training', icon: 'classes', title: '국비교육', desc: '고용24 모집 중인 훈련과정·내일배움카드' });
  const group2 = element('section', '', section);
  group2.className = 'hub-group';
  element('h3', '제도 안내·이용처', group2);
  const grid2 = element('div', '', group2);
  grid2.className = 'hub-grid';
  hubTile(grid2, { href: '#support?mode=manual', icon: 'support', title: '주요 제도 매뉴얼', desc: '아이돌봄·에너지바우처 등 지원 대상·주소·이용처 안내' });
  hubLinkRow(group2, [
    ['아이돌봄 서비스 이용처', '#support?mode=childcare'],
    ['에너지바우처 가맹점', '#support?mode=energy'],
    ['문화누리카드 이용처', '#support?mode=culture'],
    ['스포츠강좌이용권 시설', '#support?mode=sports'],
  ]);
  refreshAlerts();
}
function eventsHubView(section) {
  section.classList.add('hub-view', 'events-hub');
  hubHeader(section, '행사·강좌', '우리 동네 행사와 배울 거리를 찾아보세요');
  const grid = element('div', '', section);
  grid.className = 'hub-grid';
  hubTile(grid, { href: '#events?mode=events', icon: 'events', title: '우리 동네 행사', desc: '축제·공연·전시 일정 보기' });
  hubTile(grid, { href: '#classes?from=hub', icon: 'classes', title: '교육·문화 강좌', desc: '접수 중인 강좌·체험 보기' });
  // 1번 더 누르는 부담을 줄이도록 오늘·마감 임박 행사를 3건 미리 보여 준다.
  const preview = element('section', '', section);
  preview.className = 'hub-preview';
  preview.setAttribute('aria-label', '오늘·마감 임박 행사 추천');
  const head = element('div', '', preview);
  head.className = 'home-preview-head';
  element('h2', '⏰ 오늘·마감 임박 행사 추천', head);
  const list = element('div', '', preview);
  list.className = 'home-preview-list';
  const state = element('p', '불러오는 중…', list);
  state.className = 'home-preview-state';
  fillHomeEvents(preview, list);
}

/* ── 즐겨찾기(관심 사업) · 관심 키워드 · 알림 ─────────────────────── */
function textHash(value) {
  const text = String(value || '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
function benefitHash(b) {
  return textHash([b.name, b.summary, b.target, b.content, b.criteria, b.how, b.deadline, b.endDate, b.status,
    (b.methods || []).join(','), b.org, b.receive, b.dept, b.contact, b.url, b.modified].join('|'));
}
function supportHash(row) {
  return textHash([row.name, row.summary, row.eligibility, row.deadline, row.org, row.receive, row.address, row.contact, row.url].join('|'));
}
function readFavorites() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.map(item => typeof item === 'string' ? { id: item, kind: 'gov24', name: '', hash: '', modified: '', addedAt: '' } : item)
      .filter(item => item && typeof item.id === 'string');
  } catch { return []; }
}
function persistFavorites(list) {
  try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(list)); } catch {}
}
function favoriteOf(id) {
  return readFavorites().find(item => item.id === id) || null;
}
function isFavorite(id) { return Boolean(favoriteOf(id)); }
function favoriteToggleLabel(id) { return isFavorite(id) ? '★ 즐겨찾기 됨' : '★ 즐겨찾기'; }
function toggleFavorite(item) {
  const list = readFavorites();
  const index = list.findIndex(entry => entry.id === item.id);
  if (index > -1) list.splice(index, 1);
  else list.push({ ...item, addedAt: new Date().toISOString() });
  persistFavorites(list);
  refreshAlerts();
  syncBridgeState();
  return index === -1;
}
function readKeywords() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYWORDS_KEY) || '[]');
    return Array.isArray(raw) ? [...new Set(raw.filter(word => typeof word === 'string' && word.trim()).map(word => word.trim()))] : [];
  } catch { return []; }
}
function persistKeywords(list) {
  try { localStorage.setItem(KEYWORDS_KEY, JSON.stringify(list)); } catch {}
}
function readSeen() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return { initialized: Boolean(raw.initialized), gov24: Array.isArray(raw.gov24) ? raw.gov24.filter(id => typeof id === 'string') : [] };
    }
  } catch {}
  return { initialized: false, gov24: [] };
}
function persistSeen(seen) {
  const trimmed = [...new Set(seen.gov24)].slice(-4000);
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ initialized: Boolean(seen.initialized), gov24: trimmed })); } catch {}
}
function hasInterestConditions() {
  return supportConditions.age !== null || Boolean(supportConditions.band) || supportConditions.tags.length > 0;
}
function hasInterest() { return readKeywords().length > 0 || hasInterestConditions(); }
function keywordMatch(b, keywords) {
  if (!keywords.length) return false;
  const hay = searchHay(b);
  return keywords.some(word => hay.includes(word.toLowerCase()));
}
function matchesInterest(b, keywords) {
  return keywordMatch(b, keywords) || (hasInterestConditions() && supportMatchesMyConditions(b));
}
function markSeenCurrent(rows) {
  if (!hasInterest()) return;
  const keywords = readKeywords();
  const seen = readSeen();
  for (const b of rows) if (matchesInterest(b, keywords)) seen.gov24.push(b.id);
  seen.initialized = true;
  persistSeen(seen);
}
async function resetSeenForInterest() {
  try {
    if (!hasInterest()) {
      persistSeen({ initialized: false, gov24: [] });
    } else {
      const data = await loadGov24();
      const rows = (data.benefits || []).filter(b => b && typeof b.id === 'string' && b.name);
      const seen = readSeen();
      seen.gov24 = rows.filter(b => matchesInterest(b, readKeywords())).map(b => b.id);
      seen.initialized = true;
      persistSeen(seen);
    }
  } catch {}
  syncBridgeState();
  refreshAlerts();
}
async function refreshAlerts() {
  const seq = ++alertRefreshSeq;
  const favorites = readFavorites();
  const keywords = readKeywords();
  const changed = new Map();
  const fresh = new Map();
  try {
    const govFavorites = favorites.filter(f => (f.kind || 'gov24') === 'gov24');
    const supportFavorites = favorites.filter(f => f.kind === 'support');
    if (govFavorites.length || hasInterest()) {
      const data = await loadGov24();
      const govRows = (data.benefits || []).filter(b => b && typeof b.id === 'string' && b.name);
      for (const f of govFavorites) {
        const b = govRows.find(row => row.id === f.id);
        if (!b) continue;
        if (benefitHash(b) !== f.hash || (f.modified && b.modified && f.modified !== b.modified)) changed.set(b.id, b);
      }
      if (hasInterest()) {
        const seen = readSeen();
        if (!seen.initialized) {
          markSeenCurrent(govRows);
        } else {
          const seenSet = new Set(seen.gov24);
          for (const b of govRows) if (matchesInterest(b, keywords) && !seenSet.has(b.id)) fresh.set(b.id, b);
        }
      }
    }
    if (supportFavorites.length) {
      const rows = await loadSupportRows();
      for (const f of supportFavorites) {
        const key = f.id.replace(/^support:/, '');
        const row = rows.find(r => r.use?.key === key);
        if (row && supportHash(row) !== f.hash) changed.set(f.id, { ...row, id: f.id, supportKey: key });
      }
    }
  } catch {}
  if (seq !== alertRefreshSeq) return;
  favoriteAlerts = { changed, fresh, total: changed.size + fresh.size };
  refreshAlertUi();
  return favoriteAlerts;
}
function alertSummaryText() {
  const parts = [];
  if (favoriteAlerts.changed.size) parts.push('즐겨찾기 ' + favoriteAlerts.changed.size + '건 변경');
  if (favoriteAlerts.fresh.size) parts.push('관심 조건 새 혜택 ' + favoriteAlerts.fresh.size + '건');
  return parts.join(' · ');
}
function fillAlertBanner(host) {
  if (!host) return;
  const existing = host.querySelector(':scope > .alert-banner');
  if (existing) existing.remove();
  if (!favoriteAlerts.total) return;
  const banner = element('button', '', host);
  banner.type = 'button';
  banner.className = 'alert-banner';
  banner.setAttribute('aria-label', alertSummaryText() + ' · 관심 모아보기');
  const body = element('span', '', banner);
  body.className = 'alert-banner-text';
  element('strong', '🔔 ' + alertSummaryText(), body);
  element('span', '새 소식이 있어요. 눌러서 모아보세요.', body);
  const chev = element('span', '', banner);
  chev.className = 'hub-tile-chev';
  chev.setAttribute('aria-hidden', 'true');
  categoryIcon(chev, 'chevron');
  banner.onclick = () => openSavedSheet();
  host.prepend(banner);
}
function refreshAlertUi() {
  const button = document.getElementById('btnSaved');
  if (button) {
    button.classList.toggle('has-alert', favoriteAlerts.total > 0);
    button.setAttribute('aria-label', favoriteAlerts.total > 0 ? '관심 목록 · 새 알림 ' + favoriteAlerts.total + '건' : '관심 목록');
  }
  document.querySelectorAll('[data-alert-host]').forEach(fillAlertBanner);
  for (const tileTag of document.querySelectorAll('[data-alert-tile]')) {
    if (tileTag.dataset.alertTile === 'gov24') tileTag.textContent = favoriteAlerts.total ? '알림 ' + favoriteAlerts.total + '건' : '개인';
  }
  for (const card of document.querySelectorAll('.gov24-card[data-benefit-id]')) {
    const id = card.dataset.benefitId;
    const top = card.querySelector('.gov24-card-top');
    if (!top) continue;
    let mark = top.querySelector('.fav-alert-badge');
    const tone = favoriteAlerts.changed.has(id) ? '변경' : favoriteAlerts.fresh.has(id) ? 'NEW' : '';
    if (tone) {
      if (!mark) {
        mark = element('span', '', top);
        const star = top.querySelector('.gov24-star');
        if (star) top.insertBefore(mark, star);
      }
      mark.textContent = tone;
      mark.className = 'fav-alert-badge ' + (tone === 'NEW' ? 'new' : 'changed');
    } else if (mark) {
      mark.remove();
    }
    const star = card.querySelector('.gov24-star');
    if (star) {
      const on = isFavorite(id);
      star.textContent = on ? '★' : '☆';
      star.setAttribute('aria-pressed', String(on));
      star.setAttribute('aria-label', (on ? '즐겨찾기 해제: ' : '즐겨찾기 추가: ') + (card.dataset.benefitName || ''));
      star.classList.toggle('is-on', on);
    }
  }
}
function acknowledgeAllAlerts() {
  const favorites = readFavorites();
  let dirty = false;
  for (const f of favorites) {
    const target = favoriteAlerts.changed.get(f.id);
    if (!target) continue;
    f.hash = f.kind === 'support' ? supportHash(target) : benefitHash(target);
    if (target.modified) f.modified = target.modified;
    dirty = true;
  }
  if (dirty) persistFavorites(favorites);
  if (favoriteAlerts.fresh.size) {
    const seen = readSeen();
    for (const id of favoriteAlerts.fresh.keys()) seen.gov24.push(id);
    seen.initialized = true;
    persistSeen(seen);
  }
  syncBridgeState();
  refreshAlerts();
}
function acknowledgeBenefit(b) {
  if (!b || !b.id) return;
  if (favoriteAlerts.fresh.has(b.id)) {
    const seen = readSeen();
    seen.gov24.push(b.id);
    seen.initialized = true;
    persistSeen(seen);
  }
  if (favoriteAlerts.changed.has(b.id)) {
    const list = readFavorites();
    const f = list.find(item => item.id === b.id);
    if (f) {
      f.hash = benefitHash(b);
      if (b.modified) f.modified = b.modified;
      persistFavorites(list);
    }
  }
  syncBridgeState();
  refreshAlerts();
}
function syncBridgeState() {
  try {
    const bridge = window.GonggongmoaBridge;
    if (!bridge || typeof bridge.syncFavorites !== 'function') return;
    const favorites = readFavorites().map(f => ({ id: f.id, kind: f.kind || 'gov24', name: f.name || '', hash: f.hash || '', modified: f.modified || '' }));
    const keywords = readKeywords();
    const seen = readSeen();
    const band = SUPPORT_AGE_BANDS.find(([key]) => key === supportConditions.band);
    const ageMin = Number.isInteger(supportConditions.age) ? supportConditions.age : (band ? band[2] : null);
    const ageMax = Number.isInteger(supportConditions.age) ? supportConditions.age : (band ? band[3] : null);
    const tagCodes = [...new Set(supportConditions.tags.map(key => SUPPORT_TAG_MAP.get(key)).filter(Boolean).flatMap(tag => tag.codes))];
    const payload = {
      version: 1,
      favorites,
      keywords,
      conditions: {
        province: region.value || '',
        district: currentDistrict() || '',
        ageMin, ageMax,
        tags: supportConditions.tags,
        tagCodes,
      },
      seen: seen.gov24.slice(-2000),
      updatedAt: new Date().toISOString(),
    };
    bridge.syncFavorites(JSON.stringify(payload));
  } catch (error) {}
}
function addressTextForBenefit(b) {
  if (b.address) return b.address;
  const regionName = [fullNameOf(b.province), b.district].filter(Boolean).join(' ');
  if (regionName) return regionName;
  return b.org ? '전국 · ' + b.org : '전국';
}
function mapQueryForBenefit(b) {
  if (b.address) return b.address;
  const regionName = [fullNameOf(b.province), b.district].filter(Boolean).join(' ');
  const org = b.org && !(regionName && (regionName.includes(b.org) || b.org.includes(regionName))) ? b.org : '';
  return [regionName, org].filter(Boolean).join(' ') || b.org || b.receive || '';
}
async function openFavoriteItem(f) {
  if (f.kind === 'support') {
    const key = f.id.replace(/^support:/, '');
    closeSheet();
    if (location.hash === '#support?mode=' + key) render();
    else location.hash = 'support?mode=' + key;
    return;
  }
  try {
    const data = await loadGov24();
    const b = (data.benefits || []).find(row => row && row.id === f.id);
    if (!b) { toast('이 혜택은 불러온 목록에서 찾을 수 없어요. 검색어로 찾아보세요.'); return; }
    closeSheet();
    openGov24Detail(b);
  } catch { toast('혜택 정보를 불러오지 못했어요.'); }
}
function favoriteBadgeFor(id) {
  if (favoriteAlerts.changed.has(id)) return ['변경', 'changed'];
  if (favoriteAlerts.fresh.has(id)) return ['NEW', 'new'];
  return null;
}

function favoriteIds() {
  try {
    const value = JSON.parse(localStorage.getItem('goodprice:favorites') || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function openSavedSheet() {
  const favorites = readFavorites();
  const shopIds = favoriteIds();
  openSheet({
    title: '관심',
    build: body => {
      const alertHost = element('div', '', body);
      alertHost.dataset.alertHost = '';
      fillAlertBanner(alertHost);

      const condRow = sheetRow(body, { label: '내 조건', note: supportConditionSummary(), value: '변경' });
      condRow.onclick = () => { closeSheet(); openSupportConditionsSheet(() => { resetSeenForInterest(); render(); }); };

      sheetLabel(body, '관심 키워드');
      element('p', '키워드가 들어간 새 혜택이 추가되면 앱 안과 폰 알림으로 알려 드려요. 이 기기에만 저장합니다.', body).className = 'sheet-note';
      const tags = element('div', '', body);
      tags.className = 'interest-tags';
      const form = element('form', '', body);
      form.className = 'interest-form';
      const input = element('input', '', form);
      input.type = 'text';
      input.placeholder = '예: 청년, 에너지바우처, 군포';
      input.setAttribute('aria-label', '관심 키워드 추가');
      input.maxLength = 24;
      const add = element('button', '추가', form);
      add.type = 'submit';
      function renderTags() {
        tags.replaceChildren();
        const words = readKeywords();
        if (!words.length) {
          element('span', '아직 등록한 키워드가 없어요.', tags).className = 'interest-empty';
          return;
        }
        for (const word of words) {
          const chip = element('span', word, tags);
          chip.className = 'interest-tag';
          const remove = element('button', '✕', chip);
          remove.type = 'button';
          remove.setAttribute('aria-label', word + ' 키워드 삭제');
          remove.onclick = () => {
            persistKeywords(readKeywords().filter(item => item !== word));
            renderTags();
            resetSeenForInterest();
          };
        }
      }
      form.onsubmit = event => {
        event.preventDefault();
        const word = input.value.trim().slice(0, 24);
        if (!word) { input.focus(); return; }
        const words = readKeywords();
        if (!words.includes(word)) {
          words.push(word);
          persistKeywords(words);
          resetSeenForInterest();
        }
        input.value = '';
        renderTags();
        toast('관심 키워드 “' + word + '”를 저장했어요');
      };
      renderTags();

      sheetLabel(body, '즐겨찾기한 지원사업');
      if (!favorites.length) {
        element('p', '지원사업 상세 화면의 ★ 즐겨찾기를 누르면 여기에 모여요.', body).className = 'sheet-note';
      } else {
        const list = element('div', '', body);
        list.className = 'fav-list';
        for (const f of favorites) {
          const row = element('button', '', list);
          row.type = 'button';
          row.className = 'fav-row';
          const badge = favoriteBadgeFor(f.id);
          if (badge) element('span', badge[0], row).className = 'fav-alert-badge ' + badge[1];
          const text = element('span', '', row);
          text.className = 'fav-row-text';
          element('strong', f.name || f.id, text);
          element('span', f.kind === 'support' ? '제도 안내·이용처' : '정부24 혜택', text).className = 'fav-row-note';
          const chev = element('span', '', row);
          chev.className = 'hub-tile-chev';
          chev.setAttribute('aria-hidden', 'true');
          categoryIcon(chev, 'chevron');
          row.onclick = () => openFavoriteItem(f);
        }
        if (favoriteAlerts.total) {
          const ack = element('button', '알림 모두 확인했어요', body);
          ack.type = 'button';
          ack.className = 'alert-ack';
          ack.onclick = () => { acknowledgeAllAlerts(); closeSheet(); toast('알림을 모두 확인했어요'); };
        }
      }

      sheetLabel(body, '착한가격 관심 업소');
      const shopRow = sheetRow(body, {
        label: shopIds.length ? '관심 업소 ' + shopIds.length + '곳' : '관심 업소',
        note: shopIds.length ? '착한가격의 관심 업소 목록으로 이동해요' : '하트(♡)를 누르면 여기에 모여요',
        value: shopIds.length ? '보기' : '둘러보기',
      });
      shopRow.onclick = () => {
        savedRequest = true;
        closeSheet();
        const target = 'nearby?filter=shops&view=list';
        if (location.hash.slice(1) === target || (tab === 'nearby' && nearbyRoute.filter === 'shops' && nearbyRoute.view === 'list')) selectTab();
        else location.hash = target;
      };
    },
  });
}

function openMenuSheet() {
  openSheet({
    title: '공공모아',
    build: body => {
      element('p', '공공모아 1.1.16 · 우리 동네 공공정보를 한곳에', body).className = 'sheet-note';
      sheetLabel(body, '화면');
      const theme = sheetRow(body, { label: '화면 테마', note: isNight() ? '다크 모드 사용 중' : '라이트 모드 사용 중' });
      const themeValue = element('span', isNight() ? '다크' : '라이트', theme);
      themeValue.className = 'row-value';
      theme.onclick = () => {
        const next = !isNight();
        if (window.gonggongmoaSetNight) window.gonggongmoaSetNight(next);
        theme.querySelector('.row-value').textContent = next ? '다크' : '라이트';
        theme.querySelector('.row-note').textContent = next ? '다크 모드 사용 중' : '라이트 모드 사용 중';
      };
      sheetLabel(body, '지역');
      const locate = sheetRow(body, { label: '내 위치로 찾기', note: '지금 있는 동네를 시·군·구로 확인해요', icon: gpsIcon });
      locate.onclick = () => { closeSheet(); requestPlace(null); };
      const pick = sheetRow(body, { label: '지역 변경', note: headerRegionText(true) });
      pick.onclick = () => { closeSheet(); openRegionSheet(); };
      sheetLabel(body, '더 찾아보기');
      const all = sheetRow(body, { label: '전체 카테고리', note: '여섯 가지 공공정보를 한 번에' });
      all.onclick = () => { closeSheet(); location.hash = 'all'; };
      const freeRow = sheetRow(body, { label: '무료로 이용하기', note: '무료 행사·시설·강좌' });
      freeRow.onclick = () => { closeSheet(); location.hash = 'free'; };
      const manualRow = sheetRow(body, { label: '지원사업 매뉴얼', note: '지원 대상·자격·이용처 안내를 한곳에' });
      manualRow.onclick = () => { closeSheet(); supportMode = 'manual'; location.hash = 'support?manual=1'; };
    },
  });
}

function render() {
  request++;
  activeRegionKey = tabRegionKey(tab);
  frameObserver?.disconnect();
  view.replaceChildren();
  syncHeader();
  const active = ({ classes: 'events', free: 'home', all: 'home', training: 'support' }[tab] || tab);
  for (const button of document.querySelectorAll('[data-panel]')) {
    if (button.dataset.panel === active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (tab === 'home') { home(); return; }
  const section = element('section', '', view);
  section.className = 'content service-page';
  if (tab === 'all') { categoryGrid(section, false); return; }
  // 1.1.16 — 중분류 허브(지원사업·행사·강좌)는 유지하고, 생활시설은 1.1.18 주변 탭으로 합쳤다.
  if (tab === 'support' && supportHub) { supportHubView(section); return; }
  if (tab === 'events' && eventsHub) { eventsHubView(section); return; }
  if (tab === 'nearby') { nearbyView(section); return; }
  const hashParams = new URLSearchParams(location.hash.slice(1).split('?')[1] || '');
  if (tab === 'events' && !eventsHub) backBar(section, '행사·강좌', '#events');
  if (tab === 'classes' && hashParams.get('from') === 'hub') backBar(section, '행사·강좌', '#events');
  if (['events', 'classes'].includes(tab)) {
    serviceLinks(section, '행사·강좌', [
      ['행사마당', '#events', tab === 'events'],
      ['강좌·체험', '#classes', tab === 'classes'],
    ]);
  }
  if (tab === 'events') {
    // 1.1.16 — 홈 미리보기에서 곧 시작하는 행사를 눌러 들어오면 행사 탭도 '예정된 행사'로 맞춘다.
    const params = new URLSearchParams();
    if (!eventAllRegions && region.value) {
      params.set('province', region.value);
      params.set('provinceFull', fullNameOf(region.value) || '');
    }
    if (!eventAllRegions && currentDistrict()) params.set('district', currentDistrict());
    if (freeOnly) params.set('free', '1');
    if (providerQuery) params.set('query', providerQuery);
    mountSubApp(section, embed.events, titles.events, params, {
      onReady: frame => {
        if (eventStageFuture) {
          try { frame.contentDocument.querySelector('[data-stage="future"]')?.click(); } catch (error) {}
        }
      },
    });
    return;
  }
  if (tab === 'classes') list(tab, section);
  if (tab === 'support') support(section);
  if (tab === 'free') free(section);
  if (tab === 'training') trainingOpenings(section, providerQuery);
}
for (const button of document.querySelectorAll('[data-panel]')) {
  const icon = button.querySelector('span');
  if (icon) categoryIcon(icon, button.dataset.panel);
  button.onclick = () => { location.hash = button.dataset.panel; };
}
// 당근식 탑 바 동작들
regionPickBtn?.addEventListener('click', openRegionSheet);
document.getElementById('btnLocate')?.addEventListener('click', event => requestPlace(event.currentTarget));
document.getElementById('btnSearch')?.addEventListener('click', openSearchSheet);
document.getElementById('btnSaved')?.addEventListener('click', openSavedSheet);
document.getElementById('btnMenu')?.addEventListener('click', openMenuSheet);
function selectTab() {
  const [requested, filter] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(filter);
  freeOnly = filter === 'free';
  rentalMode = requested === 'rental' || params.get('mode') === 'rental';
  providerQuery = params.get('query') || '';
  eventAllRegions = requested === 'events' && params.get('scope') === 'all';
  eventStageFuture = requested === 'events' && params.get('stage') === 'future';
  // 1.1.18 — 주변 탭 경로: #nearby?filter=…&view=… 이 기본이고, 예전 #shops·#spaces·#convenience 도 같은 화면으로 잇는다.
  nearbyRoute = { filter: 'all', view: 'map', query: params.get('query') || '', free: false };
  let routeTab = 'home';
  if (requested === 'nearby') {
    const wanted = params.get('filter');
    nearbyRoute.filter = NEARBY_FILTER_KEYS.includes(wanted) ? wanted : 'all';
    nearbyRoute.view = params.get('view') === 'list' ? 'list' : 'map';
    nearbyRoute.free = params.get('free') === '1';
    routeTab = 'nearby';
  } else if (requested === 'shops') {
    nearbyRoute.filter = 'shops';
    nearbyRoute.view = 'list';
    routeTab = 'nearby';
  } else if (requested === 'convenience') {
    nearbyRoute.filter = params.get('kind') === 'toilets' ? 'toilets' : 'parking';
    nearbyRoute.view = params.get('view') === 'list' ? 'list' : 'map';
    routeTab = 'nearby';
  } else if (requested === 'spaces' || requested === 'rental') {
    if (requested === 'rental' || params.get('mode') === 'rental') {
      nearbyRoute.filter = 'rental';
      nearbyRoute.view = 'list';
    } else if (params.get('mode') === 'facility' || params.has('free') || filter === 'free') {
      nearbyRoute.filter = 'facilities';
      nearbyRoute.view = 'list';
      nearbyRoute.free = params.get('free') === '1' || filter === 'free';
    } else {
      nearbyRoute.filter = 'all';
      nearbyRoute.view = 'map';
    }
    routeTab = 'nearby';
  } else if (requested === 'providers') {
    routeTab = 'support';
  } else if (Object.hasOwn(titles, requested)) {
    routeTab = requested;
  }
  // 1.1.16 — 중분류 허브 조건: 하위 분류·필터 없이 탭만 열었을 때만 허브를 보여 준다.
  supportHub = requested === 'support' && !params.has('mode') && params.get('manual') !== '1' &&
    !params.has('situation') && !params.has('sort') && !params.has('query') && !params.has('near');
  eventsHub = requested === 'events' && !filter;
  if (requested === 'support' || requested === 'providers') {
    const wanted = params.get('manual') === '1' ? 'manual' : (params.get('mode') || 'gov24');
    supportMode = SUPPORT_MODES.includes(wanted) ? wanted : 'gov24';
  }
  tab = routeTab;
  activeRegionKey = tabRegionKey(tab);
  if (params.get('near') === '1' && myPlace && myPlace.province) {
    regionStore.shared = myPlace.province;
    regionStore.source = 'gps';
    persistRegions();
    requestDistrict(activeRegionKey, myPlace.district);
  }
  render();
  window.scrollTo(0, 0);
  refreshAlerts();
  syncBridgeState();
}
addEventListener('hashchange', selectTab);
selectTab();

