import json
import sys
import tempfile
import unittest
from datetime import date, datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import sync_gov24_benefits as g

KST = timezone(timedelta(hours=9))


def raw(**changes):
    row = {
        '서비스ID': 'S001', '지원유형': '현금', '서비스명': '검증용 청년 지원', '서비스목적요약': '청년을 위한 검증용 요약',
        '지원대상': '만 19~34세 청년', '선정기준': '소득 기준 확인', '지원내용': '월 10만원 검증용 지원',
        '신청방법': '온라인신청||방문신청', '신청기한': '2026.12.31까지', '신청기한유형': '기간신청',
        '상세조회URL': 'https://www.gov.kr/portal/rcvfvrSvc/dtlEx/S001', '소관기관코드': '1234567',
        '소관기관명': '경기도 군포시', '부서명': '청년정책과', '조회수': 120, '소관기관유형': '시군구',
        '사용자구분': '개인', '서비스분야': '고용·창업', '접수기관': '군포시청', '전화문의': '군포시 콜센터 031-390-0114',
        '등록일시': '2025.12.19', '수정일시': '2026.10.29',
    }
    row.update(changes)
    return row


def cond(**codes):
    row = {'서비스ID': 'S001'}
    row.update({k: v for k, v in codes.items()})
    return row


class DeadlineTests(unittest.TestCase):
    def test_always_and_no_apply(self):
        self.assertEqual(g.deadline_status('상시신청', '상시신청', date(2026, 12, 20)), ('always', None, False))
        self.assertEqual(g.deadline_status('신청불필요', '기간신청', date(2026, 12, 20)), ('always', None, True))
        self.assertEqual(g.deadline_status('개인 신청절차 없음', '', date(2026, 12, 20)), ('always', None, True))
        self.assertEqual(g.parse_methods('개인 신청절차 없음', True), ['none'])
        self.assertEqual(g.deadline_status('접수기관 별 상이', '', date(2026, 12, 20)), ('unknown', None, False))

    def test_ranges_and_single_dates(self):
        today = date(2026, 12, 20)
        self.assertEqual(g.deadline_status('2026.12.31까지', '', today), ('open', date(2026, 12, 31), False))
        self.assertEqual(g.deadline_status('2022.10.04~2026.12.31', '', today), ('open', date(2026, 12, 31), False))
        self.assertEqual(g.deadline_status('2027. 2. 2.~11. 30.(예산 집행상황에 따라 마감일 변경 가능)', '', today),
                         ('open', date(2027, 11, 30), False))
        self.assertEqual(g.deadline_status('2026-01-01~2026-12-31', '', today), ('open', date(2026, 12, 31), False))
        self.assertEqual(g.deadline_status('2026년 1월 1일 ~ 2026년 12월 31일', '', today), ('open', date(2026, 12, 31), False))
        self.assertEqual(g.deadline_status('2026. 12. 1. ~ 1. 31.', '', today), ('open', date(2027, 1, 31), False))
        self.assertEqual(g.deadline_status('20260101~20270115', '', today), ('open', date(2027, 1, 15), False))
        self.assertEqual(g.deadline_status('20260101~20260120 / 20261201~20261227', '', today), ('open', date(2026, 12, 27), False))
        self.assertEqual(g.deadline_status('2026. 2. ~ 2026. 12.(예산 소진시 조기 마감)', '', today), ('open', date(2026, 12, 31), False))
        self.assertEqual(g.deadline_status('2026.2월까지', '', today), ('closed', date(2026, 2, 28), False))
        # 시작월만 있고 '예산 소진 시까지'로 열린 기간은 종료일로 추정하지 않는다.
        self.assertEqual(g.deadline_status('2026년 1월부터 당해년도 예산 소진 시까지 신청', '', today), ('unknown', None, False))
        self.assertEqual(g.deadline_status('2026. 2. ~ 예산 소진 시까지', '', today), ('unknown', None, False))
        self.assertEqual(g.deadline_status('2026년 상반기', '', today), ('unknown', None, False))
        self.assertEqual(g.deadline_status('2026-12~2027-01', '', today), ('open', date(2027, 1, 31), False))
        self.assertEqual(g.deadline_status('2025.01.20.(월)~지원 대상 인원 마감 시까지', '', today), ('unknown', None, False))

    def test_expired_and_open_ended(self):
        today = date(2026, 12, 20)
        self.assertEqual(g.deadline_status('2025-01-01~2025-12-31', '', today), ('closed', date(2025, 12, 31), False))
        self.assertEqual(g.deadline_status('2026.1.1.~예산 소진 시까지', '', today), ('unknown', None, False))
        self.assertEqual(g.deadline_status('예산 소진 시까지', '', today), ('unknown', None, False))
        self.assertEqual(g.deadline_status('매년 1~2월', '', today), ('unknown', None, False))

    def test_methods_and_phone(self):
        self.assertEqual(g.parse_methods('온라인신청||방문신청', False), ['online', 'visit'])
        self.assertEqual(g.parse_methods('방문신청||직접입력', False), ['visit'])
        self.assertEqual(g.parse_methods('', True), ['none'])
        self.assertEqual(g.parse_methods('직접입력', False), ['other'])
        self.assertEqual(g.first_phone('군포시 콜센터 031-390-0114 / 담당자'), '031-390-0114')
        self.assertEqual(g.first_phone('문의 02-1234-5678'), '02-1234-5678')
        self.assertEqual(g.first_phone('보건복지상담센터 129'), '129')
        self.assertEqual(g.first_phone('국민연금공단 1355'), '1355')
        self.assertEqual(g.first_phone('담당자 문의'), '')


