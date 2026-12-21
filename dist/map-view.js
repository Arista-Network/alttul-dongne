/* 공공모아 — 앱 안 지도 보기 공용 스크립트.
   메인 앱(index.html)과 하위 앱(goodprice·public-facilities·local-events)이 함께 쓴다.
   · Leaflet 은 ../vendor/leaflet/leaflet.js 로컬 번들을 먼저 불러둔다(CSP script-src 'self').
   · 타일은 OpenStreetMap(https://*.tile.openstreetmap.org), 주소 지오코딩은 Nominatim(1req/sec).
   · 좌표가 없는 항목은 화면에 필요한 상위 N건만 순차 지오코딩하고 localStorage(gonggongmoa:geo:v1)에 캐시한다.
   이 파일은 인라인 스크립트·인라인 스타일을 만들지 않는다(CSP style-src-attr 'none' 유지). */
(function () {
  'use strict';
  if (window.GonggongmoaMap) return;

  const PIN_LIMIT = 80;          // 한 화면 지도에 찍는 최대 핀 수
  const GEOCODE_LIMIT = 60;      // 좌표가 없어 순차 지오코딩할 최대 건수
  const GEOCODE_GAP_MS = 1100;   // Nominatim 예의 간격(1req/sec 이하)
  const GEO_CACHE_KEY = 'gonggongmoa:geo:v1';
  const KOREA_CENTER = [36.35, 127.75];
  const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> 기여자';

  const FULL_TO_SHORT = {
    '서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구', '인천광역시': '인천',
    '광주광역시': '광주', '대전광역시': '대전', '울산광역시': '울산', '세종특별자치시': '세종',
    '경기도': '경기', '강원특별자치도': '강원', '강원도': '강원', '충청북도': '충북',
    '충청남도': '충남', '전북특별자치도': '전북', '전라북도': '전북', '전라남도': '전남',
    '경상북도': '경북', '경상남도': '경남', '제주특별자치도': '제주',
    '전남광주통합특별시': '전남광주통합특별시',
  };

  function provinceList(name) {
    let value = String(name || '').trim();
    if (!value) return [];
    if (FULL_TO_SHORT[value]) value = FULL_TO_SHORT[value];
    if (value === '전남광주통합특별시' || value === '전남광주' || value === '전남·광주') {
      return ['전남광주통합특별시', '광주', '전남'];
    }
    if (value === '강원특별자치도') return ['강원'];
    return [value];
  }

  /* ── 좌표 캐시 & 순차 지오코딩 ──────────────────────────────────────── */
  let geoCache = null;
  function getGeoCache() {
    if (geoCache) return geoCache;
    geoCache = {};
    try {
      const raw = JSON.parse(localStorage.getItem(GEO_CACHE_KEY) || '{}');
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) geoCache = raw;
    } catch (error) {}
    return geoCache;
  }
  function persistGeoCache() {
    const cache = getGeoCache();
    const keys = Object.keys(cache);
    if (keys.length > 2200) {
      for (const key of keys.slice(0, keys.length - 1600)) delete cache[key];
    }
    try { localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache)); } catch (error) {}
  }
  function normalizeAddress(address) {
    return String(address || '')
      .replace(/\([^()]*\)/g, ' ')
      .replace(/,/g, ' ')
      .replace(/(?:지하\s*)?\d+층|\d+호|\d+동/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  // '경기도 군포시 산본천로 62 3층 하이클래스짐 산본점' 처럼 도로명 뒤에 건물명·상호가 붙으면
  // Nominatim 이 못 찾는 경우가 많아, 도로명+번호까지만 잘라 먼저 묻는다.
  function compactRoadAddress(normalized) {
    const tokens = normalized.split(' ').filter(Boolean);
    for (let index = 2; index < tokens.length - 1; index++) {
      if (/(?:로|길)\d*(?:번길)?$/.test(tokens[index]) && /^\d/.test(tokens[index + 1])) {
        return tokens.slice(0, index + 2).join(' ');
      }
    }
    return normalized;
  }
  function addressQueries(address) {
    const normalized = normalizeAddress(address);
    if (!normalized) return [];
    const compact = compactRoadAddress(normalized);
    return compact && compact !== normalized ? [compact, normalized] : [normalized];
  }

  let geoGate = Promise.resolve();
  let lastGeoCall = 0;

  // 주소 → {lat, lng} | null. 캐시에 있으면 즉시, 없으면 1.1초 간격으로 Nominatim 에 묻는다.
  function geocode(address) {
    const key = normalizeAddress(address);
    if (!key) return Promise.resolve(null);
    const cache = getGeoCache();
    if (Object.prototype.hasOwnProperty.call(cache, key)) {
      const value = cache[key];
      if (Array.isArray(value) && value.length === 2) return Promise.resolve({ lat: Number(value[0]), lng: Number(value[1]) });
      return Promise.resolve(null);
    }
    const queries = addressQueries(address);
    const run = () => new Promise(resolve => {
      const attempt = index => {
        if (index >= queries.length) { resolve(null); return; }
        const wait = Math.max(0, GEOCODE_GAP_MS - (Date.now() - lastGeoCall));
        setTimeout(async () => {
          lastGeoCall = Date.now();
          try {
            const query = new URLSearchParams({
              q: queries[index], format: 'jsonv2', limit: '1', countrycodes: 'kr', 'accept-language': 'ko',
            });
            const response = await fetch('https://nominatim.openstreetmap.org/search?' + query, {
              headers: { Accept: 'application/json' },
            });
            if (!response.ok) throw new Error('nominatim ' + response.status);
            const data = await response.json();
            const first = Array.isArray(data) ? data[0] : null;
            const lat = first ? Number(first.lat) : NaN;
            const lng = first ? Number(first.lon) : NaN;
            if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= 32.5 && lat <= 39.5 && lng >= 124 && lng <= 132.5) {
              cache[key] = [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
              persistGeoCache();
              resolve({ lat: cache[key][0], lng: cache[key][1] });
            } else if (index + 1 < queries.length) {
              attempt(index + 1);
            } else {
              cache[key] = null;
              persistGeoCache();
              resolve(null);
            }
          } catch (error) {
            // 네트워크 오류는 캐시에 남기지 않는다(다음에 다시 시도).
            resolve(null);
          }
        }, wait);
      };
      attempt(0);
    });
    const next = geoGate.then(run, run);
    geoGate = next.then(() => undefined, () => undefined);
    return next;
  }

  /* ── 지역 중심점(place-centroids.json) ─────────────────────────────── */
  const centroidCache = new Map();
  function loadCentroids(url) {
    const target = url || 'place-centroids.json';
    if (centroidCache.has(target)) return centroidCache.get(target);
    const promise = fetch(target)
      .then(response => response.ok ? response.json() : null)
      .then(data => Array.isArray(data && data.points) ? data.points.filter(point => Array.isArray(point) && point.length >= 4) : [])
      .catch(() => []);
    centroidCache.set(target, promise);
    return promise;
  }
  function centerFor(points, province, district) {
    if (!Array.isArray(points) || !points.length) return null;
    const wantedProvinces = provinceList(province);
    let wantedDistrict = String(district || '').trim();
    if (wantedDistrict.startsWith('r:')) {
      const parts = wantedDistrict.slice(2).trim().split(/\s+/);
      if (!wantedProvinces.length && parts.length) wantedProvinces.push(...provinceList(parts[0]));
      wantedDistrict = parts.slice(1).join(' ') || parts[0] || '';
    }
    // 시·도도 시·군·구도 고르지 않았으면 중심을 정하지 않는다(전국 고르게 샘플링).
    if (!wantedProvinces.length && !wantedDistrict) return null;
    let match = points.filter(point =>
      (!wantedProvinces.length || wantedProvinces.includes(point[0])) &&
      (!wantedDistrict || point[1] === wantedDistrict));
    if (!match.length && wantedDistrict) {
      match = points.filter(point =>
        (!wantedProvinces.length || wantedProvinces.includes(point[0])) &&
        String(point[1]).startsWith(wantedDistrict.replace(/[시군구]$/, '')));
    }
    if (!match.length && wantedProvinces.length && !wantedDistrict) {
      match = points.filter(point => wantedProvinces.includes(point[0]));
    }
    if (!match.length) return null;
    let lat = 0, lng = 0;
    for (const point of match) { lat += Number(point[2]); lng += Number(point[3]); }
    return [lat / match.length, lng / match.length];
  }

  /* ── 공용 헬퍼 ───────────────────────────────────────────────────── */
  function strideSample(list, limit) {
    if (list.length <= limit) return list.slice();
    const picked = [];
    for (let index = 0; index < limit; index++) {
      picked.push(list[Math.floor(index * list.length / limit)]);
    }
    return picked;
  }
  function validPoint(lat, lng) {
    return Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) &&
      Number(lat) >= 32.5 && Number(lat) <= 39.5 && Number(lng) >= 124 && Number(lng) <= 132.5;
  }
  function pinSvg(color) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="38" viewBox="0 0 30 38" aria-hidden="true" focusable="false">' +
      '<path d="M15 1.5c-6.9 0-12.5 5.5-12.5 12.4 0 9.3 11.2 21 12 21.8.3.3.7.3 1 0 .8-.8 12-12.5 12-21.8C27.5 7 21.9 1.5 15 1.5Z" fill="' + color + '" stroke="#ffffff" stroke-width="2"/>' +
      '<circle cx="15" cy="13.8" r="4.6" fill="#ffffff"/></svg>';
  }
  function pinIcon(selected) {
    return L.divIcon({
      className: 'mv-pin' + (selected ? ' is-selected' : ''),
      html: pinSvg(selected ? '#1e3a8a' : '#1d4ed8'),
      iconSize: [30, 38], iconAnchor: [15, 37], popupAnchor: [0, -34],
    });
  }
  function meIcon() {
    return L.divIcon({ className: 'mv-me', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] });
  }

  /* ── 목록 / 🗺️ 지도 전환 토글 ──────────────────────────────────────── */
  function createToggle(parent, onChange, options) {
    const wrap = document.createElement('div');
    wrap.className = 'mv-toggle';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', (options && options.label) || '보기 방식');
    const buttons = {};
    // 기본은 목록 먼저·목록 기본. 주변 탭처럼 지도를 먼저 보여 줄 때는
    // options.order = ['map', 'list'], options.initial = 'map' 으로 쓴다.
    const order = options && Array.isArray(options.order) ? options.order : ['list', 'map'];
    const labels = { list: '목록', map: '🗺️ 지도' };
    const api = { el: wrap, view: options && options.initial === 'map' ? 'map' : 'list' };
    function paint() {
      for (const key of Object.keys(buttons)) buttons[key].setAttribute('aria-pressed', String(key === api.view));
      wrap.classList.toggle('is-map', api.view === 'map');
    }
    for (const view of order) {
      if (!labels[view]) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.view = view;
      button.textContent = labels[view];
      button.onclick = () => api.set(view);
      buttons[view] = button;
      wrap.append(button);
    }
    api.set = function (view) {
      const next = view === 'map' ? 'map' : 'list';
      if (next === api.view) return;
      api.view = next;
      paint();
      if (onChange) onChange(next, api);
    };
    paint();
    if (parent) parent.append(wrap);
    return api;
  }

  /* ── 지도 뷰 컨트롤러 ─────────────────────────────────────────────── */
  function createView(options) {
    const settings = options || {};
    const host = settings.host;
    const wrap = document.createElement('div');
    wrap.className = 'mv-wrap';
    const toolbar = document.createElement('div');
    toolbar.className = 'mv-toolbar';
    const locate = document.createElement('button');
    locate.type = 'button';
    locate.className = 'mv-locate';
    locate.textContent = '📍 내 위치';
    const status = document.createElement('p');
    status.className = 'mv-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    toolbar.append(locate, status);
    const mapEl = document.createElement('div');
    mapEl.className = 'mv-map';
    mapEl.setAttribute('role', 'application');
    mapEl.setAttribute('aria-label', settings.mapLabel || '지도');
    const card = document.createElement('article');
    card.className = 'mv-card';
    card.hidden = true;
    wrap.append(toolbar, mapEl, card);
    host.append(wrap);

    const state = {
      map: null, layer: null, markers: new Map(), selected: null, meMarker: null,
      generation: 0, queue: [], queueTotal: 0, queueDone: 0, failedGeo: 0,
      matchedTotal: 0, immediateShown: 0, fitted: false, notice: '', noticeTimer: 0,
      shown: !host.hidden, ready: false,
    };

    function syncNight() {
      wrap.classList.toggle('is-night', document.documentElement.getAttribute('data-night') === '1');
    }
    syncNight();
    try {
      new MutationObserver(syncNight).observe(document.documentElement, { attributes: true, attributeFilter: ['data-night'] });
    } catch (error) {}

    function ensureMap() {
      if (state.map) return state.map;
      if (!window.L) { status.textContent = '지도를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.'; return null; }
      const map = L.map(mapEl, { center: KOREA_CENTER, zoom: 7, minZoom: 5, maxZoom: 19, scrollWheelZoom: false, attributionControl: true });
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
      state.map = map;
      state.layer = L.layerGroup().addTo(map);
      state.ready = true;
      return map;
    }

    function updateStatus() {
      if (state.notice) { status.textContent = state.notice; return; }
      const parts = [];
      const shown = state.markers.size;
      const pending = state.queueTotal > state.queueDone;
      if (shown) parts.push('지도에 ' + shown + '곳');
      if (pending) parts.push('주소로 위치 찾는 중 ' + state.queueDone + '/' + state.queueTotal);
      if (state.failedGeo && !pending) parts.push('위치를 찾지 못한 곳 ' + state.failedGeo + '곳');
      if (state.matchedTotal > PIN_LIMIT && !pending) parts.push('전체 ' + state.matchedTotal.toLocaleString('ko-KR') + '곳 중 ' + PIN_LIMIT + '곳 표시');
      if (!parts.length) parts.push(settings.emptyText || '표시할 장소가 없어요.');
      status.textContent = parts.join(' · ');
    }
    function setNotice(message, holdMs) {
      state.notice = message || '';
      clearTimeout(state.noticeTimer);
      updateStatus();
      if (message && holdMs !== 0) {
        state.noticeTimer = setTimeout(() => { state.notice = ''; updateStatus(); }, holdMs || 4200);
      }
    }

    async function resolveCenter() {
      try {
        if (typeof settings.center === 'function') {
          const value = await settings.center();
          if (Array.isArray(value) && validPoint(value[0], value[1])) return [Number(value[0]), Number(value[1])];
        } else if (Array.isArray(settings.center) && validPoint(settings.center[0], settings.center[1])) {
          return [Number(settings.center[0]), Number(settings.center[1])];
        }
      } catch (error) {}
      return null;
    }

    function clearSelection() {
      if (state.selected && state.markers.has(state.selected)) {
        state.markers.get(state.selected).setIcon(pinIcon(false));
      }
      state.selected = null;
      card.hidden = true;
    }

    function selectItem(item) {
      if (!item || !validPoint(item.lat, item.lng)) return;
      if (state.selected && state.selected !== item.id && state.markers.has(state.selected)) {
        state.markers.get(state.selected).setIcon(pinIcon(false));
      }
      state.selected = item.id;
      const marker = state.markers.get(item.id);
      if (marker) {
        marker.setIcon(pinIcon(true));
        marker.setZIndexOffset(600);
        if (state.map) state.map.panTo(marker.getLatLng());
      }
      renderCard(item);
    }

    function renderCard(item) {
      card.replaceChildren();
      const head = document.createElement('div');
      head.className = 'mv-card-head';
      const titleBox = document.createElement('div');
      titleBox.className = 'mv-card-titlebox';
      if (item.badge) {
        const badge = document.createElement('span');
        badge.className = 'mv-card-badge';
        badge.textContent = item.badge;
        titleBox.append(badge);
      }
      const title = document.createElement('h3');
      title.className = 'mv-card-title';
      title.textContent = item.name || '이름 없음';
      titleBox.append(title);
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'mv-card-close';
      close.setAttribute('aria-label', '미리보기 닫기');
      close.textContent = '×';
      close.onclick = clearSelection;
      head.append(titleBox, close);
      card.append(head);
      if (item.address) {
        const address = document.createElement('p');
        address.className = 'mv-card-address';
        address.textContent = item.address;
        card.append(address);
      }
      const facts = (item.facts || []).filter(pair => pair && pair[1] !== undefined && pair[1] !== null && String(pair[1]).trim() !== '');
      if (facts.length) {
        const list = document.createElement('dl');
        list.className = 'mv-card-facts';
        for (const [label, value] of facts) {
          const group = document.createElement('div');
          group.className = 'mv-card-fact';
          const dt = document.createElement('dt');
          dt.textContent = label;
          const dd = document.createElement('dd');
          dd.textContent = String(value);
          group.append(dt, dd);
          list.append(group);
        }
        card.append(list);
      }
      const actions = document.createElement('div');
      actions.className = 'mv-card-actions';
      if (typeof item.detail === 'function') {
        const detail = document.createElement('button');
        detail.type = 'button';
        detail.className = 'mv-detail';
        detail.textContent = settings.detailLabel || '상세보기';
        detail.onclick = () => { try { item.detail(item); } catch (error) {} };
        actions.append(detail);
      }
      const query = item.mapQuery || [item.name, item.address].filter(Boolean).join(' ');
      if (query) {
        for (const [label, url] of [
          ['카카오맵 ↗', 'https://map.kakao.com/link/search/' + encodeURIComponent(query)],
          ['네이버지도 ↗', 'https://map.naver.com/p/search/' + encodeURIComponent(query)],
        ]) {
          const anchor = document.createElement('a');
          anchor.textContent = label;
          anchor.href = url;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          actions.append(anchor);
        }
      }
      card.append(actions);
      card.hidden = false;
      try { card.scrollIntoView({ block: 'nearest' }); } catch (error) {}
    }

    function addMarker(item) {
      if (!state.map || !state.layer) return null;
      if (state.markers.has(item.id)) return state.markers.get(item.id);
      const marker = L.marker([Number(item.lat), Number(item.lng)], {
        icon: pinIcon(false), title: item.name || '', alt: item.name || '', keyboard: true,
      });
      marker.on('click', () => selectItem(item));
      marker.addTo(state.layer);
      state.markers.set(item.id, marker);
      return marker;
    }

    function fitToMarkers(maxZoom) {
      if (!state.map || !state.markers.size) return;
      const points = [];
      for (const marker of state.markers.values()) points.push(marker.getLatLng());
      if (points.length === 1) {
        state.map.setView(points[0], maxZoom || 15);
      } else {
        state.map.fitBounds(L.latLngBounds(points), { padding: [26, 26], maxZoom: maxZoom || 15 });
      }
      state.fitted = true;
    }

    function cancelQueue() {
      state.generation++;
      state.queue = [];
      state.queueTotal = 0;
      state.queueDone = 0;
    }

    async function setItems(items, meta) {
      const list = Array.isArray(items) ? items.filter(Boolean) : [];
      state.matchedTotal = (meta && Number(meta.total)) || list.length;
      const generation = ++state.generation;
      state.queue = [];
      state.queueTotal = 0;
      state.queueDone = 0;
      state.failedGeo = 0;
      state.fitted = false;
      state.notice = '';
      clearTimeout(state.noticeTimer);
      clearSelection();
      if (state.layer) state.layer.clearLayers();
      state.markers.clear();
      if (!state.ready) ensureMap();
      if (!state.map) { updateStatus(); return; }

      const center = await resolveCenter();
      if (generation !== state.generation) return;

      let withCoords = [];
      const without = [];
      for (const item of list) {
        if (validPoint(item.lat, item.lng)) {
          withCoords.push({ ...item, lat: Number(item.lat), lng: Number(item.lng) });
        } else if (item.address) {
          without.push(item);
        }
      }
      if (withCoords.length > PIN_LIMIT) {
        if (center) {
          const distance = item => {
            const dLat = (item.lat - center[0]) * 111;
            const dLng = (item.lng - center[1]) * 111 * Math.cos(center[0] * Math.PI / 180);
            return dLat * dLat + dLng * dLng;
          };
          withCoords = withCoords.slice().sort((a, b) => distance(a) - distance(b));
        } else {
          withCoords = strideSample(withCoords, PIN_LIMIT);
        }
      }
      const immediate = withCoords.slice(0, PIN_LIMIT);
      for (const item of immediate) addMarker(item);

      const geoBudget = Math.max(0, Math.min(GEOCODE_LIMIT, PIN_LIMIT - immediate.length));
      let geoItems = [];
      if (geoBudget > 0 && without.length) {
        if (without.length <= geoBudget) geoItems = without.slice();
        else if (center) geoItems = without.slice(0, geoBudget);
        else geoItems = strideSample(without, geoBudget);
      }
      state.queue = geoItems.map((item, index) => ({ ...item, id: item.id || ('geo:' + index) }));
      state.queueTotal = state.queue.length;

      if (immediate.length) fitToMarkers();
      else if (center) state.map.setView(center, 13);
      else state.map.setView(KOREA_CENTER, 7);
      updateStatus();

      // 좌표가 없는 항목은 한 건씩 순차 지오코딩한다(중간에 필터가 바뀌면 generation 으로 중단).
      while (state.queue.length) {
        if (generation !== state.generation) return;
        const item = state.queue.shift();
        const point = await geocode(item.address);
        if (generation !== state.generation) return;
        state.queueDone++;
        if (point) {
          const placed = { ...item, lat: point.lat, lng: point.lng };
          addMarker(placed);
          if (!state.fitted) fitToMarkers();
        } else {
          state.failedGeo++;
        }
        updateStatus();
      }
    }

    function placeMe(lat, lng) {
      if (!state.map) return;
      if (state.meMarker) state.meMarker.remove();
      state.meMarker = L.marker([lat, lng], { icon: meIcon(), title: '내 위치', alt: '내 위치', zIndexOffset: 900, interactive: false }).addTo(state.map);
      state.map.setView([lat, lng], 15);
    }

    async function handleLocate() {
      if (locate.disabled) return;
      if (!navigator.geolocation) {
        await fallbackLocate('이 브라우저에서는 내 위치를 쓸 수 없어요');
        return;
      }
      locate.disabled = true;
      locate.textContent = '📍 위치 확인 중…';
      navigator.geolocation.getCurrentPosition(position => {
        locate.disabled = false;
        locate.textContent = '📍 내 위치';
        placeMe(position.coords.latitude, position.coords.longitude);
        setNotice('', 0);
        if (typeof settings.onLocate === 'function') {
          try { settings.onLocate(position.coords.latitude, position.coords.longitude); } catch (error) {}
        }
      }, async () => {
        locate.disabled = false;
        locate.textContent = '📍 내 위치';
        await fallbackLocate('위치 권한이 없어 선택한 지역 중심을 보여 드려요');
      }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 120000 });
    }
    async function fallbackLocate(message) {
      const center = await resolveCenter();
      if (center && state.map) state.map.setView(center, 13);
      setNotice(message);
      if (settings.toast) settings.toast(message);
    }
    locate.onclick = handleLocate;

    function show() {
      state.shown = true;
      host.hidden = false;
      const map = ensureMap();
      if (!map) return;
      requestAnimationFrame(() => {
        try { map.invalidateSize(); } catch (error) {}
        if (!state.fitted && state.markers.size) fitToMarkers();
      });
    }
    function hide() {
      state.shown = false;
      host.hidden = true;
      cancelQueue();
    }

    return {
      el: wrap, host,
      show, hide, locate: handleLocate, setItems,
      resize() { if (state.map) { try { state.map.invalidateSize(); } catch (error) {} } },
      isShown() { return state.shown; },
      get map() { return state.map; },
    };
  }

  window.GonggongmoaMap = {
    PIN_LIMIT, GEOCODE_LIMIT,
    createToggle, createView,
    geocode, loadCentroids, centerFor, normalizeAddress,
  };
})();
