"""정부24 공공서비스(혜택) OpenAPI → 공공모아 정적 JSON(dist/data/gov24-benefits.json).

행정안전부_대한민국 공공서비스(혜택) 정보 (공공데이터포털 15113968)
  - 목록: https://api.odcloud.kr/api/gov24/v3/serviceList  (page/perPage, 최대 1000)
  - 조건: https://api.odcloud.kr/api/gov24/v3/supportConditions (JA 코드)
  - 인증키: 환경 변수 DATA_GO_KR_SERVICE_KEY (vault 이름 비밀값)

동작 원칙
  - 신청 기한이 지나지 않은 '개인' 혜택만 남기고, 모바일에서 읽기 좋도록 필요한 필드만 잘라
    compact JSON 하나로 저장한다.
  - 응답 구조·건수·중복·링크를 검증한 뒤에만 원자적으로 교체한다. 조금이라도 이상하면 기존 정상
    파일을 그대로 두고 0이 아닌 코드로 끝난다(fail-closed).
  - 키가 없으면 파일을 건드리지 않고 종료 코드 4로 끝난다.
  - 신청기한은 자유 텍스트라서, 확실히 읽히는 날짜만 '종료일'로 쓴다. 추측하지 않는다.
"""
from __future__ import annotations

import argparse
import calendar
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from sync_data import atomic_json

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'dist' / 'data' / 'gov24-benefits.json'

BASE = 'https://api.odcloud.kr/api/gov24/v3'
SOURCE_URL = 'https://www.data.go.kr/data/15113968/openapi.do'
SOURCE_NAME = '행정안전부_대한민국 공공서비스(혜택) 정보'
PER_PAGE = 1000
MAX_PAGES = 30
MAX_BYTES = 30_000_000
KST = timezone(timedelta(hours=9))

# 앱의 헤더 지역 선택(provinceNames)과 같은 짧은 이름으로 맞춘다.
PROVINCE_FULL = [
    ('서울특별시', '서울'), ('부산광역시', '부산'), ('대구광역시', '대구'), ('인천광역시', '인천'),
    ('광주광역시', '광주'), ('대전광역시', '대전'), ('울산광역시', '울산'), ('세종특별자치시', '세종'),
    ('경기도', '경기'), ('강원특별자치도', '강원'), ('강원도', '강원'), ('충청북도', '충북'),
    ('충청남도', '충남'), ('전북특별자치도', '전북'), ('전라북도', '전북'), ('전라남도', '전남'),
    ('경상북도', '경북'), ('경상남도', '경남'), ('제주특별자치도', '제주'),
    ('전남광주통합특별시', '전남광주통합특별시'),
]
PROVINCE_SHORT = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원',
                  '충북', '충남', '전북', '전남', '경북', '경남', '제주']
LOCAL_ORG_TYPES = ('시군구', '광역시도', '교육청', '지방공기업', '지방출자', '지방출연', '지방출자·출연기관', '지방출자_출연기관')
# 앱(dist/app.js)의 GOV24_REGION_FILES와 같은 코드. 전남·광주·전남광주통합특별시는 한 파일로 묶는다.
PROVINCE_FILE = {
    '서울': 'seoul', '부산': 'busan', '대구': 'daegu', '인천': 'incheon', '광주': 'jeonnamgwangju',
    '대전': 'daejeon', '울산': 'ulsan', '세종': 'sejong', '경기': 'gyeonggi', '강원': 'gangwon',
    '충북': 'chungbuk', '충남': 'chungnam', '전북': 'jeonbuk', '전남': 'jeonnamgwangju',
    '경북': 'gyeongbuk', '경남': 'gyeongnam', '제주': 'jeju', '전남광주통합특별시': 'jeonnamgwangju',
}

# supportConditions JA 코드 → 앱이 쓰는 짧은 코드(JA 제거)
NONE_PERSON = '0322'
NONE_HOUSE = '0410'

