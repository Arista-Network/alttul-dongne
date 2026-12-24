/* 동네콕 V4 — 부트 + 서비스 워커 등록(https 배포에서만) */
(function () {
  if (window.NK && window.NK.boot) window.NK.boot();
  // 웹(GitHub Pages·Cloudflare Pages)에서만 서비스 워커를 등록한다. 앱(appassets.androidplatform.net)은 번들 자산을 그대로 쓴다.
  if (location.protocol !== 'https:' || location.hostname === 'appassets.androidplatform.net') return;
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function () {
      if (window.NK.push && window.NK.push.refresh) window.NK.push.refresh();
    }).catch(function () {});
  });
})();
