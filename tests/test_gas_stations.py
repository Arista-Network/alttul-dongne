import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class GasStationsTest(unittest.TestCase):
    """v6.5 주유소 데이터(data/gas-stations.json) 구조·출처·좌표 검증."""

    @classmethod
    def setUpClass(cls):
        cls.doc = json.loads((ROOT / 'dist/data/gas-stations.json').read_text(encoding='utf-8'))
        cls.rows = cls.doc['stations']
        cls.fields = cls.doc['fields']

    def test_meta_source_and_date(self):
        meta = self.doc['meta']
        self.assertIn('한국석유공사 오피넷', meta['source'])
        self.assertRegex(meta['as_of'], r'^\d{4}-\d{2}-\d{2}$')
        self.assertEqual(meta['count'], len(self.rows))
        self.assertGreaterEqual(meta['count'], 8000)

    def test_fields_and_row_shape(self):
        self.assertEqual(self.fields, ['id', 'name', 'brand', 'self', 'addr', 'lat', 'lng', 'premium', 'gasoline', 'diesel'])
        for row in self.rows[:50]:
            self.assertEqual(len(row), len(self.fields))
            self.assertRegex(row[0], r'^[A-Z]\d{6,}$')
            self.assertTrue(row[1] and row[4])

    def test_coordinates_in_korea(self):
        for row in self.rows:
            self.assertTrue(32.5 <= row[5] <= 39.5, row)
            self.assertTrue(124.0 <= row[6] <= 132.5, row)

    def test_prices_or_zero(self):
        for row in self.rows:
            for price in row[7:10]:
                self.assertTrue(price == 0 or 800 <= price <= 6000, row)

    def test_ids_unique(self):
        self.assertEqual(len({r[0] for r in self.rows}), len(self.rows))


if __name__ == '__main__':
    unittest.main()