# 카드·상세 시트에 쓰는 필드. 긴 산문은 잘라 용량을 줄인다(원문은 정부24 링크로 안내).
LIMITS = {
    'name': 90, 'summary': 100, 'target': 170, 'content': 230, 'criteria': 130,
    'how': 90, 'deadline': 70, 'field': 30, 'supportType': 40, 'org': 50, 'orgType': 24,
    'receive': 60, 'contact': 90, 'dept': 40,
}


def now_kst() -> datetime:
    return datetime.now(KST)


def clean_text(value, limit: int | None = None) -> str:
    text = '' if value is None else str(value)
    text = html.unescape(text)
    text = re.sub(r'<[^>]+>', ' ', text)
    text = text.replace('\xa0', ' ').replace('\u200b', '')
    text = re.sub(r'\s+', ' ', text).strip()
    # v6-10: 원문 인코딩 깨짐 정리 — 줄머리·구분 기호로 쓰인 ' ? ' 는 '•' 로, '중?고' 는 '중·고' 로
    # (진짜 물음표 '…란?', '…있으십니까?', '? ☞' 는 그대로 둔다)
    text = re.sub(r'(^|\s)\?(?=\s+(?!☞))', r'\1•', text)
    text = text.replace('중?고', '중·고')
    if limit and len(text) > limit:
        text = text[:limit].rstrip(' ,·/') + '…'
    return text


def compact_date(value) -> str:
    """'20261104153022', '2026.11.04' 같은 값을 'YYYY-MM-DD'로 맞춘다."""
    t = clean_text(value)
    m = re.match(r'(\d{4})\s*[.\-/년]?\s*(\d{1,2})\s*[.\-/월]?\s*(\d{1,2})', t)
    if m:
        d = _mk_date(m.group(1), m.group(2), m.group(3))
        if d:
            return d.isoformat()
    return ''


def as_int(value):
    try:
        number = int(float(str(value).strip()))
        return number if number >= 0 else None
    except (TypeError, ValueError):
        return None


# ── 신청 기한(자유 텍스트) ────────────────────────────────────────────────
DATE_RE = re.compile(r'(?P<y>(?:19|20)\d{2})\s*[.\-/년]\s*(?P<m>\d{1,2})\s*[.\-/월]\s*(?P<d>\d{1,2})\s*일?')
TAIL_DATE_RE = re.compile(r'[~∼\-–—]\s*(?:(?P<y>(?:19|20)\d{2})\s*[.\-/년]\s*)?(?P<m>\d{1,2})\s*[.\-/월]\s*(?P<d>\d{1,2})\s*일?')
COMPACT_DATE_RE = re.compile(r'(?<!\d)(?P<y>(?:19|20)\d{2})(?P<m>\d{2})(?P<d>\d{2})(?!\d)')
YM_RE = re.compile(r'(?<!\d)(?P<y>(?:19|20)\d{2})\s*[.\-/년]\s*(?P<m>0?[1-9]|1[0-2])(?!\d)(?:\s*월|[.\-/])?')

NO_APPLY_RE = re.compile(r'신청\s*불필요|신청\s*없이|별도\s*신청\s*없|자동\s*지급|자동\s*신청|신청\s*절차\s*없')
ALWAYS_RE = re.compile(r'상시|연중|수시')


def _mk_date(y, m, d):
    try:
        return date(int(y), int(m), int(d))
    except (TypeError, ValueError):
        return None


def _month_end(y, m):
    try:
        return date(int(y), int(m), calendar.monthrange(int(y), int(m))[1])
    except (TypeError, ValueError):
        return None


