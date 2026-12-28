/* 동네콕 V4 — 핵심 화면: 홈·메뉴·지역·검색·설정·신고·상태 */
(function () {
  var NK = window.NK;
  NK.screens = NK.screens || {}; NK.sheets = NK.sheets || {}; NK.app = NK.app || {};
  var h = NK.h, icon = NK.icon, U = NK.util, ui = NK.ui, data = NK.data, store = NK.store, app = NK.app;
  var S = NK.screens, SHEETS = NK.sheets;
  var DEFAULT_CATS = ['parking', 'toilets', 'facilities', 'shops', 'events', 'support'];

  function chunkText(t) { return String(t || ''); }

  /* ── 관심 소식 행 ── */
  function newsRow(entry, ctx) {
    var b = h('button', { type: 'button', class: 'news-row' },
      h('span', { class: 'badge badge-topic t-' + entry.topic, text: entry.label }),
      h('span', { class: 'news-title', text: entry.title }),
      icon('arrow', 'chev'));
    b.setAttribute('aria-label', entry.label + ' ' + entry.title);
    b.addEventListener('click', function () { ctx.navigate(entry.route, entry.params); });
    return b;
  }
  function openPrefs(ctx) { ctx.navigate('newsprefs'); }

  /* V4.1: 홈 지역 카드(내 위치로 찾은 지역 / 선택 지역) */
  function homeRegionCard(ctx) {
    var place = store.place;
    var card = h('div', { class: 'region-card' });
    var head = h('div', { class: 'region-card-head' });
    head.appendChild(h('h2', { text: place ? '내 위치로 찾은 지역' : '선택 지역' }));
    var act = h('button', { type: 'button', class: 'link-inline', text: place ? '해제' : '위치 찾기' });
    act.setAttribute('aria-label', place ? '내 위치 사용 해제' : '내 위치로 찾기');
    act.addEventListener('click', function () {
      if (store.place) {
        store.clearPlace();
        ui.syncHeader();
        ui.toast('내 위치 사용을 해제했어요. 선택한 지역 기준으로 보여 드려요');
        app.refresh();
      } else ctx.navigate('loc');
    });
    head.appendChild(act);
    card.appendChild(head);
    var label = place ? (place.district || place.label || store.regionLabel()) : store.regionLabel();
    var sub = place ? '내 위치 주변 기준 · ' + store.regionLabel() + ' 고르기' : '지역 변경';
    var rowBtn = h('button', { type: 'button', class: 'region-card-row', aria: { label: label + ' · ' + sub } },
      h('span', { class: 'row-ic' }, icon('pin')),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: label }), h('span', { class: 'row-sub', text: sub })),
      icon('arrow', 'chev'));
    rowBtn.addEventListener('click', function () { ctx.navigate('region'); });
    card.appendChild(rowBtn);
    return card;
  }
  function alertsBanner(alerts) {
    var parts = [];
    if (alerts.freshCount) parts.push('새 혜택 ' + alerts.freshCount + '건');
    if (alerts.changedCount) parts.push('변경 ' + alerts.changedCount + '건');
    var b = h('button', { type: 'button', class: 'alert-banner', aria: { label: parts.join(' · ') + ' · 관심 조건과 저장한 혜택 기준 · 혜택 변경 내역 보기' } },
      h('span', { class: 'alert-ic' }, icon('bell')),
      h('span', { class: 'alert-main' }, h('strong', { text: parts.join(' · ') }), h('span', { text: '관심 조건과 저장한 혜택 기준' })),
      icon('arrow', 'chev'));
    b.addEventListener('click', function () { app.push('benefitalerts', {}); });
    return b;
  }
  NK.alertsBanner = alertsBanner;

  /* ── 홈 ── */
  function homeView(ctx) {
    var folded = ctx.route === 'fold';
    ctx.chrome({ brand: true, title: '동네콕', back: folded ? stackHasParent(ctx) : false });
    var root = h('div');
    root.appendChild(homeRegionCard(ctx));
    /* V4.1 09 홈: 지역 카드 → 알림 배너 → 여섯 타일 → 주변 지도 보기 → 관심 소식 → 마감 임박 혜택 */
    var bannerHost = h('div', { class: 'home-banner-host' });
    root.appendChild(bannerHost);

    var cats = store.readHome().categories;
    var grid = h('div', { class: 'cat-grid', role: 'group', 'aria-label': '바로가기 여섯 개' });
    cats.forEach(function (key) {
      var c = ui.CATS[key] || ui.CATS.parking;
      var b = h('button', { type: 'button', class: 'cat-card', aria: { label: c.label } }, h('span', { class: 'art' }, ui.art(key)), h('span', { class: 'cat-label', text: c.label }));
      b.addEventListener('click', function () { ctx.navigate(c.route, {}); });
      grid.appendChild(b);
    });
    root.appendChild(grid);

    if (folded || !store.readMapExpanded()) {
      var bar = h('button', { type: 'button', class: 'map-folded-bar' }, h('span', { class: 'row-ic' }, icon('pin')), h('span', { class: 'grow', text: '지도 펼치기' }), icon('arrow', 'chev'));
      bar.addEventListener('click', function () { store.saveMapExpanded(true); if (folded) app.replace('home', {}); else app.refresh(); });
      root.appendChild(bar);
    } else {
      var mapBtn = h('button', { type: 'button', class: 'btn-outline home-map-btn', text: '주변 지도 보기' });
      mapBtn.addEventListener('click', function () { ctx.navigate('map'); });
      root.appendChild(mapBtn);
    }

    var newsBox = h('div');
    root.appendChild(newsBox);

    var docs = store.readNews();
    var newsPromise = docs.show ? data.newsItems() : Promise.resolve([]);
    var alertPromise = (NK.alerts && NK.alerts.ensure) ? NK.alerts.ensure().catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([newsPromise, alertPromise]).then(function (arr) {
      var news = arr[0] || [], alerts = arr[1];
      if (alerts && alerts.total) bannerHost.appendChild(alertsBanner(alerts));
      if (docs.show && news.length) {
        var wrap = h('div');
        var head = ui.sectionHead('관심 소식', '주제 설정', function () { openPrefs(ctx); });
        head.querySelector('.link').setAttribute('aria-label', '관심 소식 설정');
        wrap.appendChild(head);
        var list = h('div', { class: 'home-news' });
        news.slice(0, 2).forEach(function (entry) { list.appendChild(newsRow(entry, ctx)); });
        wrap.appendChild(list);
        newsBox.appendChild(wrap);
      }
      newsBox.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'time', title: '마감 임박 혜택', onClick: function () { ctx.navigate('gov', { match: 'urgent' }); } })));
      return root;
    }).catch(function () { return root; });
  }
  function stackHasParent(ctx) { return true; }
  function mkBtn(text, cls, onClick, iconName) {
    var b = h('button', { type: 'button', class: cls }, iconName ? icon(iconName) : null, h('span', { text: text }));
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  S.home = function (ctx) { return homeView(ctx); };
  S.fold = function (ctx) { store.saveMapExpanded(false); return homeView(ctx); };

  /* ── start ── */
  S.start = function (ctx) {
    ctx.chrome({ brand: true, title: '동네콕', back: false, tabbar: false });
    var root = h('div');
    root.appendChild(h('div', { class: 'guide-box' }, h('strong', { text: '우리 동네부터 찾아보세요' }), h('br'), '지역을 고르면 주차장·화장실·행사·지원사업을 내 동네 기준으로 보여 드려요.'));
    var list = h('div', { class: 'rows' });
    list.appendChild(ui.row({ icon: 'pin', title: '지역 선택', sub: '지금: ' + store.regionLabel(), onClick: function () { ctx.navigate('region'); } }));
    list.appendChild(ui.row({ icon: 'settings', title: '내 위치 사용', sub: '현재 있는 동네로 자동으로 찾아요', onClick: function () { ctx.navigate('loc'); } }));
    root.appendChild(list);
    root.appendChild(h('p', { class: 'note', text: '위치 권한을 허용하지 않아도 지역을 직접 고를 수 있어요.' }));
    return root;
  };

  /* ── lower ── */
  S.lower = function (ctx) {
    var root = h('div');
    root.appendChild(ui.sectionHead('바로 찾기'));
    var quick = h('div', { class: 'rows' });
    quick.appendChild(ui.row({ icon: 'pin', title: '무료 이용', onClick: function () { ctx.navigate('free'); } }));
    quick.appendChild(ui.row({ icon: 'pin', title: '물품 대여', onClick: function () { ctx.navigate('rental'); } }));
    quick.appendChild(ui.row({ icon: 'calendar', title: '교육 모집', onClick: function () { ctx.navigate('classes'); } }));
    root.appendChild(quick);
    var urgentBox = h('div');
    root.appendChild(urgentBox);
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'layers', title: '전체 카테고리', onClick: function () { ctx.navigate('all'); } }),
      ui.row({ icon: 'pen', title: '홈 편집', onClick: function () { ctx.navigate('edit'); } })));

    return data.scoped('gov24', {}).then(function (res) {
      var rows = res.items.filter(function (it) { var d = U.dday(it.raw.endDate); return it.raw.status === 'open' && d !== null && d >= 0 && d <= 30; })
        .sort(function (a, b) { return U.dday(a.raw.endDate) - U.dday(b.raw.endDate); }).slice(0, 3);
      if (!rows.length) return root;
      urgentBox.appendChild(ui.sectionHead('마감 임박 혜택'));
      var list = h('div', { class: 'rows' });
      rows.forEach(function (it) {
        var d = U.dday(it.raw.endDate);
        var sub = (d === 0 ? '오늘 마감' : d + '일 남음') + (it.raw.org ? ' · ' + it.raw.org : '');
        list.appendChild(ui.row({ icon: 'tag', title: it.name, sub: sub, onClick: function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); } }));
      });
      urgentBox.appendChild(list);
      return root;
    }).catch(function () { return root; });
  };

  /* ── news ── */
  S.news = function (ctx) {
    var filter = ctx.params.t || 'all';
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'all', label: '전체' }, { key: 'events', label: '행사·강좌' }, { key: 'support', label: '지원사업' }], filter, function (key) {
      app.replace('news', key === 'all' ? {} : { t: key });
    }, '관심 소식 주제'));
    var listBox = h('div', { class: 'home-news' });
    root.appendChild(listBox);
    root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('관심 소식 설정', 'btn-outline', function () { openPrefs(ctx); }, 'settings')));
    return data.newsItems().then(function (news) {
      var rows = filter === 'all' ? news : news.filter(function (n) { return filter === 'events' ? (n.topic === 'events' || n.topic === 'classes') : n.topic === filter; });
      if (!rows.length) {
        root.insertBefore(ui.state({ icon: 'bell', title: '표시할 소식이 없어요', desc: '관심 소식 주제를 바꾸거나 지역을 넓혀 보세요.', actions: [{ label: '설정 열기', primary: true, onClick: function () { openPrefs(ctx); } }] }), listBox.nextSibling);
        return root;
      }
      rows.forEach(function (entry) { listBox.appendChild(newsRow(entry, ctx)); });
      return root;
    }).catch(function () { return root; });
  };

  /* ── menu ── */
  S.menu = function (ctx) {
    ctx.chrome({ back: true });
    var root = h('div', { class: 'rows' });
    var defs = [
      ['layers', '전체 카테고리', function () { ctx.navigate('all'); }],
      ['pin', '바로 찾기', function () { ctx.navigate('free'); }],
      ['pin', '물품 대여', function () { ctx.navigate('rentalhome'); }],
      ['pin', '지역 변경', function () { ctx.navigate('region'); }],
      ['pin', '내 위치 새로고침', function () { ctx.navigate('loc'); }],
      ['pen', '홈 편집', function () { ctx.navigate('edit'); }],
      ['heart', '관심 소식 설정', function () { openPrefs(ctx); }]
    ];
    defs.forEach(function (d) { root.appendChild(ui.row({ icon: d[0], title: d[1], onClick: d[2] })); });
    if (NK.push && NK.push.row) root.appendChild(NK.push.row({ onOpen: function () { ctx.navigate('notify'); } }));
    root.appendChild(ui.row({ icon: 'settings', title: '설정', onClick: function () { ctx.navigate('settings'); } }));
    return root;
  };

  /* ── all ── */
  S.all = function (ctx) {
    var keys = ['parking', 'toilets', 'facilities', 'shops', 'events', 'support', 'rental', 'energy', 'free', 'spaces', 'classes', 'business'];
    var meta = { energy: { label: '에너지바우처', route: 'energy' }, spaces: { label: '공간 대관', route: 'spaces' }, classes: { label: '강좌·체험', route: 'classes' }, business: { label: '사업자 지원', route: 'business' } };
    var grid = h('div', { class: 'cat-grid' });
    keys.forEach(function (k) {
      var c = meta[k] || ui.CATS[k];
      var b = h('button', { type: 'button', class: 'cat-card', aria: { label: c.label } }, h('span', { class: 'art' }, ui.art(k in ui.CATS ? k : (k === 'energy' || k === 'spaces' || k === 'business' || k === 'classes' ? 'support' : 'free'))), h('span', { class: 'cat-label', text: c.label }));
      b.addEventListener('click', function () { ctx.navigate(c.route); });
      grid.appendChild(b);
    });
    var root = h('div'); root.appendChild(grid); return root;
  };

  /* ── free ── */
  S.free = function (ctx) {
    return h('div', { class: 'rows' },
      ui.row({ icon: 'calendar', title: '무료 행사', sub: '비용이 무료로 확인된 행사', onClick: function () { ctx.navigate('freeevents'); } }),
      ui.row({ icon: 'calendar', title: '무료 강좌', sub: '수강료 0원 강좌', onClick: function () { ctx.navigate('freeclass'); } }),
      ui.row({ icon: 'pin', title: '무료 공간 대관', sub: '무료로 빌릴 수 있는 공공시설', onClick: function () { ctx.navigate('spaces'); } }),
      ui.row({ icon: 'pin', title: '무료 주차장', sub: '요금 무료로 안내된 주차장', onClick: function () { ctx.navigate('freepark'); } }));
  };

  /* ── 지역 선택 ── */
  var SHORT_PROVINCES = ['서울', '경기도', '인천광역시'];
  /* v6.1: 첫 진입(지역 없음) 중에는 탭바와 상단 지역 드롭다운을 숨겨 설정에 집중하게 한다 */
  function regionChrome(ctx, title) {
    var first = store.isFirstRun();
    ctx.chrome({ title: title, tabbar: !first, showRegion: !first });
  }
  S.region = function (ctx) {
    var q = ctx.params.q || '';
    regionChrome(ctx, '지역 선택');
    var root = h('div');
    var field = h('input', { class: 'field', type: 'search', placeholder: '시·도 찾기', attrs: { 'aria-label': '시·도 찾기', 'enterkeyhint': 'search' } });
    field.value = q;
    var listBox = h('div');
    var locate = ui.row({ icon: 'settings', title: '내 위치 사용', sub: '현재 있는 동네로 찾기', onClick: function () { app.openSheet('v6locate'); } });
    var debounceSearch = U.debounce(function () { app.replace('region', field.value.trim() ? { q: field.value.trim() } : {}); }, 250);
    field.addEventListener('input', debounceSearch);
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
    /* v6.2: ‘전국’ — 어느 동네로도 좁히지 않고 전국 자료(행사·강좌·지원금·이용처 등)를 보는 선택지 */
    var nationRow = ui.row({ icon: 'stack', title: '전국', sub: '지역 제한 없이 전국 자료 보기', className: 'region-nation-row', aria: { pressed: String(store.regionLabel() === '전국') }, onClick: function () { app.openSheet('v6regionconfirm', { p: '전국', d: '' }); } });
    root.appendChild(nationRow);
    root.appendChild(locate);
    root.appendChild(listBox);
    var all = store.PROVINCES.map(function (p) { return { key: p, full: store.fullName(p) }; });
    var shown = all.filter(function (p) { return !q || p.full.indexOf(q) > -1 || p.key.indexOf(q) > -1; });
    var quick = ['서울', '경기', '인천'];
    var rows = h('div', { class: 'rows' });
    if (!q) {
      quick.forEach(function (p) {
        rows.appendChild(ui.row({ icon: 'pin', title: store.fullName(p), sub: '시·군·구 고르기', onClick: function () { openProvince(ctx, p); } }));
      });
      rows.appendChild(ui.row({ icon: 'pin', title: '다른 시·도', sub: '전국 시·도 ' + store.PROVINCES.length + '곳', onClick: function () { ctx.navigate('regions'); } }));
    } else if (shown.length) {
      shown.forEach(function (p) {
        rows.appendChild(ui.row({ icon: 'pin', title: p.full, sub: '시·군·구 고르기', onClick: function () { openProvince(ctx, p.key); } }));
      });
    } else if ('전국'.indexOf(q) < 0) {
      rows.appendChild(ui.state({ icon: 'search', title: '일치하는 시·도가 없어요', desc: '다른 이름으로 찾아보세요. 예: 서울, 경기, 부산, 전국' }));
    }
    listBox.appendChild(rows);
    return root;
  };
  function openProvince(ctx, shortName) {
    if (shortName === '서울') ctx.navigate('seoul');
    else if (shortName === '인천') ctx.navigate('incheon');
    else if (shortName === '경기') ctx.navigate('district');
    else ctx.navigate('district', { p: shortName });
  }
  S.regions = function (ctx) {
    regionChrome(ctx, '전국 시·도');
    var rows = h('div', { class: 'rows' });
    rows.appendChild(ui.row({ icon: 'stack', title: '전국', sub: '지역 제한 없이 전국 자료 보기', onClick: function () { app.openSheet('v6regionconfirm', { p: '전국', d: '' }); } }));
    store.PROVINCES.forEach(function (p) {
      if (p === '서울' || p === '인천' || p === '경기') return;
      rows.appendChild(ui.row({ icon: 'pin', title: store.fullName(p), sub: '시·군·구 고르기', onClick: function () { ctx.navigate('district', { p: p }); } }));
    });
    return rows;
  };
  function districtScreen(ctx, province) {
    regionChrome(ctx, store.fullName(province));
    var root = h('div');
    var q = ctx.params.q || '';
    var field = h('input', { class: 'field', type: 'search', placeholder: '시·군·구 검색', attrs: { 'aria-label': '시·군·구 검색' } });
    field.value = q;
    var listBox = h('div', { class: 'district-grid' });
    var note = h('p', { class: 'note' });
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
    root.appendChild(note);
    root.appendChild(listBox);
    var timer = U.debounce(function () { app.replace(ctx.route, { p: province, q: field.value.trim() }); }, 250);
    field.addEventListener('input', timer);
    return data.loadRaw('centroids').then(function (points) {
      var districts = points.filter(function (p) { return p[0] === province; }).map(function (p) { return p[1]; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
      var shown = districts.filter(function (d) { return !q || d.indexOf(q) > -1; });
      note.textContent = store.fullName(province) + ' · ' + (shown.length ? shown.length + '곳' : '검색 결과 없음');
      if (!shown.length) listBox.appendChild(ui.state({ icon: 'search', title: '일치하는 시·군·구가 없어요', desc: '다른 이름으로 찾아보세요.' }));
      shown.forEach(function (d) {
        var b = h('button', { type: 'button', text: d, attrs: { 'aria-pressed': String(store.region === province && store.district === d) } });
        /* v6.1: 시·군·구를 누르면 바로 확정하지 않고 확인 시트를 먼저 보여 준다 */
        b.addEventListener('click', function () { app.openSheet('v6regionconfirm', { p: province, d: d }); });
        listBox.appendChild(b);
      });
      return root;
    });
  }
  S.district = function (ctx) { return districtScreen(ctx, ctx.params.p || '경기'); };
  S.seoul = function (ctx) { return districtScreen(ctx, '서울'); };
  S.incheon = function (ctx) { return districtScreen(ctx, '인천'); };

  /* ── 내 위치 ── */
  function requestGeo(ctx, onDone) {
    if (!navigator.geolocation) { ctx.navigate('gpsfail'); return; }
    ctx.toast('현재 위치를 확인하고 있어요');
    navigator.geolocation.getCurrentPosition(function (pos) {
      var lat = pos.coords.latitude, lng = pos.coords.longitude;
      data.loadRaw('centroids').then(function (points) {
        var best = null, bestD = Infinity;
        points.forEach(function (p) {
          var d = U.dist(lat, lng, p[2], p[3]);
          if (d < bestD) { bestD = d; best = p; }
        });
        var place = { lat: lat, lng: lng, province: best ? best[0] : '', district: best ? best[1] : '', label: best ? best[1] || store.fullName(best[0]) : '내 위치', at: Date.now() };
        store.setPlace(place);
        if (onDone) onDone(place); else ctx.navigate('map');
      }).catch(function () { ctx.navigate('gpsfail'); });
    }, function (err) {
      if (err && err.code === 1) ctx.navigate('denied'); else ctx.navigate('gpsfail');
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  }
  S.loc = function (ctx) {
    var root = h('div');
    root.appendChild(ui.guide('현재 있는 동네를 기준으로 주변 장소를 찾아요. 위치 좌표는 이 기기에서만 잠시 쓰고 기록에 남기지 않아요.'));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: '내 위치로 새로고침', sub: '기기와 브라우저 위치 권한 확인 후 현위치로 찾기', onClick: function () { requestGeo(ctx, function (place) { ctx.toast(place.label + ' 기준으로 찾았어요'); app.replace('map', {}); }); } }),
      ui.row({ icon: 'pin', title: '지역 직접 선택', sub: '위치 없이 시·도와 시·군·구 고르기', onClick: function () { ctx.navigate('region'); } })));
    var place = store.place;
    if (place) root.appendChild(h('p', { class: 'note', text: '지금 내 위치: ' + (place.label || '내 위치') + ' (' + Number(place.lat).toFixed(3) + ', ' + Number(place.lng).toFixed(3) + ')' }));
    root.appendChild(h('p', { class: 'note', text: '위치 권한을 허용하지 않으면 위치 사용 화면에서 안내를 보여 드려요.' }));
    return root;
  };
  S.gpsfail = function (ctx) {
    return ui.state({ icon: 'pin', title: '위치를 확인할 수 없어요', desc: '현재 위치를 확인하지 못했어요. 잠시 뒤 다시 시도하거나 지역을 직접 골라 주세요.', actions: [
      { label: '다시 시도', primary: true, onClick: function () { ctx.navigate('loc'); } },
      { label: '지역 선택', onClick: function () { ctx.navigate('region'); } }] });
  };
  S.denied = function (ctx) {
    return ui.state({ icon: 'pin', title: '권한이 꺼져 있어요', desc: '위치 권한이 꺼져 있어요. 기기 설정에서 위치 접근을 허용한 뒤 다시 시도해 주세요. (웹에서는 브라우저 사이트 설정에서 위치 권한을 바꿀 수 있어요)', actions: [
      { label: '설정으로 이동', primary: true, onClick: function () { ui.toast('기기·브라우저 설정에서 이 사이트의 위치 권한을 허용해 주세요'); } },
      { label: '지역 직접 선택', onClick: function () { ctx.navigate('region'); } },
      { label: '닫기', onClick: function () { ctx.back(); } }] });
  };

  /* ── 검색 ── */
  S.search = function (ctx) {
    var root = h('div');
    var field = h('input', { type: 'search', placeholder: '장소나 시설 검색', attrs: { 'aria-label': '장소나 시설 검색', enterkeyhint: 'search' } });
    field.value = ctx.params.q || '';
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
    var recent = store.readRecent();
    var list = h('div', { class: 'rows' });
    root.appendChild(ui.sectionHead('최근 검색'));
    root.appendChild(list);
    function paint() {
      list.replaceChildren();
      var items = store.readRecent();
      if (!items.length) { list.appendChild(h('p', { class: 'note', text: '최근 검색어가 없어요. 찾고 싶은 장소나 시설 이름을 입력해 보세요.' })); return; }
      items.forEach(function (word) {
        list.appendChild(ui.row({ icon: 'pin', title: word, onClick: function () { ctx.navigate('results', { q: word }); } }));
      });
      list.appendChild(ui.row({ icon: 'time', title: '검색 기록 삭제', onClick: function () { store.clearRecent(); paint(); ui.toast('검색 기록을 지웠어요'); } }));
    }
    paint();
    var submit = function () {
      var q = field.value.trim();
      if (!q) return;
      store.addRecent(q);
      /* V5: 뒤로 돌아올 때 검색어가 남아 있도록 현재 검색 화면 params를 바꿔 두고 결과를 연다 */
      ctx.replace('search', { q: q });
      ctx.navigate('results', { q: q });
    };
    var live = U.debounce(function () { if (field.value.trim().length >= 2) submit(); }, 250);
    field.addEventListener('input', live);
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    setTimeout(function () { try { field.focus(); } catch (e) {} }, 80);
    return root;
  };
  S.results = function (ctx) {
    var q = ctx.params.q || '';
    var root = h('div');
    var field = h('input', { type: 'search', placeholder: '장소나 시설 검색', attrs: { 'aria-label': '검색어', enterkeyhint: 'search' } });
    field.value = q;
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
    var tools = h('div', { class: 'btn-row' },
      mkBtn('지도', 'btn-outline', function () { ctx.navigate('map', { q: q }); }, 'pin'),
      mkBtn('필터', 'btn-outline', function () { app.openSheet('filter', { scope: 'results' }); }, 'filter'));
    root.appendChild(tools);
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    var seq = 0;
    function run(query) {
      var my = ++seq;
      q = query; ctx.chrome({ title: '검색 결과' });
      status.textContent = '찾는 중…';
      data.searchAll(query).then(function (res) {
        if (my !== seq) return;
        if (!res.items.length) {
          list.replaceChildren();
          status.textContent = '';
          list.appendChild(ui.state({ icon: 'search', title: '검색 결과 없음', desc: '“' + query + '”와 일치하는 항목이 없어요. 다른 검색어를 입력하거나 지역을 넓혀 보세요.', actions: [
            { label: '다시 검색', primary: true, onClick: function () { try { field.focus(); } catch (e) {} } },
            { label: '조건 초기화', onClick: function () { app.switchTab('home'); } }] }));
          return;
        }
        status.textContent = query + ' · ' + res.items.length + '건';
        list.replaceChildren();
        res.items.slice(0, 80).forEach(function (it) {
          list.appendChild(ui.row({
            icon: it.cat === 'gov24' ? 'tag' : (it.cat === 'classes' || it.cat === 'events' ? 'calendar' : 'pin'),
            title: it.name, sub: data.catLabel(it.cat) + (data.summaryOf(it) ? ' · ' + data.summaryOf(it) : ''),
            onClick: function () { ctx.navigate(data.detailRouteFor(it.cat), { cat: it.cat, id: it.id }); }
          }));
        });
        if (res.items.length > 80) list.appendChild(h('p', { class: 'note', text: '상위 80건만 보여 드려요. 검색어를 좁혀 보세요.' }));
      }).catch(function () {
        if (my !== seq) return;
        status.textContent = '';
        list.replaceChildren(ui.state({ icon: 'warning', title: '검색하지 못했어요', desc: '자료를 불러오는 중 문제가 생겼어요. 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { run(q); } }] }));
      });
    }
    var timer = U.debounce(function () { var v = field.value.trim(); if (v) { store.addRecent(v); run(v); } }, 250);
    field.addEventListener('input', timer);
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var v = field.value.trim(); if (v) run(v); } });
    if (!q) { status.textContent = '검색어를 입력해 주세요.'; return root; }
    run(q);
    return root;
  };

  /* ── 설정 ── */
  S.settings = function (ctx) {
    ctx.chrome({ title: '설정', right: 'home' });
    var root = h('div', { class: 'rows' });
    root.appendChild(ui.row({ icon: 'type', title: '글자 크기', sub: { normal: '보통', large: '크게', huge: '아주 크게' }[store.readFont()], onClick: function () { ctx.navigate('font'); } }));
    root.appendChild(ui.row({ icon: 'settings', title: '화면 테마', sub: { system: '기기 설정', light: '밝게', dark: '어둡게' }[store.readThemeMode()], onClick: function () { ctx.navigate('theme'); } }));
    var vib = store.readVibrate();
    var vibRow = ui.checkRow({ icon: 'phone', title: '진동 피드백', sub: vib ? '켜짐' : '꺼짐', kind: 'switch', checked: vib, role: 'switch', onClick: function () {
      var next = !store.readVibrate(); store.saveVibrate(next); app.refresh(); if (next) store.vibrate(12);
    } });
    root.appendChild(vibRow);
    if (NK.push && NK.push.row) root.appendChild(NK.push.row({ onGuide: function () { ctx.navigate('notify'); } }));
    root.appendChild(ui.row({ icon: 'list', title: '도움말', onClick: function () { ctx.navigate('help'); } }));
    root.appendChild(ui.row({ icon: 'stack', title: '개인정보와 권한', onClick: function () { ctx.navigate('privacy'); } }));
    root.appendChild(ui.row({ icon: 'more', title: '앱 정보', onClick: function () { ctx.navigate('about'); } }));
    root.appendChild(h('p', { class: 'note', text: '알림 설정은 이 기기와 브라우저에만 적용돼요.' }));
    return root;
  };
  function pickScreen(ctx, title, options, currentKey, choose) {
    ctx.chrome({ title: title });
    var root = h('div', { class: 'rows' });
    options.forEach(function (o) {
      root.appendChild(ui.checkRow({
        icon: o.icon || 'settings', title: o.label, sub: o.sub, checked: o.key === currentKey, role: 'radio',
        onClick: function () { choose(o.key); }
      }));
    });
    root.appendChild(h('p', { class: 'note', text: '선택하면 바로 적용되고 저장돼요.' }));
    return root;
  }
  S.theme = function (ctx) {
    return pickScreen(ctx, '화면 테마', [
      { key: 'system', label: '기기 설정 따르기', sub: '기기의 밝게/어둡게 설정을 따라요' },
      { key: 'light', label: '밝게', sub: '흰 배경' },
      { key: 'dark', label: '어둡게', sub: '어두운 배경 (#141923)' }
    ], store.readThemeMode(), function (key) {
      store.saveThemeMode(key);
      ctx.toast('테마를 적용했어요');
      if (app.state.stacks[app.state.tab].length > 1) ctx.back(); else app.switchTab('home');
    });
  };
  S.font = function (ctx) {
    return pickScreen(ctx, '글자 크기', [
      { key: 'normal', label: '보통 15', sub: '기본 글자 크기' },
      { key: 'large', label: '크게 17.5', sub: '본문 17.5 기준' },
      { key: 'huge', label: '아주 크게 20', sub: '본문 20 기준, 두 줄 배치 허용' }
    ], store.readFont(), function (key) {
      store.saveFont(key);
      ctx.toast('글자 크기를 바꿨어요');
      if (app.state.stacks[app.state.tab].length > 1) ctx.back(); else app.switchTab('home');
    });
  };
  S.privacy = function (ctx) {
    var root = h('div');
    root.appendChild(ui.guide('필요한 기능을 사용할 때만 권한을 요청해요.'));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'settings', title: '권한 관리', onClick: function () { ctx.navigate('permissionguide'); } }),
      ui.row({ icon: 'list', title: '개인정보 처리방침', onClick: function () { ctx.navigate('external', { url: 'https://gonggongmoa-kr.pages.dev/privacy.html', label: '개인정보 처리방침' }); } })));
    root.appendChild(h('h3', { class: 'sec-title', text: '이 기기에 저장되는 정보' }));
    root.appendChild(h('div', { class: 'card-box' },
      h('strong', { text: '최근 검색어 · 선택 지역' }),
      h('p', { text: '검색과 지역 선택을 이어갈 때 사용해요.' }),
      h('strong', { text: '관심 목록 · 내 조건 · 진동 설정' }),
      h('p', { text: '직접 선택한 맞춤 정보와 사용 환경이에요.' })));
    root.appendChild(h('h3', { class: 'sec-title', text: '알림 서버에 저장되는 정보' }));
    var serverCard = h('div', { class: 'card-box' },
      h('strong', { text: '웹 푸시 구독 주소' }),
      h('p', { text: '알림 발송에 사용해요. 알림을 끄면 서버에서 삭제돼요.' }));
    var manage = h('button', { type: 'button', class: 'btn-outline', text: '새 소식 알림 관리' });
    manage.addEventListener('click', function () { ctx.navigate('notify'); });
    serverCard.appendChild(h('div', { class: 'pad-bottom' }));
    serverCard.appendChild(manage);
    root.appendChild(serverCard);
    root.appendChild(h('p', { class: 'note', text: '현재 위치 좌표는 기록에 남기지 않아요. 공공데이터포털·행정안전부·지방자치단체 등 공개 자료를 정리해 보여 드리는 민간 서비스입니다.' }));
    return root;
  };
  S.about = function (ctx) {
    var root = h('div');
    root.appendChild(h('div', { class: 'detail-title', text: '동네콕' }));
    root.appendChild(h('div', { class: 'info-box', text: '우리 동네 공공정보를 한곳에서 찾는 앱' }));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'help', title: '이용 도움말', onClick: function () { ctx.navigate('help'); } }),
      ui.row({ icon: 'settings', title: '개인정보 처리방침', onClick: function () { ctx.navigate('privacy'); } })));
    root.appendChild(ui.sectionHead('앱 정보'));
    var dl = h('dl', { class: 'kv' });
    [['버전', '4.1'], ['제공', '개인이 운영하는 민간 서비스 (공공기관 비제휴)'], ['자료 출처', '공공데이터포털 공영주차장·공중화장실·공공시설개방·행사·강좌 정보, 행정안전부 착한가격업소·정부24 혜택, 한국에너지공단, 지방자치단체 공고'], ['지도', 'OpenStreetMap 기여자 (© OpenStreetMap contributors, ODbL)'], ['갱신', '자료마다 기준일이 달라 상세 화면에 기준일을 표시합니다']].forEach(function (r) {
      dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { text: r[1] }));
    });
    root.appendChild(dl);
    root.appendChild(h('p', { class: 'note', text: '표시된 정보는 참고 자료이며 최종 자격·요금·운영 여부는 담당 기관 안내에서 확인해 주세요.' }));
    return root;
  };
  S.help = function (ctx) {
    var root = h('div');
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: '지역 설정', sub: '시·도와 시·군·구를 골라 내 동네 기준으로 보기', onClick: function () { ctx.navigate('region'); } }),
      ui.row({ icon: 'list', title: '지도 없이 찾기', sub: '주변 장소를 목록으로 보기', onClick: function () { ctx.navigate('list'); } }),
      ui.row({ icon: 'heart', title: '맞춤 소식 설정', sub: '홈 관심 소식 주제와 순서 고르기', onClick: function () { openPrefs(ctx); } })));
    root.appendChild(ui.sectionHead('이렇게 써요'));
    root.appendChild(h('div', { class: 'prose', text: '1. 홈에서 바로가기 여섯 개로 주차장·화장실·공공시설·착한가격·행사·지원사업을 찾아요.\n2. 주변 탭에서 가까운 곳을 지도와 목록으로 봐요. 핀을 누르면 길찾기와 관심 저장을 할 수 있어요.\n3. 관심 탭에는 저장한 장소·행사·지원사업과 내 조건·관심 키워드가 모여요.\n4. 전체 메뉴에서 지역·홈 편집·설정을 바꿔요.\n5. 글자 크기와 테마는 설정에서 바로 바뀌어요.' }));
    root.appendChild(h('p', { class: 'note', text: '지도 제공사 표기를 유지하고, 지도 배경을 길찾기에 쓰지 않습니다. 요금·운영 시간은 기관 원문을 확인해 주세요.' }));
    return root;
  };

  /* ── 외부 페이지·길찾기·전화·공유·관심 저장 ── */
  S.external = function (ctx) {
    var url = ctx.params.url || '';
    var label = ctx.params.label || '외부 페이지';
    if (!/^https:\/\//i.test(url)) {
      return ui.state({ icon: 'warning', title: '열 수 없는 주소예요', desc: '허용된 https 주소만 열 수 있어요.' });
    }
    var root = h('div');
    root.appendChild(ui.guide('잠시 다른 페이지로 이동해요. 아래 주소가 맞는지 확인해 주세요.'));
    root.appendChild(h('div', { class: 'prose', text: label + '\n' + url }));
    var go = h('button', { type: 'button', class: 'btn-primary', text: '계속하기' });
    go.addEventListener('click', function () {
      var bridge = window.GonggongmoaBridge;
      var inApp = bridge && typeof bridge.syncFavorites === 'function';
      if (inApp) {
        /* Android WebView: window.open(_blank)은 onCreateWindow가 없어 무반응 → 같은 창 이동으로 WebViewClient.shouldOverrideUrlLoading 이 외부 앱/브라우저로 넘긴다 */
        try { window.location.href = url; } catch (e) {}
        ui.toast('외부 앱에서 열었어요. 돌아오면 원래 화면을 유지해요');
      } else {
        try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {}
        ui.toast('새 창에서 열었어요. 돌아오면 원래 화면을 유지해요');
      }
    });
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(go);
    root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('취소', 'btn-outline', function () { ctx.back(); })));
    return root;
  };
  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { ui.toast(okMsg || '복사했어요'); }).catch(function () { fallbackCopy(text, okMsg); });
    } else fallbackCopy(text, okMsg);
  }
  function fallbackCopy(text, okMsg) {
    try {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.className = 'sr-only';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); ui.toast(okMsg || '복사했어요');
    } catch (e) { ui.toast('복사하지 못했어요'); }
  }
  function mapSearchUrl(provider, item) {
    var q = encodeURIComponent([item.name, item.address].filter(Boolean).join(' '));
    if (provider === 'naver') return 'https://map.naver.com/p/search/' + q;
    return 'https://map.kakao.com/link/search/' + q;
  }
  S.directions = function (ctx) {
    var cat = ctx.params.cat || 'facilities', id = ctx.params.id || '';
    return data.findItem(cat, id).then(function (item) {
      if (!item) return ui.state({ icon: 'pin', title: '선택한 장소를 찾을 수 없어요', desc: '주소가 바뀌었거나 자료에서 빠졌어요.' });
      ctx.chrome({ title: '길찾기' });
      var root = h('div');
      root.appendChild(h('div', { class: 'info-box' }, h('strong', { text: item.name }), h('div', { class: 'sub', text: item.address || item.district || '' })));
      root.appendChild(h('div', { class: 'pad-bottom' }));
      root.appendChild(h('div', { class: 'rows' },
        ui.row({ icon: 'pin', title: '네이버지도', sub: '웹 지도에서 찾기', onClick: function () { ctx.navigate('external', { url: mapSearchUrl('naver', item), label: '네이버지도 · ' + item.name }); } }),
        ui.row({ icon: 'pin', title: '카카오맵', sub: '웹 지도에서 찾기', onClick: function () { ctx.navigate('external', { url: mapSearchUrl('kakao', item), label: '카카오맵 · ' + item.name }); } }),
        ui.row({ icon: 'copy2', title: '주소 복사', sub: item.address || '주소 정보 없음', onClick: function () { copyText(item.address || item.name, '주소를 복사했어요'); } }),
        ui.row({ icon: 'warning', title: '앱이 설치되지 않음', sub: '다른 방법으로 보기', onClick: function () { ctx.navigate('fallback', { cat: cat, id: id }); } })));
      root.appendChild(h('p', { class: 'note', text: '좌표·장소명만 전달하고 현재 위치는 포함하지 않아요.' }));
      return root;
    });
  };
  S.fallback = function (ctx) {
    var cat = ctx.params.cat || 'facilities', id = ctx.params.id || '';
    return data.findItem(cat, id).then(function (item) {
      var root = h('div');
      root.appendChild(ui.state({ icon: 'pin', title: '지도 앱을 찾을 수 없어요', desc: '지도 앱이 설치되어 있지 않으면 웹 지도로 보거나 주소를 복사해 주세요.' }));
      if (item) {
        root.appendChild(h('div', { class: 'info-box' }, h('strong', { text: item.name }), h('div', { class: 'sub', text: item.address || '' })));
        root.appendChild(h('div', { class: 'pad-bottom' }));
        root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('웹 지도로 보기', 'btn-primary', function () { ctx.navigate('external', { url: mapSearchUrl('kakao', item), label: '웹 지도 · ' + item.name }); })));
        root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('주소 복사', 'btn-outline', function () { copyText(item.address || item.name, '주소를 복사했어요'); })));
      }
      return root;
    });
  };
  S.phone = function (ctx) {
    var tel = U.cleanPhone(ctx.params.tel || '');
    var name = ctx.params.name || '';
    var root = h('div');
    if (!tel) return ui.state({ icon: 'phone', title: '전화번호가 없어요', desc: '이 장소는 전화번호가 등록되어 있지 않아요.' });
    root.appendChild(h('div', { class: 'info-box' }, h('strong', { text: name || '전화 연결' }), h('div', { class: 'sub', text: tel })));
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(mkBtn('전화 앱 열기', 'btn-primary', function () { try { location.href = U.telHref(tel); } catch (e) { ui.toast('전화 앱을 열지 못했어요'); } }));
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('취소', 'btn-outline', function () { ctx.back(); })));
    return root;
  };
  S.saved = function (ctx) {
    var cat = ctx.params.cat || '', id = ctx.params.id || '';
    return data.findItem(cat, id).then(function (item) {
      var name = item ? item.name : (ctx.params.name || '선택한 항목');
      var root = h('div');
      root.appendChild(ui.state({ icon: 'heart', title: '관심에 저장했어요', desc: name + ' 항목을 관심 목록에서 다시 볼 수 있어요.' }));
      root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('관심 목록 확인', 'btn-primary', function () { ctx.navigate('fav'); })));
      root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('실행 취소', 'btn-outline', function () {
        if (item) { var entry = favEntry(item); store.removeFavorite(store.favKey(entry)); }
        ui.toast('저장을 취소했어요'); ctx.back();
      })));
      return root;
    });
  };
  S.unsave = function (ctx) {
    var cat = ctx.params.cat || '', id = ctx.params.id || '';
    var kind = ctx.params.kind || '';
    return data.findItem(cat, id).catch(function () { return null; }).then(function (item) {
      var name = item ? item.name : (ctx.params.name || '선택한 항목');
      var root = h('div');
      root.appendChild(ui.state({ icon: 'heart', title: '관심에서 해제할까요?', desc: name }));
      root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('해제', 'btn-primary', function () {
        var entry = item ? favEntry(item) : { source: cat, id: id, kind: kind || 'place' };
        store.removeFavorite(store.favKey(entry));
        ui.toast('관심에서 해제했어요');
        ctx.back();
      })));
      root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('취소', 'btn-outline', function () { ctx.back(); })));
      return root;
    });
  };
  NK.favEntry = favEntry;
  function favEntry(item) {
    var route = data.detailRouteFor(item.cat);
    var kind = item.cat === 'classes' || item.cat === 'events' ? 'event' : (item.cat === 'gov24' || item.cat === 'business' || item.cat === 'training' ? 'support' : 'place');
    var entry = { source: item.cat, id: item.id, kind: kind, name: item.name, route: route, hash: U.hashStr(item.name + item.id), modified: (item.raw && (item.raw.modified || item.raw.reference)) || '', addedAt: '' };
    if (item.cat === 'gov24' && data.benefitHash) entry.h = data.benefitHash(item.raw || {});
    return entry;
  }

  /* ── 상태 화면 ── */
  S.loading = function () { return ui.state({ loading: true, title: '불러오는 중', desc: '자료를 가져오고 있어요.' }); };
  S.error = function (ctx) { return ui.state({ icon: 'warning', title: '작업을 마치지 못했어요', desc: '자료를 불러오는 중 문제가 생겼어요. 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }, { label: '닫기', onClick: function () { ctx.back(); } }] }); };
  S.offline = function () { return ui.state({ icon: 'wifi', title: '인터넷 연결 확인', desc: '연결이 끊겼거나 자료를 받지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { if (navigator.onLine !== false) app.refresh(); else ui.toast('아직 인터넷에 연결되어 있지 않아요'); } }, { label: '홈으로', onClick: function () { app.switchTab('home'); } }] }); };
  S.empty = function () { return ui.state({ icon: 'info', title: '표시할 항목이 없어요', desc: '이 지역에는 아직 등록된 자료가 없어요. 다른 지역을 골라 보세요.', actions: [{ label: '홈으로', primary: true, onClick: function () { app.switchTab('home'); } }] }); };
  S.noresult = function (ctx) { return ui.state({ icon: 'search', title: '검색 결과 없음', desc: '조건과 일치하는 항목이 없어요. 검색어나 필터를 바꿔 보세요.', actions: [{ label: '다시 검색', primary: true, onClick: function () { ctx.navigate('search'); } }, { label: '조건 초기화', onClick: function () { app.switchTab('home'); } }] }); };
  S.mapfail = function (ctx) { return ui.state({ icon: 'warning', title: '지도 연결 실패', desc: '지도를 불러오지 못했어요. 목록 보기는 계속 사용할 수 있어요.', actions: [{ label: '목록으로 보기', primary: true, onClick: function () { ctx.navigate('list'); } }, { label: '지도 재시도', onClick: function () { app.refresh(); } }] }); };

  /* ── 공유 시트 ── */
  SHEETS.share = function (params, api) {
    var cat = params.cat || '', id = params.id || '';
    data.findItem(cat, id).then(function (item) {
      var name = item ? item.name : '동네콕';
      var link = location.origin + location.pathname + '#' + data.detailRouteFor(cat || 'facilities') + '?cat=' + encodeURIComponent(cat) + '&id=' + encodeURIComponent(id);
      ui.openSheet({
        title: '공유하기',
        build: function (body) {
          body.appendChild(h('div', { class: 'info-box' }, h('strong', { text: name }), h('div', { class: 'sub', text: '공개 장소·공고 ID만 담은 링크를 공유해요. 현재 위치는 포함하지 않아요.' })));
          body.appendChild(h('div', { class: 'pad-bottom' }));
          body.appendChild(ui.row({ icon: 'share', title: '카카오톡', sub: '카카오톡 공유는 아직 연결되지 않았어요', onClick: function () { ui.toast('카카오톡 공유 SDK는 미연동이에요. 링크 복사를 써 주세요'); } }));
          body.appendChild(ui.row({ icon: 'share', title: '다른 앱으로 공유', sub: '기기의 공유 창으로 보내기', onClick: function () {
            if (navigator.share) { navigator.share({ title: name, text: name + ' · 동네콕', url: link }).catch(function () {}); }
            else copyText(link, '공유 링크를 복사했어요');
          } }));
          body.appendChild(ui.row({ icon: 'copy2', title: '장소 링크 복사', sub: link.length > 48 ? link.slice(0, 48) + '…' : link, onClick: function () { copyText(link, '링크를 복사했어요'); } }));
          body.appendChild(h('div', { class: 'btn-row single' }, mkBtn('취소', 'btn-outline', function () { app.closeSheet(); })));
        }
      });
      ui._sheetName = 'share';
    }).catch(function () { ui.toast('공유할 항목을 찾지 못했어요'); app.closeSheet(); });
  };

  /* ── 홈 편집 6개 검증 ── */
  S.edit = function (ctx) {
    var opts = ['parking', 'toilets', 'facilities', 'shops', 'events', 'support', 'rental', 'free'];
    var draft = store.readHome().categories.slice();
    var root = h('div');
    root.appendChild(ui.guide('바로가기 여섯 개를 고르세요. 누른 순서대로 배치됩니다.'));
    var grid = h('div', { class: 'cat-grid' });
    var save = h('button', { type: 'button', class: 'btn-primary', text: '저장하기' });
    var info = h('p', { class: 'note' });
    function paint() {
      grid.replaceChildren();
      opts.forEach(function (key) {
        var c = ui.CATS[key];
        var order = draft.indexOf(key);
        var b = h('button', { type: 'button', class: 'cat-card', attrs: { 'aria-pressed': String(order > -1), 'aria-label': c.label + (order > -1 ? ' 선택됨 ' + (order + 1) + '번째' : '') } },
          h('span', { class: 'art' }, ui.art(key)), h('span', { class: 'cat-label', text: c.label }),
          order > -1 ? h('span', { class: 'checkmark yes edit-check' }, icon('check')) : null);
        b.addEventListener('click', function () {
          var at = draft.indexOf(key);
          if (at > -1) draft.splice(at, 1);
          else if (draft.length >= 6) { ui.toast('여섯 개까지만 고를 수 있어요. 하나를 빼고 골라 주세요'); return; }
          else draft.push(key);
          save.disabled = draft.length !== 6;
          info.textContent = draft.length === 6 ? '여섯 개를 다 골랐어요. 저장을 눌러 주세요.' : draft.length + ' / 6개 선택';
          paint();
        });
        grid.appendChild(b);
      });
    }
    paint();
    save.disabled = draft.length !== 6;
    info.textContent = draft.length === 6 ? '여섯 개를 다 골랐어요. 저장을 눌러 주세요.' : draft.length + ' / 6개 선택';
    save.addEventListener('click', function () {
      if (draft.length !== 6) { ui.toast('바로가기는 정확히 여섯 개를 골라야 저장할 수 있어요'); return; }
      store.saveHome(draft); ui.toast('홈 바로가기를 저장했어요'); ctx.navigate('home');
    });
    root.appendChild(grid);
    root.appendChild(info);
    var mapOn = store.readMapExpanded();
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: '지도 접기', sub: mapOn ? '지금: 펼침' : '지금: 접힘', onClick: function () { store.saveMapExpanded(false); ctx.navigate('home'); } }),
      ui.row({ icon: 'refresh', title: '기본값 복원', sub: '최초 여섯 개와 지도 펼침으로 되돌려요', onClick: function () {
        draft = DEFAULT_CATS.slice(); store.saveMapExpanded(true); save.disabled = false; info.textContent = '여섯 개를 다 골랐어요. 저장을 눌러 주세요.'; paint(); ui.toast('기본값으로 되돌렸어요');
      } })));
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(save);
    return root;
  };

  /* ── 소식 순서 ── */
  S.order = function (ctx) {
    var draft = NK.draftNews ? NK.draftNews : store.readNews();
    var topics = draft.order.filter(function (t) { return draft.topics.indexOf(t) > -1; });
    if (!topics.length) topics = draft.topics.slice();
    if (!NK.draftNews) NK.draftNews = { configured: draft.configured, topics: draft.topics.slice(), order: draft.order.slice(), show: draft.show };
    NK.draftNews.order = topics.slice();
    var root = h('div');
    var list = h('div');
    function paint() {
      list.replaceChildren();
      NK.draftNews.order.forEach(function (t, idx) {
        var rowEl = h('div', { class: 'order-row' },
          h('span', { class: 'row-title', text: data.topicLabel(t) }),
          (function () { var b = h('button', { type: 'button', class: 'step-btn', aria: { label: data.topicLabel(t) + ' 위로 이동' }, disabled: idx === 0 }, icon('arrow', 'up')); b.style.transform = 'rotate(-90deg)'; b.addEventListener('click', function () { move(idx, -1); }); return b; })(),
          (function () { var b = h('button', { type: 'button', class: 'step-btn', aria: { label: data.topicLabel(t) + ' 아래로 이동' }, disabled: idx === NK.draftNews.order.length - 1 }, icon('down')); b.addEventListener('click', function () { move(idx, 1); }); return b; })());
        list.appendChild(rowEl);
      });
    }
    function move(idx, dir) {
      var arr = NK.draftNews.order; var to = idx + dir;
      if (to < 0 || to >= arr.length) return;
      var tmp = arr[idx]; arr[idx] = arr[to]; arr[to] = tmp; paint();
    }
    paint();
    root.appendChild(ui.guide('관심 소식에 보여 줄 주제의 순서를 정해요. 위·아래 버튼으로 옮긴 뒤 순서 적용을 눌러 주세요.'));
    root.appendChild(list);
    root.appendChild(h('div', { class: 'pad-bottom' }));
    var apply = h('button', { type: 'button', class: 'btn-primary', text: '순서 적용' });
    apply.addEventListener('click', function () {
      var cur = store.readNews();
      store.saveNews({ topics: cur.topics.slice(), order: NK.draftNews.order.slice(), show: cur.show });
      NK.draftNews = null;
      ui.toast('소식 순서를 저장했어요');
      app.back();
    });
    root.appendChild(apply);
    return root;
  };
})();
