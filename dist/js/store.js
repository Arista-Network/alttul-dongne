/* 동네콕 V4 — 저장소 호환 계층 (기존 gonggongmoa:* 키 보존 + dongnekok:v4:* 신규 키) */
(function () {
  var NK = window.NK;
  var K = NK.KEYS = {
    regions: 'gonggongmoa:regions', district: 'gonggongmoa:district', place: 'gonggongmoa:place',
    favorites: 'gonggongmoa:favorites', keywords: 'gonggongmoa:interest-keywords', seen: 'gonggongmoa:seen-benefits',
    conditions: 'gonggongmoa:support-conditions', night: 'gonggongmoa:night',
    home: 'dongnekok:v4:home', map: 'dongnekok:v4:map', news: 'dongnekok:v4:news', font: 'dongnekok:v4:font',
    recent: 'dongnekok:v4:recent', vibrate: 'dongnekok:v4:vibrate', started: 'dongnekok:v4:started', filter: 'dongnekok:v4:filter',
    compare: 'dongnekok:v4:compare', compareV5: 'dongnekok:v5:compare', seenRev: 'dongnekok:v4:seen-benefit-rev'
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
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { return false; }
    if (key === K.favorites || key === K.keywords || key === K.conditions || key === K.seen || key === K.regions || key === K.district) scheduleBridgeSync();
    return true;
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
  /* V6.0: 콜드 스타트에는 정밀 좌표(place)만 지우고, 위치로 찾았던 '지역명'은 남긴다.
     (예전에는 gps 지역까지 비워 매번 #start 로 되돌아갔다) */
  if (window.gonggongmoaColdStart && regionStore.source === 'gps') {
    myPlace = null;
    try { localStorage.removeItem(K.place); } catch (e) {}
  }
  function persistRegions() {
    ['home', 'events', 'shops', 'spaces', 'support'].forEach(function (k) { regionStore[k] = regionStore.shared; });
    writeJSON(K.regions, regionStore);
  }
  var store = NK.store = {
    K: K, PROVINCES: PROVINCES,
    /* v6.2: '전국' 선택은 regionStore.shared='전국' 으로 기억하고, 데이터 조회에는 province '' (제한 없음)으로 넘긴다.
       → isFirstRun() 은 false 로 유지(지역을 고른 상태)되면서 모든 자료가 전국 범위로 보인다. */
    get region() { return regionStore.shared === '전국' ? '' : (regionStore.shared || ''); },
    get regionSource() { return regionStore.source || ''; },
    get isNationwide() { return regionStore.shared === '전국'; },
    get district() { return district || ''; },
    fullName: function (p) { return FULL[p] || p || ''; },
    aliases: function (p) { return ALIASES[p] || [p]; },
    setRegion: function (province, dist, source) {
      regionStore.shared = province || '';
      regionStore.source = province ? (source || 'manual') : '';
      persistRegions();
      district = dist || '';
      try { if (district) localStorage.setItem(K.district, district); else localStorage.removeItem(K.district); } catch (e) {}
      scheduleBridgeSync();
      NK.ui && NK.ui.syncHeader && NK.ui.syncHeader();
    },
    regionLabel: function () {
      if (district) return district;
      if (regionStore.shared === '전국') return '전국';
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

    /* ── 관심 소식 설정 (V5: 6주제 — 행사·강좌 분리 유지 + 착한가격·주차장 복원) ──
       기존 dongnekok:v4:news 키는 그대로 읽는다. 신규 두 주제는 값이 없으면 미선택이다.
       구 통합 '행사·강좌' 값이 있으면 그 자리에서 events, classes 순으로 펼쳐 중복을 없앤다. */
    NEWS_TOPICS: ['events', 'classes', 'support', 'facilities', 'shops', 'parking'],
    NEWS_OLD_COMBO: { '행사·강좌': ['events', 'classes'], '행사강좌': ['events', 'classes'], 'eventsclasses': ['events', 'classes'], 'events+classes': ['events', 'classes'], 'events_classes': ['events', 'classes'], 'events_classes_all': ['events', 'classes'] },
    _expandNewsList: function (list) {
      var out = [];
      (Array.isArray(list) ? list : []).forEach(function (t) {
        var combo = store.NEWS_OLD_COMBO[t];
        if (combo) { combo.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); }); return; }
        if (store.NEWS_TOPICS.indexOf(t) > -1 && out.indexOf(t) < 0) out.push(t);
      });
      return out;
    },
    readNews: function () {
      var raw = readJSON(K.news, null);
      if (!raw || typeof raw !== 'object') return { configured: false, topics: ['events', 'classes', 'support'], order: ['events', 'classes', 'support'], show: true };
      var topics = store._expandNewsList(raw.topics);
      var order = store._expandNewsList(raw.order);
      /* 순서 배열에 없지만 선택된 주제는 NEWS_TOPICS 순서로 뒤에 붙인다 */
      store.NEWS_TOPICS.forEach(function (t) { if (topics.indexOf(t) > -1 && order.indexOf(t) < 0) order.push(t); });
      /* 선택되지 않은 주제는 순서에서 뺀다 */
      order = order.filter(function (t) { return topics.indexOf(t) > -1; });
      return { configured: true, topics: topics, order: order, show: raw.show !== false };
    },
    saveNews: function (prefs) {
      var topics = store._expandNewsList(prefs.topics);
      var order = store._expandNewsList(prefs.order).filter(function (t) { return topics.indexOf(t) > -1; });
      store.NEWS_TOPICS.forEach(function (t) { if (topics.indexOf(t) > -1 && order.indexOf(t) < 0) order.push(t); });
      writeJSON(K.news, { topics: topics, order: order, show: Boolean(prefs.show) });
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
    readLegacyKeywords: function () { return readJSON(K.keywords, []); },

    /* ── V4.1: 관심 키워드 (gonggongmoa:interest-keywords 호환) ── */
    readKeywords: function () {
      var raw = readJSON(K.keywords, []);
      if (!Array.isArray(raw)) return [];
      var out = [];
      raw.forEach(function (w) {
        if (typeof w !== 'string') return;
        var t = w.replace(/\s+/g, ' ').trim().slice(0, 24);
        if (t && out.indexOf(t) < 0) out.push(t);
      });
      return out;
    },
    saveKeywords: function (list) {
      var out = [];
      (list || []).forEach(function (w) {
        var t = String(w || '').replace(/\s+/g, ' ').trim().slice(0, 24);
        if (t && out.indexOf(t) < 0) out.push(t);
      });
      return writeJSON(K.keywords, out.slice(0, 30));
    },

    /* ── V4.1: 내 조건 (gonggongmoa:support-conditions 한 번만 이관) ──
       나이(band) 단일 · 일·학교/집·가족/지원 필요 태그 복수 */
    COND_BANDS: [['10', '10대', 10, 19], ['20', '20대', 20, 29], ['30', '30대', 30, 39], ['40', '40대', 40, 49], ['50', '50대', 50, 59], ['60', '60대', 60, 69], ['70', '70대 이상', 70, 120]],
    COND_TAGS: [
      { group: '일 · 학교', key: 'student', label: '학생', codes: ['0317', '0318', '0319', '0320'], re: '학생|대학생|초등|중학|고등|학교' },
      { group: '일 · 학교', key: 'job', label: '구직 중', codes: ['0327'], re: '구직|취업|실업|재취업|내일배움|직업훈련' },
      { group: '일 · 학교', key: 'work', label: '직장인', codes: ['0326'], re: '직장인|재직|근로자' },
      { group: '일 · 학교', key: 'smallbiz', label: '자영업', codes: ['1101', '1102', '1103', '1201', '1202', '1299'], re: '소상공인|자영업|사업자|창업|점포|전통시장' },
      { group: '일 · 학교', key: 'retired', label: '은퇴', codes: [], re: '은퇴|퇴직|고령|어르신|노인|기초연금|장기요양' },
      { group: '집 · 가족', key: 'single', label: '1인 가구', codes: ['0404'], re: '1인\\s*가구|독거|단독' },
      { group: '집 · 가족', key: 'nohouse', label: '무주택', codes: ['0412'], re: '무주택|전세|월세|주거급여|임차' },
      { group: '집 · 가족', key: 'parenting', label: '육아', codes: ['0301', '0302', '0303'], re: '임신|출산|난임|육아|영유아|신생아|부모급여|아동수당' },
      { group: '집 · 가족', key: 'multichild', label: '다자녀', codes: ['0411'], re: '다자녀|다둥이|셋째|둘째|세\\s*자녀|2자녀|3자녀' },
      { group: '집 · 가족', key: 'singleparent', label: '한부모', codes: ['0403'], re: '한부모|조손|미혼모|미혼부' },
      { group: '지원 필요 (선택)', key: 'disability', label: '장애 지원', codes: ['0328'], re: '장애' },
      { group: '지원 필요 (선택)', key: 'lowincome', label: '저소득', codes: ['0201', '0202', '0203', '0204'], re: '기초생활|차상위|저소득|수급자|중위소득|생계급여|의료급여' },
      { group: '지원 필요 (선택)', key: 'care', label: '돌봄', codes: [], re: '돌봄|간병|요양|가사' }
    ],
    COND_GROUP_LABEL: ['일 · 학교', '집 · 가족', '지원 필요 (선택)'],
    readConditions: function () {
      var raw = readJSON(K.conditions, null);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
      var bandKeys = store.COND_BANDS.map(function (b) { return b[0]; });
      var validKeys = store.COND_TAGS.map(function (t) { return t.key; });
      var band = raw.band !== undefined && raw.band !== null ? String(raw.band) : null;
      if (band && bandKeys.indexOf(band) < 0) band = null;
      if (!band && Number.isInteger(raw.age)) {
        store.COND_BANDS.forEach(function (b) { if (raw.age >= b[2] && raw.age <= b[3]) band = b[0]; });
      }
      var tags = Array.isArray(raw.tags) ? raw.tags.filter(function (t) { return typeof t === 'string'; }) : [];
      var legacyTags = Array.isArray(raw.legacyTags) ? raw.legacyTags.slice() : [];
      if (raw.v41 !== 1) {
        /* 한 번만 이관: 예전 태그 ID를 새 태그 ID로 매핑하고, 대응 없는 값은 legacyTags로 보존 */
        var MAP = { job: 'job', work: 'work', student: 'student', startup: 'smallbiz', smallbiz: 'smallbiz', single: 'single', multichild: 'multichild', singleparent: 'singleparent', nohouse: 'nohouse', pregnant: 'parenting', disability: 'disability', lowincome: 'lowincome' };
        var next = [];
        function addTag(k) { if (k && validKeys.indexOf(k) > -1 && next.indexOf(k) < 0) next.push(k); else if (k && validKeys.indexOf(k) < 0 && legacyTags.indexOf(k) < 0) legacyTags.push(k); }
        tags.forEach(function (t) { addTag(MAP[t] || t); });
        var v4 = raw.v4 && typeof raw.v4 === 'object' ? raw.v4 : {};
        if (v4.single) addTag('single');
        if (v4.biz) addTag('smallbiz');
        if (v4.senior) addTag('retired');
        if (v4.youth && legacyTags.indexOf('youth') < 0) legacyTags.push('youth');
        tags = next;
        writeJSON(K.conditions, Object.assign({}, raw, { band: band, tags: tags, legacyTags: legacyTags, v41: 1 }));
      } else {
        tags = tags.filter(function (t, i, a) { return validKeys.indexOf(t) > -1 && a.indexOf(t) === i; });
      }
      return { band: band, tags: tags, legacyTags: legacyTags };
    },
    saveConditions: function (next) {
      var raw = readJSON(K.conditions, null);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
      var validKeys = store.COND_TAGS.map(function (t) { return t.key; });
      var bandKeys = store.COND_BANDS.map(function (b) { return b[0]; });
      var band = next && next.band && bandKeys.indexOf(String(next.band)) > -1 ? String(next.band) : null;
      var tags = [];
      ((next && next.tags) || []).forEach(function (t) { if (validKeys.indexOf(t) > -1 && tags.indexOf(t) < 0) tags.push(t); });
      raw.band = band;
      raw.tags = tags;
      raw.v41 = 1;
      if (!Array.isArray(raw.legacyTags)) raw.legacyTags = [];
      return writeJSON(K.conditions, raw);
    },
    conditionSummary: function () {
      var c = store.readConditions();
      var parts = [];
      if (c.band) { var b = store.COND_BANDS.filter(function (x) { return x[0] === c.band; })[0]; if (b) parts.push(b[1]); }
      var labels = c.tags.map(function (k) { var t = store.COND_TAGS.filter(function (x) { return x.key === k; })[0]; return t ? t.label : ''; }).filter(Boolean);
      if (labels.length) parts.push(labels.slice(0, 3).join(' · ') + (labels.length > 3 ? ' 외 ' + (labels.length - 3) : ''));
      return parts.join(' · ');
    },

    /* ── V5: 착한가격 비교 — 불변 묶음 2개 {shopId, menuId, menuLabel, unit, price, asOf} ──
       새 키 dongnekok:v5:compare. 기존 dongnekok:v4:compare(문자열 shopId 2개)는 첫 읽기 때 1회 이관하고
       기존 키는 지우지 않는다(롤백용). 이관 항목은 menuId 'legacy:<shopId>' · menuLabel '대표 메뉴'로 표시한다. */
    _cleanPair: function (p) {
      if (!p || typeof p !== 'object' || !p.shopId) return null;
      var price = p.price; price = (price === null || price === undefined || price === '') ? null : Number(price);
      if (price !== null && !isFinite(price)) price = null;
      return {
        shopId: String(p.shopId), menuId: String(p.menuId || ('legacy:' + p.shopId)),
        menuLabel: String(p.menuLabel || '대표 메뉴'), unit: p.unit ? String(p.unit) : null,
        price: price, asOf: String(p.asOf || '')
      };
    },
    readComparePairs: function () {
      var raw = readJSON(K.compareV5, null);
      if (!Array.isArray(raw)) {
        /* 1회 이관: v4 shopId 배열 → 불변 묶음 */
        var old = readJSON(K.compare, []);
        var pairs = [];
        if (Array.isArray(old)) old.forEach(function (id) {
          if (typeof id === 'string' && id && !pairs.some(function (x) { return x.shopId === id; })) pairs.push({ shopId: id, menuId: 'legacy:' + id, menuLabel: '대표 메뉴', unit: null, price: null, asOf: '' });
        });
        pairs = pairs.slice(0, 2);
        if (old !== null && old !== undefined) writeJSON(K.compareV5, pairs);
        return pairs;
      }
      var out = [];
      raw.forEach(function (p) { var c = store._cleanPair(p); if (c && !out.some(function (x) { return x.shopId === c.shopId; })) out.push(c); });
      return out.slice(0, 2);
    },
    writeComparePairs: function (list) { writeJSON(K.compareV5, (list || []).map(store._cleanPair).filter(Boolean).slice(0, 2)); },
    /* 같은 업소가 이미 있으면 {replaced, sameMenu}를 알려 준다. 세 번째 업소는 거절(기존 유지). */
    addComparePair: function (pair) {
      var p = store._cleanPair(pair);
      if (!p) return { ok: false, on: false };
      var list = store.readComparePairs();
      var at = -1; for (var i = 0; i < list.length; i++) if (list[i].shopId === p.shopId) { at = i; break; }
      if (at > -1) {
        if (list[at].menuId === p.menuId) return { ok: true, on: true, same: true };
        list[at] = p; store.writeComparePairs(list); return { ok: true, on: true, replaced: true };
      }
      if (list.length >= 2) return { ok: false, on: false, full: true };
      list.push(p); store.writeComparePairs(list); return { ok: true, on: true };
    },
    removeCompareShop: function (shopId) {
      var sid = String(shopId);
      var list = store.readComparePairs().filter(function (p) { return p.shopId !== sid; });
      store.writeComparePairs(list); return list;
    },
    clearComparePairs: function () { store.writeComparePairs([]); },
    /* 이전 화면 호환: shopId 목록으로 읽고, 예전 toggleCompare는 불변 묶음에 대표 메뉴(가격 미상)로 담는다 */
    readCompare: function () { return store.readComparePairs().map(function (p) { return p.shopId; }); },
    toggleCompare: function (id, pairExtra) {
      var sid = String(id);
      var list = store.readComparePairs();
      var at = -1; for (var i = 0; i < list.length; i++) if (list[i].shopId === sid) { at = i; break; }
      if (at > -1) { list.splice(at, 1); store.writeComparePairs(list); return { ok: true, on: false }; }
      if (list.length >= 2) return { ok: false, on: false, full: true };
      var extra = pairExtra || {};
      list.push({ shopId: sid, menuId: extra.menuId || ('legacy:' + sid), menuLabel: extra.menuLabel || '대표 메뉴', unit: extra.unit || null, price: extra.price === undefined ? null : extra.price, asOf: extra.asOf || '' });
      store.writeComparePairs(list); return { ok: true, on: true };
    },
    clearCompare: function () { store.clearComparePairs(); },

    /* ── V4.1: 착한가격 관심 업소 (goodprice:favorites 호환) ── */
    readGoodpriceFavorites: function () {
      var raw = readJSON('goodprice:favorites', []);
      return Array.isArray(raw) ? raw.filter(function (id) { return typeof id === 'string'; }) : [];
    },
    isShopSaved: function (id) {
      var sid = String(id);
      if (store.readGoodpriceFavorites().indexOf(sid) > -1) return true;
      return store.readFavorites().some(function (f) { return f.source === 'shops' && String(f.id) === sid; });
    },
    toggleShopFavorite: function (item) {
      var sid = String(item.id);
      var list = store.readFavorites();
      var has = list.some(function (f) { return f.source === 'shops' && String(f.id) === sid; });
      var gpf = store.readGoodpriceFavorites();
      if (!has) {
        var entry = { source: 'shops', id: sid, kind: 'place', name: item.name || '', route: 'shopdetail', hash: U_hash(item.name || '', sid), modified: '', addedAt: new Date().toISOString() };
        list.push(entry); store.writeFavorites(list);
      } else {
        store.writeFavorites(list.filter(function (f) { return !(f.source === 'shops' && String(f.id) === sid); }));
      }
      var gi = gpf.indexOf(sid);
      if (!has && gi < 0) gpf.push(sid);
      if (has && gi > -1) gpf.splice(gi, 1);
      try { localStorage.setItem('goodprice:favorites', JSON.stringify(gpf)); } catch (e) {}
      return !has;
    },
    shopFavoriteIds: function () {
      var out = store.readGoodpriceFavorites().slice();
      store.readFavorites().forEach(function (f) { if (f.source === 'shops' && out.indexOf(String(f.id)) < 0) out.push(String(f.id)); });
      return out;
    }
  };
  function U_hash(a, b) {
    var s = String(a) + String(b), x = 5381;
    for (var i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) >>> 0;
    return x.toString(36);
  }

  /* ── Android 앱 브리지 (관심 혜택 알림 12시간 확인) ──
     window.GonggongmoaBridge.syncFavorites(JSON) 로 즐겨찾기·관심 키워드·내 조건·확인 기록을 보낸다.
     Android AlertChecker 는 favorites(kind gov24=benefitHash, support=supportHash)·keywords·
     conditions(province/district/ageMin/ageMax/tagCodes)·seen 을 읽는다(1.1.18 app.js 의 syncBridgeState 와 같은 형식). */
  var bridgeTimer = null, bridgeWaiting = false;
  function androidBridge() {
    var b = window.GonggongmoaBridge;
    return b && typeof b.syncFavorites === 'function' ? b : null;
  }
  function bridgeFavorites() {
    var out = [];
    store.readFavorites().forEach(function (f) {
      var id = String(f.id || '');
      if (!id) return;
      var isGov = f.source === 'gov24' || f.kind === 'gov24' || (!f.source && !f.kind);
      var isSupport = !isGov && f.kind === 'support' && id.indexOf('support:') === 0;
      var hash = '';
      if (isGov) hash = f.h || '';
      else if (isSupport) hash = f.hs || f.hash || '';
      /* 기준 해시가 없는 항목은 보내지 않는다 — Android 가 '변경'으로 오탐하지 않게 */
      if ((isGov || isSupport) && !hash) return;
      out.push({ id: id, kind: isGov ? 'gov24' : (isSupport ? 'support' : 'place'), name: f.name || '', hash: hash, modified: f.modified || '' });
    });
    return out;
  }
  function bridgePayload() {
    var cond = store.readConditions();
    var band = null;
    if (cond.band) {
      store.COND_BANDS.forEach(function (b) { if (b[0] === cond.band) band = b; });
    }
    var codes = [];
    cond.tags.forEach(function (key) {
      store.COND_TAGS.forEach(function (t) {
        if (t.key !== key) return;
        (t.codes || []).forEach(function (c) { if (codes.indexOf(c) < 0) codes.push(c); });
      });
    });
    var seen = store.readLegacySeen();
    var seenGov = seen && Array.isArray(seen.gov24) ? seen.gov24.slice(-2000) : [];
    return {
      version: 1,
      favorites: bridgeFavorites(),
      keywords: store.readKeywords(),
      conditions: {
        province: store.region || '',
        district: store.district || '',
        ageMin: band ? band[2] : null,
        ageMax: band ? band[3] : null,
        tags: cond.tags.slice(),
        tagCodes: codes
      },
      seen: seenGov,
      updatedAt: new Date().toISOString()
    };
  }
  function sendBridge() {
    var b = androidBridge();
    if (!b) return false;
    try {
      var payload = bridgePayload();
      /* V4.1 36: '관심 알림 받기'를 끄면 확인할 조건·혜택이 없는 상태를 보내 Android 확인 대상을 비운다 */
      if (!store.readAndroidNotify()) {
        payload.favorites = [];
        payload.keywords = [];
        payload.conditions = { province: payload.conditions.province, district: payload.conditions.district, ageMin: null, ageMax: null, tags: [], tagCodes: [] };
        payload.seen = [];
      }
      b.syncFavorites(JSON.stringify(payload)); return true;
    } catch (e) { return false; }
  }
  var ANDROID_NOTIFY_KEY = 'gonggongmoa:android-notify';
  store.readAndroidNotify = function () {
    try { return localStorage.getItem(ANDROID_NOTIFY_KEY) !== '0'; } catch (e) { return true; }
  };
  store.saveAndroidNotify = function (on) {
    try { localStorage.setItem(ANDROID_NOTIFY_KEY, on ? '1' : '0'); } catch (e) {}
  };
  function missingBenefitHash() {
    return store.readFavorites().some(function (f) {
      var isGov = f.source === 'gov24' || f.kind === 'gov24' || (!f.source && !f.kind);
      return isGov && !f.h;
    });
  }
  function flushBridge() {
    var b = androidBridge();
    if (!b) return false;
    if (missingBenefitHash() && NK.alerts && NK.alerts.ensure && !bridgeWaiting) {
      /* V4.0 에서 저장된 즐겨찾기는 기준 해시(h)가 없어 먼저 해시를 채운 뒤 보낸다 */
      bridgeWaiting = true;
      NK.alerts.ensure(true).then(function () { bridgeWaiting = false; sendBridge(); })
        .catch(function () { bridgeWaiting = false; sendBridge(); });
      return true;
    }
    if (bridgeWaiting && missingBenefitHash()) return false;
    return sendBridge();
  }
  function scheduleBridgeSync() {
    if (!androidBridge()) return;
    if (bridgeTimer) clearTimeout(bridgeTimer);
    bridgeTimer = setTimeout(function () { bridgeTimer = null; flushBridge(); }, 80);
  }
  store.bridgePayload = bridgePayload;
  store.syncAndroidBridge = function () { return flushBridge(); };
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('load', function () { setTimeout(function () { flushBridge(); }, 500); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) scheduleBridgeSync(); });
  }

  function applyFont(f) {
    var root = document.documentElement;
    root.removeAttribute('data-font');
    if (f === 'large' || f === 'huge') root.setAttribute('data-font', f);
  }
  function applyTheme() {
    var mode = store.readThemeMode();
    var dark = mode === 'dark';
    if (mode === 'system') {
      /* Android 앱은 시스템 야간 모드일 때 ?night=1 을 붙여 연다 — js/boot.js 와 같은 규칙.
         (WebView 테마가 Light 라 prefers-color-scheme 은 늘 light 로 온다) */
      var queryNight = false;
      try { queryNight = /(?:^|[?&])night=1(?:&|$)/.test(location.search); } catch (e) {}
      dark = queryNight || Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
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
