/* 동네콕 V4 — 데이터 어댑터 (기존 JSON을 그대로 읽어 정규화·필터·검색·정렬) */
(function () {
  var NK = window.NK;
  var U = NK.util;
  var cache = new Map();
  var GOV24_FILES = { '서울': 'seoul', '부산': 'busan', '대구': 'daegu', '인천': 'incheon', '대전': 'daejeon', '울산': 'ulsan', '세종': 'sejong', '경기': 'gyeonggi', '강원': 'gangwon', '충북': 'chungbuk', '충남': 'chungnam', '전북': 'jeonbuk', '전남': 'jeonnamgwangju', '광주': 'jeonnamgwangju', '경북': 'gyeongbuk', '경남': 'gyeongnam', '제주': 'jeju' };
  var LABELS = { parking: '주차장', toilets: '화장실', shops: '착한가격', facilities: '공공시설', rental: '물품 대여', energy: '에너지바우처', spaces: '공간 대관', classes: '강좌·체험', events: '행사', gov24: '지원사업', business: '사업자 지원', training: '직업 훈련' };
  var FILE = { parking: 'data/parking.json', toilets: 'data/toilets.json', shops: 'goodprice/data/shops.json', facilities: 'public-facilities/data/facilities.json', events: 'local-events/data/events.json', classes: 'data/classes.json', energy: 'energy-directory.json', rental: 'rental-items.json', training: 'training-openings.json', business: 'business-openings.json', support: 'support.json', centroids: 'place-centroids.json' };
  var PROVINCE_ALIASES = {
    '서울': ['서울', '서울특별시'], '부산': ['부산', '부산광역시'], '대구': ['대구', '대구광역시'], '인천': ['인천', '인천광역시'],
    '광주': ['광주', '광주광역시', '전남광주통합특별시'], '대전': ['대전', '대전광역시'], '울산': ['울산', '울산광역시'], '세종': ['세종', '세종특별자치시'],
    '경기': ['경기', '경기도'], '강원': ['강원', '강원도', '강원특별자치도'], '충북': ['충북', '충청북도'], '충남': ['충남', '충청남도'],
    '전북': ['전북', '전라북도', '전북특별자치도'], '전남': ['전남', '전라남도', '전남광주통합특별시'], '경북': ['경북', '경상북도'], '경남': ['경남', '경상남도'], '제주': ['제주', '제주특별자치도']
  };

  var data = NK.data = {};
  data.LABELS = LABELS;
  data.catLabel = function (cat) { return LABELS[cat] || cat; };

  function fetchJSON(url) {
    return fetch(url, { headers: { Accept: 'application/json' } }).then(function (res) {
      if (!res.ok) throw new Error('데이터를 불러오지 못했어요 (' + res.status + ')');
      return res.json();
    });
  }
  function memo(key, fn) {
    if (!cache.has(key)) {
      var p = fn();
      cache.set(key, p);
      p.catch(function () { cache.delete(key); });
    }
    return cache.get(key);
  }

  /* ── 원본 로드 ── */
  data.loadRaw = function (cat) {
    if (cat === 'centroids') return memo('centroids', function () { return fetchJSON(FILE.centroids).then(function (d) { return d.points || []; }); });
    if (cat === 'gov24') return loadGov24();
    if (cat === 'spaces') return data.load('facilities').then(function (d) { return d; });
    return memo(cat, function () {
      return fetchJSON(FILE[cat]).then(function (raw) {
        var rows = raw;
        if (cat === 'shops') rows = raw.shops || [];
        else if (cat === 'facilities') rows = raw.entries || [];
        else if (cat === 'events') rows = raw.events || [];
        else if (cat === 'training') rows = raw.rows || [];
        else if (cat === 'business') rows = raw.rows || [];
        else if (cat === 'support') rows = raw || [];
        else if (cat === 'energy') rows = raw.rows || [];
        else if (cat === 'rental') rows = raw || [];
        else if (Array.isArray(raw.rows)) rows = raw.rows;
        return normalize(cat, rows, raw.meta || {});
      });
    });
  };

  function loadGov24() {
    var province = NK.store.region || '';
    var fileKey = province ? (GOV24_FILES[province] || '') : '';
    return memo('gov24:' + (fileKey || 'national'), function () {
      return fetchJSON('data/gov24-benefits.json').then(function (national) {
        var benefits = (national.benefits || []).slice();
        var meta = national.meta || {};
        if (!fileKey) return normalize('gov24', benefits, meta);
        return fetchJSON('data/gov24-benefits-' + fileKey + '.json').then(function (regional) {
          if (regional && Array.isArray(regional.benefits)) benefits = benefits.concat(regional.benefits);
          var m = {}; for (var k in meta) m[k] = meta[k]; m.loadedProvince = province;
          return normalize('gov24', benefits, m);
        }).catch(function () { return normalize('gov24', benefits, meta); });
      });
    });
  }

  /* ── 정규화 ── */
  function addressDistrict(address) {
    var t = String(address || '').trim().split(/\s+/);
    var first = t[1] || '', second = t[2] || '';
    if (/[시]$/.test(first) && /[구]$/.test(second)) return first + ' ' + second;
    return /[시군구]$/.test(first) ? first : '';
  }
  function areaOf(address) {
    var m = String(address || '').match(/\(([^()]*(?:동|읍|면|가)[^()]*)\)/);
    if (m) return m[1].replace(/\s+/g, ' ').trim();
    var t = String(address || '').trim().split(/\s+/);
    for (var i = 2; i < t.length; i++) if (/(동|읍|면|가)$/.test(t[i]) && t[i].length <= 6) return t[i];
    return '';
  }
  data.areaOf = areaOf;

  function normalize(cat, rows, meta) {
    var items = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || {};
      var item;
      if (cat === 'shops') {
        item = { cat: cat, id: String(r.id || i), name: r.name || '', address: r.address || '', region: r.region || '', district: r.district || '', badge: r.category || '착한가격업소', raw: r };
      } else if (cat === 'facilities' || cat === 'spaces') {
        item = { cat: 'facilities', id: String(r.id || i), name: r.name || '', address: r.address || '', region: r.region || '', district: r.district || '', badge: r.category || '공공시설', lat: r.lat, lng: r.lng, raw: r };
      } else if (cat === 'parking' || cat === 'toilets') {
        item = { cat: cat, id: String(i), name: r.name || '', address: r.address || '', region: r.region || '', district: addressDistrict(r.address), badge: cat === 'parking' ? '공영주차장' : '공중화장실', lat: r.lat, lng: r.lng, raw: r };
      } else if (cat === 'events') {
        item = { cat: cat, id: U.hashStr([r.name, r.start, r.region, r.address, r.venue].join('|')), name: r.name || '', address: r.address || '', region: r.region || '', district: addressDistrict(r.address), badge: r.category || '행사', lat: r.lat, lng: r.lng, raw: r };
      } else if (cat === 'classes') {
        item = { cat: cat, id: String(i), name: r.name || '', address: r.address || '', region: r.region || '', district: addressDistrict(r.address), badge: '강좌', raw: r };
      } else if (cat === 'gov24') {
        item = { cat: cat, id: String(r.id || i), name: r.name || '', address: '', region: r.province || '', district: r.district || '', badge: r.field || '지원사업', raw: r };
      } else if (cat === 'energy') {
        item = { cat: cat, id: String(i), name: r.name || '', address: r.address || '', region: '', district: addressDistrict(r.address), badge: '에너지바우처', lat: r.lat, lng: r.lng, raw: r };
      } else if (cat === 'rental') {
        item = { cat: cat, id: String(i), name: r.name || '', address: r.address || '', region: r.region || '', district: addressDistrict(r.address), badge: '물품 대여', lat: r.lat, lng: r.lng, raw: r };
      } else if (cat === 'training') {
        item = { cat: cat, id: U.hashStr([r.title, r.institution, r.start].join('|')), name: r.title || '', address: r.place || '', region: r.region || '', district: r.district || '', badge: r.status || '직업 훈련', raw: r };
      } else if (cat === 'business') {
        item = { cat: cat, id: String(r.id || i), name: r.title || '', address: '', region: r.region || '', district: '', badge: r.category || '사업자 지원', raw: r };
      } else if (cat === 'support') {
        item = { cat: cat, id: U.hashStr(r.name + '|' + r.org), name: r.name || '', address: r.address || '', region: '', district: '', badge: r.category || '지원사업', raw: r };
      } else {
        item = { cat: cat, id: String(i), name: r.name || '', address: r.address || '', region: r.region || '', district: r.district || '', raw: r };
      }
      item.key = item.cat + ':' + item.id;
      item.search = [item.name, item.address, item.badge, r.operator, r.institution, r.org, r.place, r.venue, r.category, r.field, r.summary, r.description, r.province, r.district].filter(Boolean).join(' ').toLowerCase();
      items.push(item);
    }
    return { cat: cat, items: items, meta: meta || {} };
  }

  /* ── 지역 매칭 ── */
  function provinceMatch(item, province) {
    var wanted = String(province || '').trim();
    if (!wanted) return true;
    var aliases = PROVINCE_ALIASES[wanted] || [wanted];
    var itemRegion = String(item.region || '').trim();
    if (itemRegion && aliases.indexOf(itemRegion) > -1) return true;
    var address = String(item.address || '').trim();
    return aliases.some(function (a) { return address === a || address.indexOf(a + ' ') === 0; });
  }
  function districtMatch(item, wanted) {
    wanted = String(wanted || '').replace(/\s+/g, ' ').trim();
    if (!wanted) return true;
    var address = String(item.address || '').trim();
    var t = address.split(/\s+/), first = t[1] || '', second = t[2] || '';
    var pair = /[시]$/.test(first) && /[구]$/.test(second) ? first + ' ' + second : '';
    if (pair) return pair === wanted || pair.indexOf(wanted + ' ') === 0 || wanted.indexOf(pair + ' ') === 0;
    if (first === wanted) return true;
    var rowDistrict = String(item.district || '').trim();
    if (!rowDistrict) return false;
    return rowDistrict === wanted || rowDistrict.indexOf(wanted + ' ') === 0 || wanted.indexOf(rowDistrict + ' ') === 0 || rowDistrict === wanted.split(' ')[0] || rowDistrict.indexOf(wanted.split(' ')[0]) === 0;
  }
  data.provinceMatch = provinceMatch;
  data.districtMatch = districtMatch;

  function spacesFilter(items) { return items.filter(function (it) { return it.raw && it.raw.cost === 'free'; }); }

  /* 지역 스코프. opts: {province, district, fallback=true, keepEmpty} */
  data.scoped = function (cat, opts) {
    opts = opts || {};
    var province = opts.province !== undefined ? opts.province : NK.store.region;
    var district = opts.district !== undefined ? opts.district : NK.store.district;
    var fallback = opts.fallback !== false;
    return data.loadRaw(cat).then(function (payload) {
      var items = cat === 'spaces' ? spacesFilter(payload.items) : payload.items;
      var provinceItems = province ? items.filter(function (it) { return provinceMatch(it, province); }) : items.slice();
      if (!province) return { items: provinceItems, scope: 'all', note: '', payload: payload };
      if (!district) return { items: provinceItems, scope: 'province', note: '', payload: payload };
      var districtItems = provinceItems.filter(function (it) { return districtMatch(it, district); });
      if (districtItems.length || !fallback) {
        if (districtItems.length || opts.keepEmpty) return { items: districtItems, scope: 'district', note: district ? '' : '', payload: payload };
      }
      return { items: provinceItems, scope: 'province', note: NK.store.fullName(province) + ' 전체에서 찾았어요' + (cat === 'events' || cat === 'training' || cat === 'business' || cat === 'rental' || cat === 'energy' ? ' (거주지 기준 자료가 아직 없어요)' : ''), payload: payload };
    });
  };

  /* 카테고리 데이터(장소 6종) */
  data.places = function (cat, opts) {
    var source = cat === 'spaces' ? 'facilities' : cat;
    return data.scoped(source, opts).then(function (res) {
      if (cat === 'spaces') { res.items = spacesFilter(res.items); }
      res.items.forEach(function (it) { if (cat === 'spaces') it.cat = 'facilities'; });
      return res;
    });
  };

  /* ── 거리/정렬 ── */
  function hasCoords(it) { return U.validCoords(it.lat, it.lng); }
  data.hasCoords = hasCoords;
  data.centerFor = function (province, district) {
    return data.loadRaw('centroids').then(function (points) {
      var hit = null, prov = null;
      for (var i = 0; i < points.length; i++) {
        var p = points[i];
        if (province && p[0] === province) {
          if (!prov) prov = p;
          if (district && p[1] === district) { hit = p; break; }
        }
      }
      var c = hit || prov;
      return c ? [c[2], c[3]] : null;
    });
  };
  data.origin = function () {
    var place = NK.store.place;
    if (place && isFinite(place.lat) && isFinite(place.lng)) return [Number(place.lat), Number(place.lng)];
    return null;
  };
  data.activeCenter = function () {
    var origin = data.origin();
    if (origin) return Promise.resolve(origin);
    return data.centerFor(NK.store.region, NK.store.district);
  };
  data.withDistance = function (items, center) {
    if (!center) return items.map(function (it) { return { item: it, distance: null }; });
    return items.map(function (it) {
      var distance = hasCoords(it) ? U.dist(center[0], center[1], Number(it.lat), Number(it.lng)) : null;
      return { item: it, distance: distance };
    });
  };
  data.sortRows = function (rows, sort, center, hasGps) {
    var copy = rows.slice();
    if (sort === 'name') copy.sort(function (a, b) { return a.item.name.localeCompare(b.item.name, 'ko'); });
    else if (sort === 'latest') copy.sort(function (a, b) { return String(b.item.raw.reference || b.item.raw.modified || '').localeCompare(String(a.item.raw.reference || a.item.raw.modified || '')); });
    else if (hasGps) copy.sort(function (a, b) { return (a.distance === null ? Infinity : a.distance) - (b.distance === null ? Infinity : b.distance); });
    return copy;
  };
  data.sortItems = function (items, sort, center) {
    var rows = data.withDistance(items, center);
    return data.sortRows(rows, sort, center, Boolean(center && data.origin())).map(function (r) { return r.item; });
  };

  /* ── 상세 정보 ── */
  function hoursPair(pair) {
    return Array.isArray(pair) && pair.length === 2 && /^\d{2}:\d{2}$/.test(pair[0]) && /^\d{2}:\d{2}$/.test(pair[1]) && pair[0] !== pair[1] ? pair[0] + ' ~ ' + pair[1] : '';
  }
  function parkingFee(r) {
    var fee = String(r.fee || '').trim();
    if (fee === '무료') return '무료';
    if (fee !== '유료') return fee || '요금 확인 필요';
    var base = Number(r.baseFee);
    if (!isFinite(base)) return '유료 · 요금 확인 필요';
    var minutes = Number(r.baseTime);
    var text = (minutes > 0 ? minutes + '분 ' : '') + U.won(base);
    if (base === 0 && r.notes) return '유료(구간) · ' + text;
    return text + (r.notes ? '' : '');
  }
  function parkingHours(r) {
    var parts = [];
    if (hoursPair(r.weekday)) parts.push('평일 ' + hoursPair(r.weekday));
    if (hoursPair(r.saturday)) parts.push('토 ' + hoursPair(r.saturday));
    if (hoursPair(r.holiday)) parts.push('휴일 ' + hoursPair(r.holiday));
    return parts.join(' · ') || (r.hours || '운영 시간 확인 필요');
  }
  function facilityFee(f) {
    if (f.cost === 'free') return '무료';
    if (f.cost === 'unknown') return '공식 안내 확인';
    var amounts = String(f.fee || '').match(/^([\d,]+)(?:\s*[~～–-]\s*([\d,]+))?\s*(?:원)?$/);
    var fee = amounts ? amounts.slice(1).filter(Boolean).map(function (v) { return Number(v.replace(/,/g, '')).toLocaleString('ko-KR'); }).join('~') + '원' : String(f.fee || '');
    if (!fee || /^(0|0원|무료)$/.test(fee)) return '유료 · 금액 확인';
    var basis = /^\d+(\.\d+)?$/.test(f.feeHours || '') && Number(f.feeHours) > 0 ? f.feeHours + '시간 기준' : '';
    return [fee, basis].filter(Boolean).join(' · ');
  }
  function facilityWeekend(f) {
    var closed = String(f.closed || '').replace(/\s/g, '').split(/[+,/·]/);
    var all = /주말|토요일[~∼–-]일요일|토[~∼–-]일/.test(f.closed || '') || (closed.indexOf('토') > -1 && closed.indexOf('일') > -1);
    return all ? '주말 휴관' : (hoursPair(f.weekend) || '');
  }

  data.summaryOf = function (item) {
    var r = item.raw || {};
    if (item.cat === 'parking') return [parkingFee(r), parkingHours(r) !== '운영 시간 확인 필요' ? '' : '운영 시간 확인 필요'].filter(Boolean).join(' · ');
    if (item.cat === 'toilets') return r.hours ? r.hours.split('/')[0] : '개방시간 확인';
    if (item.cat === 'shops') return (r.category || '착한가격업소') + (r.menus && r.menus.length ? ' · 메뉴 ' + r.menus.length + '개' : '');
    if (item.cat === 'facilities') return (r.category || '공공시설') + ' · ' + facilityFee(r);
    if (item.cat === 'rental') return [r.category, r.fee].filter(Boolean).join(' · ');
    if (item.cat === 'energy') return String(r.category || '에너지바우처 가맹점').split(',').slice(0, 3).join(' · ');
    if (item.cat === 'classes') { var f = Number(r.fee); return (f === 0 ? '무료' : (isFinite(f) ? U.won(f) : '수강료 확인')) + ' · ' + (r.institution || '기관 확인'); }
    if (item.cat === 'events') return [U.dotDate(r.start) + (r.end && r.end !== r.start ? ' ~ ' + U.dotDate(r.end) : ''), r.venue].filter(Boolean).join(' · ');
    if (item.cat === 'gov24') return [gov24Deadline(r), r.org].filter(Boolean).join(' · ');
    if (item.cat === 'business') return [r.agency, r.applyPeriod || (r.end ? '~' + r.end : '')].filter(Boolean).join(' · ');
    if (item.cat === 'training') return [r.institution, r.status].filter(Boolean).join(' · ');
    return '';
  };
  data.scopeWhere = function (item, rows, center) {
    var parts = [];
    var area = areaOf(item.address) || item.district || '';
    if (area) parts.push(area);
    var hit = null;
    for (var i = 0; i < (rows || []).length; i++) if (rows[i].item === item) { hit = rows[i]; break; }
    if (center && hit && hit.distance !== null && hit.distance !== undefined) parts.push(U.distLabel(hit.distance));
    return parts.join(' · ');
  };

  function gov24Days(endDate) { var d = U.dday(endDate); return d; }
  function gov24Deadline(b) {
    if (b.status === 'always') return '상시 신청';
    var d = gov24Days(b.endDate);
    if (d !== null && d >= 0) return d === 0 ? '오늘 마감' : '마감 ' + d + '일 남음';
    if (b.status === 'close' || (d !== null && d < 0)) return '마감됨';
    return b.deadline ? String(b.deadline).split(/[,(]/)[0] : '신청 기간 확인';
  }
  data.gov24Deadline = gov24Deadline;

  data.detailOf = function (item) {
    var r = item.raw || {};
    var rows = [], sections = [], footnote = '', source = '', updated = r.reference || r.checkedDate || '', url = '';
    if (item.cat === 'parking') {
      rows = [['주소', r.address], ['요금', parkingFee(r)], ['운영 시간', parkingHours(r)], ['평일', hoursPair(r.weekday)], ['토요일', hoursPair(r.saturday)], ['공휴일', hoursPair(r.holiday)], ['전화', r.phone], ['운영 기관', r.operator], ['할인·참고', r.notes]];
      footnote = '공영주차장 공개자료 기준입니다. 실제 요금과 운영 시간은 현장 안내를 확인해 주세요.';
      source = r.operator || '지방자치단체'; url = 'https://www.data.go.kr/data/15012896/standard.do';
      sections.push({ title: '주차장 정보', rows: rows });
      if (r.notes) sections.push({ title: '요금 할인·유의 사항', text: r.notes });
    } else if (item.cat === 'toilets') {
      rows = [['주소', r.address], ['개방 시간', r.hours], ['장애인용', r.accessible ? '설치됨' : '정보 없음'], ['전화', r.phone], ['관리 기관', r.operator]];
      footnote = '공중화장실 공개자료 기준입니다. 개방 시간은 현장 안내를 확인해 주세요.';
      source = r.operator || '지방자치단체'; url = 'https://www.data.go.kr/data/15012892/standard.do';
      sections.push({ title: '화장실 정보', rows: rows });
    } else if (item.cat === 'shops') {
      var menus = Array.isArray(r.menus) ? r.menus : [];
      rows = [['업종', r.category], ['지역', [r.region, r.district].filter(Boolean).join(' ')], ['주소', r.address], ['메뉴 수', menus.length ? menus.length + '개' : '등록된 메뉴 정보 없음']];
      sections.push({ title: '업소 정보', rows: rows });
      if (menus.length) sections.push({ title: '메뉴·가격', bullets: menus.slice(0, 60).map(function (m) { return (m.name || '메뉴') + ' · ' + (m.price === null && m.rawPrice ? m.rawPrice + ' · 확인 필요' : U.won(m.price)); }), text: '방문 전 가격과 영업 여부를 확인해 주세요.' });
      footnote = '행정안전부·지방자치단체 착한가격업소 공개자료 기준입니다. 방문 전 현재 가격과 영업 여부를 확인하세요.';
      source = '행정안전부·지방자치단체'; url = 'https://www.data.go.kr/data/3045247/fileData.do';
    } else if (item.cat === 'facilities') {
      rows = [['주소', r.address], ['이용료', facilityFee(r)], ['평일 개방', hoursPair(r.weekday)], ['주말 개방', facilityWeekend(r)], ['휴관일', r.closed], ['수용 인원', Number(r.capacity) > 0 ? Number(r.capacity).toLocaleString('ko-KR') + '명' : ''], ['시설 안내', r.amenities], ['신청 방법', r.booking], ['관리 기관', [r.operator, r.department].filter(Boolean).join(' ')], ['전화', r.phone]];
      footnote = '휴관일, 이용 자격과 예약 가능 여부는 운영기관에서 확인하세요.';
      source = r.operator || '공공시설'; url = 'https://www.data.go.kr/data/15013117/standard.do';
      sections.push({ title: '이용 정보', rows: rows });
      if (r.website) { url = r.website; }
    } else if (item.cat === 'rental') {
      rows = [['주소', r.address], ['분류', r.category], ['운영 기관', r.operator], ['이용료', r.fee], ['신청 방법', r.method]];
      footnote = '물품 대여 가능 여부와 예약 방법은 운영 기관에 확인하세요.';
      source = r.operator || '지방자치단체'; url = r.url || '';
      sections.push({ title: '대여 정보', rows: rows });
    } else if (item.cat === 'energy') {
      rows = [['주소', r.address], ['취급 카드', String(r.category || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean).join(' · ')], ['전화', r.phone]];
      footnote = '에너지바우처 가맹점 공개자료 기준입니다. 사용 가능한 카드와 매장은 방문 전 확인하세요.';
      source = '한국에너지공단'; url = 'https://www.energyv.or.kr/';
      sections.push({ title: '가맹점 정보', rows: rows });
    } else if (item.cat === 'classes') {
      rows = [['기관', r.institution], ['주소', r.address], ['수강 기간', [U.dotDate(r.start), U.dotDate(r.end)].filter(Boolean).join(' ~ ')], ['접수 기간', [U.dotDate(r.opens), U.dotDate(r.closes)].filter(Boolean).join(' ~ ') || '기관 공고 확인'], ['대상', r.audience], ['수강료', Number(r.fee) === 0 ? '무료' : (isFinite(Number(r.fee)) ? U.won(r.fee) : String(r.fee || '확인 필요'))], ['정원', r.capacity ? r.capacity + '명' : ''], ['선정 방법', r.selection], ['접수 방법', r.method], ['문의', r.phone]];
      if (r.description) sections.push({ title: '강좌 소개', text: r.description });
      sections.push({ title: '강좌 정보', rows: rows });
      footnote = '접수 기간과 대상 조건은 주관 기관의 공고에서 확인하세요.';
      source = r.institution || '운영 기관'; url = r.url || '';
    } else if (item.cat === 'events') {
      rows = [['기간', [U.dotDate(r.start), U.dotDate(r.end)].filter(Boolean).join(' ~ ')], ['장소', [r.venue, r.address].filter(Boolean).join(' · ')], ['비용', r.cost === 'free' ? '무료' : (r.fee || '요금 확인')], ['주최', r.host], ['분류', r.category], ['문의', r.phone]];
      if (r.description) sections.push({ title: '행사 소개', text: r.description });
      sections.push({ title: '행사 정보', rows: rows });
      footnote = '행사 일정과 운영 여부는 주최 기관의 공고에서 확인하세요.';
      source = r.host || '주최 기관'; url = r.url || '';
    } else if (item.cat === 'gov24') {
      rows = [['지원 대상', r.target], ['지원 내용', r.content], ['신청 방법', String(r.how || '').split('||').join(' · ')], ['신청 기간', (r.deadline || '') + (r.endDate ? ' (~' + r.endDate + ')' : '')], ['주관 기관', r.org], ['접수 기관', r.receive], ['문의', r.contact || r.tel], ['분야', r.field], ['수정일', r.modified]];
      sections.push({ title: '지원 정보', rows: rows });
      if (r.criteria) sections.push({ title: '선정 기준', text: r.criteria });
      footnote = '공공데이터포털 정부24 공공서비스(혜택) 정보를 정리한 참고 자료입니다. 최종 수혜 자격과 신청 기간은 담당 기관 안내에서 확인하세요.';
      source = r.org || '정부24'; url = r.url || '';
    } else if (item.cat === 'business') {
      rows = [['기간', (r.applyPeriod || [r.start, r.end].filter(Boolean).join(' ~ '))], ['주관 기관', r.ministry], ['수행 기관', r.operator], ['분야', r.category], ['지역', r.region]];
      if (r.summary) sections.push({ title: '공고 요약', text: r.summary });
      sections.push({ title: '공고 정보', rows: rows });
      footnote = '사업 공고의 세부 자격과 일정은 원문 공고에서 확인하세요.';
      source = r.agency || '지원 기관'; url = r.url || '';
    } else if (item.cat === 'training') {
      rows = [['기관', r.institution], ['훈련 기간', [U.dotDate(r.start), U.dotDate(r.end)].filter(Boolean).join(' ~ ')], ['모집 상태', r.status], ['정원·신청', [r.capacity ? r.capacity + '명' : '', r.applied !== undefined ? '신청 ' + r.applied + '명' : ''].filter(Boolean).join(' · ')], ['훈련 유형', r.type], ['훈련 시간', r.hours], ['주간·야간', r.daynight], ['주말·주중', r.weekend], ['장소', r.place]];
      sections.push({ title: '훈련 정보', rows: rows });
      footnote = '모집 상태와 훈련 내용은 고용24 공고에서 확인하세요.';
      source = r.institution || '훈련 기관'; url = r.url || '';
    }
    return { rows: sections, source: source, url: url, updated: updated, footnote: footnote };
  };

  data.hoursPair = hoursPair; data.parkingFee = parkingFee; data.parkingHours = parkingHours; data.facilityFee = facilityFee; data.facilityWeekend = facilityWeekend;
  data.gov24DeadlineText = gov24Deadline;

  /* ── 검색 ── */
  data.searchAll = function (query, opts) {
    opts = opts || {};
    var q = U.norm(query);
    if (!q) return Promise.resolve({ items: [], counts: {} });
    var cats = opts.cats || ['facilities', 'shops', 'parking', 'toilets', 'classes', 'events', 'rental', 'energy', 'gov24'];
    return Promise.all(cats.map(function (cat) {
      return data.scoped(cat, { province: opts.province, district: opts.district }).then(function (res) {
        return res.items.filter(function (it) { return it.search.indexOf(q) > -1; }).map(function (it) { return it; });
      }).catch(function () { return []; });
    })).then(function (lists) {
      var all = [];
      lists.forEach(function (l) { all = all.concat(l); });
      var counts = {};
      all.forEach(function (it) { counts[it.cat] = (counts[it.cat] || 0) + 1; });
      return { items: all, counts: counts };
    });
  };

  /* ── 관심 소식(홈 2건 / news 전체) ── */
  data.topicLabel = function (topic) { return { events: '행사·강좌', support: '지원사업', shops: '착한가격', facilities: '공공시설', parking: '주차장' }[topic] || topic; };
  data.newsItems = function () {
    var prefs = NK.store.readNews();
    var topics = prefs.configured ? prefs.order.filter(function (t) { return prefs.topics.indexOf(t) > -1; }) : ['events', 'support', 'shops'];
    if (!prefs.configured) topics = ['events', 'support', 'shops', 'facilities', 'parking'];
    var jobs = topics.map(function (topic) {
      return buildTopic(topic).then(function (list) { return { topic: topic, items: list }; }).catch(function () { return { topic: topic, items: [] }; });
    });
    return Promise.all(jobs).then(function (groups) {
      /* 주제를 고루 섞어서: 각 주제 1번째 → 각 주제 2번째 순으로 */
      var out = [];
      for (var round = 0; round < 2; round++) {
        groups.forEach(function (g) {
          var entry = g.items[round];
          if (entry) { entry.topic = g.topic; entry.label = data.topicLabel(g.topic); out.push(entry); }
        });
      }
      return out;
    });
  };
  function today() { return U.todayKst(); }
  function buildTopic(topic) {
    if (topic === 'events') {
      return data.scoped('classes', {}).then(function (res) {
        var t = today();
        var open = res.items.filter(function (it) { var r = it.raw; return (!r.end || r.end >= t); });
        open.sort(function (a, b) { return String(a.raw.closes || a.raw.end || '9999').localeCompare(String(b.raw.closes || b.raw.end || '9999')); });
        return open.slice(0, 4).map(function (it) {
          var status = classStatus(it.raw);
          return { topic: topic, title: it.name, sub: status, route: 'lesson', params: { cat: 'classes', id: it.id }, item: it, badge: data.catLabel('classes') };
        });
      });
    }
    if (topic === 'support') {
      return data.scoped('gov24', {}).then(function (res) {
        var open = res.items.filter(function (it) { return it.raw.status !== 'close'; });
        open.sort(function (a, b) { var da = U.dday(a.raw.endDate), db = U.dday(b.raw.endDate); return (da === null ? 9999 : da) - (db === null ? 9999 : db); });
        return open.slice(0, 4).map(function (it) {
          return { topic: topic, title: it.name, sub: gov24Deadline(it.raw), route: 'benefit', params: { cat: 'gov24', id: it.id }, item: it, badge: '지원사업' };
        });
      });
    }
    if (topic === 'shops' || topic === 'facilities' || topic === 'parking') {
      return data.places(topic).then(function (res) {
        return res.items.slice(0, 4).map(function (it) {
          var route = topic === 'facilities' ? 'detail' : (topic === 'shops' ? 'shopdetail' : 'parkdetail');
          return { topic: topic, title: it.name, sub: data.summaryOf(it), route: route, params: { cat: topic, id: it.id }, item: it, badge: data.catLabel(topic) };
        });
      });
    }
    return Promise.resolve([]);
  }

  function classStatus(r) {
    var t = today();
    if (r.end && r.end < t) return '기간 종료';
    if (r.closes && r.closes < t) return '접수 마감';
    if (r.opens && r.opens > t) return '접수 예정';
    return '접수 중';
  }
  data.classStatus = classStatus;

  /* ── 상세 찾기 ── */
  data.findItem = function (cat, id) {
    if (cat === 'spaces') cat = 'facilities';
    return data.scoped(cat, { fallback: true }).then(function (res) {
      var hit = res.items.filter(function (it) { return String(it.id) === String(id); })[0] || null;
      if (hit) return hit;
      return data.loadRaw(cat).then(function (payload) {
        var list = cat === 'spaces' ? spacesFilter(payload.items) : payload.items;
        return list.filter(function (it) { return String(it.id) === String(id); })[0] || null;
      });
    });
  };

  /* ── 라우트→상세 화면 이름 ── */
  data.detailRouteFor = function (cat) {
    return { parking: 'parkdetail', toilets: 'toiletdetail', shops: 'shopdetail', facilities: 'detail', rental: 'rentdetail', energy: 'energydetail', classes: 'lesson', events: 'event', gov24: 'benefit', business: 'bizdetail', training: 'bizdetail' }[cat] || 'detail';
  };
})();
