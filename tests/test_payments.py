import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from sync_payments import CurrencyParser, parse_currencies, parse_onnuri, store
from match_payments import match_onnuri
from check_komsco import summarize


class PaymentImportTests(unittest.TestCase):
    def test_api_match_requires_address_and_latest_active_registration(self):
        shop = {'id': 'shop', 'name': '좋은식당', 'region': '강원특별자치도',
                'district': '강릉시', 'address': '강원특별자치도 강릉시 토성로 92'}
        record = {'frcs_nm': shop['name'], 'frcs_addr': shop['address'], 'usage_rgn_cd': '51150',
                  'pvsn_inst_cd': 'I0000001', 'frcs_stlm_info_se_nm': '카드',
                  'crtr_ymd': '20260613', 'frcs_reg_se': '01', 'bzmn_stts': '01'}
        payment = 'local-8c7ab11556cb'
        self.assertEqual(summarize([record], [shop])['shop']['matches'][payment]['recordDate'], '2026-06-13')
        cancelled = {**record, 'frcs_reg_se': '03', 'crtr_ymd': '20260614'}
        self.assertEqual(summarize([cancelled, record], [shop])['shop']['matches'], {})
        different = {**record, 'frcs_addr': '강원특별자치도 강릉시 토성로 93'}
        self.assertEqual(summarize([different], [shop])['shop']['matches'], {})

    def test_onnuri_historical_address_only_corroborates_current_unique_record(self):
        shop = {'id': 'shop', 'name': '좋은식당', 'region': '경기도', 'district': '수원시',
                'address': '경기도 수원시 장안구 수성로 123', 'category': '한식'}
        old = {'점포명': '좋은식당', '시장명': '중앙시장', '주소': shop['address']}
        current = ('좋은식당', '중앙시장', '경기도', '한식', 0, 1)
        result = match_onnuri([shop], [current], [], [old])['shop']
        self.assertEqual(result['state'], 'matched')
        self.assertFalse(result['match']['paper'])
        self.assertTrue(result['match']['digital'])
        self.assertEqual(match_onnuri([shop], [], [], [old])['shop']['state'], 'not_found')
        other_address = {**old, '주소': '경기도 수원시 장안구 수성로 125'}
        self.assertEqual(match_onnuri([shop], [current], [], [old, other_address])['shop']['state'], 'review')

    def test_official_directory_extracts_name_forms_and_stable_id(self):
        p = CurrencyParser()
        p.feed('<dl class="gyeonggi"><a href="https://www.anyang.go.kr/info"><strong>[안양시]</strong><span>안양사랑페이<em>지류형</em><em>카드형</em></span></a><a href="javascript:bad()"><strong>[기타]</strong><span>위험링크</span></a></dl><a href="https://other.test">외부 메뉴</a>')
        self.assertEqual(len(p.rows), 1)
        self.assertEqual(p.rows[0]['name'], '안양사랑페이')
        self.assertEqual(p.rows[0]['forms'], ['지류형', '카드형'])
        self.assertEqual(p.rows[0]['id'], 'anyang')
        with self.assertRaises(ValueError): parse_currencies(b'<html>maintenance</html>')

    def test_merchant_types_regions_and_missing_columns(self):
        header = '가맹점명,소속 시장명(또는 상점가),소재지,취급품목,지류형 가맹 여부,디지털형 가맹 여부\n'
        row = '좋은식당,중앙시장,경기,,Y,N\n'
        rows = parse_onnuri((header + row + row).encode())
        self.assertEqual(rows, [('좋은식당', '중앙시장', '경기도', '', 1, 0)])
        with self.assertRaises(ValueError): parse_onnuri((header + row.replace(',Y,N', ',X,N')).encode())
        with self.assertRaises(ValueError): parse_onnuri(b'name,region\nshop,x')

    def test_failed_or_decreasing_download_keeps_last_good_rows_and_failure_status(self):
        with tempfile.TemporaryDirectory() as folder, patch('sync_payments.ROOT', Path(folder)):
            self.assertTrue(store('test', lambda: ([['a'], ['b']], b'first', '2026-07-31', 'https://www.data.go.kr'), 1))
            self.assertFalse(store('test', lambda: ([['a']], b'second', '2026-07-31', 'https://www.data.go.kr'), 1))
            saved = json.loads((Path(folder) / 'dist/data/test.json').read_text(encoding='utf-8'))
            self.assertEqual(saved['entries'], [['a'], ['b']])
            self.assertEqual(saved['meta']['state'], 'error')
            self.assertTrue(saved['meta']['lastSuccessAt'])


if __name__ == '__main__': unittest.main()
