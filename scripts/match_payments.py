"""Join payment lists using independent identity evidence; keep unresolved candidates for review."""
import csv
import hashlib
import io
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

from audit_eligibility import name_key, address_key
from sync_data import atomic_json
from sync_payments import download_public_csv, REGION_ALIASES

ROOT = Path(__file__).resolve().parents[1]


def csv_rows(raw, required):
    for encoding in ('utf-8-sig', 'cp949'):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError: continue
    else: raise ValueError('Unsupported encoding')
    reader = csv.DictReader(io.StringIO(text))
    if not set(required).issubset(reader.fieldnames or []): raise ValueError('Required columns changed')
    return list(reader)


def road_key(address):
    province, sep, rest = address.strip().partition(' ')
    if sep:
        address = REGION_ALIASES.get(province, province) + ' ' + rest
    for old, new in [('강원도 ', '강원특별자치도 '), ('강원 ', '강원특별자치도 '), ('경북 ', '경상북도 '), ('전북 ', '전북특별자치도 '), ('전라북도 ', '전북특별자치도 ')]:
        if address.startswith(old): address = new + address[len(old):]
    return address_key(address)


def category_group(text):
    t = name_key(text)
    groups = [('hair', ['미용', '헤어', '이용업', '이발']), ('laundry', ['세탁', '클리닝']), ('bath', ['목욕', '사우나']), ('lodging', ['숙박', '여관', '호텔']), ('food', ['음식', '식당', '한식', '중식', '일식', '양식', '분식', '요식', '칼국수', '국수', '덮밥', '백반', '치킨', '갈비', '추어탕', '김밥', '김치찌개', '커피', '카페', '음료', '다방', '제과', '빵', '냉면', '설렁탕', '곰탕', '해장국', '돈까스', '돈가스', '짜장', '자장', '짬뽕'])]
    return next((group for group, words in groups if any(word in t for word in words)), None)


def district_matches(a, b):
    return bool(a and b and (a == b or a.startswith(b + ' ') or b.startswith(a + ' ')))


def scoped_address(address, config):
    address = address.strip()
    district = config.get('district')
    if district and address.startswith(district + ' '):
        return config['region'] + ' ' + address
    return address


def market_aliases(name):
    aliases = {name_key(name)}
    if '(' in name:
        aliases.add(name_key(name.split('(')[0]))
        for part in re.findall(r'\(([^)]+)\)', name):
            aliases.add(name_key(re.sub(r'^구\s*', '', part)))
    return {a for a in aliases if len(a) >= 3 and any(word in a for word in ['시장', '상가', '상점가'])}


def market_index(rows):
    index = defaultdict(list)
    for row in rows:
        for alias in market_aliases(row['시장명']):
            region = REGION_ALIASES.get(row['시도'], row['시도'])
            value = {'district': row['시군구'].strip(), 'address': row['도로명주소'].strip() or row['지번주소'].strip()}
            if value not in index[(region, alias)]: index[(region, alias)].append(value)
    return index


def explicit_market(shop, aliases):
    text = shop['address']
    # "20m from the market" is not evidence that the shop belongs to the market.
    if re.search(r'맞은편|인근|주변|근처|에서\s*\d+\s*m|시장\s*[앞옆밖]', text): return False
    return any(alias in name_key(text) for alias in aliases)


def match_onnuri(shops, entries, markets, historic_addresses=()):
    index = defaultdict(list)
    for row in entries: index[(name_key(row[0]), row[2])].append(row)
    mi = market_index(markets)
    previous_addresses = defaultdict(set)
    for row in historic_addresses:
        address = road_key(row['주소'])
        market = name_key(row['시장명'])
        name = name_key(row['점포명'])
        if address and market and name:
            previous_addresses[(name, market)].add(address)
    decisions = {}
    for shop in shops:
        candidates = []
        for row in index.get((name_key(shop['name']), shop['region']), []):
            aliases = market_aliases(row[1])
            locations = { (loc['district'], loc['address']) for alias in aliases for loc in mi.get((row[2], alias), []) }
            districts = {d for d, _ in locations}
            city_match = len(districts) == 1 and any(district_matches(shop['district'], d) for d in districts)
            city_conflict = bool(districts) and not any(district_matches(shop['district'], d) for d in districts)
            inside = explicit_market(shop, aliases)
            same_building = any(road_key(a) and road_key(a) == road_key(shop['address']) for _, a in locations)
            shop_address = road_key(shop['address'])
            historical_address = bool(shop_address and previous_addresses.get((name_key(row[0]), name_key(row[1]))) == {shop_address})
            category_match = category_group(shop['category']) is not None and category_group(shop['category']) == category_group(row[3])
            evidence = ['name', 'region'] + (['market_district'] if city_match else []) + (['market_in_shop_address'] if inside else []) + (['market_building'] if same_building else []) + (['category'] if category_match else [])
            if historical_address:
                evidence.append('historical_shop_address')
            candidates.append({'name': row[0], 'market': row[1], 'region': row[2], 'item': row[3], 'paper': bool(row[4]), 'digital': bool(row[5]), 'evidence': evidence, 'districtConflict': city_conflict, 'priority': len(evidence), 'recordKey': hashlib.sha256(json.dumps(row, ensure_ascii=False).encode()).hexdigest()[:20]})
        candidates.sort(key=lambda c: (c['districtConflict'], -c['priority'], c['market']))
        strong = [c for c in candidates if not c['districtConflict'] and 'category' in c['evidence'] and any(k in c['evidence'] for k in ['market_in_shop_address', 'market_building', 'historical_shop_address'])]
        # Multiple plausible same-name entries cannot be silently discarded.
        state = 'matched' if len(strong) == 1 and len([c for c in candidates if not c['districtConflict']]) == 1 else 'review' if candidates else 'not_found'
        selected = strong[0] if state == 'matched' else None
        decisions[shop['id']] = {'state': state, 'candidateCount': len(candidates), 'candidates': candidates[:5], **({'match': selected} if selected else {})}
    used = Counter(d['match']['recordKey'] for d in decisions.values() if d['state'] == 'matched')
    for decision in decisions.values():
        if decision['state'] == 'matched' and used[decision['match']['recordKey']] > 1:
            decision['state'] = 'review'; decision.pop('match'); decision['reason'] = 'one_merchant_multiple_shops'
    return decisions


