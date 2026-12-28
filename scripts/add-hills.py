"""Writes the low hills of src/data/lowHills.json, whose climb has a source, into bfPlaces.json.

    python scripts/add-hills.py

Safe to run again. A hill the public record already lists keeps its facilities, and only its height is replaced.
"""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src/data"
SIDO = {"경주": ("경북", "경북 경주시"), "제주": ("제주", "제주"), "대구": ("대구", "대구 중구"), "강릉": ("강원", "강원 강릉시"),
        "대전": ("대전", "대전 동구"), "인천": ("인천", "인천 중구")}
# The name on the card, and what to know before going. Both come from the sources in lowHills.json.
CARD = {
    "경주 월성(반월성)": ("월성", "첨성대에서 걸어 올라요. 덜 걷는 길은 확인하지 못했어요"),
    "정방폭포": ("정방폭포", "130계단을 내려갔다가 같은 계단으로 올라와요"),
    "산굼부리": ("산굼부리", "완만한 길이지만 계단이 있어요. 계단 없는 길은 확인하지 못했어요"),
    "아부오름": ("아부오름", "주차장에서 짧고 가파른 계단으로 올라요"),
    "도두봉": ("도두봉", "계단으로 5~10분 올라요. 덜 걷는 길은 확인하지 못했어요"),
    "청라언덕 90계단": ("청라언덕", "90계단을 올라요. 덜 걷는 길은 확인하지 못했어요"),
    "경포대": ("경포대", "누각 입구까지 턱이 없어요"),
    "강릉 남산공원": ("강릉 남산공원", "190계단을 올라요. 덜 걷는 길은 확인하지 못했어요"),
    "자유공원": ("자유공원", "인천역에서 걸을 때 높이예요. 차를 대는 곳에서 남는 오르막은 확인하지 못했어요"),
    "대동하늘공원": ("대동하늘공원", "대동역에서 걸을 때 높이예요. 입구까지 가파른 계단과 오르막이 있어요"),
}

path = DATA / "bfPlaces.json"
data = json.loads(path.read_text(encoding="utf-8"))
items = data["items"]
for hill in json.loads((DATA / "lowHills.json").read_text(encoding="utf-8"))["places"]:
    name, note = hill.get("card") or CARD[hill["name"]]
    lat, lng = round(hill["lat"], 5), round(hill["lng"], 5)
    row = next((p for p in items if p[0] == name and abs(p[4] - lat) < 0.02 and abs(p[5] - lng) < 0.02), None)
    if row is None:
        sido, loc = hill.get("where") or SIDO[hill["region"]]
        row = [name, sido, loc, "유명관광지", lat, lng, 0, None]
        items.append(row)
    climb = {"floors": hill["floors"], "note": note, "intro": hill["intro"].split(". ")[0].rstrip(".") + ".", "sources": hill["sources"]}
    if hill.get("floors_is_max"):
        climb["max"] = True
    row += [None] * (8 - len(row))
    row[8:] = [hill["rise_m"], climb]
    print(name, row[4], hill["floors"], hill["region"])
data["total"] = len(items)
path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
