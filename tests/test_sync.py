import csv
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import sync_data


def raw(rows):
    stream = io.StringIO()
    writer = csv.DictWriter(stream, fieldnames=sync_data.FIELDS)
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode('utf-8-sig')


def row(**changes):
    value = dict.fromkeys(sync_data.FIELDS, '')
    value.update({'시도': '강원특별자치도', '시군': '춘천시', '업종': '한식', '업소명': '검증용 업소', '주소': '검증용 주소', '메뉴1': '국수', '가격1': '6,000'})
    value.update(changes)
    return value


class ImportTests(unittest.TestCase):
    def test_no_guessing_prices(self):
        self.assertEqual(sync_data.parse_price(' 6,000원 '), 6000)
        for text in ['0', '', '-100', '6000~8000', '1인 6000', '6,00', '무료']:
            self.assertIsNone(sync_data.parse_price(text), text)

    def test_duplicates_and_missing_fields(self):
        records, audit = sync_data.normalize(raw([row(), row(), row(주소='')]))
        self.assertEqual(len(records), 1)
        self.assertEqual(audit['exactDuplicates'], 1)
        self.assertEqual(audit['rejectedRows'], 1)

    def test_price_change_preserves_identity(self):
        before, _ = sync_data.normalize(raw([row()]))
        after, _ = sync_data.normalize(raw([row(가격1='7000')]))
        self.assertEqual(before[0]['id'], after[0]['id'])

    def test_conflicting_records_flagged(self):
        _, audit = sync_data.normalize(raw([row(), row(가격1='7000')]))
        self.assertEqual(audit['rejectedRows'], 1)

    def test_missing_menu_is_not_invented(self):
        records, audit = sync_data.normalize(raw([row(메뉴1='', 가격1='')]))
        self.assertEqual(records[0]['menus'], [])
        self.assertEqual(audit['withoutMenus'], 1)

    def test_schema_drift_stops_import(self):
        with self.assertRaises(ValueError):
            sync_data.normalize('상호,가격\n예시,5000'.encode())

    def test_small_response_preserves_previous_file(self):
        with tempfile.TemporaryDirectory() as temp:
            dest = Path(temp)
            (dest / 'shops.json').write_text('{"lastGood":true}', encoding='utf-8')
            with patch.object(sync_data, 'OUT', dest), patch.object(sync_data, 'download', return_value=(raw([row()]), '2026-09-30', 'test')), patch.object(sys, 'argv', ['sync_data.py']):
                with self.assertRaises(ValueError):
                    sync_data.run()
            self.assertEqual((dest / 'shops.json').read_text(), '{"lastGood":true}')


if __name__ == '__main__':
    unittest.main()