class RegionAndConditionTests(unittest.TestCase):
    def test_region_parse(self):
        self.assertEqual(g.parse_region('경기도 군포시', '시군구'), ('경기', '군포시'))
        self.assertEqual(g.parse_region('서울특별시 강남구', '시군구'), ('서울', '강남구'))
        self.assertEqual(g.parse_region('경기도 수원시 장안구', '시군구'), ('경기', '수원시 장안구'))
        self.assertEqual(g.parse_region('전남광주통합특별시 무안군', '시군구'), ('전남광주통합특별시', '무안군'))
        self.assertEqual(g.parse_region('보건복지부', '중앙행정기관'), (None, None))
        self.assertEqual(g.parse_region('한국방송공사', '공공기관'), (None, None))
        self.assertEqual(g.parse_region('부산시설공단', '지방공기업'), ('부산', None))
        self.assertEqual(g.parse_region('경기도교육청', '교육청'), ('경기', None))
        self.assertEqual(g.parse_region('부산시설공단', '지방공기업'), ('부산', None))
        # 시·도가 빠진 지자체 기관명은 place-centroids.json 시·군·구 색인으로 보완한다.
        self.assertEqual(g.parse_region('마포구시설관리공단', '지방공기업'), ('서울', '마포구'))
        self.assertEqual(g.parse_region('강남구도시관리공단', '지방공기업'), ('서울', '강남구'))
        # 여러 시·도에 같은 이름이 있어 유일하게 정할 수 없는 시·군·구는 추측하지 않는다.
        self.assertEqual(g.parse_region('중구시설관리공단', '지방공기업'), (None, None))
        self.assertEqual(g.parse_region('시흥도시공사', '지방공기업'), ('경기', '시흥시'))
        self.assertEqual(g.parse_region('(재)달성교육재단', '지방출자_출연기관'), ('대구', '달성군'))
        self.assertEqual(g.parse_region('(재)충북문화재단', '지방출자_출연기관'), ('충북', None))
        self.assertEqual(g.parse_region('울산문화관광재단', '지방출자_출연기관'), ('울산', None))
        self.assertEqual(g.parse_region('(재)남동문화재단', '지방출자_출연기관'), ('인천', '남동구'))
        self.assertEqual(g.parse_region('안산인재육성재단', '지방출자_출연기관'), ('경기', '안산시'))
        self.assertEqual(g.parse_region('(재)부천시여성청소년재단', '지방출자_출연기관'), ('경기', '부천시'))

    def test_conditions_pack(self):
        ja, amin, amax = g.pack_conditions(cond(JA0302='Y', JA0303='Y', JA0322=None, JA0110=19, JA0111=34, JA0404=None))
        self.assertEqual(ja, '0302,0303')
        self.assertEqual((amin, amax), (19, 34))
        # 나이 제한 없음(0~120·200)은 비운다. 0은 하한 없음, 100 이상은 상한 없음.
        self.assertEqual(g.pack_conditions(cond(JA0110=0, JA0111=120, JA0322='Y')), ('0322', None, None))
        self.assertEqual(g.pack_conditions(cond(JA0110='0', JA0111='200')), ('', None, None))
        self.assertEqual(g.pack_conditions(cond(JA0110='0', JA0111='99')), ('', None, 99))
        self.assertEqual(g.pack_conditions(cond(JA0110=19, JA0111=0)), ('', 19, None))
        self.assertEqual(g.pack_conditions({}), ('', None, None))


