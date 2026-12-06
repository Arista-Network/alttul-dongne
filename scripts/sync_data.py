"""Fetch the published official CSV. Fail closed, retaining the last good dataset."""
import argparse
import csv
import hashlib
import io
import json
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'dist' / 'data'
SOURCE = 'https://www.data.go.kr/data/3045247/fileData.do'
BASE = 'https://www.data.go.kr'
FIELDS = ['시도', '시군', '업종', '업소명', '주소'] + [s + str(i) for i in range(1, 5) for s in ('메뉴', '가격')]


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def request(url, data=None):
    req = urllib.request.Request(url, data=data, headers={'User-Agent': 'GoodpricePocket/0.1 (official public CSV reader)'})
    with urllib.request.urlopen(req, timeout=60) as response:
        content = response.read(20_000_001)
        if len(content) > 20_000_000:
            raise ValueError('다운로드 크기 제한 초과')
        return content


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temp.replace(path)


def parse_price(value):
    value = value.strip()
    if re.fullmatch(r'(?:\d+|\d{1,3}(?:,\d{3})+)\s*원?', value):
        price = int(re.sub(r'[^0-9]', '', value))
        return price if price > 0 else None
    return None


def normalize(raw):
    text = None
    for encoding in ('utf-8-sig', 'cp949'):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            pass
    if text is None:
        raise ValueError('지원하지 않는 CSV 인코딩')
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or not set(FIELDS).issubset(reader.fieldnames):
        raise ValueError('CSV 필수 컬럼 변경: 자동 게시 중단')
    records, rejects, seen, identities = [], [], set(), set()
    duplicates, unknown_prices, no_menus = 0, 0, 0
    total = 0
    for line, row in enumerate(reader, 2):
        total += 1
        if None in row or any(row.get(key) is None for key in FIELDS):
            rejects.append({'line': line, 'reason': 'CSV 열 개수 불일치'})
            continue
        row = {key: value.strip() for key, value in row.items()}
        if any(not row[key] for key in ('시도', '업소명', '주소', '업종')):
            rejects.append({'line': line, 'reason': '필수 정보 누락'})
            continue
        signature = json.dumps(row, ensure_ascii=False, sort_keys=True)
        if signature in seen:
            duplicates += 1
            continue
        seen.add(signature)
        menus = []
        for i in range(1, 5):
            name, price_text = row[f'메뉴{i}'], row[f'가격{i}']
            if not name and not price_text:
                continue
            price = parse_price(price_text)
            if price is None:
                unknown_prices += 1
            menus.append({'name': name or '품목명 미기재', 'price': price, 'rawPrice': price_text})
        if not menus:
            no_menus += 1
        identity = '\x1f'.join(row[k] for k in ('시도', '시군', '업종', '업소명', '주소'))
        if identity in identities:
            rejects.append({'line': line, 'reason': '같은 업소의 서로 다른 기록: 수동 확인 필요'})
            continue
        identities.add(identity)
        # Prices may change without losing favorites; changed addresses are new identities.
        record_id = hashlib.sha256(identity.encode()).hexdigest()[:20]
        records.append({'id': record_id, 'region': row['시도'], 'district': row['시군'], 'category': row['업종'], 'name': row['업소명'], 'address': row['주소'], 'menus': menus})
    records.sort(key=lambda r: (r['region'], r['district'], r['name'], r['id']))
    audit = {'sourceRows': total, 'publishedRows': len(records), 'exactDuplicates': duplicates, 'rejectedRows': len(rejects), 'unparsedPrices': unknown_prices, 'withoutMenus': no_menus, 'regions': len({r['region'] for r in records}), 'issues': rejects[:100]}
    return records, audit