def parse_end_date(text: str):
    """신청기한 문구에서 '종료일'만 뽑는다. 확실하지 않으면 None."""
    t = clean_text(text)
    if not t:
        return None
    full = list(DATE_RE.finditer(t))
    if full:
        # 기간 표기: 'YYYY.MM.DD ~ (YYYY.)MM.DD' / 'YYYY.MM.DD~MM.DD'
        tail = t[full[0].end():]
        m = TAIL_DATE_RE.search(tail)
        if m:
            year = m.group('y') or full[0].group('y')
            end = _mk_date(year, m.group('m'), m.group('d'))
            if end and not m.group('y') and (end.month, end.day) < (int(full[0].group('m')), int(full[0].group('d'))):
                end = _mk_date(int(year) + 1, m.group('m'), m.group('d'))
            if end:
                return end
        # '2026.1.1. ~ 예산 소진 시까지' 처럼 시작일만 있고 끝이 열린 기간은 종료일로 쓰지 않는다.
        if len(full) == 1 and re.search(r'[~∼]', tail):
            return None
        last = full[-1]
        return _mk_date(last.group('y'), last.group('m'), last.group('d'))
    # '20260201~20261215'처럼 구분자 없는 8자리 날짜
    compact = list(COMPACT_DATE_RE.finditer(t))
    if compact:
        if len(compact) == 1 and re.search(r'[~∼]', t[compact[0].end():]):
            return None
        last = compact[-1]
        return _mk_date(last.group('y'), last.group('m'), last.group('d'))
    # '2026. 2. ~ 2026. 12.' / '2026-12~2027-01'처럼 연·월만 적힌 기간은 마지막 달 말일로 본다.
    yms = list(YM_RE.finditer(t))
    if len(yms) >= 2:
        return _month_end(yms[-1].group('y'), yms[-1].group('m'))
    if len(yms) == 1 and '까지' in t and not re.search(r'부터|소진|마감\s*시|예산', t):
        return _month_end(yms[0].group('y'), yms[0].group('m'))
    return None


def deadline_status(text: str, deadline_type: str, today: date):
    """(status, end_date, no_apply) — status: open | always | unknown | closed"""
    raw = clean_text(text)
    kind = clean_text(deadline_type)
    joined = (raw + ' ' + kind).strip()
    no_apply = bool(NO_APPLY_RE.search(joined))
    if no_apply:
        return 'always', None, True
    end = parse_end_date(raw)
    if end:
        if end < today:
            return 'closed', end, False
        return 'open', end, False
    if ALWAYS_RE.search(joined):
        return 'always', None, False
    return 'unknown', None, False


# ── 신청 방법 ─────────────────────────────────────────────────────────────
def parse_methods(how: str, no_apply: bool):
    if no_apply:
        return ['none']
    text = clean_text(how)
    methods = []
    if re.search(r'온라인|인터넷|홈페이지|모바일|앱\b', text):
        methods.append('online')
    if '방문' in text:
        methods.append('visit')
    if '우편' in text:
        methods.append('mail')
    if re.search(r'전화|유선|콜센터', text):
        methods.append('phone')
    if not methods:
        methods.append('other')
    return methods


PHONE_RE = re.compile(r'(?:0\d{1,2}|1\d{3})[-\s.)]*\d{3,4}[-\s]\d{4}')
SHORT_PHONE_RE = re.compile(r'(?:^|[^0-9-])(1\d{2,3})(?![0-9-])')


def first_phone(text: str) -> str:
    cleaned = clean_text(text)
    m = PHONE_RE.search(cleaned)
    if m:
        return re.sub(r'[^0-9-]', '', m.group(0)).replace('--', '-').strip('-')
    short = SHORT_PHONE_RE.search(cleaned)
    return short.group(1) if short else ''


# ── 지역(소관기관명 기반) ────────────────────────────────────────────────
_DISTRICT_INDEX = None


