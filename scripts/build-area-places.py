"""Builds src/data/areaPlaces.json: the flat places the first screen can recommend besides the 48 ranked ones.

    python scripts/build-area-places.py

Run it again after placeMedia.json changes. A place stays in only while the public record confirms a step-free
entrance and at least three facilities, the ground is flat, and it has both a photo and a description.
A hill from lowHills.json stays in once it has a photo.
"""
import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src/data"
INDOOR = {"기타전시/박물관", "미술관", "대형전시/박물관", "전시/기념관", "아쿠아리움/대형수족관", "컨벤션센터", "대형미술관"}
AREAS = {
    "서울": ["서울공예박물관", "서울역사박물관", "대한민국역사박물관", "청계천박물관", "한성백제박물관", "국립고궁박물관"],
    "수원": ["수원화성박물관", "아쿠아플라넷 광교", "국립농업박물관", "철도박물관", "수원박물관", "한국민속촌"],
    "인천": ["송도센트럴파크", "짜장면박물관", "인천도시역사관", "인천나비공원나비생태관", "인천어린이과학관", "부평역사박물관", "자유공원", "국립세계문자박물관"],
    "강릉": ["안목해변", "강릉시립미술관", "커피커퍼박물관", "김시습기념관", "경포대", "강릉 남산공원", "모래시계공원정동진시간박물관", "경포해수욕장"],
    "대전": ["국립중앙과학관", "대전이응노미술관", "대전엑스포아쿠아리움", "천연기념물센터", "화폐박물관", "대동하늘공원", "한밭수목원"],
    "대구": ["국립대구박물관", "대구미술관", "대구아쿠아리움", "향촌문화관", "청라언덕", "디아크문화관", "대구방짜유기박물관", "팔공산 갓바위", "앞산전망대"],
    "경주": ["경주동궁과월지", "우양미술관", "한국대중음악박물관", "동리목월문학관", "월성"],
    "부산": ["국립부산과학관", "부산시민공원", "부산어촌민속관", "스포원파크", "광안리해수욕장", "부산현대미술관"],
    "제주": ["해녀박물관", "빛의벙커", "제주해양동물박물관", "제주별빛누리공원", "정방폭포", "산굼부리", "아부오름", "도두봉"],
}
CENTER = {"강릉": (37.77, 128.9), "수원": (37.28, 127.01), "제주": (33.47, 126.75)}
LABEL = {"앞산전망대": "앞산 전망대", "송도센트럴파크": "송도 센트럴파크", "경주동궁과월지": "동궁과 월지",
         "인천나비공원나비생태관": "인천나비공원", "대전이응노미술관": "이응노미술관", "오월드": "대전 오월드", "모래시계공원정동진시간박물관": "정동진시간박물관"}

# 2022년 자료에 없어 따로 확인한 곳의 근거.
BASIS = {"국립세계문자박물관": "https://access.visitkorea.or.kr/ms/detail.do?cotId=bcc113ae-3118-4b61-b4ea-2cc0cc533896"}

places = json.loads((DATA / "bfPlaces.json").read_text(encoding="utf-8"))["items"]
media = json.loads((DATA / "placeMedia.json").read_text(encoding="utf-8"))
out = {}
for area, names in AREAS.items():
    out[area] = []
    for name in names:
        rows = [p for p in places if p[0] == name]
        if area in CENTER:
            rows.sort(key=lambda p: abs(p[4] - CENTER[area][0]) + abs(p[5] - CENTER[area][1]))
        row = rows[0]
        m = media.get(f"{row[0]}|{row[4]}", {})
        flags = row[6]
        rank = {"rank": [row[7][3], row[7][0]]} if row[7:8] and row[7] else {}
        climb = row[9] if len(row) > 9 else None
        if climb:
            if not m.get("photo"):
                print("뺌", area, name, "사진 없음")
                continue
            out[area].append({"name": name, "lat": row[4], "lng": row[5], "label": LABEL.get(name, name), "loc": row[2], "cat": row[3], "text": climb["intro"],
                              "climb": climb, **rank, **{k: m[k] for k in m if k not in ("text", "textFrom", "textUrl")}})
            continue
        floors = 0 if row[3] in INDOOR else (row[8] if len(row) > 8 else None)
        first = re.match(r".+?(?<!\d)[.!?](?=\s|$)", m.get("text", ""))
        if not (flags & 1 and bin(flags & 15).count("1") >= 3 and m.get("photo") and first):
            print("뺌", area, name, flags, floors, bool(m.get("photo")), bool(first))
            continue
        out[area].append({"name": name, "lat": row[4], "lng": row[5], "label": LABEL.get(name, name), "loc": row[2], "cat": row[3],
                          **({"slope": round(floors / 3)} if floors and round(floors / 3) else {}), **rank, **({"basis": BASIS[name]} if name in BASIS else {}),
                          "text": first.group(0), **{k: m[k] for k in m if k not in ("text",)}})
(DATA / "areaPlaces.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
for a, r in out.items():
    print(a, len(r), [(x["label"], x.get("slope"), x.get("rank"), x["loc"], x.get("photo"), x.get("whole")) for x in r])
    for x in r: print("   ", x["text"][:110])
