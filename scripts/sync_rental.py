#!/usr/bin/env python3
"""공유누리(eshare.go.kr) 물품 대여(대분류 020000) → 동네콕 정적 JSON.

공식 공개 경로(로그인·인증키 없이 누리집 공개 화면이 쓰는 조회 전용 요청):
  - 지도 자원 목록(JSON): POST /UserPortal/Upc/UpcMapSrch/selectUpcMap.do
      · 전체 건수: POST /UserPortal/Upc/UpcMapSrch/selectUpcMapTotalCount.do
      · 좌표(laVal/loVal)·주소·분류·무료 여부·관리기관코드(sharMngtagncyCd)를 준다.
      · 공유지도 화면이 쓰는 requst 그대로이며, 한 번에 recordCountPerPage=5000행까지 받는다.
  - 예약 방법·이용 요금: POST /UserPortal/adv/resources/AdvEsSearchResourcesList.do
      · 물품(대여) 검색 목록 HTML 조각(rows_per_page=5000). 자원번호·예약방법·이용요금·심사여부.
  - 관리 기관명: POST /UserPortal/adv/resources/searchRsrcMngtagncyInfo.do
      · rsrcClsCd=020000으로 자원관리기관 목록(코드→기관명)을 준다.

  * 공유누리 OPEN API(https://www.eshare.go.kr/OpenApi/Info/detail.do?svcNo=16)와
    공공데이터포털 15077523(행정안전부_공공개방자원 물품 목록)은 심의승인 인증키가 필요하고,
    응답에도 기관명·요금·예약방법이 없어 이 공개 조회 경로를 쓴다.
  * 누리집에 부담을 주지 않도록 요청 사이에 간격을 두고, 전체 1회에 11건 안팎만 요청한다.

동작 원칙(fail-closed)
  - 응답 구조·건수·필수 항목(이름·주소·지역·분류·좌표)을 검증한 뒤에만 원자적으로 교체한다.
  - 하나라도 이상하거나 기존 대비 비정상 급감하면 기존 파일을 그대로 두고 0이 아닌 코드로 끝난다.
  - 스키마는 기존 rental-items.json과 같은 평면 배열이며 각 행은
    name/region/address/category/operator/fee/method/url + lat/lng 를 갖는다.
"""
from __future__ import annotations

import argparse
import html
import http.cookiejar
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
OUT = DIST / 'rental-items.json'
BASE = 'https://www.eshare.go.kr'
SEARCH_PAGE = '/UserPortal/adv/resources/AdvEsSearchResourcesMainView.do?rsrcClsCd=020000'
MAP_PAGE = '/UserPortal/Upc/UpcMapSrch/index.do'
CLS_CD = '020000'
DETAIL_URL = 'https://www.eshare.go.kr/UserPortal/Upv/UprResrcGds/index.do?rsrc_no={}'
UA = 'Mozilla/5.0 (compatible; gonggongmoa-sync/1.0; weekly public data refresh)'
PAGE_SIZE = 5000
MAX_PAGES = 10
MAX_BYTES = 40_000_000
PAUSE = 1.0
RETRIES = 2
KOREA = {'swLat': 33.0, 'swLng': 124.0, 'neLat': 39.6, 'neLng': 132.0}

PROVINCE_SHORT = {
    '서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구', '인천광역시': '인천',
    '광주광역시': '광주', '대전광역시': '대전', '울산광역시': '울산', '세종특별자치시': '세종',
    '경기도': '경기', '강원특별자치도': '강원', '강원도': '강원', '충청북도': '충북',
    '충청남도': '충남', '전북특별자치도': '전북', '전라북도': '전북', '전라남도': '전남',
    '경상북도': '경북', '경상남도': '경남', '제주특별자치도': '제주',
    '전남광주통합특별시': '전남광주통합특별시',
}
SHORT_REGIONS = {'서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기',
                 '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'}
METHOD_LABEL = {
    '실시간예약': '실시간 예약',
    '간편예약': '간편 예약',
    '예약불필요': '예약 불필요',
}


def text(value) -> str:
    if value is None:
        return ''
    return re.sub(r'\s+', ' ', str(value)).strip()


def region_short(address: str) -> str:
    tokens = (address or '').split()
    if not tokens:
        return ''
    first = tokens[0]
    if first in PROVINCE_SHORT:
        return PROVINCE_SHORT[first]
    return first if first in SHORT_REGIONS else ''