def district_index() -> dict:
    """시·군·구 이름·약칭(시/군/구 뗀 이름) → (시·도, 시·군·구). 시·도가 빠진 기관명 보완용.

    '시흥도시공사'→(경기, 시흥시), '마포구시설관리공단'→(서울, 마포구)처럼 찾는다.
    여러 시·도에 같은 이름이 있는 경우(중구, 강서구 등)는 추측하지 않는다.
    """
    global _DISTRICT_INDEX
    if _DISTRICT_INDEX is None:
        aliases: dict[str, set] = {}
        try:
            data = json.loads((ROOT / 'dist' / 'place-centroids.json').read_text(encoding='utf-8'))
            for row in data.get('points', []):
                if len(row) < 2 or not row[0] or not row[1]:
                    continue
                province, district = str(row[0]), str(row[1])
                names = {district}
                if ' ' in district:
                    # '안산시 단원구' → '안산시'·'안산'으로도 찾는다(구가 있는 시의 공단·재단 대비).
                    city = district.split(' ', 1)[0]
                    names.add(city)
                    if re.search(r'(시|군|구)$', city):
                        base_city = re.sub(r'(시|군|구)$', '', city)
                        if len(base_city) >= 2:
                            names.add(base_city)
                    for alias in names:
                        if len(alias) >= 2:
                            aliases.setdefault(alias, set()).add((province, city))
                    continue
                if re.search(r'(시|군|구)$', district):
                    base = re.sub(r'(시|군|구)$', '', district)
                    if len(base) >= 2:
                        names.add(base)
                for alias in names:
                    if len(alias) >= 2:
                        aliases.setdefault(alias, set()).add((province, district))
        except (OSError, json.JSONDecodeError, TypeError, ValueError):
            aliases = {}
        index = {}
        for alias, targets in aliases.items():
            if len(targets) == 1:
                index[alias] = next(iter(targets))
            elif len({province for province, _ in targets}) == 1 and len({district for _, district in targets}) == 1:
                index[alias] = next(iter(targets))
        _DISTRICT_INDEX = index
    return _DISTRICT_INDEX


def parse_region(org: str, org_type: str, receive: str = ''):
    """(province, district) — 전국/중앙기관이면 (None, None)."""
    name = clean_text(org)
    province = None
    matched = ''
    for full, short in PROVINCE_FULL:
        if full and full in name:
            province, matched = short, full
            break
    if not province:
        for short in PROVINCE_SHORT:
            if name.startswith(short):
                province, matched = short, short
                break
    if not province:
        # '충북문화재단', '인천인재평생교육진흥원'처럼 약칭이 중간에 있는 기관명.
        found = {short for short in PROVINCE_SHORT if short in name}
        if len(found) == 1:
            province = next(iter(found))
            matched = province
    if not province:
        # 기관명에 없으면 접수기관명에서 한 번 더 본다(접수기관이 지자체로 명시된 경우).
        other = clean_text(receive)
        for full, short in PROVINCE_FULL:
            if full and full in other:
                province, matched = short, full
                break
    if not province:
        # '마포구시설관리공단'처럼 시·도가 빠진 지자체 기관명은 시·군·구 이름으로 보완한다.
        hits = [(alias, target) for alias, target in district_index().items() if len(alias) >= 2 and alias in name]
        if hits:
            hits.sort(key=lambda item: -len(item[0]))
            return hits[0][1]
        return None, None
    rest = name
    if matched and matched in rest:
        rest = rest.split(matched, 1)[1]
    elif rest.startswith(province):
        rest = rest[len(province):]
    tokens = [token for token in re.split(r'[\s,]+', rest.strip()) if token]
    district = ''
    if tokens and len(tokens[0]) >= 2 and re.search(r'(시|군|구)$', tokens[0]) and len(tokens[0]) <= 8:
        district = tokens[0]
        if tokens[0].endswith('시') and len(tokens) > 1 and re.search(r'구$', tokens[1]) and len(tokens[1]) <= 6:
            district = tokens[0] + ' ' + tokens[1]
    # 광역시 산하 구는 '부산광역시 해운대구'처럼 시·도 이름 뒤에 구가 온다.
    if district.endswith('시') and district in ('세종시',):
        district = ''
    return province, (district or None)


