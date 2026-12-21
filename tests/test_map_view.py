"""공공모아 1.1.17 — 앱 안 지도 보기(🗺️ 지도) 정적 검사.

- 로컬 Leaflet 번들(dist/vendor/leaflet/)과 공용 map-view.js/.css 가 함께 배포되는지
- 메인·하위 HTML 의 CSP 가 OSM 타일(img-src)과 Nominatim(connect-src)을 허용하면서
  인라인 스크립트·스타일을 열지 않는지
- 표준데이터 재수집본과 에너지 가맹점 디렉토리에 lat/lng 좌표가 들어갔는지
- service worker 캐시 자산 목록에 지도 자산이 포함되는지
"""
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
sys.path.insert(0, str(ROOT / 'scripts'))
import sync_standard  # noqa: E402


class MapViewAssetsTest(unittest.TestCase):
    def test_leaflet_local_bundle_and_shared_map_assets(self):
        for relative in ('vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'map-view.js', 'map-view.css'):
            path = DIST / relative
            self.assertTrue(path.is_file(), relative)
            self.assertGreater(path.stat().st_size, 1000, relative)
        leaflet = (DIST / 'vendor/leaflet/leaflet.js').read_text(encoding='utf-8')
        self.assertIn('Leaflet 1.9.4', leaflet)
        self.assertNotIn('unsafe-eval', leaflet)

    def test_html_files_load_local_leaflet_and_map_view(self):
        main = (DIST / 'index.html').read_text(encoding='utf-8')
        self.assertIn('<link rel="stylesheet" href="vendor/leaflet/leaflet.css">', main)
        self.assertIn('<link rel="stylesheet" href="map-view.css">', main)
        self.assertIn('<script src="vendor/leaflet/leaflet.js" defer></script>', main)
        self.assertIn('<script src="map-view.js" defer></script>', main)
        self.assertLess(main.index('map-view.js'), main.index('app.js'))
        for app in ('goodprice', 'public-facilities', 'local-events'):
            html = (DIST / app / 'index.html').read_text(encoding='utf-8')
            self.assertIn('../vendor/leaflet/leaflet.css', html, app)
            self.assertIn('../map-view.css', html, app)
            self.assertIn('../vendor/leaflet/leaflet.js', html, app)
            self.assertIn('../map-view.js', html, app)
            self.assertLess(html.index('../map-view.js'), html.index('src="app.js"'), app)

    def test_csp_allows_osm_tiles_and_nominatim_without_inline(self):
        pages = [DIST / 'index.html', DIST / 'goodprice/index.html',
                 DIST / 'public-facilities/index.html', DIST / 'local-events/index.html']
        for page in pages:
            html = page.read_text(encoding='utf-8')
            self.assertIn('https://*.tile.openstreetmap.org', html, page)
            self.assertIn('https://tile.openstreetmap.org', html, page)
            self.assertIn('https://nominatim.openstreetmap.org', html, page)
            self.assertNotIn('unsafe-inline', html, page)
            self.assertIn("script-src-attr 'none'", html, page)
            self.assertIn("style-src-attr 'none'", html, page)
            self.assertIn('img-src', html, page)
            img_src = re.search(r"img-src([^;]*)", html).group(1)
            self.assertIn('tile.openstreetmap.org', img_src, page)
            connect_src = re.search(r"connect-src([^;]*)", html).group(1)
            self.assertIn('nominatim.openstreetmap.org', connect_src, page)

    def test_service_worker_caches_map_assets(self):
        sw = (DIST / 'sw.js').read_text(encoding='utf-8')
        self.assertIn('gonggongmoa-v8', sw)
        for asset in ('./map-view.js', './map-view.css', './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css'):
            self.assertIn('"' + asset + '"', sw)

    def test_apps_wire_map_toggle_across_all_list_screens(self):
        app = (DIST / 'app.js').read_text(encoding='utf-8')
        self.assertGreaterEqual(app.count('GonggongmoaMap.createView'), 4)
        self.assertGreaterEqual(app.count('GonggongmoaMap.createToggle'), 4)
        for marker in ('openAmenityDetail', 'openEnergyDetail', 'openProviderDetail', 'openRentalDetail',
                       'function mapCenterFor', 'GonggongmoaMap.createToggle(mapBar'):
            self.assertIn(marker, app)
        for sub in ('goodprice/app.js', 'public-facilities/app.js', 'local-events/app.js'):
            code = (DIST / sub).read_text(encoding='utf-8')
            self.assertIn('GonggongmoaMap', code, sub)
            self.assertIn('createView', code, sub)
            self.assertIn('createToggle', code, sub)

    def test_map_view_uses_polite_geocoding_and_cache(self):
        js = (DIST / 'map-view.js').read_text(encoding='utf-8')
        self.assertIn('https://nominatim.openstreetmap.org/search', js)
        self.assertIn('gonggongmoa:geo:v1', js)
        self.assertIn('GEOCODE_GAP_MS = 1100', js)
        self.assertIn('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', js)
        self.assertIn("'📍 내 위치'", js)
        self.assertIn("'상세보기'", js)
        self.assertIn('카카오맵', js)
        self.assertIn('네이버지도', js)
        css = (DIST / 'map-view.css').read_text(encoding='utf-8')
        self.assertIn('#1d4ed8', css.lower())
        self.assertIn('data-night', css)


class CoordinatesTest(unittest.TestCase):
    def test_standard_datasets_have_coordinates(self):
        targets = [
            ('data/parking.json', 'rows', 0.9),
            ('data/toilets.json', 'rows', 0.7),
            ('public-facilities/data/facilities.json', 'entries', 0.95),
            ('local-events/data/events.json', 'events', 0.85),
        ]
        for relative, key, minimum in targets:
            data = json.loads((DIST / relative).read_text(encoding='utf-8'))
            rows = data[key]
            located = [row for row in rows if row.get('lat') is not None and row.get('lng') is not None]
            self.assertGreater(len(rows), 50, relative)
            self.assertGreaterEqual(len(located) / len(rows), minimum, relative)
            for row in located[:200]:
                self.assertTrue(32.5 <= row['lat'] <= 39.5, relative)
                self.assertTrue(124.0 <= row['lng'] <= 132.5, relative)

    def test_energy_directory_pre_geocoded(self):
        for relative in ('energy-directory.json', 'api/energy-directory'):
            data = json.loads((DIST / relative).read_text(encoding='utf-8'))
            rows = data['rows']
            located = [row for row in rows if row.get('lat') is not None and row.get('lng') is not None]
            self.assertEqual(len(rows), 475, relative)
            self.assertGreaterEqual(len(located) / len(rows), 0.85, relative)
            for row in located:
                self.assertTrue(32.5 <= row['lat'] <= 39.5, relative)
                self.assertTrue(124.0 <= row['lng'] <= 132.5, relative)
        primary = json.loads((DIST / 'energy-directory.json').read_text(encoding='utf-8'))
        static = json.loads((DIST / 'api/energy-directory').read_text(encoding='utf-8'))
        self.assertEqual(primary['rows'], static['rows'])
        self.assertTrue(static.get('staticFallback'))

    def test_korean_point_filters_out_of_range_and_accepts_standard_values(self):
        lat, lng = sync_standard.korean_point({'LATITUDE': '37.537679', 'LONGITUDE': '126.850354'})
        self.assertAlmostEqual(lat, 37.537679)
        self.assertAlmostEqual(lng, 126.850354)
        for bad in ({'LATITUDE': '', 'LONGITUDE': ''}, {'LATITUDE': '0', 'LONGITUDE': '0'},
                    {'LATITUDE': '48.8', 'LONGITUDE': '2.3'}, {}):
            self.assertEqual(sync_standard.korean_point(bad), (None, None))


if __name__ == '__main__':
    unittest.main()
