/* 동네콕(구 공공모아) service worker — 앱 셸 오프라인 캐시 (dongnekok-v4-7) + 웹 푸시.
   V4.0(15px 기본 글자) 셸 자산을 프리캐시한다. v4-1: 웹 푸시(새 소식 알림 받기) — js/push.js 추가, push/notificationclick 핸들러.
   v4-2: 앱 아이콘·헤더 로고를 새 동네콕(집+핀) 디자인으로 교체(goodprice/icon-*, js/ui.js).
   v4-3: 지도 핀(.nk-pin) 좌표 밀림 수정 — 핀 끝점 기준 앵커, CSS 기하 정렬(v4.css·js/ui.js).
   v4-4: 웹 V4.1 — js/screens-v41.js 추가(알림 보강·개인화 복원·제도 매뉴얼·이용처·착한가격 비교/결제수단·공공시설 예약·에너지·행사 추천).
   v4-5: Android 관심 알림 브리지(GonggongmoaBridge.syncFavorites) 호출 복구·알림 권한 상태 읽기, 비교 시트 메뉴명 한 줄 처리, privacy.html 위치·알림 문구 정리, 앱 정보 버전 4.1.
   v4-6: 외주 V4.1 시안 그대로 전수 반영 — 홈(09)·관심(10·50~52)·개인 혜택(17)·착한가격(18·44·20)·공공시설 상세(21·48)·이용처(14~16·30~32·41·43)·매뉴얼(13·42)·에너지(22)·관심 키워드(38)·변경 내역(40)·관심 업소(39)·관심 소식 설정(55)·물품 대여(54)·알림 상태 문구(01~06·24~26·33~35·47·53)·설정(03)·개인정보(06)·Android 관심 알림 스위치(36), 외부 링크 Android WebView 이동 수정(window.open→location.href).
   v6-11: 혜택 탭에 '어르신 돌봄' 타일 추가 — 마감 임박 배너 아래 전용 넓은 카드 1행(브랜드 초록 + 화살표), 나머지 12개는 그대로 2열×6행(빈칸 없음), 누르면 어르신 돌봄·지원 화면(#senior).
   v6-12: '어르신 돌봄' 전용 넓은 카드 폐지 — 아이돌봄 바로 옆, 나머지 12개와 똑같은 일반 2열 타일 크기·스타일로(13개 모두 동일, 마지막 1개는 같은 너비 좌측 정렬).
   v6-13: 지원금(gov24) 화면에 '지원금 분야' 6개 묶음 필터(전체·출산·육아·돌봄·의료·주거·생활·일자리·창업·문화·안전·농어업, 2줄×3칸 그리드) — 내 조건 카드 바로 아래, 누르면 제자리에서 목록·건수 갱신(내 조건과 AND). 기본 정렬은 마감 임박·진행 중 → 상시 → 마감됨(맨 위 마감됨 제거).
   v6-10: 데이터 글자 깨짐 정비(toilets·culture-directory·gov24 깨진 '?' 복원) · 지역 선택 전국 17개 시·도 동등 노출 · 내 조건/관심 소식 주제 시트 클릭마다 재팝업 버그 수정(제자리 토글) · 상세 최상단 주요 액션(네이버 지도·카카오맵·원문/공식 포털) 배치·중복 '목록으로' 제거 · 홈 지도 크게 보기(확대/닫기, 스크롤 잠금) · 모바일 해상도별 칩·버튼 정렬 최적화 · 홈 분류 칩 '전체'→'어르신' 필터(어르신 돌봄·지원 목록).
   v6-9: 주변 분류 칩 글자 … 잘림 제거(좁은 폭 ≤380px 은 아이콘 위·글자 아래 2줄 칩, 라벨 ellipsis 삭제) · 앱 업데이트 안내(data/app-version.json + js/shell-v6.js, 안드로이드 앱 전용) · 인트로 스플래시(세션당 1회) · 아웃트로 앱 종료 확인(GonggongmoaBridge.exitApp).
   v6-8: 폰 해상도별 지도 높이 최적화 — v6.css 지도 clamp(190px,32svh,300px)·작은 화면(760px 이하) 간격 압축+clamp(170px,27svh,240px)·주유소 화면 지도 -45px.
   v6-7: 데이터 JSON 캐시 차단(cache:'no-store') + toilets.json·gas-stations.json 버전 쿼리(v=20270101)로 구캐시 우회.
   v6-6: V6.6 — 뒤로가기·상태 유지 전수 수정: 화면 칸마다 params·scrollY·화면 임시 상태(ui)를 히스토리 state에 싣고 popstate·탭 복귀·새로고침 때 스크롤 위치·선택 필터·‘더보기’ 펌침 수·지도 중심/줌·선택 핀 미니카드·검색어 초안·검색 결과 종류를 복원(history.scrollRestoration=manual, 떠나기 전 replaceState, sessionStorage 백업, 탭 재탭 중복 칸 건너뛰기), 버전 6.6.
   v6-5: V6.5 — 주변 탭 분류 필터에 '주유소' 추가(4열 2줄 8개 대칭 · 주유기 아이콘), 주유소 필터 선택 시에만 오피넷 일간 가격 data/gas-stations.json 지연 로드, 유종(휘발유·경유·고급휘발유) 선택·가격 낮은순(싼순) 기본 정렬·거리순 토글, 주유소 행(상호·유종별 가격·상표·셀프·주소), 상세(#detail?cat=gas&id=)에 유종별 가격·상표·셀프 여부·주소 복사·네이버/카카오 검색·기준일·출처(한국석유공사 오피넷) 표시, 버전 6.5.
   v6-4: V6.4 — 주변 탭 필터 2안: 점선 '혜택' 칩 제거, 4열 2줄 아이콘 필 그리드(전체·주차장·무료주차·화장실 / 착한가격·공공시설·물품대여), 무료주차 필터로 통합(하단 '무료 주차장만' 버튼 제거), 공공시설(detail)·물품대여(rentdetail) 상세 연결, '지도/목록' 토글 활성 버튼 초록 배경+흰 글씨 강조, 버전 6.4.
   v6-3: V6.3 — 혜택 탭 12개 중분류를 2열×6행 가로 카드(기존 SVG 아이콘·틴트 유지 + 제목·1줄 설명)로 변경, 카테고리 안쪽 상단에 대상·혜택·사용법 3줄 요약 박스(금액·기준 변동 안내 포함) 추가, 공식 포털이 지역 직링크를 지원하지 않는 문화누리·스포츠강좌·에너지바우처·아이돌봄 목록/상세에 시설명·주소 복사 버튼('복사했어요')과 지역 선택 길잡이 박스·'공식 신청·조회 포털 ↗' 버튼 추가, 버전 6.3.
   v6-2: V6.2 — 혜택 탭 소문 스타일 네모 타일 그리드(마감 임박 강조 배너 + 12개 중분류 4×3)+중분류 하위 목록 화면(뒤로가기 히스토리), 지도 범위(getBounds)만큼 목록·핀 실시간 갱신(현재 지도 범위 · N곳/0곳 안내), 목록 더보기 점진 펼침(10→+20, 최대 60~80, 지도 범위 바뀌면 초기화), 앱 내 방문 기록 히스토리 스택 정리(뒤로가기·시트 닫기·탭 이동·스크롤 복원)+홈 루트 뒤로가기 두 번 종료 가드(2.2초, 토스트), 첫 방문 1회 인트로 팝업(dongnekok.intro.v1), 이용처·착한가격·공공시설 상세 ‘네이버·카카오에서 업체 검색’, 지역 선택에 ‘전국’ 옵션(전국 데이터 스코프), 관심 혜택 알림 안내에서 ‘약 12시간마다’ 부가 문구 제거.
   v6-1: V6.1 첫 진입 위치 설정 UX 완결(첫 진입 중 탭바·상단 지역 드롭다운 숨김, 시·군·구 선택 확인 시트, 위치 확인 시트 확인 버튼·조사·30초 대기) + 화면 이격 전수 수정(상단 헤더 정렬, 홈 지역 칩 중복 제거·분류 칩 1줄, 검색어 잘림, 상세 미니맵 높이·핀, 카카오 ZoomControl → 작은 +/− 버튼·핀치 줌 허용, 다크 지도 필터, 앱 WebView 이중 인셋 해소 html.in-app).
   v6-0: V6.0 3탭(주변·혜택·관심) 전면 단순화 — 홈(통합검색·지역 칩·분류 칩·지도/목록·핀 미니 카드), 혜택 칩 1단(행사·강좌·지원금·공공시설·물품 대여·에너지·문화누리·스포츠·아이돌봄·직업훈련·매뉴얼·사업자·마감 임박), 관심 목록 1개, 설정(지역·내 조건·화면 모드·알림·앱 정보), 내 위치 확인 시트, 좌표 우선 외부 지도 링크, 다크 지도 필터. js/screens-v6.js·v6.css 추가.
   v5-0: V5.0 최종 통합 — 홈(장소나 시설 검색·주변 지도 카드·관심 소식 전체 보기·홈 편집/더 보기), 바로 찾기·마감 임박 혼합 목록(D03), 관심 소식 6주제 초안/취소(D07), 홈 편집(D08), 에너지 사용처 검색·지도(D09), 내 조건 초기화(D10), 착한가격 검색한 메뉴 기준·비교(D04·D17), 이용처 3분할 라우트(D02), 물품 대여 전국 안내(D12). js/screens-v5.js·v5.css 추가.
   v4-7: 지도를 OSM/Leaflet → 카카오맵 JavaScript SDK 로 교체(index.html CSP·dapi.kakao.com 스크립트, js/ui.js ui.mapView = kakao.maps.Map + CustomOverlay 초록 핀 xAnchor .5/yAnchor 1, v4.css .nk-pin·.nk-here). 앱 셸 프리캐시에서 로컬 Leaflet 제거(지도 타일·SDK는 외부 도메인이라 캐시하지 않음).
   화면(navigation)은 네트워크 우선, 실패하면 캐시된 index.html.
   앱 셸(html·css·js·폰트·아이콘)은 캐시 우선 + 뒤에서 갱신.
   데이터(.json)와 하위 앱(goodprice·public-facilities·local-events)은 캐시하지 않고 네트워크로 바로 보낸다.
   4xx·5xx 오류 응답은 캐시에 넣지 않는다.
   https 배포에서만 등록된다(js/start.js 참고).
   푸시 페이로드: push-hub Worker 가 보낸 {title, body?, url?, tag?} JSON. */
