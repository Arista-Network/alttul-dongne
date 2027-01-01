/* 동네콕 V4 — 주변·장소 화면: 카테고리 목록/지도·주변 지도/목록·핀·필터·정렬·상세 */
(function () {
  var NK = window.NK;
  NK.screens = NK.screens || {}; NK.sheets = NK.sheets || {}; NK.app = NK.app || {};
  var h = NK.h, icon = NK.icon, U = NK.util, ui = NK.ui, data = NK.data, store = NK.store, app = NK.app;
  var S = NK.screens, SHEETS = NK.sheets;
  var CAT_ORDER = ['shops', 'parking', 'toilets', 'facilities', 'rental', 'energy'];
  var CAT_LABEL = { all: '전체', shops: '착한가격', parking: '주차장', toilets: '화장실', facilities: '공공시설', rental: '물품 대여', energy: '에너지바우처' };
  var MAP_OF = { parking: 'parking', shops: 'shopsMap', toilets: 'toiletsMap', facilities: 'facilitiesMap', rental: 'rentalMap', energy: 'energyMap', spaces: 'spacesMap' };
  var LIST_OF = { parking: 'parklist', shops: 'shops', toilets: 'toilets', facilities: 'facilities', rental: 'rental', energy: 'energy', spaces: 'spaces' };
  var DETAIL_OF = { parking: 'parkdetail', toilets: 'toiletdetail', shops: 'shopdetail', facilities: 'detail', rental: 'rentdetail', energy: 'energydetail', spaces: 'spacedetail' };
  var PIN_OF = { parking: 'parkpin' };

  /* 명시적 무료 여부. 요금 미상은 무료로 처리하지 않는다. */
  function isFree(item) {
    var r = item.raw || {};
    if (item.cat === 'parking') return String(r.fee || '') === '무료';
    if (item.cat === 'facilities') return r.cost === 'free';
    return false;
  }
  function nowKst() {
    var d = new Date(Date.now() + 9 * 3600000);
    return { day: d.getUTCDay(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
  }
  function inRange(pair, minutes) {
    if (!Array.isArray(pair) || pair.length !== 2 || !/^\d{2}:\d{2}$/.test(pair[0]) || !/^\d{2}:\d{2}$/.test(pair[1])) return null;
    var a = Number(pair[0].slice(0, 2)) * 60 + Number(pair[0].slice(3)), b = Number(pair[1].slice(0, 2)) * 60 + Number(pair[1].slice(3));
    if (pair[0] === '00:00' && (pair[1] === '00:00' || pair[1] === '23:59')) return true;
    if (b < a) return minutes >= a || minutes <= b;
    return minutes >= a && minutes <= b;
  }
  function openState(item) {
    var r = item.raw || {}, n = nowKst();
    if (item.cat === 'parking') {
      var pair = n.day === 0 ? r.holiday : (n.day === 6 ? r.saturday : r.weekday);
      var res = inRange(pair, n.minutes);
      if (res === null && /24/.test(String(r.hours || ''))) return true;
      return res;
    }
    if (item.cat === 'facilities') {
      var closed = String(r.closed || '').replace(/\s/g, '');
      if (n.day === 0 && /일/.test(closed)) return false;
      if (n.day === 6 && /토/.test(closed)) return false;
      var p2 = n.day === 0 || n.day === 6 ? r.weekend : r.weekday;
      return inRange(p2, n.minutes);
    }
    if (item.cat === 'toilets') return /24/.test(String(r.hours || '')) ? true : null;
    return null;
  }
  function filterRows(all, pf) {
    var q = U.norm(pf.q);
    return all.filter(function (it) {
      if (pf.filter && pf.filter !== 'all' && it.cat !== pf.filter) return false;
      if (q && it.search.indexOf(q) < 0) return false;
      if (pf.free && !isFree(it)) return false;
      if (pf.open && openState(it) !== true) return false;
      return true;
    });
  }
  function pfOf(ctx, defFilter) {
    var p = ctx.params || {}, saved = store.readFilter();
    return {
      filter: p.filter || defFilter || 'all',
      free: p.free === '1', open: p.open === '1' || p.open === true,
      sort: p.sort || saved.sort || (data.origin() ? 'distance' : 'name'),
      q: p.q || ''
    };
  }
  function paramsOf(pf) {
    var o = {};
    if (pf.filter && pf.filter !== 'all') o.filter = pf.filter;
    if (pf.free) o.free = '1';
    if (pf.open) o.open = '1';
    if (pf.sort) o.sort = pf.sort;
    if (pf.q) o.q = pf.q;
    return o;
  }
  function loadFor(ctx, cat, pf, opts) {
    opts = opts || {};
    var cats = cat === 'all' ? CAT_ORDER : [cat];
    return Promise.all(cats.map(function (c) {
      return data.places(c, {}).then(function (res) {
        return { cat: c, items: res.items, scope: res.scope, note: res.note };
      }).catch(function () { return { cat: c, items: [], scope: 'none', note: '', failed: true }; });
    })).then(function (groups) {
      var all = [], notes = [];
      groups.forEach(function (g) { all = all.concat(g.items); if (g.note && cats.length === 1) notes.push(g.note); });
      var filtered = filterRows(all, pf);
      return data.activeCenter().then(function (center) {
        var rows = data.withDistance(filtered, center);
        rows = data.sortRows(rows, pf.sort, center, Boolean(store.place));
        if (opts.limit && rows.length > opts.limit) rows = opts.limit === Infinity ? rows : rows.slice(0, opts.limit);
        return { rows: rows, center: center, total: filtered.length, note: notes[0] || '', hasGps: Boolean(store.place) };
      });
    });
  }
  function rowSub(item, row, mode, hasGps) {
    var parts = [];
    if (mode === 'nearby') parts.push(data.catLabel(item.cat));
    var area = data.areaOf(item.address) || item.district || '';
    if (mode !== 'nearby' && area) parts.push(area);
    if (hasGps && row.distance !== null && row.distance !== undefined) parts.push(U.distLabel(row.distance));
    return parts.join(' · ');
  }
  function detailRouteOf(cat) { return DETAIL_OF[cat] || data.detailRouteFor(cat); }
  function rowForPlace(ctx, row, mode, hasGps) {
    var item = row.item;
    return ui.row({
      icon: item.cat === 'shops' || item.cat === 'energy' || item.cat === 'rental' ? 'pin' : 'pin',
      title: item.name,
      sub: rowSub(item, row, mode, hasGps),
      onClick: function () { ctx.navigate(detailRouteOf(item.cat), { cat: item.cat, id: item.id }); }
    });
  }
  function errorNode(ctx, retry) {
    return ui.state({ icon: 'warning', title: '작업을 마치지 못했어요', desc: '자료를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: retry || function () { app.refresh(); } }] });
  }
  function loadingInline() { return ui.state({ loading: true, title: '불러오는 중', desc: '자료를 가져오고 있어요.' }); }

  /* ── 카테고리 목록 화면 (toilets·shops·facilities·rental·energy·spaces·parklist·freepark) ── */
  function categoryList(ctx, cat, opts) {
    opts = opts || {};
    var pf = pfOf(ctx, 'all');
    if (opts.freeOnly) pf.free = true;
    var isParkingList = cat === 'parking';
    var root = h('div');
    if (!opts.freeOnly) {
      root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }, { key: 'filter', label: '필터' }], 'list', function (key) {
        if (key === 'map') ctx.navigate(MAP_OF[cat], paramsOf(pf));
        else if (key === 'filter') app.openSheet('filter', { scope: 'cat', cat: cat, params: paramsOf(pf) });
      }, '보기 방식'));
    } else {
      root.appendChild(ui.guide('무료로 안내된 ' + data.catLabel(cat) + '만 모았어요.'));
    }
    var field = h('input', { type: 'search', placeholder: '이름 검색', attrs: { 'aria-label': '이름 검색' } });
    field.value = pf.q;
    var status = h('div');
    var list = h('div', { class: 'rows' });
    var tail = h('div');
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
    root.appendChild(status); root.appendChild(list); root.appendChild(tail);
    var timer = U.debounce(function () { ctx.replace(ctx.route, paramsOf(Object.assign({}, pf, { q: field.value.trim() }))); }, 250);
    field.addEventListener('input', timer);
    var my = ctx.token;
    return loadFor(ctx, cat, pf).then(function (res) {
      if (!ctx.isCurrent()) return root;
      if (res.note) status.appendChild(h('p', { class: 'note', text: res.note }));
      if (!res.rows.length) {
        status.appendChild(ui.state({ icon: pf.q ? 'search' : 'info', title: pf.q ? '검색 결과 없음' : '표시할 항목이 없어요', desc: pf.q ? '“' + pf.q + '”와 일치하는 ' + data.catLabel(cat) + '이 없어요.' : store.regionLabel() + '에 등록된 ' + data.catLabel(cat) + ' 자료가 아직 없어요.', actions: pf.q ? [{ label: '다시 검색', primary: true, onClick: function () { ctx.replace(ctx.route, paramsOf(Object.assign({}, pf, { q: '' }))); } }] : [{ label: '지역 변경', primary: true, onClick: function () { ctx.navigate('region'); } }] }));
        return root;
      }
      res.rows.forEach(function (row) { list.appendChild(rowForPlace(ctx, row, 'category', res.hasGps)); });
      tail.appendChild(ui.row({ icon: 'sort', title: '정렬', sub: { distance: '거리순', name: '이름순', latest: '최신순', price: '가격순' }[pf.sort] || '', onClick: function () { app.openSheet('sort', { route: ctx.route, params: paramsOf(pf) }); } }));
      if (cat === 'rental') {
        tail.appendChild(h('div', { class: 'card-box rental-more' },
          h('h3', { text: '다른 지역도 찾아볼까요?' }),
          h('p', { text: '공유누리에서 전국 대여 물품을 확인하세요.' }),
          (function () {
            var b = h('button', { type: 'button', class: 'btn-outline', text: '공유누리 전국 물품 대여 검색 ↗' });
            b.addEventListener('click', function () { ctx.navigate('rentalAll', {}); });
            return b;
          })()));
      }
      if (opts.freeOnly) {
        tail.appendChild(ui.row({ icon: 'pin', title: '모두 보기', sub: '무료 필터를 풀고 전체 보기', onClick: function () { ctx.navigate(LIST_OF[cat], {}); } }));
      }
      if (isParkingList) {
        tail.appendChild(ui.row({ icon: 'pin', title: '지도 보기', sub: '주변 주차장 지도', onClick: function () { ctx.navigate('parking', paramsOf(pf)); } }));
      }
      return root;
    }).catch(function () { if (ctx.isCurrent()) { status.replaceChildren(errorNode(ctx)); } return root; });
  }
  S.toilets = function (ctx) { return categoryList(ctx, 'toilets'); };
  S.shops = function (ctx) { return categoryList(ctx, 'shops'); };
  S.facilities = function (ctx) { return categoryList(ctx, 'facilities'); };
  S.rental = function (ctx) { return categoryList(ctx, 'rental'); };
  S.energy = function (ctx) { return categoryList(ctx, 'energy'); };
  S.spaces = function (ctx) { return categoryList(ctx, 'spaces'); };
  S.parklist = function (ctx) { return categoryList(ctx, 'parking'); };
  S.freepark = function (ctx) { return categoryList(ctx, 'parking', { freeOnly: true }); };

  /* ── 카테고리 지도 화면 (parking·shopsMap·toiletsMap·facilitiesMap·rentalMap·energyMap·spacesMap) ── */
  function categoryMap(ctx, cat) {
    var pf = pfOf(ctx, 'all');
    var root = h('div');
    if (cat === 'parking') {
      root.appendChild(ui.seg([{ key: 'map', label: '지도' }, { key: 'list', label: '목록' }, { key: 'filter', label: '필터' }], 'map', function (key) {
        if (key === 'list') ctx.navigate('parklist', paramsOf(pf));
        else if (key === 'filter') app.openSheet('filter', { scope: 'cat', cat: cat, params: paramsOf(pf) });
      }, '보기 방식'));
    } else {
      root.appendChild(ui.seg([{ key: 'map', label: '지도' }, { key: 'list', label: '목록' }, { key: 'filter', label: '필터' }], 'map', function (key) {
        if (key === 'list') ctx.navigate(LIST_OF[cat], paramsOf(pf));
        else if (key === 'filter') app.openSheet('filter', { scope: 'cat', cat: cat, params: paramsOf(pf) });
      }, '보기 방식'));
    }
    var mapHost = h('div');
    root.appendChild(mapHost);
    var labelText = h('span');
    var labelBtn = h('button', { type: 'button', class: 'map-preview', attrs: { 'aria-label': '선택한 핀' } });
    labelBtn.appendChild(labelText);
    labelBtn.addEventListener('click', function () { if (labelBtn._item) openPin(ctx, labelBtn._item); });
    var after = h('div', { class: 'btn-row' });
    var listBox = h('div', { class: 'rows' });
    var failBox = h('div');
    root.appendChild(after); root.appendChild(listBox); root.appendChild(failBox);
    var status = h('p', { class: 'note' });
    root.appendChild(status);
    var my = ctx.token;
    return loadFor(ctx, cat, pf, { limit: Infinity }).then(function (res) {
      if (!ctx.isCurrent()) return root;
      if (res.note) status.textContent = res.note;
      var mapItems = res.rows.map(function (r) { return r.item; }).filter(function (it) { return U.validCoords(it.lat, it.lng); });
      var shown = mapItems.slice(0, 80);
      var failed = false;
      function fail() {
        if (failed) return; failed = true;
        mapHost.replaceChildren(h('div', { class: 'map-canvas' }, h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 목록 보기는 계속 사용할 수 있어요.' }))));
        failBox.appendChild(ui.row({ icon: 'warning', title: '지도 로딩 실패', sub: '지도 재시도 · 목록으로 보기', onClick: function () { ctx.navigate('mapfail', paramsOf(pf)); } }));
      }
      if (!shown.length) {
        mapHost.replaceChildren(ui.state({ icon: 'pin', title: '표시할 장소가 없어요', desc: store.regionLabel() + '에 좌표가 있는 ' + data.catLabel(cat) + ' 자료가 아직 없어요.', actions: [{ label: '목록 보기', primary: true, onClick: function () { ctx.navigate(LIST_OF[cat], paramsOf(pf)); } }] }));
      } else {
        labelText.textContent = '핀을 눌러 보세요';
        var handle = ui.mapView(mapHost, {
          center: res.center, zoom: res.center ? 13 : 7, items: shown,
          selectedKey: ctx.params.sel || null,
          onFail: fail,
          onPick: function (it) { openPin(ctx, it); }
        });
        ctx.map(handle);
      }
      if (cat === 'parking') {
        var locBtn = h('button', { type: 'button', class: 'btn-outline', text: '내 위치' });
        locBtn.addEventListener('click', function () { ctx.navigate('loc'); });
        after.appendChild(locBtn);
        var freeBtn = h('button', { type: 'button', class: 'btn-outline', text: '무료만' });
        freeBtn.addEventListener('click', function () { ctx.navigate('freepark', {}); });
        after.appendChild(freeBtn);
      } else {
        var locBtn2 = h('button', { type: 'button', class: 'btn-outline', text: '내 위치' });
        locBtn2.addEventListener('click', function () { ctx.navigate('loc'); });
        after.appendChild(locBtn2);
        var listBtn = h('button', { type: 'button', class: 'btn-outline', text: '목록 보기' });
        listBtn.addEventListener('click', function () { ctx.navigate(LIST_OF[cat], paramsOf(pf)); });
        after.appendChild(listBtn);
      }
      res.rows.slice(0, 12).forEach(function (row) { listBox.appendChild(rowForPlace(ctx, row, 'category', res.hasGps)); });
      if (res.rows.length > 12) listBox.appendChild(h('p', { class: 'note', text: '가까운 12곳만 보여 드려요. 전체는 목록에서 볼 수 있어요.' }));
      return root;
    }).catch(function () { if (ctx.isCurrent()) mapHost.replaceChildren(errorNode(ctx)); return root; });
  }
  function openPin(ctx, item) {
    var route = PIN_OF[item.cat] || 'pin';
    ctx.navigate(route, { cat: item.cat, id: item.id });
  }
  S.parking = function (ctx) { return categoryMap(ctx, 'parking'); };
  S.shopsMap = function (ctx) { return categoryMap(ctx, 'shops'); };
  S.toiletsMap = function (ctx) { return categoryMap(ctx, 'toilets'); };
  S.facilitiesMap = function (ctx) { return categoryMap(ctx, 'facilities'); };
  S.rentalMap = function (ctx) { return categoryMap(ctx, 'rental'); };
  S.energyMap = function (ctx) { return categoryMap(ctx, 'energy'); };
  S.spacesMap = function (ctx) { return categoryMap(ctx, 'spaces'); };

  /* ── 주변 지도 (map) ── */
  S.map = function (ctx) {
    var pf = pfOf(ctx, 'all');
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'map', label: '지도' }, { key: 'list', label: '목록' }, { key: 'filter', label: '필터' }], 'map', function (key) {
      if (key === 'list') ctx.navigate('list', paramsOf(pf));
      else if (key === 'filter') app.openSheet('filter', { scope: 'nearby', params: paramsOf(pf) });
    }, '보기 방식'));
    var chips = h('div', { class: 'chips-wrap', role: 'group', 'aria-label': '주변 장소 분류' });
    ['all'].concat(CAT_ORDER).forEach(function (key) {
      var b = h('button', { type: 'button', text: CAT_LABEL[key], attrs: { 'aria-pressed': String(pf.filter === key) } });
      b.addEventListener('click', function () { if (pf.filter !== key) ctx.replace('map', paramsOf(Object.assign({}, pf, { filter: key }))); });
      chips.appendChild(b);
    });
    root.appendChild(chips);
    var mapHost = h('div');
    var labelBox = h('button', { type: 'button', class: 'map-preview', attrs: { 'aria-label': '선택한 핀' } });
    labelBox.hidden = true;
    root.appendChild(mapHost);
    var after = h('div', { class: 'btn-row' });
    var locBtn = h('button', { type: 'button', class: 'btn-outline', text: '내 위치' });
    locBtn.addEventListener('click', function () { ctx.navigate('loc'); });
    after.appendChild(locBtn);
    var again = h('button', { type: 'button', class: 'btn-outline', text: '이 지역 재검색' });
    again.addEventListener('click', function () { app.refresh(); ui.toast('지도 중심 기준으로 다시 찾았어요'); });
    after.appendChild(again);
    root.appendChild(after);
    root.appendChild(h('p', { class: 'note', text: store.place ? '현위치 기준으로 가까운 곳을 보여 드려요.' : '선택한 지역 기준이에요. 내 위치를 쓰면 실제 거리를 보여 드려요.' }));
    var listBox = h('div', { class: 'rows' });
    root.appendChild(listBox);
    var my = ctx.token;
    return loadFor(ctx, 'all', pf, { limit: Infinity }).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var items = res.rows.map(function (r) { return r.item; });
      var withCoords = items.filter(function (it) { return U.validCoords(it.lat, it.lng); });
      /* GPS가 없으면 한쪽에 몰리지 않게 고르게 띄엄띄엄 80개 */
      var pins = withCoords.length <= 80 ? withCoords : (function () { var out = []; for (var i = 0; i < 80; i++) out.push(withCoords[Math.floor(i * withCoords.length / 80)]); return out; })();
      var failed = false;
      function fail() {
        if (failed) return; failed = true;
        mapHost.replaceChildren(h('div', { class: 'map-canvas' }, h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 목록 보기는 계속 사용할 수 있어요.' }))));
        listBox.appendChild(ui.row({ class: 'danger', icon: 'warning', title: '지도 로딩 실패', sub: '목록으로 보기 · 지도 재시도', onClick: function () { ctx.navigate('mapfail', paramsOf(pf)); } }));
      }
      if (!pins.length) {
        mapHost.replaceChildren(ui.state({ icon: 'pin', title: '주변 장소가 없어요', desc: '이 조건에 맞는 장소가 없어요. 필터를 바꾸거나 다른 지역을 골라 보세요.', actions: [{ label: '필터 열기', primary: true, onClick: function () { app.openSheet('filter', { scope: 'nearby', params: paramsOf(pf) }); } }] }));
      } else {
        var handle = ui.mapView(mapHost, {
          center: res.center, zoom: res.center ? 13 : 7, items: pins,
          youAreHere: store.place ? [store.place.lat, store.place.lng] : null,
          onFail: fail,
          onPick: function (it) { openPin(ctx, it); }
        });
        ctx.map(handle);
      }
      if (failed) return root;
      var count = item_count(res);
      listBox.appendChild(ui.row({ icon: 'pin', title: '가까운 장소 · ' + count + '곳', sub: (store.place ? '현위치' : store.scopeLabel()) + (withCoords.length > 80 ? ' · 지도에는 80곳까지 표시' : ''), onClick: function () { ctx.navigate('list', paramsOf(pf)); } }));
      return root;
    }).catch(function () { if (ctx.isCurrent()) mapHost.replaceChildren(errorNode(ctx)); return root; });
  };
  function item_count(res) { return res.total; }

  /* ── 주변 목록 (list) ── */
  S.list = function (ctx) {
    var pf = pfOf(ctx, 'all');
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }, { key: 'filter', label: '필터' }], 'list', function (key) {
      if (key === 'map') ctx.navigate('map', paramsOf(pf));
      else if (key === 'filter') app.openSheet('filter', { scope: 'nearby', params: paramsOf(pf) });
    }, '보기 방식'));
    var chips = h('div', { class: 'btn-row' });
    var sortBtn = h('button', { type: 'button', class: 'btn-outline', text: '거리순' });
    sortBtn.textContent = { distance: '거리순', name: '이름순', latest: '최신순' }[pf.sort] || '거리순';
    sortBtn.addEventListener('click', function () { app.openSheet('sort', { route: 'list', params: paramsOf(pf) }); });
    chips.appendChild(sortBtn);
    var openBtn = h('button', { type: 'button', class: 'btn-outline', text: '영업 중' });
    openBtn.addEventListener('click', function () { ctx.navigate('open', paramsOf(pf)); });
    chips.appendChild(openBtn);
    root.appendChild(chips);
    if (pf.filter !== 'all') {
      var labels = h('p', { class: 'note', text: '분류: ' + CAT_LABEL[pf.filter] + (pf.free ? ' · 무료만' : '') + (pf.q ? ' · 검색어 ' + pf.q : '') });
      root.appendChild(labels);
    }
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    var my = ctx.token;
    return loadFor(ctx, 'all', pf, { limit: Infinity }).then(function (res) {
      if (!ctx.isCurrent()) return root;
      if (!res.rows.length) {
        list.appendChild(ui.row({ class: 'danger', icon: 'filter', title: '필터 결과 없음', sub: '조건에 맞는 장소가 없어요. 필터를 바꿔 보세요.', onClick: function () { ctx.navigate('empty'); } }));
        return root;
      }
      status.textContent = (store.place ? '현위치' : store.scopeLabel()) + ' · ' + res.rows.length + '곳';
      res.rows.slice(0, 100).forEach(function (row) {
        var item = row.item;
        list.appendChild(ui.row({
          icon: 'pin', title: item.name,
          sub: data.catLabel(item.cat) + (res.hasGps && row.distance !== null ? ' · ' + U.distLabel(row.distance) : '') + (item.district ? ' · ' + item.district : ''),
          onClick: function () { ctx.navigate(detailRouteOf(item.cat), { cat: item.cat, id: item.id }); }
        }));
      });
      if (res.rows.length > 100) list.appendChild(h('p', { class: 'note', text: '가까운 100곳만 보여 드려요. 필터로 범위를 좁혀 보세요.' }));
      return root;
    }).catch(function () { if (ctx.isCurrent()) status.textContent = '불러오지 못했어요'; return root; });
  };

  /* ── 운영 중 (open) ── */
  S.open = function (ctx) {
    var pf = pfOf(ctx, 'all'); pf.open = true;
    var root = h('div');
    root.appendChild(ui.guide('영업시간과 휴무일이 확인된 장소 중 지금 운영 중인 곳만 보여 드려요.'));
    var list = h('div', { class: 'rows' });
    root.appendChild(list);
    root.appendChild(h('div', { class: 'btn-row single' },
      (function () { var b = h('button', { type: 'button', class: 'btn-outline', text: '조건 변경' }); b.addEventListener('click', function () { app.openSheet('filter', { scope: 'nearby', params: paramsOf(pf) }); }); return b; })()));
    return loadFor(ctx, 'all', pf, { limit: 100 }).then(function (res) {
      if (!ctx.isCurrent()) return root;
      if (!res.rows.length) {
        list.appendChild(ui.state({ icon: 'time', title: '지금 운영 중인 장소가 없어요', desc: '영업시간이 확인된 장소가 없거나 지금은 운영 시간이 아니에요. 조건을 바꿔 보세요.', actions: [{ label: '조건 변경', primary: true, onClick: function () { app.openSheet('filter', { scope: 'nearby', params: paramsOf(pf) }); } }] }));
        return root;
      }
      res.rows.forEach(function (row) {
        var item = row.item;
        list.appendChild(ui.row({
          icon: 'time', title: item.name,
          sub: data.catLabel(item.cat) + ' · ' + (data.summaryOf(item) || '') + (res.hasGps && row.distance !== null ? ' · ' + U.distLabel(row.distance) : ''),
          onClick: function () { ctx.navigate(detailRouteOf(item.cat), { cat: item.cat, id: item.id }); }
        }));
      });
      return root;
    });
  };

  /* ── 핀 선택 카드 (pin / parkpin) ── */
  function pinScreen(ctx, cat) {
    var id = ctx.params.id || '';
    return data.findItem(cat, id).then(function (item) {
      if (!item) return ui.state({ icon: 'pin', title: '선택한 장소를 찾을 수 없어요', desc: '지도로 돌아가 다른 핀을 골라 보세요.', actions: [{ label: '주변 지도', primary: true, onClick: function () { ctx.navigate('map'); } }] });
      ctx.chrome({ title: item.name });
      var root = h('div');
      var hero = h('button', { type: 'button', class: 'detail-hero', aria: { label: '주변 지도 다시 보기' } });
      NK.cityMapPreview(hero, { label: '주변 지도', seed: 2 });
      hero.addEventListener('click', function () { ctx.back(); });
      root.appendChild(hero);
      root.appendChild(h('div', { class: 'detail-title', text: item.name }));
      root.appendChild(h('div', { class: 'info-box', text: data.summaryOf(item) || data.catLabel(item.cat) }));
      root.appendChild(h('div', { class: 'detail-meta' }, h('span', { text: data.catLabel(item.cat) }), h('span', { class: 'dot' }), h('span', { text: item.address || item.district || '' })));
      var entry = NK.favEntry(item);
      var saved = store.isSaved(entry);
      root.appendChild(h('div', { class: 'pad-bottom' }));
      var go = h('button', { type: 'button', class: 'btn-primary', text: '길찾기' });
      go.addEventListener('click', function () { ctx.navigate('directions', { cat: cat, id: id }); });
      root.appendChild(go);
      root.appendChild(h('div', { class: 'btn-row' },
        (function () { var b = h('button', { type: 'button', class: 'btn-outline', text: saved ? '★ 관심 해제' : '☆ 관심' }); b.addEventListener('click', function () { toggleFav(ctx, item, cat, id); }); return b; })(),
        (function () { var b = h('button', { type: 'button', class: 'btn-outline', text: '상세보기' }); b.addEventListener('click', function () { ctx.navigate(detailRouteOf(cat), { cat: cat, id: id }); }); return b; })()));
      root.appendChild(h('div', { class: 'rows' },
        ui.row({ icon: 'pin', title: '다른 핀 선택', sub: '지도로 돌아가기', onClick: function () { ctx.back(); } })));
      return root;
    });
  }
  /* V6.0: 상세·카드에서 관심은 그 자리에서 바로 켜고 끈다 (저장 확인 화면을 거치지 않음) */
  function toggleFav(ctx, item, cat, id) {
    var entry = NK.favEntry(item);
    var on = store.toggleFavorite(entry);
    store.vibrate(12);
    ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
    if (app.refresh) app.refresh();
  }
  NK.toggleFav = toggleFav;
  S.pin = function (ctx) { return pinScreen(ctx, ctx.params.cat || 'facilities'); };
  S.parkpin = function (ctx) { return pinScreen(ctx, 'parking'); };

  /* ── 상세 (detail 템플릿 7종 + lesson/event/benefit/bizdetail) ── */
  function detailScreen(ctx, forcedCat) {
    var p = ctx.params || {};
    var cat = p.cat || forcedCat || 'facilities';
    var id = p.id || '';
    return data.findItem(cat, id).then(function (item) {
      if (!item) {
        return ui.state({ icon: 'pin', title: '자료를 찾을 수 없어요', desc: '주소가 바뀌었거나 자료에서 빠진 항목이에요.', actions: [{ label: '홈으로', primary: true, onClick: function () { app.switchTab('home'); } }] });
      }
      ctx.chrome({ title: item.name });
      var info = data.detailOf(item);
      var root = h('div');
      /* V6.0: 가짜 지도 일러스트 제거 → 실제 카카오맵 미니 뷰(좌표 있을 때) 또는 위치 정보 + 외부 지도 열기 */
      var placeLike = ['parking', 'toilets', 'shops', 'facilities', 'rental', 'energy', 'gas'].indexOf(item.cat) > -1;
      var url = info.url || item.raw.url || item.raw.website || '';
      var hasUrl = /^https?:\/\//i.test(url);
      var isEnergyPortal = item.cat === 'energy' && NK.v63 && NK.v63.portal('energy');
      /* v6-10: 최상단 주요 액션 — 위치가 있는 상세(화장실·주차장·공공시설·물품대여·에너지 등)는
         제목 바로 아래에 외부 지도(네이버 지도·카카오맵)와 원문/공식 안내를 먼저 두어 스크롤 없이 바로 누르게 한다. */
      root.appendChild(h('div', { class: 'detail-title', text: item.name }));
      if (placeLike && NK.v610) {
        /* 에너지바우처는 바로 아래 포털 블록이 지역까지 걸러 주므로 일반 '원문' 버튼은 겹쳐 넣지 않는다 */
        root.appendChild(NK.v610.mapActions(item, (hasUrl && !isEnergyPortal) ? { url: url, urlLabel: '원문 · 공식 안내' } : null));
      }
      /* 공식 포털을 지역 직링크로 못 여는 곳(에너지바우처)은 포털 안내·버튼을 상단으로 끌어올린다 */
      if (isEnergyPortal) root.appendChild(NK.v63.portalBlock(ctx, NK.v63.portal('energy'), { name: item.name }));
      if (placeLike && U.validCoords(item.lat, item.lng)) {
        /* v6.1: .map-canvas 를 호스트에 겹쳐 쓰지 않고 감싸는 상자(.v6-mini-map)로 — 내부 지도가 46vh로 커져 잘리던 것과 핀 밀림 수정 */
        var mapHost = h('div', { class: 'v6-mini-map map-host-rel', attrs: { 'aria-label': item.name + ' 위치 지도' } });
        root.appendChild(mapHost);
        var selfItem = { key: 'self:' + item.id, name: item.name, lat: item.lat, lng: item.lng };
        var minHandle = ui.mapView(mapHost, {
          center: [Number(item.lat), Number(item.lng)], zoom: 16, items: [selfItem], selectedKey: selfItem.key,
          onPick: function () { ctx.navigate('directions', { cat: item.cat, id: item.id }); },
          onFail: function () {
            mapHost.replaceChildren(h('div', { class: 'map-fallback' }, icon('pin'), h('span', { text: '지도를 불러오지 못했어요. 위의 네이버 지도·카카오맵 버튼으로 지도 앱에서 볼 수 있어요.' })));
          }
        });
        ctx.map(minHandle);
      } else if (placeLike) {
        var nomap = h('div', { class: 'card-box v6-nomap' }, h('strong', { text: '위치' }), h('p', { text: item.address || item.district || '주소 정보 없음' }));
        root.appendChild(nomap);
      }
      var summary = data.summaryOf(item);
      if (summary) root.appendChild(h('div', { class: 'info-box', text: summary }));
      var where = [];
      var area = data.areaOf(item.address) || item.district || '';
      if (area) where.push(area);
      if (item.raw.reference || info.updated) where.push('자료 기준 ' + (item.raw.reference || info.updated));
      if (where.length) root.appendChild(h('div', { class: 'info-box', text: where.join(' · ') }));
      if (NK.v41 && NK.v41.topExtras) {
        var top = NK.v41.topExtras(ctx, item);
        if (top) root.appendChild(top);
      }
      root.appendChild(h('div', { class: 'pad-bottom' }));

      if (!placeLike) {
        if (hasUrl) {
          var apply = h('button', { type: 'button', class: 'btn-primary', text: '공식 안내 및 신청' });
          apply.addEventListener('click', function () { ctx.navigate('external', { url: url, label: item.name }); });
          root.appendChild(apply);
        } else {
          var none = h('button', { type: 'button', class: 'btn-primary', text: '공식 안내 확인 (링크 없음)', disabled: true });
          root.appendChild(none);
        }
        root.appendChild(h('div', { class: 'pad-bottom' }));
      }
      var entry = NK.favEntry(item);
      var saved = store.isSaved(entry);
      var phoneRaw = item.raw.phone || item.raw.tel || '';
      if (!phoneRaw && item.raw.contact) { var pm = String(item.raw.contact).match(/[0-9][0-9\-() ]{6,}/); phoneRaw = pm ? pm[0] : ''; }
      var phone = U.cleanPhone(phoneRaw);
      var gridBtns = [];
      if (placeLike && phone) gridBtns.push(mkOutline('전화', false, function () { ctx.navigate('phone', { tel: phone, name: item.name }); }));
      gridBtns.push(mkOutline(saved ? '관심 해제' : '관심 저장', false, function () { toggleFav(ctx, item, item.cat, item.id); }));
      gridBtns.push(mkOutline('공유', false, function () { app.openSheet('share', { cat: item.cat, id: item.id }); }));
      /* v6.3: 에너지바우처 사용처는 공식 포털에 지역 직링크가 없어 시설명·주소를 복사해 조회 */
      /* v6-10: 에너지바우처도 지역·가맹점명 직링크가 되므로 직링크가 없을 때만 시설명 복사를 둔다 */
      if (item.cat === 'energy' && !(NK.v63 && NK.v63.portalDirect && NK.v63.portalDirect('energy'))) gridBtns.push(mkOutline('시설명 복사', false, function () { copyText(item.name, '복사했어요'); }));
      if (placeLike) gridBtns.push(mkOutline('주소 복사', false, function () { copyText(item.address || item.name, item.cat === 'energy' ? '복사했어요' : '주소를 복사했어요'); }));
      else if (phone) gridBtns.push(mkOutline('문의 전화', false, function () { ctx.navigate('phone', { tel: phone, name: item.name }); }));
      root.appendChild(h('div', { class: 'btn-grid' }, gridBtns));
      /* v6.5: 주유소 — 업체 사이트가 없으니 네이버·카카오에서 주유소명으로 검색 */
      if (item.cat === 'gas' && U.companySearchLinks) {
        var gs = U.companySearchLinks({ name: item.name, address: item.address });
        if (gs && gs.query) {
          var gasWebRow = h('div', { class: 'btn-row v62-websearch-row' });
          gasWebRow.appendChild(mkOutline('네이버에서 검색', false, function () { NK.openExternal(gs.naver); }));
          gasWebRow.appendChild(mkOutline('카카오에서 검색', false, function () { NK.openExternal(gs.kakao); }));
          root.appendChild(gasWebRow);
        }
      }

      /* 상세 섹션 */
      info.rows.forEach(function (sec) {
        var box = h('div', { class: 'detail-section' }, h('h3', { text: sec.title }));
        if (sec.rows && sec.rows.length) {
          var dl = h('dl', { class: 'kv' });
          sec.rows.forEach(function (r) {
            if (!r[1]) return;
            dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { text: String(r[1]) }));
          });
          if (dl.childNodes.length) box.appendChild(dl);
        }
        if (sec.bullets && sec.bullets.length) {
          var ul = h('ul', { class: 'bullets' });
          sec.bullets.forEach(function (line) {
            var parts = String(line).split(' · ');
            ul.appendChild(h('li', {}, h('span', { text: parts[0] }), parts.length > 1 ? h('span', { text: parts.slice(1).join(' · ') }) : null));
          });
          box.appendChild(ul);
        }
        if (sec.text) box.appendChild(h('div', { class: 'prose', text: sec.text }));
        root.appendChild(box);
      });

      var src = '출처: ' + (info.source || '공공데이터') + (info.updated ? ' · 기준일 ' + info.updated : '');
      root.appendChild(h('p', { class: 'source-line', text: src + (info.footnote ? '\n' + info.footnote : '') }));
      /* v6-10: 위치가 있는 상세는 '원문 · 공식 안내'가 이미 맨 위에 있어 아래 '원문 보기'는 중복이라 뺀다 */
      if (hasUrl && !(placeLike && NK.v610)) {
        var srcBtn = h('button', { type: 'button', class: 'btn-outline', text: '원문 보기' });
        srcBtn.addEventListener('click', function () { ctx.navigate('external', { url: url, label: item.name + ' 원문' }); });
        root.appendChild(srcBtn);
      }
      root.appendChild(h('div', { class: 'pad-bottom' }));
      return root;
    });
  }
  function mkOutline(text, primary, onClick) {
    var b = h('button', { type: 'button', class: primary ? 'btn-primary' : 'btn-outline', text: text });
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  NK.copyText = copyText;
  function copyText(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { ui.toast(msg || '복사했어요'); }).catch(function () { ui.toast('복사하지 못했어요'); });
    else {
      try { var ta = document.createElement('textarea'); ta.value = text; ta.className = 'sr-only'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); ui.toast(msg || '복사했어요'); } catch (e) { ui.toast('복사하지 못했어요'); }
    }
  }
  S.detail = function (ctx) { return detailScreen(ctx, 'facilities'); };
  S.parkdetail = function (ctx) { return detailScreen(ctx, 'parking'); };
  S.toiletdetail = function (ctx) { return detailScreen(ctx, 'toilets'); };
  S.shopdetail = function (ctx) { return detailScreen(ctx, 'shops'); };
  S.rentdetail = function (ctx) { return detailScreen(ctx, 'rental'); };
  S.energydetail = function (ctx) { return detailScreen(ctx, 'energy'); };
  S.spacedetail = function (ctx) { return detailScreen(ctx, 'facilities'); };
  S.lesson = function (ctx) { return detailScreen(ctx, 'classes'); };
  S.event = function (ctx) { return detailScreen(ctx, 'events'); };
  S.benefit = function (ctx) { return detailScreen(ctx, 'gov24'); };
  S.bizdetail = function (ctx) { return detailScreen(ctx, ctx.params.cat || 'business'); };

  /* ── 필터 시트 ── */
  SHEETS.filter = function (params, api) {
    var scope = params.scope || 'nearby';
    var base = Object.assign({ filter: 'all', free: false, open: false, sort: '', q: '' }, params.params || {});
    var draft = { filter: base.filter, free: base.free, open: base.open };
    var cat = params.cat || '';
    var hasCats = scope === 'nearby' || scope === 'results';
    function paintFilter() {
      ui.openSheet({
        title: '필터',
        build: function (body) {
          if (hasCats && scope === 'nearby') {
            body.appendChild(h('p', { class: 'note', text: '분류' }));
            var wrap = h('div', { class: 'chips-wrap' });
            ['all'].concat(CAT_ORDER).forEach(function (key) {
              var b = h('button', { type: 'button', text: CAT_LABEL[key], attrs: { 'aria-pressed': String(draft.filter === key) } });
              b.addEventListener('click', function () { draft.filter = key; paintFilter(); });
              wrap.appendChild(b);
            });
            body.appendChild(wrap);
          }
          body.appendChild(ui.checkRow({ icon: 'tag', title: '무료만', sub: '무료 여부가 명시된 장소만 포함', kind: 'switch', checked: draft.free, role: 'switch', onClick: function () { draft.free = !draft.free; paintFilter(); } }));
          body.appendChild(ui.checkRow({ icon: 'time', title: '운영 중만', sub: '영업시간과 휴무일이 확인된 경우만', kind: 'switch', checked: draft.open, role: 'switch', onClick: function () { draft.open = !draft.open; paintFilter(); } }));
          body.appendChild(h('div', { class: 'pad-bottom' }));
          var row = h('div', { class: 'btn-row' });
          var reset = h('button', { type: 'button', class: 'btn-outline', text: '초기화' });
          reset.addEventListener('click', function () {
            store.saveFilter({ freeOnly: false, openOnly: false, sort: store.readFilter().sort || 'distance' });
            api.commit(function () { app.push(scope === 'cat' ? LIST_OF[cat] || 'list' : 'list', {}); });
          });
          row.appendChild(reset);
          var apply = h('button', { type: 'button', class: 'btn-primary', text: '적용' });
          apply.addEventListener('click', function () {
            var next = Object.assign({}, base, draft, { sort: base.sort || store.readFilter().sort || 'distance' });
            var out = paramsOf(next);
            api.commit(function () {
              if (scope === 'cat') app.replace(LIST_OF[cat] || 'list', out);
              else if (scope === 'results') app.replace('results', Object.assign({ q: base.q || '' }, out.q ? { q: base.q } : {}));
              else app.replace('list', out);
            });
            ui.toast('필터를 적용했어요');
          });
          row.appendChild(apply);
          body.appendChild(row);
        }
      });
      ui._sheetName = 'filter';
    }
    paintFilter();
  };

  /* ── 정렬 시트 ── */
  SHEETS.sort = function (params, api) {
    var cur = (params.params && params.params.sort) || store.readFilter().sort || 'distance';
    var hasGps = Boolean(data.origin());
    ui.openSheet({
      title: '정렬',
      build: function (body) {
        [['distance', '거리순', hasGps ? '현위치에서 가까운 순' : '내 위치를 켜야 실제 거리로 정렬해요'], ['name', '이름순', '한글 이름 가나다순'], ['latest', '최신순', '자료 수정일이 최근인 순']].forEach(function (o) {
          var disabled = o[0] === 'distance' && !hasGps && params.route !== 'list';
          body.appendChild(ui.checkRow({
            icon: 'sort', title: o[1], sub: o[2], checked: cur === o[0], role: 'radio',
            onClick: function () {
              if (o[0] === 'distance' && !hasGps) { ui.toast('내 위치를 켜야 실제 거리로 정렬할 수 있어요'); }
              var f = store.readFilter(); f.sort = o[0]; store.saveFilter(f);
              var next = Object.assign({}, params.params || {}, { sort: o[0] });
              api.commit(function () { app.replace(params.route || 'list', next); });
            }
          }));
        });
      }
    });
  };
})();
