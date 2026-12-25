/* 동네콕 V4 — 라우터·스택·히스토리·시트·부트 */
(function () {
  var NK = window.NK, h = NK.h, U = NK.util, ui = NK.ui, store = NK.store, data = NK.data;
  NK.screens = NK.screens || {};
  NK.sheets = NK.sheets || {};
  var app = NK.app = NK.app || {};
  var TITLES = app.TITLES = {
    home: '동네콕', lower: '홈 아래쪽', start: '동네콕', order: '소식 순서', edit: '홈 편집', news: '관심 소식', menu: '전체 메뉴',
    all: '전체 카테고리', free: '무료로 이용하기', region: '지역 선택', regions: '전국 시·도', loc: '내 위치', gpsfail: '위치를 확인할 수 없어요',
    search: '통합 검색', results: '검색 결과', map: '주변 지도', mapfail: '지도 연결 실패', pin: '선택한 장소', list: '주변 목록', open: '운영 중',
    parking: '주변 주차장', parklist: '주차장 목록', freepark: '무료 주차장', directions: '길찾기', fallback: '지도 앱을 찾을 수 없어요',
    phone: '전화 연결', saved: '관심에 저장했어요', fav: '관심', favplace: '저장한 장소', favnews: '관심 행사', favsupport: '지원사업 관심 목록', unsave: '관심에서 해제',
    events: '행사·강좌', festival: '우리 동네 행사', eventmap: '행사 지도', upcoming: '예정 행사', classes: '강좌·체험', classfilter: '강좌 조건',
    dates: '기간 선택', freeevents: '무료 행사', freeclass: '무료 강좌', support: '지원사업', gov: '개인 혜택', situation: '나의 상황',
    youth: '청년 1인 가구', business: '사업자·기관 지원', training: '직업 훈련', settings: '설정',
    newsprefs: '관심 소식 설정', keywords: '관심 키워드', conditions: '나의 상황', benefitalerts: '혜택 변경 내역',
    manual: '주요 제도 매뉴얼', manualdetail: '제도 상세', use: '이용처 찾기', usemap: '이용처 지도', usedetail: '이용처 상세',
    permissionguide: '알림 허용 방법', androidnotify: '관심 혜택 알림', favshops: '관심 업소', rentalhome: '물품 대여',
    theme: '화면 테마', font: '글자 크기', notify: '새 소식 알림', privacy: '개인정보와 권한', about: '앱 정보', loading: '불러오는 중', error: '작업을 마치지 못했어요',
    offline: '인터넷 연결 확인', empty: '표시할 항목이 없어요', noresult: '검색 결과 없음', denied: '권한이 꺼져 있어요', external: '외부 페이지 이동',
    help: '사용 안내', shops: '착한가격 업소', shopsMap: '착한가격 지도', toilets: '화장실', toiletsMap: '화장실 지도', facilities: '공공시설',
    facilitiesMap: '공공시설 지도', rental: '물품 대여', rentalMap: '물품 대여 지도', energy: '에너지바우처', energyMap: '에너지바우처 지도',
    spaces: '무료 공간 대관', spacesMap: '무료 공간 대관 지도', detail: '장소 상세', parkdetail: '주차장 상세', toiletdetail: '화장실 상세',
    shopdetail: '착한가격 상세', rentdetail: '물품 대여 상세', energydetail: '에너지바우처 상세', spacedetail: '공간 대관 상세',
    lesson: '강좌 상세', event: '행사 상세', benefit: '지원사업 상세', bizdetail: '지원 공고 상세', share: '공유하기',
    /* V5.0 라우트 */
    prefs: '관심 소식 설정', changes: '혜택 변경 내역', deadlines: '마감 임박 혜택', care: '아이돌봄 제공기관', culture: '문화누리카드 이용처', sports: '스포츠강좌 시설',
    careMap: '아이돌봄 지도', cultureMap: '문화누리 지도', sportsMap: '스포츠강좌 지도', carePins: '아이돌봄 지도', culturePins: '문화누리 지도', sportsPins: '스포츠강좌 지도',
    place: '이용처 상세', cultureDetail: '이용처 상세', sportsDetail: '이용처 상세', govYouth: '전체 청년 사업', govMine: '개인 혜택', govToday: '개인 혜택',
    favShop: '관심 업소', places: '저장한 장소', directoryFav: '저장한 이용처', manualDetail: '제도 상세', rentalAll: '전국 대여 안내',
    filtersShop: '업소 상세 필터', addressSearch: '외부 지도 검색', shopPins: '착한가격 지도', shopMatch: '착한가격 업소', menuFirst: '착한가격 업소', shopSelection: '착한가격 업소',
    energyFilter: '사용처 필터', android: '관심 혜택 알림', permissions: '알림 허용 방법', mainGps: '동네콕', newsOff: '동네콕', mainNoFeed: '동네콕', changedRegion: '지역 변경 확인', limits: '표시 한도 안내', compare: '선택한 업소 비교'
  };
  var ROOT_OF = { home: 'home', map: 'map', fav: 'fav', menu: 'menu' };
  var state = app.state = { tab: 'home', stacks: { home: [], map: [], fav: [], menu: [] }, sheet: null, pendingSheet: null };
  var gen = 0;
  var mapHandle = null;
  var chromeNow = null;

  function rootEntry(tab) { return { route: ROOT_OF[tab], params: {}, sheet: null, scrollY: 0 }; }
  function stack() { return state.stacks[state.tab]; }
  function current() { var st = stack(); return st[st.length - 1]; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function hashFor(entry) {
    var q = new URLSearchParams();
    var p = entry.params || {};
    Object.keys(p).forEach(function (k) { if (p[k] !== undefined && p[k] !== null && p[k] !== '') q.set(k, String(p[k])); });
    var s = q.toString();
    return '#' + entry.route + (s ? '?' + s : '');
  }
  function snapshot() {
    var st = stack(), e = st[st.length - 1];
    return { tab: state.tab, depth: st.length, entry: clone(e), sheet: e.sheet ? clone(e.sheet) : null };
  }
  function pushHistory(replace) {
    var url = hashFor(current());
    if (replace) history.replaceState(snapshot(), '', url);
    else history.pushState(snapshot(), '', url);
  }
  function tabKeyFor(entry) {
    var st = stack();
    if (entry === st[0] && entry.route === ROOT_OF[state.tab]) return state.tab;
    return null;
  }
  function paintChrome(chrome) {
    chromeNow = chrome;
    ui.renderTopbar({
      title: chrome.title, brand: Boolean(chrome.brand),
      back: chrome.back ? function () { app.back(); } : null,
      onRegion: function () { app.push('region'); },
      onSettings: function () { app.push('settings'); },
      right: chrome.right || null,
      onHome: function () { app.switchTab('home'); },
      onBrand: function () { app.switchTab('home'); },
      tab: state.tab
    });
    ui.renderTabbar(chrome.tabbar === false ? null : tabKeyFor(current()), chrome.tabbar !== false);
    document.title = (!chrome.title || chrome.title === '동네콕') ? '동네콕' : chrome.title + ' · 동네콕';
  }

  app.push = function (route, params, opts) {
    opts = opts || {};
    var st = stack();
    if (st.length) st[st.length - 1].scrollY = window.scrollY;
    var entry = { route: route, params: params || {}, sheet: null, scrollY: 0 };
    if (opts.replace) { st[st.length - 1] = entry; pushHistory(true); }
    else { st.push(entry); pushHistory(false); }
    render({ scrollTop: true });
  };
  app.replace = function (route, params) { app.push(route, params, { replace: true }); };
  app.back = function () {
    var st = stack();
    if (st.length <= 1) { if (state.tab !== 'home') app.switchTab('home'); else window.scrollTo({ top: 0 }); return; }
    history.back();
  };
  app.goHome = function () { app.switchTab('home'); };
  app.refresh = function () { render({}); };

  app.switchTab = function (key) {
    if (!state.stacks[key] || !state.stacks[key].length) state.stacks[key] = [rootEntry(key)];
    if (state.tab === key) {
      var st = state.stacks[key];
      if (st.length > 1) { st.length = 1; pushHistory(true); render({ scrollTop: true }); }
      else window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (stack().length) current().scrollY = window.scrollY;
    state.tab = key;
    pushHistory(false);
    render({ scrollTop: true });
  };

  /* ── 시트 ── */
  app.openSheet = function (name, params) {
    var entry = current();
    entry.sheet = { name: name, params: params || {} };
    history.pushState(snapshot(), '', location.hash);
    showSheet(name, params || {});
  };
  app.closeSheet = function () {
    var entry = current();
    if (!entry || !entry.sheet) { ui.closeSheet(true); return; }
    history.back();
  };
  app.closeSheetSilent = function () {
    ui.closeSheet(true);
    var e = current(); if (e) e.sheet = null;
    try { history.replaceState(snapshot(), '', location.hash); } catch (err) {}
  };
  function showSheet(name, params) {
    var maker = NK.sheets[name];
    if (!maker) { ui.toast('이 기능은 아직 준비 중이에요'); return; }
    state.sheet = name;
    ui._sheetName = name;
    maker(params, {
      close: app.closeSheet, commit: app.commitSheet, push: app.push, openSheet: app.openSheet, entry: current()
    });
  }
  app.regionChosen = function (province, district) {
    store.setRegion(province, district || '');
    state.tab = 'home';
    state.stacks.home = [rootEntry('home')];
    ['map', 'fav', 'menu'].forEach(function (k) { state.stacks[k] = [rootEntry(k)]; });
    ui.closeSheet(true); state.sheet = null;
    pushHistory(false);
    render({ scrollTop: true });
    ui.toast(store.regionLabel() + ' 기준으로 열었어요');
  };
  app.commitSheet = function (after) {
    app.closeSheetSilent();
    if (after) after();
  };

  /* ── 렌더 ── */
  function render(opts) {
    opts = opts || {};
    var token = ++gen;
    if (mapHandle) { try { mapHandle.destroy(); } catch (e) {} mapHandle = null; }
    var entry = current();
    var view = document.getElementById('view');
    var title = app.TITLES[entry.route] || '동네콕';
    var chrome = { title: title, back: stack().length > 1 || (state.tab !== 'home' && entry === stack()[0]), brand: entry.route === 'home', right: null, tabbar: true };
    if (entry.route === 'home' || entry.route === 'fold') { chrome.brand = true; chrome.title = '동네콕'; }
    if (entry.route === 'settings') chrome.right = 'home';
    if (entry.route === 'start') { chrome.tabbar = false; chrome.brand = true; chrome.back = false; }
    var ctx = {
      params: entry.params || {}, entry: entry, route: entry.route,
      chrome: function (o) { for (var k in o) chrome[k] = o[k]; paintChrome(chrome); },
      navigate: function (route, params, o) { app.push(route, params, o); },
      replace: function (route, params) { app.push(route, params, { replace: true }); },
      back: function () { app.back(); },
      toast: ui.toast, data: data, store: store,
      map: function (handle) { if (mapHandle) { try { mapHandle.destroy(); } catch (e) {} } mapHandle = handle; },
      isCurrent: function () { return token === gen; },
      token: token
    };
    paintChrome(chrome);
    view.setAttribute('aria-busy', 'true');
    view.replaceChildren(ui.state({ loading: true, title: '불러오는 중', desc: '자료를 가져오고 있어요' }));
    if (opts.scrollTop) window.scrollTo(0, 0);
    var screen = NK.screens[entry.route];
    var result;
    try {
      if (!screen) { view.replaceChildren(ui.state({ icon: 'info', title: '화면을 찾을 수 없어요', desc: '주소가 바뀌었거나 아직 준비되지 않은 화면이에요.', actions: [{ label: '홈으로', primary: true, onClick: function () { app.switchTab('home'); } }] })); return; }
      result = screen(ctx);
    } catch (err) { showError(token, err); return; }
    Promise.resolve(result).then(function (node) {
      if (token !== gen) return;
      view.setAttribute('aria-busy', 'false');
      if (!node) node = ui.state({ icon: 'info', title: '표시할 내용이 없어요' });
      view.replaceChildren(node);
      if (opts.restore) { try { window.scrollTo(0, entry.scrollY || 0); } catch (e) {} }
    }).catch(function (err) { showError(token, err); });
  }
  function showError(token, err) {
    if (token !== gen) return;
    var view = document.getElementById('view');
    view.setAttribute('aria-busy', 'false');
    var entry = current();
    var offline = navigator.onLine === false || /Failed to fetch|NetworkError|offline/i.test(String(err && err.message));
    view.replaceChildren(ui.state({
      icon: offline ? 'wifi' : 'warning',
      title: offline ? '인터넷 연결 확인' : '작업을 마치지 못했어요',
      desc: offline ? '연결이 끊겼거나 자료를 받지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.' : '자료를 불러오는 중 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.',
      actions: [
        { label: '다시 시도', primary: true, onClick: function () { render({}); } },
        { label: '홈으로', onClick: function () { app.switchTab('home'); } }
      ]
    }));
    if (window.console && console.warn) console.warn('[동네콕]', entry.route, err);
  }

  /* ── popstate ── */
  window.addEventListener('popstate', function (e) {
    var s = e.state;
    if (!s) {
      state.tab = 'home'; state.stacks.home = [rootEntry('home')]; state.sheet = null;
      ui.closeSheet(true); render({ restore: false }); return;
    }
    state.tab = s.tab;
    var st = state.stacks[state.tab];
    st = st.slice(0, s.depth);
    st[s.depth - 1] = clone(s.entry);
    state.stacks[state.tab] = st;
    var prevSheet = state.sheet;
    state.sheet = s.sheet ? s.sheet.name : null;
    if (s.sheet) {
      if (!ui._sheet || prevSheet !== state.sheet || ui._sheetName !== state.sheet) showSheet(s.sheet.name, (s.sheet.params) || {});
    } else {
      ui.closeSheet(true);
    }
    render({ restore: true });
    if (state.pendingSheet) {
      var p = state.pendingSheet; state.pendingSheet = null;
      setTimeout(function () { app.openSheet(typeof p === 'string' ? p : p.name, (p && p.params) || undefined); }, 30);
    }
  });

  /* ── 초기 해시 파싱 ── */
  function parseHash() {
    var raw = '';
    try { raw = decodeURI(location.hash.slice(1)); } catch (e) { raw = location.hash.slice(1); }
    if (!raw) return null;
    var parts = raw.split('?');
    var params = {};
    new URLSearchParams(parts[1] || '').forEach(function (v, k) { params[k] = v; });
    return { route: parts[0], params: params };
  }
  function legacy(info) {
    var r = info.route, p = info.params;
    if (r === 'nearby') {
      var f = p.filter || 'all', list = p.view === 'list';
      var map = { all: ['map', 'list'], shops: ['shopsMap', 'shops'], parking: ['parking', 'parklist'], toilets: ['toiletsMap', 'toilets'], facilities: ['facilitiesMap', 'facilities'], rental: ['rentalMap', 'rental'], energy: ['energyMap', 'energy'] };
      var pair = map[f] || map.all;
      var params = {};
      if (p.query) params.q = p.query;
      if (p.free === '1') params.free = '1';
      return { route: list ? pair[1] : pair[0], params: params };
    }
    if (r === 'shops') return { route: 'shops', params: p };
    if (r === 'spaces') return { route: 'spaces', params: p };
    if (r === 'convenience') return { route: 'map', params: p };
    if (r === 'events') {
      if (p.free === '1' || Object.prototype.hasOwnProperty.call(p, 'free')) return { route: 'freeevents', params: p };
      if (p.mode === 'events') return { route: 'festival', params: p };
      return { route: 'events', params: p };
    }
    if (r === 'classes') return { route: p.free === '1' || location.hash.indexOf('?free') > -1 ? 'freeclass' : 'classes', params: p };
    if (r === 'support') {
      if (p.mode === 'gov24') return { route: 'gov', params: p };
      if (p.mode === 'business') return { route: 'business', params: p };
      if (p.mode === 'training') return { route: 'training', params: p };
      return { route: 'support', params: p };
    }
    if (r === 'providers') return { route: 'support', params: p };
    if (r === 'free') return { route: 'free', params: p };
    /* ── V5.0 legacy 별칭 (구 딥링크·알림 링크 보존) ── */
    if (r === 'use') { var uk = p.k || 'childcare'; return { route: uk === 'culture' ? 'culture' : (uk === 'sports' ? 'sports' : 'care'), params: p.q ? { q: p.q } : {} }; }
    if (r === 'usemap') { var umk = p.k || 'childcare'; return { route: umk === 'culture' ? 'cultureMap' : (umk === 'sports' ? 'sportsMap' : 'careMap'), params: p.q ? { q: p.q } : {} }; }
    if (r === 'usedetail') {
      var udk = p.k || 'childcare';
      return { route: udk === 'culture' ? 'cultureDetail' : (udk === 'sports' ? 'sportsDetail' : 'place'), params: { id: p.id || '' } };
    }
    if (r === 'newsprefs') return { route: 'prefs', params: p };
    if (r === 'conditions') return { route: 'situation', params: p };
    if (r === 'benefitalerts') return { route: 'changes', params: p };
    if (r === 'favshops') return { route: 'favShop', params: p };
    if (r === 'favplace') return { route: 'places', params: p };
    if (r === 'manualdetail') return { route: 'manualDetail', params: p };
    if (r === 'androidnotify') return { route: 'android', params: p };
    if (r === 'permissionguide') return { route: 'permissions', params: p };
    if (r === 'rentalhome') return { route: 'rental', params: p };
    if (r === 'shopMatch' || r === 'menuFirst' || r === 'shopSelection') return { route: 'shops', params: p };
    if (r === 'shopCost') return { route: 'shops', params: { q: p.q || '', budget: p.budget || '6500', sort: p.sort || '' } };
    if (r === 'govMine') return { route: 'gov', params: { match: 'mine', q: p.q || '', sort: p.sort || '' } };
    if (r === 'govToday') return { route: 'gov', params: { match: 'urgent', q: p.q || '', sort: p.sort || '' } };
    if (r === 'mainGps' || r === 'newsOff' || r === 'mainNoFeed') return { route: 'home', params: {} };
    if (r === 'shopGeo' || r === 'shopSecond' || r === 'shopThird') return { route: 'shopdetail', params: { id: p.id || '', cat: 'shops' } };
    if (r === 'energyNoGeo' || r === 'mapOnly') return { route: 'energyMap', params: p };
    if (r === 'energySearch' || r === 'energyEmpty') return { route: 'energy', params: p };
    if (r === 'partial' || r === 'noLocation') return { route: 'map', params: p };
    if (r === 'changedRegion') return { route: 'region', params: p };
    if (r === 'prefsOff' || r === 'topicSix') return { route: 'prefs', params: p };
    if (r === 'editLimit' || r === 'editShort' || r === 'editFree') return { route: 'edit', params: p };
    if (r === 'youthEmpty') return { route: 'youth', params: p };
    if (r === 'directoryEmpty') return { route: 'care', params: {} };
    if (r === 'noContact') return { route: 'place', params: p };
    if (r === 'fav') return { route: 'fav', params: p };
    return { route: r, params: p };
  }
  function boot() {
    var info = parseHash();
    if (!info) {
      if (store.isFirstRun() && !store.wasStarted()) info = { route: 'start', params: {} };
      else info = { route: 'home', params: {} };
    } else info = legacy(info);
    var route = info.route === 'fold' ? 'fold' : info.route;
    var tabKey = ROOT_OF[route] ? route : 'home';
    state.tab = tabKey;
    var entry = { route: route, params: info.params || {}, sheet: null, scrollY: 0 };
    state.stacks[tabKey] = [rootEntry(tabKey)];
    if (route !== ROOT_OF[tabKey]) state.stacks[tabKey].push(entry);
    else state.stacks[tabKey][0] = entry;
    try { history.replaceState(snapshot(), '', hashFor(entry)); } catch (e) {}
    render({});
  }

  /* ── 온라인/오프라인 배너 ── */
  function syncOnline() {
    var banner = document.getElementById('offline-banner');
    if (!banner) return;
    var off = navigator.onLine === false;
    banner.hidden = !off;
  }
  window.addEventListener('online', function () { syncOnline(); ui.toast('인터넷에 다시 연결됐어요'); });
  window.addEventListener('offline', function () { syncOnline(); });
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-action]');
    if (!el) return;
    var act = el.dataset.action;
    if (act === 'back') { e.preventDefault(); app.back(); }
  });

  NK.boot = function () { syncOnline(); boot(); };
})();
