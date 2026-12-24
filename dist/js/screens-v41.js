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
    root.appendChild(note('홈에 표시할 소식을 골라 주세요. 알림 수신은 따로 설정해요.'));
    var box = h('div', { class: 'rows' });
    root.appendChild(box);
    function paint() {
      box.replaceChildren();
      var cur = store.readNews();
      store.NEWS_TOPICS.forEach(function (t) {
        box.appendChild(ui.checkRow({
          icon: t === 'events' ? 'calendar' : (t === 'support' ? 'tag' : 'pin'),
          title: data.topicLabel(t),
          checked: cur.topics.indexOf(t) > -1,
          onClick: function () {
            var c = store.readNews();
            var topics = c.topics.slice();
            var i = topics.indexOf(t);
            if (i > -1) topics.splice(i, 1); else topics.push(t);
            var order = c.order.slice();
            if (order.indexOf(t) < 0 && topics.indexOf(t) > -1) order.push(t);
            store.saveNews({ topics: topics, order: order, show: c.show });
            paint();
          }
        }));
      });
      box.appendChild(ui.checkRow({ icon: 'pin', title: '홈에서 소식 보기', kind: 'switch', checked: cur.show, role: 'switch', onClick: function () {
        var c = store.readNews(); store.saveNews({ topics: c.topics.slice(), order: c.order.slice(), show: !c.show }); paint();
      } }));
    }
    paint();
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'sort', title: '소식 순서 변경', sub: '관심 소식에 보여 줄 주제 순서', onClick: function () { ctx.navigate('order'); } })));
    var st = NK.push && NK.push.state ? NK.push.state().mode : 'off';
    var stText = { off: '꺼짐', on: '켜짐', denied: '권한 차단', unsupported: '미지원', busy: '처리 중', savefail: '저장 실패', unfreezefail: '해제 실패' }[st] || '설정 보기';
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'bell', title: '새 소식 알림 설정', sub: stText, onClick: function () { ctx.navigate('notify'); } })));
    return root;
  };

  /* ══════════════ 38: 관심 키워드 ══════════════ */
  S.keywords = function (ctx) {
    ctx.chrome({ title: '관심 키워드' });
    var root = h('div');
    root.appendChild(hero('tag', '어떤 소식을 찾으세요?', '혜택 이름과 설명에서 찾아요. 아래 단어를 누르면 삭제해요.'));
    var input = h('input', { class: 'field', type: 'text', placeholder: '키워드 입력 (예: 청년, 돌봄)', attrs: { 'aria-label': '관심 키워드 추가', maxlength: '24' } });
    var addBtn = h('button', { type: 'button', class: 'btn-primary add-btn', text: '추가' });
    root.appendChild(h('div', { class: 'field-row keywords-form' }, input, addBtn));
    var chipsBox = h('div', { class: 'chips-wrap tag-chips' });
    root.appendChild(chipsBox);
    function add() {
      var word = input.value.replace(/\s+/g, ' ').trim().slice(0, 24);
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
      if (!words.length) { chipsBox.appendChild(h('span', { class: 'note', text: '아직 등록한 키워드가 없어요.' })); return; }
      words.forEach(function (w) {
        var b = h('button', { type: 'button', class: 'chip-del', text: w + ' ×', aria: { label: w + ' 키워드 삭제' } });
        b.addEventListener('click', function () { remove(w); });
        chipsBox.appendChild(b);
      });
    }
    addBtn.addEventListener('click', add);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    paint();
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'bell', title: '변경 내역 보기', sub: '새 혜택과 변경된 혜택 확인', onClick: function () { ctx.navigate('benefitalerts'); } })));
    root.appendChild(note('키워드가 들어간 새 혜택이 추가되면 알려드려요. 저장한 키워드는 이 기기에만 보관해요.'));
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
      btn.dataset.key = b[0];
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
        btn.dataset.key = t.key;
        btn.addEventListener('click', function () {
          var i = draft.tags.indexOf(t.key);
          if (i > -1) draft.tags.splice(i, 1); else draft.tags.push(t.key);
          paint();
        });
        wrap.appendChild(btn);
      });
    });
    function paint() {
      Array.prototype.forEach.call(ageWrap.children, function (b) { b.setAttribute('aria-pressed', String(draft.band === b.dataset.key)); });
      groupBoxes.forEach(function (wrap) {
        Array.prototype.forEach.call(wrap.children, function (b) { b.setAttribute('aria-pressed', String(draft.tags.indexOf(b.dataset.key) > -1)); });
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
    root.appendChild(note('저장한 조건은 이 기기에만 보관하고 서버로 보내지 않아요. 실제 신청 자격은 기관 안내로 확인해 주세요.'));
    return root;
  };
  S.situation = S.conditions;

  /* ══════════════ 40: 혜택 변경 내역 ══════════════ */
  function alertRow(badge, title, sub, onClick) {
    var b = h('button', { type: 'button', class: 'news-row alert-item' },
      h('span', { class: 'benefit-badge ' + (badge === 'NEW' ? 'new' : 'changed'), text: badge }),
      h('span', { class: 'alert-item-main' }, h('span', { class: 'news-title', text: title }), h('span', { class: 'row-sub', text: sub })),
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
      info.appendChild(ui.guide(snap.total ? '관심 조건과 저장한 혜택 기준이에요. 확인한 항목은 ‘모두 읽음’으로 지울 수 있어요.' : '모두 확인했어요. 새 혜택이나 변경된 혜택이 없어요.'));
      Object.keys(snap.fresh || {}).forEach(function (id) {
        var it = snap.fresh[id].item;
        list.appendChild(alertRow('NEW', it.name, [data.gov24Deadline(it.raw), it.raw.org].filter(Boolean).join(' · '), function () {
          acknowledgeAlert(id); ctx.navigate('benefit', { cat: 'gov24', id: id });
        }));
      });
      Object.keys(snap.changed || {}).forEach(function (key) {
        var hit = snap.changed[key];
        if (hit.route === 'manualdetail') {
          list.appendChild(alertRow('변경', hit.program.name, [hit.program.category, hit.program.agency].filter(Boolean).join(' · '), function () {
            acknowledgeAlert(key); ctx.navigate('manualdetail', { k: hit.key });
          }));
        } else if (hit.item) {
          var it = hit.item;
          list.appendChild(alertRow('변경', it.name, [data.gov24Deadline(it.raw), it.raw.org].filter(Boolean).join(' · '), function () {
            acknowledgeAlert(key); ctx.navigate('benefit', { cat: 'gov24', id: key });
          }));
        }
      });
      if (snap.total) {
        var ack = h('button', { type: 'button', class: 'btn-primary', text: '모두 읽음' });
        ack.addEventListener('click', function () { acknowledgeAllAlerts().then(function (s) { paint(s); ui.toast('모두 확인했어요'); }); });
        foot.appendChild(h('div', { class: 'pad-bottom' }));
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
    root.appendChild(hero('stack', '신청 전 확인하세요', '관심 제도는 별표로 저장해 두면 관심 탭의 지원에서 다시 볼 수 있어요.'));
    var list = h('div');
    root.appendChild(list);
    return data.supportPrograms().then(function (list2) {
      if (!ctx.isCurrent()) return root;
      list2.forEach(function (p) {
        var saved = store.isSaved(manualEntry(p));
        var pair = h('div', { class: 'fav-pair' });
        var row = h('button', { type: 'button', class: 'fav-name manual-row' },
          h('span', { class: 'row-ic' }, icon('stack')),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: p.name }), h('span', { class: 'row-sub', text: [p.category, p.audience, p.org].filter(Boolean).join(' · ') })),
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
      ctx.chrome({ title: p.name });
      var root = h('div');
      root.appendChild(h('div', { class: 'detail-title', text: p.name }));
      if (p.summary) root.appendChild(h('div', { class: 'info-box', text: p.summary }));
      root.appendChild(h('div', { class: 'detail-meta' }, h('span', { text: p.category }), h('span', { class: 'dot' }), h('span', { text: p.scope || '전국' })));
      var saved = store.isSaved(manualEntry(p));
      root.appendChild(h('div', { class: 'btn-grid' },
        mkBtn(saved ? '관심 해제' : '관심 저장', 'btn-outline', function () {
          store.toggleFavorite(manualEntry(p));
          ui.toast(store.isSaved(manualEntry(p)) ? '관심에 저장했어요' : '관심에서 해제했어요');
          app.refresh();
        }),
        mkBtn('공식 안내 보기', 'btn-outline', function () {
          if (/^https?:\/\//i.test(p.url)) ctx.navigate('external', { url: p.url, label: p.name + ' 공식 안내' });
          else ui.toast('공식 안내 주소가 없어요');
        })));
      root.appendChild(detailSection('지원 대상', [['대상', p.audience], ['내용', p.summary]]));
      root.appendChild(detailSection('신청 자격', [['자격', p.eligibility]]));
      root.appendChild(detailSection('접수 기관 · 주소', [['기관', [p.org, p.agency].filter(Boolean).join(' · ')], ['접수', p.receive], ['주소', p.address], ['문의', p.contact], ['신청 기간', p.deadline]]));
      var telMatch = String(p.contact || '').match(/[0-9][0-9\-]{6,}/);
      var tel = telMatch ? U.cleanPhone(telMatch[0]) : '';
      if (tel) {
        root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'phone', title: '전화 문의', sub: p.contact, onClick: function () { ctx.navigate('phone', { tel: tel, name: p.name }); } })));
      }
      if (p.use) {
        var useBox = h('div', { class: 'detail-section' }, h('h3', { text: p.use.title || '어디서 쓰나요?' }));
        if (p.use.description) useBox.appendChild(h('div', { class: 'prose', text: p.use.description }));
        (p.use.links || []).forEach(function (l) {
          var b = h('button', { type: 'button', class: 'btn-outline use-link-btn', text: l.label + ' ↗' });
          b.addEventListener('click', function () { ctx.navigate('external', { url: l.url, label: l.label }); });
          useBox.appendChild(b);
        });
        root.appendChild(useBox);
      }
      var rel = relatedRouteOf(p.key);
      root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'pin', title: '관련 서비스 보기', sub: rel.label, onClick: function () { ctx.navigate(rel.route, rel.params); } })));
      root.appendChild(h('p', { class: 'source-line', text: '자료 출처: 각 기관 공식 안내를 정리한 참고 자료예요. 자격·기간·금액은 해당 연도 공고에서 확인해 주세요.' }));
      return root;
    }).catch(function () { return ui.state({ icon: 'warning', title: '제도 안내를 불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }); });
  };

  /* ══════════════ 14~16 · 30~32 · 41: 이용처 찾기 (아이돌봄·문화누리·스포츠강좌) ══════════════ */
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
  S.use = function (ctx) {
    var k = ctx.params.k || 'childcare';
    var q = ctx.params.q || '';
    ctx.chrome({ title: useLabel(k) });
    var root = h('div');
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region'); } }));
    var field = h('input', { type: 'search', placeholder: '기관·매장 이름', attrs: { 'aria-label': '기관·매장 이름 검색', enterkeyhint: 'search' } });
    field.value = q;
    var searchBtn = h('button', { type: 'button', class: 'btn-primary search-go', text: '검색' });
    root.appendChild(h('div', { class: 'field-row use-search' }, field, searchBtn));
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], 'list', function (key) {
      if (key === 'map') ctx.navigate('usemap', paramsOfUse(k, field.value.trim() || q));
    }, '보기 방식'));
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'rows' });
    var foot = h('div');
    root.appendChild(status); root.appendChild(list); root.appendChild(foot);
    function go() { ctx.replace('use', paramsOfUse(k, field.value.replace(/\s+/g, ' ').trim())); }
    searchBtn.addEventListener('click', go);
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    return Promise.all([data.useDirectory(k, { q: q }), officialLinkFor(k)]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var r = res[0], link = res[1];
      status.textContent = store.regionLabel() + ' · ' + r.items.length + '곳' + (r.note ? ' · ' + r.note : '');
      if (!r.items.length) {
        list.appendChild(ui.state({
          icon: 'search', title: q ? '검색 결과 없음' : '등록된 이용처가 없어요',
          desc: q ? '“' + q + '”와 일치하는 ' + useLabel(k) + '이 없어요. 다른 검색어로 찾아보세요.' : store.regionLabel() + '에 등록된 ' + useLabel(k) + ' 자료가 아직 없어요. 공식 이용처 검색에서 확인해 보세요.',
          actions: q ? [{ label: '검색 초기화', primary: true, onClick: function () { ctx.replace('use', { k: k }); } }] : []
        }));
      } else {
        r.items.slice(0, 50).forEach(function (it) {
          list.appendChild(ui.row({ icon: 'pin', title: it.name, sub: useItemSub(it), onClick: function () { ctx.navigate('usedetail', { k: k, id: it.id }); } }));
        });
        if (r.items.length > 50) list.appendChild(note('상위 50곳만 보여 드려요. 검색어로 좁혀 보세요.'));
      }
      if (link) {
        var b = h('button', { type: 'button', class: 'btn-outline official-btn', text: link.label + ' ↗' });
        b.addEventListener('click', function () { ctx.navigate('external', { url: link.url, label: link.label }); });
        foot.appendChild(h('div', { class: 'pad-bottom' }));
        foot.appendChild(b);
        foot.appendChild(note('공식 이용처 목록에서 최신 정보를 확인할 수 있어요.'));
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
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], 'map', function (key) {
      if (key === 'list') ctx.navigate('use', paramsOfUse(k, q));
    }, '보기 방식'));
    var mapHost = h('div'); root.appendChild(mapHost);
    var noteBox = h('div'); root.appendChild(noteBox);
    var list = h('div', { class: 'rows' }); root.appendChild(list);
    var foot = h('div'); root.appendChild(foot);
    return Promise.all([data.useDirectory(k, { q: q }), officialLinkFor(k)]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var r = res[0], link = res[1];
      var withCoords = r.items.filter(function (it) { return U.validCoords(it.lat, it.lng); });
      noteBox.appendChild(note(store.regionLabel() + ' · ' + r.items.length + '곳' + (r.note ? ' · ' + r.note : '')));
      if (withCoords.length) {
        var handle = ui.mapView(mapHost, {
          center: [Number(withCoords[0].lat), Number(withCoords[0].lng)], zoom: 12, items: withCoords.slice(0, 80),
          onPick: function (it) { ctx.navigate('usedetail', { k: k, id: it.id }); },
          onFail: function () { mapHost.replaceChildren(ui.state({ icon: 'warning', title: '지도 연결 실패', desc: '목록 보기는 계속 사용할 수 있어요.', actions: [{ label: '목록으로', primary: true, onClick: function () { ctx.navigate('use', paramsOfUse(k, q)); } }] })); }
        });
        ctx.map(handle);
      } else {
        mapHost.replaceChildren(ui.guide('이 자료에는 좌표가 없어 지도에 표시할 수 없어요. 아래 목록에서 확인해 주세요.'));
      }
      if (!r.items.length) list.appendChild(ui.state({ icon: 'search', title: q ? '검색 결과 없음' : '등록된 이용처가 없어요', desc: '다른 검색어나 지역으로 찾아보세요.', actions: q ? [{ label: '검색 초기화', primary: true, onClick: function () { ctx.replace('usemap', { k: k }); } }] : [] }));
      else r.items.slice(0, 10).forEach(function (it) { list.appendChild(ui.row({ icon: 'pin', title: it.name, sub: useItemSub(it), onClick: function () { ctx.navigate('usedetail', { k: k, id: it.id }); } })); });
      if (r.items.length > 10) {
        var more = h('button', { type: 'button', class: 'btn-outline', text: '목록에서 모두 보기' });
        more.addEventListener('click', function () { ctx.navigate('use', paramsOfUse(k, q)); });
        list.appendChild(h('div', { class: 'pad-bottom' }));
        list.appendChild(more);
      }
      if (!r.items.length) {
        var lb = h('button', { type: 'button', class: 'btn-outline', text: '목록으로' });
        lb.addEventListener('click', function () { ctx.navigate('use', paramsOfUse(k, q)); });
        list.appendChild(lb);
      }
      if (link) {
        var b = h('button', { type: 'button', class: 'btn-outline official-btn', text: link.label + ' ↗' });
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
      ctx.chrome({ title: it.name });
      var root = h('div');
      root.appendChild(hero('pin', it.name, useLabel(k)));
      root.appendChild(h('div', { class: 'card-box' },
        h('strong', { text: '주소' }), h('p', { text: it.address || it.district || '주소 정보 없음' }),
        it.phone ? h('strong', { text: '전화' }) : null,
        it.phone ? h('p', { text: it.phone }) : null));
      var entry = { source: 'use', id: it.id, kind: 'place', name: it.name, route: 'usedetail', k: k, hash: '', modified: '', addedAt: '' };
      var saved = store.isSaved(entry);
      var phone = U.cleanPhone(it.phone || '');
      var btns = [];
      if (phone) btns.push(mkBtn('전화 문의', 'btn-outline', function () { ctx.navigate('phone', { tel: phone, name: it.name }); }));
      btns.push(mkBtn('지도', phone ? 'btn-outline' : 'btn-primary', function () { ctx.navigate('usemap', { k: k }); }));
      vals(btns);
      root.appendChild(h('div', { class: 'btn-row' }, btns));
      var favPair = h('div', { class: 'btn-row single' });
      var fav = mkBtn(saved ? '관심 해제' : '관심 저장', 'btn-outline', function () {
        store.toggleFavorite(entry);
        ui.toast(store.isSaved(entry) ? '관심에 저장했어요' : '관심에서 해제했어요');
        app.refresh();
      });
      favPair.appendChild(fav);
      root.appendChild(favPair);
      if (link) {
        var ob = h('button', { type: 'button', class: 'btn-outline official-btn', text: link.label + ' ↗' });
        ob.addEventListener('click', function () { ctx.navigate('external', { url: link.url, label: link.label }); });
        root.appendChild(h('div', { class: 'pad-bottom' }));
        root.appendChild(ob);
      }
      root.appendChild(note('기관·매장 정보는 공개 자료 기준이에요. 방문 전 운영 시간과 가능 여부를 기관에 확인해 주세요.'));
      return root;
    }).catch(function () { return ui.state({ icon: 'warning', title: '이용처를 불러오지 못했어요', desc: '연결을 확인하고 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: function () { app.refresh(); } }] }); });
  };
  function vals(a) { return a; }

  /* ══════════════ 12: 지원사업 허브 ══════════════ */
  S.support = function (ctx) {
    ctx.chrome({ title: '지원사업' });
    var root = h('div');
    root.appendChild(hero('tag', '내게 맞는 지원 찾기', '혜택부터 실제 이용할 곳까지 확인하세요.'));
    root.appendChild(h('div', { class: 'btn-row' },
      mkBtn('개인 혜택', 'btn-primary', function () { ctx.navigate('gov'); }),
      mkBtn('사업자 지원', 'btn-outline', function () { ctx.navigate('business'); })));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: '직업훈련', sub: '고용24 모집 과정', onClick: function () { ctx.navigate('training'); } }),
      ui.row({ icon: 'tag', title: '에너지바우처', sub: '가맹점 찾기', onClick: function () { ctx.navigate('energy'); } }),
      ui.row({ icon: 'stack', title: '주요 제도 매뉴얼', sub: '대상 · 자격 · 신청 방법', onClick: function () { ctx.navigate('manual'); } })));
    root.appendChild(ui.sectionHead('이용처 찾기'));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'pin', title: '아이돌봄 제공기관', sub: '지역별 센터와 전화번호', onClick: function () { ctx.navigate('use', { k: 'childcare' }); } }),
      ui.row({ icon: 'pin', title: '문화누리카드 이용처', sub: '등록 서점·영화관·체육시설', onClick: function () { ctx.navigate('use', { k: 'culture' }); } }),
      ui.row({ icon: 'pin', title: '스포츠강좌 시설', sub: '등록 체육시설·강좌', onClick: function () { ctx.navigate('use', { k: 'sports' }); } })));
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
  S.gov = function (ctx) {
    var p = ctx.params || {};
    var mode = p.mode === 'youth' ? 'youth' : (p.mode === 'situation' ? 'situation' : 'all');
    var match = p.match === 'match' ? 'match' : (p.match === 'urgent' ? 'urgent' : 'all');
    var sort = p.sort === 'deadline' ? 'deadline' : (p.sort === 'name' ? 'name' : 'latest');
    var q = p.q || '';
    var root = h('div');
    var field = h('input', { type: 'search', placeholder: '사업명 검색', attrs: { 'aria-label': '사업명 검색' } });
    field.value = q;
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
    root.appendChild(ui.seg([{ key: 'all', label: '전체' }, { key: 'youth', label: '청년' }, { key: 'situation', label: '내 조건' }], mode === 'situation' ? 'situation' : (mode === 'youth' ? 'youth' : 'all'), function (key) {
      if (key === 'situation') ctx.navigate('conditions', { from: 'gov' });
      else if (key === 'youth') ctx.navigate('youth');
      else ctx.replace('gov', paramsOfGov({ match: match === 'all' ? '' : match, sort: sort === 'latest' ? '' : sort, q: q }));
    }, '개인 혜택 보기'));
    var cond = store.readConditions();
    var condLine = h('div', { class: 'cond-line' },
      h('span', { class: 'cond-text', text: '내 조건: ' + (store.conditionSummary() || '설정 안 함') }));
    var change = h('button', { type: 'button', class: 'link-inline', text: (cond.band || cond.tags.length) ? '변경' : '설정' });
    change.addEventListener('click', function () { ctx.navigate('conditions', { from: 'gov' }); });
    condLine.appendChild(change);
    root.appendChild(condLine);
    var matchChips = h('div', { class: 'chips-wrap' });
    [['all', '전체'], ['match', '내 조건'], ['urgent', '마감 임박']].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(match === o[0]) } });
      b.addEventListener('click', function () {
        ctx.replace('gov', paramsOfGov({ mode: mode === 'youth' ? 'youth' : '', match: o[0] === 'all' ? '' : o[0], sort: sort === 'latest' ? '' : sort, q: q }));
      });
      matchChips.appendChild(b);
    });
    root.appendChild(matchChips);
    var sortChips = h('div', { class: 'chips-wrap' });
    [['latest', '최신순'], ['deadline', '마감 임박순'], ['name', '이름순']].forEach(function (o) {
      var b = h('button', { type: 'button', text: o[1], attrs: { 'aria-pressed': String(sort === o[0]) } });
      b.addEventListener('click', function () {
        ctx.replace('gov', paramsOfGov({ mode: mode === 'youth' ? 'youth' : '', match: match === 'all' ? '' : match, sort: o[0] === 'latest' ? '' : o[0], q: q }));
      });
      sortChips.appendChild(b);
    });
    root.appendChild(sortChips);
    if (match === 'match') root.appendChild(note('내 조건과 공개 자료의 대상 태그를 맞춰 본 참고 추천이에요. 실제 신청 자격은 기관 안내로 확인해 주세요.'));
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    var timer = U.debounce(function () {
      ctx.replace('gov', paramsOfGov({ mode: mode === 'youth' ? 'youth' : '', match: match === 'all' ? '' : match, sort: sort === 'latest' ? '' : sort, q: field.value.trim() }));
    }, 300);
    field.addEventListener('input', timer);
    var my = ctx.token;
    return Promise.all([data.scoped('gov24', {}), ensureAlerts().catch(function () { return null; })]).then(function (arr) {
      if (!ctx.isCurrent()) return root;
      var res = arr[0];
      var qn = U.norm(q);
      var today = U.todayKst();
      var items = res.items.filter(function (it) {
        if (qn && (it.name + ' ' + (it.raw.summary || '')).toLowerCase().indexOf(qn) < 0) return false;
        if (mode === 'youth' && !youthMatch(it)) return false;
        if ((mode === 'situation' || match === 'match') && !conditionMatch(it, cond)) return false;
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
      var needCond = (mode === 'situation' || match === 'match') && !(cond.band || cond.tags.length);
      if (res.note) status.textContent = res.note;
      if (needCond) {
        list.appendChild(ui.state({ icon: 'tag', title: '내 조건을 먼저 골라 주세요', desc: '나이와 상황을 고르면 그 조건에 맞는 혜택을 추려 드려요.', actions: [{ label: '내 조건 선택', primary: true, onClick: function () { ctx.navigate('conditions', { from: 'gov' }); } }] }));
        return root;
      }
      if (!items.length) {
        list.appendChild(ui.state({
          icon: 'tag', title: q ? '검색 결과 없음' : (match === 'urgent' ? '마감 임박 혜택이 없어요' : '표시할 혜택이 없어요'),
          desc: q ? '“' + q + '”와 일치하는 사업이 없어요. 다른 검색어로 찾아보세요.' : (match === 'urgent' ? '오늘부터 7일 안에 마감하는 혜택이 없어요. 전체 혜택을 확인해 보세요.' : '이 조건에 맞는 지원사업이 없어요. 조건을 바꿔 보세요.'),
          actions: match !== 'all' ? [{ label: '전체 보기', primary: true, onClick: function () { ctx.replace('gov', paramsOfGov({ mode: mode === 'youth' ? 'youth' : '', sort: sort === 'latest' ? '' : sort, q: q })); } }] : []
        }));
        return root;
      }
      status.textContent = store.regionLabel() + ' · ' + items.length + '건' + (res.scope === 'province' && store.district ? ' (' + store.fullName(store.region) + ' 전체 포함)' : '') + (match === 'urgent' ? ' · 오늘~7일 안 마감' : '');
      items.slice(0, 100).forEach(function (it) {
        var badge = badgeFor(it);
        list.appendChild(ui.row({
          icon: 'tag', title: it.name,
          sub: data.gov24Deadline(it.raw) + (it.raw.org ? ' · ' + it.raw.org : ''),
          html: badge ? '<span class="benefit-badge ' + (badge === 'NEW' ? 'new' : 'changed') + '">' + badge + '</span>' : null,
          onClick: function () { ctx.navigate('benefit', { cat: 'gov24', id: it.id }); }
        }));
      });
      if (items.length > 100) list.appendChild(note('상위 100건만 보여 드려요. 검색어로 좁혀 보세요.'));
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
        var pair = h('div', { class: 'fav-pair' });
        var row = ui.row({ icon: 'calendar', title: rec.title, sub: rec.sub, className: 'fav-name rec-row', onClick: function () { ctx.navigate(rec.route, { cat: rec.cat, id: rec.id }); } });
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
    var q = p.q || '';
    ctx.chrome({ title: '에너지바우처' });
    var root = h('div');
    root.appendChild(ui.guide('일부 사용처만 수록한 표본이에요. 전체 사용처는 공식 안내에서 확인하세요.'));
    root.appendChild(ui.row({ icon: 'pin', title: store.regionLabel(), sub: '지역 변경', onClick: function () { ctx.navigate('region'); } }));
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], 'list', function (key) {
      if (key === 'map') ctx.navigate('energyMap', issuer ? { issuer: issuer } : {});
    }, '보기 방식'));
    root.appendChild(h('h3', { class: 'sec-title', text: '카드사' }));
    var chipsBox = h('div', { class: 'chips-wrap' });
    root.appendChild(chipsBox);
    var status = h('p', { class: 'note' }); var list = h('div', { class: 'rows' });
    root.appendChild(status); root.appendChild(list);
    var foot = h('div'); root.appendChild(foot);
    var my = ctx.token;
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
      status.textContent = store.regionLabel() + ' · ' + rows.length + '곳' + (issuer ? ' · ' + issuer.replace(/카드$/, '') : '') + (res.note ? ' · ' + res.note : '');
      if (!rows.length) {
        list.appendChild(ui.state({ icon: 'pin', title: '표시할 가맹점이 없어요', desc: store.regionLabel() + '에 수록된 ' + (issuer || '에너지바우처') + ' 가맹점 표본이 없어요. 공식 사용처에서 확인해 보세요.', actions: [{ label: '전체 카드사', primary: true, onClick: function () { ctx.replace('energy', {}); } }] }));
      } else {
        rows.slice(0, 100).forEach(function (it) {
          list.appendChild(ui.row({ icon: 'pin', title: it.name, sub: [it.address, String(it.raw.category || '').split(',').map(function (s) { return s.trim(); }).join('·')].filter(Boolean).join(' · '), onClick: function () { ctx.navigate('energydetail', { cat: 'energy', id: it.id }); } }));
        });
        if (rows.length > 100) list.appendChild(note('상위 100곳만 보여 드려요.'));
      }
      foot.appendChild(note('표본 수록 · 전체 ' + (meta.total ? Number(meta.total).toLocaleString('ko-KR') + '곳 중 표본 ' + res.items.length + '곳' : '일부') + ' · 기준일 ' + (meta.checkedDate || '확인 필요')));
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
    var card = h('div', { class: 'shop-card' });
    var top = h('div', { class: 'shop-top' });
    var nameBtn = h('button', { type: 'button', class: 'shop-name', text: item.name });
    nameBtn.addEventListener('click', function () { ctx.navigate('shopdetail', { cat: 'shops', id: item.id }); });
    var heart = h('button', { type: 'button', class: 'shop-heart' + (saved ? ' on' : ''), aria: { label: item.name + (saved ? ' 관심 업소 해제' : ' 관심 업소 저장'), pressed: String(saved) } }, icon('heart', null, saved));
    heart.addEventListener('click', function () {
      var on = store.toggleShopFavorite(item);
      heart.classList.toggle('on', on); heart.setAttribute('aria-pressed', String(on));
      heart.setAttribute('aria-label', item.name + (on ? ' 관심 업소 해제' : ' 관심 업소 저장'));
      heart.replaceChildren(icon('heart', null, on));
      ui.toast(on ? '관심 업소에 저장했어요' : '관심 업소에서 해제했어요');
    });
    top.appendChild(nameBtn); top.appendChild(heart);
    card.appendChild(top);
    card.appendChild(h('p', { class: 'shop-meta', text: [(item.raw && item.raw.category), item.address].filter(Boolean).join(' · ') }));
    var low = data.shopLowest(item);
    card.appendChild(h('div', { class: 'shop-line' },
      h('strong', { class: 'shop-price', text: low ? (low.name ? low.name + ' ' : '') + U.won(low.price) : '가격 정보 없음' }),
      h('span', { class: 'pay-pill' + (payments && payments.labels && payments.labels.length ? '' : ' warn'), text: payPillText(payments) })));
    var acts = h('div', { class: 'shop-actions' });
    acts.appendChild(mkBtn('상세', 'btn-outline', function () { ctx.navigate('shopdetail', { cat: 'shops', id: item.id }); }));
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
    if (ids.length) {
      var c = h('button', { type: 'button', class: 'link-inline clear-cmp', text: '비우기' });
      c.addEventListener('click', function () { store.clearCompare(); app.refresh(); });
      wrap.appendChild(c);
    }
    return wrap;
  }
  function shopsScreen(ctx, isMap) {
    var st = shopState(ctx);
    ctx.chrome({ title: isMap ? '착한가격 지도' : '착한가격' });
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'list', label: '목록' }, { key: 'map', label: '지도' }], isMap ? 'map' : 'list', function (key) {
      if (key === 'map') ctx.navigate('shopsMap', paramsOfShop(st));
      else ctx.navigate('shops', paramsOfShop(st));
    }, '보기 방식'));
    var field = h('input', { type: 'search', placeholder: '업소·메뉴 검색', attrs: { 'aria-label': '업소·메뉴 검색' } });
    field.value = st.q;
    root.appendChild(h('div', { class: 'search-field' }, icon('search'), field));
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
    var status = h('p', { class: 'note' });
    var list = h('div', { class: 'shop-list' });
    root.appendChild(status); root.appendChild(list);
    root.appendChild(compareBar());
    var timer = U.debounce(function () { ctx.replace(isMap ? 'shopsMap' : 'shops', paramsOfShop(Object.assign({}, st, { q: field.value.trim() }))); }, 300);
    field.addEventListener('input', timer);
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
        status.textContent = '';
        list.appendChild(ui.state({
          icon: 'search', title: '조건에 맞는 업소가 없어요',
          desc: st.budget > 0 ? U.won(st.budget) + ' 이하 메뉴가 있는 업소가 없어요. 예산을 늘려 보세요.' : '검색어를 지우거나 다른 지역을 골라 보세요.',
          actions: st.budget > 0 || st.q ? [{ label: '조건 초기화', primary: true, onClick: function () { ctx.replace(isMap ? 'shopsMap' : 'shops', {}); } }] : [{ label: '지역 변경', primary: true, onClick: function () { ctx.navigate('region'); } }]
        }));
        return root;
      }
      status.textContent = store.regionLabel() + ' · ' + rows.length + '곳' + (st.budget > 0 ? ' · 대표 메뉴 ' + U.won(st.budget) + ' 이하' : '') + (res[0].note ? ' · ' + res[0].note : '');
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

  /* 39: 착한가격 관심 업소 */
  S.favshops = function (ctx) {
    ctx.chrome({ title: '착한가격 관심 업소' });
    var root = h('div');
    root.appendChild(ui.seg([{ key: 'place', label: '장소' }, { key: 'event', label: '행사' }, { key: 'support', label: '지원' }], 'place', function (key) {
      if (key === 'event') ctx.replace('favnews', {}); else if (key === 'support') ctx.replace('favsupport', {}); else ctx.replace('fav', {});
    }, '관심 항목 종류'));
    var list = h('div', { class: 'shop-list' });
    root.appendChild(list);
    return Promise.all([data.loadRaw('shops'), data.primePayments()]).then(function (res) {
      if (!ctx.isCurrent()) return root;
      var ids = store.shopFavoriteIds();
      var items = res[0].items.filter(function (it) { return ids.indexOf(String(it.id)) > -1; });
      if (!items.length) {
        root.appendChild(ui.state({ icon: 'heart', title: '아직 저장한 관심 업소가 없어요', desc: '착한가격 목록에서 하트를 누르면 여기에 모여요.', actions: [{ label: '더 찾아보기', primary: true, onClick: function () { ctx.navigate('shops'); } }] }));
        return root;
      }
      var compareIds = store.readCompare();
      items.forEach(function (it) { list.appendChild(shopCard(ctx, it, data.shopPaymentsNow(it), compareIds)); });
      list.appendChild(h('div', { class: 'pad-bottom' }));
      list.appendChild(mkBtn('더 찾아보기', 'btn-outline', function () { ctx.navigate('shops'); }));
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
          title: '선택한 업소 비교',
          build: function (body) {
            body.appendChild(note('대표 메뉴 가격 기준이에요. 서로 다른 메뉴는 메뉴명과 가격을 함께 표시해요.'));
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
              var b2 = h('button', { type: 'button', class: 'btn-primary', text: '상세 보기' });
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

  /* ══════════════ 상세 화면 상단 추가 블록(20 결제수단·비교 / 21·48 공공시설 예약) ══════════════ */
  function topExtras(ctx, item) {
    var box = h('div');
    if (item.cat === 'shops') {
      var cmpId = String(item.id);
      var row = h('div', { class: 'btn-row' },
        mkBtn('지도 보기', 'btn-outline', function () { ctx.navigate('shopsMap', { q: item.name }); }),
        (function () {
          var inC = store.readCompare().indexOf(cmpId) > -1;
          var b = h('button', { type: 'button', class: inC ? 'btn-primary' : 'btn-outline', text: inC ? '✓ 비교 해제' : '비교 담기' });
          b.addEventListener('click', function () {
            var r = store.toggleCompare(cmpId);
            if (!r.ok) { ui.toast('비교는 두 곳까지 담을 수 있어요. 기존 한 곳을 먼저 해제해 주세요'); return; }
            ui.toast(r.on ? '비교에 담았어요 (' + store.readCompare().length + '/2)' : '비교에서 뺐어요');
            app.refresh();
          });
          return b;
        })());
      box.appendChild(row);
      var payBox = h('div', { class: 'detail-section' });
      box.appendChild(payBox);
      data.shopPayments(item).then(function (pay) {
        payBox.replaceChildren();
        payBox.appendChild(h('h3', { text: '결제수단' }));
        var badges = h('div', { class: 'pay-badges' });
        pay.labels.forEach(function (l) { badges.appendChild(h('span', { class: 'pay-badge', text: l })); });
        if (pay.unconfirmed.length || !pay.labels.length) badges.appendChild(h('span', { class: 'pay-badge warn', text: '확인 필요' }));
        payBox.appendChild(badges);
        payBox.appendChild(note(pay.labels.length ? '공식 가맹점 자료 기준 · 사용 가능 여부는 방문 전 매장에 확인하세요.' : '공식 명단에서 확인되지 않았어요. 사용 전 매장에 확인하세요.'));
        if (pay.unconfirmed.length) {
          var list = h('div', { class: 'rows' });
          pay.unconfirmed.slice(0, 3).forEach(function (u) {
            var b = h('button', { type: 'button', class: 'link-row' },
              h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: u.name + ' 공식 사용처 확인' }), h('span', { class: 'row-sub', text: '공식 안내에서 검색해 확인하세요' })), icon('arrow', 'chev'));
            b.addEventListener('click', function () { ctx.navigate('external', { url: u.url, label: u.name + ' 공식 사용처' }); });
            list.appendChild(b);
          });
          payBox.appendChild(list);
        } else {
          var off = h('button', { type: 'button', class: 'btn-outline official-btn', text: '공식 사용처 확인 ↗' });
          off.addEventListener('click', function () { ctx.navigate('external', { url: 'https://www.onnuri.gift/place/place-search', label: '온누리상품권 공식 사용처' }); });
          payBox.appendChild(off);
        }
      });
      return box;
    }
    if (item.cat === 'facilities') {
      var card = h('div', { class: 'apply-card' });
      box.appendChild(card);
      data.bookingInfo(item).then(function (info) {
        card.replaceChildren();
        var hasUrl = /^https?:\/\//i.test(info.url);
        var headDesc = hasUrl ? (info.kind === 'search' ? '예약 주소를 확인 중이에요. 공유누리 검색이나 담당 기관 문의로 확인하세요.' : info.steps) : '예약 주소를 확인 중이에요. 담당 기관에 문의하세요.';
        card.appendChild(h('div', { class: 'apply-head' },
          h('div', { class: 'apply-ic' }, icon('calendar')),
          h('div', {}, h('h3', { text: '어디서 신청하나요?' }), h('p', { text: headDesc }))));
        if (hasUrl) {
          var go = h('button', { type: 'button', class: 'btn-primary', text: info.kind === 'search' ? '공유누리에서 시설 검색' : (info.kind === 'detail' ? '예약·신청 바로가기' : '공식 홈페이지 열기') });
          go.addEventListener('click', function () { ctx.navigate('external', { url: info.url, label: (info.portal || '공식 안내') + ' · ' + item.name }); });
          card.appendChild(go);
        }
        if (info.kind !== 'detail') {
          var sh = h('button', { type: 'button', class: 'btn-outline', text: '공유누리 간편예약' });
          sh.addEventListener('click', function () { ctx.navigate('external', { url: data.ESHARE_SEARCH, label: '공유누리 간편예약 검색' }); });
          card.appendChild(h('div', { class: 'pad-bottom' }));
          card.appendChild(sh);
        }
        var pair = h('div', { class: 'btn-row' });
        if (info.phone) pair.appendChild(mkBtn('전화 문의', 'btn-outline', function () { ctx.navigate('phone', { tel: info.phone, name: item.name }); }));
        if (info.email) {
          var mail = h('button', { type: 'button', class: 'btn-outline', text: '이메일' });
          mail.addEventListener('click', function () { try { location.href = 'mailto:' + info.email; } catch (e) { ui.toast('메일 앱을 열지 못했어요'); } });
          pair.appendChild(mail);
        }
        if (pair.childNodes.length) card.appendChild(pair);
        if (!info.phone && !info.email) card.appendChild(note('공개 자료에 전화·이메일이 없어요. 공식 안내에서 문의처를 확인해 주세요.'));
        if (info.kind === 'search') card.appendChild(note('시설별 신청 페이지는 아직 확인되지 않았어요. 공유누리는 등록 여부를 확인할 수 있는 검색 경로예요.'));
      });
      return box;
    }
    return null;
  }
  NK.v41 = { topExtras: topExtras };

  /* ══════════════ 10 · 50~52: 관심 탭(개인화 카드 + 저장한 항목 동기화) ══════════════ */
  function favRouteOf(entry) { return entry.route || data.detailRouteFor(entry.source || '') || 'detail'; }
  function favScreen(ctx, forcedTab) {
    var tab = forcedTab || ctx.params.tab || 'place';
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
    if (!labels.length) pills.appendChild(h('span', { class: 'note', text: '아직 설정한 조건이 없어요. 내 조건을 고르면 맞는 혜택을 추려 드려요.' }));
    else labels.slice(0, 10).forEach(function (l) { pills.appendChild(h('span', { class: 'pill-tag', text: l })); });
    card.appendChild(pills);
    var kw = store.readKeywords();
    card.appendChild(ui.row({ icon: 'tag', title: '관심 키워드', sub: kw.length ? kw.join(' · ') : '추가하기', onClick: function () { ctx.navigate('keywords'); } }));
    card.appendChild(ui.row({ icon: 'bell', title: '관심 혜택 알림', sub: NK.push && NK.push.androidBridge && NK.push.androidBridge() ? 'Android 앱 연결됨' : 'Android 앱 전용', onClick: function () { ctx.navigate('androidnotify'); } }));
    root.appendChild(card);
    var shopIds = store.shopFavoriteIds();
    root.appendChild(h('div', { class: 'rows' }, ui.row({ icon: 'heart', title: '착한가격 관심 업소', sub: shopIds.length ? '저장한 업소 ' + shopIds.length + '곳' : '아직 저장한 업소가 없어요', onClick: function () { ctx.navigate('favshops'); } })));
    root.appendChild(h('h3', { class: 'sec-title', text: '저장한 항목' }));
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
    } else {
      rows.forEach(function (f) {
        var nameBtn = h('button', { type: 'button', class: 'fav-name', text: f.name || '(이름 없는 항목)' });
        nameBtn.addEventListener('click', function () {
          if (f.route === 'manualdetail') ctx.navigate('manualdetail', { k: String(f.id).replace(/^support:/, '') });
          else if (f.route === 'usedetail') ctx.navigate('usedetail', { k: f.k || 'childcare', id: f.id });
          else if (f.route) ctx.navigate(f.route, { cat: f.source || 'facilities', id: f.id });
          else if (f.kind === 'gov24' || f.source === 'gov24') ctx.navigate('benefit', { cat: 'gov24', id: f.id });
          else ctx.navigate('detail', { cat: f.source || 'facilities', id: f.id });
        });
        var star = h('button', { type: 'button', class: 'fav-star filled', aria: { label: (f.name || '항목') + ' 관심 해제' } }, icon('star', null, true));
        star.addEventListener('click', function () { ctx.navigate('unsave', { cat: f.source || 'facilities', id: f.id, name: f.name || '', kind: f.kind || '', from: 'fav' }); });
        list.appendChild(h('div', { class: 'fav-pair' }, nameBtn, star));
      });
      root.appendChild(note('기기에만 저장 · 로그인 없이 이 브라우저에 보관해요 (관심 ' + all.length + '개)'));
    }
    if (NK.alerts) ensureAlerts().then(function (snap) { if (snap.total && ctx.isCurrent()) bannerHost.replaceChildren(NK.alertsBanner(snap)); });
    return root;
  }
  S.fav = function (ctx) { return favScreen(ctx, ctx.params.tab === 'event' ? 'event' : (ctx.params.tab === 'support' ? 'support' : 'place')); };
  S.favnews = function (ctx) { return favScreen(ctx, 'event'); };
  S.favsupport = function (ctx) { return favScreen(ctx, 'support'); };
})();
