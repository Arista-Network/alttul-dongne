/* 동네콕 V4 — 첫 페인트 전 테마·글자 크기·콜드 스타트 준비 (기존 gonggongmoa:night·session 키 호환) */
(function () {
  var root = document.documentElement;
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
  } catch (e) { cold = true; }
  window.gonggongmoaColdStart = cold;
  // 기존 앱과 같은 콜드 스타트 규칙: GPS 좌표 기록(gonggongmoa:place)은 앱을 새로 켤 때 지운다.
  if (cold) { try { localStorage.removeItem('gonggongmoa:place'); } catch (e) {} }
})();
