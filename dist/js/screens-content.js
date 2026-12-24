/* 동네콕 V4 — 행사·강좌·지원사업·관심·관심 소식 설정 시트 */
(function () {
  var NK = window.NK;
  NK.screens = NK.screens || {}; NK.sheets = NK.sheets || {}; NK.app = NK.app || {};
  var h = NK.h, icon = NK.icon, U = NK.util, ui = NK.ui, data = NK.data, store = NK.store, app = NK.app;
  var S = NK.screens, SHEETS = NK.sheets;

  function note(text) { return h('p', { class: 'note', text: text }); }
  function errState(ctx) { return ui.state({ icon: 'warning', title: '작업을 마치지 못했어요', desc: '자료를 불러오지 못했어요. 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }); }
  function mkBtn(text, cls, onClick) { var b = h('button', { type: 'button', class: cls, text: text }); if (onClick) b.addEventListener('click', onClick); return b; }
  function scopeNote(res, host, extra) {
    if (res.note) host.appendChild(h('p', { class: 'note', text: res.note + (extra ? ' · ' + extra : '') }));
  }

  /* ── 행사·강좌 허브 ── */
  S.events = function (ctx) {
    var root = h('div', { class: 'rows' });
    function bigRow(title, sub, artKey, onClick) {
      var b = h('button', { type: 'button', class: 'link-row big' },
        h('span', { class: 'row-art' }, ui.art(artKey)),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: title }), h('span', { class: 'row-sub', text: sub })),
        icon('arrow', 'chev'));
      b.addEventListener('click', onClick);
      return b;
    }
    root.appendChild(bigRow('우리 동네 행사', '축제와 지역 소식', 'events', function () { ctx.navigate('festival'); }));
    root.appendChild(bigRow('강좌·체험', '교육과 문화 프로그램', 'support', function () { ctx.navigate('classes'); }));
    root.appendChild(ui.row({ icon: 'calendar', title: '무료 행사', onClick: function () { ctx.navigate('freeevents'); } }));
    root.appendChild(ui.row({ icon: 'calendar', title: '무료 강좌', onClick: function () { ctx.navigate('freeclass'); } }));
    root.appendChild(ui.row({ icon: 'pin', title: '공간 대관', onClick: function () { ctx.navigate('spaces'); } }));
    return root;
  };

  /* ── 우리 동네 행사 / 예정 행사 / 행사 지도 / 무료 행사 ── */
  function eventRow(ctx, it, res) {
    var r = it.raw;
    var when = [U.dotDate(r.start), r.end && r.end !== r.start ? U.dotDate(r.end) : ''].filter(Boolean).join(' ~ ');
    var sub = [when, r.venue || data.areaOf(it.address) || it.district].filter(Boolean).join(' · ');
    return ui.row({
      icon: 'calendar', title: it.name, sub: sub,
      onClick: function () { ctx.navigate('event', { cat: 'events', id: it.id }); }
    });
  }
  function eventsList(ctx, mode) {
    var root = h('div');
    var top = h('div'); root.appendChild(top);
    if (mode !== 'free') {
      root.appendChild(ui.seg([{ key: 'now', label: '진행 중' }, { key: 'upcoming', label: '예정' }, { key: 'map', label: '지도' }], mode === 'upcoming' ? 'upcoming' : 'now', function (key) {
        if (key === 'map') ctx.navigate('eventmap');
        else if (key === 'upcoming') ctx.navigate('upcoming');
        else ctx.replace('festival', {});
      }, '행사 보기'));
    } else root.appendChild(ui.guide('비용이 무료로 명시된 행사만 모았어요.'));
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    var t = U.todayKst();
    return data.scoped('events', {}).then(function (res) {
      var items = res.items.filter(function (it) {
        var r = it.raw;
        if (mode === 'free' && r.cost !== 'free') return false;
        if (mode === 'upcoming') return (r.start || '') > t;
        if (mode === 'now') return (!r.end || r.end >= t) && (!r.start || r.start <= t);
        return true;
      });
      items.sort(function (a, b) { return String(mode === 'upcoming' ? a.raw.start : (a.raw.end || '9999')).localeCompare(String(mode === 'upcoming' ? b.raw.start : (b.raw.end || '9999'))); });
      scopeNote(res, top, items.length + '건');
      if (!items.length) {
        list.appendChild(ui.state({ icon: 'calendar', title: mode === 'upcoming' ? '예정된 행사가 없어요' : (mode === 'free' ? '무료 행사가 없어요' : '진행 중인 행사가 없어요'), desc: store.regionLabel() + ' 기준으로 찾은 행사가 없어요. 다른 지역을 골라 보세요.', actions: [{ label: '지역 변경', primary: true, onClick: function () { ctx.navigate('region'); } }] }));
        return root;
      }
      status.textContent = (store.regionLabel() + ' · ' + items.length + '건' + (res.scope === 'province' && store.district ? ' (' + store.fullName(store.region) + ' 전체)' : ''));
      items.slice(0, 100).forEach(function (it) { list.appendChild(eventRow(ctx, it, res)); });
      if (items.length > 100) list.appendChild(note('상위 100건만 보여 드려요.'));
      if (mode === 'now') {
        var b = mkBtn('무료 행사 보기', 'btn-outline', function () { ctx.navigate('freeevents'); });
        list.appendChild(h('div', { class: 'pad-bottom' })); list.appendChild(b);
      }
      return root;
    }).catch(function () { list.replaceChildren(errState(ctx)); return root; });
  }
  S.festival = function (ctx) { return eventsList(ctx, 'now'); };
  S.upcoming = function (ctx) { return eventsList(ctx, 'upcoming'); };
  S.freeevents = function (ctx) { return eventsList(ctx, 'free'); };

  S.eventmap = function (ctx) {
    var root = h('div');
    var mapHost = h('div'); root.appendChild(mapHost);
    var list = h('div', { class: 'rows' }); root.appendChild(list);
    var btnRow = h('div', { class: 'btn-row' }); root.appendChild(btnRow);
    btnRow.appendChild(mkBtn('목록으로', 'btn-outline', function () { ctx.navigate('festival'); }));
    return data.scoped('events', {}).then(function (res) {
      var items = res.items;
      var withCoords = items.filter(function (it) { return U.validCoords(it.lat, it.lng); }).slice(0, 80);
      if (!withCoords.length) {
        mapHost.replaceChildren(ui.state({ icon: 'calendar', title: '지도에 표시할 행사가 없어요', desc: '좌표가 있는 행사가 아직 없어요.', actions: [{ label: '목록으로', primary: true, onClick: function () { ctx.navigate('festival'); } }] }));
        return root;
      }
      ctx.chrome({ title: '행사 지도' });
      var handle = ui.mapView(mapHost, {
        center: [Number(withCoords[0].lat), Number(withCoords[0].lng)], zoom: 10, items: withCoords,
        onFail: function () { mapHost.replaceChildren(ui.state({ icon: 'warning', title: '지도 연결 실패', desc: '지도를 불러오지 못했어요. 목록 보기는 계속 사용할 수 있어요.', actions: [{ label: '목록으로', primary: true, onClick: function () { ctx.navigate('festival'); } }] })); },
        onPick: function (it) { ctx.navigate('event', { cat: 'events', id: it.id }); }
      });
      ctx.map(handle);
      withCoords.slice(0, 10).forEach(function (it) { list.appendChild(eventRow(ctx, it, res)); });
      return root;
    }).catch(function () { mapHost.replaceChildren(errState(ctx)); return root; });
  };

  /* ── 강좌·체험 ── */
  function classRow(ctx, it) {
    var r = it.raw;
    var statusText = data.classStatus(r);
    var fee = Number(r.fee) === 0 ? '무료' : (isFinite(Number(r.fee)) ? U.won(r.fee) : '수강료 확인');
    return ui.row({
      icon: 'calendar', title: it.name,
      sub: [statusText, r.institution, fee].filter(Boolean).join(' · '),
      onClick: function () { ctx.navigate('lesson', { cat: 'classes', id: it.id }); }
    });
  }
  function classesList(ctx, mode) {
    var p = ctx.params || {};
    var root = h('div');
    var top = h('div'); root.appendChild(top);
    root.appendChild(ui.seg([{ key: 'open', label: '모집 중' }, { key: 'free', label: '무료' }, { key: 'filter', label: '필터' }], mode === 'free' ? 'free' : 'open', function (key) {
      if (key === 'free') ctx.navigate('freeclass', {});
      else if (key === 'filter') ctx.navigate('classfilter', {});
      else ctx.replace('classes', p.dateFrom ? { from: p.dateFrom, to: p.dateTo || '' } : {});
    }, '강좌 보기'));
    if (p.from || p.to) {
      var filterChips = h('div', { class: 'chips-wrap' }, h('span', { class: 'note', text: '기간: ' + (p.from || '') + ' ~ ' + (p.to || '') }));
      root.appendChild(filterChips);
    }
    if (mode === 'free') root.appendChild(ui.guide('수강료가 0원으로 확인된 강좌만 모았어요.'));
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    var t = U.todayKst();
    function pick(items) {
      return items.filter(function (it) {
        var r = it.raw;
        if (mode === 'free' && Number(r.fee) !== 0) return false;
        if (mode !== 'free') {
          var open = data.classStatus(r) === '접수 중' || data.classStatus(r) === '접수 예정';
          if (!open) return false;
        }
        if (p.from && r.end && r.end < p.from) return false;
        if (p.to && r.start && r.start > p.to) return false;
        return true;
      });
    }
    return data.scoped('classes', {}).then(function (res) {
      var items = pick(res.items);
      var usedRes = res;
      /* 고른 동네에 조건을 맞는 강좌가 없으면 시·도 전체에서 다시 찾아 본다 */
      if (!items.length && store.district) {
        return data.scoped('classes', { district: '' }).then(function (prov) {
          var provItems = pick(prov.items);
          if (provItems.length) {
            usedRes = prov;
            usedRes.note = store.regionLabel() + '에 조건에 맞는 강좌가 없어 ' + store.fullName(store.region) + ' 전체에서 찾았어요';
            return paintClasses(root, top, status, list, ctx, mode, p, provItems, usedRes);
          }
          return paintClasses(root, top, status, list, ctx, mode, p, items, usedRes);
        });
      }
      return paintClasses(root, top, status, list, ctx, mode, p, items, usedRes);
    }).catch(function () { list.replaceChildren(errState(ctx)); return root; });
  }
  function paintClasses(root, top, status, list, ctx, mode, p, items, res) {
    items.sort(function (a, b) { return String(a.raw.closes || a.raw.end || '9999').localeCompare(String(b.raw.closes || b.raw.end || '9999')); });
    scopeNote(res, top, items.length + '건');
    if (!items.length) {
      list.appendChild(ui.state({ icon: 'calendar', title: mode === 'free' ? '무료 강좌가 없어요' : '모집 중인 강좌가 없어요', desc: '조건에 맞는 강좌가 없어요. 필터를 바꾸거나 다른 지역을 골라 보세요.', actions: [{ label: '필터 열기', primary: true, onClick: function () { ctx.navigate('classfilter'); } }] }));
      return root;
    }
    status.textContent = (store.district && res.scope === 'province' ? store.fullName(store.region) + ' 전체' : store.regionLabel()) + ' · ' + items.length + '개';
    items.slice(0, 100).forEach(function (it) { list.appendChild(classRow(ctx, it)); });
    if (items.length > 100) list.appendChild(note('상위 100개만 보여 드려요. 필터로 기간을 좁혀 보세요.'));
    return root;
  }
  S.classes = function (ctx) { return classesList(ctx, 'open'); };
  S.freeclass = function (ctx) { return classesList(ctx, 'free'); };

  S.classfilter = function (ctx) {
    var root = h('div');
    var draft = { openOnly: true, free: false };
    function paint() {
      root.replaceChildren();
      root.appendChild(ui.guide('모집 중인 강좌 위주로 찾아요. 기간을 고르면 그 안에 열리는 강좌만 보여 드려요.'));
      root.appendChild(h('div', { class: 'rows' },
        ui.checkRow({ icon: 'calendar', title: '접수 중만', sub: '지금 접수 중이거나 곧 접수하는 강좌', kind: 'switch', checked: draft.openOnly, role: 'switch', onClick: function () { draft.openOnly = !draft.openOnly; paint(); } }),
        ui.row({ icon: 'calendar', title: '무료 강좌', sub: '수강료 0원 강좌만 보기', onClick: function () { ctx.navigate('freeclass', {}); } }),
        ui.row({ icon: 'time', title: '기간 선택', sub: '이번 주 · 이번 달 · 직접 입력', onClick: function () { ctx.navigate('dates'); } })));
      root.appendChild(h('div', { class: 'pad-bottom' }));
      var apply = h('button', { type: 'button', class: 'btn-primary', text: '적용' });
      apply.addEventListener('click', function () { ui.toast('강좌 조건을 적용했어요'); ctx.navigate('classes', {}); });
      root.appendChild(apply);
    }
    paint();
    return root;
  };
  S.dates = function (ctx) {
    var root = h('div');
    root.appendChild(ui.guide('지역 시간 기준으로 이번 주나 이번 달을 고르거나, 시작일과 종료일을 직접 입력하세요.'));
    var from = h('input', { class: 'field', type: 'date', attrs: { 'aria-label': '시작일' } });
    var to = h('input', { class: 'field', type: 'date', attrs: { 'aria-label': '종료일' } });
    var msg = h('p', { class: 'note' });
    root.appendChild(h('label', { class: 'note', text: '직접 입력' }));
    root.appendChild(from); root.appendChild(h('div', { class: 'pad-bottom' })); root.appendChild(to);
    root.appendChild(msg);
    root.appendChild(h('div', { class: 'pad-bottom' }));
    var applyBtn = h('button', { type: 'button', class: 'btn-primary', text: '기간 적용' });
    applyBtn.disabled = true;
    function check() {
      if (from.value && to.value && from.value > to.value) { msg.textContent = '시작일이 종료일보다 늦어요. 날짜를 바꿔 주세요.'; applyBtn.disabled = true; return false; }
      msg.textContent = ''; applyBtn.disabled = !(from.value || to.value); return true;
    }
    from.addEventListener('change', check); to.addEventListener('change', check);
    applyBtn.addEventListener('click', function () { if (!check()) return; ctx.navigate('classes', { from: from.value, to: to.value }); });
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'calendar', title: '이번 주', sub: '지역 시간 기준 이번 주', onClick: function () { ctx.navigate('classes', weekRange()); } }),
      ui.row({ icon: 'calendar', title: '이번 달', sub: '이번 달에 열리는 강좌', onClick: function () { ctx.navigate('classes', monthRange()); } })));
    root.appendChild(applyBtn);
    return root;
  };
  function kstDate(offsetDays) {
    var d = new Date(Date.now() + 9 * 3600000 + (offsetDays || 0) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  function weekRange() {
    var d = new Date(Date.now() + 9 * 3600000);
    var dow = d.getUTCDay();
    var monday = -((dow + 6) % 7);
    return { from: kstDate(monday), to: kstDate(monday + 6) };
  }
  function monthRange() { var t = kstDate(0); return { from: t.slice(0, 7) + '-01', to: t.slice(0, 7) + '-31' }; }

  /* ── 지원사업 허브 ── */
  S.support = function (ctx) {
    return h('div', { class: 'rows' },
      ui.row({ icon: 'tag', title: '개인 혜택', sub: '정부24', onClick: function () { ctx.navigate('gov'); } }),
      ui.row({ icon: 'tag', title: '사업자·기관 지원', sub: '기업마당 공고', onClick: function () { ctx.navigate('business'); } }),
      ui.row({ icon: 'pin', title: '직업 훈련', sub: '고용24 모집 과정', onClick: function () { ctx.navigate('training'); } }),
      ui.row({ icon: 'pin', title: '에너지바우처', sub: '가맹점 찾기', onClick: function () { ctx.navigate('energy'); } }));
  };

  /* ── 개인 혜택 (gov) ── */
  function youthMatch(it) {
    var s = it.search || '';
    var hay = [it.name, it.raw.summary, it.raw.target, it.raw.content].filter(Boolean).join(' ');
    var ja = String(it.raw.ja || '').split(',').map(function (x) { return x.trim(); });
    return ja.indexOf('0404') > -1 || /1인\s*가구|독거/.test(hay) || /청년/.test(hay);
  }
  function situationMatch(it) {
    var s = store.readSituation();
    var hay = [it.name, it.raw.summary, it.raw.target, it.raw.content, it.raw.field].filter(Boolean).join(' ');
    var ja = String(it.raw.ja || '').split(',').map(function (x) { return x.trim(); });
    var tests = [];
    if (s.youth) tests.push(function () { return /청년|대학생|취업|구직|실업/.test(hay) || ['0327', '0317', '0318', '0319', '0320'].some(function (c) { return ja.indexOf(c) > -1; }); });
    if (s.single) tests.push(function () { return ja.indexOf('0404') > -1 || /1인\s*가구|독거|단독/.test(hay); });
    if (s.senior) tests.push(function () { return /중장년|어르신|노인|기초연금|장기요양|40세|50세|60세/.test(hay) || /중장년/.test(hay); });
    if (s.biz) tests.push(function () { return /소상공인|자영업|사업자|창업|점포|전통시장/.test(hay) || ['1101', '1102', '1103', '1201', '1202', '1299'].some(function (c) { return ja.indexOf(c) > -1; }); });
    if (!tests.length) return true;
    /* 같은 종류 합집합, 다른 종류 교집합은 항목별 판정이 어려워 하나라도 맞으면 포함하고 라벨로 표시 */
    return tests.some(function (t) { return t(); });
  }
  S.gov = function (ctx) {
    var p = ctx.params || {};
    var mode = p.mode === 'youth' ? 'youth' : (p.mode === 'situation' ? 'situation' : 'all');
    var q = p.q || '';
    var root = h('div');
    var field = h('input', { type: 'search', placeholder: '사업명 검색', attrs: { 'aria-label': '사업명 검색' } });
    field.value = q;
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
    root.appendChild(ui.seg([{ key: 'all', label: '전체' }, { key: 'youth', label: '청년' }, { key: 'situation', label: '조건 선택' }], mode, function (key) {
      if (key === 'situation') ctx.navigate('situation');
      else if (key === 'youth') ctx.navigate('youth');
      else ctx.replace('gov', {});
    }, '개인 혜택 보기'));
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    var timer = U.debounce(function () { ctx.replace('gov', Object.assign({}, mode === 'all' ? {} : { mode: mode }, field.value.trim() ? { q: field.value.trim() } : {})); }, 250);
    field.addEventListener('input', timer);
    return data.scoped('gov24', {}).then(function (res) {
      var items = res.items.filter(function (it) {
        if (q && (it.name + ' ' + (it.raw.summary || '')).toLowerCase().indexOf(q.toLowerCase()) < 0) return false;
        if (mode === 'youth' && !youthMatch(it)) return false;
        if (mode === 'situation' && !situationMatch(it)) return false;
        return true;
      });
      items.sort(function (a, b) { var da = U.dday(a.raw.endDate), db = U.dday(b.raw.endDate); return (da === null ? 9999 : da) - (db === null ? 9999 : db); });
      scopeNote(res, root, items.length + '건');
      if (!items.length) {
        list.appendChild(ui.state({ icon: 'tag', title: q ? '검색 결과 없음' : '표시할 혜택이 없어요', desc: q ? '“' + q + '”와 일치하는 사업이 없어요. 다른 검색어를 입력해 보세요.' : '이 조건에 맞는 지원사업이 없어요. 조건을 바꿔 보세요.', actions: mode === 'all' ? [] : [{ label: '조건 변경', primary: true, onClick: function () { ctx.navigate('situation'); } }] }));
        return root;
      }
      status.textContent = store.regionLabel() + ' · ' + items.length + '건' + (res.scope === 'province' && store.district ? ' (' + store.fullName(store.region) + ' 전체 포함)' : '');
      items.slice(0, 100).forEach(function (it) {
        list.appendChild(ui.row({ icon: 'tag', title: it.name, sub: data.gov24Deadline(it.raw) + (it.raw.org ? ' · ' + it.raw.org : ''), onClick: function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); } }));
      });
      if (items.length > 100) list.appendChild(note('상위 100건만 보여 드려요. 사업명으로 검색하거나 조건을 골라 보세요.'));
      return root;
    }).catch(function () { list.replaceChildren(errState(ctx)); return root; });
  };
  S.situation = function (ctx) {
    var draft = store.readSituation();
    var root = h('div');
    root.appendChild(ui.guide('해당하는 상황을 고르면 그 상황에 맞는 지원사업을 골라 보여 드려요. 자격 확정은 기관 안내로 확인해 주세요.'));
    var list = h('div', { class: 'rows' });
    var defs = [['youth', '청년', '만 19~39세 청년·대학생·구직자 대상'], ['single', '1인 가구', '혼자 사는 가구 대상'], ['senior', '중장년', '40~60대 중장년·어르신 대상'], ['biz', '자영업자', '소상공인·자영업·창업 준비 대상']];
    function paint() {
      list.replaceChildren();
      defs.forEach(function (d) {
        list.appendChild(ui.checkRow({ icon: 'tag', title: d[1], sub: d[2], checked: draft[d[0]], onClick: function () { draft[d[0]] = !draft[d[0]]; store.saveSituation(draft); paint(); } }));
      });
    }
    paint();
    root.appendChild(list);
    root.appendChild(h('div', { class: 'pad-bottom' }));
    var row = h('div', { class: 'btn-row' });
    row.appendChild(mkBtn('초기화', 'btn-outline', function () { draft = { youth: false, single: false, senior: false, biz: false }; store.saveSituation(draft); paint(); ctx.navigate('gov', {}); }));
    var go = mkBtn('결과 보기', 'btn-primary', function () {
      var any = draft.youth || draft.single || draft.senior || draft.biz;
      if (!any) { ui.toast('상황을 하나 이상 골라 주세요'); return; }
      if (draft.youth || draft.single) ctx.navigate('youth', {}); else ctx.navigate('gov', { mode: 'situation' });
    });
    row.appendChild(go);
    root.appendChild(row);
    return root;
  };
  S.youth = function (ctx) {
    var root = h('div');
    root.appendChild(ui.guide('청년·1인 가구 조건에 맞는 지원사업을 모았어요. 실제 자격은 기관 안내로 확인해 주세요.'));
    root.appendChild(h('div', { class: 'btn-row single' }, mkBtn('조건 변경', 'btn-outline', function () { ctx.navigate('situation'); })));
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    return data.scoped('gov24', {}).then(function (res) {
      var items = res.items.filter(youthMatch).sort(function (a, b) { var da = U.dday(a.raw.endDate), db = U.dday(b.raw.endDate); return (da === null ? 9999 : da) - (db === null ? 9999 : db); });
      if (!items.length) { list.appendChild(ui.state({ icon: 'tag', title: '청년 1인 가구 혜택이 없어요', desc: '조건에 맞는 지원사업이 없어요. 조건을 바꿔 보세요.', actions: [{ label: '조건 변경', primary: true, onClick: function () { ctx.navigate('situation'); } }] })); return root; }
      status.textContent = store.regionLabel() + ' · ' + items.length + '건';
      items.slice(0, 100).forEach(function (it) {
        list.appendChild(ui.row({ icon: 'tag', title: it.name, sub: data.gov24Deadline(it.raw) + (it.raw.org ? ' · ' + it.raw.org : ''), onClick: function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); } }));
      });
      return root;
    }).catch(function () { list.replaceChildren(errState(ctx)); return root; });
  };

  /* ── 사업자·기관 지원 / 직업 훈련 ── */
  S.business = function (ctx) {
    var q = ctx.params.q || '';
    var root = h('div');
    var field = h('input', { type: 'search', placeholder: '사업명 검색', attrs: { 'aria-label': '사업명 검색' } });
    field.value = q;
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    var timer = U.debounce(function () { ctx.replace('business', field.value.trim() ? { q: field.value.trim() } : {}); }, 250);
    field.addEventListener('input', timer);
    return data.scoped('business', {}).then(function (res) {
      var items = res.items.filter(function (it) { return !q || (it.name + ' ' + (it.raw.summary || '')).toLowerCase().indexOf(q.toLowerCase()) > -1; });
      scopeNote(res, root, items.length + '건');
      if (!items.length) { list.appendChild(ui.state({ icon: 'tag', title: q ? '검색 결과 없음' : '표시할 공고가 없어요', desc: '조건에 맞는 사업 공고가 없어요.' })); return root; }
      status.textContent = (store.regionLabel() + ' · ' + items.length + '건');
      items.slice(0, 100).forEach(function (it) {
        var r = it.raw;
        list.appendChild(ui.row({ icon: 'tag', title: it.name, sub: [r.agency || r.ministry, r.applyPeriod || (r.end ? '~' + r.end : '')].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('bizdetail', { cat: 'business', id: it.id }); } }));
      });
      return root;
    }).catch(function () { list.replaceChildren(errState(ctx)); return root; });
  };
  S.training = function (ctx) {
    var root = h('div');
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    return data.scoped('training', {}).then(function (res) {
      var items = res.items.filter(function (it) { return it.raw.status !== '모집마감'; }).slice(0, 100);
      scopeNote(res, root, items.length + '건');
      if (!items.length) { list.appendChild(ui.state({ icon: 'tag', title: '표시할 훈련 과정이 없어요', desc: '모집 중인 직업 훈련 과정이 없어요.' })); return root; }
      status.textContent = store.regionLabel() + ' · ' + items.length + '건';
      items.forEach(function (it) {
        var r = it.raw;
        list.appendChild(ui.row({ icon: 'calendar', title: it.name, sub: [r.institution, r.status, r.start ? U.dotDate(r.start) + ' 시작' : ''].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('bizdetail', { cat: 'training', id: it.id }); } }));
      });
      return root;
    }).catch(function () { list.replaceChildren(errState(ctx)); return root; });
  };

  /* ── 관심 목록 (fav / favnews / favsupport) ── */
  function favRouteOf(entry) {
    if (entry.route) return entry.route;
    var map = { gov24: 'benefit', classes: 'lesson', events: 'event', parking: 'parkdetail', toilets: 'toiletdetail', shops: 'shopdetail', facilities: 'detail', rental: 'rentdetail', energy: 'energydetail', business: 'bizdetail', training: 'bizdetail' };
    return map[entry.source || ''] || (entry.kind === 'gov24' ? 'benefit' : 'detail');
  }
  function favScreen(ctx, forcedTab) {
    var tab = forcedTab || ctx.params.tab || 'place';
    ctx.chrome({ back: true });
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'place', label: '장소' }, { key: 'event', label: '행사' }, { key: 'support', label: '지원' }], tab, function (key) {
      if (key === 'place') ctx.replace('fav', {});
      else if (key === 'event') ctx.replace('favnews', {});
      else ctx.replace('favsupport', {});
    }, '관심 항목 종류'));
    var list = h('div', { class: 'fav-list' });
    root.appendChild(list);
    var all = store.readFavorites();
    var rows = all.filter(function (f) { return store.savedKind(f) === tab; });
    if (!rows.length) {
      root.appendChild(ui.state({ icon: 'heart', title: '관심 항목이 없어요', desc: tab === 'place' ? '장소 상세나 핀 카드에서 관심 저장을 누르면 여기에 모여요.' : (tab === 'event' ? '행사·강좌 상세에서 관심 저장을 누르면 여기에 모여요.' : '지원사업 상세에서 관심 저장을 누르면 여기에 모여요.'), actions: [{ label: tab === 'support' ? '지원사업 보기' : (tab === 'event' ? '행사·강좌 보기' : '주변 지도 보기'), primary: true, onClick: function () { ctx.navigate(tab === 'support' ? 'support' : (tab === 'event' ? 'events' : 'map')); } }] }));
      return root;
    }
    rows.forEach(function (f) {
      var key = store.favKey(f);
      var nameBtn = h('button', { type: 'button', class: 'fav-name', text: f.name || '(이름 없는 항목)' });
      nameBtn.addEventListener('click', function () {
        if (f.route) ctx.navigate(f.route, { cat: f.source || 'facilities', id: f.id });
        else if (f.kind === 'gov24' || f.source === 'gov24') ctx.navigate('benefit', { cat: 'gov24', id: f.id });
        else ctx.navigate('detail', { cat: f.source || 'facilities', id: f.id });
      });
      var star = h('button', { type: 'button', class: 'fav-star filled', aria: { label: (f.name || '항목') + ' 관심 해제' } }, icon('star', null, true));
      star.addEventListener('click', function () { ctx.navigate('unsave', { cat: f.source || 'facilities', id: f.id, name: f.name || '', from: 'fav' }); });
      list.appendChild(h('div', { class: 'fav-pair' }, nameBtn, star));
    });
    root.appendChild(h('p', { class: 'note', text: '기기에만 저장 · 로그인 없이 이 브라우저에 보관해요 (관심 ' + all.length + '개)' }));
    return root;
  }
  S.fav = function (ctx) { return favScreen(ctx, ctx.params.tab === 'event' ? 'event' : (ctx.params.tab === 'support' ? 'support' : 'place')); };
  S.favnews = function (ctx) { return favScreen(ctx, 'event'); };
  S.favsupport = function (ctx) { return favScreen(ctx, 'support'); };

  /* ── 관심 소식 설정 시트 ── */
  SHEETS.prefs = function (params, api) {
    var topics = ['events', 'support', 'shops', 'facilities', 'parking'];
    var draft;
    if (params && params.keepDraft && NK.draftNews) {
      draft = NK.draftNews;
    } else {
      var cur = store.readNews();
      draft = { configured: true, topics: cur.topics.slice(), order: cur.order.slice(), show: cur.show };
      topics.forEach(function (t) { if (draft.order.indexOf(t) < 0) draft.order.push(t); });
      NK.draftNews = draft;
    }
    function paint() {
      ui.openSheet({
        title: '관심 소식 설정',
        build: function (body) {
          body.appendChild(h('p', { class: 'note', text: '홈 관심 소식에 보여 줄 주제를 골라요. 다 뺄 수도 있고, 고르지 않으면 지역 주요 소식을 보여 해요.' }));
          topics.forEach(function (t) {
            body.appendChild(ui.checkRow({
              icon: t === 'events' ? 'calendar' : (t === 'support' ? 'tag' : 'pin'),
              title: data.topicLabel(t),
              checked: draft.topics.indexOf(t) > -1,
              onClick: function () {
                var i = draft.topics.indexOf(t);
                if (i > -1) draft.topics.splice(i, 1); else draft.topics.push(t);
                paint();
              }
            }));
          });
          body.appendChild(ui.checkRow({ icon: 'pin', title: '소식 순서 변경', kind: 'chevron', checked: false, onClick: function () {
            NK.draftNews = draft;
            app.closeSheetSilent();
            app.push('order', {});
          } }));
          body.appendChild(ui.checkRow({ icon: 'pin', title: '홈에서 소식 보기', kind: 'switch', checked: draft.show, role: 'switch', onClick: function () { draft.show = !draft.show; paint(); } }));
          body.appendChild(h('div', { class: 'pad-bottom' }));
          var save = h('button', { type: 'button', class: 'btn-primary', text: '저장하기' });
          save.addEventListener('click', function () {
            store.saveNews({ topics: draft.topics.slice(), order: draft.order.slice(), show: draft.show });
            NK.draftNews = null;
            api.commit(function () { app.switchTab('home'); ui.toast('관심 소식 설정을 저장했어요'); });
          });
          body.appendChild(save);
        }
      });
      ui._sheetName = 'prefs';
    }
    paint();
  };
})();
