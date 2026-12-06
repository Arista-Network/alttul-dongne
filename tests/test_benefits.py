import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from sync_benefits import fingerprint, synchronize, discover


def config():
    return {'coverageNote': '검증용', 'sources': [{'id': 'official', 'url': 'https://example.go.kr', 'provider': '테스트', 'captureClasses': ['article'], 'ignoreClasses': ['views'], 'requiredText': ['혜택'], 'reviewedAt': '2026-12-05', 'reviewedFingerprint': None}], 'benefits': [{'id': 'benefit', 'sourceId': 'official', 'startDate': '2026-12-01', 'endDate': '2026-12-31', 'amountLabel': '검증용 5%', 'requirements': ['조건 확인'], 'exclusions': [], 'stackingNote': '중복 미확인'}]}


def page(rate='5%', views='1'):
    return f'<header>외부 메뉴</header><div class="article"><h4>혜택</h4><span class="views">조회 {views}</span><p>이것은 파서 검증용 본문입니다. 실제 행사로 게시하지 않습니다. 할인율은 {rate}이며 조건 확인이 필요합니다.</p><a onclick="downloadFile(123)">첨부 안내</a></div>'


class BenefitMonitorTests(unittest.TestCase):
    def test_ignore_views_and_scripts(self):
        source = config()['sources'][0]
        self.assertEqual(fingerprint(page(views='1'), source), fingerprint(page(views='999') + '<script>changed()</script>', source))

    def test_attachment_link_changes_are_detected(self):
        source = config()['sources'][0]
        self.assertNotEqual(fingerprint(page(), source), fingerprint(page().replace('downloadFile(123)', 'downloadFile(456)'), source))

    def test_first_collection_is_not_automatic_approval(self):
        result = synchronize(config(), {}, lambda _: page())
        self.assertEqual(result['sources'][0]['state'], 'review_required')
        self.assertEqual(result['events'][0]['type'], 'tracked')

    def test_approval_then_unchanged_no_duplicate_event(self):
        cfg = config()
        first = synchronize(cfg, {}, lambda _: page(), ['official'])
        second = synchronize(cfg, first, lambda _: page())
        self.assertEqual(second['sources'][0]['state'], 'ok')
        self.assertEqual(len(second['events']), 1)

    def test_content_change_never_changes_curated_terms(self):
        cfg = config()
        first = synchronize(cfg, {}, lambda _: page(), ['official'])
        second = synchronize(cfg, first, lambda _: page(rate='3%'))
        self.assertEqual(second['sources'][0]['state'], 'review_required')
        self.assertEqual(second['benefits'][0]['amountLabel'], '검증용 5%')
        self.assertIn('source_changed', [e['type'] for e in second['events']])

    def test_failure_preserves_success_time_and_terms(self):
        cfg = config()
        first = synchronize(cfg, {}, lambda _: page(), ['official'])
        def fail(_):
            raise OSError('검증용 통신 오류')
        second = synchronize(cfg, first, fail)
        self.assertEqual(second['sources'][0]['state'], 'error')
        self.assertEqual(second['sources'][0]['lastSuccessAt'], first['sources'][0]['lastSuccessAt'])
        self.assertEqual(second['benefits'], first['benefits'])

    def test_reviewed_term_change_has_before_after(self):
        cfg = config()
        first = synchronize(cfg, {}, lambda _: page(), ['official'])
        cfg['benefits'][0]['endDate'] = '2026-12-20'
        second = synchronize(cfg, first, lambda _: page())
        event = next(e for e in second['events'] if e['type'] == 'terms_updated')
        self.assertEqual(event['changes'], [{'field': 'endDate', 'before': '2026-12-31', 'after': '2026-12-20'}])

    def test_missing_body_rejected_and_invalid_reference_rejected(self):
        with self.assertRaises(ValueError):
            fingerprint('<html>오류 페이지</html>', config()['sources'][0])
        cfg = config()
        cfg['benefits'][0]['sourceId'] = 'missing'
        with self.assertRaises(ValueError):
            synchronize(cfg, {}, lambda _: page())

    def test_does_not_approve_failed_source(self):
        cfg = config()
        synchronize(cfg, {}, lambda _: 'empty error page', ['official'])
        self.assertIsNone(cfg['sources'][0]['reviewedFingerprint'])

    def test_discovery_tracks_first_seen_without_auto_publishing(self):
        cfg = config()
        cfg['discovery'] = {'url': 'https://example.go.kr/list', 'provider': '검증용'}
        html = '<a onclick="goInfo(\'55\');">검증용 공지</a>'
        initial = discover(cfg, {}, lambda _: html, '2026-12-05T00:00:00Z')
        later = discover(cfg, {'discovery': initial}, lambda _: html, '2026-12-06T00:00:00Z')
        self.assertEqual(later['notices'][0]['firstSeenAt'], '2026-12-05T00:00:00Z')
        self.assertEqual(len(cfg['benefits']), 1)
        self.assertEqual(later['state'], 'ok')

    def test_discovery_failure_preserves_last_good_list(self):
        cfg = config()
        cfg['discovery'] = {'url': 'https://example.go.kr/list', 'provider': '검증용'}
        old = {'state': 'ok', 'notices': [{'id': 'old', 'title': '기존 공지'}], 'lastSuccessAt': '2026-12-01T00:00:00Z'}
        result = discover(cfg, {'discovery': old}, lambda _: '<html>점검 중</html>', '2026-12-05T00:00:00Z')
        self.assertEqual(result['state'], 'error')
        self.assertEqual(result['notices'], old['notices'])
        self.assertEqual(result['lastSuccessAt'], old['lastSuccessAt'])


if __name__ == '__main__':
    unittest.main()
