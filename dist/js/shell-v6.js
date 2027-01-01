/* 동네콕 V6.9 — 앱 셸: 인트로(스플래시) · 앱 업데이트 안내 · 아웃트로(앱 종료 확인)
   · 인트로: 세션당 1회. 딥 그린 전체 화면(앱 아이콘 + '동네콕' + 슬로건) → 약 1.1초 뒤 페이드아웃.
             탭·클릭·키 입력이면 즉시 건너뛰고, prefers-reduced-motion 이면 움직임 없이 짧게 보여 준다.
             sessionStorage('dongnekok.splash.v1') 로 뒤로가기·새로고침·탭 왕복에서 반복되지 않는다.
   · 업데이트 안내: 안드로이드 앱(브리지 GonggongmoaBridge.appVersion())에서만 접속 시
             data/app-version.json(앱 WebView 는 1.2.9+ LiveData 가 서버에서 실시간 조회, 실패 시 번들 자산)을 받아
             현재 versionCode < latestVersionCode 이면 '새 버전' 안내를 띄운다.
             '플레이 스토어에서 업데이트' → https Play 주소(앱에서는 외부 브라우저/플레이 스토어로 열림),
             '나중에' → sessionStorage 에만 기록해 다음 앱 실행 때 다시 안내한다.
             ※ 앞으로 새 앱 버전을 낼 때는 서버 dist/data/app-version.json 숫자만 올리면 전 사용자에게 즉시 뜬다.
   · 아웃트로: 앱 루트(히스토리 맨 아래)에서 뒤로가기 → '잠깐, 나가실래요?' 종료 확인.
             '계속 보기' → 닫고 앱 유지, '앱 종료' → GonggongmoaBridge.exitApp() (1.2.10+).
             일반 웹 브라우저에서는 업데이트 안내·아웃트로를 띄우지 않는다(기존 '한 번 더 누르면 종료돼요' 유지). */
