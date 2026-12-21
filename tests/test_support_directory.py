"""공공모아 1.1.16 — 지원사업 디렉토리 주소 정보 · 중분류 허브 · 지도/즐겨찾기 브리지 정적 검사."""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'


class SupportDirectoryTest(unittest.TestCase):
    def test_support_directory_has_org_receive_address_contact(self):
        rows = json.loads((DIST / 'support.json').read_text(encoding='utf-8'))
        keys = [row['use']['key'] for row in rows]
        self.assertEqual(keys, ['training', 'culture', 'sports', 'childcare', 'energy'])
        for row in rows:
            for field in ('org', 'receive', 'address', 'contact'):
                self.assertTrue(str(row.get(field) or '').strip(), f"{row['name']} {field} 누락")
            self.assertRegex(row['address'], r'(시|도|특별시|특별자치시)')
            self.assertTrue(row['url'].startswith('https://'))

    def test_service_worker_cache_bumped(self):
        sw = (DIST / 'sw.js').read_text(encoding='utf-8')
        version = int(re.search(r'gonggongmoa-v(\d+)', sw).group(1))
        self.assertGreaterEqual(version, 6)
        self.assertEqual(sw.count('gonggongmoa-v'), sw.count('gonggongmoa-v6'))

    def test_app_has_hubs_map_links_and_bridge(self):
        app = (DIST / 'app.js').read_text(encoding='utf-8')
        for marker in ('function supportHubView', 'function spacesHubView', 'function eventsHubView',
                       'function backBar', 'function syncBridgeState', 'function refreshAlerts',
                       'window.GonggongmoaBridge', 'https://map.kakao.com/link/search/',
                       'https://map.naver.com/p/search/', '기관·주소 정보', '★ 즐겨찾기'):
            self.assertIn(marker, app, marker)

    def test_index_csp_keeps_script_hashes_without_inline_additions(self):
        html = (DIST / 'index.html').read_text(encoding='utf-8')
        self.assertIn("script-src 'self'", html)
        self.assertIn('style-src-attr', html)
        self.assertNotIn('unsafe-inline', html)


if __name__ == '__main__':
    unittest.main()
