/* 동네콕 V4 — 웹 푸시 구독 (새 소식 알림 받기)
   push-hub Worker(https://push-hub.joowoopyung.workers.dev) 로 구독을 보낸다.
   켜기: Notification.requestPermission() → serviceWorker.ready → pushManager.subscribe(VAPID 공개키) → POST /subscribe
   끄기: sub.unsubscribe() → POST /unsubscribe
   상태: unknown(확인 중) / busy(처리 중) / unsupported(미지원) / denied(권한 거부) / off(꺼짐) / on(켜짐) */
(function () {
  var NK = window.NK, h = NK.h, icon = NK.icon, ui = NK.ui;
  var PUSH_HUB = 'https://push-hub.joowoopyung.workers.dev';
  var VAPID_PUBLIC_KEY = 'BB6V9Z7DsZPmKhfW1CUEvcmecF-GL3RLlzj5dG4Zcgkq3n4A_CGgqaSjC0Dua6RCgeFvm-3kkZMUuPZeq7WyIA8';
  var APP = 'dongnekok';
  var state = { mode: 'unknown', busy: false };
  var rows = [];
  var pending = null;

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
  var TEXT = {
    unknown: '확인 중…',
    busy: '처리 중…',
    unsupported: '이 브라우저에서는 알림을 지원하지 않아요',
    denied: '알림 권한이 꺼져 있어요. 브라우저·기기 설정에서 허용으로 바꿔 주세요',
    off: '새 행사·지원사업 소식이 올라오면 알려드려요',
    on: '켜짐 · 새 소식이 올라오면 알려드려요'
  };
  function mode() { return state.busy ? 'busy' : state.mode; }

  function syncRows() {
    rows.forEach(function (r) { if (r.btn && r.btn.isConnected) r.attached = true; });
    rows = rows.filter(function (r) { return r.btn && (r.btn.isConnected || !r.attached); });
    var m = mode(), on = m === 'on', off = (m === 'unsupported' || m === 'denied');
    rows.forEach(function (r) {
      r.subEl.textContent = TEXT[m] || TEXT.off;
      r.btn.setAttribute('aria-checked', String(on));
      r.btn.setAttribute('aria-pressed', String(on));
      r.swEl.className = 'switch' + (on ? ' on' : '');
      if (off) { if (r.swEl.parentNode) r.swEl.parentNode.removeChild(r.swEl); }
      else if (!r.swEl.parentNode) r.btn.appendChild(r.swEl);
    });
  }

  /* 설정·알림 화면에 넣는 ‘새 소식 알림 받기’ 스위치 행 */
  function row() {
    var m = mode();
    var subEl = h('span', { class: 'row-sub', text: TEXT[m] || TEXT.off });
    var swEl = h('span', { class: 'switch' + (m === 'on' ? ' on' : ''), attrs: { 'aria-hidden': 'true' } });
    var btn = h('button', { type: 'button', class: 'check-row', attrs: { role: 'switch', 'aria-checked': String(m === 'on'), 'aria-pressed': String(m === 'on') } },
      h('span', { class: 'row-ic' }, icon('bell')),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: '새 소식 알림 받기' }), subEl),
      swEl);
    btn.addEventListener('click', function () { toggle(); });
    rows.push({ btn: btn, subEl: subEl, swEl: swEl });
    if (state.mode === 'unknown') refresh();
    syncRows();
    return btn;
  }

  function refresh() {
    if (!supported()) { state.mode = 'unsupported'; syncRows(); return Promise.resolve(); }
    if (pending) return pending;
    if (Notification.permission === 'denied') { if (!state.busy) { state.mode = 'denied'; syncRows(); } return Promise.resolve(); }
    pending = navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (state.busy) return;
      state.mode = sub ? 'on' : 'off';
    }).catch(function () {
      if (!state.busy) state.mode = supported() ? 'off' : 'unsupported';
    }).then(function () { pending = null; syncRows(); });
    return pending;
  }

  function toggle() {
    if (state.busy) return Promise.resolve();
    var m = state.mode;
    if (m === 'unknown') return refresh();
    if (m === 'unsupported') { ui.toast('이 브라우저에서는 알림을 지원하지 않아요'); return Promise.resolve(); }
    if (m === 'denied') { ui.toast('알림 권한이 꺼져 있어요. 브라우저 설정에서 허용으로 바꿔 주세요'); return Promise.resolve(); }
    if (m === 'on') return disable();
    return enable();
  }

  function enable() {
    state.busy = true; syncRows();
    var sub = null, ok = false;
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') {
        state.busy = false;
        state.mode = perm === 'denied' ? 'denied' : 'off';
        syncRows();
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
      if (ok) { state.mode = 'on'; syncRows(); ui.toast('새 소식 알림을 켰어요'); return; }
      var cleanup = sub && sub.unsubscribe ? sub.unsubscribe().catch(function () {}) : Promise.resolve();
      return cleanup.then(function () {
        state.mode = !supported() ? 'unsupported' : (Notification.permission === 'denied' ? 'denied' : 'off');
        syncRows(); ui.toast('알림을 켜지 못했어요. 잠시 뒤 다시 시도해 주세요');
      });
    });
  }

  function disable() {
    state.busy = true; syncRows();
    var ok = true;
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (!sub) return;
      var endpoint = sub.endpoint;
      return sub.unsubscribe().catch(function () { ok = false; }).then(function () {
        return fetch(PUSH_HUB + '/unsubscribe', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ app: APP, endpoint: endpoint })
        }).catch(function () {});
      });
    }).catch(function () { ok = false; }).then(function () {
      state.busy = false;
      if (ok) {
        state.mode = (supported() && Notification.permission === 'denied') ? 'denied' : 'off';
        syncRows(); ui.toast('새 소식 알림을 껐어요');
      } else {
        state.mode = 'off'; syncRows(); ui.toast('알림을 끄지 못했어요. 잠시 뒤 다시 시도해 주세요');
      }
    });
  }

  /* 전체 메뉴 → 새 소식 알림 화면 */
  NK.screens.notify = function () {
    var root = h('div');
    root.appendChild(ui.guide('새 행사·강좌·지원사업이 올라오면 브라우저 알림으로 알려드려요. 알림 권한을 허용해야 하고, Chrome·Edge 등 일부 브라우저에서만 동작해요. iPhone은 홈 화면에 추가한 앱(PWA)에서만 받을 수 있어요.'));
    var box = h('div', { class: 'rows' });
    box.appendChild(row());
    root.appendChild(box);
    root.appendChild(h('p', { class: 'note', text: '알림을 켜면 브라우저가 만든 푸시 구독 주소만 알림 발송 서버에 저장되고, 끄면 지워집니다. 앱 안(WebView)에서는 웹 푸시가 동작하지 않을 수 있어요.' }));
    if (state.mode === 'unknown') refresh();
    return root;
  };

  window.addEventListener('focus', function () { if (!state.busy) refresh(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !state.busy) refresh(); });

  NK.push = { row: row, refresh: refresh, toggle: toggle, state: function () { return { mode: mode() }; } };
})();
