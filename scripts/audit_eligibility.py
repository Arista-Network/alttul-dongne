"""Audit every stored shop against each configured benefit; never infer membership from area."""
import hashlib
import io
import json
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

from openpyxl import load_workbook
from sync_data import atomic_json

ROOT = Path(__file__).resolve().parents[1]


def name_key(text):
    return re.sub(r'[^0-9a-z가-힣]', '', unicodedata.normalize('NFKC', text or '').lower())


def address_key(text):
    text = unicodedata.normalize('NFKC', text or '').strip()
    text = re.sub(r'^경기\s+', '경기도 ', text)
    text = re.sub(r'\s+', ' ', text)
    # Road/building number only; shop name must independently match and be unique.
    text = text.split('(')[0].split(',')[0]
    match = re.search(r'^(.+(?:대로|로|길)\s*(?:지하\s*)?\d+(?:-\d+)?)', text)
    if not match:
        # For lot addresses preserve the lot number; do not fuzzy-match a road address.
        match = re.search(r'^(.+?(?:동|리)\s+\d+(?:-\d+)?)(?:번지)?', text)
    return re.sub(r'\s+', '', match.group(1)) if match else None


def read_members(raw, kind):
    wb = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
    members = []
    try:
        for row in wb.active.iter_rows(values_only=True):
            serial = str(row[0] or '').strip()
            if not serial.isdigit():
                continue
            if kind == 'uijeongbu':
                name, flag, address = row[2], str(row[3]).strip().upper(), row[4]
                if flag not in ('Y', 'N'):
                    raise ValueError('의정부 가맹 여부 컬럼 변경')
                included = flag == 'Y'
            elif kind == 'anyang':
                name, address, included = row[1], row[2], True
            else:
                raise ValueError('지원하지 않는 명단')
            if not isinstance(name, str) or not isinstance(address, str):
                raise ValueError('가맹점 필수 정보 누락')
            members.append({'name': name.strip(), 'address': address.strip(), 'included': included})
    finally:
        wb.close()
    if len(members) < 20:
        raise ValueError('명단 건수 비정상')
    return members


def match_members(shops, members):
    index = defaultdict(list)
    shopindex = Counter((name_key(s['name']), address_key(s['address'])) for s in shops)
    for row in members:
        addr = address_key(row['address'])
        if addr:
            index[(name_key(row['name']), addr)].append(row)
    matches = {}
    for shop in shops:
        key = (name_key(shop['name']), address_key(shop['address']))
        rows = index.get(key, [])
        if key[1] and len(rows) == 1 and shopindex[key] == 1:
            matches[shop['id']] = {'state': 'listed' if rows[0]['included'] else 'excluded', 'officialName': rows[0]['name'], 'officialAddress': rows[0]['address']}
    return matches


def in_scope(shop, benefit):
    return (not benefit['regions'] or shop['region'] in benefit['regions']) and (not benefit['districts'] or any(shop['district'] == d or shop['district'].startswith(d + ' ') for d in benefit['districts']))


def download_binary(url):
    # The same trusted HTTPS-only curl path as the notice monitor, with UTF-8 decoding bypassed.
    import shutil
    import subprocess
    host = urllib.parse.urlparse(url).hostname or ''
    if not url.startswith('https://') or not host.endswith('.go.kr'):
        raise ValueError('공식 HTTPS 첨부만 허용')
    cmd = shutil.which('curl.exe') or shutil.which('curl')
    if not cmd:
        with urllib.request.urlopen(url, timeout=35) as r:
            raw = r.read(5_000_001)
    else:
        result = subprocess.run([cmd, '--fail', '--silent', '--show-error', '--location', '--max-time', '35', '--max-filesize', '5000000', '--proto', '=https', '--proto-redir', '=https', url], capture_output=True, timeout=40)
        if result.returncode:
            raise ValueError('공식 첨부 요청 실패')
        raw = result.stdout
    if len(raw) > 5_000_000:
        raise ValueError('첨부 크기 초과')
    return raw


def audit(shops, benefits, lists, downloader=download_binary):
    checked_at = datetime.now(timezone.utc).isoformat(timespec='seconds')
    sources, relations, reports = [], {}, []
    for entry in lists:
        result = {k: entry[k] for k in ('id', 'url', 'referenceDate', 'benefitIds')}
        result['checkedAt'] = checked_at
        try:
            raw = downloader(entry['url'])
            sha = hashlib.sha256(raw).hexdigest()
            if sha != entry['reviewedSha256']:
                raise ValueError('첨부 변경 감지: 명단 구조·대상 재검토 필요')
            members = read_members(raw, entry['kind'])
            matches = match_members(shops, members)
            result.update(state='ok', sha256=sha, officialRows=len(members), officialIncluded=sum(m['included'] for m in members), officialExcluded=sum(not m['included'] for m in members))
            for bid in entry['benefitIds']:
                relations[bid] = {sid: {**value, 'listId': entry['id']} for sid, value in matches.items()}
        except Exception as exc:
            result.update(state='error', error=str(exc))
        sources.append(result)
    for benefit in benefits:
        counts = Counter()
        for shop in shops:
            if not in_scope(shop, benefit):
                counts['outsideScope'] += 1
            else:
                relation = relations.get(benefit['id'], {}).get(shop['id'])
                counts[relation['state'] if relation else 'unverified'] += 1
        reports.append({'benefitId': benefit['id'], 'title': benefit['title'], 'totalChecked': len(shops), **{k: counts[k] for k in ('listed', 'excluded', 'unverified', 'outsideScope')}})
    # Every official row is also classified, even if the app has no matching shop.
    return {'meta': {'checkedAt': checked_at, 'shopCount': len(shops), 'benefitCount': len(benefits), 'method': 'normalized-name-and-road-building-address-unique', 'meaning': '공식 명단 기준 포함/제외. 현재 가맹·개인 실적·예산 잔액·지급 보장 아님'}, 'sources': sources, 'relations': relations, 'summary': reports}


def main():
    shops = json.loads((ROOT / 'dist/data/shops.json').read_text(encoding='utf-8'))
    benefits = json.loads((ROOT / 'dist/data/benefits.json').read_text(encoding='utf-8'))
    config = json.loads((ROOT / 'config/merchant-lists.json').read_text(encoding='utf-8'))
    result = audit(shops['shops'], benefits['benefits'], config['lists'])
    result['meta']['shopsSha256'] = shops['meta']['sourceSha256']
    result['meta']['benefitTerms'] = {b['id']: b['termsFingerprint'] for b in benefits['benefits']}
    atomic_json(ROOT / 'dist/data/eligibility.json', result)
    atomic_json(ROOT / 'reports/eligibility-audit.json', {k: v for k, v in result.items() if k != 'relations'})
    print(json.dumps(result['summary'], ensure_ascii=False))
    return int(any(s['state'] != 'ok' for s in result['sources']))


if __name__ == '__main__':
    sys.exit(main())