# ── 지원조건(JA 코드) ─────────────────────────────────────────────────────
def yes(value) -> bool:
    if value is True or value == 1:
        return True
    return str(value).strip().upper() in ('Y', 'TRUE', '1', '해당')


def pack_conditions(row: dict):
    """supportConditions 한 행 → (ja 문자열, ageMin, ageMax)."""
    if not row:
        return '', None, None
    codes = []
    for key, value in row.items():
        if not re.fullmatch(r'JA\d{4}', str(key)):
            continue
        if key in ('JA0110', 'JA0111'):
            continue
        if yes(value):
            codes.append(key[2:])
    age_min = as_int(row.get('JA0110'))
    age_max = as_int(row.get('JA0111'))
    # 원천 데이터 규칙: 나이 제한이 없으면 0~120(또는 200)처럼 들어온다.
    # 0은 하한 없음, 100 이상은 상한 없음으로 본다.
    if age_min == 0:
        age_min = None
    if age_max is None or age_max == 0 or age_max >= 100:
        age_max = None
    if age_min is None and age_max is None:
        return ','.join(sorted(codes)), None, None
    return ','.join(sorted(codes)), age_min, age_max


# ── 정규화 ────────────────────────────────────────────────────────────────
def is_personal(row: dict) -> bool:
    value = clean_text(row.get('사용자구분'))
    if not value:
        return True
    tokens = [token for token in re.split(r'[|/,·ㆍ\s]+', value) if token]
    return '개인' in tokens or '개인' in value


def safe_url(value: str) -> str:
    url = clean_text(value)
    if re.fullmatch(r'https://[^\s<>"]+', url):
        return url[:300]
    return ''


def normalize_row(row: dict, today: date, condition_row: dict | None, index: int):
    """원본 한 행 → compact 혜택 레코드. 제외 대상이면 (None, reason)."""
    sid = clean_text(row.get('서비스ID'))
    name = clean_text(row.get('서비스명'))
    if not sid or not name:
        return None, 'invalid'
    if not is_personal(row):
        return None, 'not_personal'
    deadline_raw = clean_text(row.get('신청기한'), LIMITS['deadline'])
    status, end, no_apply = deadline_status(row.get('신청기한'), row.get('신청기한유형'), today)
    if status == 'closed':
        return None, 'expired'
    org = clean_text(row.get('소관기관명'))
    org_type = clean_text(row.get('소관기관유형'))
    receive = clean_text(row.get('접수기관'))
    province, district = parse_region(org, org_type, receive)
    contact = clean_text(row.get('전화문의'), LIMITS['contact'])
    url = safe_url(row.get('상세조회URL')) or ('https://www.gov.kr/portal/rcvfvrSvc/dtlEx/' + urllib.parse.quote(sid))
    ja, age_min, age_max = pack_conditions(condition_row or {})
    record = {
        'id': sid,
        'name': clean_text(name, LIMITS['name']),
        'summary': clean_text(row.get('서비스목적요약'), LIMITS['summary']),
        'target': clean_text(row.get('지원대상'), LIMITS['target']),
        'content': clean_text(row.get('지원내용'), LIMITS['content']),
        'criteria': clean_text(row.get('선정기준'), LIMITS['criteria']),
        'how': clean_text(row.get('신청방법'), LIMITS['how']),
        'deadline': deadline_raw,
        'deadlineType': clean_text(row.get('신청기한유형'), 20),
        'endDate': end.isoformat() if end else '',
        'status': status,
        'methods': parse_methods(row.get('신청방법'), no_apply),
        'field': clean_text(row.get('서비스분야'), LIMITS['field']),
        'supportType': clean_text(row.get('지원유형'), LIMITS['supportType']),
        'org': clean_text(org, LIMITS['org']),
        'orgType': clean_text(org_type, LIMITS['orgType']),
        'receive': clean_text(receive, LIMITS['receive']),
        'dept': clean_text(row.get('부서명'), LIMITS['dept']),
        'contact': contact,
        'tel': first_phone(contact),
        'url': url,
        'registered': compact_date(row.get('등록일시')),
        'modified': compact_date(row.get('수정일시')),
        'views': as_int(row.get('조회수')) or 0,
        'province': province or '',
        'district': district or '',
        'ja': ja,
        'ageMin': age_min,
        'ageMax': age_max,
    }
    return record, 'ok'


