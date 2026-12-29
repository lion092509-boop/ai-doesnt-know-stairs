# AI는 계단을 몰라요

AI가 추천한 여행지에서 부모님께 힘든 곳만 덜 걷는 곳으로 바꿔 주는 웹 앱입니다. 기준은 부모님이 쉬지 않고 오르는 층수입니다.

![부모님이 쉬지 않고 몇 층까지 오르세요?](./docs/screenshots/05_floor_question.png)

GenRank.com 개발·영상 공모전 2027 개발 트랙 출품작. AI 추천 데이터 출처: [GenRank.com](https://www.genrank.com/ko-kr/c/places-travel-attractions)

![남산을 검색하면 뜨는 계단 경고와 대신 갈 곳](./docs/screenshots/00_desktop_map_search.png)

## 누가 언제 쓰나

AI에게 여행지를 추천받은 뒤 출발하기 전에 씁니다. 동행을 고르면 결과가 달라집니다.

| 동행 | 걸러 내는 곳 | 먼저 보여 주는 곳 |
|---|---|---|
| 무릎 약한 부모님 | 고른 층수로는 세 번 나눠 올라도 힘든 곳 | 평지 산책로와 실내 |
| 휠체어·유모차 | 출입구 턱, 2층 높이 이상의 경사 | 턱 없는 출입구와 장애인 화장실이 있는 곳 |

## 무엇을 하나

1. **층수 질문**: 부모님이 쉬지 않고 오르는 층수를 먼저 묻습니다. 답은 화면 위에 남아 있고, 바꾸면 추천과 지도, 검색, 코스가 함께 바뀝니다. 고른 층수는 휴대폰에 저장되어 다음에 열 때 그대로 있습니다.
2. **갈 만한 4곳**: 위에는 GenRank.com에서 AI가 추천한 그 도시의 명소를, 아래에는 그중 힘든 곳만 바꾼 4곳을 보여 줍니다. 서울이면 N서울타워(65층 높이)에 X가 붙고 별마당 도서관이 대신 들어갑니다. 서울·수원·인천·강릉·대전·대구·경주·부산·제주를 고를 수 있고, 층수를 바꾸면 바뀌는 곳도 달라집니다. AI 추천이 모자라거나 바꿀 곳이 없으면 전국 무장애 자료에서 입구 턱이 없는 곳을 채웁니다. 큰 버튼으로 그 도시의 지도를 열거나 4곳을 바로 코스로 만듭니다.
3. **계단 지도**: 전국 명소 가운데 갈 만한 곳만 보여 줍니다. 층수를 아는 힘든 명소는 "N서울타워 65층 높이"처럼 띄웁니다. 빨간색은 힘든 곳, 주황색은 쉬엄쉬엄 갈 곳이고, 층수를 바꾸면 색이 바로 바뀝니다. 나머지 힘든 곳과 사진도 설명도 없는 곳은 숨기고, 이름을 검색하면 보여 줍니다.
4. **검색 경고**: 힘든 곳을 검색하면 아파트 몇 층 높이인지, 걸어 오르기에 힘든지, 덜 걷는 길, 같은 목적으로 대신 갈 2곳이 나옵니다.
5. **코스 다시 짜기**: 고른 곳으로 하루 코스를 짭니다. 힘든 곳은 덜 걷는 길을 알려 주거나 35km 안의 덜 힘든 곳으로 바꿔 점심 1시간이 든 한 장짜리 일정으로 만듭니다. 이미지로 저장하거나 단톡방에 공유할 수 있습니다.
6. **장소별 페이지**: 명소 48곳마다 주소가 따로 있습니다. 공유하면 그 장소의 사진과 층수가 미리보기에 뜹니다.

| 장소 목록 | 상세 보기 | 장소별 페이지 |
|---|---|---|
| ![목록](./docs/screenshots/01_place_list.png) | ![상세](./docs/screenshots/02_place_detail.png) | ![장소별 페이지](./docs/screenshots/03_desktop_place_page.png) |

## 휴대폰 화면 디자인

폭 390px 휴대폰을 기준으로 그렸습니다. 아래는 실제 화면입니다.

| 1. 층수를 묻는다 | 2. 힘든 곳만 바꾼다 | 3. 지도로 본다 | 4. 한 장 일정으로 만든다 |
|---|---|---|---|
| ![층수 질문](./docs/screenshots/07_phone_question.png) | ![바꾼 4곳](./docs/screenshots/06_mobile_picks.png) | ![지도](./docs/screenshots/04_mobile_map.png) | ![한 장 일정](./docs/screenshots/08_phone_course.png) |

- **정보 순서**: 한 화면에 할 일은 하나입니다. 층수 질문 화면 맨 아래에는 다음 제목 "AI가 많이 추천한 명소, 몇 층 높이일까요?"가 늘 보여서 내려 볼 것이 있음을 알립니다. 그다음 화면에서는 AI가 추천한 4곳을 작게, 바꾼 4곳을 크게 놓았습니다.
- **그림**: 숫자를 적는 칸 대신 10층 계단 그림을 누르거나 끌어서 층수를 고릅니다. 고른 층에 어르신이 앉습니다.
- **색**: 판정에만 씁니다. 초록은 갈 만한 곳, 주황은 쉬엄쉬엄 갈 곳, 빨강은 힘든 곳이고, 지도와 사진과 표에서 뜻이 같습니다. 버튼은 초록 하나입니다.
- **여백과 모서리**: 화면 왼쪽 끝선은 모든 화면에서 20px, 사진과 버튼의 모서리는 8px입니다. 하나를 고르는 칩만 둥글게 했습니다.
- **글꼴**: Pretendard 하나를 씁니다. 휴대폰에서 읽는 글은 13px 이상(지도 위 지명은 제외), 누르는 버튼은 높이 40px 이상입니다. "박물/관"처럼 이름이 중간에서 끊기지 않게 줄 바꿀 자리를 정했고, 위쪽 "큰 글씨"로 글자를 키울 수 있습니다.
- **크기에 맞춤**: 360, 390, 430, 768, 1280px에서 가로로 넘치는 화면이 없는 것을 확인했습니다.

기준값은 [`src/styles/tokens.css`](./src/styles/tokens.css), 휴대폰 배치는 [`src/styles/phone.css`](./src/styles/phone.css)에 있습니다.

## 늦거나, 없거나, 끊겼을 때

화면이 비거나 멈춘 것처럼 보이지 않게, 상황마다 무슨 일인지와 다음에 누를 것을 알립니다. 안내는 모두 [`src/components/StatusNotice.tsx`](./src/components/StatusNotice.tsx) 하나로 그리고, 모양은 [`src/styles/notice.css`](./src/styles/notice.css)에 있습니다.

| 느린 응답 | 빈 결과 | 자료 요청 실패 | 앱을 못 받았을 때 |
|---|---|---|---|
| ![받는 중 안내](./docs/screenshots/09_notice_slow.png) | ![목록에 없는 곳 안내](./docs/screenshots/10_notice_empty.png) | ![실패 안내와 다시 받기](./docs/screenshots/11_notice_failed.png) | ![앱을 못 받은 안내](./docs/screenshots/12_notice_boot.png) |

| 상황 | 화면에 뜨는 말 | 이어서 할 일 | 코드 |
|---|---|---|---|
| 전국 장소 자료가 3초 넘게 안 옴 | "전국 장소를 받는 중이에요" | 기다리는 동안 추천 4곳은 그대로 봄 | `src/App.tsx` (`placesStatus`) |
| 전국 장소 자료를 못 받음 | "전국 장소를 받지 못했어요" | 다시 받기 | `src/App.tsx` (`placesStatus`) |
| 자료가 오기 전에 코스 짜기를 누름 | "다 받으면 바로 이어져요" | 받으면 코스가 저절로 열리고, 실패하면 다시 받기 | `src/App.tsx` (`withPlaces`) |
| 찾는 곳이 목록에 없음 | "목록에 없어요" | 전국 지도에서 찾기, 전체 명소 보기 | `src/App.tsx`, `src/components/SpotMapView.tsx` |
| 지도 검색 API가 늦거나 실패함 | "높이를 재고 있어요", "지도 검색에 연결하지 못했어요" | 다시 찾기 | `src/App.tsx` (`liveLoading`, `liveFailed`) |
| 도로 지도 서버가 모두 막힘 | "도로 지도를 못 받아 경계만 보여요" | 시·군·구 경계 지도로 계속 쓰거나 다시 받기 | `src/components/SpotMapView.tsx` (`tilesFailed`) |
| 장소 사진 자료를 못 받음 | "사진을 받지 못했어요" | 다시 받기 | `src/components/PlaceMediaView.tsx` |
| 쓰는 중에 인터넷이 끊김 | "인터넷이 끊겼어요" | 받아 둔 장소와 코스는 계속 봄 | `src/utils/useOffline.ts` |
| 앱 파일이 늦거나 실패함 | "층수 고르는 화면을 받지 못했어요" | 첫 HTML의 명소 높이를 보거나 다시 받기 | `index.html` (`#boot-notice`) |

GenRank.com API는 앱이 도는 동안 부르지 않고 `scripts/refresh-genrank.mjs`가 미리 받아 저장합니다. 요청이 많다는 응답(429)이면 기다렸다가 다섯 번까지 다시 부르고, 끝내 못 받은 순위에는 원래 측정 주를 그대로 표시합니다.

## 데이터에서 찾은 것

2026년 10월 25일부터 12월 27일까지 10주 동안 AI 서비스 8개의 답변에서 국내 여행지 1,200여 곳이 11,000번 넘게 추천됐습니다. 주, 질문, AI, 장소가 같으면 한 번으로 세고 축제, 숙소, 맛집, 쇼핑, 해외는 뺐습니다. GenRank.com이 발표한 수치가 아니라 API로 받은 답변을 이 앱에서 직접 센 값입니다. 1,200여 곳의 계단을 모두 확인한 것은 아닙니다. 많이 추천된 곳부터 근거를 찾고 있고, 못 찾은 산은 "확인 전"이라고 적습니다.

같은 10주의 관광 명소, 문화, 유네스코, 국립공원 답변 1,224개도 살펴봤습니다.

- 계단이나 휠체어, 유모차로 다니기 어떤지 말한 답변은 28개(2.3%)입니다.
- 오르막이나 체력 이야기까지 넓게 세도 67개(5.5%)입니다.

낱말이 나온 자리를 Claude가 하나씩 읽고 "계단식 폭포"처럼 다니기와 상관없는 말을 뺐습니다. 등산할 산, 섬, 해변을 물은 답변은 세지 않았습니다. 산은 AI도 오르막을 자주 말합니다. 분야별 수는 `src/data/aiCounts.json`에 있습니다.

그래서 AI 추천은 GenRank.com에서 가져오고, 부모님과 갈 만한지는 공공 무장애 데이터와 지형 고도로 확인해 힘든 곳만 바꿉니다.

## 사용한 GenRank.com API

모두 `https://www.genrank.com/api/v2` 아래의 GET 요청이고 `language=ko`를 씁니다.

| 경로 | 쓰는 곳 |
|---|---|
| `/runs` | 새 측정 주 확인 |
| `/categories/{key}/rankings` | 카테고리별 명소 순위와 점수 |
| `/categories/{key}/questions` | 카테고리의 질문 목록 |
| `/questions/{slug}/results` | AI별 답변 원문, 추천한 명소, 인용 출처 |
| `/entities/search` | 명소를 GenRank.com 항목과 연결 |
| `/entities/{id}/overview` | 100위 밖 명소의 순위 |

카테고리: `places-travel-attractions`, `places-cultural`, `places-travel-unesco`, `places-travel-parks`

응답은 `src/data/`에 저장해 두고 화면은 저장본만 읽습니다. 지금 저장본은 2026년 12월 20일 주 측정값이고, API 키를 넣고 `npm run refresh:genrank`를 실행하면 새 측정 주로 바뀝니다. 순위마다 측정 주를 함께 저장하므로, 갱신하지 못한 순위에는 원래 측정 주가 그대로 표시됩니다. 이름이 같아도 다른 곳인 순위(부산 송정해수욕장, 그리스 산토리니 등)는 GenRank.com 장소 설명의 지역과 대조해 뺐습니다(`scripts/fix-genrank-places.py`).

## 실행 방법

API 키 없이 실행됩니다. Node.js 22가 필요합니다.

```bash
npm install
npm run build
npm run preview
```

GenRank.com 데이터를 새로 받을 때만 키가 필요합니다. 키는 환경변수로만 읽고 화면 코드에는 들어가지 않습니다.

```bash
GENRANK_API_KEY=... npm run refresh:genrank
```

편의시설 정보를 새로 받을 때는 공공데이터포털에서 받은 키를 씁니다.

```bash
TOUR_API_KEY=... node scripts/collect-visitkorea.mjs
```

`npm run build`는 앱을 빌드한 뒤 장소 48개, 카테고리 4개, 질문 1개, 전체 목록 1개의 정적 페이지와 `sitemap.xml`을 만듭니다. 페이지에 적히는 사이트 주소는 `SITE_URL`, GitHub Actions의 저장소 이름, `package.json`의 `homepage` 순서로 정합니다.

## 심사 기준과 코드

| 심사 항목 (각 10점) | 구현 | 파일 |
|---|---|---|
| 독창성 | AI가 추천한 곳을 부모님이 오르는 층수로 검사해 힘든 곳만 바꿈 | `src/utils/firstPicks.ts`, `src/utils/climb.ts`, `src/components/FirstPicks.tsx` |
| 데이터의 새 쓰임 | AI 추천 순위에 전국 무장애 편의시설과 지형 고도를 결합. AI 답변 1,224개 중 계단이나 휠체어, 유모차 이야기를 한 답변을 분야별로 셈 | `src/components/WeekRanks.tsx`, `src/utils/bfPlaces.ts`, `src/data/` |
| 사용자와 문제 | 부모님, 휠체어·유모차 동행 두 가지로 기준을 나눔 | `src/utils/hiddenSpots.ts` |
| 핵심 기능 | 검색 경고, 대신 갈 곳, 코스 재설계 | `src/utils/courseEngine.ts`, `src/components/PasteCheckerModal.tsx`, `src/components/HardPlaceNotices.tsx` |
| 디자인과 만듦새 | 폰(390px) 먼저 설계: 계단 그림에서 층수를 고르고, 2x2 사진과 큰 버튼 2개로 이어짐. 색은 초록(갈 만함), 주황(쉬엄쉬엄), 빨강(힘듦) 셋, 큰 글씨 모드. 위 "휴대폰 화면 디자인"에 화면 사진 | `src/styles/tokens.css`, `src/styles/phone.css`, `src/components/FloorQuestion.tsx`, `src/components/FirstPicks.tsx` |
| 검색 노출 | 내용이 담긴 첫 HTML, 페이지별 제목·설명·대표 이미지, 장소·카테고리·질문별 주소 | `src/pages/`, `scripts/prerender.mjs` |
| GenRank.com 연결 | 순위마다 측정 주와 GenRank.com 원문 링크, 한 주 전 순위 | `src/components/WeekRanks.tsx`, `src/utils/week.ts`, `scripts/refresh-genrank.mjs` |
| 안정성 | 키 없는 정적 빌드. 자료가 늦으면 받는 중, 못 받으면 실패 안내와 다시 받기, 검색 결과가 없으면 없다고 안내. 지도 서버가 막히면 예비 서버로 넘어가고, 그것도 막히면 알림. 위 "늦거나, 없거나, 끊겼을 때"에 상황별 표 | `src/components/StatusNotice.tsx`, `src/App.tsx`, `index.html`, `src/components/SpotMapView.tsx`, `.github/workflows/` |
| 확산 2개 항목 | 장소별 공유 주소와 미리보기 이미지 | `src/pages/renderSite.tsx`, `public/og/` |

## AI 도구를 쓴 범위

- Claude Code, Antigravity: 코드 작성, 화면 문구 초안, 데이터 정리, 검수
- 사람이 한 일: 주제와 대상 결정, 기능과 화면 방향 결정, 결과 확인과 수정 지시
- 앱이 실행되는 동안에는 AI를 부르지 않습니다. 화면의 AI 추천 순위와 답변은 GenRank.com이 측정한 값입니다.

## 가져다 쓴 것

| 이름 | 쓴 곳 | 라이선스 |
|---|---|---|
| [React](https://react.dev/) | 화면 | MIT |
| [Vite](https://vite.dev/) | 빌드 | MIT |
| [Leaflet](https://leafletjs.com/) | 지도 | BSD-2-Clause |
| [Lucide](https://lucide.dev/) | 아이콘 | ISC |
| [Pretendard](https://github.com/orioncactus/pretendard) | 글꼴 | OFL-1.1 |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | 지도 배경 | ODbL |
| [southkorea-maps](https://github.com/southkorea/southkorea-maps), [seoul-maps](https://github.com/southkorea/seoul-maps) | 전국 지도의 시·군·구 경계(통계청 자료) | 자유 이용, Apache-2.0 |

## 데이터 출처

- AI 추천 순위와 답변: [GenRank.com](https://www.genrank.com/ko-kr/c/places-travel-attractions)
- 명소 편의시설: [한국관광공사 무장애 여행정보 오픈API](https://www.data.go.kr/data/15101897/openapi.do)(공공데이터포털 15101897, 2026년 12월 27일에 받음). 48곳 가운데 47곳이 있고, 고수동굴은 공식 목록에 없어 "미등록"으로 표시합니다
- 전국 무장애 관광지: [한국문화정보원, 공공데이터포털](https://www.data.go.kr/data/15111386/fileData.do) 파일데이터(2022년 11월 25일). 박람회, 협회, 컨벤션센터처럼 여행지가 아닌 219건은 뺐습니다
- 지형 고도: [Open-Meteo](https://open-meteo.com/), SRTM([AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/))
- 목록에 없는 장소 찾기: [OpenStreetMap Nominatim](https://nominatim.org/). 엔터나 버튼을 눌렀을 때만 한 번 부릅니다
- 명소 사진: [Wikimedia Commons](https://commons.wikimedia.org/). 사진 47장의 저작자, 라이선스, 원본 주소는 [`src/data/photoCredits.json`](./src/data/photoCredits.json)에 있고 장소마다 사진 아래에 표시합니다. 크기를 줄이고 잘라 썼습니다.
- 국립해양박물관과 첫 추천에 넣은 전국 자료 장소, 지도 장소의 사진과 설명: 한국관광공사 무장애 여행정보 오픈API(공공누리 1유형, 3유형). 3유형 사진은 자르지 않고 크기만 줄였습니다. 빈 곳은 한국어 위키백과 글(CC BY-SA 4.0)과 Wikimedia Commons 사진으로 채웠고, 출처는 장소 카드마다 표시합니다([`src/data/placeMedia.json`](./src/data/placeMedia.json)). 자료가 없는 곳은 "아직 사진이 없어요"라고 적습니다

## 갈 수 있는지 정하는 방법

장소의 층수를 부모님이 쉬지 않고 오르는 층수로 나눠, 몇 번에 나눠 오르는지로 판정합니다.

| 나눠 오르는 횟수 | 판정 |
|---|---|
| 1번 | 편하게 오름 |
| 2~3번 | 쉬엄쉬엄 오름 |
| 4번 이상 | 덜 걷는 길이 있으면 그 길로, 없으면 덜 힘든 곳으로 바꿈 |

화면에는 횟수 대신 "편하게", "쉬엄쉬엄", "힘들어요"로 적고, 쉬는 횟수는 자세히 보기에만 적습니다. 해동 용궁사(6층)는 2층이나 3층을 고르면 쉬엄쉬엄, 6층부터는 편하게 갑니다. 하루가 걸리는 등산 코스(설악산, 지리산, 한라산)는 판정 대신 등산 코스라고 알립니다.

버스나 경사로로 가도 오르막이 남는 곳은 "오르막 남음"으로 표시하고, "몇 층 덜 오름" 합계에서 뺍니다. 남은 높이를 확인하지 못했기 때문입니다. 쉬지 않고 1층까지만 오르면 이런 곳은 다른 곳으로 바꿉니다. 대신 추천하는 곳도 출입구 턱이 없는 곳에서만 고릅니다. 3번이라는 기준은 이 앱이 정한 값입니다(`src/utils/climb.ts`).

## 층수를 정한 방법

명소 48곳의 층수는 근거가 있을 때만 적습니다. 한 층은 3m로 계산하고 5층 단위로 어림합니다.

| 근거 | 곳 | 방법 |
|---|---|---|
| 지형 고도 | N서울타워, 북촌 한옥마을, 낙산공원, 수원화성, 감천문화마을, 설악산, 지리산, 한라산, 성산일출봉 | 출발점과 도착점을 정하고 공개 지형 고도(SRTM)와 알려진 해발로 높이차를 계산 |
| 계단 수 | 해동 용궁사 | 108계단, 한 계단 18cm |
| 평지 | 실내와 평지 20곳 | 층수 대신 "평지"로 표시 |
| 근거 없음 | 나머지 18곳 | 숫자를 쓰지 않고 "계단·급경사 많음"처럼 표시. 고수동굴은 자료마다 높이차가 5m, 35m, 50m로 달라 층수를 뺌 |

전국 자료의 언덕과 산 24곳(경포대, 팔공산 갓바위, 북한산 등)은 계단 수나 출발점과 꼭대기의 높이차로 층수를 정했고, 근거 링크를 장소 카드에 답니다([`src/data/lowHills.json`](./src/data/lowHills.json)). 언덕 전체 높이만 알려진 곳은 "많아야 10층"처럼 적습니다.

높이의 근거를 찾지 못한 산은 층수를 적지 않고 "확인 전"으로 표시합니다. 그 밖의 야외 명소는 입구 주변 지형의 높이차(Open-Meteo)로 어림한 값입니다. 가기 전에 현장 안내를 확인하세요. 전국 자료는 출입구의 턱만 확인한 것이라, 첫 추천에서도 "계단 없이"가 아니라 "입구 턱 없음"이라고 적습니다.