def korean_coords(lat, lng):
    try:
        la, lo = float(lat), float(lng)
    except (TypeError, ValueError):
        return None, None
    if not (32.5 <= la <= 39.5 and 124.0 <= lo <= 132.5):
        return None, None
    return round(la, 6), round(lo, 6)


def method_label(raw: str) -> str:
    value = text(raw)
    if not value:
        return ''
    return METHOD_LABEL.get(value, value)


def fallback_fee(free_yn: str, base_fee) -> str:
    if text(free_yn) == 'Y':
        return '무료'
    try:
        amount = int(float(base_fee or 0))
    except (TypeError, ValueError):
        amount = 0
    if amount > 0:
        return f'{amount:,}원'
    return '요금 문의'


def parse_list_html(source: str) -> tuple[int, dict[str, dict]]:
    """AdvEsSearchResourcesList.do HTML 조각 → (전체 건수, rsrcNo별 {name,method,fee,review})."""
    hidden = re.search(r"id='tot_rows_cnt'\s+value=\"(\d+)\"", source)
    if not hidden:
        raise ValueError('물품 검색 목록에서 전체 건수(tot_rows_cnt)를 찾지 못했습니다')
    total = int(hidden.group(1))
    rows: dict[str, dict] = {}
    for block in source.split('<li class="item">')[1:]:
        no = re.search(r'data-rsrcno="([^"]+)"', block)
        if not no:
            continue
        rsrc_no = no.group(1).strip()
        name_match = re.search(r'<div class="rsrcNmWrap"><strong>(.*?)</strong>', block, re.S)
        name = html.unescape(re.sub(r'<[^>]+>', '', name_match.group(1))).strip() if name_match else ''

        def field(label: str) -> str:
            hit = re.search(r'<strong>' + label + r'</strong>(.*?)</li>', block, re.S)
            if not hit:
                return ''
            return text(html.unescape(re.sub(r'<[^>]+>', ' ', hit.group(1))))

        rows[rsrc_no] = {
            'name': name,
            'method': field('예약방법'),
            'review': field('심사여부'),
            'fee': field('이용요금'),
        }
    return total, rows


def build_rows(map_rows: list[dict], list_rows: dict[str, dict], org_map: dict[str, str]) -> list[dict]:
    """지도 목록(좌표 포함)을 기준으로 검색 목록·기관명을 합쳐 기존 스키마 행으로 만든다."""
    output: list[dict] = []
    seen: set[str] = set()
    for src in map_rows:
        rsrc_no = text(src.get('rsrcNo'))
        if not rsrc_no or rsrc_no in seen:
            continue
        seen.add(rsrc_no)
        name = text(src.get('rsrcNm'))
        road = text(src.get('addr'))
        detail = text(src.get('dtlAddr'))
        address = f'{road} {detail}'.strip() if detail and detail not in road else road
        region = region_short(road or address)
        category = text(src.get('rsrcClsNm')) or text(src.get('rsrcDivNm')).split('>')[-1].strip()
        lat, lng = korean_coords(src.get('laVal'), src.get('loVal'))
        extra = list_rows.get(rsrc_no) or {}
        operator = org_map.get(text(src.get('sharMngtagncyCd')), '')
        fee = text(extra.get('fee')) or fallback_fee(src.get('freeYnNm'), src.get('basFee'))
        output.append({
            'name': name,
            'region': region,
            'address': address,
            'category': category,
            'operator': operator,
            'fee': fee,
            'method': method_label(extra.get('method', '')),
            'url': DETAIL_URL.format(rsrc_no),
            'lat': lat,
            'lng': lng,
        })
    output.sort(key=lambda row: (row['region'], row['name'], row['url']))
    return output