const CACHE = "dongnekok-v6-13";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./v4.css",
  "./v5.css",
  "./v6.css",
  "./js/boot.js",
  "./js/util.js",
  "./js/store.js",
  "./js/data.js",
  "./js/ui.js",
  "./js/screens-core.js",
  "./js/screens-nearby.js",
  "./js/screens-content.js",
  "./js/screens-v41.js",
  "./js/push.js",
  "./js/screens-v5.js",
  "./js/screens-v6.js",
  "./js/shell-v6.js",
  "./js/app.js",
  "./js/start.js",
  "./fonts/Pretendard-Regular.woff2",
  "./fonts/Pretendard-Bold.woff2",
  "./goodprice/icon-192.png",
  "./goodprice/icon-512.png",
  "./goodprice/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html").then((hit) => hit || Response.error()))
    );
    return;
  }

  const scope = new URL(self.registration.scope);
  const url = new URL(req.url);
  /* 카카오맵 SDK(dapi.kakao.com)·타일/이미지(*.daumcdn.net·*.kakaocdn.net) 등
     외부 출처 요청은 여기서 가로채지 않고 브라우저 네트워크로 그대로 보낸다.
     (캐시에 넣으면 도메인 미등록·CORS·쿼터 오류 응답까지 굳어 지도가 깨질 수 있다.) */
  if (url.origin !== scope.origin) return;
  if (!url.pathname.startsWith(scope.pathname)) return;
  const rel = "./" + url.pathname.slice(scope.pathname.length);
  if (!ASSETS.includes(rel) || rel === "./" || rel === "./index.html") return;

  /* V6.0: 셸 자산도 네트워크 우선(최초 1회) — 온라인에서는 항상 새 버전을 받아 구캐시 혼합을 막고,
     오프라인일 때만 캐시로 떨어진다. 캐시 이름이 바뀌면 activate 에서 구버전 캐시를 즉시 지운다. */
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(rel, copy));
        }
        return res;
      })
      .catch(() => caches.match(rel).then((hit) => hit || Response.error()))
  );
});

