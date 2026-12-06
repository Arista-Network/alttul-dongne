"""Monitor selected official notices; content changes never auto-approve benefit terms."""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from sync_data import atomic_json

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / 'config' / 'benefit-sources.json'
TARGET = ROOT / 'dist' / 'data' / 'benefits.json'
VOID = {'br', 'hr', 'img', 'input', 'meta', 'link', 'col', 'wbr', 'source', 'area', 'embed', 'param'}


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


class ArticleParser(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.capture = set(source['captureClasses'])
        self.ignore = set(source.get('ignoreClasses', []))
        self.stack = []
        self.chunks = []
        self.attachments = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = set(attrs.get('class', '').split())
        parent = self.stack[-1] if self.stack else (False, False)
        active = parent[0] or bool(classes & self.capture)
        ignored = parent[1] or tag in ('script', 'style', 'noscript') or bool(classes & self.ignore)
        if active and not ignored:
            for key in ('href', 'onclick', 'src'):
                value = attrs.get(key, '')
                if value and re.search(r'file|download|\.pdf|\.xlsx?|\.jpg|\.png', value, re.I):
                    self.attachments.add(value)
            if tag in ('br', 'p', 'div', 'li', 'h4', 'td', 'tr'):
                self.chunks.append(' ')
        if tag not in VOID:
            self.stack.append((active, ignored))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag not in VOID and self.stack:
            self.stack.pop()

    def handle_data(self, data):
        if self.stack and self.stack[-1][0] and not self.stack[-1][1]:
            self.chunks.append(data)


def fingerprint(html, source):
    parser = ArticleParser(source)
    parser.feed(html)
    text = re.sub(r'\s+', ' ', ''.join(parser.chunks)).strip()
    text = re.sub(r'다운로드\s*:\s*\d+\s*회', '', text)
    if len(text) < 50 or any(term not in text for term in source['requiredText']):
        raise ValueError('본문 선택자 또는 필수 문구 확인 실패')
    return digest(text + '\n' + '\n'.join(sorted(parser.attachments)))


def fetch(source):
    url = source['url']
    host = urllib.parse.urlparse(url).hostname
    if not url.startswith('https://') or not (host.endswith('.go.kr')):
        raise ValueError('공식 HTTPS 출처만 허용')
    # curl uses the operating system's trust store on Windows; TLS verification stays on.
    executable = shutil.which('curl.exe') or shutil.which('curl')
    if executable:
        process = subprocess.run([executable, '--fail', '--silent', '--show-error', '--location', '--max-time', '35', '--max-filesize', '5000000', '--proto', '=https', '--proto-redir', '=https', url], capture_output=True, timeout=40)
        if process.returncode:
            raise ValueError(f'공식 원문 요청 실패 (curl {process.returncode})')
        raw = process.stdout
    else:
        with urllib.request.urlopen(url, timeout=35) as response:
            raw = response.read(5_000_001)
    if len(raw) > 5_000_000:
        raise ValueError('페이지 크기 초과')
    return raw.decode('utf-8-sig')


def validate(config):
    sources = {s['id'] for s in config['sources']}
    ids = [b['id'] for b in config['benefits']]
    if len(ids) != len(set(ids)) or len(sources) != len(config['sources']):
        raise ValueError('중복 ID')
    for benefit in config['benefits']:
        if benefit['sourceId'] not in sources:
            raise ValueError('혜택 출처 없음')
        for key in ('startDate', 'endDate'):
            if benefit.get(key):
                datetime.strptime(benefit[key], '%Y-%m-%d')
        if benefit.get('startDate') and benefit.get('endDate') and benefit['startDate'] > benefit['endDate']:
            raise ValueError('기간 역전')


class NoticeListParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.active = None
        self.chunks = []
        self.items = {}

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            match = re.fullmatch(r"goInfo\('([0-9]+)'\);?", dict(attrs).get('onclick', '').strip())
            if match:
                self.active, self.chunks = match.group(1), []

    def handle_data(self, data):
        if self.active:
            self.chunks.append(data)

    def handle_endtag(self, tag):
        if tag == 'a' and self.active:
            title = re.sub(r'\s+', ' ', ''.join(self.chunks)).strip()
            if title:
                self.items[self.active] = title
            self.active = None


def discover(config, previous, fetcher, timestamp):
    if not config.get('discovery'):
        return previous.get('discovery', {'state': 'not_configured', 'notices': []})
    source = config['discovery']
    old = previous.get('discovery', {})
    result = {**old, 'url': source['url'], 'provider': source['provider'], 'lastAttemptAt': timestamp}
    try:
        parser = NoticeListParser()
        parser.feed(fetcher(source))
        if not parser.items:
            raise ValueError('공지 목록 형식 변경 또는 목록 없음')
        notices = {n['id']: n for n in old.get('notices', [])}
        for serial, title in parser.items.items():
            ident = 'goodprice-notice-' + serial
            previous_notice = notices.get(ident)
            notices[ident] = {'id': ident, 'title': title, 'url': 'https://www.goodprice.go.kr/cmnt/boardInfo.do?bbsId=BBSCTT_00101&bbscttSn=' + serial, 'firstSeenAt': previous_notice['firstSeenAt'] if previous_notice else timestamp}
        result.update(state='ok', lastSuccessAt=timestamp, notices=sorted(notices.values(), key=lambda n: n['firstSeenAt'], reverse=True)[:100])
        result.pop('error', None)
    except Exception as exc:
        result.update(state='error', error=str(exc), notices=old.get('notices', []))
    return result


def synchronize(config, previous, fetcher=fetch, approve=None):
    validate(config)
    approve = set(approve or [])
    unknown = approve - {s['id'] for s in config['sources']}
    if unknown:
        raise ValueError('알 수 없는 승인 대상: ' + ', '.join(sorted(unknown)))
    old_sources = {s['id']: s for s in previous.get('sources', [])}
    events = list(previous.get('events', []))
    source_results = []
    timestamp = now()
    for source in config['sources']:
        old = old_sources.get(source['id'], {})
        result = {'id': source['id'], 'url': source['url'], 'provider': source['provider'], 'reviewedAt': source.get('reviewedAt'), 'lastAttemptAt': timestamp, 'lastSuccessAt': old.get('lastSuccessAt'), 'fingerprint': old.get('fingerprint'), 'reviewedFingerprint': source.get('reviewedFingerprint')}
        try:
            current = fingerprint(fetcher(source), source)
            if source['id'] in approve:
                source['reviewedFingerprint'] = current
                source['reviewedAt'] = timestamp[:10]
                result.update(reviewedFingerprint=current, reviewedAt=timestamp[:10])
            if old.get('fingerprint') and current != old['fingerprint']:
                event = {'id': digest(source['id'] + old['fingerprint'] + current + timestamp)[:24], 'sourceId': source['id'], 'type': 'source_changed', 'at': timestamp, 'label': '공식 공지의 본문·첨부 연결 변경 감지 · 조건 재검토 필요'}
                events.append(event)
            result.update(fingerprint=current, lastSuccessAt=timestamp, state='ok' if current == source.get('reviewedFingerprint') else 'review_required')
        except Exception as exc:
            result.update(state='error', error=str(exc))
        source_results.append(result)
    old_benefits = {b['id']: b for b in previous.get('benefits', [])}
    benefits = []
    for item in config['benefits']:
        item = dict(item)
        signature = digest(json.dumps(item, ensure_ascii=False, sort_keys=True))
        old = old_benefits.get(item['id'])
        item.update(termsFingerprint=signature, firstSeenAt=old.get('firstSeenAt', timestamp) if old else timestamp)
        benefits.append(item)
        if old is None or old.get('termsFingerprint') != signature:
            events.append({'id': digest(item['id'] + signature)[:24], 'benefitId': item['id'], 'sourceId': item['sourceId'], 'type': 'tracked' if old is None else 'terms_updated', 'at': timestamp, 'label': '추적 목록에 추가 · 새 행사 시작을 뜻하지 않습니다' if old is None else '검토된 혜택 안내 변경', 'changes': [] if old is None else [{'field': k, 'before': old.get(k), 'after': item.get(k)} for k in ('startDate', 'endDate', 'amountLabel', 'requirements', 'exclusions', 'stackingNote') if old.get(k) != item.get(k)]})
    unique_events = {e['id']: e for e in events}
    return {'meta': {'schemaVersion': 1, 'lastRunAt': timestamp, 'coverageNote': config['coverageNote'], 'sourceCount': len(source_results)}, 'sources': source_results, 'benefits': benefits, 'events': sorted(unique_events.values(), key=lambda e: e['at'], reverse=True)[:300], 'discovery': discover(config, previous, fetcher, timestamp)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--approve', action='append', default=[], help='원문과 정리한 조건을 검토한 뒤 해당 출처 ID의 현재 지문 승인')
    args = parser.parse_args()
    config = json.loads(CONFIG.read_text(encoding='utf-8'))
    previous = json.loads(TARGET.read_text(encoding='utf-8')) if TARGET.exists() else {}
    result = synchronize(config, previous, approve=args.approve)
    if args.approve:
        atomic_json(CONFIG, config)
    atomic_json(TARGET, result)
    summary = {s['id']: s['state'] for s in result['sources']}
    print(json.dumps(summary, ensure_ascii=False))
    return 1 if any(s['state'] != 'ok' for s in result['sources']) or result['discovery']['state'] == 'error' else 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as exc:
        print('혜택 갱신 중단: ' + str(exc), file=sys.stderr)
        sys.exit(1)
