/* 동네콕 V6.0 — 3탭(주변·혜택·관심) 전면 단순화
   · 주변(첫 화면): 통합검색 1개 · 지역 칩 · 분류 칩(주차장·화장실·착한가격·혜택) · 실제 카카오맵(지도/목록) · 내 위치 1탭 · 핀 탭 → 지도 위 하단 미니 카드
   · 혜택: 행사·강좌·지원금·공공시설·물품 대여·에너지바우처·문화누리·스포츠강좌·아이돌봄·직업훈련·제도 매뉴얼·사업자 지원 + 마감 임박 — 서브필터/칩 1단
   · 관심: 저장 목록 1개(장소·행사·혜택·업소) + 관심 알림 스위치 + 내 조건 요약(간단 시트 1개) + 관심 소식 주제 토글 시트
   · 설정(우상단 톱니): 지역 변경 · 내 조건 · 화면 모드 · 글자 크기 · 알림 설정 · 앱 정보 · 개인정보처리방침
   기존 데이터·카카오맵 SDK·localStorage 키·GonggongmoaBridge·웹 푸시·12시간 관심 알림은 그대로 쓴다. */
(function () {
  var NK = window.NK;
  NK.screens = NK.screens || {}; NK.sheets = NK.sheets || {};
  var h = NK.h, icon = NK.icon, U = NK.util, ui = NK.ui, data = NK.data, store = NK.store;
  var app = NK.app = NK.app || {};
  var S = NK.screens, SHEETS = NK.sheets;

  function note(t) { return h('p', { class: 'note', text: t }); }
  function mkBtn(text, cls, onClick, iconName) {
    var b = h('button', { type: 'button', class: cls }, iconName ? icon(iconName) : null, h('span', { text: text }));
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  function pageState(iconName, title, desc, actions) { return ui.state({ icon: iconName, title: title, desc: desc, actions: actions || [] }); }
  function copyText(text, okMsg) {
    if (NK.copyText) { NK.copyText(text, okMsg); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { ui.toast(okMsg || '복사했어요'); }).catch(function () { ui.toast('복사하지 못했어요'); });
  }
  function openExternal(url) {
    var b = window.GonggongmoaBridge;
    if (b && typeof b.syncFavorites === 'function') { try { window.location.href = url; } catch (e) {} ui.toast('외부 앱에서 열었어요. 돌아오면 이 화면 그대로예요'); }
    else { try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {} ui.toast('새 창에서 열었어요'); }
  }

  /* ══════════ 공통: 외부 지도 링크 (좌표 우선 · 주소 정제) ══════════ */
  function cleanAddress(addr) {
    var s = String(addr || '');
    s = s.replace(/\([^()]*\)/g, ' ').replace(/\[[^\[\]]*\]/g, ' ');
    s = s.replace(/\d+\s*층/g, ' ').replace(/\d+\s*호/g, ' ').replace(/\s+/g, ' ').trim();
    return s;
  }
  function mapLinks(item) {
    item = item || {};
    var name = String(item.name || '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    var addr = cleanAddress(item.address);
    if (addr && !/^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/.test(addr)) {
      addr = [store.fullName(store.region), store.district, addr].filter(Boolean).join(' ') || addr;
    }
    var clean = [name, addr].filter(Boolean).join(' ');
    var coords = U.validCoords(item.lat, item.lng);
    var lat = Number(item.lat), lng = Number(item.lng);
    return {
      clean: clean,
      coords: coords,
      kakao: coords ? ('https://map.kakao.com/link/map/' + encodeURIComponent(name || '장소') + ',' + lat + ',' + lng) : ('https://map.kakao.com/?q=' + encodeURIComponent(clean)),
      naver: coords ? ('https://map.naver.com/p/?c=' + lng + ',' + lat + ',16,0,0,0,dh') : ('https://map.naver.com/p/search/' + encodeURIComponent(clean)),
      web: 'https://map.kakao.com/?q=' + encodeURIComponent(clean)
    };
  }
  NK.v6mapLinks = mapLinks;

  /* v6-10: 상세 화면 최상단 주요 액션 — 외부 지도(네이버 지도·카카오맵)를 스크롤 없이 바로 누르게.
     opts.url 이 있으면 원문/공식 안내 버튼을 같은 상자에 얹는다(opts.onUrl 을 주면 그 동작, 없으면 외부에서 열기). */
  function topMapActions(item, opts) {
    opts = opts || {};
    var links = mapLinks(item);
    var box = h('div', { class: 'v610-top-actions' });
    var row = h('div', { class: 'btn-row v610-map-row', role: 'group', 'aria-label': '외부 지도에서 보기' });
    row.appendChild(mkBtn('네이버 지도', 'btn-primary', function () { openExternal(links.naver); }, 'pin'));
    row.appendChild(mkBtn('카카오맵', 'btn-outline', function () { openExternal(links.kakao); }, 'pin'));
    box.appendChild(row);
    if (opts.url) {
      var ub = h('button', { type: 'button', class: 'btn-outline v610-orig-btn' }, icon('share'), h('span', { text: opts.urlLabel || '원문 보기' }));
      ub.addEventListener('click', opts.onUrl || function () { openExternal(opts.url); });
      box.appendChild(ub);
    }
    return box;
  }
  var expandedClose = null;
  NK.v610 = {
    mapActions: topMapActions, openExternal: openExternal, mapLinks: mapLinks,
    /* v6-10: 홈 지도 크게 보기 상태 — 뒤로가기·화면 이동 때 app.js 가 닫을 수 있게 */
    expanded: function () { return typeof expandedClose === 'function'; },
    setExpanded: function (fn) { expandedClose = typeof fn === 'function' ? fn : null; },
    closeExpanded: function () { if (typeof expandedClose === 'function') { try { expandedClose(); } catch (e) {} } expandedClose = null; }
  };

  /* ══════════ 탭 1: 주변 (첫 화면) ══════════ */
  /* v6.4 (2안): 분류 필터 7개 — 4열 2줄 아이콘 필 그리드. '무료주차'는 cat='parking' + free='1' (주소 해시 파라미터도 기존과 같은 cat·free)
     v6.5: 여덟 번째 '주유소'(cat='gas') — 4열 2줄 대칭. 오피넷 가격은 이 필터를 골라야만 내려받는다.
     v6-10: 첫 칸 '전체'를 빼고 '어르신' 필터로 교체(4열 2줄 8개 유지) — 어르신 돌봄·지원 사업 전용 목록(#senior)으로 간다.
            '전체'(cat 없음)는 첫 화면 기본값으로 그대로 남고, 켜져 있는 칩을 한 번 더 누르면 전체로 돌아온다. */
  var HOME_CATS = [
    { key: 'senior', label: '어르신', icon: 'senior' },
    { key: 'parking', label: '주차장', icon: 'parking' },
    { key: 'free', label: '무료주차', icon: 'coin', cat: 'parking', free: '1' },
    { key: 'toilets', label: '화장실', icon: 'toilet' },
    { key: 'shops', label: '착한가격', icon: 'tag' },
    { key: 'facilities', label: '공공시설', icon: 'home' },
    { key: 'rental', label: '물품대여', icon: 'layers' },
    { key: 'gas', label: '주유소', icon: 'fuel' }
  ];
  var HOME_CAT_KEYS = ['', 'parking', 'toilets', 'shops', 'facilities', 'rental', 'gas'];
  var DETAIL_OF = { parking: 'parkdetail', toilets: 'toiletdetail', shops: 'shopdetail', facilities: 'detail', rental: 'rentdetail', energy: 'energydetail', gas: 'detail' };
  function detailRoute(cat) { return DETAIL_OF[cat] || data.detailRouteFor(cat); }

  /* v6.4: 주소 해시의 cat·free를 정리한다 (free는 주차장에만 적용, 나머지 분류에 붙은 free='1'은 무시)
     v6.5: 주유소는 유종(fuel: gasoline·diesel·premium, 기본 휘발유)과 정렬(sort: price 싼순 기본 · distance 거리순)을 해시에 싣는다. */
  function homeFilter(ctx) {
    var p = ctx.params || {};
    var cat = HOME_CAT_KEYS.indexOf(p.cat || '') > -1 ? (p.cat || '') : '';
    var free = (cat === 'parking' && p.free === '1') ? '1' : '';
    var fuel = '', sort = '';
    if (cat === 'gas') {
      fuel = ['gasoline', 'diesel', 'premium'].indexOf(p.fuel) > -1 ? p.fuel : 'gasoline';
      sort = p.sort === 'distance' ? 'distance' : 'price';
    }
    return { cat: cat, free: free, fuel: fuel, sort: sort };
  }
  /* v6.4: '전체'는 기존처럼 주차장·화장실·착한가격만 — 공공시설(7,237건·4.6MB)까지 넣으면 첫 로드가 무거워지고
     회의실·강당 단위로 같은 건물에 핀이 몰려(군포 109건) 지도 핀 80개 한도를 잡아먹어서 뺐다. 공공시설은 전용 필터로 본다. */
  function homeCats(ctx) {
    var f = homeFilter(ctx);
    if (f.cat) return [f.cat];
    return ['parking', 'toilets', 'shops'];
  }
  function homeLoad(ctx) {
    var cats = homeCats(ctx);
    var f = homeFilter(ctx);
    return Promise.all(cats.map(function (c) {
      return data.places(c, {}).then(function (res) { return { cat: c, items: res.items, note: res.note, scope: res.scope, payload: res.payload }; })
        .catch(function () { return { cat: c, items: [], note: '', scope: 'none', failed: true }; });
    })).then(function (groups) {
      var all = [], notes = [];
      groups.forEach(function (g) {
        var items = g.items;
        if (f.free === '1') items = items.filter(function (it) { return String((it.raw || {}).fee || '') === '무료'; });
        all = all.concat(items);
        if (g.note && cats.length === 1) notes.push(g.note);
      });
      return data.activeCenter().catch(function () { return null; }).then(function (center) {
        var rows = data.withDistance(all, center);
        var hasGps = Boolean(store.place);
        if (f.cat === 'gas') {
          /* v6.5: 고른 유종을 파는 주유소만 · 기본은 싼순(가격 낮은순), 거리순 토글 */
          rows = rows.filter(function (r) { return data.gasPrice(r.item, f.fuel) > 0; });
          if (f.sort === 'distance') {
            rows.sort(function (a, b) { return (a.distance === null ? Infinity : a.distance) - (b.distance === null ? Infinity : b.distance) || data.gasPrice(a.item, f.fuel) - data.gasPrice(b.item, f.fuel); });
          } else {
            rows.sort(function (a, b) {
              return data.gasPrice(a.item, f.fuel) - data.gasPrice(b.item, f.fuel)
                || ((a.distance === null ? Infinity : a.distance) - (b.distance === null ? Infinity : b.distance))
                || a.item.name.localeCompare(b.item.name, 'ko');
            });
          }
          var meta = (groups[0] && groups[0].payload && groups[0].payload.meta) || data.gasMeta() || {};
          return { rows: rows, center: center, hasGps: hasGps, note: notes[0] || '', gasMeta: meta, failed: groups.every(function (g) { return g.failed; }) };
        }
        rows = data.sortRows(rows, hasGps ? 'distance' : 'name', center, hasGps);
        return { rows: rows, center: center, hasGps: hasGps, note: notes[0] || '', failed: groups.every(function (g) { return g.failed; }) };
      });
    });
  }
  function rowSubFor(item, row, hasGps) {
    var parts = [data.catLabel(item.cat)];
    if (item.cat === 'shops') {
      var low = data.shopLowestMenu(item);
      if (low) parts.push(low.name + ' ' + (low.price === null ? '가격 확인 필요' : U.won(low.price)));
    } else {
      var s = data.summaryOf(item);
      if (s) parts.push(s);
    }
    if (hasGps && row.distance !== null && row.distance !== undefined) parts.push(U.distLabel(row.distance));
    return parts.join(' · ');
  }

  function showPinCard(host, ctx, item, onClose) {
    host.replaceChildren();
    var card = h('div', { class: 'v6-pincard', role: 'dialog', aria: { label: item.name + ' 미니 카드' } });
    var close = h('button', { type: 'button', class: 'v6-pincard-close', aria: { label: '닫기' } }, icon('close'));
    close.addEventListener('click', function () { host.replaceChildren(); if (onClose) onClose(); });
    var sum = data.summaryOf(item);
    card.appendChild(h('div', { class: 'v6-pincard-head' },
      h('span', { class: 'badge badge-topic t-places', text: data.catLabel(item.cat) }),
      close));
    card.appendChild(h('strong', { class: 'v6-pincard-name', text: item.name }));
    if (sum) card.appendChild(h('span', { class: 'v6-pincard-sub', text: sum }));
    if (item.address) card.appendChild(h('span', { class: 'v6-pincard-sub', text: item.address }));
    var acts = h('div', { class: 'v6-pincard-acts' });
    acts.appendChild(mkBtn('상세', 'btn-primary', function () { ctx.navigate(detailRoute(item.cat), { cat: item.cat, id: item.id }); }));
    acts.appendChild(mkBtn('길찾기', 'btn-outline', function () { ctx.navigate('directions', { cat: item.cat, id: item.id }); }));
    var entry = NK.favEntry(item);
    var saved = store.isSaved(entry);
    var favBtn = mkBtn(saved ? '관심 해제' : '관심', 'btn-outline', function () {
      var on = store.toggleFavorite(entry);
      store.vibrate(12);
      favBtn.querySelector('span').textContent = on ? '관심 해제' : '관심';
      favBtn.classList.toggle('on', on);
      ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
    });
    if (saved) favBtn.classList.add('on');
    acts.appendChild(favBtn);
    card.appendChild(acts);
    host.appendChild(card);
  }

  function openLocate() { app.openSheet('v6locate'); }
  /* v6.1: 받침에 맞는 조사 — '으로'/'로' (경기도 군포시로, 가평군으로) */
  function josaRo(word) {
    var s = String(word || '').trim();
    if (!s) return '로';
    var c = s.charCodeAt(s.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '로';
    var jong = (c - 0xAC00) % 28;
    return (jong === 0 || jong === 8) ? '로' : '으로';
  }
  function withRo(word) { var s = String(word || '').trim(); return s ? s + josaRo(s) : s; }

  function homeView(ctx) {
    var p = ctx.params || {};
    /* v6.6: 화면 임시 상태(검색어 초안·펼침 수·지도 중심/줌·선택한 핀)를 히스토리 state 에 보관한다 */
    var st = ctx.ui();
    function clearPin() { st.pinId = null; ctx.saveUI({ pinId: null }); }
    var f = homeFilter(ctx);
    var cat = f.cat, free = f.free;
    var activeKey = (cat === 'parking' && free === '1') ? 'free' : cat;
    var view = p.view === 'list' ? 'list' : 'map';
    ctx.chrome({ brand: true, title: '동네콕', back: false });
    var root = h('div', { class: 'v6-home' });

    /* v6.1: 상단 헤더의 '지역 ⌄' 버튼 하나만 남긴다(본문 지역 칩 중복 제거로 공간 확보) */

    /* 통합검색 1개 */
    var field = h('input', { type: 'search', placeholder: '장소·시설·혜택 검색', attrs: { 'aria-label': '통합 검색', enterkeyhint: 'search' } });
    field.value = st.q != null ? st.q : (p.q || '');
    field.addEventListener('input', function () { ctx.saveUI({ q: field.value }); });
    function submitSearch() {
      var q = field.value.replace(/\s+/g, ' ').trim();
      if (!q) return;
      store.addRecent(q);
      ctx.navigate('results', { q: q });
    }
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submitSearch(); } });
    root.appendChild(h('div', { class: 'search-field v6-search' }, icon('search'), field,
      h('button', { type: 'button', class: 'v6-search-go', text: '검색', aria: { label: '검색' }, on: { click: submitSearch } })));

    /* v6.4 (2안): 분류 필터 7개 — 4열 2줄 아이콘 필 그리드 (점선 '혜택' 칩은 하단 탭과 중복이라 뺐다) */
    var chips = h('div', { class: 'chips-wrap v6-home-chips', role: 'group', 'aria-label': '주변 분류' });
    HOME_CATS.forEach(function (c) {
      var on = activeKey === c.key;
      var b = h('button', { type: 'button', class: 'v64-filter-chip', attrs: { 'aria-pressed': String(on) } },
        icon(c.icon, 'v64-chip-ic'), h('span', { class: 'v64-chip-label', text: c.label }));
      b.addEventListener('click', function () {
        /* v6-10: '어르신' 칩은 지도가 아니라 어르신 돌봄·지원 사업 목록(#senior)으로 간다 */
        if (c.key === 'senior') { ctx.navigate('senior', {}); return; }
        /* v6-10: '전체' 칩이 없어졌으니 켜져 있는 칩을 한 번 더 누르면 전체 보기로 돌아간다 */
        if (on) { var back = {}; if (view === 'list') back.view = 'list'; ctx.replace('home', back); return; }
        var next = {};
        var nextCat = c.cat !== undefined ? c.cat : c.key;
        if (nextCat) next.cat = nextCat;
        if (c.free) next.free = '1';
        if (view === 'list') next.view = 'list';
        ctx.replace('home', next);
      });
      chips.appendChild(b);
    });
    root.appendChild(chips);

    /* v6.5: 주유소 유종 선택 (휘발유 · 경유 · 고급휘발유) — 주유소 필터가 켜져 있을 때만 */
    if (cat === 'gas') {
      var gasFuel = h('div', { class: 'v65-gas-bar' });
      gasFuel.appendChild(ui.seg(data.GAS_FUELS.map(function (o) { return { key: o.key, label: o.label }; }), f.fuel, function (key) {
        var next = { cat: 'gas', fuel: key };
        if (f.sort === 'distance') next.sort = 'distance';
        if (view === 'list') next.view = 'list';
        ctx.replace('home', next);
      }, '유종', { track: true }));
      root.appendChild(gasFuel);
    }

    /* 지도/목록 + 내 위치 */
    var tools = h('div', { class: 'v6-home-tools' });
    tools.appendChild(ui.seg([{ key: 'map', label: '지도' }, { key: 'list', label: '목록' }], view, function (key) {
      var next = {}; if (cat) next.cat = cat; if (free) next.free = free; if (f.fuel) next.fuel = f.fuel; if (f.sort === 'distance') next.sort = f.sort; if (key === 'list') next.view = 'list';
      ctx.replace('home', next);
    }, '보기 방식', { track: true }));
    var locBtn = mkBtn('내 위치', 'btn-outline v6-loc-btn', openLocate, 'pin');
    tools.appendChild(locBtn);
    root.appendChild(tools);

    /* v6.5: 주유소 정렬 — 싼순(가격 낮은순) 기본 · 거리순 토글 */
    if (cat === 'gas') {
      var gasSort = h('div', { class: 'v65-gas-sort' });
      gasSort.appendChild(ui.seg([{ key: 'price', label: '가격 낮은순' }, { key: 'distance', label: '거리순' }], f.sort, function (key) {
        var next = { cat: 'gas', fuel: f.fuel };
        if (key === 'distance') next.sort = 'distance';
        if (view === 'list') next.view = 'list';
        ctx.replace('home', next);
      }, '정렬', { track: true }));
      root.appendChild(gasSort);
    }

    var mapHost = h('div', { class: 'v6-map-host' });
    var cardHost = h('div', { class: 'v6-pincard-host' });
    var status = h('p', { class: 'note' });
    var listHead = h('div', { class: 'v6-list-head' });
    var listBox = h('div', { class: 'rows v6-near-list' });
    root.appendChild(mapHost);
    root.appendChild(cardHost);
    root.appendChild(status);
    root.appendChild(listHead);
    root.appendChild(listBox);

    return homeLoad(ctx).then(function (res) {
      if (!ctx.isCurrent()) return root;
      if (res.failed) {
        mapHost.replaceChildren(pageState('warning', '주변 정보를 불러오지 못했어요', '연결을 확인하고 다시 시도해 주세요.', [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }]));
        return root;
      }
      if (res.gasMeta) {
        var gm = res.gasMeta || {};
        status.textContent = (gm.as_of ? '가격 기준일 ' + gm.as_of + ' · ' : '') + '출처: 한국석유공사 오피넷(opinet.co.kr)' + (res.note ? ' · ' + res.note : '');
      } else if (res.note) status.textContent = res.note;
      var total = res.rows.length;
      var withCoords = res.rows.filter(function (r) { return U.validCoords(r.item.lat, r.item.lng); });
      var LIST_MAX = 60;
      var LIST_STEP = 20;
      var INIT = view === 'list' ? 10 : 5;
      /* v6.2: 현재 지도 범위(getBounds) 안의 항목만 목록·핀에 보여 준다. 펼침은 범위가 바뀌면 초기값으로 리셋 */
      /* v6.6: ‘더보기’ 펼침 수를 화면 상태에서 복원 */
      var savedExp = Number(st.expanded);
      var page = { items: res.rows, expanded: (savedExp > INIT ? Math.min(savedExp, LIST_MAX) : INIT), boundsMode: false };
      var mapH = null;
      var lastBoundsKey = '';
      /* v6.4: 하단 '무료 주차장만' 버튼은 상단 '무료주차' 필터로 옮겼다(중복 제거) */
      var ROW_ICON = { shops: 'tag', facilities: 'home', rental: 'layers' };
      /* v6.5: 주유소 전용 행 — 상호 · 유종별 가격(선택 유종 강조) · 상표/셀프/거리 · 주소 */
      function makeGasRow(r) {
        var it = r.item, raw = it.raw || {};
        var main = h('span', { class: 'row-main' });
        main.appendChild(h('span', { class: 'row-title', text: it.name }));
        var price = h('span', { class: 'v65-gas-price' });
        data.GAS_FUELS.forEach(function (fu) {
          var pv = data.gasPrice(it, fu.key);
          if (pv > 0) price.appendChild(h('span', { class: 'v65-price' + (fu.key === f.fuel ? ' on' : ''), text: fu.label + ' ' + U.won(pv) }));
        });
        main.appendChild(price);
        var metaParts = [raw.brand || '', raw.self ? '셀프' : '일반'];
        if (r.distance !== null && r.distance !== undefined && (res.hasGps || f.sort === 'distance')) metaParts.push(U.distLabel(r.distance));
        main.appendChild(h('span', { class: 'row-sub', text: metaParts.filter(Boolean).join(' · ') }));
        main.appendChild(h('span', { class: 'row-sub v65-gas-addr', text: it.address }));
        return h('button', { type: 'button', class: 'row v65-gas-row', on: { click: function () { ctx.navigate(detailRoute(it.cat), { cat: it.cat, id: it.id }); } } },
          h('span', { class: 'row-ic' }, icon('fuel')), main, icon('arrow', 'chev'));
      }
      function makeRow(r) {
        var item = r.item;
        if (item.cat === 'gas') return makeGasRow(r);
        return ui.row({
          icon: ROW_ICON[item.cat] || 'pin', title: item.name, sub: rowSubFor(item, r, res.hasGps),
          onClick: function () { ctx.navigate(detailRoute(item.cat), { cat: item.cat, id: item.id }); }
        });
      }
      function paintHead() {
        var rows = page.items || [];
        if (page.boundsMode) {
          listHead.replaceChildren(h('h2', { class: 'v6-list-title', text: '현재 지도 범위' }),
            h('span', { class: 'v6-list-count', text: (store.place ? '현위치 기준' : store.regionLabel() + ' 기준') + ' · ' + rows.length + '곳' }));
        } else {
          listHead.replaceChildren(h('h2', { class: 'v6-list-title', text: '가까운 곳' }),
            h('span', { class: 'v6-list-count', text: (store.place ? '현위치 기준' : store.regionLabel() + ' 기준') + ' · ' + total + '곳' }));
        }
      }
      function paintList() {
        listBox.replaceChildren();
        var rows = page.items || [];
        if (!rows.length) {
          if (page.boundsMode) {
            listBox.appendChild(pageState('pin', '이 범위에 표시할 곳이 없어요', '지도를 축소하거나 이동해 보세요.'));
          } else {
            listBox.appendChild(pageState('pin', '표시할 곳이 없어요', '다른 분류를 골라 보거나 지역을 바꿔 보세요.', [
              { label: '지역 변경', primary: true, onClick: function () { ctx.navigate('region'); } },
              { label: '내 위치로 찾기', onClick: openLocate }]));
          }
          return;
        }
        var shown = Math.min(rows.length, page.expanded, LIST_MAX);
        for (var i = 0; i < shown; i++) listBox.appendChild(makeRow(rows[i]));
        if (rows.length > shown && shown < LIST_MAX) {
          var remain = Math.min(rows.length, LIST_MAX) - shown;
          listBox.appendChild(h('div', { class: 'pad-bottom' }));
          listBox.appendChild(mkBtn('더보기 (남은 ' + remain + '곳)', 'btn-outline v62-more-btn', function () {
            page.expanded = Math.min(page.expanded + LIST_STEP, LIST_MAX);
            ctx.saveUI({ expanded: page.expanded });
            paintList();
          }));
        } else if (rows.length > LIST_MAX) {
          listBox.appendChild(note('가까운 ' + LIST_MAX + '곳만 보여 드려요. 분류나 검색으로 좁혀 보세요.'));
        }
      }
      function applyBounds(b, force) {
        if (!b || !ctx.isCurrent()) return;
        var sw = b.sw, ne = b.ne;
        var key = [sw[0], sw[1], ne[0], ne[1]].map(function (n) { return Number(n).toFixed(5); }).join(',');
        /* v6.6: 첫 범위 계산(onReady 대신 idle 로 늦게 오는 경우 포함)은 복원된 펌침 수를 유지한다 */
        if (!lastBoundsKey) force = true;
        if (!force && key === lastBoundsKey) return;
        lastBoundsKey = key;
        page.boundsMode = true;
        page.items = res.rows.filter(function (r) {
          var it = r.item;
          if (!U.validCoords(it.lat, it.lng)) return false;
          var la = Number(it.lat), ln = Number(it.lng);
          return la >= sw[0] && la <= ne[0] && ln >= sw[1] && ln <= ne[1];
        });
        page.expanded = force ? Math.max(INIT, page.expanded) : INIT;
        if (!force) ctx.saveUI({ expanded: INIT });
        if (mapH && mapH.setItems) mapH.setItems(page.items.map(function (r) { return r.item; }).slice(0, 80));
        cardHost.replaceChildren();
        paintHead();
        paintList();
        /* v6.6: 지도 준비·범위 계산으로 목록 높이가 바뀐 뒤에도 복원 중인 스크롤 위치를 다시 맞춘다 */
        ctx.reapplyScroll();
      }
      var debouncedBounds = U.debounce(function (b) { applyBounds(b, false); }, 120);

      paintHead();
      paintList();

      if (view === 'map') {
        if (!withCoords.length) {
          if (total > 0) {
            /* v6.4: 물품 대여처럼 좌표 없이 주소만 있는 자료 — 목록은 아래에 그대로 보이지만 지도에는 핀을 못 찍는다 */
            mapHost.appendChild(pageState('pin', '지도에 표시할 좌표가 없어요', '주소로만 안내하는 자료예요. 아래 목록에서 확인해 주세요.'));
          } else {
            mapHost.appendChild(pageState('pin', '지도에 표시할 곳이 없어요', '이 지역에 좌표가 있는 자료가 아직 없어요.', [{ label: '목록으로 보기', primary: true, onClick: function () { ctx.replace('home', Object.assign({}, p, { view: 'list' })); } }]));
          }
        } else {
          var failed = false;
          /* v6.6: 뒤로 돌아왔을 때 보던 지도 중심·줌 그대로 다시 연다 */
          var savedMap = (st.map && isFinite(Number(st.map.lat)) && isFinite(Number(st.map.lng))) ? st.map : null;
          var mapCenter = savedMap ? [Number(savedMap.lat), Number(savedMap.lng)] : res.center;
          var mapZoom = savedMap && Number(savedMap.zoom) ? Number(savedMap.zoom) : (res.center ? 13 : 7);
          mapH = ui.mapView(mapHost, {
            center: mapCenter, zoom: mapZoom, items: withCoords.slice(0, 80).map(function (r) { return r.item; }),
            youAreHere: store.place ? [Number(store.place.lat), Number(store.place.lng)] : null,
            onReady: function () {
              if (!mapH) return;
              var b = mapH.getBounds();
              if (b) applyBounds(b, true);
              /* v6.6: 선택해 둔 핀 미니 카드 복원 */
              if (st.pinId) {
                var hit = res.rows.filter(function (r) { return String(r.item.id) === String(st.pinId); })[0];
                if (hit) showPinCard(cardHost, ctx, hit.item, clearPin);
              }
            },
            onMoveEnd: function (center, zoom, bounds) {
              if (center) ctx.saveUI({ map: { lat: center[0], lng: center[1], zoom: zoom } });
              if (bounds) debouncedBounds(bounds);
            },
            onFail: function () {
              if (failed) return; failed = true;
              mapHost.replaceChildren(h('div', { class: 'map-canvas' }, h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 목록 보기는 계속 쓸 수 있어요.' }))));
            },
            onPick: function (it) { st.pinId = it.id; ctx.saveUI({ pinId: it.id }); showPinCard(cardHost, ctx, it, clearPin); }
          });
          ctx.map(mapH);
          /* v6-10: 홈 지도 크게 보기 — 버튼을 누르면 지도가 화면 전체로 커지고 '닫기'로 돌아온다.
             같은 지도 인스턴스를 그대로 쓰므로 핀·마커·+ − ·내 위치·지도 범위 목록이 그대로 살아 있다.
             확대 중에는 뒤쪽 화면 스크롤을 잠그고, 카카오맵 relayout 으로 중심·줌을 유지한 채 다시 그린다. */
          (function () {
            var expBtn = h('button', { type: 'button', class: 'v610-map-expand', attrs: { 'aria-label': '지도 크게 보기', 'aria-pressed': 'false' } },
              icon('expand', 'v610-map-expand-ic'), h('span', { class: 'v610-map-expand-txt', text: '확대' }));
            mapHost.appendChild(expBtn);
            var isExp = false;
            function applyExp(on) {
              if (on === isExp) return;
              isExp = on;
              mapHost.classList.toggle('v610-map-full', on);
              expBtn.classList.toggle('on', on);
              expBtn.setAttribute('aria-pressed', String(on));
              expBtn.setAttribute('aria-label', on ? '지도 원래 크기로' : '지도 크게 보기');
              expBtn.replaceChildren(icon(on ? 'close' : 'expand', 'v610-map-expand-ic'), h('span', { class: 'v610-map-expand-txt', text: on ? '닫기' : '확대' }));
              document.documentElement.classList.toggle('v610-map-lock', on);
              document.body.classList.toggle('v610-map-lock', on);
              var center = null, level = null;
              try { var m = mapH.getMap && mapH.getMap(); if (m) { var c = m.getCenter(); center = [c.getLat(), c.getLng()]; level = m.getLevel(); } } catch (e) {}
              requestAnimationFrame(function () {
                try {
                  var m2 = mapH.getMap && mapH.getMap();
                  if (m2) {
                    m2.relayout();
                    if (center && window.kakao && window.kakao.maps) m2.setCenter(new window.kakao.maps.LatLng(center[0], center[1]));
                    if (level !== null && level !== undefined) m2.setLevel(level);
                  }
                } catch (e) {}
              });
              if (on) { if (NK.v610) NK.v610.setExpanded(function () { applyExp(false); }); }
              else if (NK.v610) NK.v610.setExpanded(null);
            }
            expBtn.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); applyExp(!isExp); });
          })();
        }
      } else {
        mapHost.hidden = true;
      }
      /* v6.2: 첫 방문 1회 — 집(지역 선택 완료)에 들어온 뒤 인트로 팝업. v6.9: 스플래시가 떠 있으면 끝난 뒤 shell 이 이어서 띄운다 */
      setTimeout(function () { if (!ctx.isCurrent() || !NK.intro || !NK.intro.maybeShow) return; if (NK.shell && NK.shell.splashActive && NK.shell.splashActive()) return; NK.intro.maybeShow(); }, 80);
      return root;
    }).catch(function () {
      if (!ctx.isCurrent()) return root;
      mapHost.replaceChildren(pageState('warning', '주변 정보를 불러오지 못했어요', '연결을 확인하고 다시 시도해 주세요.', [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }]));
      return root;
    });
  }
  S.home = function (ctx) { return homeView(ctx); };

  /* ── 첫 실행(#start) 최초 1회: 내 위치 / 지역 선택 ── */
  S.start = function (ctx) {
    ctx.chrome({ brand: true, title: '동네콕', back: false, tabbar: false, showRegion: false });
    var root = h('div', { class: 'v6-start' });
    root.appendChild(h('div', { class: 'guide-box' }, h('strong', { text: '우리 동네부터 찾아보세요' }), h('br'), '내 위치를 쓰거나 지역을 고르면 주차장·화장실·착한가격 업소·행사·혜택을 내 동네 기준으로 보여 드려요.'));
    var a = mkBtn('내 위치로 찾기', 'btn-primary', openLocate, 'pin');
    var b = mkBtn('지역 직접 선택', 'btn-outline', function () { ctx.navigate('region'); }, 'pin');
    root.appendChild(a);
    root.appendChild(b);
    root.appendChild(note('위치 권한을 허용하지 않아도 지역을 직접 고를 수 있어요. 지역은 한 번 정하면 앱을 다시 열어도 유지돼요.'));
    return root;
  };

  /* ══════════ 내 위치 시트 (확인 카드 → 조회 → 결과 확인) ══════════ */
  function openSettingsForLocation() {
    /* 1.2.7+ 앱에 openAppSettings(앱 권한 화면)가 생기면 우선 사용, 1.2.6 앱은 기기 위치 설정만 연다 */
    var b = window.GonggongmoaBridge;
    if (b && typeof b.openAppSettings === 'function') { try { b.openAppSettings(); return; } catch (e) {} }
    if (b && typeof b.openLocationSettings === 'function') { try { b.openLocationSettings(); return; } catch (e) {} }
    ui.toast('브라우저 사이트 설정에서 위치 권한을 허용으로 바꿔 주세요');
  }
  /* 시트를 닫고 지역 선택으로 — 이미 지역 선택 화면 위라면 중복으로 쌓지 않는다 */
  function goRegionPick() {
    app.closeSheetSilent();
    var st = NK.app.state && NK.app.state.stacks[NK.app.state.tab];
    var top = st && st.length ? st[st.length - 1] : null;
    if (!top || top.route !== 'region') app.push('region');
  }
  SHEETS.v6locate = function (params, api) {
    var step = 'ask';
    var placeCache = null;
    function paint() {
      ui.openSheet({
        title: '내 위치로 찾기',
        build: function (body) {
          if (step === 'ask') {
            body.appendChild(ui.guide('이 기기의 위치로 지금 있는 동네를 찾아요. 위치 좌표는 이 기기에서만 잠시 쓰고 기록에 남기지 않아요.'));
            body.appendChild(mkBtn('허용하고 찾기', 'btn-primary', startGeo, 'pin'));
            body.appendChild(mkBtn('지역 직접 선택', 'btn-outline', goRegionPick, 'pin'));
          } else if (step === 'busy') {
            body.appendChild(ui.state({ loading: true, title: '현재 위치를 확인하고 있어요', desc: '잠시만 기다려 주세요. 위치 권한을 묻는 창이 뜨면 허용을 눌러 주세요.' }));
          } else if (step === 'found' && placeCache) {
            var label = [store.fullName(placeCache.province), placeCache.district].filter(Boolean).join(' ') || '현재 위치';
            body.appendChild(h('div', { class: 'hero-card v6-locfound' },
              h('div', { class: 'hero-ic' }, icon('pin')),
              h('h2', { text: withRo(label) + ' 찾았어요' }),
              h('p', { text: '이 동네 기준으로 주변 주차장·화장실·착한가격 업소를 보여 드릴게요.' })));
            body.appendChild(mkBtn('이 동네로 보기', 'btn-primary', function () {
              var place = placeCache;
              app.closeSheetSilent();
              app.applyLocated(place);
              ui.toast((place.district || store.regionLabel()) + ' 기준으로 열었어요');
            }, 'pin'));
            body.appendChild(mkBtn('다시 고르기', 'btn-outline', function () { api.close(); app.push('region'); }, 'pin'));
          } else if (step === 'denied') {
            body.appendChild(ui.guide('위치 권한이 꺼져 있어요. 기기 설정에서 위치 기능이 켜져 있는지, 동네콕의 위치 접근이 허용되어 있는지 확인한 뒤 다시 시도해 주세요.'));
            body.appendChild(mkBtn('설정으로 이동', 'btn-primary', openSettingsForLocation, 'settings'));
            body.appendChild(mkBtn('다시 시도', 'btn-outline', startGeo, 'refresh'));
            body.appendChild(mkBtn('지역 직접 선택', 'btn-outline', goRegionPick, 'pin'));
          } else {
            body.appendChild(ui.guide('현재 위치를 확인하지 못했어요. 잠시 뒤 다시 시도하거나 지역을 직접 골라 주세요.'));
            body.appendChild(mkBtn('다시 시도', 'btn-primary', startGeo, 'refresh'));
            body.appendChild(mkBtn('지역 직접 선택', 'btn-outline', goRegionPick, 'pin'));
          }
        }
      });
      ui._sheetName = 'v6locate';
    }
    function startGeo() {
      if (!navigator.geolocation) { step = 'fail'; paint(); return; }
      step = 'busy'; paint();
      navigator.geolocation.getCurrentPosition(function (pos) {
        var lat = pos.coords.latitude, lng = pos.coords.longitude;
        data.loadRaw('centroids').then(function (points) {
          var best = null, bestD = Infinity;
          points.forEach(function (p) { var d = U.dist(lat, lng, p[2], p[3]); if (d < bestD) { bestD = d; best = p; } });
          placeCache = { lat: lat, lng: lng, province: best ? best[0] : '', district: best ? best[1] : '', label: best ? best[1] || store.fullName(best[0]) : '내 위치', at: Date.now() };
          step = 'found'; paint();
        }).catch(function () { step = 'fail'; paint(); });
      }, function (err) {
        step = (err && err.code === 1) ? 'denied' : 'fail'; paint();
      }, { enableHighAccuracy: false, timeout: 30000, maximumAge: 60000 });
    }
    paint();
  };

  /* ══════════ 지역 설정 확인 시트 (시·군·구 선택 → 확인 후 확정) ══════════ */
  SHEETS.v6regionconfirm = function (params, api) {
    var province = (params && params.p) || '경기';
    var d = (params && params.d) || '';
    var nation = province === '전국';
    var name = nation ? '전국' : [store.fullName(province), d].filter(Boolean).join(' ');
    ui.openSheet({
      title: '지역 설정 확인',
      build: function (body) {
        body.appendChild(h('div', { class: 'hero-card v6-regionfound' },
          h('div', { class: 'hero-ic' }, icon(nation ? 'stack' : 'pin')),
          h('h2', { text: withRo(name) + ' 설정할까요?' }),
          h('p', { text: nation ? '지역을 좁히지 않고 행사·강좌·지원금·이용처를 전국 기준으로 보여 드려요. 지역은 언제든 바꿀 수 있어요.' : '이 동네 기준으로 주변 주차장·화장실·착한가격 업소와 행사·혜택을 보여 드려요. 지역은 언제든 바꿀 수 있어요.' })));
        body.appendChild(mkBtn(nation ? '전국으로 보기' : '이 동네로 보기', 'btn-primary', function () {
          app.closeSheetSilent();
          app.regionChosen(province, d);
        }, 'check'));
        body.appendChild(mkBtn('다시 고르기', 'btn-outline', function () { app.closeSheet(); }, 'back'));
      }
    });
    ui._sheetName = 'v6regionconfirm';
  };

  /* ══════════ 탭 2: 혜택 ══════════ */
  var BENEFIT_CHIPS = [
    { key: 'deadlines', label: '마감 임박', icon: 'time', tint: 't-red', desc: '오늘·곧 끝나는 혜택' },
    { key: 'events', label: '행사', icon: 'calendar', tint: 't-purple', desc: '동네 축제·공연·전시' },
    { key: 'classes', label: '강좌', icon: 'pen', tint: 't-blue', desc: '평생학습·동네 강좌' },
    { key: 'gov24', label: '지원금', icon: 'heart', tint: 't-green', desc: '정부24 복지·현금' },
    { key: 'facilities', label: '공공시설', icon: 'home', tint: 't-teal', desc: '체육관·회의실 예약' },
    { key: 'rental', label: '물품 대여', icon: 'layers', tint: 't-indigo', desc: '공구·생활용품 대여' },
    { key: 'energy', label: '에너지바우처', icon: 'stack', tint: 't-amber', desc: '냉난방 요금 지원' },
    { key: 'culture', label: '문화누리', icon: 'star', tint: 't-pink', desc: '공연·도서·여행' },
    { key: 'sports', label: '스포츠강좌', icon: 'check2', tint: 't-sky', desc: '취약 청소년 수강료' },
    { key: 'childcare', label: '아이돌봄', icon: 'homeheart', tint: 't-orange', desc: '방문 돌봄 서비스' },
    /* v6.11: 어르신 돌봄 — 지원금(gov24)에서 어르신 사업만 골라 보는 전용 화면(#senior)으로 간다 */
    { key: 'senior', label: '어르신 돌봄', icon: 'senior', tint: 't-brand', desc: '돌봄·요양·일자리' },
    { key: 'training', label: '직업훈련', icon: 'type', tint: 't-violet', desc: '내일배움카드 훈련' },
    { key: 'manual', label: '제도 매뉴얼', icon: 'list', tint: 't-slate', desc: '주요 제도 5개 요약' },
    { key: 'business', label: '사업자 지원', icon: 'tag', tint: 't-lime', desc: '중소기업 지원 공고' }
  ];
  /* v6.2: 소문(SOMUN) 스타일 네모 타일 그리드 — 마감 임박은 상단 강조 배너, 나머지 12개는 4열×3행 */
  /* v6.3: 12개 중분류를 2열×6행 가로 카드(아이콘 그대로 + 제목 + 1줄 설명)로 바꾸고, 안쪽 화면에 요약·포털 길잡이 추가 */
  /* v6.12: '어르신 돌봄'(senior)도 다른 항목과 같은 일반 타일로 — 아이돌봄 바로 옆, 13개 모두 2열 그리드(같은 크기·스타일) */
  var BENEFIT_TILE_ORDER = ['events', 'classes', 'gov24', 'facilities', 'rental', 'energy', 'culture', 'sports', 'childcare', 'senior', 'training', 'manual', 'business'];
  function benefitChip(key) { return BENEFIT_CHIPS.filter(function (c) { return c.key === key; })[0]; }

  /* ══════════ v6-13: 지원금(gov24) 6개 묶음 분야 필터 + 마감됨 뒤로 정렬 ══════════
     gov24-benefits*.json 의 raw.field 10개 값(임신·출산, 보육·교육, 보건·의료, 보호·돌봄, 주거·자립, 생활안정,
     고용·창업, 문화·환경, 행정·안전, 농림축산어업)을 빠짐없이 5묶음에 매핑하고, 그 밖의 새 분야는 'etc'로 안전하게 포함한다. */
  var GOV24_GROUPS = [
    { key: 'all', label: '전체', fields: [] },
    { key: 'family', label: '출산·육아', fields: ['임신·출산', '보육·교육'] },
    { key: 'care', label: '돌봄·의료', fields: ['보건·의료', '보호·돌봄'] },
    { key: 'living', label: '주거·생활', fields: ['주거·자립', '생활안정'] },
    { key: 'work', label: '일자리·창업', fields: ['고용·창업'] },
    { key: 'etc', label: '문화·안전·농어업', fields: ['문화·환경', '행정·안전', '농림축산어업'] }
  ];
  var GOV24_FIELD_GROUP = {};
  /* 선택한 분야를 화면 안에서 기억한다 — '내 조건에 맞는 혜택만' 토글이 화면을 다시 그려도 유지. 다른 분류로 나가면 초기화. */
  var GOV24_GROUP_MEMO = { key: 'all' };
  GOV24_GROUPS.forEach(function (g) { (g.fields || []).forEach(function (f) { GOV24_FIELD_GROUP[f] = g.key; }); });
  function gov24GroupOf(it) {
    var f = String(((it && it.raw) || {}).field || '').trim();
    return GOV24_FIELD_GROUP[f] || 'etc';
  }
  /* 칩 라벨은 '·' 경계에서만 줄바꿈되게 조각낸다(textContent 는 원래 라벨 그대로) */
  function gov24ChipLabel(label) {
    var parts = String(label).split('·');
    if (parts.length < 2) return [label];
    return parts.map(function (p, i) { return h('span', { class: 'v613-gov-chip-seg', text: i < parts.length - 1 ? (p + '·') : p }); });
  }
  /* 기본 정렬: 마감 임박·진행 중(0) → 상시·기간 안내(1) → 마감됨(2).
     같은 순위 안에서는 진행 중은 마감 임박순, 상시가 기간 안내보다 먼저. */
  function gov24SortKey(it) {
    var r = (it && it.raw) || {};
    var d = U.dday(r.endDate);
    if (r.status === 'close' || (d !== null && d < 0)) return { rank: 2, sub: 0, d: 0 };
    if (r.status === 'open') return { rank: 0, sub: 0, d: d === null ? 99999 : d };
    return { rank: 1, sub: r.status === 'always' ? 0 : 1, d: 0 };
  }
  function gov24Sorted(items) {
    return items.map(function (it, i) { return { it: it, i: i, k: gov24SortKey(it) }; }).sort(function (a, b) {
      if (a.k.rank !== b.k.rank) return a.k.rank - b.k.rank;
      if (a.k.sub !== b.k.sub) return a.k.sub - b.k.sub;
      if (a.k.d !== b.k.d) return a.k.d - b.k.d;
      return a.i - b.i;
    }).map(function (x) { return x.it; });
  }

  /* ── v6.3: 혜택 카테고리 한눈에 요약(대상·혜택·사용법) ── */
  var V63_NOTE = '금액·기준은 연도와 지자체에 따라 달라질 수 있어요. 신청 전 공식 안내를 확인하세요.';
  var V63_SUMMARY = {
    events: { title: '동네 행사는 뭘 볼 수 있나요?', who: '누구나 (행사별 대상·예약 여부 확인)', what: '지자체·시설의 축제·공연·전시·체험 행사 (무료·유료)', how: '목록에서 행사를 골라 일정·장소·비용을 확인하고, 상세의 공식 안내에서 예약·입장 방법을 확인하세요.' },
    classes: { title: '동네 강좌는 어디서 듣나요?', who: '기관·강좌별로 달라요 (성인·청소년·어르신·유아 등)', what: '주민자치회·평생학습관·구청 등이 여는 문화·교양·체육 강좌 (무료·유료)', how: '목록에서 접수 중·접수 예정 강좌를 골라 기관·수강료를 확인하고, 상세의 공식 안내에서 접수하세요.' },
    gov24: { title: '정부24 지원금은 뭔가요?', who: '소득·연령·상황 기준이 맞는 개인·가구 (사업마다 달라요)', what: '현금·현물·바우처·서비스 등 정부·지자체 지원 (사업별 상이)', how: '‘내 조건’을 먼저 고르면 받을 수 있는 혜택을 추려 드려요. 상세에서 지원 대상·신청 기간을 확인하고 정부24·주민센터에서 신청하세요.', note: V63_NOTE },
    facilities: { title: '공공시설은 어떻게 쓰나요?', who: '누구나 (시설별 이용 자격·시간 확인)', what: '체육관·회의실·강의실·강당 등 공공시설 개방 (무료·유료)', how: '상세에서 운영 시간·이용료·예약 방법을 확인하고 운영 기관에 문의·예약하세요.' },
    rental: { title: '물품 대여는 뭔가요?', who: '지역 주민 (기관별 대여 기준 확인)', what: '생활공구·캠핑용품·휠체어 등 공공 물품 대여 (무료·유료)', how: '목록에서 물품을 고르고 상세의 운영 기관에 전화로 예약·수령 방법을 확인하세요. 다른 지역 물품은 공유누리에서 검색할 수 있어요.' },
    energy: { title: '에너지바우처는 뭔가요?', who: '생계·의료·주거·교육급여 수급자 중 노인·영유아·장애인·임산부·한부모·다자녀 등 세대원 기준을 충족한 가구', what: '2026년 1인 세대 295,200원 ~ 4인 이상 세대 701,300원 (세대원 수별 상이) · 냉·난방 요금(전기·도시가스·등유·LPG·연탄)', how: '2026.6.15~12.31 읍·면·동 행정복지센터 또는 복지로에서 신청 → 국민행복카드(실물) 또는 요금차감(가상)으로 사용', note: V63_NOTE },
    culture: { title: '문화누리카드는 뭔가요?', who: '6세 이상 기초생활수급자·차상위계층 (2020.12.31 이전 출생)', what: '2026년 1인 연 15만원 (+ 청소년 13~18세·준고령 60~64세 1만원 추가) · 공연·영화·도서·국내여행·체육활동', how: '2.2~11.30 주민센터 방문 또는 문화누리 누리집·앱에서 발급·충전 → 12.31까지 카드로 결제', note: V63_NOTE },
    sports: { title: '스포츠강좌이용권은 뭔가요?', who: '만 5~18세 유·청소년 중 기초생활수급자·차상위계층·법정 한부모 가족', what: '1인당 월 최대 10.5만원, 연 12개월 스포츠강좌 수강료 지원 (기준별 상이)', how: '스포츠강좌이용권 홈페이지 또는 시·군·구청·주민센터에서 신청 → 선정 후 등록된 체육시설 강좌를 카드로 결제', note: V63_NOTE },
    childcare: { title: '아이돌봄 서비스는 뭔가요?', who: '생후 3개월~만 12세 아동 · 맞벌이·한부모·다자녀 등 양육 공백 가정', what: '아이돌보미가 집으로 방문 (시간제 기본형 시간당 12,790원) · 소득기준(중위 75~250%)에 따라 정부지원 10~85%', how: '읍·면·동 주민센터·복지로·아이돌봄 홈페이지에서 신청 → 소득유형 결정 후 지역 제공기관에서 연계', note: V63_NOTE },
    training: { title: '직업훈련은 뭔가요?', who: '구직자·재직자 등 (소득·재직·학업 상태에 따른 제외 요건 확인)', what: '국민내일배움카드로 훈련비의 일부 또는 전액 지원 (5년간 300~500만원 한도, 과정별 자비부담금 상이)', how: '고용24에서 카드 발급 신청 → 훈련 과정 검색·수강, 과정별 자비부담금 확인', note: V63_NOTE },
    manual: { title: '제도 매뉴얼은 뭔가요?', who: '국민내일배움카드·문화누리카드·스포츠강좌이용권·아이돌봄서비스·에너지바우처 5개 제도', what: '제도마다 대상·혜택·신청 방법을 짧게 정리했어요', how: '제도를 골라 상세 안내를 보고, 공식 안내 링크에서 연도별 자격·기간·금액을 확인하세요' },
    business: { title: '사업자 지원은 뭔가요?', who: '중소기업·소상공인·기관 (공고별 자격 요건 확인)', what: '경영·기술·창업·수출·인력·내수·금융 분야 보조금·융자 공고', how: '공고 상세에서 신청 기간·자격·내용을 확인하고 원문 공고에서 신청하세요' }
  };
  /* ── v6.3: 공식 포털 4개 분류의 포털 링크(지원 프로그램 use.links와 같은 주소)
     v6-10: 포털 4곳의 지역 직링크를 실제로 확인(2027-01-02)해, 쿼리가 먹는 곳은 시·도·시군구·시설명을 넘긴다.
       · 스포츠강좌이용권 memberFacilityList.do?menuNo=8&topMenuNo=1&brtcCd=…&signguCd=…&keyword=…
         → 페이지가 시·도/시군구/검색어를 미리 채우고 그대로 조회한다(브라우저에서 총 1건 결과 확인).
       · 아이돌봄서비스 /front/board/center?ctpv=… → 시·도를 미리 선택하고 시군구 목록까지 채워 준다.
         (sgg·keyWord 파라미터는 서버가 searchParam 으로 넘기기만 하고 페이지 스크립트가 쓰지 않아 적용되지 않는다.)
       · 문화누리카드·에너지바우처는 페이지가 URL 쿼리를 무시(POST/AJAX 전용)라 직링크 불가 → 지역 선택 안내를 그대로 둔다. */
  var V63_PORTAL = {
    culture: { sub: 'culture', url: 'https://www.mnuri.kr/useOfCard/offlineMerchants.do', label: '문화누리카드 오프라인 가맹점 검색' },
    sports: { sub: 'sports', url: 'https://svoucher.kspo.or.kr/course/memberFacilityList.do?menuNo=8&topMenuNo=1', label: '지역별 체육시설·강좌 검색' },
    childcare: { sub: 'childcare', url: 'https://www.idolbom.go.kr/front/board/center', label: '아이돌봄서비스 지역별 센터 조회' },
    energy: { sub: 'energy', url: 'https://www.energyv.or.kr/use/prvd_agen_list.do', label: '국민행복카드 실물카드 가맹점 검색' }
  };
  var V63_PORTAL_KEYS = ['culture', 'sports', 'childcare', 'energy'];
  /* 스포츠강좌이용권 시·도 코드(code/selectSidoCodeJs.do 실측) — 전남·광주는 '전남광주'(12) 하나로 묶여 있다 */
  var SPORTS_SIDO = { '서울': '11', '부산': '26', '대구': '27', '인천': '28', '광주': '12', '대전': '30', '울산': '31', '세종': '36', '경기': '41', '강원': '51', '충북': '43', '충남': '44', '전북': '52', '전남': '12', '경북': '47', '경남': '48', '제주': '50' };
  /* 스포츠강좌이용권 시군구 코드(code/selectSigunguCodeJs.do 실측) — 우리 앱 시군구 251곳 중 248곳(인천 동구·서구·중구는 2026 개편으로 코드 불일치라 시·도까지만 연결) */
