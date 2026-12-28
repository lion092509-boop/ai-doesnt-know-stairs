"""Adds the mountains AI recommends most to src/data/lowHills.json. Run it before add-hills.py.

    python scripts/add-mountains.py

The climb is the summit height minus the height of the place people start from. Where no source gives the start,
it is the ground height of the subway station in SRTM. Estimates are not used.
"""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src/data"
SRTM = "https://s3.amazonaws.com/elevation-tiles-prod/skadi/N37/N37E{}.hgt.gz"
SEOUL = "https://en.wikipedia.org/wiki/List_of_mountains_in_Seoul"
# name, area, (sido, loc), lat, lng, start, start_m, summit, summit_m, note, intro, sources
ROWS = [
    ("북한산국립공원", "서울", ("경기", "경기 고양시 덕양구"), 37.67542, 126.96883, "북한산우이역", 68, "백운대", 836.5, "북한산우이역에서 백운대까지 걸어 오를 때 높이예요", "서울 북쪽에 바위 봉우리가 이어진 국립공원.", [SEOUL, SRTM.format(127)]),
    ("도봉산", "서울", ("서울", "서울 도봉구"), 37.6987, 127.0154, "도봉산역", 36, "자운봉", 739.5, "도봉산역에서 꼭대기까지의 높이예요", "북한산국립공원 안에 있는 바위산.", [SEOUL, SRTM.format(127)]),
    ("관악산자연공원", "서울", ("서울", "서울 관악구"), 37.46516, 126.94449, "관악산역", 55, "연주대", 632, "관악산역에서 연주대까지 걸어 오를 때 높이예요", "서울 남쪽에 있는 바위산.", [SEOUL, SRTM.format(126)]),
    ("인왕산", "서울", ("서울", "서울 종로구"), 37.586, 126.9581, "독립문역", 55, "인왕산 정상", 338.2, "독립문역에서 꼭대기까지의 높이예요", "한양도성 성곽이 지나는 바위산.", [SEOUL, "https://mediahub.seoul.go.kr/archives/2007699", SRTM.format(126)]),
    ("아차산", "서울", ("서울", "서울 광진구"), 37.5716, 127.1036, "아차산역", 41, "아차산 정상", 287, "아차산역에서 꼭대기까지의 높이예요", "한강이 내려다보이는 서울 동쪽의 산.", [SEOUL, SRTM.format(127)]),
    ("응봉산", "서울", ("서울", "서울 성동구"), 37.5483, 127.0297, "응봉역", 20, "팔각정", 95.4, "응봉역에서 팔각정까지의 높이예요. 계단으로 올라요", "봄에 개나리가 산을 덮는 한강 옆 언덕.", ["https://mediahub.seoul.go.kr/archives/2007482", SRTM.format(127)]),
    ("덕유산국립공원", "무주", ("전북", "전북 무주군"), 35.90088, 127.7752, "설천봉(곤도라 내리는 곳)", 1520, "향적봉", 1614, "곤도라에서 내려 향적봉까지 20분쯤 걸어 오르는 높이예요", "곤도라를 타고 오르는 설경 명소.", ["https://www.telltrip.com/domestic-travel/deogyusan-winter-scenery/"]),
    ("소백산국립공원", "단양", ("충북", "충북 단양군"), 36.95847, 128.48046, "죽령 주차장", 689, "비로봉", 1439.5, "죽령에서 비로봉까지의 높이예요", "봄 철쭉과 겨울 눈꽃으로 알려진 산.", ["https://www.imaeil.com/page/view/2026061016343286441"]),
    ("오대산국립공원", "평창", ("강원", "강원 홍천군"), 37.7954, 128.47923, "상원사 입구", 900, "비로봉", 1563, "상원사에서 비로봉까지의 높이예요. 월정사 전나무숲길로 가면 꼭대기까지 오르지 않아요", "월정사와 상원사가 있는 국립공원.", ["https://m.seoul.co.kr/news/2009/12/31/20091231021006"]),
    ("계방산", "평창", ("강원", "강원 평창군"), 37.7286, 128.4661, "운두령", 1089, "계방산 정상", 1577, "운두령에서 꼭대기까지의 높이예요", "겨울 눈꽃 산행으로 알려진 산.", ["https://m.seoul.co.kr/news/2009/08/27/20090827020003"]),
    ("선자령", "평창", ("강원", "강원 평창군"), 37.7228, 128.745, "옛 대관령휴게소", 840, "선자령 정상", 1157, "옛 대관령휴게소에서 꼭대기까지의 높이예요. 오르막은 완만해요", "풍력발전기가 늘어선 백두대간 언덕.", ["https://twig24.com/news/lifestyle/trip/2024/01/05/20240105014001"]),
    ("함백산", "태백", ("강원", "강원 태백시"), 37.1611, 128.9206, "만항재", 1330, "함백산 정상", 1573, "만항재에서 꼭대기까지의 높이예요", "야생화로 알려진 만항재 옆의 산.", ["https://kormedi.com/1189675/", "https://www.segye.com/newsView/20260117501078"]),
]
path = DATA / "lowHills.json"
data = json.loads(path.read_text(encoding="utf-8"))
names = {r[0] for r in ROWS}
data["places"] = [p for p in data["places"] if p["name"] not in names]
for name, region, where, lat, lng, start, start_m, end, end_m, note, intro, sources in ROWS:
    rise = round(end_m - start_m)
    data["places"].append({
        "name": name, "region": region, "card": [name, note], "where": list(where), "lat": lat, "lng": lng,
        "start": {"name": start, "elev": start_m}, "end": {"name": end, "elev": end_m}, "rise_m": rise, "floors": round(rise / 3),
        "basis": "elevation", "intro": intro, "sources": sources,
    })
    print(name, rise, round(rise / 3))
path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
