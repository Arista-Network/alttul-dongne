#!/usr/bin/env python3
"""공공데이터포털 표준데이터(행사·시설·강좌·주차장·화장실) → 공공모아 정적 JSON.

공식 표준데이터 내려받기 경로(로그인·인증키 없이 공개 제공되는 공식 자료):
  - 열 정보: https://www.data.go.kr/download/columList.json?pk=<id>&ext=JSON
  - 행 정보: https://www.data.go.kr/download/standard.json?publicDataPk=<id>&...&perPage=10000&page=<n>

대상 데이터셋
  - 행사마당  : 전국문화축제표준데이터(15013104) + 전국공연행사정보표준데이터(15013106)
                → dist/local-events/data/events.json
  - 동네공간  : 전국공공시설개방정보표준데이터(15013117)
                → dist/public-facilities/data/facilities.json
  - 강좌·체험 : 전국평생학습강좌표준데이터(15013110)
                → dist/data/classes.json
  - 주변 편의 : 전국주차장정보표준데이터(15012896), 전국공중화장실표준데이터(15012892)
                → dist/data/parking.json, dist/data/toilets.json

동작 원칙(fail-closed)
  - 응답 구조·건수·필수 항목을 검증한 뒤에만 원자적으로 교체한다.
  - 하나라도 이상하거나 기존 대비 비정상 급감하면 그 데이터셋은 기존 정상 파일을 그대로 두고
    0이 아닌 코드로 끝난다. 다른 데이터셋은 계속 진행한다.
  - dist/support.json 등 수동 관리 파일은 건드리지 않는다.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
BASE = 'https://www.data.go.kr/download/'
UA = 'gonggongmoa-sync/1.0 (official public standard dataset reader)'
MAX_BYTES = 60_000_000
PER_PAGE = 10000
KST = timezone(timedelta(hours=9))

EVENT_SOURCES = [
    ('축제', '15013104', 'https://www.data.go.kr/data/15013104/standard.do'),
    ('공연·행사', '15013106', 'https://www.data.go.kr/data/15013106/standard.do'),
]

PROVINCE_SHORT = {
    '서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구', '인천광역시': '인천',
    '광주광역시': '광주', '대전광역시': '대전', '울산광역시': '울산', '세종특별자치시': '세종',
    '경기도': '경기', '강원특별자치도': '강원', '강원도': '강원', '충청북도': '충북',
    '충청남도': '충남', '전북특별자치도': '전북', '전라북도': '전북', '전라남도': '전남',
    '경상북도': '경북', '경상남도': '경남', '제주특별자치도': '제주',
    '전남광주통합특별시': '전남광주통합특별시',
}
# 시설(동네공간)은 시·도 정식 명칭을 그대로 쓴다. 옛 지명만 현행 명칭으로 맞춘다.
PROVINCE_NORMAL = {
    '강원도': '강원특별자치도', '전라북도': '전북특별자치도', '울산': '울산광역시',
}
DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def now_utc() -> str:
    return datetime.now(timezone.utc).isoformat()


def atomic_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(path)


def text(value) -> str:
    return '' if value is None else str(value).strip()


def coordinate(value):
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    return round(number, 7) if number else None


def korean_point(row: dict) -> tuple[float | None, float | None]:
    """표준데이터의 LATITUDE/LONGITUDE(대한민국 범위)만 좌표로 채택한다."""
    lat, lng = coordinate(row.get('LATITUDE')), coordinate(row.get('LONGITUDE'))
    if lat is None or lng is None:
        return None, None
    if not (32.5 <= lat <= 39.5 and 124.0 <= lng <= 132.5):
        return None, None
    return lat, lng


def load_json(path: Path):
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding='utf-8'))


def valid_date(value: str) -> bool:
    if not DATE_RE.match(value or ''):
        return False
    try:
        datetime.strptime(value, '%Y-%m-%d')
        return True
    except ValueError:
        return False


def region_short(address: str) -> str:
    address = (address or '').strip()
    for full, short in PROVINCE_SHORT.items():
        if address.startswith(full):
            return short
    return address.split(' ')[0] if address else ''


def get_json(url: str):
    request = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    with urllib.request.urlopen(request, timeout=120) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('응답 크기 제한 초과')
    return json.loads(raw.decode('utf-8-sig'))


def fetch_standard(pk: str) -> tuple[dict, list[dict]]:
    """표준데이터 내려받기(열 정보 + 전 페이지 행)를 가져와 건수를 검증한다."""
    header = get_json(f'{BASE}columList.json?pk={pk}&ext=JSON')
    if not isinstance(header, dict) or 'tableVO' not in header or 'totalCount' not in header:
        raise ValueError(f'{pk} 열 정보 응답 형식이 예상과 다릅니다')
    total = int(header['totalCount'])
    codes = header['tableVO'].get('colNmList')
    if not isinstance(codes, list) or not codes:
        raise ValueError(f'{pk} 열 코드 목록이 비어 있습니다')
    table = header['tableVO'].get('svcTableNm')
    if not table:
        raise ValueError(f'{pk} 테이블 이름이 없습니다')
    if total <= 0:
        raise ValueError(f'{pk} 전체 건수가 0입니다')
    rows: list[dict] = []
    page = 1
    while len(rows) < total:
        query = urllib.parse.urlencode({
            'publicDataPk': pk,
            'colNmList': ','.join(codes),
            'totalCount': total,
            'svcTableNm': table,
            'perPage': PER_PAGE,
            'page': page,
        })
        chunk = get_json(f'{BASE}standard.json?{query}')
        if not isinstance(chunk, list):
            raise ValueError(f'{pk} {page}페이지 응답이 행 목록이 아닙니다')
        if not chunk:
            break
        rows.extend(chunk)
        page += 1
        if page > 50:
            raise ValueError(f'{pk} 페이지 상한 초과')
        time.sleep(0.05)
    if len(rows) != total:
        raise ValueError(f'{pk} 건수 불일치: 수집 {len(rows)} / 전체 {total}')
    return header, rows


def require_columns(rows: list[dict], columns: tuple[str, ...], pk: str) -> None:
    if not rows:
        raise ValueError(f'{pk} 행이 비어 있습니다')
    keys = set(rows[0].keys())
    missing = [c for c in columns if c not in keys]
    if missing:
        raise ValueError(f'{pk} 응답에 필수 항목이 없습니다: {missing}')


def make_result(name: str, status: str, **extra) -> dict:
    return {'name': name, 'status': status, **extra}


# ── 행사마당(축제 + 공연·행사) ─────────────────────────────────────────────
def build_events(today: str) -> dict:
    seen = set()
    events: list[dict] = []
    sources: list[dict] = []
    original = 0
    for category, pk, url in EVENT_SOURCES:
        _, rows = fetch_standard(pk)
        festival = pk == '15013104'
        require_columns(rows, (
            ('FSTVL_NM', 'FSTVL_START_DATE', 'FSTVL_END_DATE', 'FSTVL_CO', 'MNNST_NM',
             'RDNMADR', 'LNMADR', 'HOMEPAGE_URL', 'REFERENCE_DATE') if festival else
            ('EVENT_NM', 'EVENT_START_DATE', 'EVENT_END_DATE', 'EVENT_CO', 'MNNST_NM',
             'CHRGE_INFO', 'ADMFEE', 'RDNMADR', 'LNMADR', 'HOMEPAGE_URL', 'REFERENCE_DATE')
        ), pk)
        sources.append({'category': category, 'rows': len(rows), 'url': url})
        for row in rows:
            signature = json.dumps(row, ensure_ascii=False, sort_keys=True)
            if signature in seen:
                continue
            seen.add(signature)
            if festival:
                name, start, end = text(row.get('FSTVL_NM')), text(row.get('FSTVL_START_DATE')), text(row.get('FSTVL_END_DATE'))
                description = text(row.get('FSTVL_CO'))
                fee, charge = '', ''
            else:
                name, start, end = text(row.get('EVENT_NM')), text(row.get('EVENT_START_DATE')), text(row.get('EVENT_END_DATE'))
                description = text(row.get('EVENT_CO'))
                charge, admfee = text(row.get('CHRGE_INFO')), text(row.get('ADMFEE'))
                fee = admfee or charge
            address = text(row.get('RDNMADR')) or text(row.get('LNMADR'))
            if not name or not valid_date(start) or not valid_date(end) or end < start or not address:
                continue
            original += 1
            if end < today:
                continue
            if festival:
                cost = 'unknown'
            elif '무료' in charge and '유료' not in charge:
                cost = 'free'
            elif not charge:
                cost = 'unknown'
            else:
                cost = 'paid'
            homepage = text(row.get('HOMEPAGE_URL'))
            lat, lng = korean_point(row)
            events.append({
                'name': name, 'start': start, 'end': end, 'region': region_short(address),
                'address': address, 'venue': text(row.get('OPAR')), 'category': category,
                'cost': cost, 'fee': fee, 'description': description,
                'url': homepage if homepage.startswith(('http://', 'https://')) else '',
                'host': text(row.get('MNNST_NM')), 'phone': text(row.get('PHONE_NUMBER')),
                'lat': lat, 'lng': lng,
                'reference': text(row.get('REFERENCE_DATE')),
            })
    if not events:
        raise ValueError('기준일 이후 행사가 0건입니다')
    events.sort(key=lambda e: (e['start'], e['name']))
    return {
        'checkedAt': now_utc(), 'sources': sources, 'events': events,
        'prunedAt': today, 'prunedCount': original - len(events), 'originalCount': original,
    }


def validate_events(new: dict, old: dict | None) -> None:
    if len(new['events']) < 1 or new['originalCount'] < 1000:
        raise ValueError(f"원본 행사 수가 비정상적으로 적습니다({new['originalCount']})")
    for source in new['sources']:
        if source['rows'] < 100:
            raise ValueError(f"{source['category']} 원본 건수가 비정상적으로 적습니다({source['rows']})")
    if old:
        previous = int(old.get('originalCount') or 0)
        if previous and new['originalCount'] < previous * 0.8:
            raise ValueError(f"원본 건수 급감: {previous} → {new['originalCount']}")
        old_sources = {s['category']: s['rows'] for s in old.get('sources', [])}
        for source in new['sources']:
            before = old_sources.get(source['category'])
            if before and source['rows'] < before * 0.8:
                raise ValueError(f"{source['category']} 원본 건수 급감: {before} → {source['rows']}")


def sync_events(today: str) -> dict:
    target = DIST / 'local-events' / 'data' / 'events.json'
    old = load_json(target)
    new = build_events(today)
    validate_events(new, old)
    changed = old is None or new['events'] != old.get('events') or new['sources'] != old.get('sources')
    atomic_json(target, new)
    located = sum(1 for event in new['events'] if event.get('lat') is not None and event.get('lng') is not None)
    return make_result(
        'events', 'updated' if changed else 'unchanged', count=len(new['events']),
        located=located, previous=len(old['events']) if old else None, originalCount=new['originalCount'],
        prunedCount=new['prunedCount'], prunedAt=today,
    )


# ── 동네공간(공공시설 개방 정보) ───────────────────────────────────────────
def facility_region(address: str) -> tuple[str, str]:
    tokens = (address or '').split()
    region = PROVINCE_NORMAL.get(tokens[0], tokens[0]) if tokens else ''
    district = tokens[1] if len(tokens) > 1 and re.search(r'[시군구]$', tokens[1]) else ''
    return region, district


def build_facilities() -> dict:
    pk = '15013117'
    header, rows = fetch_standard(pk)
    require_columns(rows, (
        'OPEN_FCLTY_NM', 'OPEN_LC_NM', 'OPEN_FCLTY_TYPE', 'RSTDE', 'WEEKDAY_OPER_OPEN_HHMM',
        'WEEKDAY_OPER_COLSE_HHMM', 'WKEND_OPER_OPEN_HHMM', 'WKEND_OPER_CLOSE_HHMM', 'PCHRG_USE_YN',
        'RNTFEE', 'USE_STDR_TIME', 'ACEPTNC_POSBL_CO', 'ETC_FCLTY', 'SBSCRPTN_MTH_SE', 'RDNMADR',
        'LNMADR', 'INSTITUTION_NM', 'CHRG_DEPT_NM', 'PHONE_NUMBER', 'HOMEPAGE_URL', 'REFERENCE_DATE',
    ), pk)
    entries: dict[str, dict] = {}
    for row in rows:
        name = text(row.get('OPEN_FCLTY_NM'))
        address = text(row.get('RDNMADR')) or text(row.get('LNMADR'))
        place = text(row.get('OPEN_LC_NM'))
        category = text(row.get('OPEN_FCLTY_TYPE'))
        if not name or not address or not category:
            continue
        region, district = facility_region(address)
        identifier = hashlib.sha256(f'{name}|{address}|{place}|{category}'.encode()).hexdigest()[:18]
        if identifier in entries:
            continue
        cost = {'Y': 'paid', 'N': 'free'}.get(text(row.get('PCHRG_USE_YN')), 'unknown')
        website = text(row.get('HOMEPAGE_URL'))
        if website and not website.startswith(('http://', 'https://')):
            website = 'https://' + website.lstrip('/')

        def joined(value) -> str:
            return ' · '.join(part.strip() for part in text(value).split('+') if part.strip())

        lat, lng = korean_point(row)
        entries[identifier] = {
            'id': identifier, 'name': name, 'place': place, 'category': category,
            'region': region, 'district': district, 'address': address, 'cost': cost,
            'lat': lat, 'lng': lng,
            'fee': text(row.get('RNTFEE')), 'feeHours': text(row.get('USE_STDR_TIME')),
            'capacity': text(row.get('ACEPTNC_POSBL_CO')), 'closed': text(row.get('RSTDE')),
            'weekday': [text(row.get('WEEKDAY_OPER_OPEN_HHMM')), text(row.get('WEEKDAY_OPER_COLSE_HHMM'))],
            'weekend': [text(row.get('WKEND_OPER_OPEN_HHMM')), text(row.get('WKEND_OPER_CLOSE_HHMM'))],
            'booking': joined(row.get('SBSCRPTN_MTH_SE')), 'amenities': joined(row.get('ETC_FCLTY')),
            'operator': text(row.get('INSTITUTION_NM')), 'department': text(row.get('CHRG_DEPT_NM')),
            'phone': text(row.get('PHONE_NUMBER')), 'website': website,
            'reference': text(row.get('REFERENCE_DATE')),
        }
    entry_list = list(entries.values())
    references = [e['reference'] for e in entry_list if valid_date(e['reference'])]
    return {
        'meta': {
            'source': 'https://www.data.go.kr/data/15013117/standard.do',
            'sourceRows': len(rows),
            'checkedAt': now_utc(),
            'latestReference': max(references) if references else '',
        },
        'entries': entry_list,
    }


def validate_facilities(new: dict, old: dict | None) -> None:
    entries = new['entries']
    if len(entries) < 1000:
        raise ValueError(f'시설 수가 비정상적으로 적습니다({len(entries)})')
    if len({e['id'] for e in entries}) != len(entries):
        raise ValueError('시설 id 중복')
    for entry in entries:
        for field in ('name', 'address', 'region', 'category', 'operator', 'reference'):
            if not entry.get(field):
                raise ValueError(f"시설 필수 항목 누락({field}): {entry.get('name')}")
        if not valid_date(entry['reference']):
            raise ValueError(f"시설 기준일 형식 오류: {entry['reference']}")
    if old:
        previous = len(old.get('entries', []))
        if previous and len(entries) < previous * 0.8:
            raise ValueError(f'시설 수 급감: {previous} → {len(entries)}')
        before = (old.get('meta') or {}).get('latestReference') or ''
        if before and new['meta']['latestReference'] < before:
            raise ValueError(f"기준일 역행: {before} → {new['meta']['latestReference']}")


def sync_facilities() -> dict:
    target = DIST / 'public-facilities' / 'data' / 'facilities.json'
    old = load_json(target)
    new = build_facilities()
    validate_facilities(new, old)
    changed = old is None or new['entries'] != old.get('entries')
    atomic_json(target, new)
    located = sum(1 for entry in new['entries'] if entry.get('lat') is not None and entry.get('lng') is not None)
    return make_result(
        'facilities', 'updated' if changed else 'unchanged', count=len(new['entries']),
        located=located, previous=len(old['entries']) if old else None, sourceRows=new['meta']['sourceRows'],
        latestReference=new['meta']['latestReference'],
    )


# ── 강좌·체험(평생학습강좌) ────────────────────────────────────────────────
CLASS_URL_NOTE = '기관 공식 페이지(2026-12-16 확인)'


def build_classes(today: str, old: dict | None) -> dict:
    pk = '15013110'
    _, rows = fetch_standard(pk)
    require_columns(rows, (
        'LCTRE_NM', 'EDC_RDNMADR', 'REFERENCE_DATE', 'EDC_START_DAY', 'EDC_END_DAY',
        'RCEPT_START_DATE', 'RCEPT_END_DATE', 'SLCTN_MTH_TYPE', 'PSNCPA', 'LCTRE_COST',
        'EDC_TRGET_TYPE', 'RCEPT_MTH_TYPE', 'LCTRE_CO', 'INSTT_NM', 'OPER_INSTITUTION_NM',
        'OPER_PHONE_NUMBER', 'HOMEPAGE_URL',
    ), pk)
    # 이전에 붙인 기관 공식 페이지 링크(2026-12-16 보강분)는 같은 강좌에 그대로 이어 붙인다.
    carried: dict[tuple[str, str, str], dict] = {}
    for row in (old or {}).get('rows', []):
        if row.get('urlSource') and row.get('url'):
            carried[(row.get('name', ''), row.get('start', ''), row.get('end', ''))] = row
    classes = []
    for row in rows:
        name = text(row.get('LCTRE_NM'))
        start, end = text(row.get('EDC_START_DAY')), text(row.get('EDC_END_DAY'))
        address = text(row.get('EDC_RDNMADR'))
        if not name or not address or not valid_date(start) or not valid_date(end) or end < start:
            continue
        if end < today:
            continue
        homepage = text(row.get('HOMEPAGE_URL'))
        url = homepage if homepage.startswith(('http://', 'https://')) else ''
        entry = {
            'address': address, 'region': region_short(address), 'reference': text(row.get('REFERENCE_DATE')),
            'name': name, 'start': start, 'end': end, 'opens': text(row.get('RCEPT_START_DATE')),
            'closes': text(row.get('RCEPT_END_DATE')), 'selection': text(row.get('SLCTN_MTH_TYPE')),
            'capacity': text(row.get('PSNCPA')), 'fee': text(row.get('LCTRE_COST')),
            'audience': text(row.get('EDC_TRGET_TYPE')), 'method': text(row.get('RCEPT_MTH_TYPE')),
            'description': text(row.get('LCTRE_CO')), 'institution': text(row.get('OPER_INSTITUTION_NM')),
            'phone': text(row.get('OPER_PHONE_NUMBER')), 'url': url,
        }
        previous = carried.get((name, start, end))
        if previous:
            entry['url'] = previous['url']
            entry['urlSource'] = previous['urlSource']
        classes.append(entry)
    if len(classes) < 300:
        raise ValueError(f'기준일 이후 강좌가 비정상적으로 적습니다({len(classes)})')
    classes.sort(key=lambda c: (c['start'], c['name'], c['address']))
    counts = {
        '링크없음': sum(1 for c in classes if not c['url']),
        '기존링크': sum(1 for c in classes if c['url'] and not c.get('urlSource')),
        '신규링크': sum(1 for c in classes if c.get('urlSource')),
    }
    return {
        'rows': classes, 'source': 'https://www.data.go.kr/data/15013110/standard.do',
        'urlFilledDate': (old or {}).get('urlFilledDate') or '', 'urlCounts': counts,
    }


def validate_classes(new: dict, old: dict | None) -> None:
    rows = new['rows']
    if len(rows) < 300:
        raise ValueError(f'강좌 수가 비정상적으로 적습니다({len(rows)})')
    for row in rows:
        for field in ('name', 'address', 'region', 'start', 'end', 'institution'):
            if not row.get(field):
                raise ValueError(f"강좌 필수 항목 누락({field}): {row.get('name')}")
    if old:
        previous = len(old.get('rows', []))
        # 기준일에 따라 끝난 강좌는 빠지므로 하한을 넉넉히 둔다.
        if previous and len(rows) < previous * 0.25:
            raise ValueError(f'강좌 수 급감: {previous} → {len(rows)}')


def sync_classes(today: str) -> dict:
    target = DIST / 'data' / 'classes.json'
    old = load_json(target)
    new = build_classes(today, old)
    validate_classes(new, old)
    changed = old is None or new['rows'] != old.get('rows')
    atomic_json(target, new)
    return make_result(
        'classes', 'updated' if changed else 'unchanged', count=len(new['rows']),
        previous=len(old['rows']) if old else None, urlCounts=new['urlCounts'],
    )


# ── 주변 편의(주차장·화장실) ───────────────────────────────────────────────
def number(value) -> int:
    try:
        return int(float(str(value).strip() or 0))
    except (TypeError, ValueError):
        return 0


def build_parking() -> dict:
    pk = '15012896'
    _, rows = fetch_standard(pk)
    require_columns(rows, (
        'PRKPLCE_NM', 'RDNMADR', 'LNMADR', 'OPER_DAY', 'WEEKDAY_OPER_OPEN_HHMM',
        'WEEKDAY_OPER_COLSE_HHMM', 'SAT_OPER_OPER_OPEN_HHMM', 'SAT_OPER_CLOSE_HHMM',
        'HOLIDAY_OPER_OPEN_HHMM', 'HOLIDAY_CLOSE_OPEN_HHMM', 'PARKINGCHRGE_INFO', 'BASIC_TIME',
        'BASIC_CHARGE', 'SPCMNT', 'REFERENCE_DATE',
    ), pk)
    out = []
    for row in rows:
        name = text(row.get('PRKPLCE_NM'))
        address = text(row.get('RDNMADR')) or text(row.get('LNMADR'))
        if not name or not address:
            continue
        lat, lng = korean_point(row)
        out.append({
            'address': address, 'region': region_short(address), 'reference': text(row.get('REFERENCE_DATE')),
            'lat': lat, 'lng': lng, 'phone': text(row.get('PHONE_NUMBER')), 'operator': text(row.get('INSTITUTION_NM')),
            'name': name, 'fee': text(row.get('PARKINGCHRGE_INFO')), 'baseTime': text(row.get('BASIC_TIME')),
            'baseFee': text(row.get('BASIC_CHARGE')), 'hours': text(row.get('OPER_DAY')),
            'weekday': [text(row.get('WEEKDAY_OPER_OPEN_HHMM')), text(row.get('WEEKDAY_OPER_COLSE_HHMM'))],
            'saturday': [text(row.get('SAT_OPER_OPER_OPEN_HHMM')), text(row.get('SAT_OPER_CLOSE_HHMM'))],
            'holiday': [text(row.get('HOLIDAY_OPER_OPEN_HHMM')), text(row.get('HOLIDAY_CLOSE_OPEN_HHMM'))],
            'notes': text(row.get('SPCMNT')),
        })
    return {'rows': out, 'source': 'https://www.data.go.kr/data/15012896/standard.do'}


# v6-10: 공공데이터 원문의 깨진 글자 복원 (2027-01-02)
#  · '?교천 …' → 아산시청 공중화장실 현황(공식 명칭) 확인값
#  · '해돋이공원(더\ufffd\ufffd 앞)' → 연수구청 공중화장실 목록 '해돋이공원(동산, 더샵 앞)'
#  · 나머지 이름·주소·관리기관의 ' ? ' 구분자는 원문 인코딩 깨짐이라 ' · ' 로 정리
TOILET_NAME_FIX = {
    '?교천 (봉강천) 체육공원': '곡교천 (봉강천) 체육공원',
    '?교천 야구장': '곡교천시민체육공원',
    '해돋이공원(더\ufffd\ufffd 앞)': '해돋이공원(동산, 더샵 앞)',
}
TOILET_TEXT_FIX = {
    '전라남도 장성군 용?리 산161': '전라남도 장성군 용곡리 산161',
    '??대건빌딩': '대건빌딩',
}


def clean_toilet_text(value: str, is_name: bool = False) -> str:
    text = TOILET_NAME_FIX.get(value, value) if is_name else TOILET_TEXT_FIX.get(value, value)
    text = text.replace('\ufffd', '')
    if '?' in text:
        text = re.sub(r'\s*\?\s*', ' · ' if is_name else ' ', text).strip(' ·')
    return text


def build_toilets() -> dict:
    pk = '15012892'
    _, rows = fetch_standard(pk)
    require_columns(rows, (
        'TOILET_NM', 'RDNMADR', 'LNMADR', 'OPEN_TIME', 'REFERENCE_DATE',
        'MEN_HANDICAP_TOILET_BOWL_NUMBER', 'LADIES_HANDICAP_TOILET_BOWL_NUMBER',
        'MEN_HANDICAP_URINAL_NUMBER',
    ), pk)
    out = []
    for row in rows:
        name = clean_toilet_text(text(row.get('TOILET_NM')), is_name=True)
        address = clean_toilet_text(text(row.get('RDNMADR')) or text(row.get('LNMADR')))
        if not name or not address:
            continue
        accessible = (number(row.get('MEN_HANDICAP_TOILET_BOWL_NUMBER'))
                      + number(row.get('LADIES_HANDICAP_TOILET_BOWL_NUMBER'))
                      + number(row.get('MEN_HANDICAP_URINAL_NUMBER'))) > 0
        lat, lng = korean_point(row)
        out.append({
            'address': address, 'region': region_short(address), 'reference': text(row.get('REFERENCE_DATE')),
            'lat': lat, 'lng': lng, 'phone': text(row.get('PHONE_NUMBER')), 'operator': clean_toilet_text(text(row.get('INSTITUTION_NM'))),
            'name': name, 'hours': text(row.get('OPEN_TIME')), 'accessible': accessible,
        })
    return {'rows': out, 'source': 'https://www.data.go.kr/data/15012892/standard.do'}


def validate_convenience(new: dict, old: dict | None, label: str) -> None:
    rows = new['rows']
    if len(rows) < 1000:
        raise ValueError(f'{label} 수가 비정상적으로 적습니다({len(rows)})')
    for row in rows:
        if not row.get('name') or not row.get('address'):
            raise ValueError(f'{label} 필수 항목 누락')
    if old:
        previous = len(old.get('rows', []))
        if previous and len(rows) < previous * 0.8:
            raise ValueError(f'{label} 수 급감: {previous} → {len(rows)}')


def sync_convenience(name: str, builder) -> dict:
    target = DIST / 'data' / f'{name}.json'
    old = load_json(target)
    new = builder()
    validate_convenience(new, old, name)
    changed = old is None or new['rows'] != old.get('rows')
    atomic_json(target, new)
    located = sum(1 for row in new['rows'] if row.get('lat') is not None and row.get('lng') is not None)
    return make_result(name, 'updated' if changed else 'unchanged', count=len(new['rows']),
                       located=located, previous=len(old['rows']) if old else None)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--only', help='쉼표로 구분한 데이터셋만 갱신(events,facilities,classes,parking,toilets)')
    parser.add_argument('--date', help='기준일 YYYY-MM-DD (기본: 오늘 KST)')
    args = parser.parse_args()
    today = args.date or datetime.now(KST).date().isoformat()
    if not valid_date(today):
        parser.error('--date는 YYYY-MM-DD 형식이어야 합니다')
    selected = [s.strip() for s in args.only.split(',')] if args.only else ['events', 'facilities', 'classes', 'parking', 'toilets']
    tasks = {
        'events': lambda: sync_events(today),
        'facilities': sync_facilities,
        'classes': lambda: sync_classes(today),
        'parking': lambda: sync_convenience('parking', build_parking),
        'toilets': lambda: sync_convenience('toilets', build_toilets),
    }
    results = []
    failed = False
    for name in selected:
        if name not in tasks:
            parser.error(f'알 수 없는 데이터셋: {name}')
        try:
            result = tasks[name]()
        except Exception as exc:  # fail-closed: 기존 파일 유지
            failed = True
            result = make_result(name, 'failed', error=str(exc)[:300])
            print(f'{name} 갱신 실패(기존 파일 유지): {exc}', file=sys.stderr)
        results.append(result)
    print(json.dumps({'checkedDate': today, 'results': results}, ensure_ascii=False))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