(function () {
  var NK = window.NK = window.NK || {};
  var h = NK.h, icon = NK.icon;

  function bridge() { try { return window.GonggongmoaBridge || null; } catch (e) { return null; } }
  function inApp() { var b = bridge(); return Boolean(b && typeof b.appVersion === 'function'); }
  function appVersionName() {
    var b = bridge();
    try { return (b && typeof b.appVersion === 'function') ? String(b.appVersion() || '') : ''; } catch (e) { return ''; }
  }
  function appVersionCode() {
    var b = bridge();
    try {
      if (b && typeof b.appVersionCode === 'function') {
        var n = Number(b.appVersionCode());
        if (isFinite(n) && n > 0) return n;
      }
    } catch (e) {}
    return 0;
  }
  function parseVer(s) {
    var m = String(s || '').match(/(\d+)\.(\d+)\.(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  function verLess(a, b) {
    for (var i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] < b[i]; }
    return false;
  }
  function reducedMotion() {
    try { return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  /* ══════════ 1. 인트로(스플래시) ══════════ */
  /* 마크업(#v69Splash)은 index.html 에 있어 첫 페인트부터 보인다. 여기서는 약 1.1초 뒤 페이드아웃하고 제거만 한다. */
  var SPLASH_KEY = 'dongnekok.splash.v1';
  var SPLASH_MS = 1100;        /* 보이는 시간(약 1.1초) */
  var SPLASH_FADE_MS = 460;    /* 페이드아웃 길이 */
  var splashEl = null, splashTimer = null, splashPending = null;

  function splashActive() { return Boolean(splashEl); }

  function finishSplash() {
    if (!splashEl) return;
    if (splashTimer) { clearTimeout(splashTimer); splashTimer = null; }
    var el = splashEl;
    splashEl = null;
    var dur = reducedMotion() ? 0 : SPLASH_FADE_MS;
    el.classList.add('out');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, dur + 40);
    /* 스플래시 뒤에 첫 방문 인트로 팝업(v6.2)·대기 중이던 업데이트 안내를 이어서 보여 준다 */
    setTimeout(function () {
      if (NK.intro && NK.intro.maybeShow) { try { NK.intro.maybeShow(); } catch (e) {} }
      var fn = splashPending; splashPending = null;
      if (fn) { try { fn(); } catch (e) {} }
    }, dur + 80);
  }
  function skipSplash() { finishSplash(); }

  function startSplash() {
    var el = document.getElementById('v69Splash');
    if (!el) return;
    if (ssGet(SPLASH_KEY) === '1') { if (el.parentNode) el.parentNode.removeChild(el); return; }
    ssSet(SPLASH_KEY, '1');
    el.addEventListener('click', skipSplash);
    el.addEventListener('keydown', skipSplash);
    splashEl = el;
    splashTimer = setTimeout(finishSplash, reducedMotion() ? 800 : SPLASH_MS);
  }

  /* 스플래시가 떠 있으면 끝난 뒤에 실행 */
  function afterSplash(fn) {
    if (splashActive()) { splashPending = fn; return; }
    fn();
  }

  /* ══════════ 2. 앱 업데이트 안내 ══════════ */
  var UPD_DISMISS_KEY = 'dongnekok.update.dismissed';   /* sessionStorage — 다음 앱 실행(새 세션) 때 다시 안내 */
  var VERSION_URL = 'data/app-version.json';
  var PLAY_URL = 'https://play.google.com/store/apps/details?id=io.github.aristanetwork.alttuljido';
  var updChecked = false, updChecking = false, updEl = null, updInfo = null;

  function updateOpen() { return Boolean(updEl); }

  function openStore(url) {
    var target = url || PLAY_URL;
    /* 앱 WebView 는 window.open(onCreateWindow 없음) 대신 location 이동 → MainActivity 가 외부 앱(플레이 스토어)으로 넘긴다 */
    if (inApp()) { try { window.location.href = target; return; } catch (e) {} }
    try { window.open(target, '_blank', 'noopener,noreferrer'); } catch (e) { try { window.location.href = target; } catch (e2) {} }
  }

  function buildUpdate(d) {
    var back = h('div', { class: 'v69-updback', id: 'v69UpdBack', attrs: { role: 'presentation' } });
    var box = h('div', { class: 'v69-updbox', id: 'v69UpdBox', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'v69UpdTitle', 'aria-describedby': 'v69UpdMsg', tabindex: '-1' } });
    box.appendChild(h('p', { class: 'v69-upd-kicker' }, h('span', { class: 'v69-upd-dot', attrs: { 'aria-hidden': 'true' } }), '새 버전 ' + d.latestName));
    box.appendChild(h('h2', { id: 'v69UpdTitle', text: d.title || '동네콕이 새로워졌어요' }));
    if (d.highlights && d.highlights.length) {
      var ul = h('ul', { class: 'v69-upd-list', id: 'v69UpdMsg' });
      d.highlights.forEach(function (it) {
        if (it && typeof it === 'object') ul.appendChild(h('li', {}, h('b', { text: String(it.title || '') }), (it.title && it.desc) ? ' ' : '', h('span', { text: String(it.desc || '') })));
        else ul.appendChild(h('li', {}, h('span', { text: String(it) })));
      });
      box.appendChild(ul);
    } else {
      box.appendChild(h('p', { class: 'v69-upd-msg', id: 'v69UpdMsg', text: d.message || '새 버전에서 개선된 내용을 확인해 보세요.' }));
    }
    var go = h('button', { type: 'button', class: 'btn-primary v69-upd-go', text: '플레이 스토어에서 업데이트' });
    go.addEventListener('click', function () { openStore(d.storeUrl); });
    box.appendChild(go);
    if (!d.forced) {
      var later = h('button', { type: 'button', class: 'v69-upd-later', text: '나중에' });
      later.addEventListener('click', function () { closeUpdate(true); });
      box.appendChild(later);
    }
    back.appendChild(box);
    back.addEventListener('click', function (ev) { if (ev.target === back) closeUpdate(true); });
    return back;
  }

  function showUpdate(d) {
    if (updEl) return;
    updInfo = d;
    var el = buildUpdate(d);
    el._keyHandler = function (ev) { if (ev.key === 'Escape' && updEl === el) { ev.preventDefault(); closeUpdate(true); } };
    document.addEventListener('keydown', el._keyHandler);
    document.body.appendChild(el);
    updEl = el;
    requestAnimationFrame(function () { if (updEl === el) el.classList.add('on'); });
    try { var b = el.querySelector('.v69-updbox'); if (b) b.focus({ preventScroll: true }); } catch (e) {}
  }

  function closeUpdate(remember) {
    if (!updEl) return;
    var el = updEl;
    updEl = null;
    if (remember && updInfo) ssSet(UPD_DISMISS_KEY, String(updInfo.key || ''));
    if (el._keyHandler) { try { document.removeEventListener('keydown', el._keyHandler); } catch (e) {} }
    el.classList.remove('on');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, reducedMotion() ? 0 : 240);
  }

  function decideUpdate(j) {
    if (!j || typeof j !== 'object') return;
    var latestCode = Number(j.latestVersionCode) || 0;
    var latestName = String(j.latestVersionName || '');
    var curCode = appVersionCode();
    var curName = appVersionName();
    var outdated = false;
    if (curCode > 0 && latestCode > 0) outdated = curCode < latestCode;
    else { var a = parseVer(curName), b = parseVer(latestName); if (a && b) outdated = verLess(a, b); }
    if (!outdated) return;
    var key = String(latestCode || latestName);
    if (ssGet(UPD_DISMISS_KEY) === key) return;   /* 이번 세션에 '나중에'를 누른 같은 버전이면 건너뛴다 */
    var minCode = Number(j.minVersionCode) || 0;
    var d = {
      key: key, latestName: latestName || curName, latestCode: latestCode,
      storeUrl: String(j.storeUrl || PLAY_URL), title: String(j.title || '동네콕이 새로워졌어요'),
      message: String(j.message || ''), highlights: Array.isArray(j.highlights) ? j.highlights : null,
      forced: minCode > 0 && curCode > 0 && curCode < minCode,
      curCode: curCode, curName: curName
    };
    afterSplash(function () { showUpdate(d); });
  }

  function checkUpdate() {
    if (!inApp() || updChecked) return;
    updChecked = true;
    updChecking = true;
    var url = VERSION_URL + '?t=' + Date.now();
    try {
      fetch(url, { cache: 'no-store' }).then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (j) { updChecking = false; decideUpdate(j); })
        .catch(function () { updChecking = false; });
    } catch (e) { updChecking = false; }
  }

  /* ══════════ 3. 아웃트로(앱 종료 확인) ══════════ */
  var outroEl = null;

  function outroShouldShow() {
    var b = bridge();
    return Boolean(b && typeof b.exitApp === 'function');   /* 1.2.10+ 앱에서만 (그 전 앱은 기존 두 번 종료 유지) */
  }
  function outroOpen() { return Boolean(outroEl); }

  function exitApp() {
    var b = bridge();
    if (b && typeof b.exitApp === 'function') { try { b.exitApp(); return; } catch (e) {} }
    try { window.history.back(); } catch (e) {}
  }

  function buildOutro() {
    var back = h('div', { class: 'v69-outroback', id: 'v69OutroBack', attrs: { role: 'presentation' } });
    var card = h('div', { class: 'v69-outrocard', id: 'v69OutroCard', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'v69OutroTitle', 'aria-describedby': 'v69OutroDesc', tabindex: '-1' } });
    card.appendChild(h('div', { class: 'v69-outro-badge', attrs: { 'aria-hidden': 'true' } },
      h('img', { class: 'v69-outro-icon', attrs: { src: 'goodprice/icon-192.png', alt: '', width: '64', height: '64', draggable: 'false' } })));
    card.appendChild(h('h2', { id: 'v69OutroTitle', text: '잠깐, 나가실래요?' }));
    card.appendChild(h('p', { id: 'v69OutroDesc', class: 'v69-outro-desc', text: '오늘도 좋은 하루 되세요!' }));
    var stay = h('button', { type: 'button', class: 'btn-primary v69-outro-stay', text: '계속 보기' });
    stay.addEventListener('click', function () { closeOutro(); });
    card.appendChild(stay);
    var exit = h('button', { type: 'button', class: 'v69-outro-exit', text: '앱 종료' });
    exit.addEventListener('click', exitApp);
    card.appendChild(exit);
    back.appendChild(card);
    back.addEventListener('click', function (ev) { if (ev.target === back) closeOutro(); });
    return back;
  }

  function showOutro() {
    if (outroEl) return;
    var el = buildOutro();
    el._keyHandler = function (ev) { if (ev.key === 'Escape' && outroEl === el) { ev.preventDefault(); closeOutro(); } };
    document.addEventListener('keydown', el._keyHandler);
    document.body.appendChild(el);
    outroEl = el;
    requestAnimationFrame(function () { if (outroEl === el) el.classList.add('on'); });
    try { var c = el.querySelector('.v69-outrocard'); if (c) c.focus({ preventScroll: true }); } catch (e) {}
  }

  function closeOutro() {
    if (!outroEl) return;
    var el = outroEl;
    outroEl = null;
    if (el._keyHandler) { try { document.removeEventListener('keydown', el._keyHandler); } catch (e) {} }
    el.classList.remove('on');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, reducedMotion() ? 0 : 240);
  }

  /* ══════════ 공개 API ══════════ */
  NK.shell = {
    splashActive: splashActive,
    skipSplash: skipSplash,
    updateOpen: updateOpen,
    closeUpdate: function () { closeUpdate(true); },
    inApp: inApp
  };
  NK.outro = {
    isOpen: outroOpen,
    show: showOutro,
    close: closeOutro,
    shouldShow: outroShouldShow,
    exit: exitApp
  };

  /* ══════════ 시작 ══════════ */
  function start() {
    startSplash();
    checkUpdate();
  }
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