var SPORTS_SGG = { "강원 강릉시":"51150", "강원 고성군":"51820", "강원 동해시":"51170", "강원 삼척시":"51230", "강원 속초시":"51210", "강원 양구군":"51800", "강원 양양군":"51830", "강원 영월군":"51750", "강원 원주시":"51130", "강원 인제군":"51810", "강원 정선군":"51770", "강원 철원군":"51780", "강원 춘천시":"51110", "강원 태백시":"51190", "강원 평창군":"51760", "강원 홍천군":"51720", "강원 화천군":"51790", "강원 횡성군":"51730", "경기 가평군":"41820", "경기 고양시 덕양구":"41280", "경기 고양시 일산동구":"41280", "경기 고양시 일산서구":"41280", "경기 과천시":"41290", "경기 광명시":"41210", "경기 광주시":"41610", "경기 구리시":"41310", "경기 군포시":"41410", "경기 김포시":"41570", "경기 남양주시":"41360", "경기 동두천시":"41250", "경기 부천시 소사구":"41190", "경기 부천시 오정구":"41190", "경기 부천시 원미구":"41190", "경기 성남시 분당구":"41130", "경기 성남시 수정구":"41130", "경기 성남시 중원구":"41130", "경기 수원시 권선구":"41110", "경기 수원시 영통구":"41110", "경기 수원시 장안구":"41110", "경기 수원시 팔달구":"41110", "경기 시흥시":"41390", "경기 안산시 단원구":"41270", "경기 안산시 상록구":"41270", "경기 안성시":"41550", "경기 안양시 동안구":"41170", "경기 안양시 만안구":"41170", "경기 양주시":"41630", "경기 양평군":"41830", "경기 여주시":"41670", "경기 연천군":"41800", "경기 오산시":"41370", "경기 용인시 기흥구":"41460", "경기 용인시 수지구":"41460", "경기 용인시 처인구":"41460", "경기 의왕시":"41430", "경기 의정부시":"41150", "경기 이천시":"41500", "경기 파주시":"41480", "경기 평택시":"41220", "경기 포천시":"41650", "경기 하남시":"41450", "경기 화성시":"41590", "경남 거제시":"48310", "경남 거창군":"48880", "경남 고성군":"48820", "경남 김해시":"48250", "경남 남해군":"48840", "경남 밀양시":"48270", "경남 사천시":"48240", "경남 산청군":"48860", "경남 양산시":"48330", "경남 의령군":"48720", "경남 진주시":"48170", "경남 창녕군":"48740", "경남 창원시 마산합포구":"48120", "경남 창원시 마산회원구":"48120", "경남 창원시 성산구":"48120", "경남 창원시 의창구":"48120", "경남 창원시 진해구":"48120", "경남 통영시":"48220", "경남 하동군":"48850", "경남 함안군":"48730", "경남 함양군":"48870", "경남 합천군":"48890", "경북 경산시":"47290", "경북 경주시":"47130", "경북 고령군":"47830", "경북 구미시":"47190", "경북 군위군":"27720", "경북 김천시":"47150", "경북 문경시":"47280", "경북 봉화군":"47920", "경북 상주시":"47250", "경북 성주군":"47840", "경북 안동시":"47170", "경북 영덕군":"47770", "경북 영양군":"47760", "경북 영주시":"47210", "경북 영천시":"47230", "경북 예천군":"47900", "경북 울릉군":"47940", "경북 울진군":"47930", "경북 의성군":"47730", "경북 청도군":"47820", "경북 청송군":"47750", "경북 칠곡군":"47850", "경북 포항시 남구":"47110", "경북 포항시 북구":"47110", "광주 광산구":"12330", "광주 남구":"12270", "광주 동구":"12210", "광주 북구":"12300", "광주 서구":"12240", "대구 남구":"27200", "대구 달서구":"27290", "대구 달성군":"27710", "대구 동구":"27140", "대구 북구":"27230", "대구 서구":"27170", "대구 수성구":"27260", "대구 중구":"27110", "대전 대덕구":"30230", "대전 동구":"30110", "대전 서구":"30170", "대전 유성구":"30200", "대전 중구":"30140", "부산 강서구":"26440", "부산 금정구":"26410", "부산 기장군":"26710", "부산 남구":"26290", "부산 동구":"26170", "부산 동래구":"26260", "부산 부산진구":"26230", "부산 북구":"26320", "부산 사상구":"26530", "부산 사하구":"26380", "부산 서구":"26140", "부산 수영구":"26500", "부산 연제구":"26470", "부산 영도구":"26200", "부산 중구":"26110", "부산 해운대구":"26350", "서울 강남구":"11680", "서울 강동구":"11740", "서울 강북구":"11305", "서울 강서구":"11500", "서울 관악구":"11620", "서울 광진구":"11215", "서울 구로구":"11530", "서울 금천구":"11545", "서울 노원구":"11350", "서울 도봉구":"11320", "서울 동대문구":"11230", "서울 동작구":"11590", "서울 마포구":"11440", "서울 서대문구":"11410", "서울 서초구":"11650", "서울 성동구":"11200", "서울 성북구":"11290", "서울 송파구":"11710", "서울 양천구":"11470", "서울 영등포구":"11560", "서울 용산구":"11170", "서울 은평구":"11380", "서울 종로구":"11110", "서울 중구":"11140", "서울 중랑구":"11260", "세종 세종시":"36110", "울산 남구":"31140", "울산 동구":"31170", "울산 북구":"31200", "울산 울주군":"31710", "울산 중구":"31110", "인천 강화군":"28710", "인천 계양구":"28245", "인천 남구":"28170", "인천 남동구":"28200", "인천 부평구":"28237", "인천 연수구":"28185", "인천 옹진군":"28720", "전남 강진군":"12780", "전남 고흥군":"12740", "전남 곡성군":"12720", "전남 광양시":"12190", "전남 구례군":"12730", "전남 나주시":"12170", "전남 담양군":"12710", "전남 목포시":"12110", "전남 무안군":"12810", "전남 보성군":"12750", "전남 순천시":"12150", "전남 신안군":"12870", "전남 여수시":"12130", "전남 영광군":"12830", "전남 영암군":"12800", "전남 완도군":"12850", "전남 장성군":"12840", "전남 장흥군":"12770", "전남 진도군":"12860", "전남 함평군":"12820", "전남 해남군":"12790", "전남 화순군":"12760", "전북 고창군":"52790", "전북 군산시":"52130", "전북 김제시":"52210", "전북 남원시":"52190", "전북 무주군":"52730", "전북 부안군":"52800", "전북 순창군":"52770", "전북 완주군":"52710", "전북 익산시":"52140", "전북 임실군":"52750", "전북 장수군":"52740", "전북 전주시 덕진구":"52110", "전북 전주시 완산구":"52110", "전북 정읍시":"52180", "전북 진안군":"52720", "제주 서귀포시":"50130", "제주 제주시":"50110", "충남 계룡시":"44250", "충남 공주시":"44150", "충남 금산군":"44710", "충남 논산시":"44230", "충남 당진시":"44270", "충남 보령시":"44180", "충남 부여군":"44760", "충남 서산시":"44210", "충남 서천군":"44770", "충남 아산시":"44200", "충남 예산군":"44810", "충남 천안시 동남구":"44130", "충남 천안시 서북구":"44130", "충남 청양군":"44790", "충남 태안군":"44825", "충남 홍성군":"44800", "충북 괴산군":"43760", "충북 단양군":"43800", "충북 보은군":"43720", "충북 영동군":"43740", "충북 옥천군":"43730", "충북 음성군":"43770", "충북 제천시":"43150", "충북 증평군":"43745", "충북 진천군":"43750", "충북 청원군":"43110", "충북 청주시 상당구":"43110", "충북 청주시 흥덕구":"43110", "충북 충주시":"43130" };
  /* 아이돌봄서비스 지역별 센터 조회의 광역(시·도) 코드 — 그 페이지 안 wideCenters 실측값. 전남·광주는 C0505 하나 */
  var IDOL_CTPV = { '서울': 'C0491', '부산': 'C0492', '대구': 'C0493', '인천': 'C0494', '광주': 'C0505', '대전': 'C0496', '울산': 'C0497', '세종': 'C0560', '경기': 'C0498', '강원': 'C0500', '충북': 'C0501', '충남': 'C0502', '전북': 'C0503', '전남': 'C0505', '경북': 'C0506', '경남': 'C0490', '제주': 'C0504' };

  function portalSubOf(link) { return (link && link.sub) || ''; }
  function sportsSggCode() {
    var r = store.region, d = store.district || '';
    if (!r || !d || store.isNationwide) return '';
    return SPORTS_SGG[r + ' ' + d] || '';
  }
  /* 포털 주소에 우리 지역(시·도·시군구·시설명)을 쿼리로 붙인다 — 지원하지 않는 포털은 원래 주소 그대로 */
  function v63PortalUrl(link, name) {
    var sub = portalSubOf(link);
    var url = link && link.url ? link.url : '';
    if (sub === 'sports') {
      var sd = SPORTS_SIDO[store.region];
      if (!sd || store.isNationwide) return url;
      var parts = ['menuNo=8', 'topMenuNo=1', 'brtcCd=' + sd];
      var sg = sportsSggCode();
      if (sg) parts.push('signguCd=' + sg);
      if (name) parts.push('keyword=' + encodeURIComponent(String(name).replace(/\s+/g, ' ').trim()));
      return 'https://svoucher.kspo.or.kr/course/memberFacilityList.do?' + parts.join('&');
    }
    if (sub === 'childcare') {
      var cc = IDOL_CTPV[store.region];
      if (!cc || store.isNationwide) return url;
      return 'https://www.idolbom.go.kr/front/board/center?ctpv=' + cc;
    }
    /* 에너지바우처: 시·도/시군구 코드 파라미터(searchSigu·searchSigngu)는 서버가 무시하지만,
       상세주소 칸(searchAreaDetail)은 주소 글자로 걸러 준다(예: '군포시' → 203건, '경기도' → 23,116건 확인).
       가맹점명(searchKeyword)도 서버가 걸러 준다(예: '산본주유소'). */
    if (sub === 'energy') {
      /* 상세(시설명이 있을 때)는 가맹점명으로만 찾는다 — 자료가 시·도 단위 표본이라
         내 지역과 시설 실제 소재지가 다를 수 있어 지역까지 걸면 0건이 될 수 있다.
         목록 화면(시설명 없음)은 내 지역 가맹점으로 걸러 준다. */
      if (name) return url + '?searchKeyword=' + encodeURIComponent(String(name).replace(/\s+/g, ' ').trim());
      var qs = [];
      if (!store.isNationwide) {
        var ed = (store.district || '').split(' ')[0];
        var ea = ed || (store.region ? store.fullName(store.region) : '');
        if (ea) qs.push('searchAreaDetail=' + encodeURIComponent(ea));
      }
      if (!qs.length) return url;
      return url + '?' + qs.join('&');
    }
    return url;
  }
  /* 지역 파라미터를 붙일 수 있는(직링크가 되는) 포털인지 — 시설명 복사 같은 대체 버튼을 둘지 결정할 때도 쓴다 */
  function v63PortalDirect(sub) {
    if (sub === 'sports') return Boolean(SPORTS_SIDO[store.region] && !store.isNationwide);
    if (sub === 'childcare') return Boolean(IDOL_CTPV[store.region] && !store.isNationwide);
    if (sub === 'energy') return Boolean(!store.isNationwide && (store.district || store.region));
    return false;
  }
  function v63GuideText(sub) {
    var region = store.region, dist = store.district;
    if (store.isNationwide || (!region && !dist)) return '이동 후 원하는 시/도·시군구를 선택해 조회해 주세요.';
    if (sub === 'sports' && SPORTS_SIDO[region]) return dist && sportsSggCode() ? '공식 포털을 열면 [' + region + ' → ' + dist + ']가 선택된 시설 목록이 바로 나와요.' : '공식 포털을 열면 [' + region + ']가 선택돼 있어요. 시군구를 고르면 시설 목록이 나와요.';
    if (sub === 'childcare' && IDOL_CTPV[region]) return '공식 포털을 열면 [' + region + ']가 선택돼 있어요. ' + (dist ? dist + '를 고르면 지역 센터가 나와요.' : '시군구를 고르면 지역 센터가 나와요.');
    if (sub === 'energy' && !store.isNationwide) return '공식 포털을 열면 [' + (dist ? region + ' → ' + dist : region) + '] 가맹점만 걸러서 바로 보여 줘요.';
    if (dist) return '공식 포털은 지역 직링크를 지원하지 않아요. 이동 후 [' + region + ' → ' + dist + ']를 선택하고 복사한 시설명을 붙여 넣어 조회하시면 빨라요!';
    return '공식 포털은 지역 직링크를 지원하지 않아요. 이동 후 [' + region + ']에서 시군구를 선택하고 복사한 시설명을 붙여 넣어 조회하시면 빨라요!';
  }
  function v63GuideBox(sub, name) {
    var region = store.region, dist = store.district;
    var box = h('div', { class: 'v63-guide', role: 'note' });
    if (store.isNationwide || (!region && !dist)) {
      box.appendChild(h('p', { text: '이동 후 원하는 시/도·시군구를 선택해 조회해 주세요.' }));
      return box;
    }
    if (sub === 'sports' && SPORTS_SIDO[region]) {
      var sgOk = Boolean(dist && sportsSggCode());
      box.appendChild(h('strong', { text: '공식 포털이 지역을 미리 골라 열려요.' }));
      var ps = h('p');
      ps.appendChild(document.createTextNode('열면 '));
      ps.appendChild(h('b', { text: sgOk ? (region + ' → ' + dist) : region }));
      ps.appendChild(document.createTextNode(sgOk ? '가 선택된 시설 목록이 바로 나와요.' : '가 선택돼 있어요. 시군구를 고르면 시설 목록이 나와요.'));
      box.appendChild(ps);
      return box;
    }
    if (sub === 'childcare' && IDOL_CTPV[region]) {
      box.appendChild(h('strong', { text: '공식 포털이 시·도를 미리 골라 열려요.' }));
      var pc = h('p');
      pc.appendChild(document.createTextNode('열면 '));
      pc.appendChild(h('b', { text: region }));
      pc.appendChild(document.createTextNode('가 선택돼 있고 시군구 목록이 열려 있어요. ' + (dist ? '[' + dist + ']를 고르면 지역 센터가 나와요.' : '시군구를 고르면 지역 센터가 나와요.')));
      box.appendChild(pc);
      return box;
    }
    if (sub === 'energy') {
      if (name) {
        box.appendChild(h('strong', { text: '공식 포털에서 가맹점명으로 바로 찾아 줘요.' }));
        var pn = h('p');
        pn.appendChild(document.createTextNode('열면 '));
        pn.appendChild(h('b', { text: name }));
        pn.appendChild(document.createTextNode(' 이(가) 검색어에 채워져 있어요.'));
        box.appendChild(pn);
        return box;
      }
      box.appendChild(h('strong', { text: '공식 포털이 지역으로 미리 걸러 열려요.' }));
      var pe = h('p');
      pe.appendChild(document.createTextNode('열면 '));
      pe.appendChild(h('b', { text: dist ? (region + ' → ' + dist) : region }));
      pe.appendChild(document.createTextNode(' 가맹점만 걸러서 바로 보여 줘요.'));
      box.appendChild(pe);
      return box;
    }
    box.appendChild(h('strong', { text: '공식 포털은 지역 직링크를 지원하지 않아요.' }));
    var p = h('p');
    p.appendChild(document.createTextNode('이동 후 '));
    p.appendChild(h('b', { text: dist ? (region + ' → ' + dist) : region }));
    p.appendChild(document.createTextNode(dist ? '를 선택하고 복사한 시설명을 붙여 넣어 조회하시면 빨라요!' : '에서 시군구를 선택하고 복사한 시설명을 붙여 넣어 조회하시면 빨라요!'));
    box.appendChild(p);
    return box;
  }
  function v63PortalBlock(ctx, link, opts) {
    var sub = portalSubOf(link);
    var box = h('div', { class: 'v63-portal' });
    box.appendChild(v63GuideBox(sub, opts && opts.name));
    var b = h('button', { type: 'button', class: 'btn-primary v63-portal-btn' }, h('span', { text: '공식 신청·조회 포털 ↗' }));
    b.addEventListener('click', function () { ctx.navigate('external', { url: v63PortalUrl(link, opts && opts.name), label: link.label || '공식 신청·조회 포털' }); });
    box.appendChild(b);
    if (link.label) box.appendChild(h('p', { class: 'v63-portal-link', text: link.label }));
    return box;
  }
  function v63CopyBtn(label, text) {
    var b = h('button', { type: 'button', class: 'btn-outline v63-copy-btn' }, icon('copy2'), h('span', { text: label }));
    b.addEventListener('click', function () { copyText(text, '복사했어요'); });
    return b;
  }
  function v63CopyCard(rowEl, name, address) {
    var card = h('div', { class: 'v63-item-card' });
    card.appendChild(rowEl);
    var acts = h('div', { class: 'v63-copy-row' });
    acts.appendChild(v63CopyBtn('시설명 복사', name || ''));
    if (address) acts.appendChild(v63CopyBtn('주소 복사', address));
    card.appendChild(acts);
    return card;
  }
  function v63Summary(sub) {
    var s = V63_SUMMARY[sub];
    if (!s) return null;
    var box = h('div', { class: 'v63-summary', role: 'note', attrs: { 'aria-label': s.title } });
    box.appendChild(h('p', { class: 'v63-summary-title', text: s.title }));
    var ul = h('ul', { class: 'v63-summary-list' });
    [['대상', s.who], ['혜택', s.what], ['사용법', s.how]].forEach(function (r) {
      ul.appendChild(h('li', {}, h('span', { class: 'v63-summary-label', text: r[0] }), h('span', { class: 'v63-summary-text', text: r[1] })));
    });
    box.appendChild(ul);
    if (s.note) box.appendChild(h('p', { class: 'v63-summary-note', text: s.note }));
    return box;
  }
  NK.v63 = {
    keys: V63_PORTAL_KEYS,
    portal: function (sub) { return V63_PORTAL[sub] || null; },
    portalUrl: v63PortalUrl,
    portalDirect: v63PortalDirect,
    guideText: v63GuideText,
    portalBlock: v63PortalBlock,
    copyBtn: v63CopyBtn,
    copyCard: v63CopyCard,
    summary: v63Summary
  };
  var benefitChipScroll = { x: 0 };
  var DIR_OF = { culture: { k: 'culture', detail: 'cultureDetail' }, sports: { k: 'sports', detail: 'sportsDetail' }, childcare: { k: 'childcare', detail: 'place' } };

  function deadlineRow(d, ctx) {
    var b = h('button', { type: 'button', class: 'row deadline-row' },
      h('span', { class: 'row-ic' }, icon(d.kind === 'training' ? 'calendar' : 'tag')),
      h('span', { class: 'row-main' },
        h('span', { class: 'row-title' }, h('span', { text: d.title }), d.kind !== 'training' && d.dday <= 7 ? h('span', { class: 'pill-tag v5-owner', text: d.dday === 0 ? '오늘 마감' : 'D-' + d.dday }) : null),
        h('span', { class: 'row-sub', text: d.sub })),
      icon('arrow', 'chev'));
    b.addEventListener('click', function () { ctx.navigate(d.route, d.params); });
    return b;
  }
  function benefitRow(ctx, opts) {
    var b = ui.row({ icon: opts.icon || 'tag', title: opts.title, sub: opts.sub, onClick: opts.onClick });
    return b;
  }
  function localNote(host, res) { if (res && res.note) host.appendChild(note(res.note)); }

  function loadBenefits(sub, ctx, opts) {
    opts = opts || {};
    var today = U.todayKst();
    var district = store.district || '';
    if (sub === 'deadlines') return data.deadlines().then(function (all) { return { kind: 'deadlines', all: all }; });
    if (sub === 'events') {
      return data.scoped('events', {}).then(function (res) {
        var items = res.items.filter(function (it) { var r = it.raw; return (!r.end || r.end >= today); });
        /* V6.0: 고른 시·군에 행사가 없을 때 다른 시·군(오산·파주 등) 행사가 섞이지 않게 기본은 같은 시·군만 보여 준다 */
        if (district && !opts.all) items = items.filter(function (it) { return data.districtMatch(it, district); });
        items.sort(function (a, b) { return String(a.raw.start || a.raw.end || '9999').localeCompare(String(b.raw.start || b.raw.end || '9999')); });
        return { kind: 'list', res: res, items: items, noDistrict: Boolean(district && !opts.all), row: function (it) {
          var r = it.raw;
          var when = [U.dotDate(r.start), r.end && r.end !== r.start ? U.dotDate(r.end) : ''].filter(Boolean).join(' ~ ');
          var sub = [when, r.venue || data.areaOf(it.address) || it.district, r.cost === 'free' ? '무료' : ''].filter(Boolean).join(' · ');
          return { icon: 'calendar', title: it.name, sub: sub, onClick: function () { ctx.navigate('event', { cat: 'events', id: it.id }); } };
        } };
      });
    }
    if (sub === 'classes') {
      function openClasses(list) { return list.filter(function (it) { var st = data.classStatus(it.raw); return st === '접수 중' || st === '접수 예정'; }); }
      function sortClasses(list) { return list.sort(function (a, b) { return String(a.raw.closes || a.raw.end || '9999').localeCompare(String(b.raw.closes || b.raw.end || '9999')); }); }
      var classRow = function (ctx) { return function (it) {
        var r = it.raw;
        var fee = Number(r.fee) === 0 ? '무료' : (isFinite(Number(r.fee)) ? U.won(r.fee) : '수강료 확인');
        return { icon: 'calendar', title: it.name, sub: [data.classStatus(r), r.institution, fee].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('lesson', { cat: 'classes', id: it.id }); } };
      }; };
      return data.scoped('classes', {}).then(function (res) {
        var items = sortClasses(openClasses(res.items));
        if (district && !opts.all) {
          var mine = items.filter(function (it) { return data.districtMatch(it, district); });
          if (mine.length) return { kind: 'list', res: res, items: mine, row: classRow(ctx) };
          /* 내 시·군에 모집 중인 강좌가 없으면 시·도 전체에서 다시 찾는다 */
          return data.scoped('classes', { district: '', fallback: false }).then(function (prov) {
            var provItems = sortClasses(openClasses(prov.items));
            if (provItems.length) return { kind: 'list', res: { note: store.regionLabel() + '에 모집 중인 강좌가 없어 ' + store.fullName(store.region) + ' 전체에서 찾았어요' }, items: provItems, row: classRow(ctx) };
            return { kind: 'list', res: res, items: [], row: classRow(ctx) };
          }).catch(function () { return { kind: 'list', res: res, items: [], row: classRow(ctx) }; });
        }
        return { kind: 'list', res: res, items: items, row: classRow(ctx) };
      });
    }
    if (sub === 'gov24') {
      return data.scoped('gov24', {}).then(function (res) {
        var items = res.items.filter(function (it) {
          if (it.raw.status === 'close') return false;
          if (/시연\s*테스트|테스트\s*\(운영\)/.test(String(it.name || ''))) return false;
          return true;
        });
        return { kind: 'gov24', res: res, items: items };
      });
    }
    if (sub === 'facilities' || sub === 'rental' || sub === 'energy') {
      return data.places(sub, {}).then(function (res) {
        var route = detailRoute(sub);
        return { kind: 'list', res: res, items: res.items, row: function (it) {
          return { icon: 'pin', title: it.name, sub: [data.summaryOf(it), it.address ? (data.areaOf(it.address) || '') : ''].filter(Boolean).join(' · '), onClick: function () { ctx.navigate(route, { cat: sub, id: it.id }); } };
        } };
      });
    }
    if (sub === 'culture' || sub === 'sports' || sub === 'childcare') {
      var d = DIR_OF[sub];
      return data.useDirectory(d.k, {}).then(function (res) {
        return { kind: 'dir', res: res, items: res.items, row: function (it) {
          return { icon: 'pin', title: it.name, sub: [it.address || it.district, it.phone].filter(Boolean).join(' · ') || d.k, onClick: function () { ctx.navigate(d.detail, { k: d.k, id: it.id }); } };
        } };
      });
    }
    if (sub === 'training') {
      return data.scoped('training', {}).then(function (res) {
        var items = res.items.filter(function (it) { return it.raw.status !== '모집마감'; });
        return { kind: 'list', res: res, items: items, row: function (it) {
          var r = it.raw;
          return { icon: 'calendar', title: it.name, sub: [r.institution, r.status, r.start ? U.dotDate(r.start) + ' 시작' : ''].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('bizdetail', { cat: 'training', id: it.id }); } };
        } };
      });
    }
    if (sub === 'business') {
      return data.scoped('business', {}).then(function (res) {
        var items = res.items.filter(function (it) { return !/취소|중단|폐지/.test(String(it.name || '') + String(it.raw.status || '')); });
        return { kind: 'list', res: res, items: items, row: function (it) {
          var r = it.raw;
          return { icon: 'tag', title: it.name, sub: [r.agency || r.ministry, r.applyPeriod || (r.end ? '~' + r.end : '')].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('bizdetail', { cat: 'business', id: it.id }); } };
        } };
      });
    }
    if (sub === 'manual') {
      return data.supportPrograms().then(function (list) {
        return { kind: 'list', res: null, items: list, row: function (p) {
          return { icon: 'stack', title: p.name, sub: [p.audience, p.summary].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('manualdetail', { k: p.key }); } };
        } };
      });
    }
    return Promise.resolve({ kind: 'list', res: null, items: [], row: null });
  }

  function pagerList(host, items, makeRow, opts, ctx, stateKey) {
    opts = opts || {};
    var initial = opts.initial || 10, step = opts.step || 20, limit = opts.limit || 80, unit = opts.unit || '건';
    /* v6.6: ‘더보기’로 펀침한 수를 화면 상태에 보관해 뒤로 돌아오면 그대로 펀쳐 보여 준다 */
    var saved = (ctx && stateKey) ? Number(ctx.ui()[stateKey]) : 0;
    var expanded = (saved > initial ? Math.min(saved, limit) : initial);
    function paint() {
      host.replaceChildren();
      var shown = Math.min(items.length, expanded, limit);
      for (var i = 0; i < shown; i++) { var row = makeRow(items[i], i); if (row) host.appendChild(row); }
      if (items.length > shown && shown < limit) {
        var remain = Math.min(items.length, limit) - shown;
        host.appendChild(h('div', { class: 'pad-bottom' }));
        host.appendChild(mkBtn('더보기 (남은 ' + remain + unit + ')', 'btn-outline v62-more-btn', function () {
          expanded = Math.min(expanded + step, limit);
          if (ctx && stateKey) { var patch = {}; patch[stateKey] = expanded; ctx.saveUI(patch); }
          paint();
        }));
      } else if (items.length > limit) {
        host.appendChild(note(opts.moreNote || ('상위 ' + limit + unit + '만 보여 드려요.')));
      }
    }
    paint();
  }

  /* ── 혜택 탭 루트: 소문 앱 스타일 네모 타일 그리드 ── */
  function benefitTilesView(ctx) {
    ctx.chrome({ title: '혜택', back: false });
    /* v6-13: 혜택 루트로 나오면 지원금 분야 선택을 기본('전체')으로 되둔다 */
    GOV24_GROUP_MEMO.key = 'all';
    var root = h('div', { class: 'v6-benefits v62-benefits-home' });
    root.appendChild(h('p', { class: 'note v62-benefit-region', text: store.regionLabel() + ' 기준 · 보고 싶은 혜택을 골라 주세요' }));
    /* 마감 임박 강조 배너 타일 */
    var dl = benefitChip('deadlines');
    var banner = h('button', { type: 'button', class: 'v62-banner-tile' },
      h('span', { class: 'v62-banner-ic' }, icon('time')),
      h('span', { class: 'v62-banner-main' }, h('strong', { text: dl.label }), h('span', { text: '오늘·곧 마감되는 혜택 모아보기' })),
      icon('arrow', 'chev'));
    banner.addEventListener('click', function () { ctx.navigate('benefits', { sub: 'deadlines' }); });
    root.appendChild(banner);
    /* 13개 중분류 → v6.3 2열 가로 카드(기존 SVG 아이콘·컬러 틴트 그대로 + 제목 + 1줄 설명)
       v6.12: '어르신 돌봄'도 전용 넓은 카드 없이 같은 타일로 — 마지막 홀수 1개는 같은 너비로 좌측 정렬 */
    var grid = h('div', { class: 'v63-card-grid', role: 'group', 'aria-label': '혜택 분류' });
    function tileButton(c) {
      var b = h('button', { type: 'button', class: 'v62-tile v63-card ' + c.tint },
        h('span', { class: 'v62-tile-ic' }, icon(c.icon)),
        h('span', { class: 'v63-tile-body' },
          h('span', { class: 'v62-tile-label v63-tile-label', text: c.label }),
          h('span', { class: 'v63-tile-desc', text: c.desc || '' })));
      b.addEventListener('click', function () {
        if (c.key === 'senior') { ctx.navigate('senior', {}); return; }
        ctx.navigate('benefits', { sub: c.key });
      });
      return b;
    }
    BENEFIT_TILE_ORDER.forEach(function (key) {
      var c = benefitChip(key);
      if (!c) return;
      grid.appendChild(tileButton(c));
    });
    root.appendChild(grid);
    return root;
  }

  function benefitsSubView(ctx, subHit) {
    var sub = subHit.key;
    var p = ctx.params || {};
    var district = store.district || '';
    var st = ctx.ui();
    if (sub !== 'gov24') GOV24_GROUP_MEMO.key = 'all';
    ctx.chrome({ title: subHit.label, back: true, showRegion: false });
    var root = h('div', { class: 'v6-benefits v62-benefits-sub' });

    /* 전환 칩 — 선택 칩이 보이도록 가로 스크롤 위치를 기억·복원(v6.2) */
    var chips = h('div', { class: 'chips-wrap v6-sub-chips v62-sub-chips', role: 'group', 'aria-label': '혜택 분류' });
    BENEFIT_CHIPS.forEach(function (c) {
      var b = h('button', { type: 'button', text: c.label, attrs: { 'aria-pressed': String(sub === c.key) } });
      b.addEventListener('click', function () {
        /* v6.11: '어르신 돌봄'은 혜택 하위 목록이 아니라 전용 화면(#senior)으로 */
        if (c.key === 'senior') { ctx.navigate('senior', {}); return; }
        if (sub === c.key) return;
        benefitChipScroll.x = chips.scrollLeft;
        ctx.saveUI({ chipScroll: chips.scrollLeft });
        ctx.replace('benefits', { sub: c.key });
      });
      chips.appendChild(b);
    });
    chips.addEventListener('scroll', function () {
      benefitChipScroll.x = chips.scrollLeft;
      if (st.paintedChips) ctx.saveUI({ chipScroll: chips.scrollLeft });
    }, { passive: true });
    root.appendChild(chips);

    /* v6.3: 카테고리 안쪽 맨 위 — 대상·혜택·사용법 3줄 요약 */
    var sumBox = v63Summary(sub);
    if (sumBox) root.appendChild(sumBox);

    var condBar = h('div');
    var tools = h('div', { class: 'v6-benefit-tools' });
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'rows v6-benefit-list' });
    var tail = h('div');
    root.appendChild(condBar);
    root.appendChild(tools);
    root.appendChild(status);
    root.appendChild(list);
    root.appendChild(tail);

    /* 화면이 붙은 뒤 칩 스크롤 위치 복원 + 선택 칩이 화면 밖이면 가운데로 (DATA 로딩 후 붙으므로 연결될 때까지 기다린다) */
    (function restoreChips() {
      var tries = 60;
      (function tick() {
        if (!chips.isConnected) { if (--tries > 0) setTimeout(tick, 30); return; }
        try {
          var max = Math.max(0, chips.scrollWidth - chips.clientWidth);
          var wantX = (typeof st.chipScroll === 'number') ? st.chipScroll : (benefitChipScroll.x || 0);
          chips.scrollLeft = Math.min(wantX, max);
          var sel = chips.querySelector('button[aria-pressed="true"]');
          if (sel) {
            var cr = chips.getBoundingClientRect(), sr = sel.getBoundingClientRect();
            if (sr.left < cr.left + 2 || sr.right > cr.right - 2) {
              try { sel.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) {}
            }
          }
          benefitChipScroll.x = chips.scrollLeft;
          st.paintedChips = true;
        } catch (e) {}
      })();
    })();

    var payload = { sub: sub, mine: p.mine === '1' };
    var cond = store.readConditions();
    var hasCond = Boolean(cond.band || cond.tags.length);
    /* v6-13: 지원금 6개 묶음 분야 필터 — 내 조건 카드 바로 아래 2줄×3칸, 제자리 필터(팝업·재렌더 없음) */
    var govGroup = 'all';
    var govRefresh = null;
    var groupBtns = {};
    if (sub === 'gov24') {
      var sum = store.conditionSummary();
      var rowCond = h('button', { type: 'button', class: 'v6-cond-bar' },
        h('span', { class: 'row-ic' }, icon('heart')),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: '내 조건' }), h('span', { class: 'row-sub', text: sum || '나이대·상황을 고르면 맞는 혜택만 골라 드려요' })),
        h('span', { class: 'v6-cond-edit', text: '수정' }));
      rowCond.addEventListener('click', function () { app.openSheet('v6conditions', { from: 'gov24' }); });
      condBar.appendChild(rowCond);
      if (GOV24_GROUPS.some(function (g) { return g.key === st.govCat; })) GOV24_GROUP_MEMO.key = st.govCat;
      govGroup = GOV24_GROUP_MEMO.key;
      try { ctx.saveUI({ govCat: govGroup }); } catch (e) {}
      var groupBox = h('div', { class: 'v613-gov-group' },
        h('p', { class: 'v613-gov-group-label', text: '지원금 분야' }));
      var groupGrid = h('div', { class: 'v613-gov-group-grid', role: 'group', 'aria-label': '지원금 분야' });
      GOV24_GROUPS.forEach(function (g) {
        var gb = h('button', { type: 'button', class: 'v613-gov-chip', attrs: { 'aria-pressed': String(g.key === govGroup) } }, gov24ChipLabel(g.label));
        gb.addEventListener('click', function () {
          if (govGroup === g.key) return;
          govGroup = g.key;
          GOV24_GROUP_MEMO.key = govGroup;
          for (var k in groupBtns) groupBtns[k].setAttribute('aria-pressed', String(k === govGroup));
          try { ctx.saveUI({ govCat: govGroup }); } catch (e) {}
          if (govRefresh) govRefresh();
        });
        groupBtns[g.key] = gb;
        groupGrid.appendChild(gb);
      });
      groupBox.appendChild(groupGrid);
      condBar.appendChild(groupBox);
      if (hasCond) {
        var mChip = h('button', { type: 'button', class: 'chip-toggle' + (payload.mine ? ' on' : ''), text: payload.mine ? '✓ 내 조건에 맞는 혜택만' : '내 조건에 맞는 혜택만', attrs: { 'aria-pressed': String(payload.mine) } });
        mChip.addEventListener('click', function () {
          var next = { sub: 'gov24' }; if (!payload.mine) next.mine = '1';
          ctx.replace('benefits', next);
        });
        tools.appendChild(mChip);
      }
    }

    return loadBenefits(sub, ctx, { all: p.all === '1' }).then(function (dataRes) {
      if (!ctx.isCurrent()) return root;
      if (dataRes.kind === 'deadlines') {
        var all = dataRes.all || [];
        var person = all.filter(function (d) { return d.owner === 'person'; });
        var biz = all.filter(function (d) { return d.owner !== 'person'; });
        status.textContent = '마감일이 정해진 혜택 ' + all.length + '건 · 개인 ' + person.length + '건 · 사업자·기관 ' + biz.length + '건';
        if (!all.length) {
          list.appendChild(pageState('time', '마감이 임박한 혜택이 없어요', '지금 접수 중인 혜택 중 마감일이 있는 것이 없어요.', [{ label: '지원금 보기', primary: true, onClick: function () { ctx.replace('benefits', { sub: 'gov24' }); } }]));
          return root;
        }
        if (person.length) {
          list.appendChild(h('h3', { class: 'v6-sub-title', text: '내가 받을 수 있는 개인 혜택 (' + person.length + ')' }));
          var personHost = h('div');
          list.appendChild(personHost);
          pagerList(personHost, person, function (d) { return deadlineRow(d, ctx); }, { initial: 10, step: 20, limit: 80, unit: '건' }, ctx, 'pgPerson');
        }
        if (biz.length) {
          list.appendChild(h('h3', { class: 'v6-sub-title', text: '사업자·기관 공고 (' + biz.length + ')' }));
          var bizHost = h('div');
          list.appendChild(bizHost);
          pagerList(bizHost, biz, function (d) { return deadlineRow(d, ctx); }, { initial: 3, step: 20, limit: 80, unit: '건' }, ctx, 'pgBiz');
        }
        return root;
      }

      if (dataRes.kind === 'gov24') {
        var items = dataRes.items.slice();
        var c = store.readConditions();
        if (payload.mine) {
          var alertApi = NK.alerts && NK.alerts.conditionMatch;
          items = items.filter(function (it) { return alertApi ? alertApi(it, c) : true; });
        }
        /* v6-13: 마감 임박·진행 중 → 상시 → 마감됨 순으로 정렬해 맨 위에 '마감됨'이 오지 않게 */
        items = gov24Sorted(items);
        localNote(condBar, dataRes.res);
        if (!items.length) {
          list.appendChild(pageState('tag', payload.mine ? '내 조건에 맞는 혜택이 없어요' : '표시할 혜택이 없어요', payload.mine ? '조건을 바꾸거나 전체 혜택을 다시 확인해 보세요.' : '이 지역에 등록된 지원금 정보가 아직 없어요.', payload.mine ? [{ label: '전체 혜택 보기', primary: true, onClick: function () { ctx.replace('benefits', { sub: 'gov24' }); } }, { label: '내 조건 수정', onClick: function () { app.openSheet('v6conditions', { from: 'gov24' }); } }] : []));
          return root;
        }
        var govRow = function (it) {
          return ui.row({ icon: 'tag', title: it.name, sub: [data.gov24Deadline(it.raw), it.raw.org].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); } });
        };
        /* 제자리 갱신: 선택한 분야로 거른 목록·건수만 다시 칠한다(화면 재렌더·팝업 없음). 내 조건 필터와 AND. */
        govRefresh = function () {
          var listItems = govGroup === 'all' ? items : items.filter(function (it) { return gov24GroupOf(it) === govGroup; });
          list.replaceChildren();
          status.textContent = store.regionLabel() + ' · ' + listItems.length + '건' + (payload.mine ? ' · 내 조건 기준' : '');
          if (!listItems.length) {
            var g = GOV24_GROUPS.filter(function (x) { return x.key === govGroup; })[0];
            list.appendChild(pageState('tag', (g ? g.label : '') + ' 분야의 지원금이 없어요', '다른 분야를 골라 보거나 전체 지원금을 확인해 보세요.', [{ label: '전체 지원금 보기', primary: true, onClick: function () { if (groupBtns.all) groupBtns.all.click(); } }]));
            return;
          }
          pagerList(list, listItems, govRow, { initial: 10, step: 20, limit: 80, unit: '건', moreNote: '상위 80건만 보여 드려요. 통합검색에서 사업명으로 찾아보세요.' }, ctx, govGroup === 'all' ? 'pgList' : 'pgList:' + govGroup);
        };
        govRefresh();
        return root;
      }

      var res = dataRes.res;
      var listItems = dataRes.items || [];
      if (res && res.note) status.textContent = res.note + ' · ' + listItems.length + '건';
      else status.textContent = (sub === 'manual' ? '주요 제도 ' + listItems.length + '개' : (store.regionLabel() + ' · ' + listItems.length + '건'));
      if (!listItems.length) {
        if (sub === 'events' && dataRes.noDistrict && store.region && store.district) {
          status.textContent = district + ' · 0건';
          list.appendChild(pageState('calendar', store.regionLabel() + '에는 행사가 없어요', '다른 동네를 고르거나 ' + store.fullName(store.region) + ' 전체 행사를 볼 수 있어요.', [
            { label: store.fullName(store.region) + ' 전체 행사 보기', primary: true, onClick: function () { ctx.replace('benefits', { sub: 'events', all: '1' }); } },
            { label: '지역 변경', onClick: function () { ctx.navigate('region'); } }
          ]));
          return root;
        }
        var emptyTitle = { events: '행사가 없어요', classes: '모집 중인 강좌가 없어요', facilities: '공공시설이 없어요', rental: '물품 대여 정보가 없어요', energy: '에너지바우처 가맹점이 없어요', culture: '문화누리 이용처가 없어요', sports: '스포츠강좌 시설이 없어요', childcare: '아이돌봄 기관이 없어요', training: '모집 중인 훈련 과정이 없어요', business: '사업자 지원 공고가 없어요' }[sub] || '표시할 항목이 없어요';
        list.appendChild(pageState('tag', emptyTitle, store.regionLabel() + ' 기준으로 찾은 자료가 없어요. 다른 지역을 골라 보세요.', [{ label: '지역 변경', primary: true, onClick: function () { ctx.navigate('region'); } }]));
        return root;
      }
      var limit = sub === 'culture' ? 60 : 80;
      var unit = (sub === 'culture' || sub === 'sports' || sub === 'childcare' || sub === 'facilities' || sub === 'rental' || sub === 'energy') ? '곳' : (sub === 'manual' ? '개' : '건');
      var needsPortal = V63_PORTAL_KEYS.indexOf(sub) > -1;
      pagerList(list, listItems, function (it) {
        var o = dataRes.row(it);
        if (!o) return null;
        var rowEl = benefitRow(ctx, o);
        if (!needsPortal || !NK.v63) return rowEl;
        /* v6.3: 포털이 지역 직링크를 지원하지 않는 곳 — 목록 카드마다 시설명·주소 복사 버튼 */
        return NK.v63.copyCard(rowEl, it.name || o.title || '', it.address || it.district || '');
      }, { initial: 10, step: 20, limit: limit, unit: unit, moreNote: '상위 ' + limit + unit + '만 보여 드려요.' }, ctx, 'pgList');
      if (needsPortal) {
        var portalLink = NK.v63 && NK.v63.portal(sub);
        if (portalLink) tail.appendChild(NK.v63.portalBlock(ctx, portalLink));
      }
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(pageState('warning', '불러오지 못했어요', '연결을 확인하고 다시 시도해 주세요.', [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }]));
      return root;
    });
  }

  function benefitsView(ctx) {
    var p = ctx.params || {};
    /* 옛 딥링크(#gov 등)는 라벨('지원금')로, 새 링크는 키('gov24')로 들어올 수 있어 둘 다 받는다 */
    var subHit = BENEFIT_CHIPS.filter(function (c) { return c.key === p.sub || c.label === p.sub; })[0];
    if (!subHit) return benefitTilesView(ctx);
    /* v6.11: #benefits?sub=senior 로 들어와도 어르신 돌봄 전용 화면을 그린다 */
    if (subHit.key === 'senior') return seniorView(ctx);
    return benefitsSubView(ctx, subHit);
  }
  S.benefits = function (ctx) { return benefitsView(ctx); };

  /* ══════════ v6-10: 어르신 돌봄·지원 (홈 '어르신' 칩 전용 목록) ══════════
     지원금(gov24) 데이터에서 어르신 관련 사업만 골라 보여 준다.
     매칭 기준: 사업명·요약·지원대상에 '노인·어르신·장기요양·치매·경로당·노인일자리·노인맞춤돌봄' 중 하나가 들어간 사업.
     데이터 범위는 지원금 목록과 같다 — 전국 공통(중앙부처) + 선택 지역(시·도) 지자체 혜택. */
  var SENIOR_RE = /노인|어르신|장기요양|치매|경로당|노인일자리|노인맞춤돌봄/;
  function isSeniorBenefit(it) {
    var r = it.raw || {};
    return SENIOR_RE.test([it.name, r.summary, r.target].filter(Boolean).join(' '));
  }
  function seniorView(ctx) {
    ctx.chrome({ title: '어르신 돌봄·지원', back: true, showRegion: false });
    var root = h('div', { class: 'v6-benefits v610-senior' });
    root.appendChild(ui.guide('어르신(노인)을 위한 돌봄·요양·치매·일자리·복지 사업을 모았어요. 사업명·요약·지원대상에 노인·어르신·장기요양·치매·경로당·노인일자리·노인맞춤돌봄이 들어간 사업이 대상이에요.'));
    var regionRow = ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region', {}); } });
    root.appendChild(h('div', { class: 'rows v610-senior-region' }, regionRow));
    var status = h('p', { class: 'note', text: '불러오는 중…' });
    var list = h('div', { class: 'rows v6-benefit-list v610-senior-list' });
    root.appendChild(status); root.appendChild(list);
    return data.scoped('gov24', {}).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var items = res.items.filter(function (it) {
        if (it.raw.status === 'close') return false;
        if (/시연\s*테스트|테스트\s*\(운영\)/.test(String(it.name || ''))) return false;
        return isSeniorBenefit(it);
      });
      items.sort(function (a, b) {
        var da = U.dday(a.raw.endDate), db = U.dday(b.raw.endDate);
        return (da === null ? 9999 : da) - (db === null ? 9999 : db);
      });
      var central = items.filter(function (it) { return !it.region; });
      var local = items.filter(function (it) { return Boolean(it.region); });
      status.textContent = store.regionLabel() + ' · 어르신 지원 ' + items.length + '건 (전국 공통 ' + central.length + '건' + (local.length ? ' · 지역 ' + local.length + '건' : '') + ')';
      if (!items.length) {
        list.appendChild(pageState('heart', '어르신 관련 사업이 없어요', store.regionLabel() + ' 기준으로 찾은 사업이 없어요. 다른 지역을 골라 보거나 혜택 탭의 지원금에서 확인해 보세요.', [
          { label: '지역 변경', primary: true, onClick: function () { ctx.navigate('region'); } },
          { label: '지원금 전체 보기', onClick: function () { ctx.navigate('benefits', { sub: 'gov24' }); } }
        ]));
        return root;
      }
      if (central.length) {
        list.appendChild(h('h3', { class: 'v6-sub-title', text: '전국 공통 · 중앙부처 (' + central.length + ')' }));
        var cHost = h('div'); list.appendChild(cHost);
        pagerList(cHost, central, function (it) {
          return ui.row({ icon: 'tag', title: it.name, sub: [data.gov24Deadline(it.raw), it.raw.org].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); } });
        }, { initial: 10, step: 20, limit: 80, unit: '건' }, ctx, 'pgSeniorCentral');
      }
      if (local.length) {
        list.appendChild(h('h3', { class: 'v6-sub-title', text: store.regionLabel() + ' 지자체 (' + local.length + ')' }));
        var lHost = h('div'); list.appendChild(lHost);
        pagerList(lHost, local, function (it) {
          return ui.row({ icon: 'tag', title: it.name, sub: [data.gov24Deadline(it.raw), it.raw.org].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); } });
        }, { initial: 10, step: 20, limit: 80, unit: '건' }, ctx, 'pgSeniorLocal');
      }
      list.appendChild(note('자세한 자격·신청 기간은 사업을 눌러 확인하고, 최종 안내는 담당 기관에 확인해 주세요.'));
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(pageState('warning', '불러오지 못했어요', '연결을 확인하고 다시 시도해 주세요.', [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }]));
      return root;
    });
  }
  S.senior = function (ctx) { return seniorView(ctx); };

  /* ══════════ 탭 3: 관심 ══════════ */
  function favKindLabel(f) {
    if (f.source === 'shops') return '업소';
    if (f.kind === 'gov24' || f.source === 'gov24') return '혜택';
    if (f.kind === 'event' || f.source === 'events' || f.source === 'classes') return '행사';
    if (f.kind === 'support') return '혜택';
    if (f.source === 'use') return '이용처';
    return '장소';
  }
  function favRouteOf(f) {
    if (f.route === 'manualdetail' || f.route === 'manualDetail') return { route: 'manualdetail', params: { k: String(f.id).replace(/^support:/, '') } };
    if (f.route === 'usedetail' || f.source === 'use') {
      var k = f.k || 'childcare';
      var d = DIR_OF[k] || DIR_OF.childcare;
      return { route: d.detail, params: { k: d.k, id: f.id } };
    }
    if (f.route && NK.screens[f.route]) return { route: f.route, params: { cat: f.source || 'facilities', id: f.id } };
    if (f.kind === 'gov24' || f.source === 'gov24') return { route: 'benefit', params: { cat: 'gov24', id: f.id } };
    return { route: detailRoute(f.source || 'facilities'), params: { cat: f.source || 'facilities', id: f.id } };
  }
  function androidBridge() { return NK.push && NK.push.androidBridge ? NK.push.androidBridge() : null; }

  function favView(ctx) {
    ctx.chrome({ title: '관심', back: false });
    var root = h('div', { class: 'v6-fav' });

    /* 내 조건 요약 + 수정 (간단 시트 1개) */
    var cond = store.readConditions();
    var condLabels = [];
    if (cond.band) { var bb = store.COND_BANDS.filter(function (x) { return x[0] === cond.band; })[0]; if (bb) condLabels.push(bb[1]); }
    cond.tags.forEach(function (k) { var t = store.COND_TAGS.filter(function (x) { return x.key === k; })[0]; if (t) condLabels.push(t.label); });
    var condCard = h('div', { class: 'card-box v6-fav-cond' });
    var editCond = h('button', { type: 'button', class: 'link-inline', text: '수정' });
    editCond.addEventListener('click', function () { app.openSheet('v6conditions', { from: 'fav' }); });
    condCard.appendChild(h('div', { class: 'cond-head' }, h('h3', { text: '내 조건' }), editCond));
    if (condLabels.length) {
      var pills = h('div', { class: 'pill-row' });
      condLabels.slice(0, 8).forEach(function (l) { pills.appendChild(h('span', { class: 'pill-tag', text: l })); });
      condCard.appendChild(pills);
    } else condCard.appendChild(h('p', { text: '아직 설정하지 않았어요. 나이대와 상황을 고르면 받을 수 있는 혜택을 골라 드려요.' }));
    root.appendChild(condCard);

    /* 관심 알림 스위치 (Android 12시간 관심 알림 / 웹 푸시) */
    var alertRows = h('div', { class: 'rows v6-fav-rows' });
    var bridge = androidBridge();
    if (bridge) {
      var on = store.readAndroidNotify();
      var swRow = h('button', { type: 'button', class: 'check-row', attrs: { role: 'switch', 'aria-checked': String(on) } },
        h('span', { class: 'row-ic' }, icon('bell')),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: '관심 알림 받기' }), h('span', { class: 'row-sub', text: on ? '켜짐' : '꺼짐' })),
        h('span', { class: 'switch' + (on ? ' on' : ''), attrs: { 'aria-hidden': 'true' } }));
      swRow.addEventListener('click', function () {
        var next = !store.readAndroidNotify();
        store.saveAndroidNotify(next);
        if (store.syncAndroidBridge) store.syncAndroidBridge();
        ui.toast(next ? '관심 혜택 알림을 켰어요' : '관심 혜택 알림을 껐어요');
        app.refresh();
      });
      alertRows.appendChild(swRow);
    } else if (NK.push && NK.push.row) {
      alertRows.appendChild(NK.push.row({ onGuide: function () { ctx.navigate('notify'); } }));
    }
    var topicRow = ui.row({ icon: 'filter', title: '관심 소식 주제', sub: store.readNews().topics.map(function (t) { return data.topicLabel(t); }).join(' · ') || '주제 고르기', onClick: function () { app.openSheet('v6topics'); } });
    alertRows.appendChild(topicRow);
    root.appendChild(alertRows);

    /* 저장한 항목 한 목록 (장소·행사·혜택·업소) */
    var head = h('h3', { class: 'v6-sub-title', text: '저장한 항목' });
    var list = h('div', { class: 'v6-fav-list' });
    root.appendChild(head);
    root.appendChild(list);

    function paintList() {
      list.replaceChildren();
      var favs = store.readFavorites();
      var shopIds = store.shopFavoriteIds ? store.shopFavoriteIds() : [];
      var entries = [];
      /* 착한가격 관심 업소는 readFavorites(source:'shops') 와 goodprice:favorites 둘 다에 들어가므로
         업소는 아래 shopIds 목록에서만 한 번 그린다 (중복 방지) */
      favs.forEach(function (f) { if (f.source === 'shops') return; entries.push({ type: 'fav', f: f, name: f.name || '(이름 없는 항목)', kind: favKindLabel(f) }); });
      head.textContent = '저장한 항목 (' + (entries.length + shopIds.length) + ')';
      if (!entries.length && !shopIds.length) {
        list.appendChild(pageState('heart', '아직 저장한 항목이 없어요', '장소·업소 상세에서 관심을 누르면 여기에 모여요.', [
          { label: '주변 둘러보기', primary: true, onClick: function () { app.switchTab('home'); } },
          { label: '혜택 보기', onClick: function () { app.switchTab('benefits'); } }
        ]));
        return;
      }
      entries.forEach(function (e) {
        var f = e.f;
        var r = favRouteOf(f);
        var row = ui.row({ icon: e.kind === '혜택' ? 'tag' : (e.kind === '행사' ? 'calendar' : (e.kind === '업소' ? 'heart' : 'pin')), title: e.name, sub: e.kind, onClick: function () { ctx.navigate(r.route, r.params); } });
        var star = h('button', { type: 'button', class: 'fav-star filled', aria: { label: e.name + ' 관심 해제' } }, icon('heart', null, true));
        star.addEventListener('click', function () {
          store.toggleFavorite(f);
          ui.toast('관심에서 해제했어요');
          paintList();
        });
        list.appendChild(h('div', { class: 'v41-pair v6-fav-pair' }, row, star));
      });
      if (shopIds.length) {
        var shopHost = h('div');
        list.appendChild(shopHost);
        data.loadRaw('shops').then(function (payload) {
          if (!ctx.isCurrent()) return;
          var ids = store.shopFavoriteIds ? store.shopFavoriteIds() : [];
          var items = payload.items.filter(function (it) { return ids.indexOf(String(it.id)) > -1; });
          items.forEach(function (it) {
            var low = data.shopLowestMenu(it);
            var row = ui.row({ icon: 'heart', title: it.name, sub: '업소' + (low ? ' · ' + low.name + ' ' + (low.price === null ? '가격 확인 필요' : U.won(low.price)) : ''), onClick: function () { ctx.navigate('shopdetail', { cat: 'shops', id: it.id }); } });
            var star = h('button', { type: 'button', class: 'fav-star filled', aria: { label: it.name + ' 관심 업소 해제' } }, icon('heart', null, true));
            star.addEventListener('click', function () { store.toggleShopFavorite(it); ui.toast('관심 업소에서 해제했어요'); paintList(); });
            shopHost.appendChild(h('div', { class: 'v41-pair v6-fav-pair' }, row, star));
          });
        }).catch(function () {});
      }
    }
    paintList();
    root.appendChild(h('p', { class: 'note', text: '기기에만 저장 · 로그인 없이 이 브라우저에 보관해요' }));
    return root;
  }
  S.fav = function (ctx) { return favView(ctx); };
  S.favplace = S.fav; S.places = S.fav; S.favnews = S.fav; S.favsupport = S.fav; S.favShop = S.fav; S.favshops = S.fav; S.directoryFav = S.fav;

  /* ── 내 조건 시트 ──
     v6-10: 칩을 누를 때마다 ui.openSheet 로 시트를 통째로 다시 열던 버그 수정 —
     시트는 처음 한 번만 열고, 이후 클릭은 그 자리에서 aria-pressed·'✓' 글자만 바꾼다(스크롤·포커스 유지). */
  SHEETS.v6conditions = function (params, api) {
    var cur = store.readConditions();
    var draft = { band: cur.band, tags: cur.tags.slice() };
    var bandEls = {}, tagEls = {};
    function sync() {
      store.COND_BANDS.forEach(function (b) {
        var btn = bandEls[b[0]];
        if (btn) btn.setAttribute('aria-pressed', String(draft.band === b[0]));
      });
      store.COND_TAGS.forEach(function (t) {
        var btn = tagEls[t.key];
        if (!btn) return;
        var on = draft.tags.indexOf(t.key) > -1;
        btn.setAttribute('aria-pressed', String(on));
        btn.textContent = (on ? '✓ ' : '') + t.label;
      });
    }
    ui.openSheet({
      title: '내 조건',
      build: function (body) {
        body.appendChild(note('나이대와 해당하는 상황만 골라 주세요. 고른 조건은 지원금 목록에서 ‘내 조건에 맞는 혜택만’으로 쓸 수 있어요.'));
        body.appendChild(h('h3', { class: 'sec-title', text: '나이대' }));
        var ageWrap = h('div', { class: 'chips-wrap tag-chips' });
        store.COND_BANDS.forEach(function (b) {
          var btn = h('button', { type: 'button', text: b[1], attrs: { 'aria-pressed': String(draft.band === b[0]) } });
          btn.addEventListener('click', function () { draft.band = draft.band === b[0] ? null : b[0]; sync(); });
          bandEls[b[0]] = btn;
          ageWrap.appendChild(btn);
        });
        body.appendChild(ageWrap);
        store.COND_GROUP_LABEL.forEach(function (g) {
          body.appendChild(h('h3', { class: 'sec-title', text: g }));
          var wrap = h('div', { class: 'chips-wrap tag-chips' });
          store.COND_TAGS.filter(function (t) { return t.group === g; }).forEach(function (t) {
            var on = draft.tags.indexOf(t.key) > -1;
            var btn = h('button', { type: 'button', text: (on ? '✓ ' : '') + t.label, attrs: { 'aria-pressed': String(on) } });
            btn.addEventListener('click', function () {
              var i = draft.tags.indexOf(t.key);
              if (i > -1) draft.tags.splice(i, 1); else draft.tags.push(t.key);
              sync();
            });
            tagEls[t.key] = btn;
            wrap.appendChild(btn);
          });
          body.appendChild(wrap);
        });
        body.appendChild(h('div', { class: 'pad-bottom' }));
        var row = h('div', { class: 'btn-row' });
        row.appendChild(mkBtn('초기화', 'btn-outline', function () { draft = { band: null, tags: [] }; sync(); }));
        row.appendChild(mkBtn('저장', 'btn-primary', function () {
          store.saveConditions({ band: draft.band, tags: draft.tags });
          if (NK.alerts && NK.alerts.ensure) NK.alerts.ensure(true).catch(function () {});
          api.close();
          ui.toast('내 조건을 저장했어요');
          app.refresh();
        }));
        body.appendChild(row);
      }
    });
    ui._sheetName = 'v6conditions';
  };

  /* ── 관심 소식 주제 시트 (토글 즉시 저장) ──
     v6-10: 체크행을 누를 때마다 시트를 다시 열던 버그 수정 — 행의 aria-pressed·체크 표시만 제자리에서 바꾼다. */
  SHEETS.v6topics = function (params, api) {
    var cur = store.readNews();
    var topics = cur.topics.slice();
    var rowEls = {};
    function syncTopics() {
      store.NEWS_TOPICS.forEach(function (t) {
        var r = rowEls[t];
        if (!r) return;
        var on = topics.indexOf(t) > -1;
        r.setAttribute('aria-pressed', String(on));
        var mark = r.querySelector('.checkmark');
        if (mark) {
          mark.classList.toggle('yes', on);
          if (on) mark.replaceChildren(icon('check')); else mark.replaceChildren();
        }
      });
    }
    ui.openSheet({
      title: '관심 소식 주제',
      build: function (body) {
        body.appendChild(note('혜택 탭의 행사·강좌·지원사업과 관심 소식에 보여 줄 주제를 골라요. 누르면 바로 저장돼요.'));
        store.NEWS_TOPICS.forEach(function (t) {
          var on = topics.indexOf(t) > -1;
          var r = ui.checkRow({
            icon: t === 'events' || t === 'classes' ? 'calendar' : (t === 'support' ? 'tag' : 'pin'),
            title: data.topicLabel(t), checked: on,
            onClick: function () {
              var i = topics.indexOf(t);
              if (i > -1) topics.splice(i, 1); else topics.push(t);
              var order = store.NEWS_TOPICS.filter(function (x) { return topics.indexOf(x) > -1; });
              store.saveNews({ topics: topics.slice(), order: order, show: true });
              syncTopics();
            }
          });
          rowEls[t] = r;
          body.appendChild(r);
        });
        body.appendChild(h('div', { class: 'pad-bottom' }));
        body.appendChild(mkBtn('닫기', 'btn-outline', function () { api.close(); app.refresh(); }));
      }
    });
    ui._sheetName = 'v6topics';
  };

  /* ── 혜택 변경 내역 시트 (옛 #benefitalerts 진입용) ── */
  SHEETS.v6alerts = function (params, api) {
    ui.openSheet({
      title: '혜택 변경 내역',
      build: function (body) {
        var box = h('div');
        body.appendChild(box);
        body.appendChild(h('div', { class: 'pad-bottom' }));
        body.appendChild(mkBtn('닫기', 'btn-outline', function () { api.close(); }));
        if (!NK.alerts || !NK.alerts.ensure) { box.appendChild(note('변경 내역을 확인할 수 없어요.')); return; }
        box.appendChild(ui.state({ loading: true, title: '확인 중', desc: '저장한 혜택과 관심 조건을 확인하고 있어요.' }));
        NK.alerts.ensure().then(function (snap) {
          box.replaceChildren();
          if (!snap || !snap.total) { box.appendChild(note('새로 바뀐 혜택이 없어요.')); return; }
          var list = h('div', { class: 'rows' });
          Object.keys(snap.changed || {}).forEach(function (id) {
            var hit = snap.changed[id];
            list.appendChild(ui.row({ icon: 'refresh', title: (hit.item && hit.item.name) || (hit.program && hit.program.name) || id, sub: '변경됨', onClick: function () {
              api.close();
              if (hit.item) app.push('benefit', { cat: 'gov24', id: hit.item.id });
              else if (hit.program) app.push('manualdetail', { k: hit.key });
            } }));
          });
          Object.keys(snap.fresh || {}).forEach(function (id) {
            var it = snap.fresh[id].item;
            list.appendChild(ui.row({ icon: 'bell', title: it.name, sub: '새 혜택 · ' + data.gov24Deadline(it.raw), onClick: function () { api.close(); app.push('benefit', { cat: 'gov24', id: it.id }); } }));
          });
          box.appendChild(list);
          box.appendChild(h('div', { class: 'pad-bottom' }));
          box.appendChild(mkBtn('모두 읽음', 'btn-primary', function () { NK.alerts.acknowledgeAll().then(function () { ui.toast('모두 확인했어요'); api.close(); }); }));
        }).catch(function () { box.replaceChildren(note('변경 내역을 확인하지 못했어요.')); });
      }
    });
    ui._sheetName = 'v6alerts';
  };

  /* ══════════ 통합 검색 결과 (종류 탭) ══════════ */
  var SEARCH_KINDS = [
    { key: 'all', label: '전체', cats: null },
    { key: 'place', label: '장소', cats: ['facilities', 'parking', 'toilets', 'rental', 'energy'] },
    { key: 'event', label: '행사', cats: ['events', 'classes'] },
    { key: 'benefit', label: '혜택', cats: ['gov24', 'business', 'training'] },
    { key: 'shop', label: '가게', cats: ['shops'] }
  ];
  S.results = function (ctx) {
    var q = (ctx.params.q || '').trim();
    var kind = ctx.params.kind || 'all';
    var st = ctx.ui();
    ctx.chrome({ title: '검색 결과' });
    var root = h('div', { class: 'v6-results' });
    var field = h('input', { type: 'search', placeholder: '주차장·화장실·착한가격·행사·혜택 다 찾기', attrs: { 'aria-label': '통합 검색', enterkeyhint: 'search' } });
    field.value = st.q != null ? st.q : q;
    field.addEventListener('input', function () { ctx.saveUI({ q: field.value }); });
    function submit() {
      var v = field.value.replace(/\s+/g, ' ').trim();
      if (!v) return;
      store.addRecent(v);
      ctx.replace('results', kind === 'all' ? { q: v } : { q: v, kind: kind });
    }
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    root.appendChild(h('div', { class: 'search-field v6-search' }, icon('search'), field, h('button', { type: 'button', class: 'v6-search-go', text: '검색', on: { click: submit } })));
    var kinds = h('div', { class: 'chips-wrap v6-sub-chips', role: 'group', 'aria-label': '검색 결과 종류' });
    SEARCH_KINDS.forEach(function (k) {
      var b = h('button', { type: 'button', text: k.label, attrs: { 'aria-pressed': String(kind === k.key) } });
      b.addEventListener('click', function () { if (kind !== k.key) ctx.replace('results', Object.assign({ q: q }, k.key === 'all' ? {} : { kind: k.key })); });
      kinds.appendChild(b);
    });
    root.appendChild(kinds);
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    if (!q) { status.textContent = '검색어를 입력해 주세요.'; return root; }
    var def = SEARCH_KINDS.filter(function (k) { return k.key === kind; })[0] || SEARCH_KINDS[0];
    status.textContent = '찾는 중…';
    var wantShop = def.key === 'all' || def.key === 'shop';
    var baseCats = def.cats ? def.cats.filter(function (c) { return c !== 'shops'; }) : null;
    return Promise.all([
      data.searchAll(q, baseCats ? { cats: baseCats } : {}),
      wantShop ? data.searchShops(q, {}).catch(function () { return { rows: [] }; }) : Promise.resolve({ rows: [] })
    ]).then(function (arr) {
      if (!ctx.isCurrent()) return root;
      var res = arr[0];
      var shopRows = (arr[1] && arr[1].rows) || [];
      var shopItems = shopRows.map(function (row) { var it = row.item; var copy = Object.assign({}, it); copy._menus = row.menus || []; return copy; });
      if (def.key === 'all') res.items = res.items.concat(shopItems);
      else if (def.key === 'shop') res.items = shopItems;
      if (res.items.length) {
        res.items.sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
      }
      status.textContent = '“' + q + '” · ' + res.items.length + '건' + (def.key === 'all' ? '' : ' · ' + def.label);
      if (!res.items.length) {
        list.appendChild(pageState('search', '검색 결과 없음', '“' + q + '”와 일치하는 항목이 없어요. 다른 검색어를 입력하거나 종류를 바꿔 보세요.', [{ label: '다시 검색', primary: true, onClick: function () { try { field.focus(); } catch (e) {} } }]));
        return root;
      }
      res.items.slice(0, 100).forEach(function (it) {
        var ic = it.cat === 'gov24' || it.cat === 'business' || it.cat === 'training' ? 'tag' : (it.cat === 'classes' || it.cat === 'events' ? 'calendar' : 'pin');
        var subTxt;
        if (it.cat === 'shops' && it._menus && it._menus.length) {
          var m0 = it._menus[0];
          subTxt = '착한가격 · ' + m0.name + ' ' + (m0.price === null ? '가격 확인 필요' : U.won(m0.price)) + (it._menus.length > 1 ? ' 외 ' + (it._menus.length - 1) : '');
        } else subTxt = data.catLabel(it.cat) + (data.summaryOf(it) ? ' · ' + data.summaryOf(it) : '');
        list.appendChild(ui.row({ icon: ic, title: it.name, sub: subTxt, onClick: function () { ctx.navigate(data.detailRouteFor(it.cat), { cat: it.cat, id: it.id }); } }));
      });
      if (res.items.length > 100) list.appendChild(note('상위 100건만 보여 드려요. 검색어나 종류를 좁혀 보세요.'));
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(pageState('warning', '검색하지 못했어요', '연결을 확인하고 다시 시도해 주세요.', [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }]));
      return root;
    });
  };

  /* ══════════ 착한가격 (목록/지도 · 검색·예산·정렬 간단히) ══════════ */
  function shopParams(st, over) {
    var o = Object.assign({ q: st.q || '', budget: st.budget || 0, sort: st.sort || 'base', view: st.view || '' }, over || {});
    var out = {};
    if (o.q) out.q = o.q;
    if (o.budget) out.budget = String(o.budget);
    if (o.sort && o.sort !== 'base') out.sort = o.sort;
    if (o.view === 'map') out.view = 'map';
    return out;
  }
  function shopState(ctx) {
    var p = ctx.params || {};
    var budget = Number(p.budget || 0); if (!isFinite(budget) || budget < 0) budget = 0;
    var sort = p.sort === 'price' || p.sort === 'name' || p.sort === 'latest' ? p.sort : 'base';
    return { q: (p.q || '').trim(), budget: budget, sort: sort, view: p.view === 'map' ? 'map' : 'list' };
  }
  function compareBarV6() {
    var pairs = store.readComparePairs();
    if (!pairs.length) return null;
    var wrap = h('div', { class: 'compare-bar' });
    var b = h('button', { type: 'button', class: pairs.length === 2 ? 'btn-primary' : 'btn-outline', disabled: pairs.length !== 2, text: pairs.length === 2 ? '두 곳 비교 (' + pairs.length + '/2)' : '한 곳 더 담아 주세요 (' + pairs.length + '/2)' });
    if (pairs.length === 2) b.addEventListener('click', function () { app.openSheet('compare'); });
    var clr = h('button', { type: 'button', class: 'btn-outline clear-cmp', text: '비우기', aria: { label: '비교 비우기' } });
    clr.addEventListener('click', function () { store.clearComparePairs(); ui.toast('비교를 비웠어요'); app.refresh(); });
    wrap.appendChild(b); wrap.appendChild(clr);
    return wrap;
  }
  function shopCardV6(ctx, row) {
    var item = row.item, menu = row.menu;
    var saved = store.isShopSaved(item.id);
    var pairs = store.readComparePairs();
    var mine = pairs.filter(function (p) { return p.shopId === String(item.id); })[0];
    var card = h('div', { class: 'v41-card shop-card v6-shop-card' });
    var nameBtn = h('button', { type: 'button', class: 'v41-name shop-name', text: item.name });
    nameBtn.addEventListener('click', function () { ctx.navigate('shopdetail', { cat: 'shops', id: item.id }); });
    var heart = h('button', { type: 'button', class: 'save-icon' + (saved ? ' on' : ''), aria: { label: item.name + (saved ? ' 관심 업소 해제' : ' 관심 업소 저장'), pressed: String(saved) } }, icon('heart', null, saved));
    heart.addEventListener('click', function () {
      var on = store.toggleShopFavorite(item);
      heart.classList.toggle('on', on); heart.setAttribute('aria-pressed', String(on));
      heart.setAttribute('aria-label', item.name + (on ? ' 관심 업소 해제' : ' 관심 업소 저장'));
      heart.replaceChildren(icon('heart', null, on));
      ui.toast(on ? '관심 업소에 저장했어요' : '관심 업소에서 해제했어요');
    });
    card.appendChild(h('div', { class: 'v41-line' }, nameBtn, heart));
    if (row.match === 'menu') card.appendChild(h('div', { class: 'v41-pill-line' }, h('span', { class: 'pill-tag', text: '검색한 메뉴 기준' })));
    card.appendChild(h('p', { class: 'v41-sub shop-match-price' },
      menu ? h('strong', { text: (menu.name || '메뉴') + ' · ' + (menu.price === null ? '가격 확인 필요' : U.won(menu.price)) })
        : h('strong', { text: '가격 확인 필요' }),
      menu && menu.unit ? h('span', { text: ' · ' + menu.unit }) : null));
    card.appendChild(h('p', { class: 'v41-sub', text: item.address || '' }));
    var acts = h('div', { class: 'btn-row shop-actions' });
    acts.appendChild(mkBtn('상세', 'btn-outline', function () { ctx.navigate('shopdetail', { cat: 'shops', id: item.id }); }));
    if (mine) {
      acts.appendChild(mkBtn('비교 해제', 'btn-primary', function () { store.removeCompareShop(item.id); ui.toast('비교에서 뺐어요 (' + store.readComparePairs().length + '/2)'); app.refresh(); }));
    } else {
      acts.appendChild(mkBtn('비교 담기', 'btn-outline', function () { v5AddCompare(ctx, row); }));
    }
    card.appendChild(acts);
    return card;
  }
  /* v5의 비교 담기 로직(메뉴 선택 시트·교체 확인 포함)을 그대로 쓰기 위해 임시 버튼을 눌러 준다 */
  function v5AddCompare(ctx, row) {
    if (!row.menu || row.menu.price === null) { ui.toast('가격을 확인할 수 없는 메뉴는 비교할 수 없어요'); return; }
    var menus = data.shopMenus(row.item);
    if (row.match === 'menu' || menus.length <= 1) { addPair(ctx, row, row.menu); return; }
    /* 메뉴가 여러 개면 메뉴 선택 시트 (v6.2: 히스토리에 쌓아 뒤로가기로 닫힘) */
    app.openSheetWith('비교할 메뉴 선택', function (body, api) {
      body.appendChild(note(row.item.name + '의 메뉴 중 비교할 메뉴를 골라 주세요.'));
      menus.forEach(function (m) {
        body.appendChild(ui.row({ icon: 'list', title: m.name, sub: (m.price === null ? '가격 확인 필요' : U.won(m.price)) + (m.unit ? ' · ' + m.unit : ''), onClick: function () { app.closeSheetSilent(); addPair(ctx, row, m); } }));
      });
      body.appendChild(h('div', { class: 'pad-bottom' }));
      body.appendChild(mkBtn('닫기', 'btn-outline', function () { api.close(); }));
    });
  }
  function addPair(ctx, row, menu) {
    if (!menu || menu.price === null) { ui.toast('가격을 확인할 수 없는 메뉴는 비교할 수 없어요'); return; }
    var pair = { shopId: String(row.item.id), menuId: menu.menuId, menuLabel: menu.name, unit: menu.unit || null, price: menu.price, asOf: row.asOf || '' };
    var list = store.readComparePairs();
    var existing = list.filter(function (p) { return p.shopId === pair.shopId; })[0];
    if (existing) {
      if (existing.menuId === pair.menuId) { ui.toast('이미 비교에 담은 업소예요'); return; }
      app.openSheetWith('다른 메뉴로 바꿀까요?', function (body, api) {
        body.appendChild(note(row.item.name + '은(는) 이미 비교에 담겨 있어요. 이 메뉴로 바꾸면 기존에 담은 메뉴는 빠져요.'));
        body.appendChild(mkBtn('교체하기', 'btn-primary', function () { store.removeCompareShop(pair.shopId); store.addComparePair(pair); app.closeSheetSilent(); ui.toast('비교 메뉴를 바꿨어요 (' + store.readComparePairs().length + '/2)'); app.refresh(); }));
        body.appendChild(h('div', { class: 'pad-bottom' }));
        body.appendChild(mkBtn('취소', 'btn-outline', function () { api.close(); }));
      });
      return;
    }
    var res = store.addComparePair(pair);
    if (!res.ok) { ui.toast('비교는 두 곳까지 담을 수 있어요. 기존 한 곳을 먼저 해제해 주세요'); return; }
    ui.toast('비교에 담았어요 (' + store.readComparePairs().length + '/2)');
    app.refresh();
  }

  function shopsView(ctx) {
    var st0 = ctx.ui ? ctx.ui() : {};
    var st = shopState(ctx);
    ctx.chrome({ title: '착한가격', back: false });
    var root = h('div', { class: 'v6-shops' });
    var field = h('input', { type: 'search', placeholder: '업소·메뉴 검색 (예: 김치찌개)', attrs: { 'aria-label': '업소·메뉴 검색', enterkeyhint: 'search' } });
    field.value = st0.q != null ? st0.q : st.q;
    if (ctx.saveUI) field.addEventListener('input', function () { ctx.saveUI({ q: field.value }); });
    function go() { ctx.replace('shops', shopParams(st, { q: field.value.replace(/\s+/g, ' ').trim() })); }
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    root.appendChild(h('div', { class: 'field-row' }, h('div', { class: 'search-field grow' }, icon('search'), field), mkBtn('검색', 'link-inline', go)));

    var budgetWrap = h('div', { class: 'chips-wrap shop-chips v6-budget-chips', role: 'group', 'aria-label': '예산' });
    [['전체', 0], ['5천원', 5000], ['1만원', 10000], ['1.5만원', 15000], ['2만원', 20000]].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[0], attrs: { 'aria-pressed': String(st.budget === o[1]) } });
      b.addEventListener('click', function () { ctx.replace('shops', shopParams(st, { budget: o[1] })); });
      budgetWrap.appendChild(b);
    });
    root.appendChild(budgetWrap);

    var tools = h('div', { class: 'v6-shop-tools' });
    tools.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], st.view, function (key) {
      ctx.replace('shops', shopParams(st, { view: key === 'map' ? 'map' : '' }));
    }, '보기 방식', { track: true }));
    var sortLabel = { base: (store.place ? '거리순' : '기본순'), price: '가격순', name: '이름순', latest: '최신순' }[st.sort] || '기본순';
    var sortBtn = mkBtn('정렬 · ' + sortLabel, 'btn-outline v6-sort-btn', function () { app.openSheet('sort', { route: 'shops', params: shopParams(st) }); }, 'sort');
    tools.appendChild(sortBtn);
    root.appendChild(tools);

    var mapHost = h('div', { class: 'v6-shop-map' }); if (st.view === 'map') root.appendChild(mapHost);
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'v41-list' });
    var barHost = h('div', { class: 'v6-cmp-bar-host' });
    root.appendChild(status); root.appendChild(list); root.appendChild(barHost);

    var gpsSort = Boolean(store.place);
    return Promise.all([data.activeCenter().catch(function () { return null; }), data.primePayments()]).then(function (pre) {
      var c0 = pre[0];
      return data.searchShops(st.q, { budget: st.budget, sort: st.sort, center: c0, hasGps: gpsSort }).then(function (r) { return [r, c0]; });
    }).then(function (arr) {
      if (!ctx.isCurrent()) return root;
      var res = arr[0], rows = res.rows, center = arr[1];
      var bar = compareBarV6(); if (bar) barHost.appendChild(bar);
      var total = res.total;
      if (!rows.length) {
        list.appendChild(pageState('search', '조건에 맞는 업소가 없어요', st.budget > 0 ? U.won(st.budget) + ' 이하인 검색 메뉴가 있는 업소가 없어요. 예산을 늘리거나 검색어를 바꿔 보세요.' : (st.q ? '“' + st.q + '”와 일치하는 업소·메뉴가 없어요.' : '이 지역에 등록된 업소가 없어요.'), [{ label: '검색·예산 초기화', primary: true, onClick: function () { ctx.replace('shops', {}); } }]));
        return root;
      }
      if (st.view === 'map') {
        var coords = rows.filter(function (r) { return U.validCoords(r.item.lat, r.item.lng); });
        if (!coords.length) {
          mapHost.appendChild(pageState('pin', '좌표가 없어 지도에 표시할 수 없어요', '목록에서 주소로 확인해 주세요.'));
        } else {
          var handle = ui.mapView(mapHost, {
            center: center || [Number(coords[0].item.lat), Number(coords[0].item.lng)], zoom: center ? 13 : 7,
            items: coords.map(function (r) { return r.item; }).slice(0, 80),
            onPick: function (it) { ctx.navigate('shopdetail', { cat: 'shops', id: it.id }); },
            onFail: function () { mapHost.replaceChildren(h('div', { class: 'map-canvas' }, h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 목록 보기는 계속 쓸 수 있어요.' })))); }
          });
          ctx.map(handle);
        }
      }
      rows.slice(0, 40).forEach(function (row) { list.appendChild(shopCardV6(ctx, row)); });
      status.textContent = '검색 ' + total + '곳' + (total > 40 ? ' 중 40곳 표시' : '') + (st.q ? ' · “' + st.q + '” 검색 메뉴 기준' : '') + (st.budget > 0 ? ' · 예산 ' + U.won(st.budget) + ' 이하' : '');
      if (total > 40) list.appendChild(note('40곳까지 표시해요. 검색어나 예산으로 좁혀 보세요.'));
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(pageState('warning', '불러오지 못했어요', '연결을 확인하고 다시 시도해 주세요.', [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }]));
      return root;
    });
  }
  S.shops = function (ctx) { return shopsView(ctx); };
  S.shopsMap = function (ctx) { var merged = Object.assign({}, ctx.params || {}, { view: 'map' }); return shopsView({ params: merged, route: 'shops', token: ctx.token, chrome: ctx.chrome, navigate: ctx.navigate, replace: ctx.replace, back: ctx.back, toast: ctx.toast, map: ctx.map, ui: ctx.ui, saveUI: ctx.saveUI, reapplyScroll: ctx.reapplyScroll, isCurrent: ctx.isCurrent }); };

  /* 착한가격 상세 — 간단히: 이름 · 대표 가격 · 길찾기 · 관심 · 비교 · 공유 · 메뉴 목록 */
  S.shopdetail = function (ctx) {
    var id = (ctx.params || {}).id || '';
    if (!id) return ui.state({ icon: 'pin', title: '자료를 찾을 수 없어요', desc: '목록에서 업소를 골라 주세요.', actions: [{ label: '착한가격', primary: true, onClick: function () { app.switchTab('home'); } }] });
    return data.findItem('shops', id).then(function (item) {
      if (!item) return ui.state({ icon: 'pin', title: '자료를 찾을 수 없어요', desc: '주소가 바뀌었거나 자료에서 빠진 항목이에요.', actions: [{ label: '주변으로', primary: true, onClick: function () { app.switchTab('home'); } }] });
      ctx.chrome({ title: '착한가격 상세' });
      var root = h('div');
      return data.shopPayments(item).then(function (pay) {
        var menus = data.shopMenus(item);
        var low = data.shopLowestMenu(item);
        var saved = store.isShopSaved(item.id);
        var hasCoords = U.validCoords(item.lat, item.lng);
        var card = h('div', { class: 'v41-card' });
        var heart = h('button', { type: 'button', class: 'save-icon' + (saved ? ' on' : ''), aria: { label: item.name + (saved ? ' 관심 업소 해제' : ' 관심 업소 저장'), pressed: String(saved) } }, icon('heart', null, saved));
        heart.addEventListener('click', function () {
          var on = store.toggleShopFavorite(item);
          heart.classList.toggle('on', on); heart.setAttribute('aria-pressed', String(on));
          heart.setAttribute('aria-label', item.name + (on ? ' 관심 업소 해제' : ' 관심 업소 저장'));
          heart.replaceChildren(icon('heart', null, on));
          ui.toast(on ? '관심 업소에 저장했어요' : '관심 업소에서 해제했어요');
        });
        card.appendChild(h('div', { class: 'v41-line' }, h('h2', { class: 'v41-name', text: item.name }), heart));
        card.appendChild(h('p', { class: 'v41-sub shop-match-price' }, low ? h('strong', { text: (low.name || '대표 메뉴') + ' · ' + (low.price === null ? '가격 확인 필요' : U.won(low.price)) }) : h('strong', { text: '가격 정보 없음' })));
        if (pay.labels.length) card.appendChild(h('div', { class: 'v41-pill-line' }, h('span', { class: 'pay-pill', text: pay.labels.slice(0, 2).join(' · ') })));
        card.appendChild(h('p', { class: 'v41-sub', text: [item.raw.category, item.address].filter(Boolean).join(' · ') }));
        root.appendChild(card);
        /* v6-10: 최상단 주요 액션 — 네이버 지도·카카오맵으로 바로(좌표 있으면 위치, 없으면 주소 검색) */
        if (NK.v610 && (hasCoords || item.address)) root.appendChild(NK.v610.mapActions(item));
        var btns = h('div', { class: 'btn-row single' });
        var inC = store.readComparePairs().some(function (x) { return x.shopId === String(item.id); });
        btns.appendChild(mkBtn(inC ? '비교 해제' : '비교 담기', inC ? 'btn-primary' : 'btn-outline', function () {
          if (inC) { store.removeCompareShop(item.id); ui.toast('비교에서 뺐어요 (' + store.readComparePairs().length + '/2)'); app.refresh(); return; }
          var row = { item: item, menu: low, match: 'none', asOf: '' };
          v5AddCompare(ctx, row);
        }));
        root.appendChild(btns);
        var btns2 = h('div', { class: 'btn-row' });
        btns2.appendChild(mkBtn('공유', 'btn-outline', function () { app.openSheet('share', { cat: 'shops', id: item.id }); }));
        if (item.address) btns2.appendChild(mkBtn('주소 복사', 'btn-outline', function () { copyText(item.address, '주소를 복사했어요'); }));
        root.appendChild(btns2);
        /* v6.2: 업체 자체 URL 이 없는 착한가격 업소 — 네이버·카카오에서 업체 검색 */
        var sl = U.companySearchLinks ? U.companySearchLinks({ name: item.name, address: item.address }) : null;
        if (sl && sl.query) {
          root.appendChild(h('h3', { class: 'sec-title', text: '네이버·카카오에서 업체 검색' }));
          var webRow = h('div', { class: 'btn-row v62-websearch-row' });
          webRow.appendChild(mkBtn('네이버에서 검색', 'btn-outline', function () { openExternal(sl.naver); }, 'search'));
          webRow.appendChild(mkBtn('카카오에서 검색', 'btn-outline', function () { openExternal(sl.kakao); }, 'search'));
          root.appendChild(webRow);
          root.appendChild(note('“' + sl.query + '”로 검색해요.'));
        }

        if (menus.length) {
          root.appendChild(h('h3', { class: 'sec-title', text: '메뉴·가격 (' + menus.length + '개)' }));
          var ul = h('ul', { class: 'bullets v6-menu-list' });
          menus.slice(0, 40).forEach(function (m) { ul.appendChild(h('li', {}, h('span', { text: m.name }), h('span', { text: (m.price === null ? '가격 확인 필요' : U.won(m.price)) + (m.unit ? ' · ' + m.unit : '') + (m.price === null && m.rawPrice ? ' (' + m.rawPrice + ')' : '') }))); });
          root.appendChild(ul);
          if (menus.length > 40) root.appendChild(note('상위 40개 메뉴만 보여 드려요.'));
          root.appendChild(note('방문 전 가격과 영업 여부를 확인해 주세요.'));
        } else root.appendChild(note('등록된 메뉴 정보가 없어요.'));

        if (pay.labels.length) {
          root.appendChild(h('h3', { class: 'sec-title', text: '결제수단' }));
          root.appendChild(h('p', { class: 'v41-sub', text: pay.labels.join(' · ') + ' (공개자료 기준 · 방문 전 매장에 확인하세요)' }));
        }
        root.appendChild(h('p', { class: 'source-line', text: '자료 출처: 행정안전부·지방자치단체 착한가격업소 공개자료' + (item.raw.reference ? ' · 기준일 ' + item.raw.reference : '') }));
        var srcRow = h('div', { class: 'rows' });
        srcRow.appendChild(ui.row({ icon: 'list', title: '원문 보기', sub: '행정안전부 착한가격업소 현황', onClick: function () { ctx.navigate('external', { url: 'https://www.data.go.kr/data/3045247/fileData.do', label: item.name + ' 원문' }); } }));
        root.appendChild(srcRow);
        root.appendChild(h('div', { class: 'pad-bottom' }));
        return root;
      });
    });
  };

  /* v6.5: 주유소 상세 — #detail?cat=gas&id=... (공공시설 상세 S.detail 은 cat=gas 일 때만 이 화면으로 분기)
     상표 · 유종별 가격 · 셀프 여부 · 주소 복사 · 네이버/카카오 검색 · 가격 기준일 · 출처(한국석유공사 오피넷) */
  var baseDetail = S.detail;
  function gasDetailView(ctx) {
    var id = (ctx.params || {}).id || '';
    if (!id) return ui.state({ icon: 'fuel', title: '자료를 찾을 수 없어요', desc: '목록에서 주유소를 골라 주세요.', actions: [{ label: '주변으로', primary: true, onClick: function () { app.switchTab('home'); } }] });
    return data.findItem('gas', id).then(function (item) {
      if (!item) return ui.state({ icon: 'fuel', title: '자료를 찾을 수 없어요', desc: '주소가 바뀌었거나 자료에서 빠진 항목이에요.', actions: [{ label: '주변으로', primary: true, onClick: function () { app.switchTab('home'); } }] });
      ctx.chrome({ title: '주유소 상세' });
      var raw = item.raw || {}, gm = data.gasMeta() || {};
      var root = h('div', { class: 'v65-gas-detail' });
      if (U.validCoords(item.lat, item.lng)) {
        var mapHost = h('div', { class: 'v6-mini-map map-host-rel', attrs: { 'aria-label': item.name + ' 위치 지도' } });
        root.appendChild(mapHost);
        var selfItem = { key: 'self:' + item.id, name: item.name, lat: item.lat, lng: item.lng };
        var minHandle = ui.mapView(mapHost, {
          center: [Number(item.lat), Number(item.lng)], zoom: 16, items: [selfItem], selectedKey: selfItem.key,
          onPick: function () { ctx.navigate('directions', { cat: 'gas', id: item.id }); },
          onFail: function () { mapHost.replaceChildren(h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 아래 길찾기로 지도 앱에서 볼 수 있어요.' }))); }
        });
        ctx.map(minHandle);
      }
      var card = h('div', { class: 'v41-card v65-gas-card' });
      card.appendChild(h('div', { class: 'v41-line' }, h('h2', { class: 'v41-name', text: item.name })));
      var priceBox = h('div', { class: 'v65-gas-detail-prices' });
      data.GAS_FUELS.forEach(function (fu) {
        var pv = data.gasPrice(item, fu.key);
        priceBox.appendChild(h('div', { class: 'v65-dprice' + (pv > 0 ? '' : ' off') },
          h('span', { class: 'v65-dprice-k', text: fu.label }),
          h('strong', { class: 'v65-dprice-v', text: pv > 0 ? U.won(pv) : '판매 안 함' })));
      });
      card.appendChild(priceBox);
      card.appendChild(h('p', { class: 'v41-sub', text: [raw.brand, raw.self ? '셀프' : '일반', '1L당 가격 · 기준일 ' + (gm.as_of || '-')].filter(Boolean).join(' · ') }));
      root.appendChild(card);
      /* v6-10: 최상단 주요 액션 — 네이버 지도·카카오맵으로 바로 (예전 길찾기 버튼 대체) */
      if (NK.v610) root.appendChild(NK.v610.mapActions(item));
      var btns = h('div', { class: 'btn-row single' });
      btns.appendChild(mkBtn('주소 복사', 'btn-outline', function () { copyText(item.address, '주소를 복사했어요'); }));
      root.appendChild(btns);
      var entry = NK.favEntry(item);
      var saved = store.isSaved(entry);
      var favBtn = mkBtn(saved ? '관심 해제' : '관심 저장', 'btn-outline', function () {
        var on = store.toggleFavorite(entry);
        store.vibrate(12);
        favBtn.querySelector('span').textContent = on ? '관심 해제' : '관심 저장';
        ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
        app.refresh();
      });
      if (saved) favBtn.classList.add('on');
      var btns2 = h('div', { class: 'btn-row' });
      btns2.appendChild(favBtn);
      btns2.appendChild(mkBtn('공유', 'btn-outline', function () { app.openSheet('share', { cat: 'gas', id: item.id }); }));
      root.appendChild(btns2);

      var sl = U.companySearchLinks ? U.companySearchLinks({ name: item.name, address: item.address }) : null;
      if (sl && sl.query) {
        root.appendChild(h('h3', { class: 'sec-title', text: '네이버·카카오에서 주유소 검색' }));
        var webRow = h('div', { class: 'btn-row v62-websearch-row' });
        webRow.appendChild(mkBtn('네이버에서 검색', 'btn-outline', function () { openExternal(sl.naver); }, 'search'));
        webRow.appendChild(mkBtn('카카오에서 검색', 'btn-outline', function () { openExternal(sl.kakao); }, 'search'));
        root.appendChild(webRow);
      }

      root.appendChild(h('h3', { class: 'sec-title', text: '주유소 정보' }));
      var dl = h('dl', { class: 'kv' });
      [['상표', raw.brand], ['셀프 여부', raw.self ? '셀프(무인 운영)' : '일반'], ['주소', item.address], ['가격 기준일', gm.as_of || '-']].forEach(function (r) {
        if (!r[1]) return;
        dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { text: String(r[1]) }));
      });
      root.appendChild(h('div', { class: 'detail-section' }, dl));
      root.appendChild(h('p', { class: 'source-line', text: '출처: 한국석유공사 오피넷(opinet.co.kr) · 기준일 ' + (gm.as_of || '-') }));
      root.appendChild(note(gm.note || '한국석유공사 오피넷에 공개된 일간 판매가격이며, 실제 가격은 주유소 사정에 따라 달라질 수 있어요.'));
      root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'list', title: '원문 보기', sub: '한국석유공사 오피넷 유가내려받기', onClick: function () { ctx.navigate('external', { url: 'https://www.opinet.co.kr/user/opdown/opDownload.do', label: item.name + ' 원문' }); } })));
      root.appendChild(h('div', { class: 'pad-bottom' }));
      return root;
    });
  }
  S.detail = function (ctx) {
    var p = ctx.params || {};
    if ((p.cat || '') === 'gas') return gasDetailView(ctx);
    return baseDetail(ctx);
  };

  /* ══════════ 길찾기 — 좌표 우선 링크(카카오 link/map · 네이버 ?c=) / 좌표 없으면 정제 주소 검색 ══════════ */
  S.directions = function (ctx) {
    var p = ctx.params || {};
    var title = p.name || '';
    var done = function (item) {
      title = item.name || title;
      ctx.chrome({ title: '길찾기' });
      var links = mapLinks(item);
      var root = h('div');
      root.appendChild(h('div', { class: 'info-box' }, h('strong', { text: item.name || '장소' }), h('div', { class: 'sub', text: item.address || item.district || '' })));
      root.appendChild(h('div', { class: 'pad-bottom' }));
      var rows = h('div', { class: 'rows' });
      rows.appendChild(ui.row({ icon: 'pin', title: '카카오맵에서 보기', sub: links.coords ? '지도에 이 위치를 바로 표시해요' : '정리한 주소로 검색해요', onClick: function () { openExternal(links.kakao); } }));
      rows.appendChild(ui.row({ icon: 'pin', title: '네이버지도에서 보기', sub: links.coords ? '지도에 이 위치를 바로 표시해요' : '정리한 주소로 검색해요', onClick: function () { openExternal(links.naver); } }));
      if (item.address) rows.appendChild(ui.row({ icon: 'copy2', title: '주소 복사', sub: links.clean || item.address, onClick: function () { copyText(links.clean || item.address, '주소를 복사했어요'); } }));
      root.appendChild(rows);
      root.appendChild(note(links.coords ? '가게 이름과 좌표만 전달하고 현재 위치는 포함하지 않아요.' : '좌표가 없는 곳이라 괄호·층·호수를 뺀 주소로 찾아요. 현재 위치는 포함하지 않아요.'));
      return root;
    };
    if (p.name && p.address && !p.id) { return done({ name: p.name, address: p.address }); }
    if (!p.cat || !p.id) return pageState('pin', '길찾을 장소가 없어요', '장소를 다시 골라 주세요.', [{ label: '주변으로', primary: true, onClick: function () { app.switchTab('home'); } }]);
    return data.findItem(p.cat, p.id).catch(function () { return null; }).then(function (item) {
      if (!item) return pageState('pin', '선택한 장소를 찾을 수 없어요', '주소가 바뀌었거나 자료에서 빠졌어요.', [{ label: '주변으로', primary: true, onClick: function () { app.switchTab('home'); } }]);
      return done(item);
    });
  };

  /* ══════════ 설정 (우상단 톱니) ══════════ */
  S.settings = function (ctx) {
    ctx.chrome({ title: '설정' });
    var root = h('div', { class: 'v6-settings' });
    var rows = h('div', { class: 'rows' });
    rows.appendChild(ui.row({ icon: 'pin', title: '지역 변경', sub: store.regionLabel() + (store.place ? ' (내 위치 주변)' : ''), onClick: function () { ctx.navigate('region'); } }));
    rows.appendChild(ui.row({ icon: 'pin', title: '내 위치로 찾기', sub: '현재 있는 동네를 찾아요', onClick: openLocate }));
    rows.appendChild(ui.row({ icon: 'heart', title: '내 조건', sub: store.conditionSummary() || '나이대·상황 고르기', onClick: function () { app.openSheet('v6conditions', { from: 'settings' }); } }));
    root.appendChild(rows);

    root.appendChild(h('h3', { class: 'sec-title', text: '화면 모드' }));
    var mode = store.readThemeMode();
    root.appendChild(ui.seg([{ key: 'light', label: '라이트' }, { key: 'dark', label: '다크' }, { key: 'system', label: '시스템' }], mode, function (key) {
      store.saveThemeMode(key);
      ui.toast('화면 모드를 바꿨어요');
      app.refresh();
    }, '화면 모드', { track: true }));
    var rows2 = h('div', { class: 'rows' });
    rows2.appendChild(ui.row({ icon: 'type', title: '글자 크기', sub: { normal: '보통', large: '크게', huge: '아주 크게' }[store.readFont()], onClick: function () { ctx.navigate('font'); } }));
    root.appendChild(rows2);

    root.appendChild(h('h3', { class: 'sec-title', text: '알림' }));
    var rows3 = h('div', { class: 'rows' });
    if (androidBridge()) rows3.appendChild(ui.row({ icon: 'bell', title: '관심 혜택 알림', sub: store.readAndroidNotify() ? '켜짐' : '꺼짐', onClick: function () { ctx.navigate('androidnotify'); } }));
    else rows3.appendChild(ui.row({ icon: 'bell', title: '새 소식 알림', sub: '새 행사·강좌·지원사업 알림', onClick: function () { ctx.navigate('notify'); } }));
    rows3.appendChild(ui.row({ icon: 'settings', title: '알림 권한 안내', onClick: function () { ctx.navigate('permissionguide'); } }));
    root.appendChild(rows3);

    root.appendChild(h('h3', { class: 'sec-title', text: '정보' }));
    var rows4 = h('div', { class: 'rows' });
    rows4.appendChild(ui.row({ icon: 'more', title: '앱 정보', sub: '버전 6.13', onClick: function () { ctx.navigate('about'); } }));
    rows4.appendChild(ui.row({ icon: 'list', title: '개인정보 처리방침', onClick: function () { ctx.navigate('privacy'); } }));
    root.appendChild(rows4);
    root.appendChild(h('p', { class: 'note', text: '알림 설정은 이 기기와 브라우저에만 적용돼요.' }));
    return root;
  };

  S.about = function (ctx) {
    var ver = '6.13';
    try {
      if (window.GonggongmoaBridge && typeof window.GonggongmoaBridge.appVersion === 'function') {
        var v = window.GonggongmoaBridge.appVersion();
        if (v) ver = '6.13 (앱 ' + v + ')';
      }
    } catch (e) {}
    var root = h('div');
    root.appendChild(h('div', { class: 'detail-title', text: '동네콕' }));
    root.appendChild(h('div', { class: 'info-box', text: '우리 동네 공공정보를 한곳에서 찾는 앱' }));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'help', title: '이용 도움말', onClick: function () { ctx.navigate('help'); } }),
      ui.row({ icon: 'settings', title: '개인정보 처리방침', onClick: function () { ctx.navigate('privacy'); } })));
    root.appendChild(ui.sectionHead('앱 정보'));
    var dl = h('dl', { class: 'kv' });
    [['버전', ver], ['제공', '개인이 운영하는 민간 서비스 (공공기관 비제휴)'], ['자료 출처', '공공데이터포털 공영주차장·공중화장실·공공시설개방·행사·강좌·주유소 정보, 행정안전부 착한가격업소·정부24 혜택, 한국에너지공단, 한국석유공사 오피넷 주유소 가격, 지방자치단체 공고'], ['지도', '© Kakao (카카오맵)'], ['갱신', '자료마다 기준일이 달라 상세 화면에 기준일을 표시합니다']].forEach(function (r) {
      dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { text: r[1] }));
    });
    root.appendChild(dl);
    root.appendChild(h('p', { class: 'note', text: '표시된 정보는 참고 자료이며 최종 자격·요금·운영 여부는 담당 기관 안내에서 확인해 주세요.' }));
    return root;
  };
  S.help = function (ctx) {
    var root = h('div');
    root.appendChild(h('div', { class: 'prose', text: '1. 주변 탭: 위 검색창 하나로 주차장·화장실·착한가격·주유소를 찾고, 지도나 목록으로 가까운 곳을 봐요. 주유소는 유종(휘발유·경유·고급휘발유)을 고르면 가격 낮은순으로 보여 주고, 거리순으로도 바꿀 수 있어요. 지도를 움직이면 보이는 범위의 곳만 목록에 보여요.\n2. 혜택 탭: 타일에서 행사·강좌·지원금·공공시설·물품 대여·에너지바우처·문화누리·스포츠강좌·아이돌봄·직업훈련·제도 매뉴얼·사업자 지원을 골라 보고, 목록 아래 더보기로 더 볼 수 있어요.\n3. 관심 탭: 저장한 항목과 내 조건, 관심 알림을 한곳에서 관리해요.\n4. 지역·화면 모드·글자 크기·알림은 오른쪽 위 톱니(설정)에서 바꾸고, 지역은 전국으로도 볼 수 있어요.' }));
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'pin', title: '지역 변경', onClick: function () { ctx.navigate('region'); } })));
    return root;
  };

  /* ── 공유 시트: 공개 웹 주소 고정 · 죽은 카카오톡 버튼 제거 · 웹 공유 API 대체 ── */
  var PUBLIC_ORIGIN = 'https://gonggongmoa-kr.pages.dev/';
  SHEETS.share = function (params, api) {
    var cat = params.cat || '', id = params.id || '';
    data.findItem(cat, id).catch(function () { return null; }).then(function (item) {
      var name = item ? item.name : '동네콕';
      var link = PUBLIC_ORIGIN + '#' + data.detailRouteFor(cat || 'facilities') + '?cat=' + encodeURIComponent(cat) + '&id=' + encodeURIComponent(id);
      ui.openSheet({
        title: '공유하기',
        build: function (body) {
          body.appendChild(h('div', { class: 'info-box' }, h('strong', { text: name }), h('div', { class: 'sub', text: '공개 장소·공고 ID만 담은 링크를 공유해요. 현재 위치는 포함하지 않아요.' })));
          body.appendChild(h('div', { class: 'pad-bottom' }));
          body.appendChild(ui.row({ icon: 'share', title: '다른 앱으로 공유', sub: '기기의 공유 창으로 보내기', onClick: function () {
            if (navigator.share) { navigator.share({ title: name, text: name + ' · 동네콕', url: link }).catch(function () {}); }
            else copyText(link, '공유 링크를 복사했어요');
          } }));
          body.appendChild(ui.row({ icon: 'copy2', title: '장소 링크 복사', sub: link.length > 48 ? link.slice(0, 48) + '…' : link, onClick: function () { copyText(link, '링크를 복사했어요'); } }));
          body.appendChild(h('div', { class: 'pad-bottom' }));
          body.appendChild(mkBtn('닫기', 'btn-outline', function () { api.close(); }));
        }
      });
      ui._sheetName = 'share';
    }).catch(function () { ui.toast('공유할 항목을 찾지 못했어요'); api.close(); });
  };

  /* ── 안내 상태 화면 (옛 딥링크 대비) — v6.1: 배경을 전국 홈으로 바꾸지 않고 시트만 띄운다 ── */
  S.loc = function (ctx) { setTimeout(openLocate, 60); return h('div'); };
  S.denied = function (ctx) { setTimeout(openLocate, 60); return h('div'); };
  S.gpsfail = function (ctx) { setTimeout(openLocate, 60); return h('div'); };
  S.locfound = function (ctx) { return h('div'); };

  /* ══════════ v6.2: 첫 진입 인트로 팝업 (소문 앱 프리프롬프트 스타일 · 1회만) ══════════ */
  var INTRO_KEY = 'dongnekok.intro.v1';
  var introEl = null;
  function introSeen() { try { return localStorage.getItem(INTRO_KEY) === '1'; } catch (e) { return true; } }
  function markIntroSeen() { try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) {} }
  function closeIntro(mark) {
    if (!introEl) return;
    if (mark !== false) markIntroSeen();
    var el = introEl; introEl = null;
    if (el._keyHandler) { try { document.removeEventListener('keydown', el._keyHandler); } catch (e) {} }
    el.classList.remove('on');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
  }
  function showIntro() {
    if (introEl) return;
    var back = h('div', { class: 'v62-intro-back', id: 'v6introBack' });
    var box = h('div', { class: 'v62-intro-box', role: 'dialog', attrs: { 'aria-modal': 'true', 'aria-labelledby': 'v62introTitle' } });
    box.appendChild(h('div', { class: 'v62-intro-badge', attrs: { 'aria-hidden': 'true' } }, icon('pin')));
    box.appendChild(h('h2', { id: 'v62introTitle', text: '우리 동네 혜택을 한눈에' }));
    box.appendChild(h('p', { class: 'v62-intro-desc', text: '주변 지도와 행사·강좌·지원금을 모아 보여 드려요.' }));
    var ul = h('ul', { class: 'v62-intro-list' });
    [['pin', '주변 지도', '가까운 주차장·화장실·착한가격'], ['tag', '혜택', '행사·강좌·지원금·이용처'], ['heart', '관심', '저장한 항목과 내 조건']].forEach(function (it) {
      ul.appendChild(h('li', {}, h('span', { class: 'v62-intro-lico', attrs: { 'aria-hidden': 'true' } }, icon(it[0])),
        h('span', { class: 'v62-intro-ltxt' }, h('b', { text: it[1] }), h('span', { text: it[2] }))));
    });
    box.appendChild(ul);
    var primary = h('button', { type: 'button', class: 'btn-primary v62-intro-primary', text: '시작하기' });
    primary.addEventListener('click', function () { closeIntro(true); });
    box.appendChild(primary);
    var pushOk = false;
    try { pushOk = Boolean(NK.push && NK.push.state && NK.push.state().mode !== 'unsupported'); } catch (e) { pushOk = false; }
    if (pushOk) {
      var notifyBtn = h('button', { type: 'button', class: 'v62-intro-secondary', text: '알림 받기' });
      notifyBtn.addEventListener('click', function () { closeIntro(true); app.push('notify'); });
      box.appendChild(notifyBtn);
    }
    back.appendChild(box);
    back.addEventListener('click', function (ev) { if (ev.target === back) closeIntro(true); });
    var onKey = function (ev) { if (ev.key === 'Escape' && introEl) { ev.preventDefault(); closeIntro(true); } };
    back._keyHandler = onKey;
    document.addEventListener('keydown', onKey);
    document.body.appendChild(back);
    introEl = back;
    requestAnimationFrame(function () { if (introEl === back) back.classList.add('on'); });
  }
  NK.intro = {
    isOpen: function () { return Boolean(introEl); },
    close: function (mark) { closeIntro(mark); },
    maybeShow: function () {
      if (introEl) return;
      if (introSeen()) return;
      if (store.isFirstRun()) return;   /* 지역 선택(첫 실행) 흐름과 겹치지 않게 — 동네를 고른 뒤 홈에서 보여 준다 */
      showIntro();
    },
    reset: function () { try { localStorage.removeItem(INTRO_KEY); } catch (e) {} }
  };
})();