def build_payload(rows: list[dict], condition_rows: list[dict] | None, today: date, generated_at: str,
                  previous: dict | None = None) -> dict:
    """원본 목록 → 저장용 payload. 조건 응답이 없으면 이전 파일의 조건을 ID로 이어 붙인다."""
    conditions = {}
    if condition_rows is not None:
        for item in condition_rows:
            sid = clean_text(item.get('서비스ID'))
            if sid:
                conditions[sid] = item
    previous_benefits = {str(item.get('id')): item for item in (previous or {}).get('benefits', []) if isinstance(item, dict)}
    old_conditions = {}
    if not conditions:
        for sid, item in previous_benefits.items():
            if item.get('ja') or item.get('ageMin') is not None or item.get('ageMax') is not None:
                restored = {('JA' + code): 'Y' for code in str(item.get('ja') or '').split(',') if code}
                if item.get('ageMin') is not None:
                    restored['JA0110'] = item.get('ageMin')
                if item.get('ageMax') is not None:
                    restored['JA0111'] = item.get('ageMax')
                old_conditions[sid] = restored
    used = conditions or old_conditions
    benefits = []
    reasons = {'not_personal': 0, 'expired': 0, 'invalid': 0, 'ok': 0}
    seen = set()
    for index, row in enumerate(rows):
        sid = clean_text(row.get('서비스ID'))
        if sid and sid in seen:
            raise ValueError('중복 서비스ID: ' + sid)
        if sid:
            seen.add(sid)
        record, reason = normalize_row(row, today, used.get(sid), index)
        reasons[reason] += 1
        if record is not None:
            record['order'] = index
            benefits.append(record)
    # 기본 정렬(조회·기본순)는 조회수 많은 순, 같으면 원래 순서.
    benefits.sort(key=lambda item: (-int(item.get('views') or 0), item.get('order', 0)))
    for item in benefits:
        item.pop('order', None)
    if not benefits:
        raise ValueError('유효한 혜택이 없습니다')
    return {
        'meta': {
            'schemaVersion': 1,
            'source': SOURCE_NAME,
            'sourceUrl': SOURCE_URL,
            'generatedAt': generated_at,
            'checkedDate': today.isoformat(),
            'collectedCount': len(rows),
            'keptCount': len(benefits),
            'expiredDropped': reasons['expired'],
            'notPersonalDropped': reasons['not_personal'],
            'conditionsAvailable': bool(conditions),
            'notice': '공공데이터포털 정부24 공공서비스(혜택) 정보를 정리한 참고 자료입니다. 최종 수혜 자격과 신청 기간은 담당 기관 안내에서 확인하세요.',
        },
        'benefits': benefits,
    }


def province_file_key(province: str) -> str:
    return PROVINCE_FILE.get(clean_text(province), '')


def split_outputs(payload: dict) -> tuple[dict, dict[str, dict]]:
    """전체 목록을 전국(기본 파일) + 시·도별 파일로 나눈다.

    모바일에서 지원사업 탭을 처음 열 때 전국 목록(약 1~2MB)만 먼저 받고,
    헤더 지역이 정해져 있으면 그 시·도 파일만 추가로 받는다.
    """
    meta = payload['meta']
    national = []
    groups: dict[str, list] = {}
    for item in payload['benefits']:
        province = item.get('province') or ''
        key = province_file_key(province) if province else ''
        if key:
            groups.setdefault(key, []).append(item)
        else:
            national.append(item)
    national_meta = dict(meta)
    national_meta['nationalCount'] = len(national)
    national_meta['regions'] = {
        key: {'file': f'gov24-benefits-{key}.json', 'count': len(items)}
        for key, items in sorted(groups.items())
    }
    regional_meta = {'checkedDate': meta['checkedDate'], 'source': meta['source']}
    if meta.get('sample'):
        regional_meta['sample'] = True
    national_payload = {'meta': national_meta, 'benefits': national}
    regional_payloads = {
        f'gov24-benefits-{key}.json': {'meta': regional_meta, 'benefits': items}
        for key, items in groups.items()
    }
    return national_payload, regional_payloads


