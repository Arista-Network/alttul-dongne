import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from audit_eligibility import address_key, match_members, audit


class EligibilityTests(unittest.TestCase):
    def test_road_suffix_does_not_drop_building_number(self):
        self.assertEqual(address_key('경기 안양시 만안구 장내로150번길 34, 1층'), address_key('경기도 안양시 만안구 장내로150번길 34 (안양동)'))
        self.assertNotEqual(address_key('경기도 의정부시 신촌로29번길 10'), address_key('경기도 의정부시 신촌로29번길 11'))
        self.assertNotEqual(address_key('경기도 의정부시 신촌로29번길 10'), address_key('경기도 의정부시 신촌로 29'))

    def test_exact_name_address_and_explicit_exclusion(self):
        shops = [{'id': 'a', 'name': '좋은 식당', 'address': '경기도 안양시 장내로 34'}, {'id': 'b', 'name': '좋은 식당', 'address': '경기도 안양시 장내로 35'}]
        rows = [{'name': '좋은식당', 'address': '경기 안양시 장내로 34, 1층', 'included': False}]
        self.assertEqual(match_members(shops, rows)['a']['state'], 'excluded')
        self.assertNotIn('b', match_members(shops, rows))
        self.assertFalse(match_members(shops, rows + rows), 'ambiguous official rows remain unverified')
        self.assertFalse(match_members(shops + [dict(shops[0], id='duplicate')], rows), 'ambiguous app shops remain unverified')

    def test_fetch_failure_classifies_every_shop_without_assuming_membership(self):
        shops = [{'id': 'a', 'region': '경기도', 'district': '안양시 만안구'}, {'id': 'b', 'region': '서울특별시', 'district': '중구'}]
        benefits = [{'id': 'b', 'title': '혜택', 'regions': ['경기도'], 'districts': ['안양시']}]
        entries = [{'id': 'list', 'url': 'https://example.go.kr/file', 'referenceDate': '2026-12-01', 'benefitIds': ['b']}]
        def fail(_):
            raise ValueError('unavailable')
        result = audit(shops, benefits, entries, fail)
        summary = result['summary'][0]
        self.assertEqual(result['sources'][0]['state'], 'error')
        self.assertEqual(summary['unverified'], 1)
        self.assertEqual(summary['outsideScope'], 1)
        self.assertEqual(sum(summary[k] for k in ('listed', 'excluded', 'unverified', 'outsideScope')), summary['totalChecked'])


if __name__ == '__main__':
    unittest.main()
