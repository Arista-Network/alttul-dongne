const $ = id => document.getElementById(id);
const form = $('filters');
const filters = form.elements;
const pageSize = 24;
let events;
let limit = pageSize;
let stage = 'current';
const stages = {current:'진행 중인 행사', future:'예정된 행사'};
const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
const boundary = new Date(today + 'T00:00:00Z');
boundary.setUTCDate(boundary.getUTCDate() + 29);
const endOfWindow = boundary.toISOString().slice(0,10);
const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,'');
const dateLabel = event => event.start === event.end ? event.start : event.start + ' ~ ' + event.end;
const costs = {free:'무료', paid:'유료', unknown:'이용료 확인 필요'};

// 행사 원본의 링크는 주최 기관 홈페이지인 경우가 많아, 안내 페이지와 구분해 표기한다.
function officialLabel(url) {
  const path = String(url).replace(/^https?:\/\/[^/]+/i, '');
  const root = !path || path === '/' || path.split('/').filter(Boolean).length <= 1 ||
    /^\/(main|index)(\.[a-z]+)?$/i.test(path);
  return root ? '주최 기관 홈페이지' : '공식 안내';
}

function feeLabel(event) {
  const value = event.fee;
  if (event.cost === 'free') return '무료';
  if (!value) return costs[event.cost];
  if (/^[\d,]+$/.test(value)) return Number(value.replaceAll(',', '')).toLocaleString('ko-KR') + '원';
  if (value === '유료') return '유료 · 금액 확인 필요';
  return value;
}

function node(tag, value, className) {
  const el = document.createElement(tag);
  el.textContent = value;
  if (className) el.className = className;
  return el;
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
  parent.append(svg);
  return svg;
}

function mapLinks(parent, query) {
  if (!query) return;
  const wrap = document.createElement('div');
  wrap.className = 'map-links';
  for (const [label, url] of [
    ['카카오맵', 'https://map.kakao.com/link/search/'],
    ['네이버지도', 'https://map.naver.com/p/search/']
  ]) {
    const link = node('a', label, 'map-link');
    link.href = url + encodeURIComponent(query);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    externalIcon(link);
    wrap.append(link);
  }
  parent.append(wrap);
}

// 1.1.11 — 상세 모달: 라벨/값을 나눠 읽기 쉽게 정리하고, 카드에는 '상세보기' 버튼을 둔다.
function openDetail(event) {
  const wrap = $('event');
  wrap.replaceChildren();
  const title = node('h2', event.name);
  title.id = 'event-title';
  wrap.append(title);
  if (event.start > today) wrap.append(node('p', '예정된 행사 · ' + dateLabel(event), 'event-date'));

  const rows = [
    ['기간', dateLabel(event)],
    ['장소', event.venue],
    ['주소', event.address === event.venue ? '' : event.address],
    ['입장료', feeLabel(event)],
    ['주최', event.host],
    ['지역', event.region],
    ['기준일', event.reference]
  ].filter(([, value]) => value);
  if (rows.length) {
    const list = node('dl', '', 'detail-rows');
    for (const [label, value] of rows) {
      const group = document.createElement('div');
      group.append(node('dt', label), node('dd', value));
      list.append(group);
    }
    wrap.append(list);
  }

  if (event.description) wrap.append(node('p', event.description, 'detail-copy'));
  if (event.url && /^https?:\/\//i.test(event.url)) {
    const link = node('a', officialLabel(event.url), 'official');
    link.href = event.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    externalIcon(link);
    wrap.append(link);
  } else {
    wrap.append(node('p', '이 행사는 공식 홈페이지 주소가 원본 자료에 없습니다. 아래 지도에서 장소를 확인하세요.', 'muted'));
  }
  mapLinks(wrap, [event.venue, event.address].filter(Boolean).join(' '));
  $('detail').showModal();
}

function districtOf(event) {
  const tokens = String(event.address || '').trim().split(/\s+/);
  const name = tokens[1] || '';
  return /[시군구]$/.test(name) ? name : '';
}