def validate_rows(rows: list[dict], old, source_total: int, list_total: int, list_matched: int) -> None:
    if source_total < 1000:
        raise ValueError(f'공유누리 물품 전체 건수가 비정상적으로 적습니다({source_total})')
    if len(rows) < 1000:
        raise ValueError(f'변환한 물품 수가 비정상적으로 적습니다({len(rows)})')
    if len(rows) < source_total * 0.99:
        raise ValueError(f"지도 목록 수집 누락: 변환 {len(rows)} / 전체 {source_total}")
    if list_total < 1000:
        raise ValueError(f'검색 목록 전체 건수가 비정상적으로 적습니다({list_total})')
    if list_matched < len(rows) * 0.8:
        raise ValueError(f'검색 목록 매칭률이 비정상적으로 낮습니다: {list_matched} / {len(rows)}')
    missing_coords = sum(1 for row in rows if row.get('lat') is None or row.get('lng') is None)
    if missing_coords > len(rows) * 0.01:
        raise ValueError(f'좌표 없는 물품이 너무 많습니다({missing_coords})')
    operators = sum(1 for row in rows if row.get('operator'))
    if operators < len(rows) * 0.95:
        raise ValueError(f'운영 기관명 확보율이 너무 낮습니다({operators} / {len(rows)})')
    for row in rows:
        for field in ('name', 'region', 'address', 'category', 'url'):
            if not row.get(field):
                raise ValueError(f"물품 필수 항목 누락({field}): {row.get('name') or row.get('url')}")
        if not row.get('fee'):
            raise ValueError(f"물품 이용료 누락: {row.get('name')}")
    if isinstance(old, list) and len(old) >= 1000:
        if len(rows) < len(old) * 0.8:
            raise ValueError(f'물품 수 급감: {len(old)} → {len(rows)}')


class EshareClient:
    """공유누리 공개 조회 요청용 익명 세션(쿠키 유지)."""

    def __init__(self, pause: float = PAUSE):
        self.pause = pause
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.last = 0.0

    def _wait(self) -> None:
        gap = self.pause - (time.monotonic() - self.last)
        if gap > 0:
            time.sleep(gap)

    def request(self, path: str, data: bytes | None = None, headers: dict | None = None,
                referer: str | None = None) -> str:
        url = path if path.startswith('http') else BASE + path
        head = {'User-Agent': UA, 'Accept': 'application/json, text/javascript, */*; q=0.01',
                'Accept-Language': 'ko-KR,ko;q=0.9'}
        if headers:
            head.update(headers)
        if referer:
            head['Referer'] = referer
        error: Exception | None = None
        for attempt in range(RETRIES + 1):
            self._wait()
            self.last = time.monotonic()
            try:
                request = urllib.request.Request(url, data=data, headers=head)
                with self.opener.open(request, timeout=180) as response:
                    raw = response.read(MAX_BYTES + 1)
                if len(raw) > MAX_BYTES:
                    raise ValueError('응답 크기 제한 초과')
                return raw.decode('utf-8-sig', errors='replace')
            except Exception as exc:  # 일시 오류만 다시 시도한다
                error = exc
                if attempt < RETRIES:
                    time.sleep(2 + attempt * 3)
        raise error  # type: ignore[misc]

    def warm_up(self) -> None:
        self.request(SEARCH_PAGE, headers={'Accept': 'text/html,application/xhtml+xml'})

    def post_form(self, path: str, fields: dict, referer: str) -> str:
        body = urllib.parse.urlencode(fields).encode('utf-8')
        return self.request(path, data=body, referer=referer, headers={
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'X-Requested-With': 'XMLHttpRequest',
            'Accept': 'text/html, */*; q=0.01',
        })

    def post_json(self, path: str, payload: dict, referer: str) -> dict:
        raw = self.request(path, data=json.dumps(payload).encode('utf-8'), referer=referer, headers={
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Requested-With': 'XMLHttpRequest',
            'Accept': 'application/json, text/javascript, */*; q=0.01',
        })
        value = json.loads(raw)
        if not isinstance(value, dict):
            raise ValueError(f'{path} 응답이 JSON 객체가 아닙니다')
        return value

    def map_payload(self, first: int, size: int) -> dict:
        return {
            'rsrcNm': None, 'baseY': 127.8, 'baseX': 36.4, 'radius': None,
            'swLat': KOREA['swLat'], 'swLng': KOREA['swLng'], 'neLat': KOREA['neLat'], 'neLng': KOREA['neLng'],
            'rsrcCdList': [], 'freeYN': 'all',
            'rectangleX1': KOREA['swLng'], 'rectangleX2': KOREA['neLng'],
            'rectangleY1': KOREA['swLat'], 'rectangleY2': KOREA['neLat'],
            'circleX': None, 'circleY': None, 'circleRadius': None,
            'rsrcClsCd': CLS_CD, 'isConnOrgRsrcYN': None,
            'firstIndex': first, 'recordCountPerPage': size,
        }

    def fetch_orgs(self) -> dict[str, str]:
        raw = self.post_form('/UserPortal/adv/resources/searchRsrcMngtagncyInfo.do', {'rsrcClsCd': CLS_CD},
                             BASE + SEARCH_PAGE)
        value = json.loads(raw)
        org_list = value.get('orgList') if isinstance(value, dict) else None
        if not value.get('success') or not isinstance(org_list, list) or len(org_list) < 1000:
            raise ValueError('자원관리기관 목록 응답이 예상과 다릅니다')
        return {text(item.get('rsrcMngtagncyCd')): text(item.get('allInsttNm'))
                for item in org_list if item.get('rsrcMngtagncyCd')}

    def fetch_map_rows(self) -> tuple[int, list[dict]]:
        referer = BASE + MAP_PAGE
        count = self.post_json('/UserPortal/Upc/UpcMapSrch/selectUpcMapTotalCount.do',
                               self.map_payload(0, 20), referer)
        total = int(count.get('totalCnt') or 0)
        if total <= 0:
            raise ValueError('공유지도 물품 전체 건수가 0입니다')
        rows: list[dict] = []
        first = 0
        for _ in range(MAX_PAGES):
            if first >= total:
                break
            value = self.post_json('/UserPortal/Upc/UpcMapSrch/selectUpcMap.do',
                                   self.map_payload(first, PAGE_SIZE), referer)
            chunk = value.get('srchList')
            if not isinstance(chunk, list):
                raise ValueError('공유지도 물품 목록 응답에 srchList가 없습니다')
            if not chunk:
                break
            rows.extend(x for x in chunk if isinstance(x, dict))
            first += PAGE_SIZE
        return total, rows

    def fetch_list_rows(self) -> tuple[int, dict[str, dict]]:
        referer = BASE + SEARCH_PAGE
        rows: dict[str, dict] = {}
        total = 0
        page = 0
        for _ in range(MAX_PAGES):
            fragment = self.post_form('/UserPortal/adv/resources/AdvEsSearchResourcesList.do', {
                'rsrcClsCd': CLS_CD, 'curr_page_no': page, 'rows_per_page': PAGE_SIZE, 'searchRsrcNm': '',
            }, referer)
            page_total, chunk = parse_list_html(fragment)
            if page == 0:
                total = page_total
                if total <= 0:
                    raise ValueError('물품 검색 목록 전체 건수가 0입니다')
            elif page_total != total:
                raise ValueError(f'물품 검색 목록 전체 건수가 페이지마다 다릅니다({total} / {page_total})')
            before = len(rows)
            rows.update(chunk)
            if len(rows) == before and page > 0:
                break
            page += 1
            if page * PAGE_SIZE >= total:
                break
        return total, rows