class BuildTests(unittest.TestCase):
    def test_filters_closed_and_non_personal(self):
        rows = [
            raw(),
            raw(서비스ID='S002', 서비스명='법인 지원', 사용자구분='법인'),
            raw(서비스ID='S003', 서비스명='지난 사업', 신청기한='2025-01-01~2025-12-31'),
            raw(서비스ID='S004', 서비스명='상시 사업', 신청기한='상시신청', 사용자구분='개인, 법인'),
        ]
        payload = g.build_payload(rows, [cond(JA0404='Y', JA0110=19, JA0111=34)], date(2026, 12, 20),
                                  datetime(2026, 12, 20, 23, 0, tzinfo=KST).isoformat())
        ids = [b['id'] for b in payload['benefits']]
        self.assertEqual(sorted(ids), ['S001', 'S004'])
        self.assertEqual(payload['meta']['expiredDropped'], 1)
        self.assertEqual(payload['meta']['notPersonalDropped'], 1)
        first = next(b for b in payload['benefits'] if b['id'] == 'S001')
        self.assertEqual(first['province'], '경기')
        self.assertEqual(first['district'], '군포시')
        self.assertEqual(first['methods'], ['online', 'visit'])
        self.assertEqual(first['endDate'], '2026-12-31')
        self.assertEqual(first['status'], 'open')
        self.assertEqual(first['tel'], '031-390-0114')
        self.assertEqual(first['registered'], '2025-12-19')
        self.assertEqual(first['modified'], '2026-10-29')
        self.assertEqual(first['ja'], '0404')
        self.assertEqual((first['ageMin'], first['ageMax']), (19, 34))

    def test_condition_failure_reuses_previous_conditions(self):
        previous = {'benefits': [{'id': 'S001', 'ja': '0404', 'ageMin': 19, 'ageMax': 34}]}
        payload = g.build_payload([raw()], None, date(2026, 12, 20), '2026-12-20T23:00:00+09:00', previous)
        self.assertEqual(payload['benefits'][0]['ja'], '0404')
        self.assertFalse(payload['meta']['conditionsAvailable'])

    def test_invalid_url_falls_back_to_gov24_detail(self):
        payload = g.build_payload([raw(상세조회URL='javascript:alert(1)')], [], date(2026, 12, 20), '2026-12-20T23:00:00+09:00')
        self.assertEqual(payload['benefits'][0]['url'], 'https://www.gov.kr/portal/rcvfvrSvc/dtlEx/S001')

    def test_duplicate_ids_rejected(self):
        with self.assertRaises(ValueError):
            g.build_payload([raw(), raw()], [], date(2026, 12, 20), '2026-12-20T23:00:00+09:00')


