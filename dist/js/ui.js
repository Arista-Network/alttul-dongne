/* 동네콕 V4 — 공용 UI 컴포넌트 (탑바·탭바·행·세그먼트·상태·지도·시트·토스트) */
(function () {
  var NK = window.NK;
  var h = NK.h, icon = NK.icon, U = NK.util;
  var ui = NK.ui = {};

  ui.CATS = {
    parking: { label: '주차장', route: 'parking', icon: 'pin' },
    toilets: { label: '화장실', route: 'toilets', icon: 'pin' },
    facilities: { label: '공공시설', route: 'facilities', icon: 'pin' },
    shops: { label: '착한가격', route: 'shops', icon: 'pin' },
    events: { label: '행사·강좌', route: 'events', icon: 'calendar' },
    support: { label: '지원사업', route: 'support', icon: 'tag' },
    rental: { label: '물품 대여', route: 'rental', icon: 'pin' },
    free: { label: '무료 이용', route: 'free', icon: 'pin' }
  };
  /* V6.0: 하단 3탭 — 주변 · 혜택 · 관심 */
  ui.TABS = [
    { key: 'home', label: '주변', icon: 'pin', route: 'home' },
    { key: 'benefits', label: '혜택', icon: 'tag', route: 'benefits' },
    { key: 'fav', label: '관심', icon: 'heart', route: 'fav' }
  ];

  /* 카테고리 그림(벡터 자리 — 배포 전 라이선스 일러스트로 교체) */
  var ART = {
    parking: '<svg viewBox="0 0 88 66" aria-hidden="true"><rect x="22" y="6" width="44" height="44" rx="11" fill="#1f6fe5"/><rect x="27" y="11" width="34" height="34" rx="7" fill="#3f8bf5"/><path d="M38 41V17h10a7.5 7.5 0 0 1 0 15h-6" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><rect x="42" y="50" width="5" height="12" fill="#8b98ab"/><path d="M14 62c2-7 8-9 13-7 1-5 6-8 11-6 3-4 9-4 12 0 4-1 8 1 9 5 5-1 9 2 10 8z" fill="#7cc47f"/></svg>',
    toilets: '<svg viewBox="0 0 88 66" aria-hidden="true"><rect x="18" y="8" width="52" height="46" rx="10" fill="#f3f6fb" stroke="#c9d3e2" stroke-width="2"/><circle cx="33" cy="20" r="5" fill="#2d6cdf"/><path d="M33 27c-6 0-9 4-9 10v12h5V37h1v12h6V37h1v12h5V37c0-6-3-10-9-10z" fill="#2d6cdf"/><circle cx="55" cy="20" r="5" fill="#e95a86"/><path d="M55 27c-5 0-8 3-9 8l-2 14h7V38h1v11h6V38h1v11h7l-2-14c-1-5-4-8-9-8z" fill="#e95a86"/><rect x="43" y="6" width="4" height="10" rx="2" fill="#a9b5c6"/></svg>',
    facilities: '<svg viewBox="0 0 88 66" aria-hidden="true"><path d="M10 62h68v-4H10z" fill="#b9c4d4"/><path d="M16 26h56v30H16z" fill="#e8eef7"/><path d="M44 8l30 16H14z" fill="#c3d0e2"/><path d="M44 8l20 16H24z" fill="#dbe4f0"/><rect x="20" y="30" width="8" height="26" fill="#f7fafd"/><rect x="34" y="30" width="8" height="26" fill="#f7fafd"/><rect x="46" y="30" width="8" height="26" fill="#f7fafd"/><rect x="60" y="30" width="8" height="26" fill="#f7fafd"/><rect x="42" y="44" width="12" height="12" rx="2" fill="#8b98ab"/><rect x="44" y="4" width="3" height="12" fill="#8b98ab"/><path d="M47 4c6 0 9 2 13 4-4 3-8 4-13 4z" fill="#e5484d"/><path d="M10 62c2-6 7-8 12-6 1-5 6-7 10-5 3-4 9-4 12 0 4-1 8 1 9 5 5-1 9 2 10 8z" fill="#7cc47f"/></svg>',
    shops: '<svg viewBox="0 0 88 66" aria-hidden="true"><path d="M14 36c0 14 12 24 30 24s30-10 30-24z" fill="#8a5a2b"/><path d="M18 40c2 11 12 18 26 18s24-7 26-18z" fill="#a56c33"/><path d="M16 34c6 2 18 4 28 4s22-2 28-4c-1-6-6-9-12-8-4-8-14-8-18 0-6-1-12 2-14 8z" fill="#fbfaf4"/><circle cx="34" cy="30" r="2" fill="#f0a33a"/><circle cx="44" cy="27" r="2" fill="#f0a33a"/><circle cx="53" cy="31" r="2" fill="#f0a33a"/><path d="M20 10l4 4M68 10l-4 4" stroke="#d7dfea" stroke-width="2" stroke-linecap="round"/></svg>',
    events: '<svg viewBox="0 0 88 66" aria-hidden="true"><ellipse cx="40" cy="34" rx="30" ry="24" fill="#f2c53d"/><ellipse cx="40" cy="34" rx="24" ry="18" fill="#f7d768"/><circle cx="26" cy="24" r="5" fill="#38a169"/><circle cx="43" cy="20" r="5" fill="#e95a86"/><circle cx="32" cy="40" r="5" fill="#2d6cdf"/><path d="M52 44L72 14l5 3-20 30z" fill="#b0632b"/><path d="M72 14c3-4 8-4 10-1-2 4-6 6-11 4z" fill="#e5484d"/><circle cx="53" cy="46" r="5" fill="#d94b3d"/></svg>',
    support: '<svg viewBox="0 0 88 66" aria-hidden="true"><rect x="20" y="10" width="48" height="50" rx="7" fill="#e8a33c"/><rect x="24" y="14" width="40" height="42" rx="4" fill="#fdfaf3"/><rect x="32" y="5" width="24" height="12" rx="4" fill="#6f86ad"/><path d="M31 26l4 4 7-8M31 38l4 4 7-8M31 50l4 4 7-8" fill="none" stroke="#2f9e5f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><rect x="47" y="25" width="13" height="3" rx="1.5" fill="#cfd8e6"/><rect x="47" y="37" width="13" height="3" rx="1.5" fill="#cfd8e6"/><rect x="47" y="49" width="13" height="3" rx="1.5" fill="#cfd8e6"/></svg>',
    rental: '<svg viewBox="0 0 88 66" aria-hidden="true"><path d="M10 30l18-10 14 6 14-6 22 10v8H10z" fill="#2563c9"/><rect x="10" y="34" width="68" height="24" rx="6" fill="#1d4fa8"/><rect x="38" y="34" width="12" height="10" rx="2" fill="#e8eef7"/><circle cx="38" cy="46" r="3" fill="#f2c53d"/><path d="M28 58v6M60 58v6" stroke="#8b98ab" stroke-width="5" stroke-linecap="round"/></svg>',
    free: '<svg viewBox="0 0 88 66" aria-hidden="true"><rect x="14" y="22" width="60" height="36" rx="8" fill="#2f9e5f"/><rect x="14" y="22" width="60" height="12" fill="#38b06c"/><rect x="39" y="22" width="10" height="36" fill="#f7d768"/><path d="M44 22c-6-10-18-8-16 0M44 22c6-10 18-8 16 0" fill="none" stroke="#f7d768" stroke-width="5" stroke-linecap="round"/></svg>'
  };
  ui.art = function (key) { var s = ART[key] || ART.parking; var d = document.createElement('div'); d.innerHTML = s; return d.firstChild; };

  ui.logo = function () {
    var d = document.createElement('div');
    d.innerHTML = '<svg class="brand-logo" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#00773b"/><g transform="scale(0.09375)"><path d="M256 96 Q263 96 269 102 L412 239 Q427 253 419 265 Q414 274 403 274 L381 274 Q376 274 376 281 L376 374 Q376 402 348 402 L164 402 Q136 402 136 374 L136 281 Q136 274 131 274 L109 274 Q98 274 93 265 Q85 253 100 239 L243 102 Q249 96 256 96 Z" fill="#ffffff"/><path d="M256 210 C222.9 210 196 236.9 196 270 C196 318 238 364 256 384 C274 364 316 318 316 270 C316 236.9 289.1 210 256 210 Z" fill="#00773b"/><circle cx="256" cy="274" r="22" fill="#ffffff"/></g></svg>';
    return d.firstChild;
  };

  /* 행 컴포넌트 */
  ui.row = function (o) {
    var btn = h('button', { type: 'button', class: 'row' + (o.className ? ' ' + o.className : ''), on: o.onClick ? { click: o.onClick } : null, aria: o.aria || null });
    if (o.icon) btn.appendChild(h('span', { class: 'row-ic' }, typeof o.icon === 'string' ? icon(o.icon) : o.icon));
    var main = h('span', { class: 'row-main' });
    main.appendChild(h('span', { class: 'row-title', text: o.title }));
    if (o.sub) main.appendChild(h('span', { class: 'row-sub', text: o.sub }));
    btn.appendChild(main);
    if (o.html) btn.appendChild(h('span', { class: 'row-html', html: o.html }));
    if (o.chev !== false) btn.appendChild(icon('arrow', 'chev'));
    return btn;
  };
  ui.linkRow = function (o) {
    var btn = h('button', { type: 'button', class: 'link-row' + (o.className ? ' ' + o.className : ''), on: o.onClick ? { click: o.onClick } : null });
    if (o.icon) btn.appendChild(h('span', { class: 'row-ic' }, icon(o.icon)));
    var main = h('span', { class: 'row-main' });
    main.appendChild(h('span', { class: 'row-title', text: o.title }));
    if (o.sub) main.appendChild(h('span', { class: 'row-sub', text: o.sub }));
    btn.appendChild(main);
    if (o.chev !== false) btn.appendChild(icon('arrow', 'chev'));
    return btn;
  };
  ui.sectionHead = function (title, link, onLink) {
    var head = h('div', { class: 'section-head' }, h('h2', { text: title }));
    if (link) {
      var b = h('button', { type: 'button', class: 'link' }, link, icon('arrow'));
      b.style.minHeight = '40px';
      if (onLink) b.addEventListener('click', onLink);
      head.appendChild(b);
    }
    return head;
  };
  ui.seg = function (items, active, onPick, label, opts) {
    var wrap = h('div', { class: 'seg' + (items.length === 2 ? ' two' : '') + (opts && opts.track ? ' track' : ''), role: 'tablist', 'aria-label': label || '보기 선택' });
    items.forEach(function (it) {
      var key = typeof it === 'string' ? it : it.key, text = typeof it === 'string' ? it : it.label;
      var b = h('button', { type: 'button', role: 'tab', text: text, attrs: { 'aria-selected': String(key === active), 'aria-pressed': String(key === active) } });
      b.addEventListener('click', function () { if (key !== active) { NK.store.vibrate(8); onPick(key); } });
      wrap.appendChild(b);
    });
    return wrap;
  };
  ui.chips2 = function (items, active, onPick) {
    var wrap = h('div', { class: 'chips-2', role: 'group' });
    items.forEach(function (it) {
      var b = h('button', { type: 'button', text: it.label, attrs: { 'aria-pressed': String(it.key === active) } });
      b.addEventListener('click', function () { onPick(it.key); });
      wrap.appendChild(b);
    });
    return wrap;
  };
  ui.checkRow = function (o) {
    var btn = h('button', { type: 'button', class: 'check-row', attrs: o.role ? { role: o.role, 'aria-checked': String(Boolean(o.checked)) } : { 'aria-pressed': String(Boolean(o.checked)) } });
    if (o.icon) btn.appendChild(h('span', { class: 'row-ic' }, icon(o.icon)));
    var main = h('span', { class: 'row-main' });
    main.appendChild(h('span', { class: 'row-title', text: o.title }));
    if (o.sub) main.appendChild(h('span', { class: 'row-sub', text: o.sub }));
    btn.appendChild(main);
    if (o.kind === 'switch') btn.appendChild(h('span', { class: 'switch' + (o.checked ? ' on' : ''), attrs: { 'aria-hidden': 'true' } }));
    else if (o.kind === 'chevron') btn.appendChild(icon('arrow', 'chev'));
    else btn.appendChild(h('span', { class: 'checkmark' + (o.checked ? ' yes' : '') }, o.checked ? icon('check') : null));
    if (o.onClick) btn.addEventListener('click', o.onClick);
    return btn;
  };
  ui.state = function (o) {
    var wrap = h('div', { class: 'state' });
    wrap.appendChild(h('div', { class: 'state-ic' }, o.loading ? h('span', { class: 'loading-dots' }, h('i'), h('i'), h('i')) : icon(o.icon || 'info')));
    wrap.appendChild(h('h2', { text: o.title }));
    if (o.desc) wrap.appendChild(h('p', { text: o.desc }));
    if (o.actions && o.actions.length) {
      var acts = h('div', { class: 'actions' });
      o.actions.forEach(function (a) {
        var b = h('button', { type: 'button', class: a.primary ? 'btn-primary' : 'btn-outline', text: a.label });
        if (a.onClick) b.addEventListener('click', a.onClick);
        acts.appendChild(b);
      });
      wrap.appendChild(acts);
    }
    return wrap;
  };
  ui.guide = function (text) { return h('div', { class: 'guide-box', text: text }); };

  /* 토스트 (action: {label, onClick} — 삭제 취소 등) */
  ui.toast = function (message, action) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var t = h('div', { class: 'toast', role: 'status' });
    t.appendChild(h('span', { text: message }));
    var ms = 2600;
    if (action && action.label && typeof action.onClick === 'function') {
      var b = h('button', { type: 'button', class: 'toast-action', text: action.label });
      b.addEventListener('click', function () { try { action.onClick(); } catch (e) {} if (t.parentNode) t.parentNode.removeChild(t); });
      t.appendChild(b);
      t.classList.add('has-action');
      ms = 4200;
    }
    root.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, ms);
  };

  /* 탑바 */
  var topbar = null, tabbar = null;
  ui.renderTopbar = function (cfg) {
    topbar = document.getElementById('topbar');
    topbar.replaceChildren();
    var inner = h('div', { class: 'topbar-inner' });
    if (cfg.back) {
      var back = h('button', { type: 'button', class: 'back', aria: { label: '뒤로' }, attrs: { title: '뒤로' } }, icon('back'));
      back.addEventListener('click', cfg.back);
      inner.appendChild(back);
    }
    if (cfg.brand) {
      var brand = h('div', { class: 'brand' }, ui.logo(), h('h1', { text: cfg.title || '동네콕' }));
      var brandBtn = h('button', { type: 'button', class: 'brand', aria: { label: '동네콕 홈' }, on: cfg.onBrand ? { click: cfg.onBrand } : null }, ui.logo(), h('h1', { text: cfg.title || '동네콕' }));
      brandBtn.style.background = 'transparent';
      inner.appendChild(brandBtn);
      inner.appendChild(h('span', { class: 'grow' }));
    } else {
      inner.appendChild(h('div', { class: 'title', role: 'heading', attrs: { 'aria-level': '1' }, text: cfg.title || '' }));
    }
    if (cfg.showRegion !== false) {
      var regionBtn = h('button', { type: 'button', class: 'region-btn', aria: { label: '지역 선택 ' + NK.store.regionLabel() } }, h('span', { id: 'topRegion', text: NK.store.regionLabel() }), icon('down'));
      regionBtn.addEventListener('click', cfg.onRegion);
      inner.appendChild(regionBtn);
    }
    if (cfg.right === 'home') {
      var homeBtn = h('button', { type: 'button', class: 'text-btn', text: '홈', aria: { label: '홈으로' } });
      homeBtn.addEventListener('click', cfg.onHome);
      inner.appendChild(homeBtn);
    } else {
      var gear = h('button', { type: 'button', class: 'icon-btn', aria: { label: '설정' }, attrs: { title: '설정' } }, icon('settings'));
      gear.addEventListener('click', cfg.onSettings);
      inner.appendChild(gear);
    }
    var tabs = h('nav', { class: 'desktop-tabs', aria: { label: '주요 화면' } });
    ui.TABS.forEach(function (t) {
      var b = h('button', { type: 'button', text: t.label, attrs: { 'aria-selected': String(cfg.tab === t.key) } });
      b.addEventListener('click', function () { NK.app && NK.app.switchTab(t.key); });
      tabs.appendChild(b);
    });
    inner.appendChild(tabs);
    topbar.appendChild(inner);
  };
  ui.syncHeader = function () {
    var el = document.getElementById('topRegion');
    if (el) el.textContent = NK.store.regionLabel();
  };
  ui.renderTabbar = function (active, visible) {
    tabbar = document.getElementById('tabbar');
    tabbar.replaceChildren();
    tabbar.hidden = !visible;
    document.body.classList.toggle('no-tabbar', !visible);
    if (!visible) return;
    ui.TABS.forEach(function (t) {
      var b = h('button', { type: 'button', role: 'tab', attrs: { 'aria-selected': String(active === t.key) } }, icon(t.icon), h('span', { text: t.label }));
      b.addEventListener('click', function () { NK.app && NK.app.switchTab(t.key); });
      tabbar.appendChild(b);
    });
  };

  /* 시트 */
  ui.openSheet = function (o) {
    ui.closeSheet(true);
    var root = document.getElementById('sheet-root');
    var backdrop = h('div', { class: 'sheet-backdrop' });
    var sheet = h('div', { class: 'sheet', role: 'dialog', attrs: { 'aria-modal': 'true', 'aria-label': o.title || '시트' } });
    sheet.appendChild(h('div', { class: 'sheet-grip', attrs: { 'aria-hidden': 'true' } }));
    var head = h('div', { class: 'sheet-head' });
    if (o.back) {
      var backBtn = h('button', { type: 'button', class: 'icon-btn', aria: { label: '뒤로' }, attrs: { style: 'min-width:48px;display:grid;place-items:center' } }, icon('back'));
      backBtn.addEventListener('click', o.back);
      head.appendChild(backBtn);
    }
    head.appendChild(h('h2', { text: o.title || '', id: 'sheet-title', tabindex: '-1' }));
    var close = h('button', { type: 'button', class: 'icon-btn', aria: { label: '닫기' } }, icon('close'));
    close.addEventListener('click', function () { if (NK.app) NK.app.closeSheet(); else ui.closeSheet(); });
    head.appendChild(close);
    sheet.appendChild(head);
    var body = h('div', { class: 'sheet-body' });
    sheet.appendChild(body);
    backdrop.appendChild(sheet);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) { NK.app ? NK.app.closeSheet() : ui.closeSheet(); } });
    root.appendChild(backdrop);
    ui._sheet = { backdrop: backdrop, sheet: sheet, onClose: o.onClose, opener: document.activeElement };
    o.build(body);
    document.body.style.overflow = 'hidden';
    try { document.getElementById('sheet-title').focus({ preventScroll: true }); } catch (e) {}
  };
  ui.closeSheet = function (silent) {
    var cur = ui._sheet;
    if (!cur) return;
    ui._sheet = null;
    if (cur.backdrop && cur.backdrop.parentNode) cur.backdrop.parentNode.removeChild(cur.backdrop);
    document.body.style.overflow = '';
    if (!silent && cur.onClose) cur.onClose();
    try { if (cur.opener && cur.opener.focus) cur.opener.focus({ preventScroll: true }); } catch (e) {}
  };
  ui.sheetOpen = function () { return Boolean(ui._sheet); };

  /* 실제 지도 (카카오맵 JavaScript SDK). 실패 시 onFail.
     index.html 에서 dapi.kakao.com/v2/maps/sdk.js?appkey=...&autoload=false 를 먼저 불러 둔다.
     Leaflet zoom(1~19) 대신 카카오 level(1~14)을 쓴다 — 축척이 두 배씩이라 level = 20 - zoom
     (Leaflet z13≈15m/px ↔ 카카오 L7≈16m/px, z12↔L8, z10↔L10, z7↔L13). */
  function zoomToLevel(z) { return Math.max(1, Math.min(14, Math.round(20 - Number(z || 0)))); }
  function levelToZoom(l) { return 20 - Number(l || 0); }
  ui.mapView = function (host, opts) {
    host.replaceChildren();
    var el = h('div', { class: 'map-canvas kakaomap-canvas' });
    host.appendChild(el);
    /* v6.1: 호스트가 static 이면 확대·축소 버튼을 얹을 기준 상자가 되도록 relative 로 만든다 */
    var addedRel = false;
    try { if (getComputedStyle(host).position === 'static') { host.classList.add('map-host-rel'); addedRel = true; } } catch (e) {}
    var center = opts.center || [36.4, 127.8];
    var zoom = opts.zoom || (opts.center ? 14 : 7);
    var level = zoomToLevel(zoom);
    var map = null, overlays = [], markers = [], extraOverlays = [];
    var paintPinsFn = null;
    var destroyed = false, failed = false, ready = false;
    function fail() {
      if (destroyed || failed) return;
      failed = true;
      if (opts.onFail) opts.onFail();
    }
    /* V6.0: SDK 스크립트(defer)가 아직 안 왔으면 잠깐 기다린다 — 첫 화면에서 지도가 바로 실패로 바뀌던 경쟁 조건 수정 */
    var sdkTries = 50;
    function whenSdk() {
      if (destroyed || failed) return;
      if (window.kakao && window.kakao.maps && typeof window.kakao.maps.load === 'function') { initMap(); return; }
      if (--sdkTries <= 0) { fail(); return; }
      setTimeout(whenSdk, 200);
    }
    function initMap() {
    try {
      window.kakao.maps.load(function () {
        if (destroyed || failed) return;
        try {
          var K = window.kakao.maps;
          /* v6.1: 카카오맵 SDK 4.6.8 은 scrollwheel 옵션 하나로 휠 줌과 두 손가락 핀치 핸들러를 함께 켜고 끈다.
             예전처럼 scrollwheel:false 로 두면 핀치 확대·죠소가 아예 막힌다 → 터치 기기에서는 켜서 핀치를 살리고,
             마우스만 있는 PC에서는 페이지 스크롤을 가로채지 않게 끈다. */
          var touchCapable = ('ontouchstart' in window) || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) || (window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches);
          map = new K.Map(el, {
            center: new K.LatLng(Number(center[0]), Number(center[1])),
            level: level, draggable: true, scrollwheel: Boolean(touchCapable), disableDoubleClickZoom: false,
            /* v6.1: 두 손가락 핀치 확대·축소 허용 */
            zoomable: true
          });
          /* v6.1: 카카오 기본 ZoomControl(큰 슬라이더) 대신 작은 +/− 버튼 두 개(호스트에 부착, 야간 필터 영향 없음) */
          var zoomIn = h('button', { type: 'button', class: 'map-zoom-btn', text: '+', aria: { label: '지도 확대' } });
          var zoomOut = h('button', { type: 'button', class: 'map-zoom-btn', text: '−', aria: { label: '지도 축소' } });
          zoomIn.addEventListener('click', function () { try { if (map) map.setLevel(Math.max(1, map.getLevel() - 1)); } catch (e) {} });
          zoomOut.addEventListener('click', function () { try { if (map) map.setLevel(Math.min(14, map.getLevel() + 1)); } catch (e) {} });
          var zoomCtl = h('div', { class: 'map-zoom', role: 'group', aria: { label: '지도 확대·축소' } }, zoomIn, zoomOut);
          host.appendChild(zoomCtl);
          /* v6.2: 핀을 다시 그릴 수 있게 paintPins 로 분리 — 지도 범위(getBounds)가 바뀌면 handle.setItems 로 교체 */
          function paintPins(list) {
            for (var i = 0; i < markers.length; i++) { try { markers[i].setMap(null); } catch (e) {} }
            markers = [];
            var pts = (list || []).filter(function (it) { return U.validCoords(it.lat, it.lng); }).slice(0, 80);
            pts.forEach(function (it) {
              var selected = opts.selectedKey && opts.selectedKey === it.key;
              var pin = document.createElement('div');
              pin.className = 'nk-pin' + (selected ? ' selected' : '');
              pin.setAttribute('role', 'button');
              pin.setAttribute('tabindex', '0');
              pin.setAttribute('aria-label', (it.name || '지도 핀') + ' 선택');
              pin.title = it.name || '';
              pin.setAttribute('data-lat', String(it.lat));
              pin.setAttribute('data-lng', String(it.lng));
              if (opts.onPick) {
                pin.addEventListener('click', function (ev) { ev.stopPropagation(); opts.onPick(it); });
                pin.addEventListener('keydown', function (ev) {
                  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); opts.onPick(it); }
                });
              }
              var ov = new K.CustomOverlay({
                position: new K.LatLng(Number(it.lat), Number(it.lng)),
                content: pin, xAnchor: 0.5, yAnchor: 1, clickable: true, zIndex: selected ? 10 : 1
              });
              ov.setMap(map);
              markers.push(ov);
            });
            overlays = markers.concat(extraOverlays);
            if (handle) handle.markers = markers;
          }
          paintPinsFn = paintPins;
          paintPins(opts.items || []);
          try { el.__nkMap = map; } catch (e) {}
          if (opts.youAreHere) {
            try {
              var here = document.createElement('div');
              here.className = 'nk-here';
              here.setAttribute('aria-label', '내 위치');
              var hov = new K.CustomOverlay({
                position: new K.LatLng(Number(opts.youAreHere[0]), Number(opts.youAreHere[1])),
                content: here, xAnchor: 0.5, yAnchor: 0.5, zIndex: 5
              });
              hov.setMap(map);
              extraOverlays.push(hov);
              overlays = overlays.concat([hov]);
              if (handle) handle.map = map;
            } catch (e) {}
          }
          if (handle) handle.map = map;
          if (opts.onMoveEnd) {
            K.event.addListener(map, 'idle', function () {
              try {
                var c = map.getCenter();
                var bounds = null;
                try {
                  var b = map.getBounds();
                  if (b) {
                    var sw = b.getSouthWest(), ne = b.getNorthEast();
                    bounds = { sw: [sw.getLat(), sw.getLng()], ne: [ne.getLat(), ne.getLng()] };
                  }
                } catch (be) {}
                opts.onMoveEnd([c.getLat(), c.getLng()], levelToZoom(map.getLevel()), bounds);
              } catch (e) {}
            });
          }
          if (opts.onReady) { try { opts.onReady(); } catch (e) {} }
          /* 첫 타일이 실제로 그려졌는지 확인 — 도메인 미등록·차단이면 안내 문구로 폴백 */
          var okTimer = setTimeout(function () { if (!ready) fail(); }, 9000);
          var onTiles = function () {
            ready = true;
            clearTimeout(okTimer);
            try { K.event.removeListener(map, 'tilesloaded', onTiles); } catch (e) {}
          };
          K.event.addListener(map, 'tilesloaded', onTiles);
          setTimeout(function () { try { map.relayout(); } catch (e) {} }, 80);
        } catch (err) {
          fail();
        }
      });
    } catch (err) {
      fail();
    }
    }
    /* V6.0: 화면이 문서에 붙기 전(로딩 상태)에 지도를 만들면 컨테이너 크기가 0 이라 중심·핀 계산이 어긋난다.
       (두 번째 렌더부터 SDK 가 이미 로드돼 콜백이 동기 실행되어 드러난 문제) 문서에 붙은 뒤에 만든다. */
    var attachTries = 200;
    function whenAttached() {
      if (destroyed || failed) return;
      if (el.isConnected) { whenSdk(); return; }
      if (--attachTries <= 0) { fail(); return; }
      setTimeout(whenAttached, 30);
    }
    whenAttached();
    var handle = {
      map: null, markers: markers,
      /* v6.2: 보이는 범위가 바뀌었을 때 핀 목록만 교체(지도·중심·줌은 그대로) */
      setItems: function (list) {
        if (destroyed || !paintPinsFn) return false;
        try { paintPinsFn(list); handle.markers = markers; return true; } catch (e) { return false; }
      },
      getBounds: function () {
        try { if (!map) return null; var b = map.getBounds(); var sw = b.getSouthWest(), ne = b.getNorthEast(); return { sw: [sw.getLat(), sw.getLng()], ne: [ne.getLat(), ne.getLng()] }; } catch (e) { return null; }
      },
      getMap: function () { return map; },
      destroy: function () {
        destroyed = true;
        for (var i = 0; i < overlays.length; i++) { try { overlays[i].setMap(null); } catch (e) {} }
        overlays = []; markers = []; extraOverlays = []; map = null;
        try { delete el.__nkMap; } catch (e) {}
        host.replaceChildren();
        if (addedRel) { try { host.classList.remove('map-host-rel'); } catch (e) {} }
      }
    };
    if (map) handle.map = map;
    return handle;
  };

  /* localStorage 래퍼 등 공용 */
  ui.el = h;
})();
