"""공공모아 1.1.18 — 4탭(홈·주변·행사·강좌·지원사업) 및 주변 탭(지도·목록 통합) 정적 검사."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'


class FourTabNavigationTest(unittest.TestCase):
    def test_bottom_nav_has_exactly_four_tabs(self):
        html = (DIST / 'index.html').read_text(encoding='utf-8')
        nav = re.search(r'<nav class="mobile-nav"[^>]*>(.*?)</nav>', html, re.S).group(1)
        panels = re.findall(r'data-panel="([^"]+)"', nav)
        self.assertEqual(panels, ['home', 'nearby', 'events', 'support'])
        labels = [re.sub(r'<[^>]+>', '', item).strip() for item in re.findall(r'<button[^>]*>(.*?)</button>', nav, re.S)]
        self.assertEqual(labels, ['홈', '주변', '행사·강좌', '지원사업'])
        for old in ('data-panel="spaces"', 'data-panel="shops"', 'data-panel="classes"', 'data-panel="convenience"'):
            self.assertNotIn(old, nav)

    def test_top_tab_chips_match_four_tabs(self):
        html = (DIST / 'index.html').read_text(encoding='utf-8')
        chips = re.search(r'<nav class="tab-chips"[^>]*>(.*?)</nav>', html, re.S).group(1)
        panels = re.findall(r'data-panel="([^"]+)"', chips)
        self.assertEqual(panels, ['home', 'nearby', 'events', 'support'])
        labels = [re.sub(r'<[^>]+>', '', item).strip() for item in re.findall(r'<button[^>]*>(.*?)</button>', chips, re.S)]
        self.assertEqual(labels, ['홈', '주변', '행사·강좌', '지원사업'])

    def test_mobile_nav_grid_uses_four_columns(self):
        css = (DIST / 'shell.css').read_text(encoding='utf-8')
        self.assertIn('grid-template-columns:repeat(4,minmax(0,1fr))', css)
        self.assertNotIn('grid-template-columns:repeat(5,minmax(0,1fr))', css)

    def test_nearby_icon_and_css_registered(self):
        html = (DIST / 'index.html').read_text(encoding='utf-8')
        self.assertIn('<link rel="stylesheet" href="nearby.css">', html)
        self.assertLess(html.index('map-view.css'), html.index('nearby.css'))
        icons = (DIST / 'category-icons.svg').read_text(encoding='utf-8')
        self.assertIn('id="nearby"', icons)
        sw = (DIST / 'sw.js').read_text(encoding='utf-8')
        self.assertIn('"./nearby.css"', sw)
        css = (DIST / 'nearby.css').read_text(encoding='utf-8')
        self.assertIn('.nearby-chips', css)
        self.assertIn('#1d4ed8', css.lower() + (DIST / 'map-view.css').read_text(encoding='utf-8').lower())
        self.assertIn('data-night', css)


class NearbyViewTest(unittest.TestCase):
    def setUp(self):
        self.app = (DIST / 'app.js').read_text(encoding='utf-8')
        self.js = (DIST / 'map-view.js').read_text(encoding='utf-8')

    def test_nearby_filters_and_default_map_view(self):
        for label in ("'전체'", "'착한가격'", "'주차장'", "'화장실'", "'공공시설'", "'에너지바우처'"):
            self.assertIn(label, self.app)
        self.assertIn('function nearbyView', self.app)
        self.assertIn('order: [\'map\', \'list\'], initial: state.view', self.app)
        self.assertIn("options && options.initial === 'map' ? 'map' : 'list'", self.js)
        self.assertIn('nearbyRoute.view = params.get(\'view\') === \'list\' ? \'list\' : \'map\'', self.app)

    def test_legacy_routes_map_into_nearby(self):
        for marker in ("requested === 'shops'", "requested === 'convenience'", "requested === 'spaces' || requested === 'rental'",
                       "tab === 'nearby'", 'function nearbyView', 'mountNearbyFrame', "goodprice/data/shops.json",
                       "public-facilities/data/facilities.json"):
            self.assertIn(marker, self.app, marker)

    def test_pin_card_and_detail_actions_preserved(self):
        for marker in ('GonggongmoaMap.createView', 'GonggongmoaMap.createToggle', 'function openShopDetail',
                       'function openFacilityDetail', 'openAmenityDetail', 'openEnergyDetail', 'openRentalDetail',
                       'https://map.kakao.com/link/search/', 'https://map.naver.com/p/search/',
                       'function syncBridgeState', 'window.GonggongmoaBridge'):
            self.assertIn(marker, self.app, marker)

    def test_home_previews_and_hubs_kept(self):
        for marker in ('function supportHubView', 'function eventsHubView', 'fillHomeBenefits', 'fillHomeEvents',
                       'homeUrgentBenefits', 'homePreviewEvents', 'function backBar'):
            self.assertIn(marker, self.app, marker)
        self.assertNotIn('function spacesHubView', self.app)


if __name__ == '__main__':
    unittest.main()
