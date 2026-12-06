"""Daily official currency directory and Onnuri merchant snapshot. No name-only eligibility joins."""
import csv
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
import urllib.parse
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from sync_data import atomic_json

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = 'https://www.laiis.go.kr/lips/mlo/lcl/localGiftList.do'
ONNURI = 'https://www.data.go.kr/data/3060079/fileData.do'
REGIONS = {'seoul': '서울특별시', 'busan': '부산광역시', 'daegu': '대구광역시', 'incheon': '인천광역시', 'gwangju': '전남광주통합특별시', 'daejeon': '대전광역시', 'ulsan': '울산광역시', 'sejong': '세종특별자치시', 'gyeonggi': '경기도', 'gangwon': '강원특별자치도', 'chungbuk': '충청북도', 'chungnam': '충청남도', 'jeonbuk': '전북특별자치도', 'gyeongbuk': '경상북도', 'gyeongnam': '경상남도', 'jeju': '제주특별자치도'}
REGION_ALIASES = dict(zip(['서울', '부산', '대구', '인천', '광주', '전남광주', '전남', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '경북', '경남', '제주'], ['서울특별시', '부산광역시', '대구광역시', '인천광역시', '전남광주통합특별시', '전남광주통합특별시', '전남광주통합특별시', '대전광역시', '울산광역시', '세종특별자치시', '경기도', '강원특별자치도', '충청북도', '충청남도', '전북특별자치도', '경상북도', '경상남도', '제주특별자치도']))


def request(url, form=None):
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != 'https' or parsed.hostname not in {'www.laiis.go.kr', 'www.data.go.kr'}:
        raise ValueError('Unapproved source')
    cmd = shutil.which('curl.exe') or shutil.which('curl')
    args = [cmd, '--fail', '--silent', '--show-error', '--location', '--max-time', '50', '--max-filesize', '30000000', '--proto', '=https', '--proto-redir', '=https']
    if form is not None:
        args += ['--data', urllib.parse.urlencode(form)]
    result = subprocess.run(args + [url], capture_output=True, timeout=55)
    if result.returncode or len(result.stdout) > 30_000_000:
        raise ValueError('Official download failed')
    return result.stdout


class CurrencyParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.region = None
        self.entry = None
        self.field = None
        self.rows = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'dl':
            self.region = REGIONS.get(attrs.get('class'))
        if tag == 'a' and self.region:
            self.entry = {'region': self.region, 'url': attrs.get('href', ''), 'issuer': '', 'name': '', 'forms': []}
        if self.entry and tag in ('strong', 'span', 'em'):
            self.field = {'strong': 'issuer', 'span': 'name', 'em': 'form'}[tag]

    def handle_data(self, text):
        if self.entry and self.field:
            if self.field == 'form':
                if text.strip(): self.entry['forms'].append(text.strip())
            else:
                self.entry[self.field] += text

    def handle_endtag(self, tag):
        if tag in ('strong', 'span', 'em'):
            self.field = None
        if tag == 'a' and self.entry:
            row = self.entry
            row['name'] = re.sub(r'\s+', ' ', row['name']).strip()
            row['issuer'] = row['issuer'].strip(' []\t\n\r')
            url = urllib.parse.urlparse(row['url'])
            if row['name'] and row['issuer'] and url.scheme in ('http', 'https') and url.hostname and not url.username:
                row['id'] = ('uijeongbu' if row['issuer'] == '의정부시' else 'anyang' if row['issuer'] == '안양시' else 'local-' + hashlib.sha256((row['region'] + '|' + row['issuer'] + '|' + row['name']).encode()).hexdigest()[:12])
                self.rows.append(row)
            self.entry = None
        if tag == 'dl': self.region = None


def parse_currencies(raw):
    parser = CurrencyParser()
    parser.feed(raw.decode('utf-8-sig'))
    rows = parser.rows
    if len(rows) < 100 or len({r['region'] for r in rows}) < 15 or len({r['id'] for r in rows}) != len(rows):
        raise ValueError('Currency directory schema/count changed')
    return rows