# ── API 수집 ──────────────────────────────────────────────────────────────
def build_url(path: str, key: str, params: dict) -> str:
    # Encoding 키(% 포함)와 Decoding 키를 모두 받는다.
    service_key = key if '%' in key else urllib.parse.quote(key, safe='')
    query = [('serviceKey', service_key)]
    query.extend((k, str(v)) for k, v in params.items())
    return BASE + '/' + path + '?' + '&'.join(f'{k}={v}' for k, v in query)


def api_fetch(path: str, key: str, params: dict) -> dict:
    url = build_url(path, key, params)
    request = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': 'gonggongmoa-sync/1.0'})
    with urllib.request.urlopen(request, timeout=45) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('응답 크기 초과')
    try:
        payload = json.loads(raw.decode('utf-8-sig'))
    except json.JSONDecodeError as exc:
        raise ValueError('JSON 응답 아님: ' + str(exc)[:120])
    return payload


def _collect_pages(path: str, fetcher, required_fields: tuple[str, ...] = ()) -> tuple[list[dict], int]:
    page = 1
    total = None
    rows = []
    seen = set()
    while True:
        payload = fetcher(path, page, PER_PAGE)
        if not isinstance(payload, dict) or not isinstance(payload.get('data'), list) or payload.get('totalCount') is None:
            detail = ''
            if isinstance(payload, dict) and (payload.get('code') or payload.get('message')):
                detail = f" (code={payload.get('code')}, message={str(payload.get('message') or '')[:120]})"
            raise ValueError(f'{path} 응답 형식이 예상과 다릅니다{detail}')
        page_total = as_int(payload.get('totalCount'))
        if page_total is None:
            raise ValueError(f'{path} totalCount 없음')
        if total is None:
            total = page_total
        elif page_total != total:
            raise ValueError(f'{path} 수집 중 전체 건수가 바뀌었습니다')
        data = payload['data']
        if page == 1:
            if not data:
                raise ValueError(f'{path} 첫 페이지가 비어 있습니다')
            keys = set(data[0].keys())
            for field in required_fields:
                if field not in keys:
                    raise ValueError(f'{path} 응답에 {field} 필드가 없습니다: {sorted(keys)[:12]}')
        for item in data:
            if not isinstance(item, dict):
                raise ValueError(f'{path} 행 형식 오류')
            rows.append(item)
        if len(rows) >= total or not data:
            break
        page += 1
        if page > MAX_PAGES:
            raise ValueError(f'{path} 페이지 상한({MAX_PAGES}) 초과')
        time.sleep(0.05)
    if len(rows) != total:
        raise ValueError(f'{path} 건수 불일치: 수집 {len(rows)} / 전체 {total}')
    return rows, total


def collect_list(key: str, fetcher=api_fetch) -> tuple[list[dict], int]:
    def call(path, page, per_page):
        return fetcher(path, key, {'page': page, 'perPage': per_page, 'returnType': 'JSON'})
    rows, total = _collect_pages('serviceList', call, required_fields=('서비스ID', '서비스명'))
    ids = set()
    for row in rows:
        sid = clean_text(row.get('서비스ID'))
        if not sid:
            raise ValueError('서비스ID가 비어 있는 행이 있습니다')
        if sid in ids:
            raise ValueError('중복 서비스ID: ' + sid)
        ids.add(sid)
    return rows, total