def regional_rows(raw, kind, config=None):
    if kind == 'columns':
        columns = config['columns']
        data = csv_rows(raw, columns.values())
        return [
            {'name': row[columns['name']].strip(), 'address': scoped_address(row[columns['address']], config),
             'region': config['region'], 'district': config.get('district', ''),
             'category': row[columns['category']].strip() if 'category' in columns else '',
             'forms': config.get('forms', [])}
            for row in data if (row[columns['name']] or '').strip() and (row[columns['address']] or '').strip()
        ]
    if kind == 'gangwon':
        data = csv_rows(raw, ['유형', '도', '시군', '업체명', '업종', '소재지주소'])
        rows = []
        for row in data:
            if row['유형'] not in ('모바일형', '종이형'): raise ValueError('Unknown voucher type')
            rows.append({'name': row['업체명'].strip(), 'region': row['도'].strip(), 'district': row['시군'].strip(), 'category': row['업종'].strip(), 'address': row['소재지주소'].strip(), 'forms': [row['유형']]})
        return rows
    if kind == 'gimcheon':
        data = csv_rows(raw, ['시도명', '시군구명', '가맹점명', '업종', '소재지 주소'])
        return [{'name': r['가맹점명'].strip(), 'region': r['시도명'].strip(), 'district': r['시군구명'].strip(), 'category': r['업종'].strip(), 'address': r['소재지 주소'].strip(), 'forms': []} for r in data]
    raise ValueError('Unknown source adapter')


def match_regional(shops, rows):
    merged = {}
    for row in rows:
        if not row['name'] or not row['address']: raise ValueError('Missing merchant identity')
        k = (name_key(row['name']), name_key(row['address']))
        if k not in merged: merged[k] = {**row, 'forms': list(row['forms'])}
        else: merged[k]['forms'] = sorted(set(merged[k]['forms'] + row['forms']))
    index = defaultdict(list)
    for row in merged.values(): index[(name_key(row['name']), row['region'])].append(row)
    shop_counts = Counter((name_key(s['name']), road_key(s['address'])) for s in shops)
    results = {}
    for s in shops:
        candidates = index.get((name_key(s['name']), s['region']), [])
        shop_address = road_key(s['address'])
        exact = [r for r in candidates if shop_address and road_key(r['address']) == shop_address and (not r['district'] or district_matches(s['district'], r['district']))]
        matched = len(exact) == 1 and shop_counts[(name_key(s['name']), road_key(s['address']))] == 1
        if candidates:
            results[s['id']] = {'state': 'matched' if matched else 'review', 'candidateCount': len(candidates), 'candidates': candidates[:5], **({'match': exact[0]} if matched else {})}
    return results


