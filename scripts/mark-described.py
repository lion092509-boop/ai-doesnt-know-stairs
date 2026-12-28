"""Marks the places of bfPlaces.json that have a photo or a text in placeMedia.json.

    python scripts/mark-described.py

Run it after placeMedia.json changes. Unmarked places stay off the map and the list until someone searches for them.
"""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "src/data"
MARK = 10

path = DATA / "bfPlaces.json"
data = json.loads(path.read_text(encoding="utf-8"))
media = json.loads((DATA / "placeMedia.json").read_text(encoding="utf-8"))
marked = 0
for row in data["items"]:
    del row[MARK:]
    entry = media.get(f"{row[0]}|{row[4]}", {})
    has_climb = len(row) > 9 and row[9]
    if entry.get("photo") or entry.get("text") or has_climb:
        row += [None] * (MARK - len(row)) + [1]
        marked += 1
path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"{marked} of {len(data['items'])}")