def collect_conditions(key: str, fetcher=api_fetch) -> list[dict]:
    def call(path, page, per_page):
        return fetcher(path, key, {'page': page, 'perPage': per_page, 'returnType': 'JSON'})
    rows, _ = _collect_pages('supportConditions', call, required_fields=('서비스ID',))
    return rows


def load_previous(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def synchronize(key: str, table: Path = TARGET, fetcher=api_fetch, today: date | None = None,
                timestamp: datetime | None = None, min_kept: int = 100) -> dict:
    """수집·검증·저장. 실패 시 예외를 던지고 기존 파일은 건드리지 않는다."""
    today = today or now_kst().date()
    timestamp = timestamp or now_kst()
    previous = load_previous(table)
    rows, total = collect_list(key, fetcher)
    conditions = None
    conditions_error = ''
    try:
        conditions = collect_conditions(key, fetcher)
    except Exception as exc:  # 조건 API가 실패해도 목록은 살린다(이전 조건이 있으면 이어 씀).
        conditions_error = str(exc)[:200]
    payload = build_payload(rows, conditions, today, timestamp.isoformat(timespec='seconds'), previous)
    kept = payload['meta']['keptCount']
    previous_kept = int((previous.get('meta') or {}).get('keptCount') or 0)
    if kept < min_kept:
        raise ValueError(f'유효 혜택이 너무 적습니다: {kept}')
    if previous_kept and kept < previous_kept * 0.5:
        raise ValueError(f'수집 건수가 급감했습니다: 이전 {previous_kept} → 현재 {kept}')
    if conditions_error:
        payload['meta']['conditionsError'] = conditions_error
    national_payload, regional_payloads = split_outputs(payload)
    # 모든 파일을 메모리에서 검증한 뒤에만 쓴다.
    for name, body in regional_payloads.items():
        if not body['benefits']:
            raise ValueError('빈 지역 파일: ' + name)
    table.parent.mkdir(parents=True, exist_ok=True)
    for name, body in regional_payloads.items():
        atomic_json(table.parent / name, body)
    atomic_json(table, national_payload)
    # 이전 수집에만 있던 지역 파일은 정리한다(새 목록에 없는 지역 혼입 방지).
    old_regions = (previous.get('meta') or {}).get('regions') or {}
    for info in old_regions.values():
        name = (info or {}).get('file') or ''
        if name.startswith('gov24-benefits-') and name.endswith('.json') and name not in regional_payloads:
            try:
                (table.parent / name).unlink()
            except OSError:
                pass
    return national_payload


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='정부24 공공서비스(혜택) OpenAPI 동기화')
    parser.add_argument('--output', default=str(TARGET), help='출력 JSON 경로')
    parser.add_argument('--today', help='기준일 YYYY-MM-DD (검증용)')
    args = parser.parse_args(argv)
    key = (os.environ.get('DATA_GO_KR_SERVICE_KEY') or '').strip()
    if not key:
        print('DATA_GO_KR_SERVICE_KEY가 비어 있어 정부24 혜택을 수집하지 않았습니다. 기존 파일을 유지합니다.', file=sys.stderr)
        return 4
    today = None
    if args.today:
        try:
            today = datetime.strptime(args.today, '%Y-%m-%d').date()
        except ValueError:
            print('--today 값이 YYYY-MM-DD 형식이 아닙니다.', file=sys.stderr)
            return 2
    try:
        payload = synchronize(key, Path(args.output), today=today)
    except Exception as exc:
        print('정부24 혜택 갱신 중단: ' + str(exc), file=sys.stderr)
        return 2
    meta = payload['meta']
    print(json.dumps({
        'kept': meta['keptCount'], 'collected': meta['collectedCount'], 'expiredDropped': meta['expiredDropped'],
        'notPersonalDropped': meta['notPersonalDropped'], 'conditionsAvailable': meta['conditionsAvailable'],
        'checkedDate': meta['checkedDate'], 'bytes': Path(args.output).stat().st_size,
    }, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