def collect(dataset, kind, minimum, config=None):
    cache = ROOT / '.cache' / ('merchants-' + dataset + '.json')
    previous = json.loads(cache.read_text(encoding='utf-8')) if cache.exists() else {}
    at = datetime.now(timezone.utc).isoformat(timespec='seconds')
    source = {'id': dataset, 'url': f'https://www.data.go.kr/data/{dataset}/fileData.do', 'checkedAt': at}
    try:
        raw, reference = download_public_csv(dataset)
        if kind == 'markets':
            rows = csv_rows(raw, ['시장명', '시도', '시군구', '도로명주소', '지번주소'])
        elif kind == 'historical-onnuri':
            rows = csv_rows(raw, ['시장명', '점포명', '주소'])
        else:
            rows = regional_rows(raw, kind, config)
        if len(rows) < minimum or len(rows) < len(previous.get('rows', [])) * .8: raise ValueError('Record count decrease')
        if reference < previous.get('source', {}).get('referenceDate', ''): raise ValueError('Reference date regressed')
        source.update(state='ok', referenceDate=reference, lastSuccessAt=at, sourceSha256=hashlib.sha256(raw).hexdigest(), rows=len(rows))
        atomic_json(cache, {'source': source, 'rows': rows})
        return source, rows
    except Exception as exc:
        source.update(state='error', error=str(exc), referenceDate=previous.get('source', {}).get('referenceDate'))
        return source, []


def main():
    shops = json.loads((ROOT / 'dist/data/shops.json').read_text(encoding='utf-8'))
    onnuri = json.loads((ROOT / 'dist/data/onnuri.json').read_text(encoding='utf-8'))
    currencies = json.loads((ROOT / 'dist/data/currencies.json').read_text(encoding='utf-8'))
    config = json.loads((ROOT / 'config/payment-merchant-sources.json').read_text(encoding='utf-8'))
    market_source, markets = collect('15052837', 'markets', 500)
    historical_sources = [collect(dataset, 'historical-onnuri', 50000) for dataset in ('15091259', '15091227')]
    # Older files corroborate store identity. Payment types come from the latest merchant list.
    historical_addresses = (row for _, rows in historical_sources for row in rows)
    onnuri_decisions = match_onnuri(shops['shops'], onnuri['entries'], markets, historical_addresses)
    source_by_payment = {'onnuri': {'id': 'onnuri', 'url': onnuri['meta']['sourceUrl'], **onnuri['meta'], 'marketSourceState': market_source['state'], 'historicalAddressSources': [source for source, _ in historical_sources]}}
    relations = {'onnuri': onnuri_decisions}
    for c in config['files']:
        source, rows = collect(c['dataset'], c['kind'], c['minimum'], c)
        source_by_payment[c['paymentId']] = source
        scope = [s for s in shops['shops'] if s['region'] == c['region'] and (not c.get('district') or district_matches(s['district'], c['district']))]
        matched = match_regional(scope, rows)
        relations[c['paymentId']] = {s['id']: matched.get(s['id'], {'state': 'not_found' if source['state'] == 'ok' else 'unavailable', 'candidateCount': 0, 'candidates': []}) for s in scope}
    summary = []
    for pid, decisions in relations.items():
        counts = Counter(d['state'] for d in decisions.values())
        summary.append({'paymentId': pid, 'checkedShops': len(decisions), **dict(counts)})
    catalog = [{**c, 'merchantData': source_by_payment.get(c['id'], {'state': 'not_connected'}), 'matching': next((s for s in summary if s['paymentId'] == c['id']), None)} for c in currencies['entries']]
    at = datetime.now(timezone.utc).isoformat(timespec='seconds')
    meta = {'checkedAt': at, 'shopsSha256': shops['meta']['sourceSha256'], 'onnuriSha256': onnuri['meta']['sourceSha256'], 'ruleVersion': 2}
    public_relations = {
        pid: {sid: {'state': d['state'], **({'match': {
            key: value for key, value in d['match'].items() if key in ('paper', 'digital', 'forms')
        }} if d['state'] == 'matched' else {})} for sid, d in decisions.items()}
        for pid, decisions in relations.items()
    }
    atomic_json(ROOT / 'dist/data/payment-matches.json', {'meta': meta, 'sources': source_by_payment, 'marketSource': market_source, 'relations': public_relations, 'summary': summary})
    coverage = Counter(entry['merchantData']['state'] for entry in catalog)
    atomic_json(ROOT / 'dist/data/payment-coverage.json', {
        'meta': {'checkedAt': at, 'totalCurrencies': len(catalog), 'sourceStates': dict(coverage)},
        'entries': catalog,
        'additionalSources': config['additionalSources'],
    })
    shops_by_id = {shop['id']: shop for shop in shops['shops']}
    review = [{'paymentId': pid, 'shopId': sid, 'shop': shops_by_id[sid], **d} for pid, decisions in relations.items() for sid, d in decisions.items() if d['state'] == 'review']
    atomic_json(ROOT / 'reports/payment-matching-review.json', {'meta': meta, 'summary': summary, 'queue': review, 'notFound': {pid: [sid for sid, d in decisions.items() if d['state'] == 'not_found'] for pid, decisions in relations.items()}})
    print(json.dumps(summary, ensure_ascii=False))
    sources = [market_source, *source_by_payment.values(), *(source for source, _ in historical_sources)]
    return int(any(source['state'] == 'error' for source in sources))


if __name__ == '__main__': sys.exit(main())
