#!/usr/bin/env python3
"""공공모아 — 소량 디렉토리(에너지바우처 가맹점) 주소 사전 지오코딩.

대상: dist/energy-directory.json (475곳) + dist/api/energy-directory (같은 행의 정적 폴백 사본)
  - rows 중 lat/lng 가 없는 곳만 OpenStreetMap Nominatim 검색으로 좌표를 채운다.
  - Nominatim 사용 규칙(https://operations.osmfoundation.org/policies/nominatim/)
    · 요청 사이 1초 이상 간격, 식별 가능한 User-Agent, 결과를 캐시해 다시 묻지 않는다.
  - 캐시: scripts/.geocode-cache.json (주소 → [lat, lng] 또는 null)
  - 결과가 대한민국 범위 밖이거나 주소의 시·도와 다른 시·도로 나오면 채택하지 않는다.
  - 네트워크 오류(429·5xx·timeout)는 캐시에 실패를 남기지 않고 건너뛴 뒤 다음 실행에서 다시 시도한다.

사용:
  python3 scripts/geocode_directories.py            # 전체(이미 좌표가 있는 행은 건너뜀)
  python3 scripts/geocode_directories.py --limit 200 --sleep 1.1
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
TARGETS = [DIST / 'energy-directory.json', DIST / 'api' / 'energy-directory']
CENTROIDS = DIST / 'place-centroids.json'
CACHE_PATH = Path(__file__).resolve().parent / '.geocode-cache.json'
UA = 'gonggongmoa-directory-geocoder/1.0 (static public directory; OpenStreetMap Nominatim)'
ENDPOINT = 'https://nominatim.openstreetmap.org/search'

PROVINCE_SHORT = {
    '서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구', '인천광역시': '인천',
    '광주광역시': '광주', '대전광역시': '대전', '울산광역시': '울산', '세종특별자치시': '세종',
    '경기도': '경기', '강원특별자치도': '강원', '강원도': '강원', '충청북도': '충북',
    '충청남도': '충남', '전북특별자치도': '전북', '전라북도': '전북', '전라남도': '전남',
    '경상북도': '경북', '경상남도': '경남', '제주특별자치도': '제주',
    '전남광주통합특별시': '전남광주통합특별시',
}


def province_aliases(address: str) -> set[str]:
    head = (address or '').strip().split(' ')[0]
    short = PROVINCE_SHORT.get(head, head)
    if short == '전남광주통합특별시':
        return {'전남광주통합특별시', '광주', '전남'}
    return {short}


def clean_address(address: str) -> str:
    text = re.sub(r'\([^()]*\)', ' ', str(address or ''))
    text = text.replace(',', ' ')
    tokens = [token for token in re.split(r'\s+', text.strip()) if token]
    # 상가·건물의 층·호수는 Nominatim 검색을 방해한다 (예: 2층 202호).
    tokens = [token for token in tokens if not re.fullmatch(r'(?:지하\s*)?\d+층|\d+호|\d+동', token)]
    tokens = [re.sub(r'번지$', '', token) for token in tokens if token != '번지']
    # 원본 주소에 드물게 시·군·구 이름이 두 번 겹쳐 들어 있다(예: 상록구 상록구).
    deduped: list[str] = []
    for token in tokens:
        if deduped and deduped[-1] == token:
            continue
        deduped.append(token)
    return ' '.join(deduped).strip()


def search_candidates(address: str) -> list[str]:
    base = clean_address(address)
    out = [base]
    tokens = base.split(' ')
    if len(tokens) >= 4:
        out.append(' '.join(tokens[:-1]))
    if tokens and tokens[0] in PROVINCE_SHORT:
        rest = tokens[1:]
        if len(rest) >= 2:
            out.append(' '.join(rest))
            # 지번 주소가 도로명보다 먼저 나오면 읍·면 단계를 빼고 찾아본다.
            if len(rest) >= 3 and rest[1].endswith(('읍', '면')):
                out.append(' '.join([rest[0]] + rest[2:]))
    seen = set()
    return [item for item in out if item and not (item in seen or seen.add(item))]


def load_json(path: Path):
    return json.loads(path.read_text(encoding='utf-8'))


def save_json(path: Path, value) -> None:
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(path)


def load_centroids() -> list[tuple[str, str, float, float]]:
    data = load_json(CENTROIDS)
    return [(str(p[0]), str(p[1]), float(p[2]), float(p[3])) for p in data.get('points', [])]


def nearest_province(lat: float, lng: float, centroids) -> str:
    best, best_d = '', float('inf')
    cos_lat = math.cos(math.radians(lat))
    for province, _district, clat, clng in centroids:
        d = ((lat - clat) ** 2 + ((lng - clng) * cos_lat) ** 2)
        if d < best_d:
            best, best_d = province, d
    return best


def nominatim(query: str, timeout: float = 20.0):
    params = urllib.parse.urlencode({
        'q': query, 'format': 'jsonv2', 'limit': 1, 'countrycodes': 'kr', 'accept-language': 'ko',
    })
    request = urllib.request.Request(ENDPOINT + '?' + params, headers={'User-Agent': UA, 'Accept': 'application/json'})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        if response.status != 200:
            raise OSError(f'HTTP {response.status}')
        payload = json.loads(response.read().decode('utf-8'))
    if not isinstance(payload, list) or not payload:
        return None
    try:
        lat, lng = float(payload[0]['lat']), float(payload[0]['lon'])
    except (KeyError, TypeError, ValueError):
        return None
    if not (32.5 <= lat <= 39.5 and 124.0 <= lng <= 132.5):
        return None
    return round(lat, 6), round(lng, 6)


def geocode(address: str, centroids, sleep: float):
    """반환: (좌표 or None, 캐시 가능 여부). 네트워크 오류는 (None, False)."""
    candidates = search_candidates(address)
    for index, query in enumerate(candidates):
        if index:
            time.sleep(sleep)
        try:
            found = nominatim(query)
        except Exception as error:  # noqa: BLE001 - 네트워크 오류는 다음 실행에서 재시도
            print(f'  network error: {error} ({query})', file=sys.stderr)
            return None, False
        if not found:
            continue
        lat, lng = found
        expected = province_aliases(address)
        actual = nearest_province(lat, lng, centroids)
        if actual not in expected:
            print(f'  province mismatch: {actual} != {sorted(expected)} ({address})')
            continue
        return found, True
    return None, True


def flush_targets(targets, rows) -> None:
    for path in targets:
        payload = load_json(path)
        payload['rows'] = rows
        save_json(path, payload)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--limit', type=int, default=0, help='이번 실행에서 새로 조회할 최대 건수(0=제한 없음)')
    parser.add_argument('--sleep', type=float, default=1.1, help='요청 간 최소 간격(초)')
    parser.add_argument('--target', action='append', help='대상 JSON 경로(기본: 에너지 가맹점 두 파일)')
    parser.add_argument('--retry-failed', action='store_true', help='캐시에 실패(null)로 기록된 주소도 다시 조회한다')
    args = parser.parse_args()

    targets = [Path(t) for t in args.target] if args.target else TARGETS
    data = load_json(targets[0])
    rows = data.get('rows', [])
    cache = {}
    if CACHE_PATH.exists():
        try:
            cache = json.loads(CACHE_PATH.read_text(encoding='utf-8'))
        except Exception:  # noqa: BLE001
            cache = {}
    centroids = load_centroids()
    if args.retry_failed:
        cache = {key: value for key, value in cache.items() if value}

    looked_up = 0
    cached_hits = 0
    filled = 0
    failed = 0
    pending_network_error = 0
    for row in rows:
        if row.get('lat') is not None and row.get('lng') is not None:
            continue
        address = str(row.get('address') or '').strip()
        if not address:
            continue
        if address in cache:
            cached_hits += 1
            point = cache[address]
        else:
            if args.limit and looked_up >= args.limit:
                continue
            if looked_up:
                time.sleep(args.sleep)
            point, cacheable = geocode(address, centroids, args.sleep)
            looked_up += 1
            if cacheable:
                cache[address] = list(point) if point else None
                CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
            else:
                pending_network_error += 1
                continue
            if looked_up % 20 == 0:
                # 시간이 오래 걸려 중간에 끊겨도 지금까지 찾은 좌표를 파일에 남긴다.
                for item in rows:
                    addr = str(item.get('address') or '').strip()
                    if item.get('lat') is None and cache.get(addr):
                        item['lat'], item['lng'] = round(float(cache[addr][0]), 6), round(float(cache[addr][1]), 6)
                flush_targets(targets, rows)
        if point:
            row['lat'], row['lng'] = round(float(point[0]), 6), round(float(point[1]), 6)
            filled += 1
        else:
            failed += 1
            print(f'  not found: {address}')

    # 모든 대상 파일에 같은 rows 를 반영한다(사본은 메타 키를 유지).
    flush_targets(targets, rows)

    total = len(rows)
    located = sum(1 for row in rows if row.get('lat') is not None and row.get('lng') is not None)
    print(json.dumps({
        'total': total, 'located': located, 'newlyFilled': filled, 'cachedHits': cached_hits,
        'newLookups': looked_up, 'notFound': failed, 'networkErrors': pending_network_error,
        'cacheSize': len(cache),
    }, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
