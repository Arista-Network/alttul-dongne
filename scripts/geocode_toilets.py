#!/usr/bin/env python3
"""동네콕 — 공중화장실(toilets.json) 좌표 보완 스크립트.

배경
  dist/data/toilets.json(행정안전부 전국 공중화장실 표준데이터)에는 좌표가 빠진 행이
  6,793곳 있다. 앱은 이 파일의 lat/lng 로만 지도 핀을 찍기 때문에, 주소만 있는 행은
  지도 대신 "지도에 표시할 좌표가 없어요" 안내로 빠진다.

방법
  대상은 lat/lng 가 없는 행만. 주소 정제(괄호 참고 제거 등) → 카카오 로컬 주소검색
  (REST API · vault named secret KAKAO_REST_API_KEY)으로 좌표를 얻는다.
    1) 도로명 후보(도로명+번호까지 자른 것 포함) → 2) 지번 후보 → 3) 장소명 키워드
    (화장실 이름 + 주소, 이름 유사·주소 번지 일치·같은 시·도일 때만).
  · 대한민국 범위(위도 33~39, 경도 124~132) 밖이거나 행의 region(시·도)과 결과 주소의
    시·도가 다르면 채택하지 않는다.
  · 좌표는 소수 6자리로 반올림한다.
  · 캐시: scripts/.toilet-geocode-cache.json
      "a::<정제 주소>" → {"s":"ok",lat,lng,p,an} | {"s":"none"}
      "k::<이름>::<정제 주소>" → {"s":"ok",lat,lng,p:"kakao-kw",an} | {"s":"none"}
    재실행하면 조회 완료분은 다시 묻지 않는다.
  · 429/5xx/네트워크 오류는 캐시에 실패를 남기지 않고 백오프 뒤 다시 시도한다.
    (여전히 실패한 행은 다음 실행에서 캐시에 없으므로 자동 재시도)
  · --budget 초로 한 번에 쓰는 시간을 제한한다(기본 240초). 도중에 끝나도 캐시에
    진행분이 남아 다시 실행하면 이어서 한다.
  · 결과는 dist/data/toilets.json 의 해당 행에 in-place 로 lat/lng 만 채운다
    (행 순서·스키마·다른 필드·다른 데이터 파일은 그대로).

사용
  python3 scripts/geocode_toilets.py                 # 240초 예산으로 이어서 조회
  python3 scripts/geocode_toilets.py --budget 230
  python3 scripts/geocode_toilets.py --stats-only    # 조회 없이 현황만
  python3 scripts/geocode_toilets.py --limit 50 --dry-run
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'dist' / 'data' / 'toilets.json'
CACHE_PATH = Path(__file__).resolve().parent / '.toilet-geocode-cache.json'

KAKAO_ADDR = 'https://dapi.kakao.com/v2/local/search/address.json'
KAKAO_KEYWORD = 'https://dapi.kakao.com/v2/local/search/keyword.json'

# 행의 region(시·도 약칭) → 카카오 결과 address_name 이 시작할 수 있는 시·도 이름
KAKAO_PROV = {
    '서울': ('서울특별시', '서울'),
    '부산': ('부산광역시', '부산'),
    '대구': ('대구광역시', '대구'),
    '인천': ('인천광역시', '인천'),
    '광주': ('광주광역시', '광주'),
    '대전': ('대전광역시', '대전'),
    '울산': ('울산광역시', '울산'),
    '세종': ('세종특별자치시', '세종'),
    '경기': ('경기도', '경기'),
    '강원': ('강원특별자치도', '강원도', '강원'),
    '충북': ('충청북도', '충북'),
    '충남': ('충청남도', '충남'),
    '전북': ('전북특별자치도', '전라북도', '전북'),
    '전남': ('전라남도', '전남'),
    '경북': ('경상북도', '경북'),
    '경남': ('경상남도', '경남'),
    '제주': ('제주특별자치도', '제주'),
    '전남광주': ('전남광주통합특별시', '광주광역시', '전라남도', '광주', '전남'),
}

# 장소명 키워드 검색에서 쓸 의미가 없는 이름들
GENERIC_NAMES = {
    '기타', '화장실', '공중화장실', '공중 화장실', '남자화장실', '여자화장실', '장애인화장실',
    '공원', '주차장', '해수욕장', '마을회관', '주민센터', '주유소', '터미널', '시외버스터미널',
    '고속버스터미널', '버스터미널', '공영주차장', '체육공원', '근린공원', '소공원',
}
GENERIC_SUFFIX = re.compile(r'\s*(?:공중)?화장실$')


def log(msg: str = '') -> None:
    print(msg, flush=True)


# ── 1. 주소 정제·후보 ────────────────────────────────────────────────────────
def clean_address(address: str) -> str:
    """괄호·대괄호 참고(건물명·지번 병기 등)를 떼고 공백을 정리한다."""
    text = re.sub(r'\([^()]*\)|（[^（）]*）|\[[^\[\]]*\]', ' ', str(address or ''))
    text = text.replace(',', ' ')
    return re.sub(r'\s+', ' ', text).strip()


def space_road_numbers(text: str) -> str:
    """'황산로347' → '황산로 347', '둔촌동119' → '둔촌동 119', '둔촌동 산94' → '둔촌동 산 94'.
    '음봉로681번길 75' 의 '번길', '인화동1가' 의 '1가' 는 건드리지 않는다."""
    t = re.sub(r'((?:로|길|대로))(\d+(?:-\d+)?)(?=\s|$)', r'\1 \2', text)
    t = re.sub(r'([동읍면리])(\d+(?:-\d+)?)(?=\s|번지|일원|일대|블럭|$)', r'\1 \2', t)
    t = re.sub(r'(?<=\s)산\s?(\d)', r'산 \1', t)
    return t


PAREN_NOISE = {'옆', '앞', '부근', '주변', '건너', '건너편', '일원', '일대', '블럭', '번지', '층', '호', '지하'}


def paren_bases(raw: str, clean: str) -> list[str]:
    """주소 괄호 안에 따로 적힌 지번·도로명을 시·도·시군구와 합친 후보를 만든다.
    예: '대전광역시 서구 내원사 입구(도마동 산7)' → '대전광역시 서구 도마동 산 7'
        '대전광역시 서구 괴곡교옆 버스정류장(서구 괴곡동 894-7 옆)' → '대전광역시 서구 괴곡동 894-7'"""
    tokens = clean.split()
    if len(tokens) < 2:
        return []
    province, district = tokens[0], tokens[1]
    out: list[str] = []
    for m in re.finditer(r'\(([^()]*)\)|（([^（）]*)）', str(raw or '')):
        content = (m.group(1) or m.group(2) or '').replace(',', ' ')
        parts = [p for p in re.split(r'\s+', content.strip()) if p and p not in PAREN_NOISE]
        if not parts:
            continue
        first = parts[0]
        # 괄호 안에 숫자가 없으면(건물명 등) 주소 후보로 쓰지 않는다
        if not re.search(r'\d', ' '.join(parts)):
            continue
        if first == district:
            base = province + ' ' + ' '.join(parts)
        elif first.endswith(('특별시', '광역시', '도')):
            base = ' '.join(parts)
        else:
            base = province + ' ' + district + ' ' + ' '.join(parts)
        cand = space_road_numbers(base)
        for q in (road_cut(cand), jibun_cut(cand), cand):
            if q and q not in out and q != clean:
                out.append(q)
    return out


def road_cut(text: str) -> str:
    m = re.search(r'^(.*?(?:로|길|대로)\s*\d+(?:-\d+)?)', text)
    return m.group(1).strip() if m else ''


def jibun_cut(text: str) -> str:
    m = re.search(r'^(.*?[동읍면가리]\s*산?\s*\d+(?:-\d+)?)\s*번지?', text)
    if not m:
        m = re.search(r'^(.*?[동읍면가리]\s*산?\s*\d+(?:-\d+)?)', text)
    return m.group(1).strip() if m else ''


def address_candidates(raw: str) -> list[str]:
    """카카오 주소검색에 넣을 후보(중복 제거, 우선순위 순)."""
    clean = clean_address(raw)
    out: list[str] = []
    bases = []
    spaced = space_road_numbers(clean)
    for b in (spaced, clean):
        if b and b not in bases:
            bases.append(b)
    for b in bases:
        for q in (road_cut(b), jibun_cut(b), b):
            if q and q not in out:
                out.append(q)
    for q in paren_bases(raw, clean):
        if q not in out:
            out.append(q)
    return out


# ── 2. 검증 도우미 ──────────────────────────────────────────────────────────
def in_korea(lat: float, lng: float) -> bool:
    return 33.0 <= lat <= 39.0 and 124.0 <= lng <= 132.0


def prov_ok(region: str, address: str) -> bool:
    aliases = KAKAO_PROV.get(str(region or '').strip(), (str(region or '').strip(),))
    text = str(address or '').strip()
    return any(text.startswith(alias) for alias in aliases if alias)


def norm_name(name: str) -> str:
    return re.sub(r'[\s()\[\]·・.,\-_/]', '', str(name or '')).lower()


def name_similar(a: str, b: str) -> bool:
    a = GENERIC_SUFFIX.sub('', norm_name(a))
    b = GENERIC_SUFFIX.sub('', norm_name(b))
    if not a or not b:
        return False
    if a in b or b in a:
        return True
    common = sum(1 for ch in set(a) if ch in b)
    return common >= max(2, int(min(len(set(a)), len(set(b))) * 0.6))


def keyword_eligible(name: str) -> bool:
    raw = str(name or '').strip()
    if not raw or raw in GENERIC_NAMES:
        return False
    core = GENERIC_SUFFIX.sub('', raw).strip()
    return bool(core) and core not in GENERIC_NAMES and len(norm_name(core)) >= 2


def number_tokens(text: str) -> list[str]:
    """주소의 번지·건물번호로 볼 숫자 토큰 (예: '1568', '22-2'). 도로명에 붙은 숫자는 제외."""
    out: list[str] = []
    for tok in text.split():
        if re.fullmatch(r'\d+(?:-\d+)?', tok):
            out.append(tok)
        else:
            m = re.search(r'(?:[로길]|번길)\s*(\d+(?:-\d+)?)$', tok)
            if m:
                out.append(m.group(1))
    # 중복 제거(순서 유지)
    seen: set[str] = set()
    return [t for t in out if not (t in seen or seen.add(t))]


def number_present(nums: list[str], where: str) -> bool:
    if not nums:
        return False
    return any(re.search(r'(?<![\d-])' + re.escape(n) + r'(?![\d-])', where) for n in nums)


# ── 3. 카카오 로컬 API ──────────────────────────────────────────────────────
class FatalAuth(Exception):
    pass


def get_kakao_key() -> str:
    v = os.environ.get('KAKAO_REST_API_KEY', '')
    for line in v.split('\n'):
        s = line.strip()
        if re.fullmatch(r'[0-9a-f]{32}', s):
            return s
    raise SystemExit('KAKAO_REST_API_KEY env missing (vault named secret)')


class Bucket:
    """초당 요청 수 제한 + 429/5xx 때 전체 일시정지."""

    def __init__(self, rate: float):
        self.rate = rate
        self.lock = threading.Lock()
        self.next_at = time.time()
        self.pause_until = 0.0
        self.count = 0

    def acquire(self) -> None:
        while True:
            with self.lock:
                t = max(time.time(), self.next_at, self.pause_until)
                self.next_at = t + 1.0 / self.rate
                self.count += 1
            wait = t - time.time()
            if wait > 0:
                time.sleep(min(wait, 5.0))
            if time.time() >= self.pause_until:
                return

    def throttle(self, secs: float = 15.0, factor: float = 0.75) -> None:
        with self.lock:
            self.pause_until = max(self.pause_until, time.time() + secs)
            self.rate = max(1.0, self.rate * factor)
            log(f'    [throttle] pause {secs:.0f}s rate→{self.rate:.1f}/s')


def kakao_get(key: str, kind: str, query: str, bucket: Bucket, size: int = 5) -> dict:
    params = {'query': query}
    if kind == 'keyword':
        params['size'] = size
    url = (KAKAO_ADDR if kind == 'address' else KAKAO_KEYWORD) + '?' + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={'Authorization': 'KakaoAK ' + key})
    for attempt in range(4):
        bucket.acquire()
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            body = ''
            try:
                body = e.read().decode('utf-8', 'ignore')[:200]
            except Exception:
                pass
            if e.code in (401, 403):
                raise FatalAuth(f'Kakao HTTP {e.code}: {body[:80]}')
            if e.code in (429, 503) or 'limit' in body.lower():
                bucket.throttle()
                continue
            if e.code >= 500:
                time.sleep(2 + attempt * 2)
                continue
            return {'__error__': f'HTTP {e.code} {body[:100]}'}
        except FatalAuth:
            raise
        except Exception as e:
            time.sleep(2 + attempt * 2)
            if attempt == 3:
                return {'__error__': type(e).__name__}
    return {'__error__': 'throttled'}


def query_address(key: str, region: str, raw: str, bucket: Bucket) -> dict:
    """주소검색 후보를 차례로 시도. 반환: {'s':'ok',...} | {'s':'none'} | {'s':'err',...}"""
    had_error = None
    for q in address_candidates(raw):
        d = kakao_get(key, 'address', q, bucket)
        if '__error__' in d:
            had_error = d['__error__']
            continue
        docs = d.get('documents') or []
        for want in ('ROAD_ADDR', 'REGION_ADDR'):
            for doc in docs:
                if doc.get('address_type') != want:
                    continue
                try:
                    lat, lng = float(doc.get('y')), float(doc.get('x'))
                except (TypeError, ValueError):
                    continue
                an = str(doc.get('address_name') or '').strip()
                if in_korea(lat, lng) and prov_ok(region, an):
                    return {'s': 'ok', 'lat': round(lat, 6), 'lng': round(lng, 6),
                            'p': 'kakao-' + ('road' if want == 'ROAD_ADDR' else 'jibun'), 'an': an}
    if had_error:
        return {'s': 'err', 'e': had_error}
    return {'s': 'none'}


def core_name(name: str) -> str:
    """장소명 비교용 핵심 이름 — 괄호·'공중화장실'/'화장실'·기호·끝 번호를 뗀다."""
    s = re.sub(r'\([^()]*\)|（[^（）]*）', '', str(name or ''))
    s = re.sub(r'공중\s*화장실|화장실', '', s)
    s = re.sub(r'[\s()\[\]·・.,\-_/]', '', s).lower()
    return re.sub(r'\d+$', '', s)


def strict_similar(a: str, b: str) -> bool:
    """2차 키워드용 — 핵심 이름이 같거나, 3글자 이상 짧은 이름이 긴 이름에 그대로 들어갈 때만."""
    ca, cb = core_name(a), core_name(b)
    if not ca or not cb:
        return False
    if ca == cb:
        return True
    short, long = (ca, cb) if len(ca) <= len(cb) else (cb, ca)
    return len(short) >= 3 and short in long


def stem_of_token(tok: str) -> str:
    """'대연4동'→'대연', '현풍읍'→'현풍', '모현동2가'→'모현' (행정구역 이름 비교용)."""
    t0 = re.sub(r'\d+가$', '', str(tok or ''))
    m = re.fullmatch(r'([가-힣]+?)\d*(?:동|읍|면|가)', t0)
    return m.group(1) if m else ''


def subdistrict_stem(clean: str) -> str:
    """주소에서 읍·면·동 수준 이름(예: '옥동', '평창읍')의 어간을 꺼낸다. 도로명이면 빈 값."""
    toks = clean.split()
    if len(toks) >= 3 and not re.search(r'(?:로|길|대로)\d*(?:번길)?$', toks[2]):
        return stem_of_token(toks[2])
    return ''


def has_subdistrict(stem: str, where: str) -> bool:
    return any(stem_of_token(t) == stem for t in str(where or '').split())


def has_foreign_branch(place: str, name: str, clean: str) -> bool:
    """장소명에 '아산북수점' 같은 지점명이 붙었는데 자료의 이름·주소 어디에도 없으면 다른 지점으로 본다."""
    for tok in re.findall(r'[가-힣A-Za-z0-9]+점(?=\s|$)', str(place or '')):
        if tok.endswith(('분기점', '교차점', '임도점')):
            continue
        if tok not in name and tok not in clean:
            return True
    return False


def query_keyword_tier2(key: str, region: str, name: str, clean: str, bucket: Bucket) -> dict:
    """2차 키워드 — 주소검색이 실패한 행을 장소명으로 찾는다.
    같은 시·도·시군구 + 핵심 이름 일치(또는 포함)일 때만. 번지·주소번호가 맞는 결과를 우선한다.
    · 번지가 맞지 않을 때는 읍·면·동이 같은 결과만(다른 읍·면·동의 같은 이름은 버림)
      예: 안동시 옥동 '장애인종합복지관' ≠ 북후면 '경북장애인종합복지관'
    · 다른 지점명(예: '아산북수점')은 버림
    · '공원'·'기타' 같은 일반 이름은 주소번호까지 일치할 때만 채택한다."""
    tokens = clean.split()
    if len(tokens) < 2:
        return {'s': 'none'}
    district = tokens[1]
    sub_stem = subdistrict_stem(clean)
    nums = number_tokens(clean)
    generic = not keyword_eligible(name)
    if generic:
        queries = [name + ' ' + clean]
    else:
        queries = [name + ' ' + district, name, name + ' ' + clean]
    had_error = None
    best = None
    for q in queries:
        d = kakao_get(key, 'keyword', q, bucket, size=15)
        if '__error__' in d:
            had_error = d['__error__']
            continue
        for doc in (d.get('documents') or [])[:15]:
            an = str(doc.get('address_name') or '').strip()
            road = str(doc.get('road_address_name') or '').strip()
            where = (road + ' ' + an).strip()
            if not (prov_ok(region, an) or prov_ok(region, road)):
                continue
            if district not in where:
                continue
            pname = str(doc.get('place_name') or '')
            if generic:
                if core_name(name) not in core_name(pname) or not number_present(nums, where):
                    continue
            elif not strict_similar(name, pname):
                continue
            if has_foreign_branch(pname, name, clean):
                continue
            if sub_stem and not number_present(nums, where) and not has_subdistrict(sub_stem, where):
                continue
            try:
                lat, lng = float(doc.get('y')), float(doc.get('x'))
            except (TypeError, ValueError):
                continue
            if not in_korea(lat, lng):
                continue
            score = 1 if number_present(nums, where) else 0
            if best is None or score > best[0]:
                best = (score, {'s': 'ok', 'lat': round(lat, 6), 'lng': round(lng, 6),
                                'p': 'kakao-kw2', 'an': where, 'place': pname})
        if best and best[0] == 1:
            break
        if best and not generic:
            break
    if best:
        return best[1]
    if had_error:
        return {'s': 'err', 'e': had_error}
    return {'s': 'none'}


def query_keyword(key: str, region: str, name: str, clean: str, bucket: Bucket) -> dict:
    """1차 장소명 키워드 검색(이름+주소). 이름 유사·번지 일치·같은 시·도일 때만 채택."""
    nums = number_tokens(clean)
    if not nums:
        return {'s': 'none'}
    queries: list[str] = []
    for addr in (road_cut(space_road_numbers(clean)), clean):
        if addr:
            q = (name + ' ' + addr).strip()
            if q not in queries:
                queries.append(q)
    had_error = None
    for q in queries:
        d = kakao_get(key, 'keyword', q, bucket)
        if '__error__' in d:
            had_error = d['__error__']
            continue
        for doc in (d.get('documents') or [])[:5]:
            an = str(doc.get('address_name') or '').strip()
            road = str(doc.get('road_address_name') or '').strip()
            where = (road + ' ' + an).strip()
            if not (prov_ok(region, an) or prov_ok(region, road)):
                continue
            if not number_present(nums, where):
                continue
            if not name_similar(name, doc.get('place_name') or ''):
                continue
            try:
                lat, lng = float(doc.get('y')), float(doc.get('x'))
            except (TypeError, ValueError):
                continue
            if in_korea(lat, lng):
                return {'s': 'ok', 'lat': round(lat, 6), 'lng': round(lng, 6),
                        'p': 'kakao-kw', 'an': where}
    if had_error:
        return {'s': 'err', 'e': had_error}
    return {'s': 'none'}


# ── 4. 행 처리 ──────────────────────────────────────────────────────────────
def is_missing(row: dict) -> bool:
    return row.get('lat') is None or row.get('lng') is None


def addr_key(clean: str) -> str:
    return 'a::' + clean


def kw_key(name: str, clean: str) -> str:
    return 'k::' + str(name or '').strip() + '::' + clean


def kw2_key(name: str, clean: str) -> str:
    return 't2::' + str(name or '').strip() + '::' + clean


def kw3_key(name: str, clean: str) -> str:
    return 't3::' + str(name or '').strip() + '::' + clean


def core_display(name: str) -> str:
    """키워드 검색어로 쓸 이름 — 괄호와 '공중화장실'/'화장실'을 떼고 공백을 정리."""
    s = re.sub(r'\([^()]*\)|（[^（）]*）', ' ', str(name or ''))
    s = re.sub(r'공중\s*화장실|화장실', ' ', s)
    s = re.sub(r'\s+', ' ', s).strip(' -·')
    return s


def core_query_eligible(name: str) -> bool:
    """3차(이름 꼬리 떼고) 검색 대상 — 괄호로 세부 위치를 적은 이름은 제외한다."""
    raw = str(name or '').strip()
    if not raw or re.search(r'[\(（]', raw) or not keyword_eligible(raw):
        return False
    core = core_display(raw)
    if not core or core == raw or core in GENERIC_NAMES:
        return False
    return len(re.sub(r'[\s()\[\]·・.,\-_/]', '', core)) >= 2


def query_keyword_core(key: str, region: str, name: str, clean: str, bucket: Bucket) -> dict:
    """3차 키워드 — '진부전통시장화장실' → '진부전통시장', '연수어린이도서관 화장실' → '연수어린이도서관'.
    2차와 같은 검증(시·도·시군구·이름 일치·다른 지점/다른 읍면동 버림)을 그대로 쓴다."""
    tokens = clean.split()
    if len(tokens) < 2:
        return {'s': 'none'}
    district = tokens[1]
    sub_stem = subdistrict_stem(clean)
    nums = number_tokens(clean)
    core = core_display(name)
    queries = [core + ' ' + district, core]
    had_error = None
    for q in queries:
        d = kakao_get(key, 'keyword', q, bucket, size=15)
        if '__error__' in d:
            had_error = d['__error__']
            continue
        best = None
        for doc in (d.get('documents') or [])[:15]:
            an = str(doc.get('address_name') or '').strip()
            road = str(doc.get('road_address_name') or '').strip()
            where = (road + ' ' + an).strip()
            if not (prov_ok(region, an) or prov_ok(region, road)):
                continue
            if district not in where:
                continue
            pname = str(doc.get('place_name') or '')
            if not strict_similar(name, pname):
                continue
            if has_foreign_branch(pname, name, clean):
                continue
            if sub_stem and not number_present(nums, where) and not has_subdistrict(sub_stem, where):
                continue
            try:
                lat, lng = float(doc.get('y')), float(doc.get('x'))
            except (TypeError, ValueError):
                continue
            if not in_korea(lat, lng):
                continue
            score = 1 if number_present(nums, where) else 0
            if best is None or score > best[0]:
                best = (score, {'s': 'ok', 'lat': round(lat, 6), 'lng': round(lng, 6),
                                'p': 'kakao-kw3', 'an': where, 'place': pname})
        if best:
            return best[1]
    if had_error:
        return {'s': 'err', 'e': had_error}
    return {'s': 'none'}


def run_pool(items: list, fn, store, cache: dict, deadline: float, args, batch: int) -> tuple[int, int, str | None]:
    """작업 목록을 배치로 나눠 스레드 풀에서 실행. fn(item) → 결과 dict.
    'none'/'ok' 결과만 store(item, res) 로 캐시에 저장하고, 일시 오류('err')는 버린다.
    반환: (처리 수, 일시오류 수, 치명 오류 메시지 또는 None)"""
    done = errors = 0
    idx = 0
    if not items:
        return 0, 0, None
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        while idx < len(items) and time.time() < deadline:
            if args.limit and done >= args.limit:
                log(f'  --limit {args.limit} 도달 — 여기서 멈춥니다')
                break
            chunk = items[idx: idx + batch]
            idx += len(chunk)
            futures = {ex.submit(fn, it): it for it in chunk}
            fatal = None
            for fut in as_completed(futures):
                it = futures[fut]
                try:
                    res = fut.result()
                except FatalAuth as e:
                    fatal = str(e)
                    continue
                except Exception as e:  # 예상 못 한 개별 오류는 그 행만 실패 처리
                    errors += 1
                    continue
                done += 1
                if res.get('s') == 'err':
                    errors += 1  # 일시 오류 — 캐시에 남기지 않는다
                elif res.get('s') in ('ok', 'none'):
                    store(it, res, cache)
            if fatal:
                return done, errors, fatal
            save_cache(cache)
            log(f'    진행 {done:,} / {min(len(items), idx):,} · 요청 {args.bucket.count:,} · 오류 {errors:,} · {time.time() - args.t0:.0f}s')
    if idx < len(items) and time.time() >= deadline:
        log('  시간 예산 도달 — 여기서 멈춥니다(캐시에 이어서 기록됨)')
    return done, errors, None


def lookup_cached(row: dict, cache: dict) -> tuple[dict | None, bool]:
    """API 없이 캐시만 본다. (채택 좌표 또는 None, 더 물어볼 필요가 없는지 여부)."""
    clean = clean_address(row.get('address', ''))
    if not clean:
        return None, True
    akey = addr_key(clean)
    if akey not in cache:
        return None, False
    ares = cache[akey]
    if ares.get('s') == 'ok':
        return ares, True
    name = str(row.get('name') or '').strip()
    if keyword_eligible(name):
        kkey = kw_key(name, clean)
        if kkey not in cache:
            return None, False
        kres = cache[kkey]
        if kres.get('s') == 'ok':
            return kres, True
    k2 = kw2_key(name, clean)
    if k2 not in cache:
        return None, False
    r2 = cache[k2]
    if r2.get('s') == 'ok':
        return r2, True
    if core_query_eligible(name):
        k3 = kw3_key(name, clean)
        if k3 not in cache:
            return None, False
        r3 = cache[k3]
        if r3.get('s') == 'ok':
            return r3, True
    return None, True


def write_atomic(path: Path, text: str) -> None:
    tmp = path.with_name(path.name + '.tmp')
    tmp.write_text(text, encoding='utf-8')
    os.replace(tmp, path)


def save_cache(cache: dict) -> None:
    write_atomic(CACHE_PATH, json.dumps(cache, ensure_ascii=False))


def apply_coord(row: dict, res: dict) -> bool:
    lat, lng = float(res['lat']), float(res['lng'])
    if not in_korea(lat, lng):
        return False
    row['lat'] = round(lat, 6)
    row['lng'] = round(lng, 6)
    return True


def region_missing(rows: list[dict]) -> Counter:
    return Counter(str(r.get('region') or '?') for r in rows if is_missing(r))


def print_stats(rows: list[dict], cache: dict, before_count: int, filled_run: int, filled_cached: int, counters: Counter, elapsed: float) -> None:
    total = len(rows)
    missing = [r for r in rows if is_missing(r)]
    located = total - len(missing)
    log('')
    log('=== 결과 ===')
    log(f'  좌표 보유: {before_count:,} → {located:,} / {total:,}  (남은 미좌표 {len(missing):,})')
    log(f'  이번 실행 채움: {filled_run + filled_cached:,} (API {filled_run:,} · 캐시 {filled_cached:,})')
    log(f'  API 요청 {counters["requests"]:,}회 · 주소검색 {counters["new_address_queries"]:,} · 키워드 {counters["new_keyword_queries"]:,} · 2차키워드 {counters["new_kw2_queries"]:,} · 3차키워드 {counters["new_kw3_queries"]:,} · 일시오류 {counters["errors"]:,} · {elapsed:.0f}초')
    by_region = region_missing(rows)
    if by_region:
        log('  시·도별 남은 미좌표: ' + ' · '.join(f'{k} {v:,}' for k, v in by_region.most_common()))
    # 남은 행의 캐시 상태: 조회했는데 실패 vs 아직 조회 전
    failed = pending = 0
    for r in missing:
        res, done = lookup_cached(r, cache)
        if res is not None:
            continue  # 캐시에 성공이 있는데 아직 행에 반영 전(다음 반영에서 채워짐)
        if done:
            failed += 1
        else:
            pending += 1
    log(f'  남은 행 상태: 조회 완료·미매칭 {failed:,} · 아직 조회 전 {pending:,}')


def main() -> int:
    ap = argparse.ArgumentParser(description='동네콕 공중화장실 좌표 보완 (카카오 로컬 주소검색)')
    ap.add_argument('--budget', type=float, default=240.0, help='이번 실행에서 API 조회에 쓸 최대 초(기본 240)')
    ap.add_argument('--rate', type=float, default=10.0, help='초당 요청 수(기본 10)')
    ap.add_argument('--workers', type=int, default=6, help='동시 요청 스레드 수(기본 6)')
    ap.add_argument('--limit', type=int, default=0, help='이번 실행에서 새로 조회할 주소·키워드 수 제한(0=무제한)')
    ap.add_argument('--dry-run', action='store_true', help='toilets.json 은 쓰지 않고 캐시·집계만 갱신')
    ap.add_argument('--stats-only', action='store_true', help='API 조회 없이 현황만 출력')
    args = ap.parse_args()
    t0 = time.time()

    doc = json.loads(TARGET.read_text(encoding='utf-8'))
    rows = doc.get('rows') or []
    before_count = sum(1 for r in rows if not is_missing(r))
    targets = [r for r in rows if is_missing(r)]
    log(f'공중화장실 좌표 보완 — 전체 {len(rows):,} · 좌표 있음 {before_count:,} · 대상 {len(targets):,}')

    cache: dict = {}
    if CACHE_PATH.exists():
        try:
            cache = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
        except Exception:
            log('  캐시 파일을 읽지 못해 새로 시작합니다')
            cache = {}
    log(f'  캐시 항목 {len(cache):,}')

    counters = Counter()
    filled_cached = 0
    filled_run = 0

    # 1) 캐시로 채울 수 있는 행 먼저 반영(요청 없음)
    pending_rows: list[dict] = []
    for r in targets:
        res, done = lookup_cached(r, cache)
        if res is not None:
            if apply_coord(r, res):
                filled_cached += 1
                counters[res.get('p', 'kakao')] += 1
        elif not done:
            pending_rows.append(r)
    log(f'  캐시로 채움 {filled_cached:,} · API 조회 필요 {len(pending_rows):,}')

    # 2) API 조회 (예산 안에서, 중복 주소는 캐시로 재사용)
    if pending_rows and not args.stats_only:
        key = get_kakao_key()
        bucket = Bucket(args.rate)
        args.bucket = bucket
        args.t0 = t0
        deadline = time.time() + args.budget

        # A) 주소검색 — 아직 캐시에 없는 정제 주소만(같은 주소는 한 번만)
        uniq_clean: dict[str, dict] = {}
        for r in pending_rows:
            c = clean_address(r.get('address', ''))
            if c and c not in uniq_clean:
                uniq_clean[c] = r
        todo_a = [c for c in uniq_clean if addr_key(c) not in cache]
        log(f'  주소검색 대상 주소 {len(todo_a):,}건(고유) · 예산 {args.budget:.0f}초 · 워커 {args.workers} · 초당 {args.rate}')
        done_a, err_a, fatal = run_pool(
            todo_a,
            lambda c: query_address(key, uniq_clean[c].get('region', ''), uniq_clean[c].get('address', ''), bucket),
            lambda c, res, cache: cache.__setitem__(addr_key(c), res),
            cache, deadline, args, batch=40,
        )
        counters['new_address_queries'] = done_a
        counters['errors'] += err_a

        # B) 키워드 — 주소검색이 무매칭이었고 이름이 의미 있는 행만
        if not fatal:
            kw_items: dict[str, tuple[str, str, str]] = {}
            for r in pending_rows:
                c = clean_address(r.get('address', ''))
                if not c or cache.get(addr_key(c), {}).get('s') != 'none':
                    continue
                name = str(r.get('name') or '').strip()
                if not keyword_eligible(name):
                    continue
                kk = kw_key(name, c)
                if kk not in cache and kk not in kw_items:
                    kw_items[kk] = (r.get('region', ''), name, c)
            log(f'  키워드검색 대상 {len(kw_items):,}건')
            done_b, err_b, fatal = run_pool(
                list(kw_items.keys()),
                lambda kk: query_keyword(key, kw_items[kk][0], kw_items[kk][1], kw_items[kk][2], bucket),
                lambda kk, res, cache: cache.__setitem__(kk, res),
                cache, deadline, args, batch=40,
            )
            counters['new_keyword_queries'] = done_b
            counters['errors'] += err_b
        # C) 2차 키워드 — 주소검색·1차 키워드가 모두 실패한 행을 핵심 이름으로
        if not fatal:
            kw2_items: dict[str, tuple[str, str, str]] = {}
            for r in pending_rows:
                c = clean_address(r.get('address', ''))
                if not c or cache.get(addr_key(c), {}).get('s') == 'ok':
                    continue
                name = str(r.get('name') or '').strip()
                kk = kw2_key(name, c)
                if kk in cache or kk in kw2_items:
                    continue
                if keyword_eligible(name):
                    if cache.get(kw_key(name, c), {}).get('s') == 'none':
                        kw2_items[kk] = (r.get('region', ''), name, c)
                else:
                    if len(c.split()) >= 2:
                        kw2_items[kk] = (r.get('region', ''), name, c)
            log(f'  2차 키워드검색 대상 {len(kw2_items):,}건')
            done_c, err_c, fatal = run_pool(
                list(kw2_items.keys()),
                lambda kk: query_keyword_tier2(key, kw2_items[kk][0], kw2_items[kk][1], kw2_items[kk][2], bucket),
                lambda kk, res, cache: cache.__setitem__(kk, res),
                cache, deadline, args, batch=20,
            )
            counters['new_kw2_queries'] = done_c
            counters['errors'] += err_c
        # D) 3차 키워드 — 이름 끝의 '화장실' 등을 떼고 시설 이름으로 찾기(괄호로 세부 위치를 적은 이름은 제외)
        if not fatal:
            kw3_items: dict[str, tuple[str, str, str]] = {}
            for r in pending_rows:
                c = clean_address(r.get('address', ''))
                if not c or cache.get(addr_key(c), {}).get('s') == 'ok':
                    continue
                name = str(r.get('name') or '').strip()
                if not core_query_eligible(name):
                    continue
                if cache.get(kw2_key(name, c), {}).get('s') != 'none':
                    continue
                kk = kw3_key(name, c)
                if kk in cache or kk in kw3_items:
                    continue
                kw3_items[kk] = (r.get('region', ''), name, c)
            log(f'  3차 키워드검색 대상 {len(kw3_items):,}건')
            done_d, err_d, fatal = run_pool(
                list(kw3_items.keys()),
                lambda kk: query_keyword_core(key, kw3_items[kk][0], kw3_items[kk][1], kw3_items[kk][2], bucket),
                lambda kk, res, cache: cache.__setitem__(kk, res),
                cache, deadline, args, batch=20,
            )
            counters['new_kw3_queries'] = done_d
            counters['errors'] += err_d
        if fatal:
            log(f'  인증 오류로 중단: {fatal}')
        counters['requests'] = bucket.count
        save_cache(cache)
        # 새로 캐시된 성공분을 대상 행 전체에 반영(같은 주소의 중복 행 포함)
        for r in targets:
            if not is_missing(r):
                continue
            res, _ = lookup_cached(r, cache)
            if res is not None and apply_coord(r, res):
                filled_run += 1
                counters[res.get('p', 'kakao')] += 1

    filled_total = filled_run + filled_cached
    if filled_total and not args.dry_run and not args.stats_only:
        text = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
        write_atomic(TARGET, text)
        log(f'  {TARGET.relative_to(ROOT)} 저장 완료 ({len(text.encode("utf-8")):,} bytes)')

    print_stats(rows, cache, before_count, filled_run, filled_cached, counters, time.time() - t0)
    if counters:
        detail = ', '.join(f'{k} {v:,}' for k, v in counters.items() if k not in ('requests', 'new_address_queries', 'new_keyword_queries', 'new_kw2_queries', 'new_kw3_queries', 'errors'))
        if detail:
            log(f'  매칭 방식별: {detail}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