/* ───────── 웹 푸시 ───────── */
/*  click 시 열 주소. 기본 배포 주소(gonggongmoa-kr.pages.dev)로 적힌 링크를
    이 서비스워커 scope 안 주소로 옮긴다 — arista-network.github.io/alttul-dongne/ 에서도 동작한다. */
function pushTargetUrl(raw){
  const scope = new URL(self.registration.scope);
  let u;
  try { u = new URL(raw || "./", scope.href); } catch (_) { return scope.href; }
  if (u.origin === scope.origin) return u.href;
  if ((u.protocol === "https:" || u.protocol === "http:") && (u.pathname === "/" || u.pathname === "/index.html")){
    return scope.href + (u.search || "") + (u.hash || "");
  }
  return u.href;
}

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (_) { try { d = { body: event.data ? event.data.text() : "" }; } catch (__) { d = {}; } }
  if (!d || typeof d !== "object") d = {};
  const opts = {
    body: d.body || "",
    icon: "./goodprice/icon-192.png",
    badge: "./goodprice/icon-192.png",
    data: { url: d.url || "./" }
  };
  if (d.tag) opts.tag = String(d.tag);
  event.waitUntil(self.registration.showNotification(d.title || "동네콕 새 소식", opts));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = pushTargetUrl(event.notification.data && event.notification.data.url);
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    let all = [];
    try { all = await clients.matchAll({ type: "window", includeUncontrolled: true }); } catch (_) { all = []; }
    for (const c of all){
      if (typeof c.url === "string" && c.url.indexOf(scope) === 0){
        try { if ("navigate" in c) await c.navigate(target); } catch (_) {}
        try { await c.focus(); } catch (_) {}
        return;
      }
    }
    try { await clients.openWindow(target); } catch (_) {}
  })());
});
