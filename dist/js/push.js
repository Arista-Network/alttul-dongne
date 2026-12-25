/* 동네콕 V4.1 — 웹 푸시 구독 (새 소식 알림 받기)
   push-hub Worker(https://push-hub.joowoopyung.workers.dev) 로 구독을 보낸다.
   켜기: Notification.requestPermission() → serviceWorker.ready → pushManager.subscribe(VAPID 공개키) → POST /subscribe
   끄기: sub.unsubscribe() → POST /unsubscribe
   상태: unknown(확인 중) / busy(처리 중) / unsupported(미지원) / denied(권한 차단) / off(꺼짐) / on(켜짐)
         savefail(저장 실패 · 다시 시도) / unfreezefail(해제 실패 · 다시 시도)
   v4.1: 실패 상태 보존·남은 단계 재시도, 상태별 문구 정리, 알림 허용 방법/Android 관심 알림 안내 화면 추가 */
(function () {
  var NK = window.NK, h = NK.h, icon = NK.icon, ui = NK.ui;
  var PUSH_HUB = 'https://push-hub.joowoopyung.workers.dev';
  var VAPID_PUBLIC_KEY = 'BB6V9Z7DsZPmKhfW1CUEvcmecF-GL3RLlzj5dG4Zcgkq3n4A_CGgqaSjC0Dua6RCgeFvm-3kkZMUuPZeq7WyIA8';
  var APP = 'dongnekok';
  var state = { mode: 'unknown', busy: false, busyAction: 'connect', pendingEndpoint: '' };
  var rows = [];
  var pending = null;
  var listeners = [];

  function supported() {
    return !!(window.isSecureContext && 'serviceWorker' in navigator && typeof PushManager === 'function' &&
      typeof Notification === 'function' && typeof Notification.requestPermission === 'function');
  }
  function b64ToU8(s) {
    var pad = '='.repeat((4 - s.length % 4) % 4);
    var b = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
  function mode() {
    if (state.busy) return 'busy';
    if (!supported()) return 'unsupported';
    return state.mode;
  }
  var TEXT = {
    unknown: '확인 중',
    busy: '연결 중',
    unsupported: '이 환경에서는 지원하지 않아요',
    denied: '권한 차단 · 허용 방법 보기',
    off: '꺼짐',
    on: '켜짐',
    savefail: '저장 실패 · 다시 시도',
    unfreezefail: '해제 실패 · 다시 시도'
  };
  function statusText(m) { return m === 'busy' ? (state.busyAction === 'disconnect' ? '해제 중' : '연결 중') : (TEXT[m] || TEXT.off); }
  function isOnLike(m) { return m === 'on' || m === 'unfreezefail'; }
  function isBlocked(m) { return m === 'denied' || m === 'unsupported'; }

  function emit() { listeners.forEach(function (fn) { try { fn(); } catch (e) {} }); }

  function syncRows() {
    rows = rows.filter(function (r) { return r.btn && r.btn.isConnected; });
    var m = mode(), on = isOnLike(m), blocked = isBlocked(m), fail = (m === 'savefail' || m === 'unfreezefail');
    rows.forEach(function (r) {
      r.subEl.textContent = statusText(m);
      r.btn.setAttribute('aria-checked', String(m === 'on'));
      r.btn.setAttribute('aria-pressed', String(on));
      r.btn.setAttribute('data-state', m);
      r.swEl.className = 'switch' + (on ? ' on' : '') + (fail ? ' fail' : '');
      var showSwitch = !blocked;
      if (!showSwitch) { if (r.swEl.parentNode) r.swEl.parentNode.removeChild(r.swEl); }
      else if (!r.swEl.parentNode) r.btn.appendChild(r.swEl);
      if (r.detailEl) r.detailEl.textContent = fail ? (m === 'savefail' ? '알림을 저장하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.' : '알림 해제를 마치지 못했어요. 다시 시도하면 남은 단계만 처리해요.') : '';
      r.btn.disabled = (m === 'busy');
    });
  }

  /* 설정·전체 메뉴·알림 화면에 넣는 ‘새 소식 알림 받기’ 스위치 행
     opts: { onOpen: 메뉴행처럼 알림 화면으로 이동, onGuide: 차단·미지원 안내 화면으로 이동 } */
  function row(opts) {
    opts = opts || {};
    var m = mode();
    var subEl = h('span', { class: 'row-sub', text: statusText(m) });
    var swEl = h('span', { class: 'switch' + (isOnLike(m) ? ' on' : ''), attrs: { 'aria-hidden': 'true' } });
    var detailEl = h('span', { class: 'row-sub push-detail', text: '' });
    var main = h('span', { class: 'row-main' },
      h('span', { class: 'row-title', text: '새 소식 알림 받기' }), subEl, detailEl);
    var btn = h('button', { type: 'button', class: 'check-row', attrs: { role: 'switch', 'aria-checked': String(m === 'on'), 'aria-pressed': String(isOnLike(m)) } },
      h('span', { class: 'row-ic' }, icon('bell')), main, swEl);
    btn.addEventListener('click', function () {
      if (opts.onOpen) { opts.onOpen(); return; }
      var cur = mode();
      if (isBlocked(cur)) {
        if (opts.onGuide) opts.onGuide(cur);
        else ui.toast(cur === 'denied' ? '알림 권한이 꺼져 있어요. 브라우저 설정에서 허용으로 바꿔 주세요' : '이 브라우저에서는 알림을 지원하지 않아요');
        return;
      }
      toggle();
    });
    rows.push({ btn: btn, subEl: subEl, swEl: swEl, detailEl: detailEl });
    if (state.mode === 'unknown') refresh();
    syncRows();
    return btn;
  }

  function refresh() {
    if (!supported()) { if (!state.busy) { state.mode = 'unsupported'; syncRows(); } return Promise.resolve(); }
    if (pending) return pending;
    if (Notification.permission === 'denied') { if (!state.busy) { state.mode = 'denied'; syncRows(); } return Promise.resolve(); }
    pending = navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (state.busy) return;
      if (sub) { state.mode = 'on'; state.pendingEndpoint = ''; }
      else if (state.mode === 'unfreezefail' && state.pendingEndpoint) { state.mode = 'unfreezefail'; }
      else state.mode = 'off';
    }).catch(function () {
      if (!state.busy) state.mode = supported() ? (state.mode === 'savefail' || state.mode === 'unfreezefail' ? state.mode : 'off') : 'unsupported';
    }).then(function () { pending = null; syncRows(); });
    return pending;
  }

  function toggle() {
    if (state.busy) return Promise.resolve();
    var m = mode();
    if (m === 'unknown') return refresh();
    if (m === 'unsupported') { ui.toast('이 브라우저에서는 알림을 지원하지 않아요'); return Promise.resolve(); }
    if (m === 'denied') { ui.toast('알림 권한이 꺼져 있어요. 브라우저 설정에서 허용으로 바꿔 주세요'); return Promise.resolve(); }
    if (m === 'on' || m === 'unfreezefail') return disable();
    return enable();
  }

  function enable() {
    if (state.busy) return Promise.resolve();
    state.busy = true; state.busyAction = 'connect'; syncRows(); emit();
    var sub = null, ok = false;
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') {
        state.busy = false;
        state.mode = perm === 'denied' ? 'denied' : 'off';
        syncRows(); emit();
        if (perm === 'denied') ui.toast('알림 권한이 꺼져 있어요');
        return;
      }
      return navigator.serviceWorker.ready.then(function (reg) {
        var key = b64ToU8(VAPID_PUBLIC_KEY);
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(function (e) {
          return reg.pushManager.getSubscription().then(function (old) {
            if (!old) throw e;
            return old.unsubscribe().then(function () {
              return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
            });
          });
        }).then(function (s) {
          sub = s;
          return fetch(PUSH_HUB + '/subscribe', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ app: APP, subscription: typeof s.toJSON === 'function' ? s.toJSON() : s })
          });
        }).then(function (res) {
          if (!res.ok) throw new Error('subscribe ' + res.status);
          ok = true;
        });
      });
    }).catch(function () { ok = false; }).then(function () {
      state.busy = false;
      if (ok) { state.mode = 'on'; state.pendingEndpoint = ''; syncRows(); emit(); ui.toast('새 소식 알림을 켰어요'); return; }
      var cleanup = sub && sub.unsubscribe ? sub.unsubscribe().catch(function () {}) : Promise.resolve();
      return cleanup.then(function () {
        state.mode = !supported() ? 'unsupported' : (Notification.permission === 'denied' ? 'denied' : 'savefail');
        syncRows(); emit();
        ui.toast('알림을 켜지 못했어요. 잠시 뒤 다시 시도해 주세요');
      });
    });
  }

  function disable() {
    if (state.busy) return Promise.resolve();
    state.busy = true; state.busyAction = 'disconnect'; syncRows(); emit();
    var ok = true, endpoint = state.pendingEndpoint || '';
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (sub) {
        endpoint = endpoint || sub.endpoint;
        return sub.unsubscribe().catch(function () { ok = false; });
      }
      if (!endpoint) throw new Error('no subscription');
    }).then(function () {
      return fetch(PUSH_HUB + '/unsubscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app: APP, endpoint: endpoint })
      }).then(function (res) { if (res && !res.ok) ok = false; }).catch(function () { ok = false; });
    }).catch(function () { ok = false; }).then(function () {
      state.busy = false;
      if (ok) {
        state.pendingEndpoint = '';
        state.mode = (supported() && Notification.permission === 'denied') ? 'denied' : 'off';
        syncRows(); emit(); ui.toast('새 소식 알림을 껐어요');
      } else {
        state.pendingEndpoint = endpoint;
        state.mode = 'unfreezefail';
        syncRows(); emit(); ui.toast('알림을 끄지 못했어요. 잠시 뒤 다시 시도해 주세요');
      }
    });
  }

  function hero(title, desc, warn) {
    return h('div', { class: 'hero-card' + (warn ? ' warn' : '') },
      h('div', { class: 'hero-ic' }, icon('bell')),
      h('h2', { text: title }), h('p', { text: desc }));
  }
  function refreshFromServer() {
    return refresh().then(function () {
      if (NK.app && NK.app.state) NK.app.refresh();
    });
  }

  /* 전체 메뉴 → 새 소식 알림 화면 */
  NK.screens.notify = function (ctx) {
    ctx.chrome({ title: '새 소식 알림' });
    var m = mode();
    var root = h('div');
    var busyKind = m === 'busy' ? (state.busyAction === 'disconnect' ? 'unsub' : 'connect') : '';
    var title = busyKind === 'unsub' ? '알림을 해제하고 있어요' : (busyKind === 'connect' ? '알림을 연결하고 있어요' : ({
      off: '새 소식을 받아볼까요?', on: '알림이 켜졌어요', denied: '알림 권한이 꺼져 있어요',
      unsupported: '이 환경은 알림을 지원하지 않아요', savefail: '알림을 켜지 못했어요',
      unfreezefail: '알림을 끄지 못했어요'
    }[m] || '새 소식 알림'));
    var desc = isBlocked(m)
      ? (m === 'denied' ? '브라우저의 사이트 설정에서 알림을 허용해 주세요.' : '지원하는 브라우저에서 동네콕을 열어 주세요.')
      : ((m === 'savefail' || m === 'unfreezefail') ? '연결 상태를 확인한 뒤 다시 시도해 주세요.' : '새 행사·강좌와 지원사업이 등록되면 이 브라우저로 알려드려요.');
    root.appendChild(hero(title, desc, isBlocked(m) || m === 'savefail' || m === 'unfreezefail'));
    if (isBlocked(m)) {
      var guideBtn = h('button', { type: 'button', class: 'btn-outline', text: '설정 방법 보기' });
      guideBtn.addEventListener('click', function () { ctx.navigate('permissionguide'); });
      root.appendChild(guideBtn);
    } else if (m === 'busy') {
      root.appendChild(ui.guide((busyKind === 'unsub' ? '해제 중' : '연결 중') + '… 잠시만 기다려 주세요.'));
    } else {
      root.appendChild(row({ onGuide: function () { ctx.navigate('permissionguide'); } }));
    }
    if (m === 'savefail' || m === 'unfreezefail') {
      var retry = h('button', { type: 'button', class: 'btn-primary', text: '다시 시도' });
      retry.addEventListener('click', function () { toggle(); });
      root.appendChild(retry);
    }
    root.appendChild(h('h3', { class: 'sec-title', text: '알림을 켜면' }));
    root.appendChild(h('p', { class: 'note', text: '브라우저가 만든 구독 주소를 발송 서버에 저장해요. 알림을 끄면 서버에서 삭제해요.' }));
    root.appendChild(h('div', { class: 'rows' },
      ui.row({ icon: 'list', title: '개인정보와 권한', onClick: function () { ctx.navigate('privacy'); } }),
      ui.row({ icon: 'filter', title: '관심 소식 설정', sub: '홈에서 볼 주제 선택', onClick: function () { ctx.navigate('newsprefs'); } })));
    root.appendChild(h('p', { class: 'note', text: '아이폰은 홈 화면에 추가한 동네콕에서 설정하세요.' }));
    if (state.mode === 'unknown') refresh();
    if (!notifyBound) {
      notifyBound = true;
      NK.push.onChange(function () { if (ctx.isCurrent()) NK.app.refresh(); });
    }
    return root;
  };
  var notifyBound = false;
  function onChange(fn) { listeners.push(fn); }

  /* Android 앱 브리지의 알림 권한 상태 읽기 (브리지가 없으면 null) */
  function androidBridge() {
    var b = window.GonggongmoaBridge;
    return b && typeof b.syncFavorites === 'function' ? b : null;
  }
  function androidNotifyState() {
    var b = androidBridge();
    if (!b) return null;
    var canOpen = typeof b.openNotificationSettings === 'function';
    if (typeof b.notificationsAllowed !== 'function') return { known: false, allowed: false, canOpen: canOpen };
    var allowed = false;
    try { allowed = Boolean(b.notificationsAllowed()); } catch (e) { allowed = false; }
    return { known: true, allowed: allowed, canOpen: canOpen };
  }
  function openAndroidSettings() {
    var b = androidBridge();
    if (b && typeof b.openNotificationSettings === 'function') {
      try { b.openNotificationSettings(); return true; } catch (e) {}
    }
    return false;
  }
  var focusRerender = null;

  /* 37: 알림 허용 방법 */
  NK.screens.permissionguide = function (ctx) {
    ctx.chrome({ title: '알림 허용 방법' });
    var root = h('div');
    var st = androidNotifyState();
    root.appendChild(h('div', { class: 'hero-card' },
      h('div', { class: 'hero-ic' }, icon('settings')),
      h('h2', { text: '알림 허용 방법' }),
      h('p', { text: '사용하는 환경에 맞춰 확인한 뒤 동네콕으로 돌아오세요.' })));
    var box = h('div', { class: 'card-box' },
      h('h3', { text: '브라우저' }),
      h('p', { text: '주소창의 사이트 정보에서 알림을 허용하고 페이지를 다시 열어 주세요.' }),
      h('h3', { text: '아이폰' }),
      h('p', { text: '공유 → 홈 화면에 추가 후 아이콘을 열어 알림을 켜세요.' }),
      h('h3', { text: 'Android 앱' }),
      h('p', { text: '기기 설정 → 앱 → 동네콕 → 알림을 확인하세요.' }));
    if (st) {
      box.appendChild(h('p', { class: 'note', text: st.known
        ? ('지금 이 기기의 알림 권한: ' + (st.allowed ? '허용됨' : '차단됨 — 기기 설정에서 동네콕 알림을 허용해 주세요.'))
        : '앱의 알림 권한 상태는 기기 설정 → 앱 → 동네콕 → 알림에서 확인하세요.' }));
      if (st.canOpen) {
        var openBtn = h('button', { type: 'button', class: 'btn-primary', text: '기기 알림 설정 열기' });
        openBtn.addEventListener('click', function () {
          if (!openAndroidSettings()) ui.toast('기기 설정에서 앱 → 동네콕 → 알림을 열어 주세요');
        });
        box.appendChild(h('div', { class: 'pad-bottom' }));
        box.appendChild(openBtn);
      }
    }
    root.appendChild(box);
    var again = h('button', { type: 'button', class: 'btn-outline', text: '권한 상태 다시 확인' });
    again.addEventListener('click', function () {
      if (st) { ctx.replace('permissionguide', {}); return; }
      refresh().then(function () { ctx.replace('notify', {}); });
    });
    root.appendChild(h('div', { class: 'pad-bottom' }));
    root.appendChild(again);
    if (st) focusRerender = function () { if (ctx.isCurrent()) ctx.replace('permissionguide', {}); else focusRerender = null; };
    return root;
  };

  /* 36: Android 관심 혜택 알림 (브리지 존재 시 앱 연동 안내, 미연결 시 웹 안내) */
  NK.screens.androidnotify = function (ctx) {
    ctx.chrome({ title: '관심 혜택 알림' });
    var root = h('div');
    var bridge = androidBridge();
    if (bridge) {
      /* V4.1 36: hero → 관심 알림 받기 스위치 → 12시간 안내 → 확인할 조건 관리 → 앱 알림 권한 */
      root.appendChild(h('div', { class: 'hero-card' },
        h('div', { class: 'hero-ic' }, icon('bell')),
        h('h2', { text: '관심 혜택 알림' }),
        h('p', { text: '이 Android 기기에서 저장한 혜택과 관심 조건의 변경을 주기적으로 확인해요.' })));
      var on = NK.store.readAndroidNotify();
      var swRow = h('button', { type: 'button', class: 'check-row', attrs: { role: 'switch', 'aria-checked': String(on) } },
        h('span', { class: 'row-ic' }, icon('bell')),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: '관심 알림 받기' }), h('span', { class: 'row-sub', text: on ? '켜짐' : '꺼짐' })),
        h('span', { class: 'switch' + (on ? ' on' : ''), attrs: { 'aria-hidden': 'true' } }));
      swRow.addEventListener('click', function () {
        var next = !NK.store.readAndroidNotify();
        NK.store.saveAndroidNotify(next);
        if (NK.store.syncAndroidBridge) NK.store.syncAndroidBridge();
        ui.toast(next ? '관심 혜택 알림을 켰어요' : '관심 혜택 알림을 껐어요');
        if (ctx.isCurrent()) NK.app.refresh();
      });
      root.appendChild(swRow);
      root.appendChild(h('p', { class: 'note', text: '약 12시간마다 확인해요. 절전이나 네트워크 상태에 따라 늦어질 수 있어요.' }));
      root.appendChild(h('div', { class: 'rows' },
        ui.row({ icon: 'heart', title: '확인할 조건 관리', onClick: function () { ctx.navigate('conditions'); } }),
        ui.row({ icon: 'settings', title: '앱 알림 권한', onClick: function () { ctx.navigate('permissionguide'); } })));
      focusRerender = function () { if (ctx.isCurrent()) ctx.replace('androidnotify', {}); else focusRerender = null; };
    } else {
      root.appendChild(h('div', { class: 'hero-card' },
        h('div', { class: 'hero-ic' }, icon('bell')),
        h('h2', { text: '관심 혜택 알림' }),
        h('p', { text: '이 기능은 동네콕 Android 앱에서 저장한 혜택과 관심 조건의 변경을 주기적으로 확인해요.' })));
      root.appendChild(ui.guide('지금은 앱이 연결되어 있지 않아요. 브라우저에서는 ‘새 소식 알림’으로 새 행사·강좌·지원사업 소식을 받아볼 수 있어요.'));
      root.appendChild(h('div', { class: 'rows' },
        ui.row({ icon: 'bell', title: '새 소식 알림 설정', sub: '웹 푸시로 새 소식 받기', onClick: function () { ctx.navigate('notify'); } }),
        ui.row({ icon: 'heart', title: '확인할 조건 관리', sub: '내 조건과 관심 키워드', onClick: function () { ctx.navigate('conditions'); } }),
        ui.row({ icon: 'settings', title: '알림 허용 방법', sub: '브라우저·아이폰·Android 앱별 안내', onClick: function () { ctx.navigate('permissionguide'); } })));
      root.appendChild(h('p', { class: 'note', text: 'Android 앱에서는 알림 권한이 허용된 경우에만 약 12시간마다 변경을 확인해 알려드려요.' }));
    }
    return root;
  };

  window.addEventListener('focus', function () {
    if (!state.busy) refresh();
    if (focusRerender) { try { focusRerender(); } catch (e) {} }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !state.busy) refresh(); });

  NK.push = {
    row: row, refresh: refresh, toggle: toggle, onChange: onChange, refreshFromServer: refreshFromServer,
    androidBridge: androidBridge,
    state: function () { return { mode: mode(), pendingEndpoint: Boolean(state.pendingEndpoint) }; }
  };
})();