def parse_onnuri(raw):
    for encoding in ('utf-8-sig', 'cp949'):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else: raise ValueError('Unsupported merchant encoding')
    reader = csv.DictReader(io.StringIO(text))
    required = ['가맹점명', '소속 시장명(또는 상점가)', '소재지', '취급품목', '지류형 가맹 여부', '디지털형 가맹 여부']
    if not set(required).issubset(reader.fieldnames or []): raise ValueError('Merchant columns changed')
    rows, seen = [], set()
    for row in reader:
        values = [(row.get(k) or '').strip() for k in required]
        name, market, region, item, paper, digital = values
        if not name or not market or region not in REGION_ALIASES or paper not in ('Y', 'N') or digital not in ('Y', 'N'):
            raise ValueError('Invalid merchant row')
        record = (name, market, REGION_ALIASES[region], item, int(paper == 'Y'), int(digital == 'Y'))
        if record not in seen:
            rows.append(record)
            seen.add(record)
    return rows


def download_public_csv(dataset):
    page = request(f'https://www.data.go.kr/data/{dataset}/fileData.do').decode('utf-8')
    m = re.search(r"fn_fileDataDown\('" + re.escape(dataset) + r"',\s*'([^']+)',\s*'([^']*)',\s*'([^']+)'", page)
    if not m: raise ValueError('Download button changed')
    detail, attachment, serial = m.groups()
    metadata = json.loads(request('https://www.data.go.kr/tcs/dss/selectFileDataDownload.do', {'publicDataPk': dataset, 'publicDataDetailPk': detail, 'atchFileId': attachment, 'fileDetailSn': serial, 'publicDataTyCode': 'PR0051'}))
    info = metadata.get('dataSetFileDetailInfo', {})
    if metadata.get('status') is not True or not metadata.get('atchFileId') or info.get('useScopeCode') != 'COEX07':
        raise ValueError('Download/license verification failed')
    reference = datetime.strptime(info['stdrDe'], '%m/%d/%Y').date().isoformat()
    if reference > datetime.now(timezone.utc).date().isoformat(): raise ValueError('Future snapshot')
    query = urllib.parse.urlencode({'atchFileId': metadata['atchFileId'], 'fileDetailSn': metadata['fileDetailSn']})
    return request('https://www.data.go.kr/cmm/cmm/fileDownload.do?' + query), reference


def download_onnuri():
    return download_public_csv('3060079')


def store(name, producer, min_count):
    path = ROOT / 'dist/data' / (name + '.json')
    previous = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    at = datetime.now(timezone.utc).isoformat(timespec='seconds')
    try:
        rows, raw, reference, source = producer()
        if len(rows) < min_count or len(rows) < len(previous.get('entries', [])) * .8:
            raise ValueError('Unexpected record count decrease')
        if reference and reference < (previous.get('meta', {}).get('referenceDate') or ''):
            raise ValueError('Older snapshot')
        value = {'meta': {'state': 'ok', 'checkedAt': at, 'lastSuccessAt': at, 'sourceUrl': source, 'sourceSha256': hashlib.sha256(raw).hexdigest(), 'referenceDate': reference, 'count': len(rows)}, 'entries': rows}
        atomic_json(path, value)
        print(name, len(rows), 'ok')
        return True
    except Exception as exc:
        previous.setdefault('meta', {}).update(state='error', checkedAt=at, error=str(exc))
        previous.setdefault('entries', [])
        atomic_json(path, previous)
        print(name, 'failed:', str(exc))
        return False


def main():
    def currencies():
        raw = request(DIRECTORY)
        return parse_currencies(raw), raw, None, DIRECTORY
    def onnuri():
        raw, reference = download_onnuri()
        return parse_onnuri(raw), raw, reference, ONNURI
    results = [store('currencies', currencies, 100), store('onnuri', onnuri, 50000)]
    return int(not all(results))


if __name__ == '__main__':
    sys.exit(main())
