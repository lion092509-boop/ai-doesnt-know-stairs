"""Checks which GenRank place each rank in bfPlaces.json belongs to, and fixes the ones that only share a name.

    python scripts/fix-genrank-places.py

GenRank's place pages say where a place is. The ranks below were read against those pages on 2026-12-28.
Run it after bfPlaces.json is rebuilt from the public record, then run build-area-places.py.
"""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src/data"
CULTURE, BEACH, SIGHT = "박물관·미술관·문화", "해변·바다", "관광 명소"

# (이름, 시도 시군구의 앞부분): GenRank의 같은 이름은 다른 곳이다.
NOT_THE_SAME = {
    ("송정해수욕장", "강원"): "부산의 해변",
    ("산토리니", "제주"): "그리스의 섬",
    ("롯데월드어드벤처", "부산"): "서울의 놀이공원",
    ("명사십리해수욕장", "전남 신안"): "완도의 해변",
    ("국립민속박물관", "경기"): "서울 본관",
    ("국립현대미술관", ""): "어느 관인지 적혀 있지 않음",
}

# GenRank에 다른 이름으로 있는 곳. 12월 20일 주 순위. 점수는 받아 두지 않았다.
RANKS = {
    ("경포해수욕장", "강원 강릉"): [1, None, "강릉-경포대해수욕장", BEACH],
    ("신지명사십리해수욕장", "전남 완도"): [61, None, "완도-신지-명사십리해수욕장", BEACH],
    ("국립현대미술관", "서울 중구"): [17, None, "국립현대미술관-덕수궁관", CULTURE],
    ("서울대공원국립현대미술관", "경기 과천"): [30, None, "국립현대미술관-과천관", CULTURE],
    ("경주동궁과월지", "경북 경주"): [16, None, "동궁과-월지", SIGHT],
    ("한밭수목원", "대전"): [58, None, "한밭수목원", CULTURE],
    ("대전이응노미술관", "대전"): [115, None, "대전-이응노-미술관", CULTURE],
    ("인천어린이과학관", "인천"): [171, None, "인천어린이과학관", CULTURE],
}

# 2022년 자료에는 개관 예정으로만 있다. 2023년 6월에 문을 열었다.
# 입구까지 경사로, 휠체어 대여, 장애인 화장실, 주차장: https://access.visitkorea.or.kr/ms/detail.do?cotId=bcc113ae-3118-4b61-b4ea-2cc0cc533896
OPENED = {"국립세계문자박물관(2023년예정)": ("국립세계문자박물관", 1 | 2 | 4 | 8)}

path = DATA / "bfPlaces.json"
media_path = DATA / "placeMedia.json"
places = json.loads(path.read_text(encoding="utf-8"))
media = json.loads(media_path.read_text(encoding="utf-8"))
for row in places["items"]:
    if row[0] in OPENED:
        old = f"{row[0]}|{row[4]}"
        row[0], row[6] = OPENED[row[0]]
        if old in media:
            media[f"{row[0]}|{row[4]}"] = media.pop(old)
    for (name, where), why in NOT_THE_SAME.items():
        if row[0] == name and row[2].startswith(where) and len(row) > 7 and row[7]:
            print("뺌", row[2], name, row[7][0], why)
            row[7] = None
    for (name, where), rank in RANKS.items():
        if row[0] == name and row[2].startswith(where):
            row += [None] * (8 - len(row))
            row[7] = rank
            print("붙임", row[2], name, rank[0], rank[3])
places["genrank_matched"] = sum(1 for row in places["items"] if len(row) > 7 and row[7])
path.write_text(json.dumps(places, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
media_path.write_text(json.dumps(media, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(places["genrank_matched"])
