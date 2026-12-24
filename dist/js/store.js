/* 동네콕 V4 — 저장소 호환 계층 (기존 gonggongmoa:* 키 보존 + dongnekok:v4:* 신규 키) */
(function () {
  var NK = window.NK;
  var K = NK.KEYS = {
    regions: 'gonggongmoa:regions', district: 'gonggongmoa:district', place: 'gonggongmoa:place',
    favorites: 'gonggongmoa:favorites', keywords: 'gonggongmoa:interest-keywords', seen: 'gonggongmoa:seen-benefits',
    conditions: 'gonggongmoa:support-conditions', night: 'gonggongmoa:night',
    home: 'dongnekok:v4:home', map: 'dongnekok:v4:map', news: 'dongnekok:v4:news', font: 'dongnekok:v4:font',
    recent: 'dongnekok:v4:recent', vibrate: 'dongnekok:v4:vibrate', started: 'dongnekok:v4:started', filter: 'dongnekok:v4:filter'
  };
  var PROVINCES = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
  var FULL = { '서울': '서울특별시', '부산': '부산광역시', '대구': '대구광역시', '인천': '인천광역시', '광주': '광주광역시', '대전': '대전광역시', '울산': '울산광역시', '세종': '세종특별자치시', '경기': '경기도', '강원': '강원특별자치도', '충북': '충청북도', '충남': '충청남도', '전북': '전북특별자치도', '전남': '전라남도', '경북': '경상북도', '경남': '경상남도', '제주': '제주특별자치도' };
  var ALIASES = {
    '서울': ['서울', '서울특별시'], '부산': ['부산', '부산광역시'], '대구': ['대구', '대구광역시'], '인천': ['인천', '인천광역시'],
    '광주': ['광주', '광주광역시', '전남광주통합특별시'], '대전': ['대전', '대전광역시'], '울산': ['울산', '울산광역시'], '세종': ['세종', '세종특별자치시'],
    '경기': ['경기', '경기도'], '강원': ['강원', '강원도', '강원특별자치도'], '충북': ['충북', '충청북도'], '충남': ['충남', '충청남도'],
    '전북': ['전북', '전라북도', '전북특별자치도'], '전남': ['전남', '전라남도', '전남광주통합특별시'], '경북': ['경북', '경상북도'], '경남': ['경남', '경상남도'], '제주': ['제주', '제주특별자치도']
  };

  function readJSON(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw === null ? fallback : JSON.parse(raw); } catch (e) { return fallback; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  /* ── 지역 ── */
  var regionStore = readJSON(K.regions, null);
  if (!regionStore || typeof regionStore !== 'object') regionStore = {};
  if (typeof regionStore.shared !== 'string') {
    var inherited = ['shops', 'spaces', 'events', 'support', 'home'].map(function (k) { return regionStore[k]; }).filter(Boolean)[0] || '';
    var legacy = '';
    try { legacy = localStorage.getItem('neighborhood:region') || ''; } catch (e) {}
    regionStore.shared = inherited || legacy;
  }
  var district = '';
  try { district = localStorage.getItem(K.district) || ''; } catch (e) {}
  var myPlace = readJSON(K.place, null);
  if (window.gonggongmoaColdStart && regionStore.source === 'gps') {
    regionStore.shared = ''; regionStore.source = ''; district = '';
    persistRegions();
    try { localStorage.removeItem(K.district); } catch (e) {}
    myPlace = null;
  }
  function persistRegions() {
    ['home', 'events', 'shops', 'spaces', 'support'].forEach(function (k) { regionStore[k] = regionStore.shared; });
    writeJSON(K.regions, regionStore);
  }
  var store = NK.store = {
    K: K, PROVINCES: PROVINCES,
    get region() { return regionStore.shared || ''; },
    get regionSource() { return regionStore.source || ''; },
    get district() { return district || ''; },
    fullName: function (p) { return FULL[p] || p || ''; },
    aliases: function (p) { return ALIASES[p] || [p]; },
    setRegion: function (province, dist, source) {
      regionStore.shared = province || '';
      regionStore.source = province ? (source || 'manual') : '';
      persistRegions();
      district = dist || '';
      try { if (district) localStorage.setItem(K.district, district); else localStorage.removeItem(K.district); } catch (e) {}
      NK.ui && NK.ui.syncHeader && NK.ui.syncHeader();
    },
    regionLabel: function () {
      if (district) return district;
      if (regionStore.shared) return NK.store.fullName(regionStore.shared);
      return '전국';
    },
    scopeLabel: function () {
      if (myPlace && myPlace.lat) return '내 위치 주변';
      if (district) return district + ' 기준';
      if (regionStore.shared) return NK.store.fullName(regionStore.shared) + ' 기준';
      return '전국 기준';
    },
    /* 내 위치(메모리 + 기존 키). 좌표는 기록에 남기지 않는다는 계약에 따라 콜드 스타트 시 지운다. */
    get place() { return myPlace; },
    setPlace: function (place) { myPlace = place || null; try { if (myPlace) localStorage.setItem(K.place, JSON.stringify(myPlace)); else localStorage.removeItem(K.place); } catch (e) {} },
    clearPlace: function () { myPlace = null; try { localStorage.removeItem(K.place); } catch (e) {} },
    isFirstRun: function () { return !regionStore.shared && !district; },
    wasStarted: function () { try { return localStorage.getItem(K.started) === '1'; } catch (e) { return false; } },
    markStarted: function () { try { localStorage.setItem(K.started, '1'); } catch (e) {} },

    /* ── 관심(즐겨찾기) — gonggongmoa:favorites 호환 ── */
    readFavorites: function () {
      var raw = readJSON(K.favorites, []);
      if (!Array.isArray(raw)) return [];
      return raw.map(function (item) {
        if (typeof item === 'string') return { id: item, kind: 'gov24', name: '', hash: '', modified: '', addedAt: '' };
        return item;
      }).filter(function (item) { return item && typeof item.id === 'string'; });
    },
    writeFavorites: function (list) { writeJSON(K.favorites, list); },
    savedKind: function (entry) {
      var k = entry.kind || '';
      if (k === 'event') return 'event';
      if (k === 'support' || k === 'gov24') return 'support';
      return 'place';
    },
    favKey: function (entry) {
      if (!entry) return '';
      if (entry.source && entry.source !== 'gov24' && entry.kind !== 'gov24') return entry.source + ':' + entry.id;
      return entry.id;
    },
    isSaved: function (entry) {
      var key = store.favKey(entry);
      return store.readFavorites().some(function (f) { return store.favKey(f) === key; });
    },
    findFavorite: function (key) { return store.readFavorites().filter(function (f) { return store.favKey(f) === key; })[0] || null; },
    toggleFavorite: function (entry) {
      var list = store.readFavorites();
      var key = store.favKey(entry);
      var idx = -1;
      for (var i = 0; i < list.length; i++) if (store.favKey(list[i]) === key) { idx = i; break; }
      if (idx > -1) { list.splice(idx, 1); store.writeFavorites(list); return false; }
      var copy = {};
      for (var k in entry) copy[k] = entry[k];
      copy.addedAt = new Date().toISOString();
      copy.createdAt = copy.addedAt;
      list.push(copy);
      store.writeFavorites(list);
      return true;
    },
    removeFavorite: function (key) {
      var list = store.readFavorites().filter(function (f) { return store.favKey(f) !== key; });
      store.writeFavorites(list);
    },

    /* ── 홈 6개 카테고리 / 지도 접기 (서로 다른 키) ── */
    readHome: function () {
      var raw = readJSON(K.home, null);
      var opts = ['parking', 'toilets', 'facilities', 'shops', 'events', 'support', 'rental', 'free'];
      var list = raw && Array.isArray(raw.categories) ? raw.categories.filter(function (c) { return opts.indexOf(c) > -1; }) : [];
      if (list.length !== 6) list = ['parking', 'toilets', 'facilities', 'shops', 'events', 'support'];
      return { categories: list, updatedAt: (raw && raw.updatedAt) || '' };
    },
    saveHome: function (categories) { writeJSON(K.home, { categories: categories, updatedAt: new Date().toISOString() }); },
    readMapExpanded: function () { var raw = readJSON(K.map, null); return !raw || raw.expanded !== false; },
    saveMapExpanded: function (expanded) { writeJSON(K.map, { expanded: Boolean(expanded) }); },

    /* ── 관심 소식 설정 ── */
    NEWS_TOPICS: ['events', 'support', 'shops', 'facilities', 'parking'],
    readNews: function () {
      var raw = readJSON(K.news, null);
      if (!raw || typeof raw !== 'object') return { configured: false, topics: ['events', 'support', 'shops'], order: ['events', 'support', 'shops'], show: true };
      var topics = Array.isArray(raw.topics) ? raw.topics.filter(function (t) { return store.NEWS_TOPICS.indexOf(t) > -1; }) : [];
      var order = Array.isArray(raw.order) ? raw.order.filter(function (t) { return store.NEWS_TOPICS.indexOf(t) > -1; }) : [];
      store.NEWS_TOPICS.forEach(function (t) { if (topics.indexOf(t) > -1 && order.indexOf(t) < 0) order.push(t); });
      return { configured: true, topics: topics, order: order, show: raw.show !== false };
    },
    saveNews: function (prefs) {
      var unique = [];
      store.NEWS_TOPICS.forEach(function (t) { if (prefs.order.indexOf(t) > -1) unique.push(t); });
      writeJSON(K.news, { topics: prefs.topics.slice(), order: unique, show: Boolean(prefs.show) });
    },

    /* ── 글자 크기 ── */
    readFont: function () { try { var f = localStorage.getItem(K.font); return ['normal', 'large', 'huge'].indexOf(f) > -1 ? f : 'normal'; } catch (e) { return 'normal'; } },
    saveFont: function (f) { try { localStorage.setItem(K.font, f); } catch (e) {} applyFont(f); },

    /* ── 테마 (gonggongmoa:night 호환) ── */
    readThemeMode: function () { try { var v = localStorage.getItem(K.night); return v === null ? 'system' : (v === '1' ? 'dark' : 'light'); } catch (e) { return 'system'; } },
    saveThemeMode: function (mode) {
      try { if (mode === 'system') localStorage.removeItem(K.night); else localStorage.setItem(K.night, mode === 'dark' ? '1' : '0'); } catch (e) {}
      applyTheme();
    },
    isNight: function () { return document.documentElement.getAttribute('data-night') === '1'; },
    applyTheme: applyTheme,

    /* ── 최근 검색·진동 ── */
    readRecent: function () { var raw = readJSON(K.recent, []); return Array.isArray(raw) ? raw.filter(function (s) { return typeof s === 'string'; }).slice(0, 8) : []; },
    addRecent: function (q) { q = String(q || '').trim(); if (!q) return; var list = store.readRecent().filter(function (s) { return s !== q; }); list.unshift(q); writeJSON(K.recent, list.slice(0, 8)); },
    clearRecent: function () { writeJSON(K.recent, []); },
    readVibrate: function () { try { return localStorage.getItem(K.vibrate) !== '0'; } catch (e) { return true; } },
    saveVibrate: function (on) { try { localStorage.setItem(K.vibrate, on ? '1' : '0'); } catch (e) {} },
    vibrate: function (ms) { if (!store.readVibrate()) return; try { if (navigator.vibrate) navigator.vibrate(ms || 10); } catch (e) {} },

    /* ── 나의 상황 (gonggongmoa:support-conditions 호환) ── */
    readSituation: function () {
      var raw = readJSON(K.conditions, {});
      var v4 = raw && raw.v4 && typeof raw.v4 === 'object' ? raw.v4 : {};
      var tags = raw && Array.isArray(raw.tags) ? raw.tags : [];
      return { youth: Boolean(v4.youth), single: Boolean(v4.single) || tags.indexOf('single') > -1, senior: Boolean(v4.senior), biz: Boolean(v4.biz) || tags.indexOf('smallbiz') > -1 };
    },
    saveSituation: function (s) {
      var raw = readJSON(K.conditions, {});
      if (!raw || typeof raw !== 'object') raw = {};
      var tags = Array.isArray(raw.tags) ? raw.tags.filter(function (t) { return t !== 'single' && t !== 'smallbiz'; }) : [];
      if (s.single) tags.push('single');
      if (s.biz) tags.push('smallbiz');
      raw.age = raw.age === undefined ? null : raw.age;
      raw.band = raw.band === undefined ? null : raw.band;
      raw.tags = tags;
      raw.v4 = { youth: Boolean(s.youth), single: Boolean(s.single), senior: Boolean(s.senior), biz: Boolean(s.biz) };
      writeJSON(K.conditions, raw);
    },
    /* 주변 필터 임시값 */
    readFilter: function () {
      var raw = readJSON(K.filter, null);
      return raw && typeof raw === 'object' ? raw : { freeOnly: false, openOnly: false, sort: 'distance' };
    },
    saveFilter: function (f) { writeJSON(K.filter, f); },
    /* 기존 키 읽기 호환(변형하지 않음) */
    readLegacySeen: function () { return readJSON(K.seen, null); },
    readLegacyKeywords: function () { return readJSON(K.keywords, []); }
  };

  function applyFont(f) {
    var root = document.documentElement;
    root.removeAttribute('data-font');
    if (f === 'large' || f === 'huge') root.setAttribute('data-font', f);
  }
  function applyTheme() {
    var mode = store.readThemeMode();
    var dark = mode === 'dark';
    if (mode === 'system') {
      dark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
    if (dark) document.documentElement.setAttribute('data-night', '1');
    else document.documentElement.removeAttribute('data-night');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#141923' : '#ffffff');
  }
  applyFont(store.readFont());
  store.applyTheme();
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').addEventListener) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
      if (store.readThemeMode() === 'system') store.applyTheme();
    });
  }
})();
