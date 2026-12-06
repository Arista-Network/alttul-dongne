"""Resume exact-name searches and publish only verified currency matches."""
import argparse
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urlencode
from urllib.request import urlopen

from match_payments import ROOT, road_key
from sync_data import atomic_json

API = 'https://apis.data.go.kr/B190001/localFranchisesV3/franchiseV3'
SOURCE = 'https://www.data.go.kr/data/15119539/openapi.do'
MAPPINGS = {
    # Gangneung Pay official merchant lookup: search.konacard.co.kr/payable-merchants/gangneung
    ('51150', 'I0000001', '카드'): ('local-8c7ab11556cb', '카드형', '강원특별자치도', '강릉시'),
    # Gangwon Province: state.gwd.go.kr/upload/board/BDSTAT01/4eae2bee-ad8f-40a2-a11e-70c751d37ac2.pdf
    ('51000', 'I0000002', '모바일'): ('local-dd8313b501c3', '모바일형', '강원특별자치도', None),
}


def service_key():
    value = os.getenv('KOMSCO_SERVICE_KEY')
    env = ROOT / '.env'
    if not value and env.is_file():
        for line in env.read_text(encoding='utf-8-sig').splitlines():
            name, _, raw = line.partition('=')
            if name.strip() == 'KOMSCO_SERVICE_KEY':
                value = raw.strip().strip('"').strip("'")
                break
    if not value:
        raise ValueError('KOMSCO_SERVICE_KEY is missing')
    return unquote(value)


def fetch_name(name, key):
    page, per_page = 1, 1000
    rows = []
    expected = None
    while True:
        query = urlencode({'serviceKey': key, 'page': page, 'perPage': per_page,
                           'returnType': 'JSON', 'cond[frcs_nm::EQ]': name})
        try:
            with urlopen(f'{API}?{query}', timeout=25) as response:
                result = json.load(response)
        except HTTPError as exc:
            return None, f'HTTP {exc.code}'
        except (OSError, URLError, ValueError) as exc:
            return None, type(exc).__name__
        data, total = result.get('data'), result.get('matchCount')
        if not isinstance(data, list) or not isinstance(total, int) or (expected is not None and expected != total):
            return None, 'Unexpected API response'
        expected = total
        rows.extend(data)
        if len(rows) == total:
            break
        if not data or len(rows) > total:
            return None, 'Incomplete API response'
        page += 1
    return rows, None


def summarize(rows, shops):
    decisions = {}
    for shop in shops:
        address = road_key(shop['address'])
        latest = {}
        unknown = set()
        for row in rows:
            if not address or row.get('frcs_nm', '').strip() != shop['name'].strip() or road_key(row.get('frcs_addr') or '') != address:
                continue
            code = (row.get('usage_rgn_cd'), row.get('pvsn_inst_cd'), row.get('frcs_stlm_info_se_nm'))
            mapping = MAPPINGS.get(code)
            if not mapping:
                unknown.add(' / '.join(str(part or '?') for part in code))
                continue
            payment, form, region, district = mapping
            if shop['region'] != region or (district and shop['district'] != district):
                continue
            date = row.get('crtr_ymd') or ''
            if len(date) != 8 or not date.isascii() or not date.isdigit():
                continue
            active = row.get('frcs_reg_se') in ('01', '02') and row.get('bzmn_stts') == '01'
            identity = (payment, form)
            previous = latest.get(identity)
            if previous is None or date > previous[0]:
                latest[identity] = (date, active)
            elif date == previous[0]:
                latest[identity] = (date, active and previous[1])
        matches = {}
        for (payment, form), (date, active) in latest.items():
            if active:
                matches[payment] = {'form': form, 'recordDate': f'{date[:4]}-{date[4:6]}-{date[6:]}'}
        decisions[shop['id']] = {'matches': matches, 'unmappedCodes': sorted(unknown)}
    return decisions


def save(data, cache, checked, shops):
    atomic_json(cache, {'shopsSha256': data['meta']['sourceSha256'], 'checked': checked})
    matches, unmapped = {}, {}
    for result in checked.values():
        for shop_id, decision in result['shops'].items():
            if decision['matches']:
                matches[shop_id] = {**decision['matches'], 'checkedAt': result['checkedAt']}
            if decision['unmappedCodes']:
                unmapped[shop_id] = decision['unmappedCodes']
    coverage = {'totalShops': len(shops), 'checkedShops': sum(len(result['shops']) for result in checked.values()),
                'matchedShops': len(matches), 'shopsWithUnmappedCodes': len(unmapped)}
    atomic_json(ROOT / 'dist/data/payment-api-matches.json', {
        'meta': {'shopsSha256': data['meta']['sourceSha256'], 'sourceUrl': SOURCE, **coverage}, 'matches': matches,
    })
    atomic_json(ROOT / 'reports/komsco-coverage.json', {
        'meta': coverage, 'unmappedCodes': unmapped,
        'uncheckedShopIds': sorted(shop['id'] for shop in shops if shop['name'].strip() not in checked),
    })
    print(json.dumps(coverage), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--limit', type=int, default=200, help='Maximum names queried in this run')
    args = parser.parse_args()
    if args.limit < 1:
        parser.error('--limit must be positive')
    key = service_key()
    data = json.loads((ROOT / 'dist/data/shops.json').read_text(encoding='utf-8'))
    shops = data['shops']
    group = {}
    for shop in shops:
        group.setdefault(shop['name'].strip(), []).append(shop)
    cache = ROOT / '.cache/komsco-lookups.json'
    previous = json.loads(cache.read_text(encoding='utf-8')) if cache.exists() else {}
    checked = previous.get('checked', {}) if previous.get('shopsSha256') == data['meta']['sourceSha256'] else {}
    cutoff = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    priority = {'강남미용실': 0}
    pending = sorted((name for name in group if checked.get(name, {}).get('checkedAt', '') < cutoff),
                     key=lambda name: (priority.get(name, 1), checked.get(name, {}).get('checkedAt', ''), group[name][0]['id']))
    errors = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for offset in range(0, min(len(pending), args.limit), 24):
            batch = pending[offset:min(offset + 24, args.limit)]
            for name, (rows, error) in zip(batch, pool.map(lambda name: fetch_name(name, key), batch)):
                if error:
                    errors[error] = errors.get(error, 0) + 1
                else:
                    checked[name] = {'checkedAt': datetime.now(timezone.utc).isoformat(), 'shops': summarize(rows, group[name])}
            save(data, cache, checked, shops)
            if any(error in errors for error in ('HTTP 429', 'HTTP 403', 'HTTP 401')) or sum(errors.values()) >= 6:
                break
    if not pending:
        save(data, cache, checked, shops)
    if errors:
        print(json.dumps(errors), file=sys.stderr)
    return int(bool(errors))


if __name__ == '__main__':
    sys.exit(main())