// 시·도를 먼저 골라야 시·군·구를 고를 수 있다(안내 문구는 필터 아래에 있음).
function fillDistricts(keepValue) {
  const province = filters.region.value;
  const district = filters.district;
  district.replaceChildren(new Option(province ? '시·군·구 전체' : '시·도를 먼저 선택', ''));
  district.disabled = !province;
  $('region-note').hidden = Boolean(province);
  if (!province) return;
  const names = [...new Set(events.filter(event => event.region === province).map(districtOf).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'));
  for (const name of names) district.add(new Option(name));
  if (keepValue && [...district.options].some(option => option.value === keepValue)) district.value = keepValue;
}

function render() {
  if (!events) return;
  const period = filters.period.value;
  $('dates').hidden = period !== 'custom';
  const from = period === 'month' ? today : period === 'custom' ? filters.from.value : '';
  const to = period === 'month' ? endOfWindow : period === 'custom' ? filters.to.value : '';
  const query = normalize(filters.query.value);
  if (from && to && from > to) {
    $('status').textContent = '종료일을 시작일 이후로 선택해 주세요.';
    $('results').replaceChildren();
    $('more').hidden = true;
    mapUi.lastRows = [];
    if (mapUi.mode) refreshEventMap();
    return;
  }
  const rows = events.filter(event =>
    event.end >= today && stage === (event.start > today ? 'future' : 'current') &&
    (!from || event.end >= from) && (!to || event.start <= to) &&
    (!filters.region.value || event.region === filters.region.value) &&
    (!filters.district.value || districtOf(event) === filters.district.value) &&
    (!filters.category.value || event.category === filters.category.value) &&
    (!filters.cost.value || event.cost === filters.cost.value) &&
    (!query || normalize([event.name, event.address, event.venue, event.region].join(' ')).includes(query))
  );
  $('status').textContent = rows.length ? rows.length.toLocaleString('ko-KR') + '건' : '조건에 맞는 행사가 없습니다.';
  mapUi.lastRows = rows;
  $('results').replaceChildren(...rows.slice(0,limit).map(event => {
    const card = node('article', '', 'card');
    card.append(node('span', event.category, 'badge'), node('h3', event.name),
                node('p', dateLabel(event) + (stage === 'future' ? ' · 예정' : ''), 'event-date'),
                node('p', event.venue || event.address || '장소 확인 필요', 'event-venue'),
                node('p', event.address === event.venue ? '' : event.address, 'muted'),
                node('p', feeLabel(event) + (event.host ? ' · 주최 ' + event.host : ''), 'event-fee'),
                node('p', event.reference ? '기준일 ' + event.reference : '', 'event-reference'));
    if (event.description) {
      const summary = event.description.replace(/\s+/g, ' ').trim();
      if (summary) card.append(node('p', summary.length > 70 ? summary.slice(0, 70) + '…' : summary, 'event-description'));
    }
    const actions = document.createElement('div');
    actions.className = 'card-actions';
    const more = node('button', '상세보기', 'detail-button');
    more.type = 'button';
    more.setAttribute('aria-haspopup', 'dialog');
    more.addEventListener('click', () => openDetail(event));
    actions.append(more);
    if (event.url && /^https?:\/\//i.test(event.url)) {
      const link = node('a', officialLabel(event.url), 'official-link');
      link.href = event.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      externalIcon(link);
      actions.append(link);
    }
    mapLinks(actions, [event.venue, event.address].filter(Boolean).join(' '));
    card.append(actions);
    return card;
  }));
  $('more').hidden = mapUi.mode || rows.length <= limit;
  if (mapUi.mode) refreshEventMap();
}

/* ── 🗺️ 지도 보기 (map-view.js + 로컬 Leaflet) ─────────────────────────── */
const mapLib = window.GonggongmoaMap || null;
const mapUi = { mode: false, timer: 0, view: null, toggle: null, lastRows: [] };
function eventMapItems(list) {
  return list.map((event, index) => ({
    id: 'event:' + index,
    name: event.name,
    address: event.address || event.venue || '',
    lat: event.lat, lng: event.lng,
    badge: event.category,
    mapQuery: [event.venue, event.address].filter(Boolean).join(' '),
    facts: [
      ['기간', dateLabel(event)],
      ['장소', event.venue],
      ['입장료', feeLabel(event)],
      ['주최', event.host],
      ['전화', event.phone],
    ],
    detail: () => openDetail(event),
  }));
}
function refreshEventMap() {
  if (!mapUi.mode || !mapUi.view) return;
  clearTimeout(mapUi.timer);
  mapUi.timer = setTimeout(() => {
    if (!mapUi.mode || !mapUi.view) return;
    mapUi.view.setItems(eventMapItems(mapUi.lastRows), { total: mapUi.lastRows.length });
  }, 180);
}
if (mapLib) {
  const bar = document.createElement('div');
  bar.className = 'mv-bar';
  $('results').before(bar);
  const host = document.createElement('div');
  host.className = 'mv-host';
  host.hidden = true;
  $('results').after(host);
  mapUi.view = mapLib.createView({
    host,
    mapLabel: '우리 동네 행사 지도',
    center: async () => {
      const points = await mapLib.loadCentroids('../place-centroids.json');
      return mapLib.centerFor(points, filters.region.value, filters.district.value);
    },
    emptyText: '조건에 맞는 행사의 위치를 찾지 못했어요.',
  });
  mapUi.toggle = mapLib.createToggle(bar, view => {
    mapUi.mode = view === 'map';
    $('results').hidden = mapUi.mode;
    host.hidden = !mapUi.mode;
    if (mapUi.mode) {
      $('more').hidden = true;
      mapUi.view.show();
      refreshEventMap();
    } else {
      mapUi.view.hide();
      render();
    }
  });
}

function resetResults() { limit = pageSize; render(); }
form.addEventListener('submit', event => { event.preventDefault(); resetResults(); });
filters.region.addEventListener('change', () => { fillDistricts(''); resetResults(); });
form.addEventListener('input', event => { if (event.target !== filters.region) resetResults(); });
form.addEventListener('reset', () => requestAnimationFrame(resetResults));
$('results-title').closest('section').querySelector('.schedule-filter').addEventListener('click', event => {
  const button = event.target.closest('[data-stage]');
  if (!button) return;
  stage = button.dataset.stage;
  $('results-title').textContent = stages[stage];
  document.querySelectorAll('[data-stage]').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
  resetResults();
});
$('more').addEventListener('click', () => { limit += pageSize; render(); });
$('detail').addEventListener('click', event => { if (event.target === $('detail')) $('detail').close(); });

try {
  const response = await fetch('./data/events.json');
  if (!response.ok) throw new Error('Missing data');
  const data = await response.json();
  events = data.events;
  filters.query.value = new URLSearchParams(location.search).get('query') || '';
  const regions = [...new Set(events.map(event=>event.region).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
  for (const region of regions) filters.region.add(new Option(region));
  if (new URLSearchParams(location.search).get('free') === '1') filters.cost.value = 'free';
  const params = new URLSearchParams(location.search);
  const initialProvince = params.get('province');
  if (initialProvince) {
    if (!regions.includes(initialProvince)) filters.region.add(new Option(initialProvince));
    filters.region.value = initialProvince;
  }
  fillDistricts(params.get('district') || '');

  render();
} catch {
  $('status').textContent = '행사 자료를 불러오지 못했습니다. 새로고침해 주세요.';
}
