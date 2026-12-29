import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import sync_rental as r


def map_item(**changes):
    row = {
        'rsrcNo': 'HE11O4845342', 'rsrcNm': '[흥선동 민원허가과]생활공구_바이스 플라이어',
        'rsrcDivNm': '물품(대여) > 기계·공구·IT기기 > 생활공구', 'rsrcClsNm': '생활공구',
        'addr': '경기도 의정부시 흥선로 20', 'dtlAddr': '1층 민원실',
        'laVal': 37.7382, 'loVal': 127.0436, 'freeYnNm': 'Y', 'basFee': 0,
        'sharMngtagncyCd': '3820461', 'chrgrTel': '031-870-6000',
    }
    row.update(changes)
    return row


LIST_BLOCK = '''<li class="item">
<div class="detail rsrc-item-link" data-rsrcno="HE11O4845342" data-linkurl="/UserPortal/Upv/UprResrcGds/index.do">
<div class="rsrcNmWrap"><strong>[흥선동 민원허가과]생활공구_바이스 플라이어</strong></div>
<ul class="infoList">
<li><strong>예약방법</strong> 실시간예약 </li>
<li><strong>심사여부</strong> 심사 </li>
<li><strong>이용요금</strong> <span>무료</span> </li>
</ul></div>
<div class="category"><span class="ca_1">경기</span><span class="ca_2">의정부시</span></div>
</li>'''


def list_html(total, blocks):
    return f"<input type='hidden' id='tot_rows_cnt' value=\"{total}\" /><ul>{''.join(blocks)}</ul>"


class ParseTests(unittest.TestCase):
    def test_region_and_coords(self):
        self.assertEqual(r.region_short('경기도 의정부시 흥선로 20'), '경기')
        self.assertEqual(r.region_short('전남광주통합특별시 남구 봉선로 1'), '전남광주통합특별시')
        self.assertEqual(r.region_short('서울 강동구 아리수로93길 9'), '서울')
        self.assertEqual(r.region_short('알 수 없는 주소'), '')
        self.assertEqual(r.korean_coords('37.7382', '127.0436'), (37.7382, 127.0436))
        self.assertEqual(r.korean_coords('0', '0'), (None, None))
        self.assertEqual(r.korean_coords('', ''), (None, None))

    def test_parse_list_html(self):
        total, rows = r.parse_list_html(list_html(15623, [LIST_BLOCK]))
        self.assertEqual(total, 15623)
        row = rows['HE11O4845342']
        self.assertEqual(row['method'], '실시간예약')
        self.assertEqual(row['fee'], '무료')
        self.assertEqual(row['name'], '[흥선동 민원허가과]생활공구_바이스 플라이어')

    def test_parse_without_total_fails(self):
        with self.assertRaises(ValueError):
            r.parse_list_html('<ul></ul>')

    def test_build_rows_merges_sources(self):
        rows = r.build_rows(
            [map_item(), map_item(rsrcNo='', rsrcNm='빈 번호'), map_item(rsrcNo='HE11O4845342')],
            {'HE11O4845342': {'name': 'x', 'method': '간편예약', 'fee': '2,500원', 'review': '심사'}},
            {'3820461': '경기도 의정부시 흥선동 민원허가과'},
        )
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row, {
            'name': '[흥선동 민원허가과]생활공구_바이스 플라이어',
            'region': '경기',
            'address': '경기도 의정부시 흥선로 20 1층 민원실',
            'category': '생활공구',
            'operator': '경기도 의정부시 흥선동 민원허가과',
            'fee': '2,500원',
            'method': '간편 예약',
            'url': 'https://www.eshare.go.kr/UserPortal/Upv/UprResrcGds/index.do?rsrc_no=HE11O4845342',
            'lat': 37.7382, 'lng': 127.0436,
        })

    def test_fee_fallback(self):
        self.assertEqual(r.fallback_fee('Y', 1000), '무료')
        self.assertEqual(r.fallback_fee('N', 2500), '2,500원')
        self.assertEqual(r.fallback_fee('N', 0), '요금 문의')
        rows = r.build_rows([map_item(freeYnNm='N', basFee=2000)], {}, {'3820461': '기관'})
        self.assertEqual(rows[0]['fee'], '2,000원')
        self.assertEqual(rows[0]['method'], '')
        self.assertEqual(rows[0]['operator'], '기관')


class ValidateTests(unittest.TestCase):
    def make(self, n):
        return r.build_rows(
            [map_item(rsrcNo=f'R{i:05d}', rsrcNm=f'물품 {i}') for i in range(n)],
            {}, {'3820461': '기관'})

    def test_valid_rows_pass(self):
        rows = self.make(1200)
        r.validate_rows(rows, None, 1210, 1100, 1100)

    def test_low_count_rejected(self):
        with self.assertRaises(ValueError):
            r.validate_rows(self.make(999), None, 999, 999, 999)
        with self.assertRaises(ValueError):
            r.validate_rows(self.make(1200), None, 1500, 1200, 1200)
        with self.assertRaises(ValueError):
            r.validate_rows(self.make(1200), None, 1200, 1200, 500)

    def test_sudden_drop_rejected(self):
        rows = self.make(1200)
        old = [{}] * 2000
        with self.assertRaises(ValueError):
            r.validate_rows(rows, old, 1200, 1200, 1200)

    def test_missing_coords_rejected(self):
        rows = r.build_rows([map_item(rsrcNo=f'R{i:05d}', laVal=0, loVal=0) for i in range(1200)],
                            {}, {'3820461': '기관'})
        with self.assertRaises(ValueError):
            r.validate_rows(rows, None, 1200, 1200, 1200)

    def test_missing_operator_rejected(self):
        rows = r.build_rows([map_item(rsrcNo=f'R{i:05d}') for i in range(1200)], {}, {})
        with self.assertRaises(ValueError):
            r.validate_rows(rows, None, 1200, 1200, 1200)


class SyncTests(unittest.TestCase):
    def test_failed_sync_keeps_previous_file(self):
        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp) / 'rental-items.json'
            original = [{'name': '기존'}]
            target.write_text(json.dumps(original, ensure_ascii=False), encoding='utf-8')

            class Broken:
                def warm_up(self): pass
                def fetch_orgs(self): return {'1': '기관'}
                def fetch_map_rows(self): return 0, []
                def fetch_list_rows(self): return 0, {}

            with patch.object(r, 'OUT', target):
                with self.assertRaises(ValueError):
                    r.sync(Broken())
            self.assertEqual(json.loads(target.read_text(encoding='utf-8')), original)

    def test_unchanged_does_not_rewrite(self):
        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp) / 'rental-items.json'
            items = [map_item(rsrcNo=f'R{i:05d}', rsrcNm=f'물품 {i}') for i in range(1200)]
            listed = {f'R{i:05d}': {'name': f'물품 {i}', 'method': '실시간예약', 'fee': '무료', 'review': '심사'}
                      for i in range(1200)}
            rows = r.build_rows(items, listed, {'3820461': '기관'})
            target.write_text(json.dumps(rows, ensure_ascii=False), encoding='utf-8')
            mtime = target.stat().st_mtime_ns

            class Fake:
                def warm_up(self): pass
                def fetch_orgs(self): return {'3820461': '기관'}
                def fetch_map_rows(self): return 1200, items
                def fetch_list_rows(self): return 1200, listed

            result = r.sync(Fake(), target)
            self.assertEqual(result['status'], 'unchanged')
            self.assertEqual(result['count'], 1200)
            self.assertEqual(target.stat().st_mtime_ns, mtime)


if __name__ == '__main__':
    unittest.main()
