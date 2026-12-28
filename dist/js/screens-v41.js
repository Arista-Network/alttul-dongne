/* 동네콕 V4.1 — V4.1 추가 화면·기능
   - 알림 상태 보강(새 소식 알림 화면·권한 안내·Android 관심 알림)
   - 개인화 복원: 관심 키워드, 내 조건(나의 상황), 혜택 변경 내역(NEW/변경), 홈 주제 설정(관심 소식 설정)
   - 주요 제도 매뉴얼 · 이용처 찾기(아이돌봄·문화누리·스포츠강좌 목록/지도)
   - 착한가격 비교(최대 2곳)·메뉴 예산·가격순·관심 업소·결제수단
   - 공공시설 예약·신청 카드, 에너지바우처 카드사 필터, 행사·강좌 추천, 물품 대여 전국 검색 */
(function () {
  var NK = window.NK, h = NK.h, icon = NK.icon, U = NK.util, ui = NK.ui, data = NK.data, store = NK.store;
  var app = NK.app = NK.app || {};
  NK.screens = NK.screens || {}; NK.sheets = NK.sheets || {};
  var S = NK.screens, SHEETS = NK.sheets;
  var doc = window;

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

  /* ══════════════ 알림(개인화) 계산: 관심 키워드·내 조건·즐겨찾기 변경 ══════════════ */
  var alertState = { fresh: {}, changed: {}, freshCount: 0, changedCount: 0, total: 0, ready: false, at: 0, seq: 0, promise: null };

  function jaCodesOf(b) {
    var set = {};
    String((b && b.ja) || '').split(',').forEach(function (v) { v = v.trim(); if (v) set[v] = 1; });
    if (set['0322']) Object.keys(set).forEach(function (c) { if (c.indexOf('03') === 0) delete set[c]; });
    if (set['0410']) Object.keys(set).forEach(function (c) { if (c.indexOf('04') === 0) delete set[c]; });
    if (set['0201'] && set['0202'] && set['0203'] && set['0204'] && set['0205']) Object.keys(set).forEach(function (c) { if (c.indexOf('02') === 0) delete set[c]; });
    return set;
  }
  function conditionGroup(code) {
    if (code.indexOf('02') === 0) return 'income';
    if (code.indexOf('03') === 0) return 'person';
    if (code.indexOf('04') === 0) return 'house';
    if (code.indexOf('11') === 0 || code.indexOf('12') === 0) return 'business';
    if (code.indexOf('21') === 0 || code.indexOf('22') === 0) return 'corp';
    return 'other';
  }
  function ageRangeOf(b) {
    var min = Number.isInteger(b && b.ageMin) ? b.ageMin : null;
    var max = Number.isInteger(b && b.ageMax) ? b.ageMax : null;
    if (min === null && max === null) return null;
    return [min === null ? 0 : min, max === null ? 120 : max];
  }
  function benefitHay(item) {
    var r = item.raw || {};
    return [item.name, r.summary, r.target, r.content, r.field, r.org, r.receive].filter(Boolean).join(' ').toLowerCase();
  }
  function keywordMatch(item, keywords) {
    if (!keywords || !keywords.length) return false;
    var hay = benefitHay(item);
    return keywords.some(function (w) { return hay.indexOf(String(w).toLowerCase()) > -1; });
  }
  function conditionMatch(item, cond) {
    if (!cond || (!cond.band && (!cond.tags || !cond.tags.length))) return false;
    var r = item.raw || {};
    if (cond.band) {
      var band = store.COND_BANDS.filter(function (x) { return x[0] === cond.band; })[0];
      var range = ageRangeOf(r);
      if (band && range && (band[2] > range[1] || range[0] > band[3])) return false;
    }
    var selected = store.COND_TAGS.filter(function (t) { return cond.tags.indexOf(t.key) > -1; });
    if (!selected.length) return true;
    var ja = jaCodesOf(r);
    var hay = benefitHay(item);
    var codeTags = selected.filter(function (t) { return t.codes.length; });
    var hasBenefitCode = false, mismatch = false;
    ['person', 'house', 'income', 'business'].forEach(function (group) {
      var bCodes = Object.keys(ja).filter(function (c) { return conditionGroup(c) === group; });
      if (!bCodes.length) return;
      hasBenefitCode = true;
      var mine = {};
      codeTags.forEach(function (t) { t.codes.forEach(function (c) { if (conditionGroup(c) === group) mine[c] = 1; }); });
      var mineKeys = Object.keys(mine);
      if (!mineKeys.length) return;
      if (!bCodes.some(function (c) { return mine[c]; })) mismatch = true;
    });
    if (mismatch) return false;
    if (!codeTags.length || !hasBenefitCode) {
      var any = selected.some(function (t) { try { return new RegExp(t.re).test(hay); } catch (e) { return false; } });
      if (!any) return false;
    }
    return true;
  }
  function readSeen() {
    var raw = store.readLegacySeen();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return { initialized: Boolean(raw.initialized), gov24: Array.isArray(raw.gov24) ? raw.gov24.filter(function (id) { return typeof id === 'string'; }) : [] };
    }
    return { initialized: false, gov24: [] };
  }
  function writeSeen(seen) {
    var out = [];
    (seen.gov24 || []).forEach(function (id) { if (out.indexOf(id) < 0) out.push(id); });
    try { localStorage.setItem(store.K.seen, JSON.stringify({ initialized: Boolean(seen.initialized), gov24: out.slice(-4000) })); } catch (e) {}
  }
  function snapshot() {
    return { total: alertState.total, freshCount: alertState.freshCount, changedCount: alertState.changedCount, fresh: alertState.fresh, changed: alertState.changed };
  }
  function computeAlerts() {
    var seq = ++alertState.seq;
    var favorites = store.readFavorites();
    var keywords = store.readKeywords();
    var cond = store.readConditions();
    var hasInterest = keywords.length > 0 || Boolean(cond.band) || cond.tags.length > 0;
    return data.scoped('gov24', {}).then(function (res) {
      var rows = res.items;
      var fresh = {}, changed = {};
      /* 즐겨찾기(정부24 혜택) 변경: 처음 보이는 항목은 기준 해시만 저장해 오탐을 막는다 */
      var favs = store.readFavorites(); var dirty = false;
      favs.forEach(function (f) {
        if (f.source !== 'gov24' && f.kind !== 'gov24') return;
        var row = rows.filter(function (it) { return String(it.id) === String(f.id); })[0];
        if (!row) return;
        var hh = data.benefitHash(row.raw || {});
        if (!f.h) { f.h = hh; if (row.raw && row.raw.modified) f.modified = row.raw.modified; dirty = true; }
        else if (f.h !== hh) changed[row.id] = { route: 'benefit', item: row };
      });
      if (dirty) store.writeFavorites(favs);
      /* 즐겨찾기(수기 제도 매뉴얼) 변경 */
      var hasSupFav = favs.some(function (f) { return f.kind === 'support' && String(f.id).indexOf('support:') === 0; });
      var job = Promise.resolve();
      if (hasSupFav) {
        job = data.supportPrograms().then(function (plist) {
          var all = store.readFavorites(); var d2 = false;
          all.forEach(function (f) {
            if (f.kind !== 'support' || String(f.id).indexOf('support:') !== 0) return;
            var key = String(f.id).replace(/^support:/, '');
            var prog = plist.filter(function (p) { return p.key === key; })[0];
            if (!prog) return;
            if (!f.hs) { f.hs = prog.hash; d2 = true; }
            else if (f.hs !== prog.hash) changed[f.id] = { route: 'manualdetail', key: key, program: prog };
          });
          if (d2) store.writeFavorites(all);
        }).catch(function () {});
      }
      return job.then(function () {
        if (hasInterest) {
          var seen = readSeen();
          var matched = rows.filter(function (it) { return keywordMatch(it, keywords) || conditionMatch(it, cond); });
          if (!seen.initialized) {
            seen.gov24 = matched.map(function (it) { return String(it.id); });
            seen.initialized = true;
            writeSeen(seen);
          } else {
            var seenSet = {};
            seen.gov24.forEach(function (id) { seenSet[id] = 1; });
            matched.forEach(function (it) { if (!seenSet[String(it.id)]) fresh[String(it.id)] = { route: 'benefit', item: it }; });
          }
        }
        if (seq !== alertState.seq) return snapshot();
        alertState.fresh = fresh; alertState.changed = changed;
        alertState.freshCount = Object.keys(fresh).length;
        alertState.changedCount = Object.keys(changed).length;
        alertState.total = alertState.freshCount + alertState.changedCount;
        alertState.ready = true; alertState.at = Date.now();
        return snapshot();
      });
    }).catch(function () { return snapshot(); });
  }
  function ensureAlerts(force) {
    if (alertState.promise && !force) return alertState.promise;
    if (!force && alertState.ready && Date.now() - alertState.at < 60000) return Promise.resolve(snapshot());
    alertState.promise = computeAlerts().then(function (snap) { alertState.promise = null; return snap; });
    return alertState.promise;
  }
  function acknowledgeAllAlerts() {
    var all = store.readFavorites(); var dirty = false;
    all.forEach(function (f) {
      if (f.source === 'gov24' || f.kind === 'gov24') {
        var hit = alertState.changed[f.id];
        if (hit && hit.item) { f.h = data.benefitHash(hit.item.raw || {}); if (hit.item.raw && hit.item.raw.modified) f.modified = hit.item.raw.modified; dirty = true; }
      } else if (f.kind === 'support' && String(f.id).indexOf('support:') === 0) {
        var hit2 = alertState.changed[f.id];
        if (hit2 && hit2.program) { f.hs = hit2.program.hash; dirty = true; }
      }
    });
    if (dirty) store.writeFavorites(all);
    if (alertState.freshCount) {
      var seen = readSeen();
      Object.keys(alertState.fresh).forEach(function (id) { if (seen.gov24.indexOf(String(id)) < 0) seen.gov24.push(String(id)); });
      seen.initialized = true; writeSeen(seen);
    }
    return ensureAlerts(true);
  }
  function acknowledgeAlert(key) {
    var sid = String(key);
    if (alertState.fresh[sid]) {
      var seen = readSeen();
      if (seen.gov24.indexOf(sid) < 0) seen.gov24.push(sid);
      seen.initialized = true; writeSeen(seen);
    }
    if (alertState.changed[sid]) {
      var hit = alertState.changed[sid];
      var all = store.readFavorites(); var dirty = false;
      all.forEach(function (f) {
        if (String(f.id) !== sid && String('support:' + (hit.key || '')) !== sid) return;
        if (f.source === 'gov24' || f.kind === 'gov24') { if (hit.item) { f.h = data.benefitHash(hit.item.raw || {}); if (hit.item.raw && hit.item.raw.modified) f.modified = hit.item.raw.modified; dirty = true; } }
        else if (f.kind === 'support' && hit.program) { f.hs = hit.program.hash; dirty = true; }
      });
      if (dirty) store.writeFavorites(all);
    }
    return ensureAlerts(true);
  }
  function badgeFor(item) {
    if (!item || item.cat !== 'gov24') return '';
    var id = String(item.id);
    if (alertState.changed[id]) return '변경';
    if (alertState.fresh[id]) return 'NEW';
    return '';
  }
  NK.alerts = { ensure: ensureAlerts, snapshot: snapshot, acknowledgeAll: acknowledgeAllAlerts, acknowledge: acknowledgeAlert, badgeFor: badgeFor, conditionMatch: conditionMatch, keywordMatch: keywordMatch };
  function refreshAlerts(force) { if (NK.alerts) ensureAlerts(force).catch(function () {}); }

  /* ══════════════ 55: 관심 소식 설정(홈 주제) ══════════════ */
  S.newsprefs = function (ctx) {
    ctx.chrome({ title: '관심 소식 설정' });
    var root = h('div');
    root.appendChild(h('p', { class: 'note', text: '홈에 표시할 소식을 골라 주세요. 알림 수신은 따로 설정해요.' }));
    var wrap = h('div', { class: 'chips-wrap topic-chips', role: 'group', 'aria-label': '홈에 표시할 소식 주제' });
    root.appendChild(wrap);
    function paint() {
      wrap.replaceChildren();
      var cur = store.readNews();
      store.NEWS_TOPICS.forEach(function (t) {
        var on = cur.topics.indexOf(t) > -1;
        var b = h('button', { type: 'button', text: (on ? '✓ ' : '') + data.topicLabel(t), attrs: { 'aria-pressed': String(on) } });
        b.addEventListener('click', function () {
          var c = store.readNews();
          var topics = c.topics.slice();
          var i = topics.indexOf(t);
          if (i > -1) topics.splice(i, 1); else topics.push(t);
          var order = c.order.slice();
          if (order.indexOf(t) < 0 && topics.indexOf(t) > -1) order.push(t);
          store.saveNews({ topics: topics, order: order, show: c.show });
          paint();
        });
        wrap.appendChild(b);
      });
    }
    paint();
    var bell = h('button', { type: 'button', class: 'btn-outline', text: '새 소식 알림 설정' });
    bell.addEventListener('click', function () { ctx.navigate('notify'); });
    root.appendChild(bell);
    return root;
  };

  /* ══════════════ 38: 관심 키워드 ══════════════ */
  S.keywords = function (ctx) {
    ctx.chrome({ title: '관심 키워드' });
    var root = h('div');
    root.appendChild(hero('tag', '어떤 소식을 찾으세요?', '혜택 이름과 설명에서 찾아요. 아래 단어를 누르면 삭제해요.'));
    var input = h('input', { class: 'field', type: 'text', placeholder: '키워드 입력', attrs: { 'aria-label': '관심 키워드 추가', maxlength: '20' } });
    var addBtn = h('button', { type: 'button', class: 'link-inline add-link', text: '추가' });
    root.appendChild(h('div', { class: 'field-row keywords-form' }, input, addBtn));
    var chipsBox = h('div', { class: 'chips-wrap tag-chips kw-chips' });
    root.appendChild(chipsBox);
    function add() {
      var word = input.value.replace(/\s+/g, ' ').trim().slice(0, 20);
      if (!word) { try { input.focus(); } catch (e) {} return; }
      var words = store.readKeywords();
      if (words.indexOf(word) > -1) { ui.toast('이미 등록한 키워드예요'); return; }
      words.push(word); store.saveKeywords(words); input.value = '';
      ui.toast('관심 키워드 “' + word + '”를 저장했어요');
      paint(); refreshAlerts(true);
    }
    function remove(word) {
      var words = store.readKeywords(); var at = words.indexOf(word);
      if (at < 0) return;
      words.splice(at, 1); store.saveKeywords(words); paint(); refreshAlerts(true);
      ui.toast('키워드를 삭제했어요', { label: '실행 취소', onClick: function () {
        var back = store.readKeywords();
        if (back.indexOf(word) < 0) back.splice(Math.min(at, back.length), 0, word);
        store.saveKeywords(back); paint(); refreshAlerts(true);
      } });
    }
    function paint() {
      chipsBox.replaceChildren();
      var words = store.readKeywords();
      if (!words.length) return;
      words.forEach(function (w) {
        var b = h('button', { type: 'button', class: 'chip-del', text: w + ' ×', aria: { label: w + ' 키워드 삭제' } });
        b.addEventListener('click', function () { remove(w); });
        chipsBox.appendChild(b);
      });
    }
    addBtn.addEventListener('click', add);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    paint();
    var more = h('button', { type: 'button', class: 'btn-outline', text: '변경 내역 보기' });
    more.addEventListener('click', function () { ctx.navigate('benefitalerts'); });
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(more);
    return root;
  };

  /* ══════════════ 11: 나의 상황(내 조건) ══════════════ */
  S.conditions = function (ctx) {
    ctx.chrome({ title: '나의 상황' });
    var cur = store.readConditions();
    var draft = { band: cur.band, tags: cur.tags.slice() };
    var root = h('div');
    root.appendChild(ui.guide('원하는 항목만 선택하세요. 이 기기에만 저장하며 신청 자격은 기관에서 확인해요.'));
    root.appendChild(h('h3', { class: 'sec-title', text: '나이' }));
    var ageWrap = h('div', { class: 'chips-wrap tag-chips' });
    root.appendChild(ageWrap);
    store.COND_BANDS.forEach(function (b) {
      var btn = h('button', { type: 'button', text: b[1], attrs: { 'aria-pressed': String(draft.band === b[0]) } });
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
    var done = h('button', { type: 'button', class: 'btn-primary', text: '선택 완료' });
    done.addEventListener('click', function () {
      store.saveConditions({ band: draft.band, tags: draft.tags });
      ui.toast('내 조건을 저장했어요');
      refreshAlerts(true);
      if (ctx.params && ctx.params.from === 'gov') app.back(); else app.switchTab('fav');
    });
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(done);
    return root;
  };
  S.situation = S.conditions;

  /* ══════════════ 40: 혜택 변경 내역 ══════════════ */
  function alertRow(badge, title, onClick) {
    var b = h('button', { type: 'button', class: 'row alert-item' },
      h('span', { class: 'row-ic' }, icon('bell')),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: title }), h('span', { class: 'row-sub', text: badge })),
      icon('arrow', 'chev'));
    b.addEventListener('click', onClick);
    return b;
  }
  S.benefitalerts = function (ctx) {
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
        list.appendChild(alertRow('NEW', it.name, function () {
          acknowledgeAlert(id); ctx.navigate('benefit', { cat: 'gov24', id: id });
        }));
      });
      Object.keys(snap.changed || {}).forEach(function (key) {
        var hit = snap.changed[key];
        if (hit.route === 'manualdetail') {
          list.appendChild(alertRow('변경', hit.program.name, function () {
            acknowledgeAlert(key); ctx.navigate('manualdetail', { k: hit.key });
          }));
        } else if (hit.item) {
          var it = hit.item;
          list.appendChild(alertRow('변경', it.name, function () {
            acknowledgeAlert(key); ctx.navigate('benefit', { cat: 'gov24', id: key });
          }));
        }
      });
      if (snap.total) {
        var ack = h('button', { type: 'button', class: 'btn-primary', text: '모두 읽음' });
        ack.addEventListener('click', function () { acknowledgeAllAlerts().then(function (s) { paint(s); ui.toast('모두 확인했어요'); }); });
        foot.appendChild(ack);
      }
    }
    paint(snapshot());
    ensureAlerts(true).then(function (snap) { if (ctx.isCurrent()) paint(snap); });
    return root;
  };

  /* ══════════════ 13·42: 주요 제도 매뉴얼 ══════════════ */
  function manualEntry(p) {
    return { source: 'support', kind: 'support', id: 'support:' + p.key, name: p.name, route: 'manualdetail', hash: p.hash, modified: '', addedAt: '' };
  }
  function detailSection(title, pairs) {
    var box = h('div', { class: 'detail-section' }, h('h3', { text: title }));
    var dl = h('dl', { class: 'kv' });
    (pairs || []).forEach(function (r) { if (!r[1]) return; dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { text: String(r[1]) })); });
    if (dl.childNodes.length) box.appendChild(dl);
    return box;
  }
  function relatedRouteOf(key) {
    if (key === 'culture' || key === 'sports' || key === 'childcare') return { label: (data.USE_LABEL[key] || '') + ' 찾기', route: 'use', params: { k: key } };
    if (key === 'training') return { label: '직업 훈련 모집 과정', route: 'training', params: {} };
    if (key === 'energy') return { label: '에너지바우처 가맹점', route: 'energy', params: {} };
    return { label: '지원사업 전체 보기', route: 'support', params: {} };
  }
  S.manual = function (ctx) {
    ctx.chrome({ title: '주요 제도 매뉴얼' });
    var root = h('div');
    root.appendChild(hero('stack', '신청 전 확인하세요', '관심 제도는 별표로 저장하세요.'));
    var list = h('div');
    root.appendChild(list);
    return data.supportPrograms().then(function (list2) {
      if (!ctx.isCurrent()) return root;
      list2.forEach(function (p) {
        var saved = store.isSaved(manualEntry(p));
        var pair = h('div', { class: 'v41-pair' });
        var row = h('button', { type: 'button', class: 'row manual-row' },
          h('span', { class: 'row-ic' }, icon('stack')),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: p.name })),
          icon('arrow', 'chev'));
        row.addEventListener('click', function () { ctx.navigate('manualdetail', { k: p.key }); });
        var star = h('button', { type: 'button', class: 'fav-star' + (saved ? ' filled' : ''), aria: { label: p.name + (saved ? ' 관심 해제' : ' 관심 저장') } }, icon('star', null, saved));
        star.addEventListener('click', function () {
          store.toggleFavorite(manualEntry(p));
          var on = store.isSaved(manualEntry(p));
          star.classList.toggle('filled', on);
          star.setAttribute('aria-label', p.name + (on ? ' 관심 해제' : ' 관심 저장'));
          star.replaceChildren(icon('star', null, on));
          ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
        });
        pair.appendChild(row); pair.appendChild(star);
        list.appendChild(pair);
      });
      return root;
    }).catch(function () {
      list.replaceChildren(ui.state({ icon: 'warning', title: '제도 안내를 불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  };
  S.manualdetail = function (ctx) {
    var key = ctx.params.k || '';
    return data.programFor(key).then(function (p) {
      if (!p) return ui.state({ icon: 'stack', title: '제도 안내를 찾을 수 없어요', desc: '다른 제도를 골라 보세요.', actions: [{ label: '주요 제도 매뉴얼', primary: true, onClick: function () { ctx.navigate('manual'); } }] });
      ctx.chrome({ title: '제도 상세' });
      var root = h('div');
      var saved = store.isSaved(manualEntry(p));
      var star = h('button', { type: 'button', class: 'save-icon' + (saved ? ' on' : ''), aria: { label: p.name + (saved ? ' 관심 해제' : ' 관심 저장') } }, icon('star', null, saved));
      star.addEventListener('click', function () {
        store.toggleFavorite(manualEntry(p));
        var on = store.isSaved(manualEntry(p));
        star.classList.toggle('on', on);
        star.setAttribute('aria-label', p.name + (on ? ' 관심 해제' : ' 관심 저장'));
        star.replaceChildren(icon('star', null, on));
        ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
      });
      root.appendChild(h('div', { class: 'v41-line' }, h('h2', { class: 'page-title', text: p.name }), star));
      var aud = [p.summary, p.audience].filter(Boolean).join(' ');
      var orgLine = [[p.org, p.agency].filter(Boolean).join(' · '), p.receive, p.address, p.deadline ? '신청 기간: ' + p.deadline : ''].filter(Boolean).join('\n');
      root.appendChild(h('div', { class: 'card-box' },
        h('strong', { text: '지원 대상' }), h('p', { class: 'v41-text', text: aud || '공식 안내 참고' }),
        h('strong', { text: '신청 자격' }), h('p', { class: 'v41-text', text: p.eligibility || '공식 공고 확인' }),
        h('strong', { text: '접수 기관 · 주소' }), h('p', { class: 'v41-text', text: orgLine || '공식 안내 참고' })));
      var telMatch = String(p.contact || '').match(/[0-9][0-9\-]{6,}/);
      var tel = telMatch ? U.cleanPhone(telMatch[0]) : '';
      if (tel) root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'phone', title: '전화 문의', sub: p.contact, onClick: function () { ctx.navigate('phone', { tel: tel, name: p.name }); } })));
      var go = h('button', { type: 'button', class: 'btn-primary', text: '공식 안내 보기' });
      go.addEventListener('click', function () {
        if (/^https?:\/\//i.test(p.url)) ctx.navigate('external', { url: p.url, label: p.name + ' 공식 안내' });
        else ui.toast('공식 안내 주소가 없어요');
      });
      root.appendChild(go);
      var rel = relatedRouteOf(p.key);
      root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'pin', title: '관련 서비스 보기', sub: rel.label, onClick: function () { ctx.navigate(rel.route, rel.params); } })));
      root.appendChild(h('p', { class: 'source-line', text: '자료 출처: 각 기관 공식 안내를 정리한 참고 자료예요. 자격·기간·금액은 해당 연도 공고에서 확인해 주세요.' }));
      return root;
    }).catch(function () { return ui.state({ icon: 'warning', title: '제도 안내를 불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }); });
  };

  /* ══════════════ 14~16 · 30~32 · 41 · 43: 이용처 찾기 (아이돌봄·문화누리·스포츠강좌) ══════════════ */
  function useLabel(k) { return data.USE_LABEL[k] || '이용처'; }
  function officialLinkFor(k) {
    return data.programFor(k).then(function (p) {
      if (!p) return null;
      if (p.use && p.use.links && p.use.links[0] && p.use.links[0].url) return p.use.links[0];
      if (p.url) return { label: '공식 이용처 확인', url: p.url };
      return null;
    }).catch(function () { return null; });
  }
  function paramsOfUse(k, q) { var o = { k: k }; if (q) o.q = q; return o; }
  function useItemSub(it) {
    var addr = it.address && it.address !== it.name && !(it.address === it.district) ? it.address : '';
    return [addr || it.district, it.phone].filter(Boolean).join(' · ') || it.category || '';
  }
  function useEntry(it, k) {
    return { source: 'use', id: it.id, kind: 'place', name: it.name, route: 'usedetail', k: k, hash: '', modified: '', addedAt: '' };
  }
  function useHeart(ctx, k, it) {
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
  /* V4.1 14~16 이용처 카드: 이름+하트 → 주소 → 전화 / 상세 보기 */
  function useCard(ctx, k, it, onOpen) {
    var card = h('div', { class: 'v41-card' });
    card.appendChild(h('div', { class: 'v41-line' }, h('span', { class: 'v41-name', text: it.name }), useHeart(ctx, k, it)));
    card.appendChild(h('p', { class: 'v41-sub', text: it.address || it.district || '' }));
    var btns = h('div', { class: 'btn-row' });
    var phone = U.cleanPhone(it.phone || '');
    if (phone) {
      var pb = h('button', { type: 'button', class: 'btn-outline', text: '전화' });
      pb.addEventListener('click', function () { ctx.navigate('phone', { tel: phone, name: it.name }); });
      btns.appendChild(pb);
    }
    var db = h('button', { type: 'button', class: phone ? 'btn-outline' : 'btn-primary', text: '상세 보기' });
    db.addEventListener('click', function () { if (onOpen) onOpen(); else ctx.navigate('usedetail', { k: k, id: it.id }); });
    btns.appendChild(db);
    card.appendChild(btns);
    return card;
  }
  function useSearchRow(ctx, k, field, q) { return null; }
  S.use = function (ctx) {
    var k = ctx.params.k || 'childcare';
    var q = ctx.params.q || '';
    ctx.chrome({ title: useLabel(k) });
    var root = h('div');
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region'); } }));
    var field = h('input', { type: 'search', placeholder: '기관·매장 이름', attrs: { 'aria-label': '기관·매장 이름 검색', enterkeyhint: 'search' } });
    field.value = q;
    var searchBtn = h('button', { type: 'button', class: 'link-inline use-search-link', text: '검색' });
    root.appendChild(h('div', { class: 'field-row use-search' }, field, searchBtn));
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], 'list', function (key) {
      if (key === 'map') ctx.navigate('usemap', paramsOfUse(k, field.value.trim() || q));
    }, '보기 방식', { track: true }));
    var list = h('div', { class: 'v41-list' });
    var foot = h('div');
    root.appendChild(list); root.appendChild(foot);
    function go() { ctx.replace('use', paramsOfUse(k, field.value.replace(/\s+/g, ' ').trim())); }
    searchBtn.addEventListener('click', go);
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    return Promise.all([data.useDirectory(k, { q: q }), officialLinkFor(k)]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var r = res[0], link = res[1];
      if (!r.items.length) {
        list.appendChild(h('div', { class: 'hero-card' },
          h('div', { class: 'hero-ic' }, icon('search')),
          h('h2', { text: '일치하는 곳이 없어요' }),
          h('p', { text: '지역이나 검색어를 바꿔 보세요.' })));
        if (q) {
          var reset = h('button', { type: 'button', class: 'btn-outline', text: '검색 초기화' });
          reset.addEventListener('click', function () { ctx.replace('use', { k: k }); });
          list.appendChild(reset);
        }
      } else {
        r.items.slice(0, 50).forEach(function (it) { list.appendChild(useCard(ctx, k, it)); });
        if (r.items.length > 50) list.appendChild(note('상위 50곳만 보여 드려요. 검색어로 좁혀 보세요.'));
      }
      if (link) {
        var b = h('button', { type: 'button', class: 'btn-outline official-btn', text: '공식 이용처 확인 ↗' });
        b.addEventListener('click', function () { ctx.navigate('external', { url: link.url, label: link.label }); });
        foot.appendChild(h('div', { class: 'pad-bottom' }));
        foot.appendChild(b);
      }
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  };
  S.usemap = function (ctx) {
    var k = ctx.params.k || 'childcare';
    var q = ctx.params.q || '';
    ctx.chrome({ title: useLabel(k) + ' 지도' });
    var root = h('div');
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region'); } }));
    var field = h('input', { type: 'search', placeholder: '기관·매장 이름', attrs: { 'aria-label': '기관·매장 이름 검색', enterkeyhint: 'search' } });
    field.value = q;
    var searchBtn = h('button', { type: 'button', class: 'link-inline use-search-link', text: '검색' });
    root.appendChild(h('div', { class: 'field-row use-search' }, field, searchBtn));
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], 'map', function (key) {
      if (key === 'list') ctx.navigate('use', paramsOfUse(k, field.value.trim() || q));
    }, '보기 방식', { track: true }));
    var mapHost = h('div'); root.appendChild(mapHost);
    var cardHost = h('div'); root.appendChild(cardHost);
    var foot = h('div'); root.appendChild(foot);
    function go() { ctx.replace('usemap', paramsOfUse(k, field.value.replace(/\s+/g, ' ').trim())); }
    searchBtn.addEventListener('click', go);
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    return Promise.all([data.useDirectory(k, { q: q }), officialLinkFor(k)]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var r = res[0], link = res[1];
      var withCoords = r.items.filter(function (it) { return U.validCoords(it.lat, it.lng); });
      var selected = null;
      function paintCard() {
        cardHost.replaceChildren();
        if (selected) cardHost.appendChild(useCard(ctx, k, selected));
      }
      if (!r.items.length) {
        cardHost.appendChild(h('div', { class: 'hero-card' },
          h('div', { class: 'hero-ic' }, icon('search')),
          h('h2', { text: '일치하는 곳이 없어요' }),
          h('p', { text: '지역이나 검색어를 바꿔 보세요.' })));
        if (q) {
          var reset = h('button', { type: 'button', class: 'btn-outline', text: '검색 초기화' });
          reset.addEventListener('click', function () { ctx.replace('usemap', { k: k }); });
          cardHost.appendChild(reset);
        }
      } else if (withCoords.length) {
        selected = withCoords[0];
        var handle = ui.mapView(mapHost, {
          center: [Number(selected.lat), Number(selected.lng)], zoom: 12, items: withCoords.slice(0, 80), selectedKey: selected.key,
          onPick: function (it) { selected = it; paintCard(); },
          onFail: function () { ctx.navigate('use', paramsOfUse(k, q)); }
        });
        ctx.map(handle);
        paintCard();
      } else {
        /* 자료에 좌표가 없어 핀을 그릴 수 없다 — 목록으로 대신한다(README: 좌표 누락은 목록에만) */
        mapHost.replaceChildren(ui.guide('이 자료에는 좌표가 없어 지도에 표시할 수 없어요. 아래 목록에서 확인해 주세요.'));
        r.items.slice(0, 10).forEach(function (it) { cardHost.appendChild(useCard(ctx, k, it)); });
        if (r.items.length > 10) {
          var more = h('button', { type: 'button', class: 'btn-outline', text: '목록에서 모두 보기' });
          more.addEventListener('click', function () { ctx.navigate('use', paramsOfUse(k, q)); });
          cardHost.appendChild(more);
        }
      }
      if (link) {
        var b = h('button', { type: 'button', class: 'btn-outline official-btn', text: '공식 이용처 확인 ↗' });
        b.addEventListener('click', function () { ctx.navigate('external', { url: link.url, label: link.label }); });
        foot.appendChild(h('div', { class: 'pad-bottom' }));
        foot.appendChild(b);
      }
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) mapHost.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  };
  S.usedetail = function (ctx) {
    var k = ctx.params.k || 'childcare';
    var id = ctx.params.id || '';
    return Promise.all([data.directory(k), officialLinkFor(k)]).then(function (res) {
      var it = res[0].items.filter(function (x) { return String(x.id) === String(id); })[0];
      var link = res[1];
      if (!it) return ui.state({ icon: 'pin', title: '이용처를 찾을 수 없어요', desc: '목록에서 다시 골라 보세요.', actions: [{ label: '목록으로', primary: true, onClick: function () { ctx.navigate('use', { k: k }); } }] });
      ctx.chrome({ title: '이용처 상세' });
      var root = h('div');
      root.appendChild(hero('pin', it.name, useLabel(k)));
      var favLine = h('div', { class: 'v41-line', 'aria-label': '관심 장소' },
        h('strong', { class: 'v41-strong', text: '관심 장소' }), useHeart(ctx, k, it));
      root.appendChild(h('div', { class: 'card-box' },
        h('strong', { text: '주소' }), h('p', { class: 'v41-text', text: it.address || it.district || '주소 정보 없음' }),
        favLine));
      var phone = U.cleanPhone(it.phone || '');
      var btns = h('div', { class: 'btn-row' });
      if (phone) {
        var pb = h('button', { type: 'button', class: 'btn-outline', text: '전화 문의' });
        pb.addEventListener('click', function () { ctx.navigate('phone', { tel: phone, name: it.name }); });
        btns.appendChild(pb);
      }
      var mb = h('button', { type: 'button', class: phone ? 'btn-primary' : 'btn-primary', text: '지도' });
      mb.addEventListener('click', function () { ctx.navigate('usemap', { k: k }); });
      btns.appendChild(mb);
      if (phone) { btns.style.gridTemplateColumns = '1fr 1fr'; }
      root.appendChild(btns);
      if (link) {
        root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'list', title: '공식 이용처 확인', sub: link.label, onClick: function () { ctx.navigate('external', { url: link.url, label: link.label }); } })));
      }
      root.appendChild(note('기관·매장 정보는 공개 자료 기준이에요. 방문 전 운영 시간과 가능 여부를 기관에 확인해 주세요.'));
      return root;
    }).catch(function () { return ui.state({ icon: 'warning', title: '이용처를 불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }); });
  };

  /* ══════════════ 12: 지원사업 허브 ══════════════ */
  S.support = function (ctx) {
    ctx.chrome({ title: '지원사업' });
    var root = h('div');
    root.appendChild(hero('stack', '내게 맞는 지원 찾기', '혜택부터 실제 이용할 곳까지 확인하세요.'));
    root.appendChild(h('div', { class: 'btn-row' },
      mkBtn('개인 혜택', 'btn-primary', function () { ctx.navigate('gov'); }),
      mkBtn('사업자 지원', 'btn-outline', function () { ctx.navigate('business'); })));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'list', title: '직업훈련', onClick: function () { ctx.navigate('training'); } }),
      ui.row({ icon: 'tag', title: '에너지바우처', onClick: function () { ctx.navigate('energy'); } }),
      ui.row({ icon: 'stack', title: '주요 제도 매뉴얼', sub: '대상 · 자격 · 신청 방법', onClick: function () { ctx.navigate('manual'); } })));
    root.appendChild(ui.sectionHead('이용처 찾기'));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: '아이돌봄 제공기관', onClick: function () { ctx.navigate('use', { k: 'childcare' }); } }),
      ui.row({ icon: 'pin', title: '문화누리카드 이용처', onClick: function () { ctx.navigate('use', { k: 'culture' }); } }),
      ui.row({ icon: 'pin', title: '스포츠강좌 시설', onClick: function () { ctx.navigate('use', { k: 'sports' }); } })));
    return root;
  };

  /* ══════════════ 17: 개인 혜택(내 조건 추천·마감 임박·정렬·NEW/변경) ══════════════ */
  function youthMatch(it) {
    var hay = [it.name, it.raw.summary, it.raw.target, it.raw.content].filter(Boolean).join(' ');
    var ja = jaCodesOf(it.raw);
    return Boolean(ja['0404']) || /1인\s*가구|독거/.test(hay) || /청년/.test(hay);
  }
  function paramsOfGov(o) {
    var out = {};
    if (o.mode) out.mode = o.mode;
    if (o.match) out.match = o.match;
    if (o.sort) out.sort = o.sort;
    if (o.q) out.q = o.q;
    return out;
  }
  function govParams(match, sort) {
    var out = {};
    if (match && match !== 'all') out.match = match;
    if (sort && sort !== 'latest') out.sort = sort;
    return out;
  }
  /* V4.1 17 개인 혜택: 내 조건 + 변경 → 전체/내 조건/마감 임박 칩 → 최신순/마감 임박순/이름순 칩 → 카드(배지·별표·이름) */
  S.gov = function (ctx) {
    var p = ctx.params || {};
    var match = p.match === 'match' ? 'match' : (p.match === 'urgent' ? 'urgent' : 'all');
    var sort = p.sort === 'deadline' ? 'deadline' : (p.sort === 'name' ? 'name' : 'latest');
    var root = h('div');
    var cond = store.readConditions();
    var change = h('button', { type: 'button', class: 'link-inline', text: '변경' });
    change.addEventListener('click', function () { ctx.navigate('conditions', { from: 'gov' }); });
    root.appendChild(h('div', { class: 'v41-line v41-head' }, h('h2', { class: 'sec-title', text: '내 조건' }), change));
    var pills = h('div', { class: 'pill-row' });
    var labels = [];
    if (cond.band) { var bb = store.COND_BANDS.filter(function (x) { return x[0] === cond.band; })[0]; if (bb) labels.push(bb[1]); }
    cond.tags.forEach(function (k) { var t = store.COND_TAGS.filter(function (x) { return x.key === k; })[0]; if (t) labels.push(t.label); });
    labels.forEach(function (l) { pills.appendChild(h('span', { class: 'pill-tag', text: l })); });
    if (labels.length) root.appendChild(pills);
    var matchChips = h('div', { class: 'chips-wrap' });
    [['all', '전체'], ['match', '내 조건'], ['urgent', '마감 임박']].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(match === o[0]) } });
      b.addEventListener('click', function () { ctx.replace('gov', govParams(o[0], sort)); });
      matchChips.appendChild(b);
    });
    root.appendChild(matchChips);
    var sortChips = h('div', { class: 'chips-wrap' });
    [['latest', '최신순'], ['deadline', '마감 임박순'], ['name', '이름순']].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(sort === o[0]) } });
      b.addEventListener('click', function () { ctx.replace('gov', govParams(match, o[0])); });
      sortChips.appendChild(b);
    });
    root.appendChild(sortChips);
    if (match === 'match') root.appendChild(note('내 조건과 공개 자료의 대상 태그를 맞춰 본 참고 추천이에요. 실제 신청 자격은 기관 안내로 확인해 주세요.'));
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'v41-list' });
    root.appendChild(status); root.appendChild(list);
    return Promise.all([data.scoped('gov24', {}), ensureAlerts().catch(function () { return null; })]).then(function (arr) {
      if (!ctx.isCurrent()) return root;
      var res = arr[0];
      var items = res.items.filter(function (it) {
        if (match === 'match' && !conditionMatch(it, cond)) return false;
        if (match === 'urgent') {
          var d = U.dday(it.raw.endDate);
          if (!(d !== null && d >= 0 && d <= 7) || it.raw.status === 'close') return false;
        }
        return true;
      });
      if (sort === 'name') items.sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
      else if (sort === 'deadline') items.sort(function (a, b) {
        var da = U.dday(a.raw.endDate), db = U.dday(b.raw.endDate);
        if (da === null && db === null) return a.name.localeCompare(b.name, 'ko');
        if (da === null) return 1; if (db === null) return -1;
        if (da !== db) return da - db;
        return a.name.localeCompare(b.name, 'ko');
      });
      else items.sort(function (a, b) { return String(b.raw.modified || '').localeCompare(String(a.raw.modified || '')); });
      var needCond = match === 'match' && !(cond.band || cond.tags.length);
      if (needCond) {
        list.appendChild(h('div', { class: 'hero-card' },
          h('div', { class: 'hero-ic' }, icon('tag')),
          h('h2', { text: '내 조건을 먼저 골라 주세요' }),
          h('p', { text: '나이와 상황을 고르면 그 조건에 맞는 혜택을 추려 드려요.' })));
        var pick = h('button', { type: 'button', class: 'btn-outline', text: '내 조건 선택' });
        pick.addEventListener('click', function () { ctx.navigate('conditions', { from: 'gov' }); });
        list.appendChild(pick);
        return root;
      }
      if (!items.length) {
        list.appendChild(h('div', { class: 'hero-card' },
          h('div', { class: 'hero-ic' }, icon('tag')),
          h('h2', { text: match === 'urgent' ? '마감 임박 혜택이 없어요' : '표시할 혜택이 없어요' }),
          h('p', { text: match === 'urgent' ? '오늘부터 7일 안에 마감하는 혜택이 없어요. 전체 혜택을 확인해 보세요.' : '이 조건에 맞는 지원사업이 없어요. 조건을 바꿔 보세요.' })));
        if (match !== 'all') {
          var all = h('button', { type: 'button', class: 'btn-outline', text: '전체 보기' });
          all.addEventListener('click', function () { ctx.replace('gov', govParams('all', sort)); });
          list.appendChild(all);
        }
        return root;
      }
      status.textContent = store.regionLabel() + ' · ' + items.length + '건' + (res.scope === 'province' && store.district ? ' (' + store.fullName(store.region) + ' 전체 포함)' : '') + (match === 'urgent' ? ' · 오늘~7일 안 마감' : '');
      items.slice(0, 100).forEach(function (it) {
        var badge = badgeFor(it);
        var d = U.dday(it.raw.endDate);
        var entry = NK.favEntry(it);
        var saved = store.isSaved(entry);
        var card = h('div', { class: 'v41-card gov-card' });
        var top = h('div', { class: 'v41-line' });
        if (badge) top.appendChild(h('span', { class: 'pill-tag' + (badge === 'NEW' ? '' : ' warn'), text: badge }));
        else if (d !== null && d >= 0 && d <= 7 && it.raw.status !== 'close') top.appendChild(h('span', { class: 'pill-tag warn', text: 'D-' + d }));
        else top.appendChild(h('span', {}));
        var star = h('button', { type: 'button', class: 'save-icon' + (saved ? ' on' : ''), aria: { label: it.name + (saved ? ' 관심 해제' : ' 관심 저장') } }, icon('star', null, saved));
        star.addEventListener('click', function () {
          store.toggleFavorite(NK.favEntry(it));
          var on = store.isSaved(NK.favEntry(it));
          star.classList.toggle('on', on);
          star.setAttribute('aria-label', it.name + (on ? ' 관심 해제' : ' 관심 저장'));
          star.replaceChildren(icon('star', null, on));
          ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
        });
        top.appendChild(star);
        card.appendChild(top);
        var rb = h('button', { type: 'button', class: 'row gov-row' },
          h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: it.name }), h('span', { class: 'row-sub', text: it.raw.field || data.gov24Deadline(it.raw) || '' })),
          icon('arrow', 'chev'));
        rb.addEventListener('click', function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); });
        card.appendChild(rb);
        list.appendChild(card);
      });
      if (items.length > 100) list.appendChild(note('상위 100건만 보여 드려요.'));
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '작업을 마치지 못했어요', desc: '자료를 불러오지 못했어요. 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  };

  /* ══════════════ 23: 행사·강좌 허브(오늘·마감 임박 추천) ══════════════ */
  function eventRecommendations() {
    var today = U.todayKst();
    return Promise.all([
      data.scoped('events', {}).catch(function () { return { items: [] }; }),
      data.scoped('classes', {}).catch(function () { return { items: [] }; })
    ]).then(function (res) {
      var out = [], seenTitle = {};
      function add(rec) {
        if (seenTitle[rec.title]) return;
        seenTitle[rec.title] = 1; out.push(rec);
      }
      var soon = kstAddDays(3);
      res[0].items.forEach(function (it) {
        var r = it.raw || {};
        if (!r.end || r.end < today) return;
        if (/취소|중단|폐지/.test(String(r.name || '') + String(r.status || ''))) return;
        var d = U.dday(r.end);
        var ongoing = (!r.start || r.start <= today) && r.end >= today;
        var place = r.venue || r.category || '';
        if (ongoing) add({ key: 'event:' + it.id, title: it.name, sub: ['오늘', place].filter(Boolean).join(' · '), order: 0, d: 0, route: 'event', cat: 'events', id: it.id, item: it });
        else if (r.end <= soon && d !== null && d >= 0 && d <= 3) add({ key: 'event:' + it.id, title: it.name, sub: [(d === 0 ? '오늘 마감' : '마감 D-' + d), place].filter(Boolean).join(' · '), order: 1, d: d, route: 'event', cat: 'events', id: it.id, item: it });
      });
      res[1].items.forEach(function (it) {
        var r = it.raw || {};
        if (/취소|중단|폐지/.test(String(r.name || '') + String(r.status || ''))) return;
        var st = data.classStatus(r);
        if (st === '기간 종료' || st === '접수 마감') return;
        var ongoing = r.start && r.end && r.start <= today && r.end >= today && st === '접수 중';
        var cd = r.closes ? U.dday(r.closes) : null;
        if (ongoing) add({ key: 'class:' + it.id, title: it.name, sub: ['오늘', r.institution].filter(Boolean).join(' · '), order: 0, d: 0, route: 'lesson', cat: 'classes', id: it.id, item: it });
        else if (st === '접수 중' && cd !== null && cd >= 0 && cd <= 3) add({ key: 'class:' + it.id, title: it.name, sub: ['접수 ' + (cd === 0 ? '오늘 마감' : 'D-' + cd), r.institution].filter(Boolean).join(' · '), order: 1, d: cd, route: 'lesson', cat: 'classes', id: it.id, item: it });
      });
      out.sort(function (a, b) { if (a.order !== b.order) return a.order - b.order; if (a.d !== b.d) return a.d - b.d; return a.title.localeCompare(b.title, 'ko'); });
      return out.slice(0, 3);
    });
  }
  S.events = function (ctx) {
    ctx.chrome({ title: '행사·강좌' });
    var root = h('div');
    function tile(label, ic, onClick) {
      var b = h('button', { type: 'button', class: 'btn-outline hub-tile' }, icon(ic), h('span', { text: label }));
      b.addEventListener('click', onClick);
      return b;
    }
    root.appendChild(h('div', { class: 'hub-grid' },
      tile('우리 동네 행사', 'calendar', function () { ctx.navigate('festival'); }),
      tile('강좌·체험', 'stack', function () { ctx.navigate('classes'); }),
      tile('무료 행사', 'star', function () { ctx.navigate('freeevents'); }),
      tile('무료 강좌', 'tag', function () { ctx.navigate('freeclass'); }),
      tile('공간 대관', 'home', function () { ctx.navigate('spaces'); })));
    root.appendChild(ui.sectionHead('오늘 · 마감 임박'));
    var recBox = h('div', { class: 'rows' });
    root.appendChild(recBox);
    var allBtn = h('button', { type: 'button', class: 'btn-outline', text: '전체 일정 보기' });
    allBtn.addEventListener('click', function () { ctx.navigate('festival'); });
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(allBtn);
    eventRecommendations().then(function (recs) {
      if (!ctx.isCurrent()) return;
      if (!recs.length) { recBox.appendChild(ui.guide('지금 추천할 행사가 없어요. 전체 일정을 확인해 보세요.')); return; }
      recs.forEach(function (rec) {
        var entry = NK.favEntry(rec.item);
        var saved = store.isSaved(entry);
        var pair = h('div', { class: 'v41-pair' });
        var row = ui.row({ icon: 'calendar', title: rec.title, sub: rec.sub, onClick: function () { ctx.navigate(rec.route, { cat: rec.cat, id: rec.id }); } });
        var star = h('button', { type: 'button', class: 'fav-star' + (saved ? ' filled' : ''), aria: { label: rec.title + (saved ? ' 관심 해제' : ' 관심 저장') } }, icon('star', null, saved));
        star.addEventListener('click', function () {
          store.toggleFavorite(NK.favEntry(rec.item));
          var on = store.isSaved(NK.favEntry(rec.item));
          star.classList.toggle('filled', on); star.replaceChildren(icon('star', null, on));
          star.setAttribute('aria-label', rec.title + (on ? ' 관심 해제' : ' 관심 저장'));
          ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
        });
        pair.appendChild(row); pair.appendChild(star);
        recBox.appendChild(pair);
      });
    }).catch(function () {});
    return root;
  };

  /* ══════════════ 22: 에너지바우처 카드사 필터 ══════════════ */
  S.energy = function (ctx) {
    var p = ctx.params || {};
    var issuer = p.issuer || '';
    ctx.chrome({ title: '에너지바우처' });
    var root = h('div');
    root.appendChild(ui.guide('일부 사용처만 수록한 표본이에요. 전체 사용처는 공식 안내에서 확인하세요.'));
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region'); } }));
    root.appendChild(h('h3', { class: 'sec-title', text: '카드사' }));
    var chipsBox = h('div', { class: 'chips-wrap' });
    root.appendChild(chipsBox);
    var list = h('div', { class: 'rows' });
    var foot = h('div');
    root.appendChild(list); root.appendChild(foot);
    return data.scoped('energy', {}).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var tokens = [];
      res.items.forEach(function (it) { String((it.raw && it.raw.category) || '').split(',').forEach(function (t) { t = t.trim(); if (t && tokens.indexOf(t) < 0) tokens.push(t); }); });
      function chip(label, val) {
        var b = h('button', { type: 'button', text: label, attrs: { 'aria-pressed': String(issuer === val) } });
        b.addEventListener('click', function () { ctx.replace('energy', val ? { issuer: val } : {}); });
        return b;
      }
      chipsBox.appendChild(chip('전체', ''));
      tokens.forEach(function (t) { chipsBox.appendChild(chip(t.replace(/카드$/, ''), t)); });
      var seen = {};
      var rows = res.items.filter(function (it) {
        if (issuer) {
          var toks = String(it.raw.category || '').split(',').map(function (s) { return s.trim(); });
          if (toks.indexOf(issuer) < 0) return false;
        }
        if (seen[it.id]) return false;
        seen[it.id] = 1; return true;
      });
      var meta = res.payload && res.payload.meta ? res.payload.meta : {};
      if (!rows.length) {
        list.appendChild(h('div', { class: 'hero-card' },
          h('div', { class: 'hero-ic' }, icon('pin')),
          h('h2', { text: '표시할 가맹점이 없어요' }),
          h('p', { text: store.regionLabel() + '에 수록된 ' + (issuer || '에너지바우처') + ' 가맹점 표본이 없어요. 공식 사용처에서 확인해 보세요.' })));
        var allc = h('button', { type: 'button', class: 'btn-outline', text: '전체 카드사' });
        allc.addEventListener('click', function () { ctx.replace('energy', {}); });
        list.appendChild(allc);
      } else {
        rows.slice(0, 100).forEach(function (it) {
          var toks = String(it.raw.category || '').split(',').map(function (s) { return s.trim(); }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
          list.appendChild(ui.row({ icon: 'pin', title: it.name, sub: (issuer || toks.join(' · ')), onClick: function () { ctx.navigate('energydetail', { cat: 'energy', id: it.id }); } }));
        });
        if (rows.length > 100) list.appendChild(note('상위 100곳만 보여 드려요.'));
      }
      foot.appendChild(h('p', { class: 'note', text: '표본 수록 · 전체 ' + (meta.total ? Number(meta.total).toLocaleString('ko-KR') + '곳 중 표본 ' + res.items.length + '곳' : '일부') + ' · 기준일 ' + (meta.checkedDate || '확인 필요') }));
      var all = h('button', { type: 'button', class: 'btn-outline official-btn', text: '전체 사용처 확인 ↗' });
      all.addEventListener('click', function () { ctx.navigate('external', { url: 'https://www.energyv.or.kr/use/prvd_agen_list.do', label: '에너지바우처 전체 사용처' }); });
      foot.appendChild(all);
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  };

  /* ══════════════ 18 · 44 · 39 · 19: 착한가격 목록·지도·관심 업소·비교 ══════════════ */
  function paramsOfShop(st) {
    var out = {};
    if (st.q) out.q = st.q;
    if (st.budget) out.budget = String(st.budget);
    if (st.sort && st.sort !== 'distance') out.sort = st.sort;
    if (st.saved) out.saved = '1';
    return out;
  }
  function shopState(ctx) {
    var p = ctx.params || {};
    var budget = Number(p.budget || 0);
    if (!isFinite(budget) || budget < 0) budget = 0;
    var sort = p.sort === 'price' || p.sort === 'name' || p.sort === 'latest' ? p.sort : 'distance';
    return { q: p.q || '', budget: budget, sort: sort };
  }
  function payPillText(payments) {
    if (payments && payments.labels && payments.labels.length) return payments.labels.slice(0, 2).join(' · ');
    return '결제수단 확인 필요';
  }
  function shopCard(ctx, item, payments, compareIds) {
    var saved = store.isShopSaved(item.id);
    var inCmp = compareIds.indexOf(String(item.id)) > -1;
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
    card.appendChild(h('div', { class: 'v41-pill-line' }, h('span', { class: 'pay-pill' + (payments && payments.labels && payments.labels.length ? '' : ' warn'), text: payPillText(payments) })));
    var low = data.shopLowest(item);
    card.appendChild(h('p', { class: 'v41-sub', text: [(low ? (low.name ? low.name + ' · ' : '') + U.won(low.price) : '가격 정보 없음'), item.address].filter(Boolean).join('　') }));
    var acts = h('div', { class: 'btn-row shop-actions' });
    var det = h('button', { type: 'button', class: 'btn-outline', text: '상세' });
    det.addEventListener('click', function () { ctx.navigate('shopdetail', { cat: 'shops', id: item.id }); });
    acts.appendChild(det);
    var cmp = h('button', { type: 'button', class: inCmp ? 'btn-primary' : 'btn-outline', text: inCmp ? '✓ 비교 해제' : '비교 담기' });
    cmp.addEventListener('click', function () {
      var res = store.toggleCompare(item.id);
      if (!res.ok) { ui.toast('비교는 두 곳까지 담을 수 있어요. 기존 한 곳을 먼저 해제해 주세요'); return; }
      ui.toast(res.on ? '비교에 담았어요 (' + store.readCompare().length + '/2)' : '비교에서 뺐어요');
      app.refresh();
    });
    acts.appendChild(cmp);
    card.appendChild(acts);
    return card;
  }
  function compareBar() {
    var ids = store.readCompare();
    var wrap = h('div', { class: 'compare-bar' });
    var b = h('button', { type: 'button', class: ids.length === 2 ? 'btn-primary' : 'btn-outline', disabled: ids.length !== 2, text: ids.length === 2 ? '선택한 업소 비교 (2/2)' : (ids.length === 1 ? '한 곳 더 담아 주세요' : '비교할 두 곳을 담아 주세요') });
    if (ids.length === 2) b.addEventListener('click', function () { app.openSheet('compare'); });
    wrap.appendChild(b);
    return wrap;
  }
  function shopsScreen(ctx, isMap) {
    var st = shopState(ctx);
    ctx.chrome({ title: isMap ? '착한가격 지도' : '착한가격 업소' });
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], isMap ? 'map' : 'list', function (key) {
      if (key === 'map') ctx.navigate('shopsMap', paramsOfShop(st));
      else ctx.navigate('shops', paramsOfShop(st));
    }, '보기 방식', { track: true }));
    root.appendChild(h('div', { class: 'label-line' }, h('span', { class: 'label-text', text: '메뉴 예산' })));
    var budgetWrap = h('div', { class: 'chips-wrap shop-chips' });
    [['전체', 0], ['5천원', 5000], ['1만원', 10000], ['1.5만원', 15000], ['2만원', 20000]].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[0], attrs: { 'aria-pressed': String(st.budget === o[1]) } });
      b.addEventListener('click', function () { ctx.replace(isMap ? 'shopsMap' : 'shops', paramsOfShop(Object.assign({}, st, { budget: o[1] }))); });
      budgetWrap.appendChild(b);
    });
    root.appendChild(budgetWrap);
    var sortWrap = h('div', { class: 'chips-wrap shop-chips' });
    [['distance', '거리순'], ['price', '가격순']].forEach(function (o) {
      var active = o[0] === 'price' ? st.sort === 'price' : st.sort !== 'price';
      var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(active) } });
      b.addEventListener('click', function () { ctx.replace(isMap ? 'shopsMap' : 'shops', paramsOfShop(Object.assign({}, st, { sort: o[0] }))); });
      sortWrap.appendChild(b);
    });
    root.appendChild(sortWrap);
    var mapHost = h('div'); root.appendChild(mapHost);
    var list = h('div', { class: 'v41-list' });
    root.appendChild(list);
    root.appendChild(compareBar());
    return Promise.all([data.places('shops', {}), data.primePayments(), data.activeCenter()]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var items = res[0].items.filter(function (it) {
        if (st.q && it.search.indexOf(U.norm(st.q)) < 0) return false;
        if (st.budget > 0) { var pr = data.shopLowestPrice(it); if (pr === null || pr > st.budget) return false; }
        return true;
      });
      var center = res[2];
      var rows = data.withDistance(items, center);
      if (st.sort === 'price') {
        rows.sort(function (a, b) {
          var pa = data.shopLowestPrice(a.item), pb = data.shopLowestPrice(b.item);
          if (pa === null && pb === null) return a.item.name.localeCompare(b.item.name, 'ko');
          if (pa === null) return 1; if (pb === null) return -1;
          if (pa !== pb) return pa - pb;
          var da = a.distance === null ? Infinity : a.distance, db = b.distance === null ? Infinity : b.distance;
          if (da !== db) return da - db;
          return a.item.name.localeCompare(b.item.name, 'ko');
        });
      } else if (st.sort === 'name') rows.sort(function (a, b) { return a.item.name.localeCompare(b.item.name, 'ko'); });
      else if (st.sort === 'latest') rows.sort(function (a, b) { return String((b.item.raw && b.item.raw.reference) || '').localeCompare(String((a.item.raw && a.item.raw.reference) || '')); });
      else rows = data.sortRows(rows, 'distance', center, Boolean(store.place));
      var compareIds = store.readCompare();
      var coords = rows.filter(function (r) { return U.validCoords(r.item.lat, r.item.lng); });
      if (isMap) {
        if (coords.length) {
          var handle = ui.mapView(mapHost, {
            center: center || [Number(coords[0].item.lat), Number(coords[0].item.lng)], zoom: center ? 13 : 7,
            items: coords.map(function (r) { return r.item; }).slice(0, 80),
            onPick: function (it) { ctx.navigate('shopdetail', { cat: 'shops', id: it.id }); },
            onFail: function () { mapHost.replaceChildren(ui.state({ icon: 'warning', title: '지도 연결 실패', desc: '목록 보기는 계속 사용할 수 있어요.', actions: [{ label: '목록으로', primary: true, onClick: function () { ctx.navigate('shops', paramsOfShop(st)); } }] })); }
          });
          ctx.map(handle);
        } else {
          mapHost.replaceChildren(ui.guide('착한가격 업소 자료에는 좌표가 없어 지도에 표시할 수 없어요. 아래 목록에서 확인해 주세요.'));
        }
      }
      if (!rows.length) {
        list.appendChild(h('div', { class: 'hero-card' },
          h('div', { class: 'hero-ic' }, icon('search')),
          h('h2', { text: '조건에 맞는 업소가 없어요' }),
          h('p', { text: st.budget > 0 ? U.won(st.budget) + ' 이하 메뉴가 있는 업소가 없어요. 예산을 늘려 보세요.' : '검색어를 지우거나 다른 지역을 골라 보세요.' })));
        var rst = h('button', { type: 'button', class: 'btn-outline', text: '조건 초기화' });
        rst.addEventListener('click', function () { ctx.replace(isMap ? 'shopsMap' : 'shops', {}); });
        list.appendChild(rst);
        return root;
      }
      rows.slice(0, 60).forEach(function (row) {
        list.appendChild(shopCard(ctx, row.item, data.shopPaymentsNow(row.item), compareIds));
      });
      if (rows.length > 60) list.appendChild(note('상위 60곳만 보여 드려요. 예산이나 검색어로 좁혀 보세요.'));
      return root;
    }).catch(function () {
      if (ctx.isCurrent()) list.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }));
      return root;
    });
  }
  S.shops = function (ctx) { return shopsScreen(ctx, false); };
  S.shopsMap = function (ctx) { return shopsScreen(ctx, true); };

  /* 39: 관심 업소 */
  S.favshops = function (ctx) {
    ctx.chrome({ title: '관심 업소' });
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'place', label: '장소' }, { key: 'event', label: '행사' }, { key: 'support', label: '지원' }], 'place', function (key) {
      if (key === 'event') ctx.replace('favnews', {}); else if (key === 'support') ctx.replace('favsupport', {}); else ctx.replace('favplace', {});
    }, '관심 항목 종류', { track: true }));
    var list = h('div');
    root.appendChild(list);
    return Promise.all([data.loadRaw('shops'), data.primePayments()]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var ids = store.shopFavoriteIds();
      var items = res[0].items.filter(function (it) { return ids.indexOf(String(it.id)) > -1; });
      if (!items.length) list.appendChild(h('p', { class: 'note', text: '아직 저장한 항목이 없어요.' }));
      else items.forEach(function (it) {
        var pair = h('div', { class: 'v41-pair' });
        var row = ui.row({ icon: 'heart', title: it.name, onClick: function () { ctx.navigate('shopdetail', { cat: 'shops', id: it.id }); } });
        var star = h('button', { type: 'button', class: 'fav-star filled', aria: { label: it.name + ' 관심 해제' } }, icon('heart', null, true));
        star.addEventListener('click', function () {
          store.toggleShopFavorite(it);
          ui.toast('관심 업소에서 해제했어요');
          if (ctx.isCurrent()) app.refresh();
        });
        pair.appendChild(row); pair.appendChild(star);
        list.appendChild(pair);
      });
      var more = h('button', { type: 'button', class: 'btn-outline', text: '더 찾아보기' });
      more.addEventListener('click', function () { ctx.navigate('shops'); });
      root.appendChild(h('div', { class: 'pad-bottom' }));
      root.appendChild(more);
      return root;
    }).catch(function () { list.replaceChildren(ui.state({ icon: 'warning', title: '불러오지 못했어요', desc: '다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] })); return root; });
  };

  /* 19: 선택한 업소 비교 시트 */
  SHEETS.compare = function (params, api) {
    var ids = store.readCompare();
    data.loadRaw('shops').then(function (payload) {
      var items = ids.map(function (id) { return payload.items.filter(function (it) { return String(it.id) === String(id); })[0]; }).filter(Boolean);
      data.primePayments().then(function () {
        ui.openSheet({
          title: '두 곳 한눈에 보기',
          build: function (body) {
            body.appendChild(note('대표 메뉴 가격 기준이에요.'));
            var cols = h('div', { class: 'compare-cols' });
            items.forEach(function (it) {
              var low = data.shopLowest(it);
              var pay = data.shopPaymentsNow(it);
              var menus = ((it.raw && it.raw.menus) || []).slice(0, 3);
              var card = h('div', { class: 'compare-card' });
              card.appendChild(h('button', { type: 'button', class: 'compare-name', text: it.name, on: { click: function () { api.close(); app.push('shopdetail', { cat: 'shops', id: it.id }); } } }));
              if (low) {
                card.appendChild(h('div', { class: 'compare-price' },
                  low.name ? h('span', { class: 'cp-name', text: low.name }) : null,
                  low.name ? h('span', { class: 'cp-sep', text: '·' }) : null,
                  h('span', { class: 'cp-val', text: U.won(low.price) })));
              } else {
                card.appendChild(h('div', { class: 'compare-price' }, h('span', { class: 'cp-val', text: '가격 미상' })));
              }
              var ul = h('ul', { class: 'compare-menus' });
              menus.forEach(function (m) {
                var p = Number(m && m.price);
                ul.appendChild(h('li', {}, h('span', { text: (m && m.name) || '메뉴' }), h('strong', { text: isFinite(p) && p > 0 ? U.won(p) : '확인 필요' })));
              });
              if (!menus.length) ul.appendChild(h('li', {}, h('span', { text: '등록된 메뉴 정보 없음' })));
              card.appendChild(ul);
              card.appendChild(h('span', { class: 'pay-pill' + (pay.labels.length ? '' : ' warn'), text: payPillText(pay) }));
              card.appendChild(h('p', { class: 'compare-addr', text: it.address || '' }));
              var b1 = h('button', { type: 'button', class: 'btn-outline', text: '지도 보기' });
              b1.addEventListener('click', function () { api.close(); app.push('shopsMap', { q: it.name }); });
              var b2 = h('button', { type: 'button', class: 'btn-outline', text: '상세 보기' });
              b2.addEventListener('click', function () { api.close(); app.push('shopdetail', { cat: 'shops', id: it.id }); });
              card.appendChild(b1); card.appendChild(b2);
              cols.appendChild(card);
            });
            body.appendChild(cols);
            body.appendChild(ui.guide('결제 가능 여부는 방문 전에 매장에 확인하세요.'));
            var reset = h('button', { type: 'button', class: 'btn-outline', text: '다시 선택' });
            reset.addEventListener('click', function () { store.clearCompare(); api.commit(function () { app.refresh(); }); });
            body.appendChild(h('div', { class: 'pad-bottom' }));
            body.appendChild(reset);
          }
        });
        ui._sheetName = 'compare';
      });
    }).catch(function () { ui.toast('비교할 업소를 불러오지 못했어요'); api.close(); });
  };

  /* ══════════════ 20 · 21 · 48: V4.1 카드형 상세 ══════════════ */
  function paymentGuideTarget(pay) {
    if (pay.unconfirmed.length) {
      var u = pay.unconfirmed[0];
      return { url: u.url, label: u.name + ' 공식 사용처' };
    }
    return { url: 'https://www.onnuri.gift/place/place-search', label: '온누리상품권 공식 사용처' };
  }
  function openPaymentGuide(ctx, item, pay) {
    if (pay.unconfirmed.length > 1) {
      ui.openSheet({
        title: '공식 사용처 확인',
        build: function (body) {
          body.appendChild(note('결제수단별 공식 사용처 안내에서 이 매장을 검색해 확인하세요.'));
          pay.unconfirmed.forEach(function (u) {
            body.appendChild(ui.row({ icon: 'list', title: u.name + ' 공식 사용처 확인', onClick: function () { app.closeSheet(); ctx.navigate('external', { url: u.url, label: u.name + ' 공식 사용처' }); } }));
          });
          body.appendChild(h('div', { class: 'pad-bottom' }));
          var close = h('button', { type: 'button', class: 'btn-outline', text: '닫기' });
          close.addEventListener('click', function () { app.closeSheet(); });
          body.appendChild(close);
        }
      });
      ui._sheetName = 'payguide';
    } else {
      var t = paymentGuideTarget(pay);
      ctx.navigate('external', { url: t.url, label: t.label });
    }
  }
  /* V4.1 20: 착한가격 상세 — 카드(이름+하트·결제 pill·대표 메뉴·가격·주소) → 결제수단 → 공식 사용처 확인 → 전화 문의 → 지도 보기 / 비교 */
  S.shopdetail = function (ctx) {
    var p = ctx.params || {};
    var id = p.id || '';
    return data.findItem('shops', id).then(function (item) {
      if (!item) return ui.state({ icon: 'pin', title: '자료를 찾을 수 없어요', desc: '주소가 바뀌었거나 자료에서 빠진 항목이에요.', actions: [{ label: '홈으로', primary: true, onClick: function () { app.switchTab('home'); } }] });
      ctx.chrome({ title: '착한가격 상세' });
      var root = h('div');
      return data.shopPayments(item).then(function (pay) {
        var low = data.shopLowest(item);
        var saved = store.isShopSaved(item.id);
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
        card.appendChild(h('div', { class: 'v41-pill-line' }, h('span', { class: 'pay-pill' + (pay.labels.length ? '' : ' warn'), text: payPillText(pay) })));
        card.appendChild(h('p', { class: 'v41-sub', text: [(low ? (low.name ? low.name + ' · ' : '') + U.won(low.price) : '가격 정보 없음'), item.address].filter(Boolean).join('　') }));
        root.appendChild(card);
        root.appendChild(h('h3', { class: 'sec-title', text: '결제수단' }));
        root.appendChild(h('div', { class: 'v41-pill-line' }, h('span', { class: 'pay-pill' + (pay.labels.length ? '' : ' warn'), text: payPillText(pay) })));
        root.appendChild(h('p', { class: 'note', text: '상품권에 따라 사용 범위가 달라요.' }));
        root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'list', title: '공식 사용처 확인', onClick: function () { openPaymentGuide(ctx, item, pay); } })));
        var phone = U.cleanPhone(item.raw.phone || item.raw.tel || '');
        if (phone) root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'phone', title: '전화 문의', onClick: function () { ctx.navigate('phone', { tel: phone, name: item.name }); } })));
        var cmpId = String(item.id);
        var inC = store.readCompare().indexOf(cmpId) > -1;
        var b1 = h('button', { type: 'button', class: 'btn-outline', text: '지도 보기' });
        b1.addEventListener('click', function () { ctx.navigate('shopsMap', { q: item.name }); });
        var cmp = h('button', { type: 'button', class: 'btn-primary', text: inC ? '비교 해제' : '비교 담기' });
        cmp.addEventListener('click', function () {
          var r = store.toggleCompare(cmpId);
          if (!r.ok) { ui.toast('비교는 두 곳까지 담을 수 있어요. 기존 한 곳을 먼저 해제해 주세요'); return; }
          ui.toast(r.on ? '비교에 담았어요 (' + store.readCompare().length + '/2)' : '비교에서 뺐어요');
          app.refresh();
        });
        root.appendChild(h('div', { class: 'btn-row' }, b1, cmp));
        root.appendChild(h('p', { class: 'source-line', text: '자료 출처: 행정안전부 착한가격업소 현황' + (item.raw.reference ? ' · 기준일 ' + item.raw.reference : '') }));
        return root;
      });
    });
  };
  /* V4.1 21 · 48: 공공시설 상세 — 이름+하트, 주소, 신청 카드, 예약·신청 바로가기, 공유누리 간편예약, 전화 문의/이메일 */
  S.detail = function (ctx) {
    var p = ctx.params || {};
    var id = p.id || '';
    return data.findItem('facilities', id).then(function (item) {
      if (!item) return ui.state({ icon: 'pin', title: '자료를 찾을 수 없어요', desc: '주소가 바뀌었거나 자료에서 빠진 항목이에요.', actions: [{ label: '홈으로', primary: true, onClick: function () { app.switchTab('home'); } }] });
      ctx.chrome({ title: '공공시설 상세' });
      var root = h('div');
      var entry = NK.favEntry(item);
      var saved = store.isSaved(entry);
      var heart = h('button', { type: 'button', class: 'save-icon' + (saved ? ' on' : ''), aria: { label: item.name + (saved ? ' 관심 해제' : ' 관심 저장'), pressed: String(saved) } }, icon('heart', null, saved));
      heart.addEventListener('click', function () {
        store.toggleFavorite(entry);
        var on = store.isSaved(entry);
        heart.classList.toggle('on', on); heart.setAttribute('aria-pressed', String(on));
        heart.setAttribute('aria-label', item.name + (on ? ' 관심 해제' : ' 관심 저장'));
        heart.replaceChildren(icon('heart', null, on));
        ui.toast(on ? '관심에 저장했어요' : '관심에서 해제했어요');
      });
      root.appendChild(h('div', { class: 'v41-line' }, h('h2', { class: 'v41-name', text: item.name }), heart));
      if (item.address) root.appendChild(h('p', { class: 'v41-sub', text: item.address }));
      return data.bookingInfo(item).then(function (info) {
        var hasReserve = info.kind === 'detail' || info.kind === 'site';
        root.appendChild(h('div', { class: 'hero-card apply-hero' },
          h('div', { class: 'hero-ic' }, icon('calendar')),
          h('h2', { text: '어디서 신청하나요?' }),
          h('p', { text: hasReserve ? '예약 가능 시간은 공식 페이지에서 확인하세요.' : '예약 주소를 확인 중이에요. 담당 기관에 문의하세요.' })));
        if (hasReserve) {
          var go = h('button', { type: 'button', class: 'btn-primary', text: '예약·신청 바로가기' });
          go.addEventListener('click', function () { ctx.navigate('external', { url: info.url, label: (info.portal || '공식 안내') + ' · ' + item.name }); });
          root.appendChild(go);
        }
        root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'list', title: '공유누리 간편예약', onClick: function () { ctx.navigate('external', { url: data.ESHARE_SEARCH, label: '공유누리 간편예약 검색' }); } })));
        var pair = h('div', { class: 'btn-row' });
        if (info.phone) {
          var pb = h('button', { type: 'button', class: 'btn-outline', text: '전화 문의' });
          pb.addEventListener('click', function () { ctx.navigate('phone', { tel: info.phone, name: item.name }); });
          pair.appendChild(pb);
        }
        if (info.email) {
          var mail = h('button', { type: 'button', class: 'btn-outline', text: '이메일' });
          mail.addEventListener('click', function () { try { location.href = 'mailto:' + info.email; } catch (e) { ui.toast('메일 앱을 열지 못했어요'); } });
          pair.appendChild(mail);
        }
        if (pair.childNodes.length) root.appendChild(pair);
        /* v6.2: 자체 URL 이 없는 곳도 네이버·카카오에서 업체 검색 */
        var sl = NK.companySearchLinks ? NK.companySearchLinks({ name: item.name, address: item.address }) : null;
        if (sl && sl.query) {
          root.appendChild(h('h3', { class: 'sec-title', text: '네이버·카카오에서 업체 검색' }));
          var webRow = h('div', { class: 'btn-row v62-websearch-row' });
          var mkWeb = function (label, url) {
            var wb = h('button', { type: 'button', class: 'btn-outline', text: label });
            wb.addEventListener('click', function () {
              if (NK.openExternal) { var mode = NK.openExternal(url); ui.toast(mode === 'app' ? '외부 앱에서 열었어요. 돌아오면 이 화면 그대로예요' : '새 창에서 열었어요'); }
              else { try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {} }
            });
            return wb;
          };
          webRow.appendChild(mkWeb('네이버에서 검색', sl.naver));
          webRow.appendChild(mkWeb('카카오에서 검색', sl.kakao));
          root.appendChild(webRow);
          root.appendChild(h('p', { class: 'note', text: '“' + sl.query + '”로 검색해요.' }));
        }
        root.appendChild(h('p', { class: 'source-line', text: '자료 출처: ' + (item.raw.source || '공공데이터') + (item.raw.reference ? ' · 기준일 ' + item.raw.reference : '') }));
        return root;
      });
    });
  };
  function topExtras() { return null; }
  NK.v41 = { topExtras: topExtras };

  /* ══════════════ 10 · 50~52: 관심(허브) · 저장한 장소 · 관심 행사 · 지원사업 관심 목록 ══════════════ */
  function favRow(ctx, f) {
    var pair = h('div', { class: 'v41-pair' });
    var row = ui.row({ icon: 'heart', title: f.name || '(이름 없는 항목)', onClick: function () {
      if (f.route === 'manualdetail') ctx.navigate('manualdetail', { k: String(f.id).replace(/^support:/, '') });
      else if (f.route === 'usedetail') ctx.navigate('usedetail', { k: f.k || 'childcare', id: f.id });
      else if (f.route) ctx.navigate(f.route, { cat: f.source || 'facilities', id: f.id });
      else if (f.kind === 'gov24' || f.source === 'gov24') ctx.navigate('benefit', { cat: 'gov24', id: f.id });
      else ctx.navigate('detail', { cat: f.source || 'facilities', id: f.id });
    } });
    var star = h('button', { type: 'button', class: 'fav-star filled', aria: { label: (f.name || '항목') + ' 관심 해제' } }, icon('heart', null, true));
    star.addEventListener('click', function () { ctx.navigate('unsave', { cat: f.source || 'facilities', id: f.id, name: f.name || '', kind: f.kind || '', from: 'fav' }); });
    pair.appendChild(row); pair.appendChild(star);
    return pair;
  }
  function favTabs(ctx, active) {
    return ui.seg([{ key: 'place', label: '장소' }, { key: 'event', label: '행사' }, { key: 'support', label: '지원' }], active, function (key) {
      if (key === active) return;
      if (key === 'place') ctx.replace('favplace', {});
      else if (key === 'event') ctx.replace('favnews', {});
      else ctx.replace('favsupport', {});
    }, '관심 항목 종류', { track: true });
  }
  function favListOf(tab) { return store.readFavorites().filter(function (f) { return store.savedKind(f) === tab; }); }
  /* 허브(10): 새 혜택 배너 + 내 조건 카드 + 착한가격 관심 업소 + 저장한 항목 */
  S.fav = function (ctx) {
    ctx.chrome({ back: true });
    var root = h('div');
    var bannerHost = h('div'); root.appendChild(bannerHost);
    var cond = store.readConditions();
    var labels = [];
    if (cond.band) { var bb = store.COND_BANDS.filter(function (x) { return x[0] === cond.band; })[0]; if (bb) labels.push(bb[1]); }
    cond.tags.forEach(function (k) { var t = store.COND_TAGS.filter(function (x) { return x.key === k; })[0]; if (t) labels.push(t.label); });
    var card = h('div', { class: 'card-box cond-card' });
    card.appendChild(h('div', { class: 'cond-head' },
      h('h3', { text: '내 조건' }),
      (function () { var b = h('button', { type: 'button', class: 'link-inline', text: '수정' }); b.addEventListener('click', function () { ctx.navigate('conditions'); }); return b; })()));
    var pills = h('div', { class: 'pill-row' });
    labels.slice(0, 10).forEach(function (l) { pills.appendChild(h('span', { class: 'pill-tag', text: l })); });
    if (labels.length) card.appendChild(pills);
    var kw = store.readKeywords();
    card.appendChild(ui.row({ icon: 'tag', title: '관심 키워드', sub: kw.length ? kw.join(' · ') : '추가하기', onClick: function () { ctx.navigate('keywords'); } }));
    card.appendChild(ui.row({ icon: 'bell', title: '관심 혜택 알림', sub: 'Android 앱 전용', onClick: function () { ctx.navigate('androidnotify'); } }));
    root.appendChild(card);
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'heart', title: '착한가격 관심 업소', onClick: function () { ctx.navigate('favshops'); } })));
    root.appendChild(h('h3', { class: 'sec-title', text: '저장한 항목' }));
    root.appendChild(favTabs(ctx, 'place'));
    var list = h('div');
    root.appendChild(list);
    var rows = favListOf('place');
    if (!rows.length) list.appendChild(h('p', { class: 'note', text: '아직 저장한 항목이 없어요.' }));
    else rows.forEach(function (f) { list.appendChild(favRow(ctx, f)); });
    if (NK.alerts) ensureAlerts().then(function (snap) { if (snap.total && ctx.isCurrent()) bannerHost.replaceChildren(NK.alertsBanner(snap)); });
    return root;
  };
  function favSub(ctx, tab, moreLabel, moreRoute) {
    ctx.chrome({ back: true });
    var root = h('div');
    root.appendChild(favTabs(ctx, tab));
    var list = h('div');
    root.appendChild(list);
    var rows = favListOf(tab);
    if (!rows.length) list.appendChild(h('p', { class: 'note', text: '아직 저장한 항목이 없어요.' }));
    else rows.forEach(function (f) { list.appendChild(favRow(ctx, f)); });
    var more = h('button', { type: 'button', class: 'btn-outline', text: moreLabel });
    more.addEventListener('click', function () { ctx.navigate(moreRoute); });
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(more);
    return root;
  }
  S.favplace = function (ctx) { return favSub(ctx, 'place', '더 찾아보기', 'home'); };
  S.favnews = function (ctx) { return favSub(ctx, 'event', '더 찾아보기', 'events'); };
  S.favsupport = function (ctx) { return favSub(ctx, 'support', '더 찾아보기', 'support'); };

  /* ══════════════ 54: 물품 대여 ══════════════ */
  S.rentalhome = function (ctx) {
    ctx.chrome({ title: '물품 대여' });
    var root = h('div');
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region'); } }));
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'stack', title: '대여 물품 목록', onClick: function () { ctx.navigate('rental'); } })));
    var card = h('div', { class: 'card-box' },
      h('strong', { text: '다른 지역도 찾아볼까요?' }),
      h('p', { text: '공유누리에서 전국 대여 물품을 확인하세요.' }));
    var b = h('button', { type: 'button', class: 'btn-outline', text: '전국 물품 대여 검색 ↗' });
    b.addEventListener('click', function () { ctx.navigate('external', { url: data.ESHARE_SEARCH, label: '공유누리 전국 물품 검색' }); });
    card.appendChild(h('div', { class: 'pad-bottom' }));
    card.appendChild(b);
    root.appendChild(card);
    return root;
  };
})();
