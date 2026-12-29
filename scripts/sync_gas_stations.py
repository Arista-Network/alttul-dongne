#!/usr/bin/env python3
"""동네콕 — 주유소 가격·좌표 정적 JSON (data/gas-stations.json) 생성.

가격 출처: 한국석유공사 오피넷(opinet.co.kr) '유가내려받기' 공식 페이지의
  '사업자별 과거 판매가격(일일유가 · 주유소)' CSV. 로그인·캡차 없이 내려받을 수 있고,
  페이지의 CSV저장 버튼이 자체 방문자 대기(NetFunnel)를 거쳐 파일을 내려 준다.
  → 스크립트는 실제 브라우저(Playwright)로 공식 페이지를 열어 버튼을 누르는 방식으로만 받는다.
    (NetFunnel 토큰을 직접 만들거나 우회하지 않는다. --csv 로 미리 받은 파일을 넘길 수도 있다.)

좌표 출처: 공공데이터포털 전국주유소표준데이터(15129441 · 인증키 불필요)
  - 도로명주소·지번주소 정규화 일치, 주유소명+시군구 유일 일치 순으로 1차 매칭.
  - 남은 주소는 카카오 로컬 주소검색(REST API · vault KAKAO_REST_API_KEY)으로 보완
    (같은 시·도·시군구가 확인되는 결과만 채택, 결과는 scripts/.gas-geocode-cache.json 캐시).

출력: ROOT/dist/data/gas-stations.json (기본) — 배열 중심 압축 스키마
  meta: source, as_of, count, matched_standard, matched_geocode, unmatched ...
  fields: [id, name, brand, self, addr, lat, lng, premium, gasoline, diesel]
  stations: [[...], ...]  (self 1=셀프, 0=일반 · 가격 0=미판매)

동작 원칙(fail-closed)
  - CSV 헤더·날짜·건수(최소 8,000곳)를 검증하고, 기존 정상 파일 대비 급감(80% 미만)이면 덮어쓰지 않는다.
  - 일시 오류(네트워크·차단)로 한 방법이 실패하면 기존 파일을 유지하고 0이 아닌 코드로 끝난다.

사용:
  python3 scripts/sync_gas_stations.py                      # 오늘(KST) 일간 가격 자동 다운로드
  python3 scripts/sync_gas_stations.py --date 2026-12-29
  python3 scripts/sync_gas_stations.py --csv /path/opinet.csv --no-geocode
  python3 scripts/sync_gas_stations.py --out /workspace/gonggongmoa-site/data/gas-stations.json
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / 'dist' / 'data' / 'gas-stations.json'
CACHE_PATH = Path(__file__).resolve().parent / '.gas-geocode-cache.json'

OPINET_PAGE = 'https://www.opinet.co.kr/user/opdown/opDownload.do'
OPINET_SOURCE = '한국석유공사 오피넷(opinet.co.kr)'
STANDARD_PK = '15129441'
STANDARD_URL = 'https://www.data.go.kr/data/15129441/standard.do'
OPINET_META_URL = 'https://www.data.go.kr/data/15044646/fileData.do'
UA = 'gonggongmoa-sync/1.0 (official public dataset reader)'
MAX_BYTES = 60_000_000
KST = timezone(timedelta(hours=9))

CSV_HEADER = ['번호', '지역', '상호', '주소', '기간', '상표', '셀프여부', '고급휘발유', '휘발유', '경유', '실내등유']
MIN_ROWS = 8000
FIELDS = ['id', 'name', 'brand', 'self', 'addr', 'lat', 'lng', 'premium', 'gasoline', 'diesel']

PROVINCES = {
    '서울': '서울', '서울특별시': '서울', '부산': '부산', '부산광역시': '부산', '대구': '대구', '대구광역시': '대구',
    '인천': '인천', '인천광역시': '인천', '광주': '광주', '광주광역시': '광주', '대전': '대전', '대전광역시': '대전',
    '울산': '울산', '울산광역시': '울산', '세종': '세종', '세종시': '세종', '세종특별자치시': '세종',
    '경기': '경기', '경기도': '경기', '강원': '강원', '강원도': '강원', '강원특별자치도': '강원',
    '충북': '충북', '충청북도': '충북', '충남': '충남', '충청남도': '충남',
    '전북': '전북', '전라북도': '전북', '전북특별자치도': '전북', '전남': '전남', '전라남도': '전남',
    '경북': '경북', '경상북도': '경북', '경남': '경남', '경상남도': '경남',
    '제주': '제주', '제주특별자치도': '제주',
    '전남광주': '전남광주', '전남광주통합특별시': '전남광주',
}
# 카카오 주소검색 결과(address_name)의 시·도 접두와 비교할 별칭
KAKAO_PROV = {
    '서울': ('서울',), '부산': ('부산',), '대구': ('대구',), '인천': ('인천',), '대전': ('대전',), '울산': ('울산',),
    '세종': ('세종',), '경기': ('경기',), '강원': ('강원',), '충북': ('충북',), '충남': ('충남',),
    '전북': ('전북', '전라북도'), '전남': ('전남', '전라남도'), '경북': ('경북',), '경남': ('경남',),
    '제주': ('제주',), '광주': ('광주',), '전남광주': ('광주', '전남', '전남광주'),
}


def now_kst() -> datetime:
    return datetime.now(KST)


def log(msg: str) -> None:
    print(msg, flush=True)


# ── 1. 오피넷 CSV (공식 페이지를 실제 브라우저로 열어 CSV저장 버튼 클릭) ──────────────
def download_opinet_csv(date_str: str, dest: Path) -> Path:
    os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', '/workspace/.cache/ms-playwright')
    os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/usr/lib/x86_64-linux-gnu:/workspace/_chromelibs/root/usr/lib/x86_64-linux-gnu')
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--no-sandbox', '--disable-blink-features=AutomationControlled'])
        ctx = browser.new_context(
            viewport={'width': 1280, 'height': 900}, accept_downloads=True, locale='ko-KR', timezone_id='Asia/Seoul',
            user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36')
        page = ctx.new_page()
        page.goto(OPINET_PAGE, wait_until='domcontentloaded', timeout=60000)
        # 페이지가 자체 방문자 대기(NetFunnel)를 거쳐 그려진 뒤에야 날짜 입력·버튼이 생긴다
        page.wait_for_selector('a[href="javascript:fn_Download(6);"]', timeout=60000)
        page.fill('#span_start_date_picker', date_str)
        page.fill('#span_end_date_picker', date_str)
        # '사업자별 과거 판매가격(일일)' 섹션의 CSV저장 (fn_Download(6))
        page.once('dialog', lambda d: d.accept())
        with page.expect_download(timeout=120000) as info:
            page.click('a[href="javascript:fn_Download(6);"]')
        dl = info.value
        dest.parent.mkdir(parents=True, exist_ok=True)
        dl.save_as(str(dest))
        name = dl.suggested_filename
        browser.close()
    log(f'  오피넷 CSV 저장: {dest.name} ({dest.stat().st_size:,} bytes · 원본 파일명 {name})')
    return dest


def parse_opinet_csv(path: Path, want_date: str) -> dict:
    raw = path.read_bytes()
    for enc in ('cp949', 'utf-8-sig', 'euc-kr'):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError('CSV 인코딩을 읽을 수 없습니다')
    rows = list(csv.reader(io.StringIO(text)))
    if not rows or [h.strip() for h in rows[0]] != CSV_HEADER:
        raise ValueError(f'CSV 헤더가 예상과 다릅니다: {rows[0] if rows else None}')
    out, dates, bad = [], set(), 0
    for r in rows[2:]:
        if not r or not r[0].strip():
            continue
        if len(r) != len(CSV_HEADER) or not re.fullmatch(r'[A-Z]\d{6,}', r[0].strip()):
            bad += 1
            continue
        date = r[4].strip()
        dates.add(date)
        try:
            premium, gasoline, diesel = int(r[7] or 0), int(r[8] or 0), int(r[9] or 0)
        except ValueError:
            bad += 1
            continue
        out.append({
            'id': r[0].strip(), 'area': r[1].strip(), 'name': r[2].strip(), 'addr': r[3].strip(),
            'date': date, 'brand': r[5].strip(), 'self': r[6].strip() == '셀프',
            'premium': premium, 'gasoline': gasoline, 'diesel': diesel,
        })
    if bad:
        raise ValueError(f'CSV에 형식이 맞지 않는 행이 {bad}건 있습니다')
    if want_date and want_date not in dates:
        raise ValueError(f'{want_date} 데이터가 CSV에 없습니다 (포함 날짜: {sorted(dates)[:3]})')
    if dates != {want_date}:
        raise ValueError(f'CSV 날짜가 요청과 다릅니다: {sorted(dates)}')
    if len(out) < MIN_ROWS:
        raise ValueError(f'CSV 행 수가 너무 적습니다: {len(out)} < {MIN_ROWS}')
    ids = {x['id'] for x in out}
    if len(ids) != len(out):
        raise ValueError('주유소 번호 중복이 있습니다')
    for x in out:
        for k in ('premium', 'gasoline', 'diesel'):
            if x[k] and not (800 <= x[k] <= 6000):
                raise ValueError(f'가격 범위 이상: {x["id"]} {k}={x[k]}')
    log(f'  CSV 검증 OK: {len(out):,}곳 · 기준일 {want_date} · 상표 {len({x["brand"] for x in out})}종')
    return {'rows': out, 'as_of': f'{want_date[:4]}-{want_date[4:6]}-{want_date[6:]}'}


# ── 2. 전국주유소표준데이터 좌표 ───────────────────────────────────────────────
def get_json(url: str):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=120) as res:
        raw = res.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('응답 크기 제한 초과')
    return json.loads(raw.decode('utf-8-sig'))


def fetch_standard():
    header = get_json(f'https://www.data.go.kr/download/columList.json?pk={STANDARD_PK}&ext=JSON')
    total = int(header['totalCount'])
    tvo = header['tableVO']
    codes, table = tvo['colNmList'], tvo['svcTableNm']
    rows, page = [], 1
    while len(rows) < total:
        pairs = [('publicDataPk', STANDARD_PK), ('totalCount', total), ('svcTableNm', table),
                 ('perPage', 10000), ('page', page)] + [('colNmList', c) for c in codes]
        chunk = get_json('https://www.data.go.kr/download/standard.json?' + urllib.parse.urlencode(pairs))
        if not isinstance(chunk, list) or not chunk:
            break
        rows.extend(chunk)
        page += 1
        if page > 20:
            raise ValueError('표준데이터 페이지 상한 초과')
    if len(rows) != total:
        raise ValueError(f'표준데이터 건수 불일치: {len(rows)} / {total}')
    good = [r for r in rows if _korea_coords(r.get('LAT'), r.get('LOT'))]
    if not good:
        raise ValueError('표준데이터에 좌표가 있는 행이 없습니다')
    log(f'  표준데이터 15129441: {len(rows):,}곳 (좌표 {len(good):,}곳)')
    return good


def _korea_coords(lat, lng):
    try:
        la, ln = float(lat), float(lng)
    except (TypeError, ValueError):
        return False
    if not (32.5 <= la <= 39.5 and 124.0 <= ln <= 132.5):
        return False
    return True


# ── 정규화 ────────────────────────────────────────────────────────────────────
def canon_prov_text(s: str) -> str:
    """매칭용: 시·도 접두를 짧은 표준형으로 맞춘다 (경기도→경기, 전남광주→전남광주통합특별시)."""
    s = (s or '').strip()
    head = s.split(' ')[0] if s else ''
    short = PROVINCES.get(head, head)
    if short == '전남광주':
        return '전남광주통합특별시' + s[len(head):]
    if short != head:
        return short + s[len(head):]
    return s


def prov_compatible(a: str, b: str) -> bool:
    if a == b:
        return True
    return {a, b} <= {'전남광주', '전남', '광주'}


def norm_addr(s: str) -> str:
    s = canon_prov_text(s)
    s = re.sub(r'\([^()]*\)', '', s)
    s = re.sub(r'\[[^\[\]]*\]', '', s)
    s = re.sub(r'\s+', '', s)
    return s


def norm_name(s: str) -> str:
    s = re.sub(r'㈜|\(주\)|\(유\)|주식회사|유한회사', '', s or '')
    s = re.sub(r'[\s()\[\]/,.\-_·]', '', s)
    return s.lower()


def row_province(area: str) -> str:
    head = (area or '').strip().split(' ')[0]
    return PROVINCES.get(head, head)


def row_district(area: str) -> str:
    parts = (area or '').strip().split()
    return parts[1] if len(parts) > 1 else ''


def match_standard(prices: list[dict], std: list[dict]):
    """도로명주소 → 지번주소 → 주유소명+시군구(유일) 순으로 표준데이터 좌표를 맞춘다."""
    idx_road: dict[str, list[int]] = {}
    idx_lot: dict[str, list[int]] = {}
    idx_name: dict[str, list[int]] = {}
    for i, r in enumerate(std):
        for key, idx in ((norm_addr(r.get('LCTN_ROAD_NM', '')), idx_road), (norm_addr(r.get('LCTN_LOTNO_ADDR', '')), idx_lot)):
            if key:
                idx.setdefault(key, []).append(i)
        k = norm_name(r.get('CONM_NM', '')) + '|' + re.sub(r'\s+', '', r.get('SGG_NM', ''))
        idx_name.setdefault(k, []).append(i)

    matched: dict[str, tuple[float, float, str]] = {}
    stats = {'road': 0, 'lot': 0, 'name': 0}
    for p in prices:
        prov = row_province(p['area'])
        a = norm_addr(p['addr'])
        hit_i, how = None, ''
        for key, idx, label in ((a, idx_road, 'road'), (a, idx_lot, 'lot')):
            cands = idx.get(key) or []
            for i in cands:
                if prov_compatible(row_province(std[i].get('CTPV_NM', '')), prov):
                    hit_i, how = i, label
                    break
            if hit_i is not None:
                break
        if hit_i is None:
            sgg = re.sub(r'\s+', '', row_district(p['area']))
            cands = idx_name.get(norm_name(p['name']) + '|' + sgg) or []
            # 같은 이름이 여러 곳이면 도로명 토큰이 일치하는 한 곳만 채택
            road_tok = ''
            m = re.search(r'^(.*?(?:로|길|대로)\s*\d+(?:-\d+)?)', clean_query(p['addr']))
            if m:
                road_tok = re.sub(r'\s+', '', m.group(1).split(' ', 1)[-1])
            cands = [i for i in cands if prov_compatible(row_province(std[i].get('CTPV_NM', '')), prov)]
            if len(cands) == 1:
                hit_i, how = cands[0], 'name'
            elif len(cands) > 1 and road_tok:
                narrowed = [i for i in cands if road_tok in norm_addr(std[i].get('LCTN_ROAD_NM', ''))]
                if len(narrowed) == 1:
                    hit_i, how = narrowed[0], 'name'
        if hit_i is not None:
            r = std[hit_i]
            matched[p['id']] = (round(float(r['LAT']), 6), round(float(r['LOT']), 6), how)
            stats[how] += 1
    log(f'  표준데이터 매칭: {len(matched):,} / {len(prices):,} ({len(matched) / len(prices) * 100:.1f}%) · 도로명 {stats["road"]} · 지번 {stats["lot"]} · 이름 {stats["name"]}')
    return matched


# ── 3. 카카오 로컬 주소검색 보완 (남은 주소만) ─────────────────────────────────
def get_kakao_key() -> str:
    v = os.environ.get('KAKAO_REST_API_KEY', '')
    for line in v.split('\n'):
        s = line.strip()
        if re.fullmatch(r'[0-9a-f]{32}', s):
            return s
    raise SystemExit('KAKAO_REST_API_KEY env missing (vault named secret)')


class Bucket:
    def __init__(self, rate: float):
        self.rate = rate
        self.lock = threading.Lock()
        self.next_at = time.time()
        self.pause_until = 0.0

    def acquire(self):
        while True:
            with self.lock:
                t = max(time.time(), self.next_at, self.pause_until)
                self.next_at = t + 1.0 / self.rate
            wait = t - time.time()
            if wait > 0:
                time.sleep(min(wait, 5.0))
            if time.time() >= self.pause_until:
                return

    def throttle(self, secs=20.0, factor=0.75):
        with self.lock:
            self.pause_until = max(self.pause_until, time.time() + secs)
            self.rate = max(1.0, self.rate * factor)
            log(f'    [throttle] pause {secs:.0f}s rate→{self.rate:.1f}/s')


def kakao_get(key, kind, query, bucket):
    params = {'query': query}
    if kind == 'keyword':
        params['size'] = 5
    url = f'https://dapi.kakao.com/v2/local/search/{kind}.json?' + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={'Authorization': 'KakaoAK ' + key})
    for attempt in range(3):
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
            if e.code in (429, 503) or 'limit' in body.lower():
                bucket.throttle()
                continue
            if e.code in (500, 502, 504):
                time.sleep(2 + attempt * 2)
                continue
            return {'__error__': f'HTTP {e.code} {body[:100]}'}
        except Exception as e:
            time.sleep(2 + attempt * 2)
            if attempt == 2:
                return {'__error__': type(e).__name__}
    return {'__error__': 'throttled'}


def clean_query(a: str) -> str:
    s = re.sub(r'\([^()]*\)|（[^（）]*）|\[[^\[\]]*\]', ' ', a or '')
    s = re.sub(r'\s+', ' ', s).strip()
    return s


def query_variants(a: str) -> list[str]:
    """카카오 검색어 후보: 원문 +
    전남광주(통합특별시)는 카카오가 모르는 명칭이라 전라남도·광주광역시로 나눠 시도한다."""
    base = clean_query(a)
    out = [base] if base else []
    head = base.split(' ')[0] if base else ''
    if head in ('전남광주', '전남광주통합특별시'):
        rest = base[len(head):].strip()
        first = rest.split(' ')[0] if rest else ''
        for prov in (('광주광역시', '전라남도') if first in ('동구', '서구', '남구', '북구', '광산구') else ('전라남도', '광주광역시')):
            v = (prov + ' ' + rest).strip()
            if v not in out:
                out.append(v)
    return out


def cut_query(q: str) -> str:
    m = re.search(r'^(.*?(?:로|길|대로)\s*\d+(?:-\d+)?)', q)
    return m.group(1).strip() if m else ''


def jibun_query(q: str) -> str:
    m = re.search(r'^(.*?[동읍면가리]\s*\d+(?:-\d+)?)\s*번지?', q)
    if m:
        return m.group(1).strip()
    m = re.search(r'^(.*?\s\d+(?:-\d+)?)\s*번지', q)
    return m.group(1).strip() if m else ''


def prov_ok(prov: str, text: str) -> bool:
    aliases = KAKAO_PROV.get(prov, (prov,))
    t = (text or '').strip()
    return any(t.startswith(a) for a in aliases)


def name_similar(a: str, b: str) -> bool:
    a = norm_name(a)
    b = norm_name(b)
    if not a or not b:
        return False
    if a in b or b in a:
        return True
    common = sum(1 for ch in set(a) if ch in b)
    return common >= max(2, int(min(len(set(a)), len(set(b))) * 0.6))


def geocode_one(key, p, bucket):
    prov = row_province(p['area'])
    sgg = row_district(p['area'])
    cands = []
    for v in query_variants(p['addr']):
        for q in (v, cut_query(v), jibun_query(v)):
            if q and q not in cands:
                cands.append(q)
    for q in cands:
        d = kakao_get(key, 'address', q, bucket)
        if '__error__' in d:
            return {'s': 'err', 'e': d['__error__']}
        docs = d.get('documents') or []
        pick = None
        for want in ('ROAD_ADDR', 'REGION_ADDR'):
            for doc in docs:
                if doc.get('address_type') == want:
                    an = doc.get('address_name', '')
                    if prov_ok(prov, an) and (not sgg or sgg in an):
                        pick = (float(doc['y']), float(doc['x']), 'kakao-' + ('road' if want == 'ROAD_ADDR' else 'jibun'), an)
                        break
            if pick:
                break
        if pick:
            return {'s': 'ok', 'lat': round(pick[0], 6), 'lng': round(pick[1], 6), 'p': pick[2], 'an': pick[3]}
    # 장소명 검색 보완: 이름이 비슷하고 도로명 토큰이 일치하며 같은 시·군·구일 때만
    road_tok = ''
    qv = query_variants(p['addr'])
    m = re.search(r'^(.*?(?:로|길|대로)\s*\d+(?:-\d+)?)', qv[-1] if qv else '')
    if m:
        road_tok = re.sub(r'\s+', '', m.group(1).split(' ', 1)[-1])
    if road_tok:
        kq = (p['name'] + ' ' + qv[-1]).strip()
        d = kakao_get(key, 'keyword', kq, bucket)
        if '__error__' not in d:
            for doc in (d.get('documents') or [])[:5]:
                where = (doc.get('road_address_name') or '') + ' ' + (doc.get('address_name') or '')
                if name_similar(p['name'], doc.get('place_name', '')) and prov_ok(prov, doc.get('address_name') or doc.get('road_address_name') or '') \
                        and (not sgg or sgg in where) and road_tok in re.sub(r'\s+', '', doc.get('road_address_name') or ''):
                    return {'s': 'ok', 'lat': round(float(doc['y']), 6), 'lng': round(float(doc['x']), 6), 'p': 'kakao-kw', 'an': where.strip()}
    return {'s': 'none'}


def geocode_remaining(prices, matched, rate: float, workers: int, limit: int | None):
    key = get_kakao_key()
    cache = {}
    if CACHE_PATH.exists():
        try:
            cache = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
        except Exception:
            cache = {}
    todo = [p for p in prices if p['id'] not in matched]
    # 주소가 같으면 캐시를 공유한다 (원문 정리 주소를 캐시 키로 쓴다)
    pending = [p for p in todo if clean_query(p['addr']) not in cache]
    log(f'  카카오 지오코딩 대상: {len(todo):,}곳 · 캐시 적중 {len(todo) - len(pending):,} · 새로 조회 {len(pending):,}')
    if limit:
        pending = pending[:limit]
    bucket = Bucket(rate)
    lock = threading.Lock()
    done = [0]

    def work(p):
        q = clean_query(p['addr'])
        r = geocode_one(key, p, bucket)
        with lock:
            done[0] += 1
            if r.get('s') == 'err':
                # 일시 오류는 캐시에 남기지 않는다
                pass
            else:
                cache[q] = r
            if done[0] % 200 == 0:
                CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf-8')
                log(f'    진행 {done[0]:,} / {len(pending):,}')

    if pending:
        with ThreadPoolExecutor(max_workers=workers) as ex:
            list(ex.map(work, pending))
    CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf-8')
    added = 0
    for p in todo:
        r = cache.get(clean_query(p['addr'])) or {}
        if r.get('s') == 'ok':
            matched[p['id']] = (r['lat'], r['lng'], r.get('p', 'kakao'))
            added += 1
    log(f'  카카오 보완: +{added:,}곳 → 전체 좌표 {len(matched):,} / {len(prices):,} ({len(matched) / len(prices) * 100:.1f}%)')
    return matched, len(pending)


# ── 4. 출력 (압축 스키마 · fail-closed) ─────────────────────────────────────────
def build_document(parsed, matched):
    rows = parsed['rows']
    stations, missing = [], []
    for p in rows:
        hit = matched.get(p['id'])
        if not hit:
            missing.append(p)
            continue
        lat, lng, _how = hit
        stations.append([
            p['id'], p['name'], p['brand'], 1 if p['self'] else 0, p['addr'],
            lat, lng, p['premium'], p['gasoline'], p['diesel'],
        ])
    doc = {
        'meta': {
            'source': OPINET_SOURCE,
            'source_url': OPINET_PAGE,
            'meta_url': OPINET_META_URL,
            'standard_url': STANDARD_URL,
            'as_of': parsed['as_of'],
            'generated_at': now_kst().isoformat(timespec='seconds'),
            'price_count': len(rows),
            'count': len(stations),
            'matched_standard': sum(1 for p in rows if p['id'] in matched and matched[p['id']][2] in ('road', 'lot', 'name')),
            'matched_geocode': sum(1 for p in rows if p['id'] in matched and str(matched[p['id']][2]).startswith('kakao')),
            'no_coords': len(missing),
            'coord_source': '공공데이터포털 전국주유소표준데이터(15129441) + 주소 지오코딩(카카오 로컬)',
            'note': '한국석유공사 오피넷에 공개된 일간 판매가격이며, 실제 가격은 주유소 사정에 따라 달라질 수 있습니다.',
        },
        'fields': FIELDS,
        'stations': stations,
    }
    return doc, missing


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--date', help='YYYY-MM-DD (기본: 오늘 KST, 실패 시 어제)')
    ap.add_argument('--csv', help='미리 받아 둔 오피넷 일간 CSV 경로')
    ap.add_argument('--out', default=str(DEFAULT_OUT))
    ap.add_argument('--no-geocode', action='store_true')
    ap.add_argument('--geocode-rate', type=float, default=8.0)
    ap.add_argument('--geocode-workers', type=int, default=4)
    ap.add_argument('--geocode-limit', type=int, default=0)
    ap.add_argument('--keep-tmp', action='store_true')
    args = ap.parse_args(argv)

    out_path = Path(args.out)
    tmp_dir = out_path.parent / '.gas-tmp'
    today = now_kst().date()
    if args.date:
        dates = [datetime.strptime(args.date, '%Y-%m-%d').date()]
    else:
        dates = [today, today - timedelta(days=1), today - timedelta(days=2)]

    parsed = None
    errors = []
    if args.csv:
        p = Path(args.csv)
        want = dates[0].strftime('%Y%m%d')
        try:
            parsed = parse_opinet_csv(p, want)
        except Exception as e:
            log(f'  CSV 검증 실패: {e}')
            errors.append(str(e))
    else:
        for d in dates:
            want = d.strftime('%Y%m%d')
            log(f'· 오피넷 일간 CSV 받기: {want}')
            dest = tmp_dir / f'opinet_{want}.csv'
            for attempt in (1, 2):
                try:
                    download_opinet_csv(want, dest)
                    parsed = parse_opinet_csv(dest, want)
                    break
                except Exception as e:
                    log(f'  실패({attempt}/2): {type(e).__name__}: {str(e)[:200]}')
                    errors.append(f'{want}: {e}')
                    if attempt == 1:
                        time.sleep(5)
            if parsed:
                break
    if parsed is None:
        log('FAIL: 오피넷 CSV를 확보하지 못했습니다 → 기존 데이터 유지')
        for e in errors:
            log('  - ' + e)
        return 2

    log('· 전국주유소표준데이터 좌표 내려받기')
    try:
        std = fetch_standard()
    except Exception as e:
        log(f'FAIL: 표준데이터 수집 실패: {e} → 기존 데이터 유지')
        return 3
    matched = match_standard(parsed['rows'], std)

    if not args.no_geocode:
        log('· 남은 주소 카카오 지오코딩')
        try:
            matched, _ = geocode_remaining(parsed['rows'], matched, args.geocode_rate, args.geocode_workers, args.geocode_limit or None)
        except SystemExit as e:
            log(f'  경고: {e} → 표준데이터 좌표만 사용')
        except Exception as e:
            log(f'  경고: 지오코딩 실패({type(e).__name__}: {e}) → 표준데이터 좌표만 사용')

    doc, missing = build_document(parsed, matched)
    count = doc['meta']['count']
    if count < MIN_ROWS * 0.6:
        log(f'FAIL: 좌표가 있는 주유소가 너무 적습니다 ({count}) → 기존 데이터 유지')
        return 4
    prev = None
    if out_path.exists():
        try:
            prev = json.loads(out_path.read_text(encoding='utf-8'))
        except Exception:
            prev = None
    if prev:
        prev_count = int((prev.get('meta') or {}).get('count') or len(prev.get('stations') or []))
        if prev_count and count < prev_count * 0.8:
            log(f'FAIL: 기존 {prev_count}곳 대비 급감({count}곳) → 기존 데이터 유지')
            return 5
        if (prev.get('meta') or {}).get('as_of') == doc['meta']['as_of'] and prev_count == count and not args.csv:
            log(f'· 같은 기준일({doc["meta"]["as_of"]}) 데이터가 이미 있습니다 → 그대로 유지')
            return 0

    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_path.with_suffix(out_path.suffix + '.tmp')
    tmp.write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    tmp.replace(out_path)
    size = out_path.stat().st_size
    log(f'OK: {out_path} · {count:,}곳 · {size / 1024:.0f} KB · 기준일 {doc["meta"]["as_of"]}')
    log(f'    표준데이터 매칭 {doc["meta"]["matched_standard"]:,} · 지오코딩 {doc["meta"]["matched_geocode"]:,} · 좌표 없음 {doc["meta"]["no_coords"]:,}')
    if missing and args.keep_tmp:
        tmp_dir.mkdir(parents=True, exist_ok=True)
        (tmp_dir / 'missing.json').write_text(json.dumps([{k: p[k] for k in ('id', 'name', 'area', 'addr')} for p in missing], ensure_ascii=False, indent=1), encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