class FetchAndFailClosedTests(unittest.TestCase):
    def fetcher_factory(self, service_rows, cond_rows=None, total=None, mutate=None):
        calls = []

        def fetcher(path, key, params):
            calls.append((path, params['page'], params['perPage']))
            source = service_rows if path == 'serviceList' else (cond_rows or [])
            if path == 'serviceList' and mutate:
                mutate(params)
            start = (params['page'] - 1) * params['perPage']
            data = source[start:start + params['perPage']]
            return {'page': params['page'], 'perPage': params['perPage'], 'totalCount': total if total is not None else len(source),
                    'currentCount': len(data), 'data': data}
        fetcher.calls = calls
        return fetcher

    def test_pagination_and_atomic_write(self):
        rows = [raw(서비스ID=f'S{i:03d}', 서비스명=f'검증용 사업 {i}', 조회수=i * 10) for i in range(1, 7)]
        conds = [cond(서비스ID=f'S{i:03d}', JA0404='Y') for i in range(1, 7)]
        fetcher = self.fetcher_factory(rows, conds)
        with tempfile.TemporaryDirectory() as tmp:
            table = Path(tmp) / 'gov24-benefits.json'
            with patch.object(g, 'PER_PAGE', 2):
                payload = g.synchronize('test-key', table, fetcher=fetcher, today=date(2026, 12, 20), min_kept=1)
            self.assertEqual(payload['meta']['keptCount'], 6)
            saved = json.loads(table.read_text(encoding='utf-8'))
            # 경기도 군포시 혜택은 전국 파일이 아니라 시·도 파일에 들어간다.
            self.assertEqual(saved['benefits'], [])
            self.assertEqual(saved['meta']['nationalCount'], 0)
            self.assertEqual(saved['meta']['regions']['gyeonggi'], {'file': 'gov24-benefits-gyeonggi.json', 'count': 6})
            regional = json.loads((table.parent / 'gov24-benefits-gyeonggi.json').read_text(encoding='utf-8'))
            self.assertEqual([b['id'] for b in regional['benefits']], ['S006', 'S005', 'S004', 'S003', 'S002', 'S001'])
            self.assertEqual(len([c for c in fetcher.calls if c[0] == 'serviceList']), 3)
            self.assertEqual(len([c for c in fetcher.calls if c[0] == 'supportConditions']), 3)

    def test_failure_preserves_previous_file(self):
        rows = [raw(서비스ID=f'S{i:03d}', 서비스명=f'검증용 사업 {i}') for i in range(1, 6)]
        with tempfile.TemporaryDirectory() as tmp:
            table = Path(tmp) / 'gov24-benefits.json'
            table.write_text(json.dumps({'meta': {'keptCount': 5}, 'benefits': [{'id': 'old'}]}, ensure_ascii=False), encoding='utf-8')
            before = table.read_text(encoding='utf-8')
            fetcher = self.fetcher_factory(rows, total=999)
            with self.assertRaises(ValueError):
                g.synchronize('test-key', table, fetcher=fetcher, today=date(2026, 12, 20), min_kept=1)
            self.assertEqual(table.read_text(encoding='utf-8'), before)

            duplicate_fetcher = self.fetcher_factory([raw(), raw()])
            with self.assertRaises(ValueError):
                g.synchronize('test-key', table, fetcher=duplicate_fetcher, today=date(2026, 12, 20), min_kept=1)
            self.assertEqual(table.read_text(encoding='utf-8'), before)

    def test_region_split_and_stale_cleanup(self):
        rows = [
            raw(서비스ID='N1', 서비스명='전국 사업', 소관기관명='보건복지부', 소관기관유형='중앙행정기관', 조회수=50),
            raw(서비스ID='G1', 서비스명='경기 사업', 소관기관명='경기도 군포시', 소관기관유형='시군구', 조회수=40),
            raw(서비스ID='S1', 서비스명='서울 사업', 소관기관명='서울특별시 강남구', 소관기관유형='시군구', 조회수=30),
        ]
        fetcher = self.fetcher_factory(rows)
        with tempfile.TemporaryDirectory() as tmp:
            table = Path(tmp) / 'gov24-benefits.json'
            stale = Path(tmp) / 'gov24-benefits-busan.json'
            stale.write_text('{"old":true}', encoding='utf-8')
            table.write_text(json.dumps({'meta': {'keptCount': 1, 'regions': {'busan': {'file': 'gov24-benefits-busan.json', 'count': 1}}}, 'benefits': []}), encoding='utf-8')
            payload = g.synchronize('test-key', table, fetcher=fetcher, today=date(2026, 12, 20), min_kept=1)
            self.assertEqual([b['id'] for b in payload['benefits']], ['N1'])
            self.assertEqual(sorted(payload['meta']['regions']), ['gyeonggi', 'seoul'])
            self.assertTrue((Path(tmp) / 'gov24-benefits-seoul.json').exists())
            self.assertTrue((Path(tmp) / 'gov24-benefits-gyeonggi.json').exists())
            self.assertFalse(stale.exists(), '이전 수집에만 있던 지역 파일은 정리한다')
            saved = json.loads(table.read_text(encoding='utf-8'))
            self.assertEqual(saved['meta']['keptCount'], 3)
            self.assertEqual(saved['meta']['nationalCount'], 1)

    def test_count_drop_guard(self):
        rows = [raw(서비스ID=f'S{i:03d}', 서비스명=f'검증용 사업 {i}') for i in range(1, 6)]
        with tempfile.TemporaryDirectory() as tmp:
            table = Path(tmp) / 'gov24-benefits.json'
            table.write_text(json.dumps({'meta': {'keptCount': 100}, 'benefits': []}), encoding='utf-8')
            fetcher = self.fetcher_factory(rows, total=5)
            with self.assertRaises(ValueError):
                g.synchronize('test-key', table, fetcher=fetcher, today=date(2026, 12, 20), min_kept=1)

    def test_missing_key_returns_4_and_keeps_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / 'out.json'
            target.write_text('{"keep":true}', encoding='utf-8')
            with patch.dict('os.environ', {'DATA_GO_KR_SERVICE_KEY': ''}, clear=False):
                code = g.main(['--output', str(target)])
            self.assertEqual(code, 4)
            self.assertEqual(target.read_text(encoding='utf-8'), '{"keep":true}')

    def test_build_url_encodes_decoding_key_and_keeps_encoded_key(self):
        url = g.build_url('serviceList', 'abc+def=', {'page': 1, 'perPage': 1000, 'returnType': 'JSON'})
        self.assertIn('serviceKey=abc%2Bdef%3D', url)
        self.assertIn('/gov24/v3/serviceList?', url)
        self.assertIn('perPage=1000', url)
        encoded = g.build_url('serviceList', 'abc%2Bdef%3D', {'page': 1})
        self.assertIn('serviceKey=abc%2Bdef%3D', encoded)


if __name__ == '__main__':
    unittest.main()