def download():
    page = request(SOURCE).decode('utf-8')
    match = re.search(r"fn_fileDataDown\('3045247',\s*'([^']+)',\s*'([^']*)',\s*'([^']+)'", page)
    if not match:
        raise ValueError('공식 다운로드 버튼 형식 변경: 점검 필요')
    detail, attachment, serial = match.groups()
    params = {'publicDataPk': '3045247', 'publicDataDetailPk': detail, 'atchFileId': attachment, 'fileDetailSn': serial, 'publicDataTyCode': 'PR0051'}
    metadata = json.loads(request(BASE + '/tcs/dss/selectFileDataDownload.do', urllib.parse.urlencode(params).encode()))
    if metadata.get('status') is not True or not metadata.get('atchFileId'):
        raise ValueError('공식 다운로드 응답 실패')
    info = metadata['dataSetFileDetailInfo']
    if info.get('useScopeCode') != 'COEX07':
        raise ValueError('이용허락범위 변경 또는 확인 불가: 수동 검토 필요')
    date_text = info.get('stdrDe', '')
    try:
        reference_date = datetime.strptime(date_text, '%m/%d/%Y').date().isoformat()
    except ValueError:
        raise ValueError('원천 자료 기준일 확인 불가')
    if reference_date > datetime.now(timezone.utc).date().isoformat():
        raise ValueError('미래 기준일 자료: 수동 검토 필요')
    params = {'atchFileId': metadata['atchFileId'], 'fileDetailSn': metadata['fileDetailSn']}
    raw = request(BASE + '/cmm/cmm/fileDownload.do?' + urllib.parse.urlencode(params))
    return raw, reference_date, detail


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument('--file', type=Path, help='공식 CSV를 직접 가져올 때 사용')
    parser.add_argument('--reference-date', help='로컬 CSV의 공식 기준일 YYYY-MM-DD')
    args = parser.parse_args()
    if args.file:
        if not args.reference_date:
            parser.error('--file에는 --reference-date가 필요합니다')
        reference = datetime.strptime(args.reference_date, '%Y-%m-%d').date().isoformat()
        if reference > datetime.now(timezone.utc).date().isoformat():
            raise ValueError('미래 기준일 자료')
        raw, detail = args.file.read_bytes(), 'manual-official-csv'
    else:
        raw, reference, detail = download()
    records, audit = normalize(raw)
    if len(records) < 1000 or audit['regions'] < 10 or audit['rejectedRows']:
        raise ValueError('전국 자료 검증 실패: 건수·지역 수·필수 항목 점검 필요')
    previous = {}
    target = OUT / 'shops.json'
    if target.exists():
        previous = json.loads(target.read_text(encoding='utf-8'))
        if len(records) < len(previous['shops']) * .8:
            raise ValueError('기존 대비 20% 이상 감소: 자동 교체 중단')
        if reference < previous['meta']['referenceDate']:
            raise ValueError('이전보다 오래된 자료: 자동 교체 중단')
    digest = hashlib.sha256(raw).hexdigest()
    changed = digest != previous.get('meta', {}).get('sourceSha256') or previous.get('meta', {}).get('schemaVersion') != 1
    if changed:
        old = {s['id']: s for s in previous.get('shops', [])}
        new = {s['id']: s for s in records}
        changes = {'added': len(new.keys() - old.keys()), 'removed': len(old.keys() - new.keys()), 'updated': sum(new[k] != old[k] for k in new.keys() & old.keys()), 'initialImport': not bool(previous)}
        atomic_json(target, {'meta': {'schemaVersion': 1, 'title': '행정안전부 착한가격업소 현황', 'sourceUrl': SOURCE, 'provider': '행정안전부·지방자치단체', 'license': '이용허락범위 제한 없음', 'referenceDate': reference, 'importedAt': now(), 'sourceSha256': digest, 'detailId': detail, 'changes': changes, 'audit': audit}, 'shops': records})
    # Written after validated data; failures never overwrite the last-good shops.json.
    atomic_json(OUT / 'status.json', {'state': 'ok', 'lastAttemptAt': now(), 'lastSuccessAt': now(), 'changed': changed, 'rows': len(records), 'referenceDate': reference})
    print(json.dumps({'changed': changed, 'referenceDate': reference, **audit}, ensure_ascii=False))


if __name__ == '__main__':
    try:
        run()
    except Exception as exc:
        status = {}
        if (OUT / 'status.json').exists():
            status = json.loads((OUT / 'status.json').read_text(encoding='utf-8'))
        status.update({'state': 'error', 'lastAttemptAt': now(), 'message': str(exc)})
        atomic_json(OUT / 'status.json', status)
        print('수집 실패: ' + str(exc), file=sys.stderr)
        sys.exit(1)
