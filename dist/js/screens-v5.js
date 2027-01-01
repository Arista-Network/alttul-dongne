/* 동네콕 V5.0 — 최종 통합 화면 (v4-7 위에 얹는 상태·흐름·문구 개편)
   - 홈(지역·알림·장소나 시설 검색·6타일·주변 지도·관심 소식·홈 편집/더 보기)
   - 바로 찾기(lower) + 마감 임박 혼합 목록(deadlines, D03)
   - 관심 소식 설정(prefs, 초안·저장/취소, D07) · 순서(order, 초안만) · 홈 편집(edit, D08)
   - 개인 혜택(gov)·청년(youth)·전체 청년(govYouth) (D06·D18) · 내 조건 초기화(situationReset, D10)
   - 에너지바우처(energy/energyMap/energyFilter, D09)
   - 착한가격 '검색한 메뉴' 기준(shops/shopsMap, D04) · 비교(compare, D17) · 상세 · 주소 검색
   - 이용처 3분할(care/culture/sports ↔ *Map, D02) · 기관 상세 · 물품 대여 전국 안내(rentalAll, D12)
   - 정보 수정 요청(D15)은 사용자 확정에 따라 버튼·라우트·화면을 두지 않는다. */
(function () {
  var NK = window.NK, h = NK.h, icon = NK.icon, U = NK.util, ui = NK.ui, data = NK.data, store = NK.store;
  var app = NK.app = NK.app || {};
  NK.screens = NK.screens || {}; NK.sheets = NK.sheets || {};
  var S = NK.screens, SHEETS = NK.sheets;
  var DEFAULT_CATS = ['parking', 'toilets', 'facilities', 'shops', 'events', 'support'];

  function note(text) { return h('p', { class: 'note', text: text }); }
  function mkBtn(text, cls, onClick) { var b = h('button', { type: 'button', class: cls, text: text }); if (onClick) b.addEventListener('click', onClick); return b; }
  function hero(iconName, title, desc, warn) {
    return h('div', { class: 'hero-card' + (warn ? ' warn' : '') },
      h('div', { class: 'hero-ic' }, icon(iconName)), h('h2', { text: title }), desc ? h('p', { text: desc }) : null);
  }
  function kstAddDays(n) {
    var d = new Date(Date.now() + 9 * 3600000 + n * 86400000);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  function stackNow() { return app.state.stacks[app.state.tab]; }
  function currentEntry() { var st = stackNow(); return st[st.length - 1]; }
  function goHome(ctx) { app.switchTab('home'); }
  function copyText(text, msg) { if (NK.copyText) NK.copyText(text, msg); }
  /* v6.2: 업체 사이트가 없는 곳 — 네이버·카카오 검색으로 찾아보기 */
  function openPlaceSearch(url) {
    if (NK.openExternal) {
      var mode = NK.openExternal(url);
      ui.toast(mode === 'app' ? '외부 앱에서 열었어요. 돌아오면 이 화면 그대로예요' : '새 창에서 열었어요');
    } else {
      try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {}
      ui.toast('새 창에서 열었어요');
    }
  }
  function addCompanySearch(root, name, address) {
    var sl = U.companySearchLinks ? U.companySearchLinks({ name: name, address: address }) : null;
    if (!sl || !sl.query) return;
    root.appendChild(h('h3', { class: 'sec-title', text: '네이버·카카오에서 업체 검색' }));
    var row = h('div', { class: 'btn-row v62-websearch-row' });
    row.appendChild(mkBtn('네이버에서 검색', 'btn-outline', function () { openPlaceSearch(sl.naver); }));
    row.appendChild(mkBtn('카카오에서 검색', 'btn-outline', function () { openPlaceSearch(sl.kakao); }));
    root.appendChild(row);
    root.appendChild(note('“' + sl.query + '”로 검색해요.'));
  }

  /* ══════════════ 홈 (V5 통합 레이아웃) ══════════════ */
  function homeRegionCard(ctx) {
    var place = store.place;
    var card = h('div', { class: 'region-card' });
    var head = h('div', { class: 'region-card-head' });
    head.appendChild(h('h2', { text: place ? '내 위치로 찾은 지역' : '선택 지역' }));
    var acts = h('div', { class: 'btn-row v5-region-acts' });
    if (place) {
      var re = h('button', { type: 'button', class: 'link-inline', text: '위치 새로고침', aria: { label: '내 위치 새로고침' } });
      re.addEventListener('click', function () { ctx.navigate('loc'); });
      acts.appendChild(re);
    }
    var act = h('button', { type: 'button', class: 'link-inline', text: place ? '위치 해제' : '지역 변경', aria: { label: place ? '내 위치 사용 해제' : '지역 변경' } });
    act.addEventListener('click', function () {
      if (store.place) {
        store.clearPlace(); ui.syncHeader(); ui.toast('내 위치 사용을 해제했어요. 선택한 지역 기준으로 보여 드려요'); app.refresh();
      } else ctx.navigate('region');
    });
    acts.appendChild(act);
    head.appendChild(acts);
    card.appendChild(head);
    var label = place ? (place.district || place.label || store.regionLabel()) : store.regionLabel();
    var sub = place ? '내 위치 주변 기준 · ' + store.regionLabel() + ' 고르기' : '시·도·시군구 고르기';
    var rowBtn = h('button', { type: 'button', class: 'region-card-row', aria: { label: label + ' · ' + sub } },
      h('span', { class: 'row-ic' }, icon('pin')),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: label }), h('span', { class: 'row-sub', text: sub })),
      icon('arrow', 'chev'));
    rowBtn.addEventListener('click', function () { ctx.navigate('region'); });
    card.appendChild(rowBtn);
    return card;
  }
  function v5AlertsBanner(alerts) {
    var parts = [];
    if (alerts.freshCount) parts.push('새 혜택 ' + alerts.freshCount + '건');
    if (alerts.changedCount) parts.push('변경 ' + alerts.changedCount + '건');
    var b = h('button', { type: 'button', class: 'alert-banner', aria: { label: parts.join(' · ') + ' · 관심 조건과 저장한 혜택 기준 · 혜택 변경 내역 보기' } },
      h('span', { class: 'alert-ic' }, icon('bell')),
      h('span', { class: 'alert-main' }, h('strong', { text: parts.join(' · ') }), h('span', { text: '관심 조건과 저장한 혜택 기준' })),
      icon('arrow', 'chev'));
    b.addEventListener('click', function () { app.push('changes', {}); });
    return b;
  }
  function newsRow(entry, ctx) {
    var b = h('button', { type: 'button', class: 'news-row' },
      h('span', { class: 'badge badge-topic t-' + entry.topic, text: entry.label }),
      h('span', { class: 'news-title', text: entry.title }),
      icon('arrow', 'chev'));
    b.setAttribute('aria-label', entry.label + ' ' + entry.title);
    b.addEventListener('click', function () { ctx.navigate(entry.route, entry.params); });
    return b;
  }
  function homeView(ctx, folded) {
    ctx.chrome({ brand: true, title: '동네콕', back: false });
    var root = h('div');
    root.appendChild(homeRegionCard(ctx));
    var bannerHost = h('div', { class: 'home-banner-host' });
    root.appendChild(bannerHost);
    /* V5 home-05: 장소나 시설 검색 (기존 S.search / S.results 연결) */
    var searchRow = ui.row({ icon: 'search', title: '장소나 시설 검색', sub: '이름·종류로 한 번에 찾기', onClick: function () { ctx.navigate('search', {}); } });
    searchRow.classList.add('v5-search-row');
    root.appendChild(searchRow);

    var cats = store.readHome().categories;
    var grid = h('div', { class: 'cat-grid', role: 'group', 'aria-label': '바로가기 여섯 개' });
    cats.forEach(function (key) {
      var c = ui.CATS[key] || ui.CATS.parking;
      var b = h('button', { type: 'button', class: 'cat-card', aria: { label: c.label } }, h('span', { class: 'art' }, ui.art(key)), h('span', { class: 'cat-label', text: c.label }));
      b.addEventListener('click', function () { ctx.navigate(c.route, {}); });
      grid.appendChild(b);
    });
    root.appendChild(grid);

    /* 주변 지도 카드(94px) — 접힘은 별도 키(dongnekok:v4:map) */
    if (folded || !store.readMapExpanded()) {
      var bar = h('button', { type: 'button', class: 'map-folded-bar' }, h('span', { class: 'row-ic' }, icon('pin')), h('span', { class: 'grow', text: '지도 펼치기' }), icon('arrow', 'chev'));
      bar.addEventListener('click', function () { store.saveMapExpanded(true); app.replace('home', {}); });
      root.appendChild(bar);
    } else {
      var mapCard = h('button', { type: 'button', class: 'v5-home-map', aria: { label: '주변 지도 보기' } },
        h('span', { class: 'v5-home-map-art', attrs: { 'aria-hidden': 'true' } }, icon('pin')),
        h('span', { class: 'v5-home-map-main' }, h('strong', { text: '주변 지도 보기' }), h('span', { text: store.place ? '현위치 기준 주변' : store.scopeLabel() + ' 주변' })),
        icon('arrow', 'chev'));
      mapCard.addEventListener('click', function () { ctx.navigate('map', {}); });
      root.appendChild(mapCard);
    }

    var newsBox = h('div');
    root.appendChild(newsBox);

    var actions = h('div', { class: 'home-actions' },
      mkBtn('홈 편집', 'btn-outline', function () { ctx.navigate('edit', {}); }, 'pen'),
      mkBtn('더 보기', 'btn-outline', function () { ctx.navigate('lower', {}); }, 'more'));
    root.appendChild(actions);

    var docs = store.readNews();
    var newsPromise = docs.show ? data.newsItems() : Promise.resolve([]);
    var alertPromise = (NK.alerts && NK.alerts.ensure) ? NK.alerts.ensure().catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([newsPromise, alertPromise]).then(function (arr) {
      if (!ctx.isCurrent()) return root;
      var news = arr[0] || [], alerts = arr[1];
      if (alerts && alerts.total) bannerHost.appendChild(v5AlertsBanner(alerts));
      if (docs.show) {
        var wrap = h('div');
        var head = ui.sectionHead('관심 소식', '주제 설정', function () { ctx.navigate('prefs', {}); });
        head.querySelector('.link').setAttribute('aria-label', '관심 소식 설정');
        wrap.appendChild(head);
        if (news.length) {
          var list = h('div', { class: 'home-news' });
          news.slice(0, 2).forEach(function (entry) { list.appendChild(newsRow(entry, ctx)); });
          wrap.appendChild(list);
          var allNews = h('button', { type: 'button', class: 'link-inline v5-news-all', text: '관심 소식 전체 보기' });
          allNews.addEventListener('click', function () { ctx.navigate('news', {}); });
          wrap.appendChild(allNews);
        } else {
          wrap.appendChild(note('표시할 소식이 없어요. 주제를 바꾸면 이 자리에 소식이 보여요.'));
        }
        newsBox.appendChild(wrap);
      } else {
        var off = h('div', { class: 'rows' }, ui.row({ icon: 'bell', title: '관심 소식 설정', sub: '홈 소식이 꺼져 있어요. 주제와 표시를 바꿔 보세요', onClick: function () { ctx.navigate('prefs', {}); } }));
        newsBox.appendChild(off);
      }
      return root;
    }).catch(function () { return root; });
  }
  S.home = function (ctx) { return homeView(ctx, false); };
  S.fold = function (ctx) { return homeView(ctx, true); };

  /* ══════════════ 바로 찾기(lower) · 마감 임박 혼합 목록(deadlines, D03) ══════════════ */
  function deadlineRow(ctx, d) {
    var sub = d.sub + (d.dday !== null && d.dday >= 0 ? (d.kind === 'training' ? '' : (d.sub.indexOf('마감') > -1 || d.sub.indexOf('오늘') > -1 ? '' : ' · 마감 D-' + d.dday)) : '');
    var b = h('button', { type: 'button', class: 'row deadline-row' },
      h('span', { class: 'row-ic' }, icon(d.owner === 'person' ? 'tag' : 'stack')),
      h('span', { class: 'row-main' },
        h('span', { class: 'row-title' }, d.owner === 'biz' ? h('span', { class: 'pill-tag v5-owner', text: '사업자·기관' }) : null, d.title),
        h('span', { class: 'row-sub', text: sub })),
      icon('arrow', 'chev'));
    b.setAttribute('aria-label', (d.owner === 'person' ? '개인 혜택 ' : '사업자·기관 ') + d.title + ' · ' + sub);
    b.addEventListener('click', function () { ctx.navigate(d.route, d.params); });
    return b;
  }
  S.lower = function (ctx) {
    ctx.chrome({ title: '바로 찾기' });
    var root = h('div');
    root.appendChild(ui.sectionHead('바로 찾기'));
    var quick = h('div', { class: 'rows' });
    quick.appendChild(ui.row({ icon: 'tag', title: '무료로 이용하기', sub: '무료 행사·강좌·공간·주차장', onClick: function () { ctx.navigate('free', {}); } }));
    quick.appendChild(ui.row({ icon: 'pin', title: '물품 대여', onClick: function () { ctx.navigate('rental', {}); } }));
    quick.appendChild(ui.row({ icon: 'calendar', title: '교육 모집', onClick: function () { ctx.navigate('classes', {}); } }));
    root.appendChild(quick);
    var urgentBox = h('div');
    root.appendChild(urgentBox);
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'layers', title: '전체 카테고리', onClick: function () { ctx.navigate('all', {}); } }),
      ui.row({ icon: 'pen', title: '홈 편집', onClick: function () { ctx.navigate('edit', {}); } })));
    return data.deadlines().then(function (all) {
      if (!ctx.isCurrent()) return root;
      var soon = all.filter(function (d) { return d.dday !== null && d.dday >= 0 && d.dday <= 7 && d.kind !== 'training'; });
      /* 개인과 사업자·기관을 번갈어 골라 앞 3건을 혼합한다(한쪽이 없으면 있는 쪽만) */
      var per = soon.filter(function (d) { return d.owner === 'person'; }), biz = soon.filter(function (d) { return d.owner === 'biz'; });
      var picks = [];
      while (picks.length < 3 && (per.length || biz.length)) {
        if (per.length) picks.push(per.shift());
        if (picks.length < 3 && biz.length) picks.push(biz.shift());
      }
      var head = ui.sectionHead('마감 임박 혜택', '전체 보기', function () { ctx.navigate('deadlines', {}); });
      urgentBox.appendChild(head);
      if (!soon.length) {
        urgentBox.appendChild(note('7일 안에 마감하는 혜택이 없어요. 전체 보기에서 다른 마감 일정을 확인해 보세요.'));
      } else {
        var list = h('div', { class: 'rows' });
        picks.forEach(function (d) { list.appendChild(deadlineRow(ctx, d)); });
        urgentBox.appendChild(list);
        urgentBox.appendChild(note('개인과 사업자·기관 혜택을 마감이 가까운 순으로 보여 드려요.'));
      }
      return root;
    }).catch(function () { return root; });
  };
  S.deadlines = function (ctx) {
    ctx.chrome({ title: '마감 임박 혜택' });
    var root = h('div');
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region', {}); } }));
    root.appendChild(h('div', { class: 'label-line' }, h('span', { class: 'label-text', text: '마감 임박순' })));
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(h('div', { class: 'btn-row' },
      mkBtn('개인 혜택', 'btn-outline', function () { ctx.navigate('gov', {}); }),
      mkBtn('사업자·기관', 'btn-outline', function () { ctx.navigate('business', {}); })));
    return data.deadlines().then(function (all) {
      if (!ctx.isCurrent()) return root;
      if (!all.length) {
        list.appendChild(ui.state({ icon: 'time', title: '마감 일정이 확정된 모집 글이 없어요', desc: '개인 혜택과 사업자·기관 지원에서 다른 공고를 확인해 보세요.', actions: [{ label: '개인 혜택', primary: true, onClick: function () { ctx.navigate('gov', {}); } }, { label: '사업자·기관', onClick: function () { ctx.navigate('business', {}); } }] }));
        return root;
      }
      var withDate = all.filter(function (d) { return d.kind !== 'training'; });
      var trainEnd = all.filter(function (d) { return d.kind === 'training'; });
      status.textContent = '마감일이 확정된 지금 모집 중인 글 ' + withDate.length + '건 (개인·사업자·기관) · 마감 임박순(날짜 오름차순)';
      withDate.slice(0, 100).forEach(function (d) { list.appendChild(deadlineRow(ctx, d)); });
      if (withDate.length > 100) list.appendChild(note('상위 100건만 보여 드려요.'));
      if (trainEnd.length) {
        root.insertBefore(h('div', { class: 'label-line' }, h('span', { class: 'label-text', text: '직업훈련 종료 일정' })), root.lastChild);
        root.insertBefore(note('직업훈련 공고는 모집 마감일 대신 훈련 종료일을 보여 드려요(' + trainEnd.length + '건).'), root.lastChild);
        var tl = h('div', { class: 'rows' });
        trainEnd.slice(0, 50).forEach(function (d) { tl.appendChild(deadlineRow(ctx, d)); });
        root.insertBefore(tl, root.lastChild);
      }
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '마감 목록을 불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  };

  /* ══════════════ 전체 메뉴 ══════════════ */
  S.menu = function (ctx) {
    ctx.chrome({ back: true });
    var root = h('div', { class: 'rows' });
    var defs = [
      ['layers', '전체 카테고리', function () { ctx.navigate('all', {}); }],
      ['search', '바로 찾기', function () { ctx.navigate('lower', {}); }],
      ['pin', '물품 대여', function () { ctx.navigate('rental', {}); }],
      ['pin', '지역 변경', function () { ctx.navigate('region', {}); }],
      ['refresh', '내 위치 새로고침', function () { ctx.navigate('loc', {}); }],
      ['pen', '홈 편집', function () { ctx.navigate('edit', {}); }],
      ['bell', '관심 소식 설정', function () { ctx.navigate('prefs', {}); }]
    ];
    defs.forEach(function (d) { root.appendChild(ui.row({ icon: d[0], title: d[1], onClick: d[2] })); });
    if (NK.push && NK.push.row) root.appendChild(NK.push.row({ onOpen: function () { ctx.navigate('notify', {}); } }));
    root.appendChild(ui.row({ icon: 'settings', title: '설정', onClick: function () { ctx.navigate('settings', {}); } }));
    return root;
  };

  /* ══════════════ 관심 소식 설정(prefs, 초안) · 순서(order) (D07·D11·R16·R17·R18) ══════════════
     초안은 모듈 맵(PREFS_DRAFTS)에 draftId로 보관한다. 주제를 바꿔도 초안 객체를 그대로 고치고,
     선택 완료 시에만 store.saveNews로 영속화한다. 뒤로/저장하지 않고 나가기는 영속값을 건드리지 않는다. */
  var PREFS_DRAFTS = {}, PREFS_ORDER = [];
  function cloneNews(n) { return { configured: Boolean(n.configured), topics: n.topics.slice(), order: n.order.slice(), show: n.show !== false }; }
  function prefsEnsureDraft(entry) {
    if (!entry._dkey) {
      entry._dkey = 'pd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      PREFS_DRAFTS[entry._dkey] = cloneNews(store.readNews());
      PREFS_ORDER.push(entry._dkey);
      while (PREFS_ORDER.length > 6) { var old = PREFS_ORDER.shift(); delete PREFS_DRAFTS[old]; }
      try { var s = history.state; if (s && s.entry) { s.entry._dkey = entry._dkey; history.replaceState(s, '', location.hash); } } catch (e) {}
    }
    if (!PREFS_DRAFTS[entry._dkey]) PREFS_DRAFTS[entry._dkey] = cloneNews(store.readNews());
    return PREFS_DRAFTS[entry._dkey];
  }
  S.prefs = function (ctx) {
    ctx.chrome({ title: '관심 소식 설정' });
    var entry = currentEntry();
    var draft = prefsEnsureDraft(entry);
    var root = h('div');
    root.appendChild(ui.guide('홈에 표시할 소식을 고르고 순서를 정해요. 선택 완료를 눌러야 저장되고, 저장하지 않고 나가면 원래대로 돌아가요.'));

    var showRow = ui.checkRow({ icon: 'bell', title: '홈에서 소식 보기', sub: draft.show ? '켜짐 · 홈에 관심 소식을 보여 줘요' : '꺼짐 · 주제 선택과 알림 설정은 그대로 남아요', kind: 'switch', checked: draft.show, role: 'switch', onClick: function () { draft.show = !draft.show; app.refresh(); } });
    root.appendChild(showRow);

    root.appendChild(h('h3', { class: 'sec-title', text: '소식 주제' }));
    var wrap = h('div', { class: 'chips-wrap topic-chips', role: 'group', 'aria-label': '홈에 표시할 소식 주제' });
    store.NEWS_TOPICS.forEach(function (t) {
      var on = draft.topics.indexOf(t) > -1;
      var b = h('button', { type: 'button', text: (on ? '✓ ' : '') + data.topicLabel(t), attrs: { 'aria-pressed': String(on) }, aria: { label: data.topicLabel(t) + (on ? ' 선택됨' : ' 선택 안 됨') } });
      b.addEventListener('click', function () {
        var i = draft.topics.indexOf(t);
        if (i > -1) {
          draft.topics.splice(i, 1);
          draft.order = draft.order.filter(function (x) { return x !== t; });
        } else {
          draft.topics.push(t);
          if (draft.order.indexOf(t) < 0) draft.order.push(t);
        }
        app.refresh();
      });
      wrap.appendChild(b);
    });
    root.appendChild(wrap);
    var cnt = draft.topics.length;
    if (!cnt) root.appendChild(note('주제를 하나도 고르지 않으면 홈 소식이 숨겨져요. 설정은 이 화면에서 계속 바꿀 수 있어요.'));
    else if (cnt === 1) root.appendChild(note('주제가 하나라 순서 변경은 주제를 두 개 이상 골랐을 때 쓸 수 있어요.'));

    root.appendChild(h('h3', { class: 'sec-title', text: '순서와 알림' }));
    if (cnt >= 2) {
      var orderLabels = draft.order.filter(function (t) { return draft.topics.indexOf(t) > -1; }).map(function (t) { return data.topicLabel(t); }).join(' → ');
      root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'sort', title: '소식 순서 변경', sub: orderLabels, onClick: function () { ctx.navigate('order', {}); } })));
    }
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'bell', title: '새 소식 알림 설정', sub: '홈 표시와 알림은 따로 설정해요', onClick: function () { ctx.navigate('notify', {}); } })));

    root.appendChild(h('div', { class: 'pad-bottom' }));
    var done = mkBtn('선택 완료', 'btn-primary', function () {
      store.saveNews({ topics: draft.topics.slice(), order: draft.order.slice(), show: draft.show });
      delete PREFS_DRAFTS[entry._dkey];
      ui.toast('관심 소식 설정을 저장했어요');
      goHome(ctx);
    });
    root.appendChild(done);
    root.appendChild(h('div', { class: 'pad-bottom' }));
    var quit = mkBtn('저장하지 않고 나가기', 'btn-outline', function () { openTopicSaveSheet(ctx, entry); });
    root.appendChild(quit);
    return root;
  };
  function openTopicSaveSheet(ctx, entry) {
    app.openSheet('topicSave', {});
  }
  SHEETS.topicSave = function (params, api) {
    var entry = currentEntry();
    ui.openSheet({
      title: '저장하지 않고 나갈까요?',
      build: function (body) {
        body.appendChild(note('바꾼 주제·순서·홈 표시가 저장되지 않아요. 원래 설정이 그대로 남아 있어요.'));
        body.appendChild(h('div', { class: 'pad-bottom' }));
        var leave = mkBtn('저장하지 않고 나가기', 'btn-primary', function () {
          delete PREFS_DRAFTS[entry._dkey];
          ui.closeSheet(true); try { api.entry.sheet = null; } catch (e) {}
          if (stackNow().length > 1) history.go(-2); else NK.app.switchTab('home');
        });
        var stay = mkBtn('계속 편집', 'btn-outline', function () { api.close(); });
        body.appendChild(leave);
        body.appendChild(h('div', { class: 'pad-bottom' }));
        body.appendChild(stay);
      }
    });
    ui._sheetName = 'topicSave';
  };
  S.newsprefs = function (ctx) { return S.prefs(ctx); };

  S.order = function (ctx) {
    ctx.chrome({ title: '소식 순서 변경' });
    var st = stackNow(), parent = null;
    for (var i = st.length - 2; i >= 0; i--) if (st[i].route === 'prefs' || st[i].route === 'newsprefs') { parent = st[i]; break; }
    var parentDraft = (parent && parent._dkey) ? PREFS_DRAFTS[parent._dkey] : null;
    var entry = currentEntry();
    if (!entry.v5order) {
      var source = parentDraft || store.readNews();
      var list = source.order.filter(function (t) { return source.topics.indexOf(t) > -1; });
      source.topics.forEach(function (t) { if (list.indexOf(t) < 0) list.push(t); });
      entry.v5order = list;
    }
    var working = entry.v5order;
    var root = h('div');
    root.appendChild(ui.guide('관심 소식에 보여 줄 주제의 순서를 정해요. 위·아래 버튼으로 옮긴 뒤 순서 저장을 눌러 주세요. 저장은 이전 관심 소식 설정 초안까지만 반영해요.'));
    var listBox = h('div');
    root.appendChild(listBox);
    function paint() {
      listBox.replaceChildren();
      working.forEach(function (t, idx) {
        var up = h('button', { type: 'button', class: 'step-btn', text: '↑ 위로', aria: { label: data.topicLabel(t) + ' 위로 이동' }, disabled: idx === 0 });
        up.addEventListener('click', function () { move(idx, -1); });
        var down = h('button', { type: 'button', class: 'step-btn', text: '↓ 아래로', aria: { label: data.topicLabel(t) + ' 아래로 이동' }, disabled: idx === working.length - 1 });
        down.addEventListener('click', function () { move(idx, 1); });
        listBox.appendChild(h('div', { class: 'order-row' }, h('span', { class: 'row-title', text: data.topicLabel(t) }), up, down));
      });
    }
    function move(idx, dir) {
      var to = idx + dir;
      if (to < 0 || to >= working.length) return;
      var tmp = working[idx]; working[idx] = working[to]; working[to] = tmp;
      paint();
    }
    paint();
    root.appendChild(h('div', { class: 'pad-bottom' }));
    var cancel = mkBtn('순서 변경 취소', 'btn-outline', function () {
      delete entry.v5order;
      ui.toast('순서 변경을 취소했어요');
      app.back();
    });
    root.appendChild(cancel);
    root.appendChild(h('div', { class: 'pad-bottom' }));
    var apply = mkBtn('순서 저장', 'btn-primary', function () {
      if (parentDraft) {
        parentDraft.order = working.slice();
        delete entry.v5order;
        ui.toast('순서를 저장했어요. 선택 완료를 눌러야 최종 저장돼요');
        app.back();
      } else {
        var cur = store.readNews();
        store.saveNews({ topics: cur.topics.slice(), order: working.slice(), show: cur.show });
        delete entry.v5order;
        ui.toast('소식 순서를 저장했어요');
        app.back();
      }
    });
    root.appendChild(apply);
    return root;
  };

  /* ══════════════ 홈 편집(edit) (D08) ══════════════ */
  S.edit = function (ctx) {
    ctx.chrome({ title: '홈 편집' });
    var opts = ['parking', 'toilets', 'facilities', 'shops', 'events', 'support', 'rental', 'free'];
    var entry = currentEntry();
    if (!entry.v5edit) entry.v5edit = { draft: store.readHome().categories.slice(), limit: false };
    var draft = entry.v5edit.draft;
    var root = h('div');
    root.appendChild(ui.guide('바로가기 여섯 개를 고르세요. 누른 순서대로 배치돼요.'));
    var grid = h('div', { class: 'cat-grid' });
    var info = h('p', { class: 'note' });
    var save = mkBtn('저장하기', 'btn-primary', function () {
      if (draft.length !== 6) { ui.toast('바로가기는 정확히 여섯 개를 골라야 저장할 수 있어요'); return; }
      store.saveHome(draft.slice());
      delete entry.v5edit;
      ui.toast('홈 바로가기를 저장했어요');
      goHome(ctx);
    });
    function paint() {
      grid.replaceChildren();
      opts.forEach(function (key) {
        var c = ui.CATS[key];
        var order = draft.indexOf(key);
        var b = h('button', { type: 'button', class: 'cat-card', attrs: { 'aria-pressed': String(order > -1), 'aria-label': c.label + (order > -1 ? ' 선택됨 ' + (order + 1) + '번째' : ' 선택 안 됨') } },
          h('span', { class: 'art' }, ui.art(key)), h('span', { class: 'cat-label', text: c.label }),
          order > -1 ? h('span', { class: 'checkmark yes edit-check' }, icon('check')) : null);
        b.addEventListener('click', function () {
          var at = draft.indexOf(key);
          if (at > -1) { draft.splice(at, 1); entry.v5edit.limit = false; }
          else if (draft.length >= 6) { entry.v5edit.limit = true; ui.toast('여섯 개를 이미 골랐어요. 바꿀 타일을 먼저 눌러 빼고 골라 주세요'); }
          else draft.push(key);
          app.refresh();
        });
        grid.appendChild(b);
      });
      save.disabled = draft.length !== 6;
      if (entry.v5edit.limit && draft.length === 6) info.textContent = '여섯 개를 다 골랐어요. 다른 타일로 바꾸려면 하나를 먼저 눌러 빼 주세요.';
      else if (draft.length === 6) info.textContent = '여섯 개를 다 골랐어요. 저장을 눌러 주세요.';
      else info.textContent = draft.length + ' / 6개 선택' + (draft.length === 5 ? ' · 한 개 더 골라야 저장할 수 있어요' : '');
    }
    paint();
    root.appendChild(grid);
    root.appendChild(info);
    var mapOn = store.readMapExpanded();
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: mapOn ? '지도 접기' : '지도 펼치기', sub: mapOn ? '지금: 펼침 · 홈 지도 카드만 접어요' : '지금: 접힘 · 홈 지도 카드만 펼쳐요', onClick: function () { store.saveMapExpanded(!store.readMapExpanded()); ui.toast(store.readMapExpanded() ? '홈 지도를 펼쳤어요' : '홈 지도를 접었어요'); app.refresh(); } }),
      ui.row({ icon: 'refresh', title: '기본값 복원', sub: '최초 여섯 개와 지도 펼침으로 되돌려요', onClick: function () {
        entry.v5edit.draft = DEFAULT_CATS.slice(); entry.v5edit.limit = false;
        store.saveHome(DEFAULT_CATS.slice()); store.saveMapExpanded(true);
        ui.toast('기본값으로 되돌렸어요'); app.refresh();
      } })));
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(save);
    return root;
  };

  /* ══════════════ 내 조건(conditions / situation / situationReset) (D10) ══════════════ */
  S.conditions = function (ctx) {
    ctx.chrome({ title: '나의 상황' });
    var cur = store.readConditions();
    var entry = currentEntry();
    if (!entry.v5cond) entry.v5cond = { band: cur.band, tags: cur.tags.slice() };
    var draft = entry.v5cond;
    var from = (ctx.params && ctx.params.from) || '';
    var root = h('div');
    root.appendChild(ui.guide('원하는 항목만 선택하세요. 이 기기에만 저장하며 신청 자격은 기관에서 확인해요.'));
    if (from === 'youth' || from === 'govYouth') root.appendChild(note('청년·1인 가구 조건을 바꿔도 검색어는 그대로 유지돼요.'));
    root.appendChild(h('h3', { class: 'sec-title', text: '나이' }));
    var ageWrap = h('div', { class: 'chips-wrap tag-chips' });
    root.appendChild(ageWrap);
    store.COND_BANDS.forEach(function (b) {
      var btn = h('button', { type: 'button', text: b[1], attrs: { 'aria-pressed': String(false) } });
      btn.dataset.key = b[0]; btn.dataset.label = b[1];
      btn.addEventListener('click', function () { draft.band = draft.band === b[0] ? null : b[0]; paint(); });
      ageWrap.appendChild(btn);
    });
    var groupBoxes = [];
    store.COND_GROUP_LABEL.forEach(function (g) {
      root.appendChild(h('h3', { class: 'sec-title', text: g }));
      var wrap = h('div', { class: 'chips-wrap tag-chips' });
      groupBoxes.push(wrap);
      root.appendChild(wrap);
      store.COND_TAGS.filter(function (t) { return t.group === g; }).forEach(function (t) {
        var btn = h('button', { type: 'button', text: t.label, attrs: { 'aria-pressed': 'false' } });
        btn.dataset.key = t.key; btn.dataset.label = t.label;
        btn.addEventListener('click', function () {
          var i = draft.tags.indexOf(t.key);
          if (i > -1) draft.tags.splice(i, 1); else draft.tags.push(t.key);
          paint();
        });
        wrap.appendChild(btn);
      });
    });
    function mark(b, on) { b.setAttribute('aria-pressed', String(on)); b.textContent = (on ? '✓ ' : '') + (b.dataset.label || b.textContent); }
    function paint() {
      Array.prototype.forEach.call(ageWrap.children, function (b) { mark(b, draft.band === b.dataset.key); });
      groupBoxes.forEach(function (wrap) {
        Array.prototype.forEach.call(wrap.children, function (b) { mark(b, draft.tags.indexOf(b.dataset.key) > -1); });
      });
    }
    paint();
    var bottom = h('div');
    root.appendChild(bottom);
    /* 조건 초기화: 조건(band·tags)에만 작용. 관심 키워드·찜·레거시 태그는 유지한다. */
    var reset = mkBtn('내 조건 초기화', 'btn-outline', function () {
      store.saveConditions({ band: null, tags: [] });
      entry.v5cond = { band: null, tags: [] };
      if (NK.alerts && NK.alerts.ensure) NK.alerts.ensure(true).catch(function () {});
      ui.toast('내 조건만 초기화했어요. 관심 키워드와 관심 목록은 그대로예요');
      app.refresh();
    });
    var done = mkBtn('선택 완료', 'btn-primary', function () {
      store.saveConditions({ band: draft.band, tags: draft.tags.slice() });
      delete entry.v5cond;
      ui.toast('내 조건을 저장했어요');
      if (NK.alerts && NK.alerts.ensure) NK.alerts.ensure(true).catch(function () {});
      if (from === 'gov' || from === 'youth' || from === 'govYouth') app.back();
      else app.switchTab('fav');
    });
    bottom.appendChild(h('div', { class: 'pad-bottom' }));
    bottom.appendChild(done);
    bottom.appendChild(h('div', { class: 'pad-bottom' }));
    bottom.appendChild(reset);
    return root;
  };
  S.situation = S.conditions;
  S.situationReset = S.conditions;

  /* ══════════════ 혜택 변경 내역(changes, 구 benefitalerts) — 제목+부제(마감·기관) ══════════════ */
  function changeSub(it, isSupport) {
    if (!it) return '';
    if (isSupport) return '안내 내용이 바뀌었어요';
    return [data.gov24Deadline(it.raw || {}), (it.raw || {}).org].filter(Boolean).join(' · ') || '안내 내용이 바뀌었어요';
  }
  S.changes = function (ctx) {
    ctx.chrome({ title: '혜택 변경 내역' });
    var root = h('div');
    var info = h('div'); var list = h('div', { class: 'rows' }); var foot = h('div');
    root.appendChild(info); root.appendChild(list); root.appendChild(foot);
    function paint(snap) {
      info.replaceChildren(); list.replaceChildren(); foot.replaceChildren();
      var msg = snap.total
        ? (snap.freshCount ? '새 혜택 ' + snap.freshCount + '건' : '') + (snap.freshCount && snap.changedCount ? '과 ' : '') + (snap.changedCount ? '변경 ' + snap.changedCount + '건' : '') + '이 있어요.'
        : '모두 확인했어요.';
      info.appendChild(h('p', { class: 'note', text: msg }));
      Object.keys(snap.fresh || {}).forEach(function (id) {
        var it = snap.fresh[id].item;
        list.appendChild(h('button', { type: 'button', class: 'row alert-item', on: { click: function () { NK.alerts.acknowledge(id); ctx.navigate('benefit', { cat: 'gov24', id: id }); } } },
          h('span', { class: 'row-ic' }, icon('bell')),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: it.name }), h('span', { class: 'row-sub', text: 'NEW · ' + changeSub(it) })),
          icon('arrow', 'chev')));
      });
      Object.keys(snap.changed || {}).forEach(function (key) {
        var hit = snap.changed[key];
        if (hit.route === 'manualdetail') {
          list.appendChild(h('button', { type: 'button', class: 'row alert-item', on: { click: function () { NK.alerts.acknowledge(key); ctx.navigate('manualdetail', { k: hit.key }); } } },
            h('span', { class: 'row-ic' }, icon('bell')),
            h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: hit.program.name }), h('span', { class: 'row-sub', text: '변경 · ' + changeSub(null, true) })),
            icon('arrow', 'chev')));
        } else if (hit.item) {
          (function (it) {
            list.appendChild(h('button', { type: 'button', class: 'row alert-item', on: { click: function () { NK.alerts.acknowledge(key); ctx.navigate('benefit', { cat: 'gov24', id: key }); } } },
              h('span', { class: 'row-ic' }, icon('bell')),
              h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: it.name }), h('span', { class: 'row-sub', text: '변경 · ' + changeSub(it) })),
              icon('arrow', 'chev')));
          })(hit.item);
        }
      });
      if (snap.total) {
        var ack = mkBtn('모두 읽음', 'btn-primary', function () { NK.alerts.acknowledgeAll().then(function (s) { paint(s); ui.toast('모두 확인했어요'); }); });
        foot.appendChild(h('div', { class: 'pad-bottom' }));
        foot.appendChild(ack);
      }
    }
    paint(NK.alerts.snapshot());
    NK.alerts.ensure(true).then(function (snap) { if (ctx.isCurrent()) paint(snap); });
    return root;
  };
  S.benefitalerts = function (ctx) { return S.changes(ctx); };

  /* ══════════════ 개인 혜택(gov) · 청년(youth) · 전체 청년(govYouth) (D06·D18) ══════════════ */
  function jaCodesOf(b) {
    var set = {};
    String((b && b.ja) || '').split(',').forEach(function (v) { v = v.trim(); if (v) set[v] = 1; });
    return set;
  }
  function hayOf(it) { return [it.name, it.raw.summary, it.raw.target, it.raw.content, it.raw.field].filter(Boolean).join(' '); }
  /* 청년: '청년' 태그와 '1인 가구' 태그가 각각 확인된 경우만 (단순 나이 추정 금지) */
  function youthBoth(it) {
    var hay = hayOf(it), ja = jaCodesOf(it.raw);
    var single = Boolean(ja['0404']) || /1인\s*가구|독거|단독\s*가구/.test(hay);
    var youth = /청년/.test(hay);
    return single && youth;
  }
  function youthAny(it) { return /청년/.test(hayOf(it)); }
  function sortGovItems(items, sort) {
    if (sort === 'name') items.sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
    else if (sort === 'deadline') items.sort(function (a, b) {
      var da = U.dday(a.raw.endDate), db = U.dday(b.raw.endDate);
      if (da === null && db === null) return a.name.localeCompare(b.name, 'ko');
      if (da === null) return 1; if (db === null) return -1;
      if (da !== db) return da - db;
      return a.name.localeCompare(b.name, 'ko');
    });
    else items.sort(function (a, b) { return String(b.raw.modified || '').localeCompare(String(a.raw.modified || '')); });
    return items;
  }
  function govCard(ctx, it) {
    var badge = NK.alerts && NK.alerts.badgeFor ? NK.alerts.badgeFor(it) : '';
    var d = U.dday(it.raw.endDate);
    var entry = NK.favEntry(it);
    var saved = store.isSaved(entry);
    var card = h('div', { class: 'v41-card gov-card' });
    var top = h('div', { class: 'v41-line' });
    if (badge) top.appendChild(h('span', { class: 'pill-tag' + (badge === 'NEW' ? '' : ' warn'), text: badge }));
    else if (d !== null && d >= 0 && d <= 7 && it.raw.status !== 'close') top.appendChild(h('span', { class: 'pill-tag warn', text: 'D-' + d }));
    else top.appendChild(h('span', {}));
    var star = h('button', { type: 'button', class: 'save-icon' + (saved ? ' on' : ''), aria: { label: it.name + (saved ? ' 관심 해제' : ' 관심 저장'), pressed: String(saved) } }, icon('star', null, saved));
    star.addEventListener('click', function () {
      store.toggleFavorite(NK.favEntry(it));
      var on = store.isSaved(NK.favEntry(it));
      star.classList.toggle('on', on);
      star.setAttribute('aria-pressed', String(on));
      star.setAttribute('aria-label', it.name + (on ? ' 관심 해제' : ' 관심 저장'));
      star.replaceChildren(icon('star', null, on));
      ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
    });
    top.appendChild(star);
    card.appendChild(top);
    var rb = h('button', { type: 'button', class: 'row gov-row' },
      h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: it.name }), h('span', { class: 'row-sub', text: [data.gov24Deadline(it.raw), it.raw.field].filter(Boolean).join(' · ') || '' })),
      icon('arrow', 'chev'));
    rb.addEventListener('click', function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); });
    card.appendChild(rb);
    return card;
  }
  function govScreen(ctx, mode) {
    var p = ctx.params || {};
    var q = (p.q || '').trim();
    var sort = p.sort === 'deadline' ? 'deadline' : (p.sort === 'name' ? 'name' : 'latest');
    var match = mode === 'gov' ? (p.match === 'mine' ? 'mine' : (p.match === 'urgent' ? 'urgent' : 'all')) : 'all';
    var route = ctx.route;
    ctx.chrome({ title: mode === 'gov' ? '개인 혜택' : (mode === 'youth' ? '청년 1인 가구' : '전체 청년 사업') });
    var root = h('div');
    var cond = store.readConditions();
    var field = h('input', { type: 'search', placeholder: mode === 'gov' ? '사업명 검색' : '청년 사업명 검색', attrs: { 'aria-label': mode === 'gov' ? '사업명 검색' : '청년 사업명 검색', enterkeyhint: 'search' } });
    field.value = q;
    var searchBtn = mkBtn('검색', 'link-inline', function () { submitSearch(); });
    function buildParams(o) {
      var out = {};
      if (o.q) out.q = o.q;
      if (mode === 'gov') { if (o.match && o.match !== 'all') out.match = o.match; }
      if (o.sort && o.sort !== 'latest') out.sort = o.sort;
      return out;
    }
    function submitSearch() { ctx.replace(route, buildParams({ q: field.value.replace(/\s+/g, ' ').trim(), match: match, sort: sort })); }
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submitSearch(); } });
    root.appendChild(h('div', { class: 'field-row' }, h('div', { class: 'search-field grow' }, icon('search'), field), searchBtn));

    if (mode === 'gov') {
      var chips = h('div', { class: 'chips-wrap', role: 'group', 'aria-label': '대상 선택' });
      [['all', '전체'], ['youth', '청년'], ['mine', '내 조건'], ['urgent', '마감 임박']].forEach(function (o) {
        var active = (o[0] === 'youth') ? false : (o[0] === 'mine' || o[0] === 'urgent' ? match === o[0] : match === 'all');
        var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(active) } });
        b.addEventListener('click', function () {
          if (o[0] === 'youth') { ctx.navigate('youth', q ? { q: q } : {}); return; }
          var next = o[0] === 'all' ? 'all' : (match === o[0] ? 'all' : o[0]);
          ctx.replace('gov', buildParams({ q: q, match: next, sort: sort }));
        });
        chips.appendChild(b);
      });
      root.appendChild(chips);
      root.appendChild(h('div', { class: 'v41-line v41-head' },
        h('h2', { class: 'sec-title', text: '내 조건' }),
        (function () { var b = h('button', { type: 'button', class: 'link-inline', text: '내 조건 수정' }); b.addEventListener('click', function () { ctx.navigate('situation', { from: 'gov' }); }); return b; })()));
      var labels = [];
      if (cond.band) { var bb = store.COND_BANDS.filter(function (x) { return x[0] === cond.band; })[0]; if (bb) labels.push(bb[1]); }
      cond.tags.forEach(function (k) { var t = store.COND_TAGS.filter(function (x) { return x.key === k; })[0]; if (t) labels.push(t.label); });
      var pills = h('div', { class: 'pill-row' });
      labels.forEach(function (l) { pills.appendChild(h('span', { class: 'pill-tag', text: l })); });
      root.appendChild(labels.length ? pills : note('아직 내 조건을 정하지 않았어요. 나이와 상황을 고르면 맞는 혜택을 추려 드려요.'));
    } else if (mode === 'youth') {
      var ychips = h('div', { class: 'chips-wrap', role: 'group', 'aria-label': '청년 화면 구분' });
      [['all', '전체'], ['청년', '청년'], ['mine', '내 조건']].forEach(function (o) {
        var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(o[0] === '청년') } });
        if (o[0] === 'all') b.addEventListener('click', function () { ctx.navigate('gov', q ? { q: q } : {}); });
        else if (o[0] === 'mine') b.addEventListener('click', function () { ctx.replace('gov', { match: 'mine', q: q, sort: sort }); });
        ychips.appendChild(b);
      });
      root.appendChild(ychips);
      root.appendChild(note('청년과 1인 가구 대상 태그가 각각 확인된 사업만 모았어요. 대상 태그로 추린 참고 추천이며 실제 신청 자격은 기관 공고에서 확인해 주세요.'));
      root.appendChild(h('div', { class: 'btn-row' },
        mkBtn('조건 변경', 'btn-outline', function () { ctx.navigate('situation', { from: 'youth' }); }),
        mkBtn('청년 전체', 'btn-outline', function () { ctx.navigate('govYouth', q ? { q: q } : {}); })));
    } else {
      root.appendChild(note('제목·대상·설명에 “청년”이 포함된 전체 사업이에요. 나이와 가구 조건은 사업별 공고에서 확인하세요.'));
      root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'pen', title: '내 조건 수정', onClick: function () { ctx.navigate('situation', { from: 'govYouth' }); } })));
    }

    var sortChips = h('div', { class: 'chips-wrap', role: 'group', 'aria-label': '정렬' });
    [['deadline', '마감 임박순'], ['latest', '최신순'], ['name', '이름순']].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(sort === o[0]) } });
      b.addEventListener('click', function () { ctx.replace(route, buildParams({ q: q, match: match, sort: o[0] })); });
      sortChips.appendChild(b);
    });
    root.appendChild(sortChips);
    if (match === 'match' || match === 'urgent') {
      root.appendChild(note(match === 'urgent' ? '한국 시간 오늘부터 7일 안에 마감하는 혜택이에요. 지난 항목은 뺐어요.' : '내 조건과 공개 자료의 대상 태그를 맞춰 본 참고 추천이에요. 실제 신청 자격은 기관 안내로 확인해 주세요.'));
    }
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'v41-list' });
    root.appendChild(status); root.appendChild(list);
    var needCond = (mode === 'gov' && match === 'mine') && !(cond.band || cond.tags.length);
    return Promise.all([data.scoped('gov24', {}), NK.alerts && NK.alerts.ensure ? NK.alerts.ensure().catch(function () { return null; }) : Promise.resolve(null)]).then(function (arr) {
      if (!ctx.isCurrent()) return root;
      var res = arr[0];
      if (needCond) {
        list.appendChild(hero('tag', '내 조건을 먼저 골라 주세요', '나이와 상황을 고르면 그 조건에 맞는 혜택을 추려 드려요.'));
        list.appendChild(mkBtn('내 조건 선택', 'btn-outline', function () { ctx.navigate('situation', { from: 'gov' }); }));
        return root;
      }
      var qn = U.norm(q);
      var items = res.items.filter(function (it) {
        if (qn && it.search.indexOf(qn) < 0) return false;
        if (mode === 'youth' && !youthBoth(it)) return false;
        if (mode === 'govYouth' && !youthAny(it)) return false;
        if (mode === 'gov' && match === 'match' && NK.alerts && NK.alerts.conditionMatch && !NK.alerts.conditionMatch(it, cond)) return false;
        if (mode === 'gov' && match === 'urgent') {
          var d = U.dday(it.raw.endDate);
          if (!(d !== null && d >= 0 && d <= 7) || it.raw.status === 'close') return false;
        }
        return true;
      });
      sortGovItems(items, sort);
      if (!items.length) {
        var title, desc;
        if (mode === 'youth') { title = '조건에 맞는 청년 1인 가구 사업이 없어요'; desc = '대상 태그가 모두 맞는 사업이 없어요. 전체 청년 사업을 확인해 보세요.'; }
        else if (mode === 'govYouth') { title = '표시할 청년 사업이 없어요'; desc = '검색어를 바꾸거나 지역을 넓혀 보세요.'; }
        else if (match === 'urgent') { title = '마감 임박 혜택이 없어요'; desc = '오늘부터 7일 안에 마감하는 혜택이 없어요. 전체 혜택을 확인해 보세요.'; }
        else { title = q ? '검색 결과가 없어요' : '표시할 혜택이 없어요'; desc = q ? '“' + q + '”와 일치하는 사업이 없어요. 다른 검색어로 찾아보세요.' : '이 조건에 맞는 지원사업이 없어요.'; }
        list.appendChild(hero('tag', title, desc));
        if (mode === 'youth') list.appendChild(mkBtn('청년 전체 보기', 'btn-outline', function () { ctx.navigate('govYouth', q ? { q: q } : {}); }));
        else if (match !== 'all' || q) list.appendChild(mkBtn('전체 보기', 'btn-outline', function () { ctx.replace('gov', {}); }));
        return root;
      }
      status.textContent = store.regionLabel() + ' · ' + items.length + '건' + (res.scope === 'province' && store.district ? ' (' + store.fullName(store.region) + ' 전체 포함)' : '') + (match === 'urgent' ? ' · 오늘~7일 안 마감' : '') + (q ? ' · 검색어 “' + q + '”' : '');
      items.slice(0, 100).forEach(function (it) { list.appendChild(govCard(ctx, it)); });
      if (items.length > 100) list.appendChild(note('최대 100건까지 보여 드려요. 검색어나 조건으로 좁혀 보세요.'));
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '작업을 마치지 못했어요', desc: '자료를 불러오지 못했어요. 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  }
  S.gov = function (ctx) { return govScreen(ctx, 'gov'); };
  S.govMine = function (ctx) { return govScreen(ctx, 'gov'); };
  S.govToday = function (ctx) { return govScreen(ctx, 'gov'); };
  S.youth = function (ctx) { return govScreen(ctx, 'youth'); };
  S.govYouth = function (ctx) { return govScreen(ctx, 'govYouth'); };

  /* ══════════════ 관심 소식(news) 6개 분류 ══════════════ */
  S.news = function (ctx) {
    ctx.chrome({ title: '관심 소식' });
    var filter = ctx.params.t || 'all';
    var root = h('div');
    var chips = h('div', { class: 'chips-wrap', role: 'tablist', 'aria-label': '관심 소식 주제' });
    [['all', '전체'], ['events', '행사'], ['classes', '강좌'], ['support', '지원사업'], ['shops', '착한가격'], ['facilities', '공공시설'], ['parking', '주차장']].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[1], attrs: { role: 'tab', 'aria-selected': String(filter === o[0]) }, aria: { pressed: String(filter === o[0]) } });
      b.addEventListener('click', function () { if (filter !== o[0]) app.replace('news', o[0] === 'all' ? {} : { t: o[0] }); });
      chips.appendChild(b);
    });
    root.appendChild(chips);
    var listBox = h('div', { class: 'home-news' });
    root.appendChild(listBox);
    root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('주제와 순서 설정', 'btn-outline', function () { ctx.navigate('prefs', {}); }, 'settings')));
    var job = filter === 'all' ? data.newsItems() : data.topicNews(filter).then(function (items) {
      return items.map(function (e) { e.topic = filter; e.label = data.topicLabel(filter); return e; });
    });
    return job.then(function (rows) {
      if (!ctx.isCurrent()) return root;
      if (!rows.length) {
        listBox.appendChild(ui.state({ icon: 'bell', title: '표시할 소식이 없어요', desc: filter === 'all' ? '관심 소식 주제를 바꾸거나 지역을 넓혀 보세요.' : data.topicLabel(filter) + ' 주제에 표시할 소식이 없어요. 다른 주제를 골라 보세요.', actions: [{ label: '주제와 순서 설정', primary: true, onClick: function () { ctx.navigate('prefs', {}); } }] }));
        return root;
      }
      rows.forEach(function (entry) { listBox.appendChild(newsRow(entry, ctx)); });
      return root;
    }).catch(function () { return root; });
  };

  /* ══════════════ 에너지바우처(energy / energyMap / energyFilter) (D09) ══════════════ */
  function energyParams(p, over) {
    var o = Object.assign({ q: p.q || '', issuer: p.issuer || '', sort: p.sort || '' }, over || {});
    var out = {};
    if (o.q) out.q = o.q;
    if (o.issuer) out.issuer = o.issuer;
    if (o.sort && o.sort !== 'name') out.sort = o.sort;
    return out;
  }
  function energyView(ctx, isMap) {
    var p = ctx.params || {};
    var q = (p.q || '').trim();
    var issuer = p.issuer || '';
    var sort = p.sort === 'latest' ? 'latest' : (p.sort === 'distance' ? 'distance' : 'name');
    var listRoute = 'energy', mapRoute = 'energyMap';
    ctx.chrome({ title: isMap ? '에너지바우처 지도' : '에너지바우처' });
    var root = h('div');
    root.appendChild(ui.guide('일부 사용처만 수록한 표본이에요. 전체 사용처는 공식 안내에서 확인하세요.'));
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], isMap ? 'map' : 'list', function (key) {
      if (key === 'map') ctx.navigate(mapRoute, energyParams({ q: q, issuer: issuer, sort: sort }));
      else ctx.navigate(listRoute, energyParams({ q: q, issuer: issuer, sort: sort }));
    }, '보기 방식', { track: true }));
    var field = h('input', { type: 'search', placeholder: '사용처 이름 검색', attrs: { 'aria-label': '사용처 이름 검색', enterkeyhint: 'search' } });
    field.value = q;
    function go() { ctx.replace(ctx.route, energyParams({ q: field.value.replace(/\s+/g, ' ').trim(), issuer: issuer, sort: sort })); }
    var searchBtn = mkBtn('검색', 'link-inline', go);
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    root.appendChild(h('div', { class: 'field-row' }, h('div', { class: 'search-field grow' }, icon('search'), field), searchBtn));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: store.regionLabel() + ' 변경', sub: '지역 바꾸기', onClick: function () { ctx.navigate('region', {}); } }),
      ui.row({ icon: 'filter', title: '상세 필터', sub: { name: '이름순', latest: '최신순', distance: '거리순' }[sort], onClick: function () { var ep = energyParams({ q: q, issuer: issuer, sort: sort }); ep.from = ctx.route; ctx.navigate('energyFilter', ep); } })));
    root.appendChild(h('h3', { class: 'sec-title', text: '카드사' }));
    var chipsBox = h('div', { class: 'chips-wrap' });
    root.appendChild(chipsBox);
    var mapHost = h('div'); if (isMap) root.appendChild(mapHost);
    var mapNote = h('div'); if (isMap) root.appendChild(mapNote);
    var list = h('div', { class: isMap ? 'v41-list' : 'rows' });
    var foot = h('div');
    root.appendChild(list); root.appendChild(foot);
    return Promise.all([data.scoped('energy', {}), data.activeCenter().catch(function () { return null; })]).then(function (res2) {
      if (!ctx.isCurrent()) return root;
      var res = res2[0], center = res2[1];
      var tokens = [];
      res.items.forEach(function (it) { String((it.raw && it.raw.category) || '').split(',').forEach(function (t) { t = t.trim(); if (t && tokens.indexOf(t) < 0) tokens.push(t); }); });
      function chip(label, val) {
        var b = h('button', { type: 'button', text: label, attrs: { 'aria-pressed': String(issuer === val) } });
        b.addEventListener('click', function () { ctx.replace(ctx.route, energyParams({ q: q, issuer: val, sort: sort })); });
        return b;
      }
      chipsBox.appendChild(chip('전체', ''));
      tokens.forEach(function (t) { chipsBox.appendChild(chip(t.replace(/카드$/, ''), t)); });
      var qn = U.norm(q), seen = {};
      var items = res.items.filter(function (it) {
        if (seen[it.id]) return false; seen[it.id] = 1;
        if (qn && (it.name || '').toLowerCase().indexOf(qn) < 0 && it.search.indexOf(qn) < 0) return false;
        if (issuer) {
          var toks = String(it.raw.category || '').split(',').map(function (s) { return s.trim(); });
          if (toks.indexOf(issuer) < 0) return false;
        }
        return true;
      });
      var rows = data.withDistance(items, center);
      if (sort === 'latest') rows.sort(function (a, b) { return String(b.item.raw.reference || b.item.raw.checkedDate || '').localeCompare(String(a.item.raw.reference || a.item.raw.checkedDate || '')) || a.item.name.localeCompare(b.item.name, 'ko'); });
      else if (sort === 'distance' && store.place) rows.sort(function (a, b) { return (a.distance === null ? Infinity : a.distance) - (b.distance === null ? Infinity : b.distance) || a.item.name.localeCompare(b.item.name, 'ko'); });
      else rows.sort(function (a, b) { return a.item.name.localeCompare(b.item.name, 'ko'); });
      var meta = res.payload && res.payload.meta ? res.payload.meta : {};
      var ms = data.mapState(items);
      function rowEl(row) {
        var it = row.item;
        var toks = String(it.raw.category || '').split(',').map(function (s) { return s.trim(); }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
        var sub = [it.address, toks.join(' · ')].filter(Boolean).join('　');
        var base = ui.row({ icon: 'pin', title: it.name, sub: sub, onClick: function () { ctx.navigate('energydetail', { cat: 'energy', id: it.id }); } });
        /* v6.3: 에너지바우처 공식 사용처 포털은 지역 직링크가 없어 시설명·주소 복사 버튼을 붙인다 */
        if (NK.v63) return NK.v63.copyCard(base, it.name, it.address || '');
        return base;
      }
      if (!items.length) {
        list.appendChild(hero('pin', '표시할 가맹점이 없어요', store.regionLabel() + '에 수록된 ' + (issuer || '에너지바우처') + ' 가맹점 표본이 없어요. 공식 사용처에서 확인해 보세요.'));
        list.appendChild(mkBtn('전체 카드사', 'btn-outline', function () { ctx.replace(ctx.route, energyParams({ q: q, issuer: '', sort: sort })); }));
      } else if (isMap) {
        var withCoords = rows.filter(function (r) { return U.validCoords(r.item.lat, r.item.lng); });
        if (!withCoords.length) {
          mapNote.appendChild(ui.state({ icon: 'pin', title: '주소로 확인해 주세요', desc: '위치 좌표가 없어 지도 대신 목록으로 보여드려요.' }));
          rows.slice(0, 60).forEach(function (r) { list.appendChild(rowEl(r)); });
        } else {
          var hasOrigin = Boolean(store.place && center);
          var eCenter = hasOrigin ? center : [Number(withCoords[0].item.lat), Number(withCoords[0].item.lng)];
          var handle = ui.mapView(mapHost, {
            center: eCenter, zoom: hasOrigin ? 12 : 11,
            items: withCoords.map(function (r) { return r.item; }).slice(0, 80),
            onPick: function (it) { ctx.navigate('energydetail', { cat: 'energy', id: it.id }); },
            onFail: function () {
              mapHost.replaceChildren(h('div', { class: 'map-canvas' }, h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 목록 보기는 계속 사용할 수 있어요.' }))));
              mapNote.appendChild(ui.row({ icon: 'warning', title: '지도 로딩 실패', sub: '지도 재시도 · 목록으로 보기', onClick: function () { ctx.navigate('mapfail', {}); } }));
            }
          });
          ctx.map(handle);
          if (ms.state === 'partial') {
            mapNote.appendChild(note('검색 결과 ' + ms.total + '곳 중 위치를 확인한 ' + ms.withCoords + '곳만 표시해요.'));
            mapNote.appendChild(mkBtn('전체 목록 보기', 'btn-outline', function () { ctx.navigate('energy', energyParams({ q: q, issuer: issuer, sort: sort })); }));
          }
          rows.slice(0, 60).forEach(function (r) { list.appendChild(rowEl(r)); });
        }
        if (rows.length > 60) list.appendChild(note('목록에는 60곳까지 보여 드려요.'));
      } else {
        rows.slice(0, 100).forEach(function (r) { list.appendChild(rowEl(r)); });
        if (rows.length > 100) {
          list.appendChild(ui.row({ icon: 'info', title: '최대 100곳 안내', sub: '검색 결과 ' + rows.length + '곳 중 100곳 표시', onClick: function () { ctx.navigate('limits', {}); } }));
        }
      }
      if (issuer && sort === 'distance' && !store.place) { /* 거리순은 위치 허용 시에만 */ }
      foot.appendChild(h('p', { class: 'note', text: '표본 수록 · 전체 ' + (meta.total ? Number(meta.total).toLocaleString('ko-KR') + '곳 중 표본 ' + res.items.length + '곳' : '일부') + ' · 기준일 ' + (meta.checkedDate || '확인 필요') }));
      var energyPortal = NK.v63 && NK.v63.portal('energy');
      if (energyPortal) foot.appendChild(NK.v63.portalBlock(ctx, energyPortal));
      else foot.appendChild(mkBtn('공식 신청·조회 포털 ↗', 'btn-outline official-btn', function () { ctx.navigate('external', { url: 'https://www.energyv.or.kr/use/prvd_agen_list.do', label: '에너지바우처 전체 사용처' }); }));
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  }
  S.energy = function (ctx) { return energyView(ctx, false); };
  S.energyMap = function (ctx) { return energyView(ctx, true); };
  S.energyFilter = function (ctx) {
    var p = ctx.params || {};
    var from = p.from === 'energyMap' ? 'energyMap' : (p.from || 'energy');
    var q = p.q || '', issuer = p.issuer || '';
    var cur = p.sort === 'latest' ? 'latest' : (p.sort === 'distance' ? 'distance' : 'name');
    ctx.chrome({ title: '사용처 필터' });
    var root = h('div');
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel() + ' 변경', sub: '지역 변경', onClick: function () { ctx.navigate('region', {}); } }));
    root.appendChild(ui.guide('에너지바우처 표본 자료에는 무료·운영 중 기준 정보가 없어 그 필터는 제공하지 않아요. 정렬만 고를 수 있어요.'));
    var list = h('div', { class: 'rows' });
    root.appendChild(list);
    function paint() {
      list.replaceChildren();
      [['name', '이름순', '가나다순'], ['latest', '최신순', '자료 기준일이 최근인 순'], ['distance', '거리순', store.place ? '현위치에서 가까운 순' : '내 위치를 켜야 실제 거리로 정렬해요']].forEach(function (o) {
        list.appendChild(ui.checkRow({ icon: 'sort', title: o[1], sub: o[2], checked: cur === o[0], role: 'radio', onClick: function () {
          if (o[0] === 'distance' && !store.place) { ui.toast('내 위치를 켜야 실제 거리로 정렬할 수 있어요'); return; }
          cur = o[0]; paint();
        } }));
      });
    }
    paint();
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(h('div', { class: 'btn-row' },
      mkBtn('초기화', 'btn-outline', function () { cur = 'name'; paint(); }),
      mkBtn('적용', 'btn-primary', function () { app.replace(from, energyParams({ q: q, issuer: issuer, sort: cur })); })));
    return root;
  };

  /* ══════════════ 착한가격 업소 (shops / shopsMap, D04) ══════════════ */
  function shopParams(st, over) {
    var o = Object.assign({ q: st.q || '', budget: st.budget || 0, sort: st.sort || 'base' }, over || {});
    var out = {};
    if (o.q) out.q = o.q;
    if (o.budget) out.budget = String(o.budget);
    if (o.sort && o.sort !== 'base') out.sort = o.sort;
    return out;
  }
  function shopState(ctx) {
    var p = ctx.params || {};
    var budget = Number(p.budget || 0); if (!isFinite(budget) || budget < 0) budget = 0;
    var sort = p.sort === 'price' || p.sort === 'name' || p.sort === 'latest' ? p.sort : 'base';
    return { q: (p.q || '').trim(), budget: budget, sort: sort };
  }
  /* V6.0: 결제수단이 실제로 확인된 업소에만 배지를 보여 준다 (확인 안 된 100% 도배 배지 제거) */
  function payPillText(payments) {
    if (payments && payments.labels && payments.labels.length) return payments.labels.slice(0, 2).join(' · ');
    return '';
  }
  function payPill(payments) {
    var t = payPillText(payments);
    return t ? h('span', { class: 'pay-pill', text: t }) : null;
  }
  function pairOfRow(row) {
    if (!row || !row.menu) return null;
    return { shopId: String(row.item.id), menuId: row.menu.menuId, menuLabel: row.menu.name, unit: row.menu.unit || null, price: row.menu.price, asOf: row.asOf || '' };
  }
  function confirmReplaceSheet(row, pair) {
    ui.openSheet({
      title: '다른 메뉴로 바꿀까요?',
      build: function (body) {
        body.appendChild(note(row.item.name + '은(는) 이미 비교에 담겨 있어요. 이 메뉴로 바꾸면 기존에 담은 메뉴는 빠져요.'));
        body.appendChild(h('div', { class: 'info-box' }, h('strong', { text: pair.menuLabel }), h('div', { class: 'sub', text: pair.price === null ? '가격 확인 필요' : U.won(pair.price) + (pair.unit ? ' · ' + pair.unit : '') })));
        body.appendChild(h('div', { class: 'pad-bottom' }));
        body.appendChild(mkBtn('교체하기', 'btn-primary', function () {
          store.removeCompareShop(pair.shopId);
          var r = store.addComparePair(pair);
          app.closeSheetSilent();
          if (r.ok) { ui.toast('비교 메뉴를 바꿨어요 (' + store.readComparePairs().length + '/2)'); app.refresh(); }
        }));
        body.appendChild(h('div', { class: 'pad-bottom' }));
        body.appendChild(mkBtn('취소', 'btn-outline', function () { app.closeSheet(); }));
      }
    });
    ui._sheetName = 'compareReplace';
  }
  function chooseMenuSheet(row) {
    ui.openSheet({
      title: '비교할 메뉴 선택',
      build: function (body) {
        body.appendChild(note(row.item.name + '의 메뉴 중 비교할 메뉴를 골라 주세요.'));
        row.menus.forEach(function (m) {
          body.appendChild(ui.row({ icon: 'list', title: m.name, sub: (m.price === null ? '가격 확인 필요' : U.won(m.price)) + (m.unit ? ' · ' + m.unit : ''), onClick: function () { app.closeSheetSilent(); addRowToCompare(Object.assign({}, row, { menu: m })); } }));
        });
        body.appendChild(h('div', { class: 'pad-bottom' }));
        body.appendChild(mkBtn('닫기', 'btn-outline', function () { app.closeSheet(); }));
      }
    });
    ui._sheetName = 'menuPick';
  }
  function addRowToCompare(row) {
    if (!row.menu || row.menu.price === null) { ui.toast('가격을 확인할 수 없는 메뉴는 비교할 수 없어요'); return; }
    var pair = pairOfRow(row);
    var list = store.readComparePairs();
    var existing = list.filter(function (p) { return p.shopId === pair.shopId; })[0];
    if (existing) {
      if (existing.menuId === pair.menuId) { ui.toast('이미 비교에 담은 업소예요'); return; }
      confirmReplaceSheet(row, pair); return;
    }
    var res = store.addComparePair(pair);
    if (!res.ok) { ui.toast('비교는 두 곳까지 담을 수 있어요. 기존 한 곳을 먼저 해제해 주세요'); return; }
    ui.toast('비교에 담았어요 (' + store.readComparePairs().length + '/2)');
    app.refresh();
  }
  function shopResultCard(ctx, row, payments) {
    var item = row.item, menu = row.menu;
    var saved = store.isShopSaved(item.id);
    var pairs = store.readComparePairs();
    var mine = pairs.filter(function (p) { return p.shopId === String(item.id); })[0];
    var card = h('div', { class: 'v41-card shop-card' });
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
    if (menu) {
      card.appendChild(h('p', { class: 'v41-sub shop-match-price' },
        h('strong', { text: (menu.name || '메뉴') + ' · ' + (menu.price === null ? '가격 확인 필요' : U.won(menu.price)) }),
        menu.unit ? h('span', { text: ' · ' + menu.unit }) : null,
        menu.price === null && menu.rawPrice ? h('span', { text: ' (' + menu.rawPrice + ')' }) : null));
    } else {
      card.appendChild(h('p', { class: 'v41-sub shop-match-price' }, h('strong', { text: '가격 확인 필요' }), ' · 등록된 메뉴 정보 없음'));
    }
    var pillPay = payPill(payments); if (pillPay) card.appendChild(h('div', { class: 'v41-pill-line' }, pillPay));
    card.appendChild(h('p', { class: 'v41-sub', text: item.address || '' }));
    var acts = h('div', { class: 'btn-row shop-actions' });
    var det = mkBtn('상세 보기', 'btn-outline', function () { ctx.navigate('shopdetail', { cat: 'shops', id: item.id }); });
    acts.appendChild(det);
    var cmp;
    if (mine) {
      cmp = mkBtn('비교 해제', 'btn-primary', function () {
        store.removeCompareShop(item.id);
        ui.toast('비교에서 뺐어요 (' + store.readComparePairs().length + '/2)');
        app.refresh();
      });
    } else {
      cmp = mkBtn('비교 담기', 'btn-outline', function () {
        if (!row.menu || row.menu.price === null) { ui.toast('가격을 확인할 수 없는 메뉴는 비교할 수 없어요'); return; }
        if (row.match === 'menu' || row.menus.length <= 1) addRowToCompare(row);
        else chooseMenuSheet(row);
      });
    }
    acts.appendChild(cmp);
    card.appendChild(acts);
    return card;
  }
  function compareBar() {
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
  function shopsView(ctx, isMap) {
    var st = shopState(ctx);
    var route = isMap ? 'shopsMap' : 'shops';
    ctx.chrome({ title: isMap ? '착한가격 지도' : '착한가격 업소' });
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], isMap ? 'map' : 'list', function (key) {
      if (key === 'map' && !isMap) ctx.navigate('shopsMap', shopParams(st));
      else if (key === 'list' && isMap) ctx.navigate('shops', shopParams(st));
    }, '보기 방식', { track: true }));
    var field = h('input', { type: 'search', placeholder: '업소·메뉴 검색 (예: 김치찌개)', attrs: { 'aria-label': '업소·메뉴 검색', enterkeyhint: 'search' } });
    field.value = st.q;
    function go() { ctx.replace(route, shopParams(st, { q: field.value.replace(/\s+/g, ' ').trim() })); }
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    root.appendChild(h('div', { class: 'field-row' }, h('div', { class: 'search-field grow' }, icon('search'), field), mkBtn('검색', 'link-inline', go)));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: store.regionLabel() + ' 변경', sub: '지역 바꾸기', onClick: function () { ctx.navigate('region', {}); } }),
      ui.row({ icon: 'filter', title: '필터 · 정렬', sub: { base: (store.place ? '거리순' : '기본순'), price: '가격순', name: '이름순', latest: '최신순' }[st.sort], onClick: function () { ctx.navigate('filtersShop', Object.assign({ from: route }, shopParams(st))); } })));
    root.appendChild(h('div', { class: 'label-line' }, h('span', { class: 'label-text', text: '검색한 메뉴 기준 예산' })));
    var budgetWrap = h('div', { class: 'chips-wrap shop-chips' });
    [['전체', 0], ['5천원', 5000], ['1만원', 10000], ['1.5만원', 15000], ['2만원', 20000]].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[0], attrs: { 'aria-pressed': String(st.budget === o[1]) } });
      b.addEventListener('click', function () { ctx.replace(route, shopParams(st, { budget: o[1] })); });
      budgetWrap.appendChild(b);
    });
    root.appendChild(budgetWrap);
    var sortWrap = h('div', { class: 'chips-wrap shop-chips' });
    var gpsSort = Boolean(store.place);
    [['base', gpsSort ? '거리순' : '기본순'], ['price', '가격순']].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(st.sort === o[0]) } });
      b.addEventListener('click', function () { ctx.replace(route, shopParams(st, { sort: o[0] })); });
      sortWrap.appendChild(b);
    });
    root.appendChild(sortWrap);
    var mapHost = h('div'); if (isMap) root.appendChild(mapHost);
    var mapNote = h('div'); if (isMap) root.appendChild(mapNote);
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'v41-list' });
    root.appendChild(status); root.appendChild(list);
    var barHost = h('div');
    root.appendChild(barHost);
    return Promise.all([data.activeCenter().catch(function () { return null; }), data.primePayments()]).then(function (pre) {
      var c0 = pre[0];
      return data.searchShops(st.q, { budget: st.budget, sort: st.sort, center: c0, hasGps: gpsSort }).then(function (r) { return [r, c0]; });
    }).then(function (arr) {
      if (!ctx.isCurrent()) return root;
      var res = arr[0];
      var rows = res.rows;
      var center = arr[1];
      var bar = compareBar(); if (bar) barHost.appendChild(bar);
      var total = res.total;
      if (!rows.length) {
        list.appendChild(hero('search', '조건에 맞는 업소가 없어요', st.budget > 0 ? U.won(st.budget) + ' 이하인 검색 메뉴가 있는 업소가 없어요. 예산을 늘리거나 검색어를 바꿔 보세요.' : (st.q ? '“' + st.q + '”와 일치하는 업소·메뉴가 없어요.' : '이 지역에 등록된 업소가 없어요.')));
        list.appendChild(mkBtn('검색·예산 초기화', 'btn-outline', function () { ctx.replace(route, {}); }));
        return root;
      }
      if (isMap) {
        var ms = data.mapState(rows.map(function (r) { return r.item; }));
        var coords = rows.filter(function (r) { return U.validCoords(r.item.lat, r.item.lng); });
        if (ms.state === 'none') {
          mapHost.appendChild(ui.state({ icon: 'pin', title: '주소로 확인해 주세요', desc: '위치 좌표가 없어 지도 대신 목록을 보여드려요.' }));
          rows.slice(0, 60).forEach(function (row) { list.appendChild(shopResultCard(ctx, row, data.shopPaymentsNow(row.item))); });
        } else {
          var handle = ui.mapView(mapHost, {
            center: center || [Number(coords[0].item.lat), Number(coords[0].item.lng)], zoom: center ? 13 : 7,
            items: coords.map(function (r) { return r.item; }).slice(0, 80),
            onPick: function (it) { ctx.navigate('shopdetail', { cat: 'shops', id: it.id }); },
            onFail: function () {
              mapHost.replaceChildren(h('div', { class: 'map-canvas' }, h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 목록 보기는 계속 사용할 수 있어요.' }))));
              mapNote.appendChild(ui.row({ icon: 'warning', title: '지도 로딩 실패', sub: '지도 재시도 · 목록으로 보기', onClick: function () { ctx.navigate('mapfail', {}); } }));
            }
          });
          ctx.map(handle);
          if (ms.state === 'partial') {
            mapNote.appendChild(note('검색 결과 ' + ms.total + '곳 중 위치를 확인한 ' + ms.withCoords + '곳만 표시해요.'));
            mapNote.appendChild(mkBtn('전체 목록 보기', 'btn-outline', function () { ctx.navigate('shops', shopParams(st)); }));
          }
          rows.slice(0, 60).forEach(function (row) { list.appendChild(shopResultCard(ctx, row, data.shopPaymentsNow(row.item))); });
        }
        status.textContent = '검색 ' + total + '곳' + (total > 60 ? ' 중 60곳 표시' : '') + (st.q ? ' · “' + st.q + '” 검색 메뉴 기준' : '');
        if (total > 60) list.appendChild(note('최대 60곳까지 표시해요. 검색어나 예산으로 좁혀 보세요.'));
      } else {
        rows.slice(0, 60).forEach(function (row) { list.appendChild(shopResultCard(ctx, row, data.shopPaymentsNow(row.item))); });
        status.textContent = '검색 ' + total + '곳' + (total > 60 ? ' 중 60곳 표시' : '') + (st.q ? ' · “' + st.q + '” 검색 메뉴 기준' : '') + (st.budget > 0 ? ' · 예산 ' + U.won(st.budget) + ' 이하' : '');
        if (total > 60) list.appendChild(ui.row({ icon: 'info', title: '최대 60곳 안내', sub: '검색 결과 ' + total + '곳 중 60곳 표시', onClick: function () { ctx.navigate('limits', {}); } }));
      }
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  }
  S.shops = function (ctx) { return shopsView(ctx, false); };
  S.shopsMap = function (ctx) { return shopsView(ctx, true); };
  S.shopPins = S.shopsMap;
  S.filtersShop = function (ctx) {
    var p = ctx.params || {};
    var from = p.from === 'shopsMap' ? 'shopsMap' : 'shops';
    var q = p.q || '', budget = p.budget || '';
    var cur = (p.sort === 'price' || p.sort === 'name' || p.sort === 'latest') ? p.sort : 'base';
    ctx.chrome({ title: '업소 상세 필터' });
    var root = h('div');
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel() + ' 변경', sub: '지역 변경', onClick: function () { ctx.navigate('region', {}); } }));
    root.appendChild(ui.guide('정렬을 고르세요. 무료·운영 중 필터는 착한가격 자료에 기준 정보가 없어 제공하지 않아요.'));
    var list = h('div', { class: 'rows' });
    root.appendChild(list);
    function paint() {
      list.replaceChildren();
      [['base', store.place ? '거리순' : '기본순', '거리 정보가 있으면 거리순, 없으면 이름순'], ['price', '가격순', '검색한 메뉴 가격이 낮은 순'], ['name', '이름순', '업소 이름 가나다순'], ['latest', '최신순', '자료 기준일이 최근인 순']].forEach(function (o) {
        list.appendChild(ui.checkRow({ icon: 'sort', title: o[1], sub: o[2], checked: cur === o[0], role: 'radio', onClick: function () { cur = o[0]; paint(); } }));
      });
    }
    paint();
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(h('div', { class: 'btn-row' },
      mkBtn('초기화', 'btn-outline', function () { cur = 'base'; paint(); }),
      mkBtn('적용', 'btn-primary', function () { app.replace(from, shopParams({ q: q, budget: Number(budget || 0), sort: cur })); })));
    return root;
  };
  S.limits = function (ctx) {
    ctx.chrome({ title: '표시 한도 안내' });
    var root = h('div');
    root.appendChild(ui.state({ icon: 'info', title: '한 번에 보여 드리는 수', desc: '이용처 50곳, 착한가격 업소 60곳, 개인 혜택·에너지바우처 100곳까지 보여 드려요. 검색어나 필터로 좁히면 더 정확하게 찾을 수 있어요.' }));
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'search', title: '장소나 시설 검색', onClick: function () { ctx.navigate('search', {}); } })));
    return root;
  };

  /* ══════════════ 비교 시트 (compare, D17) ══════════════ */
  SHEETS.compare = function (params, api) {
    var pairs = store.readComparePairs();
    data.places('shops', {}).then(function (res) {
      var items = res.items;
      data.primePayments().then(function () {
        var cols = pairs.map(function (pair) {
          var item = items.filter(function (it) { return String(it.id) === pair.shopId; })[0] || null;
          var legacy = /^legacy:/.test(pair.menuId);
          var menu = item ? (legacy ? data.shopLowestMenu(item) : data.shopMenuById(item, pair.menuId)) : null;
          return { pair: pair, item: item, menu: menu, legacy: legacy };
        }).filter(function (c) { return c.item; });
        var same = cols.length === 2 && !cols[0].legacy && !cols[1].legacy && cols[0].menu && cols[1].menu &&
          data.normText(cols[0].menu.name) === data.normText(cols[1].menu.name) && (cols[0].menu.unit || '') === (cols[1].menu.unit || '');
        ui.openSheet({
          title: '선택한 업소 비교',
          build: function (body) {
            if (cols.length < 2) {
              body.appendChild(note('비교할 업소가 두 곳이 아니에요. 목록에서 두 곳을 담아 주세요.'));
            } else if (same) {
              body.appendChild(note('같은 메뉴(' + cols[0].menu.name + ') 기준으로 가격을 비교해요.' + (cols[0].menu.unit ? ' 단위: ' + cols[0].menu.unit : ' 단위 미상')));
            } else {
              body.appendChild(note('서로 다른 메뉴예요. 메뉴 이름과 단위가 다르면 최저가로 단정하지 않아요. 각 열의 메뉴·단위·결제 확인 상태를 함께 봐 주세요.'));
            }
            var wrap = h('div', { class: 'compare-cols' });
            cols.forEach(function (c) {
              var it = c.item, menu = c.menu;
              var pay = data.shopPaymentsNow(it);
              var price = menu ? menu.price : c.pair.price;
              var label = c.legacy ? (c.pair.menuLabel || '대표 메뉴') : (c.pair.menuLabel || (menu && menu.name) || '메뉴');
              var card = h('div', { class: 'compare-card' });
              card.appendChild(h('button', { type: 'button', class: 'compare-name', text: it.name, on: { click: function () { api.close(); app.push('shopdetail', { cat: 'shops', id: it.id }); } } }));
              card.appendChild(h('div', { class: 'compare-price' },
                h('span', { class: 'cp-name', text: label }),
                h('span', { class: 'cp-sep', text: '·' }),
                h('span', { class: 'cp-val', text: (price === null || price === undefined) ? '가격 확인 필요' : U.won(price) })));
              card.appendChild(h('p', { class: 'compare-addr', text: '단위: ' + (menu && menu.unit ? menu.unit : '단위 미상') }));
              var pillCmp = payPill(pay); if (pillCmp) card.appendChild(pillCmp);
              card.appendChild(h('p', { class: 'compare-addr', text: it.address || '주소 정보 없음' }));
              if (U.validCoords(it.lat, it.lng)) {
                var b1 = mkBtn('지도 보기', 'btn-outline', function () { api.close(); app.push('shopsMap', { q: it.name }); });
                card.appendChild(b1);
              } else if (it.address) {
                var ba = mkBtn('주소 검색', 'btn-outline', function () { api.close(); app.push('addressSearch', { name: it.name, address: it.address }); });
                card.appendChild(ba);
              }
              var b2 = mkBtn('상세 보기', 'btn-outline', function () { api.close(); app.push('shopdetail', { cat: 'shops', id: it.id }); });
              card.appendChild(b2);
              wrap.appendChild(card);
            });
            body.appendChild(wrap);
            body.appendChild(ui.guide('결제 가능 여부는 방문 전에 매장에 확인하세요.'));
            body.appendChild(h('div', { class: 'pad-bottom' }));
            body.appendChild(h('div', { class: 'btn-row' },
              mkBtn('비교 비우기', 'btn-outline', function () { store.clearComparePairs(); api.commit(function () { app.refresh(); ui.toast('비교를 비웠어요'); }); }),
              mkBtn('다시 선택', 'btn-outline', function () { api.close(); app.push('shops', {}); })));
            body.appendChild(h('div', { class: 'btn-row single' }, mkBtn('닫기', 'btn-outline', function () { api.close(); })));
          }
        });
        ui._sheetName = 'compare';
      });
    }).catch(function () { ui.toast('비교할 업소를 불러오지 못했어요'); api.close(); });
  };

  /* ══════════════ 착한가격 상세 (shopdetail) ══════════════ */
  function paymentGuideTarget(pay) {
    if (pay.unconfirmed.length) { var u = pay.unconfirmed[0]; return { url: u.url, label: u.name + ' 공식 사용처' }; }
    return { url: 'https://www.onnuri.gift/place/place-search', label: '온누리상품권 공식 사용처' };
  }
  function openPaymentGuide(ctx, item, pay) {
    if (pay.unconfirmed.length > 1) {
      ui.openSheet({
        title: '공식 사용처 확인',
        build: function (body) {
          body.appendChild(note('결제수단별 공식 사용처 안내에서 이 매장을 검색해 확인하세요.'));
          pay.unconfirmed.forEach(function (u) { body.appendChild(ui.row({ icon: 'list', title: u.name + ' 공식 사용처 확인', onClick: function () { app.closeSheet(); ctx.navigate('external', { url: u.url, label: u.name + ' 공식 사용처' }); } })); });
          body.appendChild(h('div', { class: 'pad-bottom' }));
          body.appendChild(mkBtn('닫기', 'btn-outline', function () { app.closeSheet(); }));
        }
      });
      ui._sheetName = 'payguide';
    } else {
      var t = paymentGuideTarget(pay);
      ctx.navigate('external', { url: t.url, label: t.label });
    }
  }
  S.shopdetail = function (ctx) {
    var id = (ctx.params || {}).id || '';
    if (!id) return ui.state({ icon: 'pin', title: '자료를 찾을 수 없어요', desc: '목록에서 업소를 골라 주세요.', actions: [{ label: '착한가격 업소', primary: true, onClick: function () { ctx.replace('shops', {}); } }] });
    return data.findItem('shops', id).then(function (item) {
      if (!item) return ui.state({ icon: 'pin', title: '자료를 찾을 수 없어요', desc: '주소가 바뀌었거나 자료에서 빠진 항목이에요.', actions: [{ label: '홈으로', primary: true, onClick: function () { goHome(ctx); } }] });
      ctx.chrome({ title: '착한가격 상세' });
      var root = h('div');
      return data.shopPayments(item).then(function (pay) {
        var menus = data.shopMenus(item);
        var low = data.shopLowestMenu(item);
        var saved = store.isShopSaved(item.id);
        var hasCoords = U.validCoords(item.lat, item.lng);
        var hasAddr = Boolean(item.address);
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
        var pillCard = payPill(pay); if (pillCard) card.appendChild(h('div', { class: 'v41-pill-line' }, pillCard));
        card.appendChild(h('p', { class: 'v41-sub', text: [(low ? (low.name || '') + ' · ' + (low.price === null ? '가격 확인 필요' : U.won(low.price)) : '가격 정보 없음'), item.address].filter(Boolean).join('　') }));
        if (!hasAddr) card.appendChild(note('주소 정보가 없어 지도·길찾기·주소 복사를 제공하지 않아요.'));
        root.appendChild(card);
        var cmpId = String(item.id);
        var inC = store.readComparePairs().some(function (x) { return x.shopId === cmpId; });
        /* 위치: 검증 좌표 → 지도·길찾기 / 주소만 → 외부 지도 검색·복사 / 둘 다 없음 → 숨김 */
        var locRow = h('div', { class: 'btn-row' });
        if (hasCoords) {
          locRow.appendChild(mkBtn('지도 보기', 'btn-outline', function () { ctx.navigate('shopsMap', { q: item.name }); }));
          locRow.appendChild(mkBtn('길찾기', 'btn-outline', function () { ctx.navigate('directions', { cat: 'shops', id: item.id }); }));
        } else if (hasAddr) {
          locRow.appendChild(mkBtn('주소 검색', 'btn-outline', function () { ctx.navigate('addressSearch', { name: item.name, address: item.address }); }));
          locRow.appendChild(mkBtn('주소 복사', 'btn-outline', function () { copyText(item.address, '주소를 복사했어요'); }));
        } else {
          locRow = null;
        }
        if (locRow) root.appendChild(locRow);
        if (hasAddr && hasCoords) root.appendChild(h('div', { class: 'btn-row' },
          mkBtn('주소 검색', 'btn-outline', function () { ctx.navigate('addressSearch', { name: item.name, address: item.address }); }),
          mkBtn('주소 복사', 'btn-outline', function () { copyText(item.address, '주소를 복사했어요'); })));
        var cmp = mkBtn(inC ? '비교 해제' : '비교 담기', inC ? 'btn-primary' : 'btn-outline', function () {
          if (inC) {
            store.removeCompareShop(item.id);
            ui.toast('비교에서 뺐어요 (' + store.readComparePairs().length + '/2)');
            app.refresh(); return;
          }
          if (!low) { ui.toast('등록된 메뉴가 없어 비교할 수 없어요'); return; }
          if (low.price === null) { ui.toast('가격을 확인할 수 없는 메뉴는 비교할 수 없어요'); return; }
          addRowToCompare({ item: item, menu: low, menus: menus, match: 'none', asOf: '' });
        });
        var share = mkBtn('공유', 'btn-outline', function () { app.openSheet('share', { cat: 'shops', id: item.id }); });
        root.appendChild(h('div', { class: 'btn-row' }, cmp, share));
        if (menus.length > 1) root.appendChild(ui.row({ icon: 'list', title: '메뉴를 골라 비교', sub: '메뉴마다 가격이 달라요. 비교할 메뉴를 직접 고르기', onClick: function () { ctx.navigate('shops', { q: item.name }); } }));
        root.appendChild(h('h3', { class: 'sec-title', text: '업소 정보' }));
        var dl = h('dl', { class: 'kv' });
        [['업종', item.raw.category], ['지역', [item.raw.region, item.raw.district].filter(Boolean).join(' ')], ['주소', item.address || '주소 정보 없음'], ['메뉴 수', menus.length ? menus.length + '개' : '등록된 메뉴 정보 없음']].forEach(function (r) {
          if (!r[1]) return;
          dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { text: String(r[1]) }));
        });
        root.appendChild(h('div', { class: 'detail-section' }, dl));
        root.appendChild(h('h3', { class: 'sec-title', text: '메뉴·가격 (' + menus.length + '개)' }));
        if (menus.length) {
          var ul = h('ul', { class: 'bullets' });
          menus.forEach(function (m) { ul.appendChild(h('li', {}, h('span', { text: m.name }), h('span', { text: (m.price === null ? '가격 확인 필요' : U.won(m.price)) + (m.unit ? ' · ' + m.unit : '') + (m.price === null && m.rawPrice ? ' (' + m.rawPrice + ')' : '') }))); });
          root.appendChild(ul);
          root.appendChild(note('방문 전 가격과 영업 여부를 확인해 주세요. 가격이 확인되지 않은 메뉴는 무료로 보지 않아요.'));
        } else root.appendChild(note('등록된 메뉴 정보가 없어요.'));
        root.appendChild(h('h3', { class: 'sec-title', text: '결제수단' }));
        var pillDetail = payPill(pay); if (pillDetail) root.appendChild(h('div', { class: 'v41-pill-line' }, pillDetail));
        root.appendChild(note('상품권에 따라 사용 범위가 달라요.'));
        root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'list', title: '공식 사용처 확인', sub: '결제수단별 공식 사용처에서 검색해 확인', onClick: function () { openPaymentGuide(ctx, item, pay); } })));
        root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'list', title: '원문 보기', sub: '행정안전부 착한가격업소 현황', onClick: function () { ctx.navigate('external', { url: 'https://www.data.go.kr/data/3045247/fileData.do', label: item.name + ' 원문' }); } })));
        root.appendChild(h('p', { class: 'source-line', text: '자료 출처: 행정안전부·지방자치단체 착한가격업소 공개자료' + (item.raw.reference ? ' · 기준일 ' + item.raw.reference : '') + ' · 방문 전 현재 가격과 영업 여부를 확인하세요.' }));
        return root;
      });
    });
  };

  /* 외부 지도 검색 (addressSearch) — 좌표 없이 주소만 있는 경우 */
  S.addressSearch = function (ctx) {
    var p = ctx.params || {};
    var name = p.name || '', address = p.address || '';
    ctx.chrome({ title: '외부 지도 검색' });
    var root = h('div');
    root.appendChild(hero('pin', '좌표가 없어 외부 지도에서 검색해요', '검증된 좌표가 없어 앱 지도에는 표시할 수 없어요. 주소로 외부 지도를 열어 확인해 주세요.'));
    root.appendChild(h('div', { class: 'info-box' }, h('strong', { text: name || '장소' }), h('div', { class: 'sub', text: address || '주소 정보 없음' })));
    root.appendChild(h('div', { class: 'pad-bottom' }));
    if (address) {
      var q = encodeURIComponent([name, address].filter(Boolean).join(' '));
      root.appendChild(mkBtn('외부 지도 열기 (카카오맵)', 'btn-primary', function () { ctx.navigate('external', { url: 'https://map.kakao.com/link/search/' + q, label: '카카오맵 검색 · ' + (name || address) }); }));
      root.appendChild(h('div', { class: 'pad-bottom' }));
      root.appendChild(mkBtn('주소 복사', 'btn-outline', function () { copyText(address, '주소를 복사했어요'); }));
      root.appendChild(h('div', { class: 'pad-bottom' }));
    }
    root.appendChild(mkBtn('돌아가기', 'btn-outline', function () { ctx.back(); }));
    return root;
  };

  /* ══════════════ 이용처 3분할 (care / culture / sports ↔ *Map, D02·D13) ══════════════ */
  var DIR = {
    childcare: { list: 'care', map: 'careMap', detail: 'place', label: '아이돌봄 제공기관', short: '아이돌봄' },
    culture: { list: 'culture', map: 'cultureMap', detail: 'cultureDetail', label: '문화누리카드 이용처', short: '문화누리' },
    sports: { list: 'sports', map: 'sportsMap', detail: 'sportsDetail', label: '스포츠강좌 시설', short: '스포츠강좌' }
  };
  function useLabel(k) { return (DIR[k] || DIR.childcare).label; }
  function officialLinkFor(k) {
    return data.programFor(k).then(function (p) {
      if (!p) return null;
      if (p.use && p.use.links && p.use.links[0] && p.use.links[0].url) return p.use.links[0];
      if (p.url) return { label: '공식 이용처 확인', url: p.url };
      return null;
    }).catch(function () { return null; });
  }
  function useEntry(it, k) {
    return { source: 'use', id: it.id, kind: 'place', name: it.name, route: DIR[k].detail, k: k, hash: '', modified: '', addedAt: '' };
  }
  function useHeart(it, k) {
    var entry = useEntry(it, k);
    var saved = store.isSaved(entry);
    var b = h('button', { type: 'button', class: 'save-icon' + (saved ? ' on' : ''), aria: { label: it.name + (saved ? ' 관심 해제' : ' 관심 저장'), pressed: String(saved) } }, icon('heart', null, saved));
    b.addEventListener('click', function () {
      store.toggleFavorite(entry);
      var on = store.isSaved(entry);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', it.name + (on ? ' 관심 해제' : ' 관심 저장'));
      b.replaceChildren(icon('heart', null, on));
      ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
    });
    return b;
  }
  function dirCard(ctx, k, it, opts) {
    opts = opts || {};
    var card = h('div', { class: 'v41-card', attrs: { id: 'dir-' + it.id } });
    card.appendChild(h('div', { class: 'v41-line' }, h('span', { class: 'v41-name', text: it.name }), useHeart(it, k)));
    var addr = it.address && it.address !== it.name && it.address !== it.district ? it.address : (it.district || '');
    card.appendChild(h('p', { class: 'v41-sub', text: addr || '주소 정보 없음' }));
    var phone = U.cleanPhone(it.phone || '');
    var btns = h('div', { class: 'btn-row' });
    /* v6.3: 공식 포털이 지역 직링크를 지원하지 않아 시설명·주소를 복사해 붙여 넣을 수 있게 */
    btns.appendChild(mkBtn('시설명 복사', 'btn-outline', function () { copyText(it.name, '복사했어요'); }));
    if (addr && addr !== '주소 정보 없음') btns.appendChild(mkBtn('주소 복사', 'btn-outline', function () { copyText(addr, '복사했어요'); }));
    if (phone) btns.appendChild(mkBtn('전화', 'btn-outline', function () { ctx.navigate('phone', { tel: phone, name: it.name }); }));
    var db = mkBtn('상세 보기', phone || addr ? 'btn-outline' : 'btn-primary', function () { ctx.navigate(DIR[k].detail, { k: k, id: it.id }); });
    btns.appendChild(db);
    if (btns.childNodes.length) card.appendChild(btns);
    if (!phone) card.appendChild(note('전화번호가 제공되지 않아요. 공식 안내에서 확인해 주세요.'));
    return card;
  }
  function directoryView(ctx, k, isMap) {
    var def = DIR[k] || DIR.childcare;
    var p = ctx.params || {};
    var q = (p.q || '').trim();
    ctx.chrome({ title: isMap ? def.label + ' 지도' : def.label });
    var root = h('div');
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region', {}); } }));
    var field = h('input', { type: 'search', placeholder: '기관·매장 이름', attrs: { 'aria-label': '기관·매장 이름 검색', enterkeyhint: 'search' } });
    field.value = q;
    function go() { ctx.replace(ctx.route, { q: field.value.replace(/\s+/g, ' ').trim() }); }
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    root.appendChild(h('div', { class: 'field-row' }, h('div', { class: 'search-field grow' }, icon('search'), field), mkBtn('검색', 'link-inline', go)));
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], isMap ? 'map' : 'list', function (key) {
      var anchor = currentAnchor || ctx.params.listAnchorId || '';
      var params = {}; if (q) params.q = q; if (anchor) params.listAnchorId = anchor;
      if (key === 'map' && !isMap) ctx.navigate(def.map, params);
      else if (key === 'list' && isMap) ctx.navigate(def.list, params);
    }, '보기 방식', { track: true }));
    var currentAnchor = ctx.params.listAnchorId || '';
    var mapHost = h('div'); if (isMap) root.appendChild(mapHost);
    var mapNote = h('div'); if (isMap) root.appendChild(mapNote);
    var list = h('div', { class: 'v41-list' });
    var foot = h('div');
    root.appendChild(list); root.appendChild(foot);
    return Promise.all([data.useDirectory(k, { q: q }), officialLinkFor(k)]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var r = res[0], link = res[1];
      var items = r.items;
      var ms = data.mapState(items);
      function paintFoot() {
        var pl = link ? Object.assign({ sub: k }, link) : (NK.v63 && NK.v63.portal(k));
        if (!pl) return;
        foot.replaceChildren();
        foot.appendChild(h('div', { class: 'pad-bottom' }));
        if (NK.v63) foot.appendChild(NK.v63.portalBlock(ctx, pl));
        else foot.appendChild(mkBtn('공식 신청·조회 포털 ↗', 'btn-outline official-btn', function () { ctx.navigate('external', { url: pl.url, label: pl.label }); }));
      }
      if (!items.length) {
        list.appendChild(hero('search', '일치하는 곳이 없어요', '지역이나 검색어를 바꿔 보세요.'));
        if (q) list.appendChild(mkBtn('검색 초기화', 'btn-outline', function () { ctx.replace(ctx.route, {}); }));
        paintFoot(); return root;
      }
      if (!isMap) {
        if (!currentAnchor && items.length) currentAnchor = items[0].id;
        items.slice(0, 50).forEach(function (it) { list.appendChild(dirCard(ctx, k, it)); });
        if (items.length > 50) {
          list.appendChild(note('검색 결과 ' + items.length + '곳 중 ' + Math.min(50, items.length) + '곳만 보여 드려요. 검색어로 좁혀 보세요.'));
          list.appendChild(ui.row({ icon: 'info', title: '최대 50곳 안내', sub: '이용처 50곳까지 표시', onClick: function () { ctx.navigate('limits', {}); } }));
        }
        paintFoot();
        /* 앵커 복원 */
        if (ctx.params.listAnchorId) {
          setTimeout(function () { try { var el = document.getElementById('dir-' + ctx.params.listAnchorId); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); } catch (e) {} }, 60);
        }
        return root;
      }
      /* 지도 탭: 좌표 없는 자료 → 주소 목록+짧은 안내 / 일부만 → partial / 전량 → 핀 지도 + 선택 카드 */
      if (ms.state === 'none') {
        mapHost.appendChild(ui.state({ icon: 'pin', title: '주소로 확인해 주세요', desc: '자료에 좌표가 없어 지도에 표시할 수 없어요. 아래 주소 목록에서 확인해 주세요.' }));
        var noneList = h('div', { class: 'v41-list' });
        items.slice(0, 50).forEach(function (it) { noneList.appendChild(dirCard(ctx, k, it)); });
        root.insertBefore(noneList, foot);
        if (items.length > 50) noneList.appendChild(note('검색 결과 ' + items.length + '곳 중 50곳만 보여 드려요.'));
        paintFoot();
        return root;
      }
      var withCoords = items.filter(function (it) { return U.validCoords(it.lat, it.lng); });
      var selected = withCoords[0];
      var cardHost = h('div', { class: 'v41-list' });
      function paintCard() {
        cardHost.replaceChildren();
        cardHost.appendChild(dirCard(ctx, k, selected));
        if (ms.state === 'partial') {
          cardHost.appendChild(mkBtn('전체 목록 보기 (' + items.length + '곳)', 'btn-outline', function () { ctx.navigate(def.list, q ? { q: q } : {}); }));
        }
      }
      var handle = ui.mapView(mapHost, {
        center: [Number(selected.lat), Number(selected.lng)], zoom: 12,
        items: withCoords.slice(0, 80), selectedKey: selected.key,
        onPick: function (it) { selected = it; paintCard(); },
        onFail: function () {
          mapHost.replaceChildren(h('div', { class: 'map-canvas' }, h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 목록 보기는 계속 사용할 수 있어요.' }))));
          mapNote.appendChild(ui.row({ icon: 'warning', title: '지도 로딩 실패', sub: '지도 재시도 · 목록으로 보기', onClick: function () { ctx.navigate('mapfail', {}); } }));
          var all = h('div', { class: 'v41-list' });
          items.slice(0, 50).forEach(function (it) { all.appendChild(dirCard(ctx, k, it)); });
          root.insertBefore(all, foot);
        }
      });
      ctx.map(handle);
      if (ms.state === 'partial') mapNote.appendChild(note('검색 결과 ' + ms.total + '곳 중 위치를 확인한 ' + ms.withCoords + '곳만 표시해요. 핀을 눌러 보세요.'));
      else mapNote.appendChild(note('핀을 누르면 선택한 기관 카드가 바뀌어요.'));
      paintCard();
      root.insertBefore(cardHost, foot);
      paintFoot();
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  }
  S.care = function (ctx) { return directoryView(ctx, 'childcare', false); };
  S.culture = function (ctx) { return directoryView(ctx, 'culture', false); };
  S.sports = function (ctx) { return directoryView(ctx, 'sports', false); };
  S.careMap = function (ctx) { return directoryView(ctx, 'childcare', true); };
  S.cultureMap = function (ctx) { return directoryView(ctx, 'culture', true); };
  S.sportsMap = function (ctx) { return directoryView(ctx, 'sports', true); };
  S.carePins = S.careMap; S.culturePins = S.cultureMap; S.sportsPins = S.sportsMap;
  S.use = function (ctx) { var k = ctx.params.k || 'childcare'; return directoryView(ctx, k, ctx.params.view === 'map'); };
  S.usemap = function (ctx) { var k = ctx.params.k || 'childcare'; return directoryView(ctx, k, true); };

  function directoryDetail(ctx, k) {
    var def = DIR[k] || DIR.childcare;
    var id = (ctx.params || {}).id || '';
    if (!id) return ui.state({ icon: 'pin', title: '이용처를 찾을 수 없어요', desc: '목록에서 다시 골라 보세요.', actions: [{ label: '목록으로', primary: true, onClick: function () { ctx.navigate(def.list, {}); } }] });
    return Promise.all([data.directory(k), officialLinkFor(k)]).then(function (res) {
      var it = res[0].items.filter(function (x) { return String(x.id) === String(id); })[0];
      var link = res[1];
      if (!it) return ui.state({ icon: 'pin', title: '이용처를 찾을 수 없어요', desc: '목록에서 다시 골라 보세요.', actions: [{ label: '목록으로', primary: true, onClick: function () { ctx.navigate(def.list, {}); } }] });
      ctx.chrome({ title: '이용처 상세' });
      var root = h('div');
      var addr = it.address && it.address !== it.district ? it.address : (it.district || '');
      var phone = U.cleanPhone(it.phone || '');
      /* v6-10: use.links 링크에도 분류 키(sub)를 붙여야 포털 직링크에 지역 쿼리를 붙일 수 있다 */
      var plDetail = link ? Object.assign({ sub: k }, link) : (NK.v63 && NK.v63.portal(k));
      var directOk = Boolean(NK.v63 && NK.v63.portalDirect && NK.v63.portalDirect(k));
      root.appendChild(hero('pin', it.name, def.label));
      /* v6-10: 최상단 주요 액션 — 위치·주소가 있으면 외부 지도(네이버 지도·카카오맵)로 바로 찾는다.
         (예전에는 주소 복사·주소 검색 행을 거쳐 지도까지 여러 단계를 눌러야 했다) */
      if (NK.v610 && addr) root.appendChild(NK.v610.mapActions({ name: it.name, address: addr }));
      root.appendChild(h('div', { class: 'v41-line', 'aria-label': '관심 장소' }, h('strong', { class: 'v41-strong', text: '관심 장소' }), useHeart(it, k)));
      root.appendChild(h('div', { class: 'card-box' },
        h('strong', { text: '주소' }), h('p', { class: 'v41-text', text: addr || '주소 정보 없음' }),
        it.phone ? h('p', { class: 'v41-text', text: '전화 ' + it.phone }) : null));
      /* v6-10: 원문·공식 포털은 상단으로 끌어올려 스크롤 없이 바로 누르게 */
      if (plDetail && NK.v63) root.appendChild(NK.v63.portalBlock(ctx, plDetail, { name: it.name }));
      if (!phone) root.appendChild(note('전화번호가 제공되지 않아 공식 안내에서 확인해 주세요.'));
      var rows = h('div', { class: 'rows' });
      if (phone) rows.appendChild(ui.row({ icon: 'phone', title: '전화 문의', sub: it.phone, onClick: function () { ctx.navigate('phone', { tel: phone, name: it.name }); } }));
      /* v6-10: '주소 검색' 행은 위 지도 버튼으로 대체 — 주소 복사만 하단 보조로 남긴다 */
      if (addr) rows.appendChild(ui.row({ icon: 'copy2', title: '주소 복사', sub: addr, onClick: function () { copyText(addr, '복사했어요'); } }));
      /* v6-10: 시설명 복사는 공식 포털이 지역 직링크를 지원하지 않을 때만 보조 버튼으로 유지 */
      if (plDetail && !directOk) rows.appendChild(ui.row({ icon: 'copy2', title: '시설명 복사', sub: it.name, onClick: function () { copyText(it.name, '복사했어요'); } }));
      root.appendChild(rows);
      /* v6-10: 상단에 < 뒤로가기가 있는데 하단에 '목록으로'를 또 두던 중복 버튼은 없앴다(지도 버튼만 유지) */
      if (k === 'childcare') root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('지도에서 보기', 'btn-outline', function () { ctx.navigate(def.map, {}); })));
      if (k !== 'childcare') root.appendChild(note('지도에서 보기는 목록 위의 지도 탭에서 확인해 주세요.'));
      root.appendChild(note('기관·매장 정보는 공개 자료 기준이에요. 방문 전 운영 시간과 가능 여부를 기관에 확인해 주세요.'));
      return root;
    }).catch(function () { return ui.state({ icon: 'warning', title: '이용처를 불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }); });
  }
  S.place = function (ctx) { return directoryDetail(ctx, 'childcare'); };
  S.cultureDetail = function (ctx) { return directoryDetail(ctx, 'culture'); };
  S.sportsDetail = function (ctx) { return directoryDetail(ctx, 'sports'); };
  S.usedetail = function (ctx) { return directoryDetail(ctx, ctx.params.k || 'childcare'); };

  /* ══════════════ 지원사업 허브(이용처 3분할 라우트) · 물품 대여 전국 안내 ══════════════ */
  S.support = function (ctx) {
    ctx.chrome({ title: '지원사업' });
    var root = h('div');
    root.appendChild(hero('stack', '내게 맞는 지원 찾기', '혜택부터 실제 이용할 곳까지 확인하세요.'));
    root.appendChild(h('div', { class: 'btn-row' },
      mkBtn('개인 혜택', 'btn-primary', function () { ctx.navigate('gov', {}); }),
      mkBtn('사업자·기관 지원', 'btn-outline', function () { ctx.navigate('business', {}); })));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'calendar', title: '마감 임박 혜택', sub: '개인 + 사업자·기관 마감일순', onClick: function () { ctx.navigate('deadlines', {}); } }),
      ui.row({ icon: 'list', title: '직업훈련', onClick: function () { ctx.navigate('training', {}); } }),
      ui.row({ icon: 'tag', title: '에너지바우처', onClick: function () { ctx.navigate('energy', {}); } }),
      ui.row({ icon: 'stack', title: '주요 제도 매뉴얼', sub: '대상 · 자격 · 신청 방법', onClick: function () { ctx.navigate('manual', {}); } })));
    root.appendChild(ui.sectionHead('이용처 찾기'));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: '아이돌봄 제공기관', onClick: function () { ctx.navigate('care', {}); } }),
      ui.row({ icon: 'pin', title: '문화누리카드 이용처', onClick: function () { ctx.navigate('culture', {}); } }),
      ui.row({ icon: 'pin', title: '스포츠강좌 시설', onClick: function () { ctx.navigate('sports', {}); } })));
    return root;
  };
  S.rentalAll = function (ctx) {
    ctx.chrome({ title: '전국 대여 안내' });
    var root = h('div');
    root.appendChild(hero('pin', '다른 지역의 대여 물품도 찾아볼까요?', '공유누리에서 전국 물품 대여를 검색할 수 있어요. 이 앱에는 선택한 지역의 대여 목록만 담았어요.'));
    root.appendChild(mkBtn('전국 물품 검색 ↗', 'btn-primary', function () { ctx.navigate('external', { url: data.ESHARE_SEARCH, label: '공유누리 전국 물품 검색' }); }));
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(mkBtn('지역 대여 보기', 'btn-outline', function () { ctx.navigate('rental', {}); }));
    return root;
  };
  S.rentalhome = function (ctx) { return S.rental(ctx); };

  /* ══════════════ 관심 허브(fav) · 저장한 장소(places) · 관심 업소(favShop) · directoryFav ══════════════ */
  function v5FavRow(ctx, f) {
    var pair = h('div', { class: 'v41-pair' });
    var row = ui.row({ icon: 'heart', title: f.name || '(이름 없는 항목)', onClick: function () {
      if (f.route === 'manualdetail' || f.route === 'manualDetail') ctx.navigate('manualdetail', { k: String(f.id).replace(/^support:/, '') });
      else if (f.route === 'usedetail' || f.source === 'use') ctx.navigate(DIR[f.k || 'childcare'].detail, { k: f.k || 'childcare', id: f.id });
      else if (f.route) ctx.navigate(f.route, { cat: f.source || 'facilities', id: f.id });
      else if (f.kind === 'gov24' || f.source === 'gov24') ctx.navigate('benefit', { cat: 'gov24', id: f.id });
      else ctx.navigate('detail', { cat: f.source || 'facilities', id: f.id });
    } });
    var star = h('button', { type: 'button', class: 'fav-star filled', aria: { label: (f.name || '항목') + ' 관심 해제' } }, icon('heart', null, true));
    star.addEventListener('click', function () { ctx.navigate('unsave', { cat: f.source || 'facilities', id: f.id, name: f.name || '', kind: f.kind || '', from: 'fav' }); });
    pair.appendChild(row); pair.appendChild(star);
    return pair;
  }
  function favTabsV5(ctx, active) {
    return ui.seg([{ key: 'place', label: '장소' }, { key: 'event', label: '행사' }, { key: 'support', label: '지원' }], active, function (key) {
      if (key === active) return;
      if (key === 'place') ctx.replace('places', {});
      else if (key === 'event') ctx.replace('favnews', {});
      else ctx.replace('favsupport', {});
    }, '관심 항목 종류', { track: true });
  }
  function favListOf(tab) { return store.readFavorites().filter(function (f) { return store.savedKind(f) === tab; }); }
  S.fav = function (ctx) {
    ctx.chrome({ back: true });
    var root = h('div');
    var bannerHost = h('div'); root.appendChild(bannerHost);
    var cond = store.readConditions();
    var labels = [];
    if (cond.band) { var bb = store.COND_BANDS.filter(function (x) { return x[0] === cond.band; })[0]; if (bb) labels.push(bb[1]); }
    cond.tags.forEach(function (k) { var t = store.COND_TAGS.filter(function (x) { return x.key === k; })[0]; if (t) labels.push(t.label); });
    var card = h('div', { class: 'card-box cond-card' });
    var editCond = h('button', { type: 'button', class: 'link-inline', text: '수정' });
    editCond.addEventListener('click', function () { ctx.navigate('situation', {}); });
    card.appendChild(h('div', { class: 'cond-head' }, h('h3', { text: '내 조건' }), editCond));
    var pills = h('div', { class: 'pill-row' });
    labels.slice(0, 10).forEach(function (l) { pills.appendChild(h('span', { class: 'pill-tag', text: l })); });
    if (labels.length) card.appendChild(pills);
    var kw = store.readKeywords();
    card.appendChild(ui.row({ icon: 'tag', title: '관심 키워드', sub: kw.length ? kw.join(' · ') : '추가하기', onClick: function () { ctx.navigate('keywords', {}); } }));
    card.appendChild(ui.row({ icon: 'bell', title: '관심 혜택 알림', sub: 'Android 앱 전용', onClick: function () { ctx.navigate('android', {}); } }));
    root.appendChild(card);
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'heart', title: '착한가격 관심 업소', onClick: function () { ctx.navigate('favShop', {}); } })));
    root.appendChild(h('h3', { class: 'sec-title', text: '저장한 항목' }));
    root.appendChild(favTabsV5(ctx, 'place'));
    var list = h('div');
    root.appendChild(list);
    var rows = favListOf('place');
    if (!rows.length) list.appendChild(note('아직 저장한 항목이 없어요.'));
    else rows.slice(0, 5).forEach(function (f) { list.appendChild(v5FavRow(ctx, f)); });
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'list', title: '저장한 장소 전체 보기', sub: rows.length + '개', onClick: function () { ctx.navigate('places', {}); } })));
    if (NK.alerts && NK.alerts.ensure) NK.alerts.ensure().then(function (snap) { if (snap.total && ctx.isCurrent()) bannerHost.replaceChildren(v5AlertsBanner(snap)); });
    return root;
  };
  function favSubV5(ctx, tab, moreLabel, moreRoute) {
    ctx.chrome({ back: true });
    var root = h('div');
    root.appendChild(favTabsV5(ctx, tab));
    var list = h('div');
    root.appendChild(list);
    var rows = favListOf(tab);
    if (!rows.length) list.appendChild(note('아직 저장한 항목이 없어요.'));
    else rows.forEach(function (f) { list.appendChild(v5FavRow(ctx, f)); });
    if (tab === 'place') root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'list', title: '저장한 이용처', sub: '이용처 찾기에서 저장한 기관·매장', onClick: function () { ctx.navigate('directoryFav', {}); } })));
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(mkBtn(moreLabel, 'btn-outline', function () { ctx.navigate(moreRoute, {}); }));
    return root;
  }
  S.places = function (ctx) { return favSubV5(ctx, 'place', '더 찾아보기', 'home'); };
  S.favplace = function (ctx) { return S.places(ctx); };
  S.favnews = function (ctx) { return favSubV5(ctx, 'event', '더 찾아보기', 'events'); };
  S.favsupport = function (ctx) { return favSubV5(ctx, 'support', '더 찾아보기', 'support'); };
  S.directoryFav = function (ctx) {
    ctx.chrome({ title: '저장한 이용처' });
    var root = h('div');
    var list = h('div');
    root.appendChild(list);
    var favs = store.readFavorites().filter(function (f) { return f.source === 'use'; });
    if (!favs.length) list.appendChild(note('저장한 이용처가 없어요. 아이돌봄·문화누리·스포츠강좌 이용처에서 하트를 눌러 저장해 보세요.'));
    favs.forEach(function (f) { list.appendChild(v5FavRow(ctx, f)); });
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(mkBtn('이용처 찾기', 'btn-outline', function () { ctx.navigate('support', {}); }));
    return root;
  };
  S.favShop = function (ctx) {
    ctx.chrome({ title: '관심 업소' });
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'place', label: '장소' }, { key: 'event', label: '행사' }, { key: 'support', label: '지원' }], 'place', function (key) {
      if (key === 'event') ctx.replace('favnews', {}); else if (key === 'support') ctx.replace('favsupport', {}); else ctx.replace('places', {});
    }, '관심 항목 종류', { track: true }));
    var list = h('div');
    root.appendChild(list);
    return Promise.all([data.loadRaw('shops'), data.primePayments()]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var ids = store.shopFavoriteIds();
      var items = res[0].items.filter(function (it) { return ids.indexOf(String(it.id)) > -1; });
      if (!items.length) list.appendChild(note('아직 관심 저장한 업소가 없어요.'));
      else items.forEach(function (it) {
        var pair = h('div', { class: 'v41-pair' });
        var low = data.shopLowestMenu(it);
        var row = ui.row({ icon: 'heart', title: it.name, sub: low ? (low.name + ' · ' + (low.price === null ? '가격 확인 필요' : U.won(low.price))) : '', onClick: function () { ctx.navigate('shopdetail', { cat: 'shops', id: it.id }); } });
        var star = h('button', { type: 'button', class: 'fav-star filled', aria: { label: it.name + ' 관심 업소 해제' } }, icon('heart', null, true));
        star.addEventListener('click', function () { store.toggleShopFavorite(it); ui.toast('관심 업소에서 해제했어요'); if (ctx.isCurrent()) app.refresh(); });
        pair.appendChild(row); pair.appendChild(star);
        list.appendChild(pair);
      });
      root.appendChild(h('div', { class: 'pad-bottom' }));
      root.appendChild(mkBtn('더 찾아보기', 'btn-outline', function () { ctx.navigate('shops', {}); }));
      return root;
    }).catch(function () { list.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] })); return root; });
  };
  S.favshops = function (ctx) { return S.favShop(ctx); };

  /* ══════════════ V5 라우트 별칭 ══════════════ */
  S.manualDetail = function (ctx) { return S.manualdetail(ctx); };
  var origAndroidNotify = S.androidnotify, origPermissionGuide = S.permissionguide;
  S.android = function (ctx) { return origAndroidNotify ? origAndroidNotify(ctx) : ui.state({ icon: 'bell', title: '관심 혜택 알림', desc: 'Android 앱에서만 쓸 수 있어요.' }); };
  S.androidnotify = S.android;
  S.permissions = function (ctx) { return origPermissionGuide ? origPermissionGuide(ctx) : ui.state({ icon: 'settings', title: '알림 허용 방법', desc: '기기 설정에서 알림을 허용해 주세요.' }); };
  S.permissionguide = S.permissions;
})();
