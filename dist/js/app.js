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
    energyFilter: '사용처 필터', android: '관심 혜택 알림', permissions: '알림 허용 방법', mainGps: '동네콕', newsOff: '동네콕', mainNoFeed: '동네콕', changedRegion: '지역 변경 확인', limits: '표시 한도 안내', compare: '선택한 업소 비교',
    /* V6.0 라우트 */
    benefits: '혜택', locfound: '위치 확인', locate: '내 위치', v6shops: '착한가격', v6detail: '상세',
    senior: '어르신 돌봄·지원'
  };
  var ROOT_OF = { home: 'home', benefits: 'benefits', fav: 'fav' };
  var BENEFIT_ROUTES = ['benefits', 'senior', 'event', 'lesson', 'benefit', 'bizdetail', 'manualdetail', 'manualDetail', 'rentdetail', 'energydetail', 'detail', 'place', 'cultureDetail', 'sportsDetail', 'care', 'culture', 'sports', 'energy', 'rental', 'facilities', 'spaces'];
  /* v6.2: 지역을 고른 뒤에 온보딩 화면으로 뒤로가기가 돌아가지 않도록 막을 라우트 */
  var ONBOARD_ROUTES = { start: 1, region: 1, regions: 1, district: 1, seoul: 1, incheon: 1 };
  var state = app.state = { tab: 'home', stacks: { home: [], benefits: [], fav: [] }, sheet: null, pendingSheet: null };
  var gen = 0;
  var mapHandle = null;
  var chromeNow = null;
  var adhocSeq = 0;
  app._adhoc = {};
  var closeTimer = null;
  var guardTimer = null;
  var lastBackAt = 0;
  var suppressGuardPop = false;

  /* ── v6.6: 뒤로가기 상태 유지 ──
     화면 칸(entry)마다 params · scrollY · ui(화면별 임시 상태: 펼침 수·지도 중심/줌·검색어 초안·선택 핀·칩 스크롤)를
     히스토리 state 에 싣고, 스크롤·UI 가 바뀔 때마다 메모리(liveByPid)에도 최신값을 남긴다.
     · 뒤로가기 전에 현재 칸의 history.state 를 replaceState 로 갱신(스크롤·UI)
     · popstate 로 돌아온 칸은 메모리 캐시 → history.state 순으로 스크롤·UI 복원
     · 새로고침·웹뷰 재생성 때는 sessionStorage 백업으로 탭별 스택·상태 복원 */
  var pidSeq = 0;
  function newPid() { return 'p' + Date.now().toString(36) + 'x' + (++pidSeq).toString(36); }
  var liveByPid = {};
  var BACKUP_KEY = 'dongnekok:history.v1';
  var backupTimer = null;
  var uiSyncTimer = null;
  var SCROLL_RESTORE_MS = 2600;
  var pendingRestore = null;
  var restoreLoop = false;
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}

  function rootEntry(tab) { return { route: ROOT_OF[tab], params: {}, sheet: null, scrollY: 0, ui: {}, pid: newPid() }; }
  function stack() { return state.stacks[state.tab]; }
  function current() { var st = stack(); return st[st.length - 1]; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function liveSave(e) {
    if (!e || !e.pid) return;
    liveByPid[e.pid] = { scrollY: e.scrollY || 0, ui: clone(e.ui || {}) };
    var keys = Object.keys(liveByPid);
    if (keys.length > 120) { for (var i = 0; i < 40; i++) delete liveByPid[keys[i]]; }
  }
  function liveGet(pid) { return pid && liveByPid[pid] ? liveByPid[pid] : null; }
  function backupSave() {
    if (backupTimer) return;
    backupTimer = setTimeout(function () {
      backupTimer = null;
      try {
        var st = state.stacks, out = {};
        ['home', 'benefits', 'fav'].forEach(function (k) {
          out[k] = (st[k] || []).map(function (e) {
            return { route: e.route, params: e.params || {}, scrollY: e.scrollY || 0, ui: e.ui || {}, pid: e.pid || '' };
          });
        });
        sessionStorage.setItem(BACKUP_KEY, JSON.stringify({ v: 1, tab: state.tab, stacks: out }));
      } catch (e) {}
    }, 120);
  }
  function backupLoad() {
    try {
      var raw = sessionStorage.getItem(BACKUP_KEY);
      if (!raw) return null;
      var b = JSON.parse(raw);
      if (!b || b.v !== 1 || !b.stacks || !b.stacks[b.tab] || !b.stacks[b.tab].length) return null;
      return b;
    } catch (e) { return null; }
  }
  /* 현재 칸의 스크롤·UI 를 메모리 캐시와 history.state 에 기록 */
  function syncHistoryState() {
    var e = current();
    if (!e) return;
    var hs = history.state;
    if (!hs || hs.nk !== 1) return;
    e.scrollY = Math.max(0, Math.round(window.scrollY || 0));
    liveSave(e);
    var snap = snapshot(); snap.idx = Math.max(1, currentIdx());
    try { history.replaceState(snap, '', hashFor(e)); } catch (err) {}
    backupSave();
  }
  function uiSave(entry, patch) {
    if (!entry) return;
    entry.ui = Object.assign(entry.ui || {}, patch || {});
    liveSave(entry);
    backupSave();
    if (entry !== current()) return;
    if (uiSyncTimer) clearTimeout(uiSyncTimer);
    uiSyncTimer = setTimeout(function () {
      uiSyncTimer = null;
      if (entry !== current()) return;
      var hs = history.state;
      if (!hs || hs.nk !== 1) return;
      var snap = snapshot(); snap.idx = Math.max(1, currentIdx());
      try { history.replaceState(snap, '', hashFor(entry)); } catch (err) {}
    }, 120);
  }
  function stopScrollRestore() { pendingRestore = null; }
  function startScrollRestore(y, token) {
    y = Math.max(0, Number(y) || 0);
    if (!y) { pendingRestore = null; try { window.scrollTo(0, 0); } catch (e) {} return; }
    pendingRestore = { token: token, y: y, until: Date.now() + SCROLL_RESTORE_MS };
    if (restoreLoop) return;
    restoreLoop = true;
    (function tick() {
      requestAnimationFrame(function () {
        var p = pendingRestore;
        if (!p) { restoreLoop = false; return; }
        if (p.token !== gen || Date.now() > p.until) { pendingRestore = null; restoreLoop = false; return; }
        var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        var target = Math.min(p.y, max);
        if (Math.abs(window.scrollY - target) > 1) { try { window.scrollTo(0, target); } catch (e) {} }
        tick();
      });
    })();
  }
  function reapplyScroll() {
    var p = pendingRestore;
    if (!p || p.token !== gen) return;
    var max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    try { window.scrollTo(0, Math.min(p.y, max)); } catch (e) {}
  }
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (ev) {
    window.addEventListener(ev, function () { stopScrollRestore(); }, { capture: true, passive: true });
  });
  window.addEventListener('scroll', function () {
    var e = current();
    if (!e) return;
    e.scrollY = Math.max(0, Math.round(window.scrollY || 0));
    liveSave(e);
    backupSave();
  }, { passive: true });
  function hashFor(entry) {
    var q = new URLSearchParams();
    var p = entry.params || {};
    Object.keys(p).forEach(function (k) { if (p[k] !== undefined && p[k] !== null && p[k] !== '') q.set(k, String(p[k])); });
    var s = q.toString();
    return '#' + entry.route + (s ? '?' + s : '');
  }
  function snapshot() {
    var st = stack(), e = st[st.length - 1];
    return { nk: 1, tab: state.tab, depth: st.length, entry: clone(e), sheet: e.sheet ? clone(e.sheet) : null };
  }
  function currentIdx() { return (history.state && typeof history.state.idx === 'number') ? history.state.idx : 0; }
  function pushHistory(replace) {
    var url = hashFor(current());
    var snap = snapshot();
    snap.idx = replace ? currentIdx() : currentIdx() + 1;
    try { if (replace) history.replaceState(snap, '', url); else history.pushState(snap, '', url); } catch (e) {}
  }
  /* v6.2: 방문 기록을 [가드(0), 현재 화면(1)] 로 접는다 — 지역 선택을 마치고 홈에 들어갈 때 등 */
  function collapseHistoryToCurrent() {
    var idx = currentIdx();
    var url = hashFor(current());
    if (idx <= 1) {
      var snap = snapshot(); snap.idx = 1;
      try { history.replaceState(snap, '', url); } catch (e) {}
      return;
    }
    suppressGuardPop = true;
    try { history.go(-idx); } catch (e) {
      suppressGuardPop = false;
      var s2 = snapshot(); s2.idx = 1;
      try { history.replaceState(s2, '', url); } catch (err) {}
    }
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
      showRegion: chrome.showRegion !== false,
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
    if (!NK.screens[route]) {
      var mapped = legacy({ route: route, params: params || {} });
      if (mapped && mapped.route && mapped.route !== route) {
        route = mapped.route; params = mapped.params || {};
        if (mapped.sheet) opts = Object.assign({}, opts, { sheet: mapped.sheet });
      }
    }
    /* v6.1: 첫 진입(지역 없음) 중에는 전국 홈으로 들어가지 않고 첫 화면(#start)으로 되돌린다 */
    if (route === 'home' && store.isFirstRun()) { route = 'start'; params = {}; }
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    var st = stack();
    var cur = st[st.length - 1];
    /* v6.2: 시트가 열린 채 다른 화면으로 이동하면, 시트용 히스토리 칸을 새 화면이 대신한다 */
    if (cur && (cur.sheet || ui.sheetOpen())) {
      if (cur.sheet) {
        cur.sheet = null;
        var sn0 = snapshot(); sn0.idx = Math.max(1, currentIdx());
        try { history.replaceState(sn0, '', hashFor(cur)); } catch (e) {}
      }
      ui.closeSheet(true); ui._sheetName = null; state.sheet = null;
    }
    if (st.length) st[st.length - 1].scrollY = window.scrollY;
    /* v6.6: 떠나기 전 현재 칸의 스크롤·UI 상태를 history.state 에 확정해 둔다(뒤로 돌아올 때 그대로 복원) */
    syncHistoryState();
    var prevTop = st[st.length - 1];
    var prevUi = (opts.replace && prevTop && prevTop.route === route) ? (prevTop.ui || {}) : null;
    var entry = { route: route, params: params || {}, sheet: null, scrollY: 0, ui: {}, pid: newPid() };
    /* 같은 화면을 대체할 때(주변 분류 필터 변경)는 보던 지도 위치·줌과 검색어 초안을 이어 가고 펼침은 새 결과에 맞게 초기화 */
    if (prevUi && route === 'home') {
      if (prevUi.map) entry.ui.map = clone(prevUi.map);
      if (prevUi.q != null) entry.ui.q = prevUi.q;
    }
    if (opts.sheet) entry._sheet = opts.sheet;
    if (opts.replace) { st[st.length - 1] = entry; pushHistory(true); }
    else { st.push(entry); pushHistory(false); }
    backupSave();
    render({ scrollTop: true });
  };
  app.replace = function (route, params) { app.push(route, params, { replace: true }); };
  app.back = function () {
    syncHistoryState();
    var idx = currentIdx();
    if (idx > 1) { history.back(); return; }
    if (state.tab !== 'home') { app.switchTab('home'); return; }
    window.scrollTo({ top: 0 });
  };
  app.goHome = function () { app.switchTab('home'); };
  app.refresh = function () {
    /* v6.6: 관심 저장·비교 담기 같은 화면 갱신에서도 스크롤 위치가 튀지 않게 */
    var e = current();
    if (e) e.scrollY = Math.max(0, Math.round(window.scrollY || 0));
    render({ restore: true });
  };

  app.switchTab = function (key) {
    /* v6.1: 지역을 정하기 전(첫 진입)에는 탭(주변·혜택·관심)으로 빠져나가지 못하게 — 첫 화면으로 되돌린다 */
    if (store.isFirstRun()) {
      var homeSt = state.stacks.home;
      if (!homeSt || !homeSt.length || homeSt[homeSt.length - 1].route !== 'start') {
        state.tab = 'home';
        state.stacks.home = [{ route: 'start', params: {}, sheet: null, scrollY: 0 }];
        try { history.replaceState(snapshot(), '', hashFor(current())); } catch (e) {}
        render({ scrollTop: true });
      } else if (window.scrollY) window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!state.stacks[key] || !state.stacks[key].length) state.stacks[key] = [rootEntry(key)];
    if (state.tab === key) {
      var st = state.stacks[key];
      if (st.length > 1) { stopScrollRestore(); st.length = 1; st[0] = rootEntry(key); pushHistory(true); backupSave(); render({ scrollTop: true }); }
      else window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    /* v6.6: 떠나는 탭의 현재 칸에 스크롤·UI 상태를 기록하고(history.state), 돌아가는 탭의 마지막 화면 상태(스크롤 포함)를 그대로 복원한다 */
    syncHistoryState();
    state.tab = key;
    pushHistory(false);
    backupSave();
    render({ restore: true });
  };

  /* ── 시트 ── */
  app.openSheet = function (name, params) {
    if (!NK.sheets[name]) { ui.toast('이 기능은 아직 준비 중이에요'); return; }
    if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    syncHistoryState();
    var entry = current();
    entry.sheet = { name: name, params: params || {} };
    pushHistory(false);
    showSheet(name, params || {});
  };
  /* v6.2: 등록 없이 즉석에서 만드는 시트도 히스토리에 남긴다(뒤로가기로 닫힘) */
  app.openSheetWith = function (title, build, onClose) {
    var id = 'adhoc' + (++adhocSeq);
    app._adhoc[id] = { title: title, build: build };
    NK.sheets[id] = function (p, api) {
      ui.openSheet({ title: title, onClose: onClose || null, build: function (body) { build(body, api); } });
      ui._sheetName = id;
    };
    app.openSheet(id, {});
    return id;
  };
  app.closeSheet = function () {
    var entry = current();
    if (!entry || !entry.sheet) { ui.closeSheet(true); ui._sheetName = null; state.sheet = null; return; }
    if (closeTimer) return;
    /* 같은 틱 안에 다른 화면으로 이동하면(app.push) 예약을 취소하고 push 쪽에서 시트 칸을 정리한다 */
    closeTimer = setTimeout(function () { closeTimer = null; history.back(); }, 0);
  };
  app.closeSheetSilent = function () {
    ui.closeSheet(true); ui._sheetName = null;
    var e = current(); if (e) e.sheet = null;
    var sn = snapshot(); sn.idx = Math.max(1, currentIdx());
    try { history.replaceState(sn, '', location.hash); } catch (err) {}
    backupSave();
  };
  function showSheet(name, params) {
    var maker = NK.sheets[name];
    if (!maker) { ui.toast('이 기능은 아직 준비 중이에요'); return; }
    state.sheet = name;
    ui._sheetName = name;
    maker(params, {
      close: app.closeSheet, commit: app.commitSheet, push: app.push, openSheet: app.openSheet, openSheetWith: app.openSheetWith, entry: current()
    });
  }
  app.regionChosen = function (province, district) {
    store.clearPlace();
    store.setRegion(province, district || '', 'manual');
    store.markStarted();
    state.tab = 'home';
    state.stacks.home = [rootEntry('home')];
    ['benefits', 'fav'].forEach(function (k) { state.stacks[k] = [rootEntry(k)]; });
    ui.closeSheet(true); ui._sheetName = null; state.sheet = null;
    collapseHistoryToCurrent();
    backupSave();
    render({ scrollTop: true });
    ui.toast(store.regionLabel() + ' 기준으로 열었어요');
  };
  /* 위치로 찾은 지역 확정 — 확인 카드의 [주변 보기] */
  app.applyLocated = function (place) {
    store.setPlace(place);
    store.setRegion(place.province || '', place.district || '', 'gps');
    store.markStarted();
    var key = state.tab;   // 시트가 열린 탭 스택을 그대로 홈으로 교체
    state.tab = 'home';
    state.stacks.home = [rootEntry('home')];
    ['benefits', 'fav'].forEach(function (k) { if (k !== key) state.stacks[k] = [rootEntry(k)]; });
    ui.closeSheet(true); ui._sheetName = null; state.sheet = null;
    collapseHistoryToCurrent();
    backupSave();
    render({ scrollTop: true });
  };
  app.commitSheet = function (after) {
    app.closeSheetSilent();
    if (after) after();
  };

  /* ── 렌더 ── */
  function render(opts) {
    opts = opts || {};
    var token = ++gen;
    /* v6-10: 홈 지도 크게 보기가 열려 있으면 화면을 바꿀 때 먼저 닫아 스크롤 잠금을 푼다 */
    if (NK.v610 && NK.v610.closeExpanded) { try { NK.v610.closeExpanded(); } catch (e) {} }
    if (mapHandle) { try { mapHandle.destroy(); } catch (e) {} mapHandle = null; }
    var entry = current();
    /* v6.1: 첫 진입 중 홈(전국 66,453곳)이 열리는 경로를 막는 마지막 안전망 — 홈 대신 #start 로 되돌린다 */
    if (entry.route === 'home' && store.isFirstRun()) {
      entry = { route: 'start', params: {}, sheet: entry.sheet || null, scrollY: 0 };
      stack()[stack().length - 1] = entry;
      state.tab = 'home';
      try { history.replaceState(snapshot(), '', hashFor(entry)); } catch (e) {}
    }
    var view = document.getElementById('view');
    var title = app.TITLES[entry.route] || '동네콕';
    var chrome = { title: title, back: stack().length > 1, brand: entry.route === 'home', right: null, tabbar: true };
    if (entry.route === 'home') { chrome.brand = true; chrome.title = '동네콕'; }
    if (entry.route === 'start') { chrome.tabbar = false; chrome.brand = true; chrome.back = false; }
    var ctx = {
      params: entry.params || {}, entry: entry, route: entry.route,
      chrome: function (o) { for (var k in o) chrome[k] = o[k]; paintChrome(chrome); },
      navigate: function (route, params, o) { app.push(route, params, o); },
      replace: function (route, params) { app.push(route, params, { replace: true }); },
      back: function () { app.back(); },
      toast: ui.toast, data: data, store: store,
      openSheetWith: app.openSheetWith,
      map: function (handle) { if (mapHandle) { try { mapHandle.destroy(); } catch (e) {} } mapHandle = handle; },
      /* v6.6: 화면별 임시 상태를 히스토리 state 에 보관 — 뒤로가기·탭 복귀·새로고침에도 그대로 남는다 */
      ui: function () { return entry.ui || (entry.ui = {}); },
      saveUI: function (patch) { uiSave(entry, patch); },
      reapplyScroll: reapplyScroll,
      isCurrent: function () { return token === gen; },
      token: token
    };
    paintChrome(chrome);
    view.setAttribute('aria-busy', 'true');
    view.replaceChildren(ui.state({ loading: true, title: '불러오는 중', desc: '자료를 가져오고 있어요' }));
    if (opts.scrollTop) { stopScrollRestore(); window.scrollTo(0, 0); }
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
      if (opts.restore) startScrollRestore(entry.scrollY || 0, token);
      if (entry._sheet) { var sn = entry._sheet; delete entry._sheet; app.openSheet(sn); }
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

  /* ── v6.2: 루트 가드(뒤로가기 두 번 종료) ──
     히스토리 맨 아래에 가드 칸({nkGuard:1, idx:0})을 하나 깔고, 그 위에 화면 칸들을 쌓는다.
     홈 루트에서 뒤로가기 → 가드 칸에 닿으면 "한 번 더 누르면 종료돼요" 토스트.
       · 2.2초 안에 한 번 더 누르면: 브라우저는 이전 페이지로, Android WebView 는 canGoBack()==false 라 Activity 가 종료된다.
       · 2.2초가 지나거나 화면을 터치하면(첫 터치) 현재 루트 state 를 다시 push 해 가드를 재무장한다. */
  function isRootLike() {
    var st = stack(), e = current();
    return state.tab === 'home' && st.length === 1 && (e.route === 'home' || e.route === 'start') && !e.sheet && !ui.sheetOpen();
  }
  function armGuardForce() {
    if (!isRootLike()) return;
    var hs = history.state;
    if (hs && hs.nk) return;   // 이미 화면 칸이 가드 위에 있다
    var snap = snapshot(); snap.idx = 1;
    try { history.pushState(snap, '', hashFor(current())); } catch (e) {}
  }
  function onGuardPop() {
    /* v6-10: 홈 지도 크게 보기가 열려 있으면 뒤로가기는 그것만 닫는다 */
    if (NK.v610 && NK.v610.expanded && NK.v610.expanded()) {
      try { NK.v610.closeExpanded(); } catch (e) {}
      lastBackAt = 0;
      armGuardForce();
      return;
    }
    if (suppressGuardPop) {
      suppressGuardPop = false;
      var s0 = snapshot(); s0.idx = 1;
      try { history.pushState(s0, '', hashFor(current())); } catch (e) {}
      backupSave();
      return;
    }
    /* 인트로 팝업이 열려 있으면 뒤로가기는 팝업만 닫는다 */
    if (NK.intro && NK.intro.isOpen && NK.intro.isOpen()) {
      try { NK.intro.close(true); } catch (e) {}
      lastBackAt = 0;
      armGuardForce();
      return;
    }
    /* v6-9: 인트로 스플래시·업데이트 안내·아웃트로가 열려 있으면 뒤로가기는 그것만 닫는다 */
    if (NK.shell && NK.shell.splashActive && NK.shell.splashActive()) {
      try { NK.shell.skipSplash(); } catch (e) {}
      lastBackAt = 0;
      armGuardForce();
      return;
    }
    if (NK.shell && NK.shell.updateOpen && NK.shell.updateOpen()) {
      try { NK.shell.closeUpdate(); } catch (e) {}
      lastBackAt = 0;
      armGuardForce();
      return;
    }
    if (NK.outro && NK.outro.isOpen && NK.outro.isOpen()) {
      try { NK.outro.close(); } catch (e) {}
      lastBackAt = 0;
      armGuardForce();
      return;
    }
    var e = current();
    var rootLike = state.tab === 'home' && stack().length === 1 && (e.route === 'home' || e.route === 'start') && !e.sheet && !ui.sheetOpen();
    if (!rootLike) {
      /* 기록의 맨 아래까지 내려옴 → 홈 루트로 복귀하고 가드를 다시 세운다 */
      state.tab = 'home';
      state.stacks.home = [rootEntry(store.isFirstRun() ? 'start' : 'home')];
      state.sheet = null; ui.closeSheet(true); ui._sheetName = null;
      pushHistory(false);
      backupSave();
      render({ scrollTop: true });
      return;
    }
    /* v6-9: 안드로이드 앱(1.2.10+)에서는 루트 뒤로가기 → 종료 확인 아웃트로('잠깐, 나가실래요?').
       일반 웹 브라우저는 기존 '한 번 더 누르면 종료돼요'(2.2초)를 그대로 유지한다. */
    if (NK.outro && NK.outro.shouldShow && NK.outro.shouldShow()) {
      lastBackAt = 0;
      if (guardTimer) { clearTimeout(guardTimer); guardTimer = null; }
      try { NK.outro.show(); } catch (err) {}
      /* 아웃트로가 열린 동안 다음 뒤로가기는 시트만 닫도록 가드를 다시 세운다 */
      armGuardForce();
      return;
    }
    var now = Date.now();
    if (now - lastBackAt < 2200) {
      lastBackAt = 0;
      if (guardTimer) { clearTimeout(guardTimer); guardTimer = null; }
      try { history.back(); } catch (err) {}
      return;
    }
    lastBackAt = now;
    ui.toast('한 번 더 누르면 종료돼요');
    if (guardTimer) clearTimeout(guardTimer);
    guardTimer = setTimeout(function () {
      guardTimer = null;
      if (lastBackAt && (Date.now() - lastBackAt) >= 2100) armGuardForce();
    }, 2200);
  }
  /* 가드가 소비된 상태에서 화면을 터치하면 즉시 재무장 */
  function rearmOnTouch() {
    if (history.state && history.state.nkGuard) { lastBackAt = 0; armGuardForce(); }
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
    window.addEventListener(ev, rearmOnTouch, { capture: true, passive: true });
  });

  /* ── popstate ── */
  window.addEventListener('popstate', function (e) {
    var s = e.state;
    /* v6-10: 지도 크게 보기가 열린 채 화면 기록이 바뀌면(다른 화면으로 복귀) 먼저 닫는다.
       가드 상태로 돌아온 경우(s.nk 없음)는 아래 onGuardPop 이 닫고 가드를 다시 세운다. */
    if (s && s.nk === 1 && NK.v610 && NK.v610.expanded && NK.v610.expanded()) {
      try { NK.v610.closeExpanded(); } catch (err) {}
    }
    /* v6.6: 지금 화면을 떠나기 전에 스크롤·UI 상태를 메모리 캐시에 남긴다(하드웨어 뒤로가기는 replaceState 기회가 없다) */
    var leaving = current();
    if (leaving) { leaving.scrollY = Math.max(0, Math.round(window.scrollY || 0)); liveSave(leaving); }
    stopScrollRestore();
    if (!s || s.nkGuard || s.nk !== 1) { onGuardPop(); return; }
    var prev = current();
    var prevTab = state.tab, prevDepth = stack().length;
    var ent = clone(s.entry);
    /* 같은 칸(pid)으로 돌아오면 메모리에 남은 최신 스크롤·UI 상태를 우선 적용 */
    var lv = liveGet(ent.pid);
    if (lv) { ent.scrollY = lv.scrollY; if (lv.ui) ent.ui = clone(lv.ui); else if (!ent.ui) ent.ui = {}; }
    if (!ent.ui) ent.ui = {};
    var sameView = Boolean(prev) && prevTab === s.tab && prevDepth === s.depth && prev.route === ent.route &&
      JSON.stringify(prev.params || {}) === JSON.stringify(ent.params || {});
    var newTab = s.tab;
    var curSt = state.stacks[newTab] || [];
    var st = curSt.slice(0, s.depth);
    while (st.length < s.depth) st.push(rootEntry(newTab));
    st[s.depth - 1] = ent;
    state.stacks[newTab] = st;
    state.tab = newTab;
    var prevSheet = state.sheet;
    var newSheet = s.sheet ? s.sheet.name : null;
    state.sheet = newSheet;
    if (sameView) {
      /* 같은 화면에서 시트만 열고 닫은 경우 — 화면은 그대로 두고 시트만 바꾼다(스크롤·지도 유지) */
      if (s.sheet) {
        if (prevSheet !== newSheet || ui._sheetName !== newSheet || !ui.sheetOpen()) showSheet(newSheet, (s.sheet.params) || {});
        backupSave();
      } else {
        ui.closeSheet(true); ui._sheetName = null;
        backupSave();
        /* v6.6: 시트 닫기가 아니라 같은 화면(시트 없음)이 겹쳐 있는 중복 칸(탭 재탭 등)이면 한 칸 더 건너뛴다 */
        if (!prevSheet && !ui.sheetOpen() && typeof s.idx === 'number' && s.idx > 1) { try { history.back(); } catch (err) {} }
      }
      return;
    }
    /* 안전망: 지역을 고른 뒤 온보딩 화면으로 되돌아가지 않는다 */
    var top = current();
    if (!store.isFirstRun() && ONBOARD_ROUTES[top.route]) {
      state.tab = 'home';
      state.stacks.home = [rootEntry('home')];
      state.sheet = null; ui.closeSheet(true); ui._sheetName = null;
      try { var snapH = snapshot(); snapH.idx = typeof s.idx === 'number' ? s.idx : 1; history.replaceState(snapH, '', hashFor(current())); } catch (err) {}
      backupSave();
      render({ scrollTop: true });
      return;
    }
    if (newSheet) showSheet(newSheet, (s.sheet && s.sheet.params) || {});
    else { ui.closeSheet(true); ui._sheetName = null; }
    backupSave();
    render({ restore: true });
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
    var r = info.route, p = info.params || {};
    function home(extra) { var o = {}; for (var k in p) if (['cat','view','free','q','sort','fuel'].indexOf(k) > -1) o[k] = p[k]; return { route: 'home', params: Object.assign(o, extra || {}) }; }
    function ben(sub) { return { route: 'benefits', params: sub ? { sub: sub } : {} }; }
    function favSheet(sheet) { return { route: 'fav', params: {}, sheet: sheet || null }; }
    if (r === 'nearby') {
      var f = p.filter || 'all';
      if (f === 'parking') return home({ cat: 'parking', view: p.view === 'list' ? 'list' : 'map' });
      if (f === 'toilets') return home({ cat: 'toilets', view: p.view === 'list' ? 'list' : 'map' });
      if (f === 'shops') return home({ cat: 'shops' });
      return ben(f === 'facilities' ? '공공시설' : (f === 'rental' ? '물품 대여' : (f === 'energy' ? '에너지바우처' : '행사')));
    }
    /* ── V6.0: 탭 3개(주변·혜택·관심) — 옛 라우트·딥링크는 새 화면/시트로 안전하게 보낸다 ── */
    if (r === 'home' || r === 'fold' || r === 'start' || r === 'benefits' || r === 'fav' || r === 'settings' || r === 'about' || r === 'region' || r === 'regions' || r === 'district' || r === 'seoul' || r === 'incheon' || r === 'search' || r === 'results' || r === 'theme' || r === 'font' || r === 'privacy' || r === 'help' || r === 'external' || r === 'phone' || r === 'directions' || r === 'shops' || r === 'shopdetail' || r === 'notify' || r === 'permissionguide' || r === 'androidnotify' || r === 'saved') return { route: r, params: p };
    if (r === 'map' || r === 'list' || r === 'open' || r === 'lower' || r === 'menu' || r === 'all' || r === 'edit' || r === 'order') return home(r === 'map' || r === 'list' || r === 'open' ? { cat: p.filter || p.cat || '' } : {});
    if (r === 'parking' || r === 'parklist' || r === 'parkpin' || r === 'freepark') return home(Object.assign({ cat: 'parking', view: r === 'parking' ? 'map' : 'list' }, r === 'freepark' ? { free: '1' } : {}));
    if (r === 'toilets' || r === 'toiletsMap') return home({ cat: 'toilets' });
    if (r === 'shopsMap' || r === 'shopPins' || r === 'shopMatch' || r === 'menuFirst' || r === 'shopSelection' || r === 'filtersShop' || r === 'limits') return home({ cat: 'shops' });
    if (r === 'shopCost') return { route: 'shops', params: { q: p.q || '', budget: p.budget || '', sort: p.sort || '' } };
    if (r === 'facilities' || r === 'facilitiesMap' || r === 'spaces' || r === 'spacesMap' || r === 'spacedetail') return ben('공공시설');
    if (r === 'rental' || r === 'rentalMap' || r === 'rentalhome' || r === 'rentalAll') return ben('물품 대여');
    if (r === 'energy' || r === 'energyMap' || r === 'energySearch' || r === 'energyEmpty' || r === 'energyNoGeo' || r === 'mapOnly') return ben('에너지바우처');
    if (r === 'care' || r === 'careMap' || r === 'carePins' || r === 'directoryEmpty') return ben('아이돌봄');
    if (r === 'culture' || r === 'cultureMap' || r === 'culturePins') return ben('문화누리');
    if (r === 'sports' || r === 'sportsMap' || r === 'sportsPins') return ben('스포츠강좌');
    if (r === 'use') { var uk = p.k || 'childcare'; return ben(uk === 'culture' ? '문화누리' : (uk === 'sports' ? '스포츠강좌' : '아이돌봄')); }
    if (r === 'usemap') { var umk = p.k || 'childcare'; return ben(umk === 'culture' ? '문화누리' : (umk === 'sports' ? '스포츠강좌' : '아이돌봄')); }
    if (r === 'usedetail') { var udk = p.k || 'childcare'; return { route: udk === 'culture' ? 'cultureDetail' : (udk === 'sports' ? 'sportsDetail' : 'place'), params: { k: udk, id: p.id || '' } }; }
    if (r === 'events' || r === 'festival' || r === 'upcoming' || r === 'freeevents' || r === 'eventmap') return ben('행사');
    if (r === 'classes' || r === 'freeclass' || r === 'classfilter' || r === 'dates') return ben('강좌');
    if (r === 'support' || r === 'gov' || r === 'govMine' || r === 'govToday' || r === 'govYouth' || r === 'youth' || r === 'youthEmpty') return ben('지원금');
    if (r === 'business') return ben('사업자 지원');
    if (r === 'training') return ben('직업훈련');
    if (r === 'manual' || r === 'supportProviders') return ben('제도 매뉴얼');
    if (r === 'deadlines') return ben('마감 임박');
    if (r === 'prefs' || r === 'newsprefs' || r === 'prefsOff' || r === 'topicSix' || r === 'news' || r === 'mainNoFeed' || r === 'newsOff' || r === 'free') return ben(null);
    if (r === 'keywords' || r === 'conditions' || r === 'situation' || r === 'situationReset') return favSheet('v6conditions');
    if (r === 'benefitalerts' || r === 'changes') return favSheet('v6alerts');
    if (r === 'fav' || r === 'favplace' || r === 'places' || r === 'favnews' || r === 'favsupport' || r === 'favshops' || r === 'favShop' || r === 'directoryFav' || r === 'unsave') return { route: 'fav', params: p };
    if (r === 'loc' || r === 'denied' || r === 'gpsfail' || r === 'locfound' || r === 'mainGps') return { route: 'home', params: {}, sheet: 'v6locate' };
    if (r === 'pin') { var pc = p.cat || 'facilities'; return { route: data.detailRouteFor(pc), params: { cat: pc, id: p.id || '' } }; }
    if (r === 'noContact' || r === 'changedRegion') return { route: r === 'changedRegion' ? 'region' : 'detail', params: p };
    if (r === 'addressSearch') return { route: 'directions', params: { name: p.name || '', address: p.address || '', cat: 'facilities', id: p.id || '' } };
    if (r === 'manualdetail' || r === 'manualDetail') return { route: 'manualdetail', params: p };
    if (r === 'shopGeo' || r === 'shopSecond' || r === 'shopThird') return { route: 'shopdetail', params: { cat: 'shops', id: p.id || '' } };
    if (r === 'part' || r === 'partial' || r === 'noLocation') return home();
    if (r === 'providers') return ben('지원금');
    return { route: r, params: p };
  }
  function boot() {
    var info = parseHash();
    if (!info) {
      if (store.isFirstRun() && !store.wasStarted()) info = { route: 'start', params: {} };
      else info = { route: 'home', params: {} };
    } else { var raw = info; info = legacy(info); if (raw.route === 'start') info = { route: 'start', params: info.params || {} }; }
    var route = info.route;
    /* V6.0: 지역이 이미 있으면 #start 는 다시 보여 주지 않는다 (최초 1회만) */
    if (route === 'start' && !store.isFirstRun()) { route = 'home'; info.params = {}; }
    /* v6.1: 첫 진입(지역 없음) 중에는 #home 으로 시작해도 #start 로 — 딸린 시트(예: #loc)는 그대로 연다 */
    if (route === 'home' && store.isFirstRun()) { route = 'start'; info.params = {}; }
    if (route !== 'start' && !NK.screens[route]) { route = 'home'; info.params = {}; }
    var tabKey = ROOT_OF[route] ? route : (BENEFIT_ROUTES.indexOf(route) > -1 ? 'benefits' : 'home');
    state.tab = tabKey;
    var entry = { route: route, params: info.params || {}, sheet: null, scrollY: 0, ui: {}, pid: newPid() };
    /* v6.6: 새로고침·웹뷰 재생성 직후에도 탭별 스택과 화면 상태(필터·펼침·지도·스크롤)를 되살린다(주소가 같은 백업만) */
    var bk = (route !== 'start') ? backupLoad() : null;
    var restored = false;
    if (bk) {
      /* v6.6: 주소가 어떤 탭의 스택 꼭대기와 같은지 먼저 찾는다(상세 화면 새로고침 포함) */
      var wantTab = null;
      ['home', 'benefits', 'fav'].forEach(function (k) {
        var arr = bk.stacks && bk.stacks[k];
        if (wantTab || !arr || !arr.length) return;
        var tp = arr[arr.length - 1];
        if (tp && tp.route === route && JSON.stringify(tp.params || {}) === JSON.stringify(info.params || {})) wantTab = k;
      });
      if (wantTab) {
        var okTabs = ['home', 'benefits', 'fav'].every(function (k) {
          var arr = bk.stacks[k];
          if (!arr || !arr.length) { bk.stacks[k] = [rootEntry(k)]; return true; }
          return arr.every(function (e) { return e && e.route && NK.screens[e.route] && e.route !== 'start'; });
        });
        if (okTabs) {
          ['home', 'benefits', 'fav'].forEach(function (k) {
            bk.stacks[k] = bk.stacks[k].map(function (e) {
              return { route: e.route, params: e.params || {}, sheet: null, scrollY: e.scrollY || 0, ui: e.ui || {}, pid: e.pid || newPid() };
            });
          });
          state.tab = wantTab;
          state.stacks.home = bk.stacks.home; state.stacks.benefits = bk.stacks.benefits; state.stacks.fav = bk.stacks.fav;
          restored = true;
        }
      }
    }
    if (!restored) {
      state.stacks[tabKey] = [rootEntry(tabKey)];
      if (route === 'benefits' && info.params && info.params.sub) {
        /* v6.2: 혜택 하위 분류 딥링크는 [혜택 타일 그리드, 하위 목록] 두 칸으로 — 뒤로가기 시 타일 그리드로 */
        state.stacks[tabKey].push(entry);
      } else if (route !== ROOT_OF[tabKey]) state.stacks[tabKey].push(entry);
      else state.stacks[tabKey][0] = entry;
    }
    tabKey = state.tab;
    /* v6.2: 히스토리 맨 아래에 가드 칸을 깔고, 현재 탭 스택만큼 화면 칸을 쌓는다 */
    try { history.replaceState({ nkGuard: 1, idx: 0 }, '', location.pathname + location.search); } catch (e) {}
    var stB = state.stacks[tabKey];
    for (var i = 0; i < stB.length; i++) {
      var snapI = { nk: 1, tab: tabKey, depth: i + 1, entry: clone(stB[i]), sheet: stB[i].sheet ? clone(stB[i].sheet) : null, idx: i + 1 };
      try { history.pushState(snapI, '', hashFor(stB[i])); } catch (e) {}
    }
    backupSave();
    render(restored ? { restore: true } : {});
    if (info.sheet) { var ps = info.sheet; setTimeout(function () { app.openSheet(ps); }, 60); }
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
