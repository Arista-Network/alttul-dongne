/* 동네콕 V4 — 첫 페인트 전 테마·글자 크기·콜드 스타트 준비 (기존 gonggongmoa:night·session 키 호환) */
(function () {
  var root = document.documentElement;
  /* v6.1: Android WebView 앱(GonggongmoaBridge)은 루트 FrameLayout 패딩으로 상태바·내비게이션 바 인셋을 이미 준다.
     같은 인셋이 WebView env(safe-area-inset-*) 에도 남아 이중으로 붙으므로, 앱 안에서는 CSS 인셋을 0으로 지운다. */
  try { if (window.GonggongmoaBridge) root.classList.add('in-app'); } catch (e) {}
  var night = null;
  try { night = localStorage.getItem('gonggongmoa:night'); } catch (e) {}
  var dark = night !== null ? night === '1' : Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (dark) root.setAttribute('data-night', '1');
  var font = 'normal';
  try { font = localStorage.getItem('dongnekok:v4:font') || 'normal'; } catch (e) {}
  if (font === 'large' || font === 'huge') root.setAttribute('data-font', font);
  var cold = true;
  try {
    cold = !sessionStorage.getItem('gonggongmoa:session');
    sessionStorage.setItem('gonggongmoa:session', '1');
    /* v6.9: 인트로 스플래시는 세션당 1회 — 이미 본 세션이면 첫 페인트 전에 숨긴다(index.html 의 #v69Splash) */
    if (sessionStorage.getItem('dongnekok.splash.v1') === '1') root.classList.add('nk-splash-seen');
  } catch (e) { cold = true; }
  window.gonggongmoaColdStart = cold;
  // 기존 앱과 같은 콜드 스타트 규칙: GPS 좌표 기록(gonggongmoa:place)은 앱을 새로 켤 때 지운다.
  if (cold) { try { localStorage.removeItem('gonggongmoa:place'); } catch (e) {} }
})();