def atomic_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(path)


def load_old(path: Path):
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding='utf-8'))


def sync(client: EshareClient, out: Path | None = None) -> dict:
    target = out or OUT
    old = load_old(target)
    if old is not None and not isinstance(old, list):
        raise ValueError('기존 rental-items.json 형식이 평면 배열이 아닙니다')
    client.warm_up()
    orgs = client.fetch_orgs()
    source_total, map_rows = client.fetch_map_rows()
    list_total, list_rows = client.fetch_list_rows()
    rows = build_rows(map_rows, list_rows, orgs)
    matched = sum(1 for row in rows
                  if row['url'].split('rsrc_no=')[-1] in list_rows and list_rows[row['url'].split('rsrc_no=')[-1]].get('method'))
    validate_rows(rows, old, source_total, list_total, matched)
    changed = old is None or old != rows
    if changed:
        atomic_json(target, rows)
    return {
        'name': 'rental', 'status': 'updated' if changed else 'unchanged',
        'count': len(rows), 'located': sum(1 for r in rows if r.get('lat') is not None),
        'operatorNamed': sum(1 for r in rows if r.get('operator')),
        'methodFilled': sum(1 for r in rows if r.get('method')),
        'sourceTotal': source_total, 'listTotal': list_total, 'listMatched': matched,
        'previous': len(old) if isinstance(old, list) else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', help='출력 경로(기본: dist/rental-items.json)')
    parser.add_argument('--pause', type=float, default=PAUSE, help='요청 간격(초)')
    args = parser.parse_args()
    try:
        result = sync(EshareClient(pause=max(0.5, args.pause)), Path(args.out) if args.out else None)
    except Exception as exc:  # fail-closed: 기존 파일 유지
        print(f'rental 갱신 실패(기존 파일 유지): {exc}', file=sys.stderr)
        print(json.dumps({'results': [{'name': 'rental', 'status': 'failed', 'error': str(exc)[:300]}]},
                         ensure_ascii=False))
        return 1
    print(json.dumps({'results': [result]}, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
