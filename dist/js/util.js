/* 동네콕 V4 — 공용 유틸 (DOM 빌더·아이콘·포맷) */
(function () {
  var NK = window.NK = window.NK || {};
  var SVG = 'http://www.w3.org/2000/svg';

  function append(el, kids) {
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k === null || k === undefined || k === false || k === '') continue;
      if (Array.isArray(k)) { append(el, k); continue; }
      el.appendChild(k && k.nodeType ? k : document.createTextNode(String(k)));
    }
  }

  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      for (var key in props) {
        if (!Object.prototype.hasOwnProperty.call(props, key)) continue;
        var v = props[key];
        if (v === null || v === undefined || v === false) continue;
        if (key === 'class') el.className = v;
        else if (key === 'text') el.textContent = v;
        else if (key === 'html') el.innerHTML = v;
        else if (key === 'on') { for (var ev in v) el.addEventListener(ev, v[ev]); }
        else if (key === 'aria') { for (var a in v) el.setAttribute('aria-' + a, String(v[a])); }
        else if (key === 'attrs') { for (var at in v) el.setAttribute(at, String(v[at])); }
        else if (key === 'dataset') { for (var d in v) el.dataset[d] = v[d]; }
        else if (key in el && key !== 'type' && key !== 'role' && key !== 'list') el[key] = v;
        else el.setAttribute(key, v === true ? '' : String(v));
      }
    }
    append(el, Array.prototype.slice.call(arguments, 2));
    return el;
  }

  /* 아이콘: 24x24 스트로크 (design.js 글리프 계열) */
  var ICONS = {
    back: 'M15 5L8 12l7 7',
    arrow: 'M9 6l6 6-6 6',
    down: 'M6 9l6 6 6-6',
    search: 'M19 10.5a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l5 5',
    settings: 'M9 4l1-2h4l1 2 2 1h2l2 4-2 2v2l2 2-2 4h-2l-2 1-1 2h-4l-1-2-2-1H5l-2-4 2-2v-2L3 9l2-4h2z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    filter: 'M2 6h4m4 0h12M2 12h12m4 0h4M2 18h6m4 0h10M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    heart: 'M12 20.5s-7.6-4.7-7.6-9.9A4 4 0 0 1 12 7.9a4 4 0 0 1 7.6 2.7c0 5.2-7.6 9.9-7.6 9.9Z',
    check: 'M4 12l5 5 11-11',
    calendar: 'M3 5h18v16H3zM3 10h18M7 3v4M17 3v4M8 15h2M14 15h2',
    time: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2',
    star: 'M12 2l3 6.4 7 1-5 5 1 7-6-3.4-6 3.4 1-7-5-5 7-1z',
    pen: 'M4 20l1-5L18 2l4 4L9 19zM15 5l4 4',
    pin: 'M12 22C8 17 4 14 4 9a8 8 0 0 1 16 0c0 5-4 8-8 13M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    tag: 'M3 3h10l9 9-10 10-9-9zM8 8h1',
    bell: 'M4 17l2-4V9a6 6 0 0 1 12 0v4l2 4zM10 21h4',
    share: 'M12 16V2M7 7l5-5 5 5M5 11H3v10h18V11h-2',
    type: 'M4 19L10 4l6 15M6 14h8M19 12v7M16 15h6',
    stack: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
    phone: 'M3 4l5-2 3 6-3 2q2 4 6 6l2-3 6 3-2 5Q6 21 3 4z',
    home: 'M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5',
    more: 'M4 7h16M4 12h16M4 17h16',
    list: 'M4 6h16M4 12h16M4 18h16',
    sort: 'M4 6h10M4 12h7M4 18h4M17 5v14M14 16l3 3 3-3',
    refresh: 'M20 11a8 8 0 0 0-14.7-4M4 4v4h4M4 13a8 8 0 0 0 14.7 4M20 20v-4h-4',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    copy2: 'M8 8h12v12H8zM4 16V4h12',
    close: 'M6 6l12 12M18 6L6 18',
    check2: 'M4 12l5 5 11-11',
    homeheart: 'M3 11l9-8 9 8M5 9.5V21h14V9.5',
    info: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20M12 11v6M12 7.5v.5',
    wifi: 'M2 8.8a15 15 0 0 1 20 0M5 12.4a11 11 0 0 1 14 0M8.5 16a6 6 0 0 1 7 0M12 19.5h.01',
    warning: 'M12 3l10 18H2zM12 10v5M12 18v.5',
    layers: 'M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
    /* v6.4 주변 필터 아이콘 */
    grid: 'M4.5 4.5h5.5v5.5H4.5zM14 4.5h5.5v5.5H14zM4.5 14h5.5v5.5H4.5zM14 14h5.5v5.5H14z',
    parking: 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M9.5 17V7.5h3a2.75 2.75 0 0 1 0 5.5h-3',
    coin: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M15 12a3 3.6 0 1 1-6 0 3 3.6 0 1 1 6 0',
    toilet: 'M8 6.8a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4M8 10v11M16 6.8a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4M16 9.8l3.4 8h-6.8zM16 17.8V21',
    /* v6.5 주유소 필터 아이콘 — 주유기 */
    fuel: 'M3 21h12M4.5 9h9M14 21V5a2 2 0 0 0-2-2H6.5a2 2 0 0 0-2 2v16M14 9.5h2a1.5 1.5 0 0 1 1.5 1.5v4.5a1.5 1.5 0 0 0 3 0V8.5L18 6M7.5 11h3',
    /* v6-10 어르신 필터 아이콘 — 지팡이 짚은 어르신, 지도 확대 아이콘 */
    senior: 'M11 3.4a2 2 0 1 1 0 4 2 2 0 0 1 0-4M7.8 21v-5.4a3.2 3.2 0 0 1 6.4 0V21M10.5 12.4 8.6 11V8.2L11 6.8l2.6 1.3v2.9M17.8 21V8.6a1.6 1.6 0 0 1 3.2 0',
    expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'
  };

  function icon(name, cls, filled) {
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    if (cls) svg.setAttribute('class', cls);
    svg.setAttribute('fill', filled ? 'currentColor' : 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    var p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', ICONS[name] || ICONS.pin);
    svg.appendChild(p);
    return svg;
  }

  /* 장식용 지도 미리보기(SVG). 실제 길찾기에는 쓰지 않는다. */
  function cityMapPreview(host, opts) {
    opts = opts || {};
    var wrap = h('div', { class: 'citymap', 'aria-hidden': 'true' });
    wrap.innerHTML =
      '<svg viewBox="0 0 360 250" preserveAspectRatio="xMidYMid slice">' +
      '<defs><pattern id="nkBlocks' + (opts.seed || 1) + '" width="84" height="61" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">' +
      '<rect width="84" height="61" fill="#edf0e7"/><path d="M0 0H84V61H0ZM38 0V61M0 29H84" fill="none" stroke="#fff" stroke-width="5"/>' +
      '<path d="M6 6H32V24H6zM44 6H78V24H44zM6 36H32V55H6z" fill="#dce2de"/><rect x="44" y="36" width="32" height="19" rx="5" fill="#c1e5ba"/></pattern></defs>' +
      '<rect width="360" height="250" fill="url(#nkBlocks' + (opts.seed || 1) + ')"/>' +
      '<path d="M-20 28Q134 66 157 153T390 215" stroke="#93d1fa" stroke-width="21" fill="none"/>' +
      '<path d="M-20 200L390 40M251 270L133 -20" stroke="#fff" stroke-width="13"/>' +
      '<path d="M-20 200L390 40M251 270L133 -20" stroke="#ffdd8e" stroke-width="6"/>' +
      '</svg>';
    var pins = opts.pins || [[14, 35], [78, 22], [85, 68], [36, 6]];
    pins.forEach(function (pt) {
      var pin = h('span', { class: 'marker' });
      pin.style.left = pt[0] + '%';
      pin.style.top = pt[1] + '%';
      pin.appendChild(icon('pin', null, true));
      wrap.appendChild(pin);
    });
    if (opts.label) wrap.appendChild(h('b', { class: 'maplabel', text: opts.label }));
    if (host) host.appendChild(wrap);
    return wrap;
  }

  /* 포맷 */
  function pad(n) { return String(n).padStart(2, '0'); }
  function todayKst() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function parseDate(s) {
    if (!s) return null;
    var m = String(s).match(/^(\d{4})[-.]?(\d{1,2})[-.]?(\d{1,2})/);
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  }
  function dateLabel(s) {
    var d = parseDate(s);
    if (!d) return '';
    return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일';
  }
  function dotDate(s) {
    var d = parseDate(s);
    if (!d) return '';
    return d.getUTCFullYear() + '.' + pad(d.getUTCMonth() + 1) + '.' + pad(d.getUTCDate());
  }
  function dday(end) {
    var d = parseDate(end);
    if (!d) return null;
    var today = parseDate(todayKst());
    return Math.round((d - today) / 86400000);
  }
  function won(n) {
    if (n === null || n === undefined || n === '' || !isFinite(Number(n))) return '';
    return Number(n).toLocaleString('ko-KR') + '원';
  }
  function dist(lat1, lng1, lat2, lng2) {
    var R = 6371000, toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad, dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  function distLabel(m) {
    if (m === null || m === undefined || !isFinite(m)) return '';
    return m < 1000 ? Math.round(m / 10) * 10 + 'm' : (m / 1000).toFixed(1).replace(/\.0$/, '') + 'km';
  }
  function validCoords(lat, lng) {
    var a = Number(lat), b = Number(lng);
    return lat !== null && lat !== '' && lng !== null && lng !== '' && isFinite(a) && isFinite(b) && a >= 32.5 && a <= 39.5 && b >= 124 && b <= 132.5;
  }
  function cleanPhone(p) {
    var s = String(p || '').trim();
    if (!/^[0-9+\-() ]{7,}$/.test(s)) return '';
    return s;
  }
  function telHref(p) { return 'tel:' + String(p).replace(/[^0-9+]/g, ''); }
  function debounce(fn, ms) {
    var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); };
  }
  function hashStr(s) {
    var x = 5381; s = String(s || '');
    for (var i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) >>> 0;
    return x.toString(36);
  }
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }

  /* v6.2: 업체 사이트가 없는 곳도 ‘네이버·카카오에서 업체 검색’으로 찾아볼 수 있게 — 지역+업체명 검색 링크 */
  function companyQuery(item) {
    item = item || {};
    var name = String(item.name || '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    var addr = String(item.address || '').replace(/\([^()]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    return [name, addr].filter(Boolean).join(' ');
  }
  function companySearchLinks(item) {
    var q = companyQuery(item);
    return {
      query: q,
      naver: 'https://search.naver.com/search.naver?query=' + encodeURIComponent(q),
      kakao: 'https://search.daum.net/search?w=tot&q=' + encodeURIComponent(q)
    };
  }
  /* 외부 링크 열기 — Android WebView(GonggongmoaBridge)는 location 이동, 브라우저는 새 창 */
  function openExternal(url) {
    var b = window.GonggongmoaBridge;
    if (b && typeof b.syncFavorites === 'function') { try { window.location.href = url; } catch (e) {} return 'app'; }
    try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {}
    return 'web';
  }
  NK.companySearchLinks = companySearchLinks; NK.openExternal = openExternal;
  NK.h = h; NK.icon = icon; NK.cityMapPreview = cityMapPreview; NK.ICONS = ICONS;
  NK.util = { todayKst: todayKst, parseDate: parseDate, dateLabel: dateLabel, dotDate: dotDate, dday: dday, won: won, dist: dist, distLabel: distLabel, validCoords: validCoords, cleanPhone: cleanPhone, telHref: telHref, debounce: debounce, hashStr: hashStr, norm: norm, companySearchLinks: companySearchLinks };
})();
