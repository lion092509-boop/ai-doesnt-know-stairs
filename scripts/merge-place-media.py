"""Builds src/data/placeMedia.json and public/places from what the two collect-*-media scripts saved.

    python scripts/merge-place-media.py WIKI_DIR TOUR_DIR [TOUR_DIR ...]

The tourism organization's photo and text come first, Wikimedia fills the gaps.
"""
import json, math, re, shutil, sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KOGL = {"Type1": ("공공누리 1유형", "https://www.kogl.or.kr/info/licenseType1.do", False),
        "Type3": ("공공누리 3유형", "https://www.kogl.or.kr/info/licenseType3.do", True)}


def norm(s):
    return re.sub(r"[^0-9A-Za-z가-힣]", "", re.sub(r"\([^)]*\)|\[[^\]]*\]", "", s or "")).lower()


def km(a, b, c, d):
    r = math.pi / 180
    h = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


KINDS = re.compile("국립|시립|군립|도립|공립|구립|공원|박물관|미술관|갤러리|기념관|전시관|휴양림|수목원|식물원|체험관|문학관|유원지|관광지")


def similar(a, b, distance):
    """Spelling variants of one place: beaches written two ways, or almost the same name at the same spot."""
    beach = re.compile("해수욕장$|해변$|해안$")
    if beach.search(a) and beach.search(b):
        return distance <= 1.5 and beach.sub("", a) == beach.sub("", b)
    if distance > 0.15:
        return False
    core = KINDS.sub("", a), KINDS.sub("", b)
    pairs = [{s[i:i + 2] for i in range(len(s) - 1)} for s in (a, b)]
    alike = 2 * len(pairs[0] & pairs[1]) / max(1, len(pairs[0]) + len(pairs[1]))
    return (core[0] == core[1] and len(core[0]) >= 2) or alike >= 0.7


def shorten(text, limit=150):
    """The first sentences that fit, never cut in the middle of one."""
    text = re.sub(r"\s*\([^()]*\)", "", text or "").strip()
    out = ""
    for s in re.findall(r".+?(?<!\d)[.!?](?=\s|$)", text):
        if out and len(out) + len(s) > limit:
            break
        out += s
        if len(out) > limit:
            break
    return out.strip() if len(out) <= limit * 2 else ""


def tour_matches(places, media):
    """Same name within 3 km. A name inside the other counts within 500 m, for the closest place only."""
    grid = {}
    for cid, m in media.items():
        grid.setdefault((round(m["lat"] * 20), round(m["lng"] * 20)), []).append((cid, norm(m["title"]), m))
    exact, loose = {}, {}
    for i, p in enumerate(places):
        name, a, b = norm(p[0]), round(p[4] * 20), round(p[5] * 20)
        near = [(km(p[4], p[5], m["lat"], m["lng"]), cid, key) for x in (-1, 0, 1) for y in (-1, 0, 1)
                for cid, key, m in grid.get((a + x, b + y), []) if key]
        same = sorted(n for n in near if n[2] == name and n[0] <= 3)
        if same:
            exact[i] = same[0][1]
            continue
        inside = sorted(n for n in near if (n[0] <= 0.5 and min(len(name), len(n[2])) >= 3 and (name in n[2] or n[2] in name)) or similar(name, n[2], n[0]))
        if inside and (inside[0][1] not in loose or inside[0][0] < loose[inside[0][1]][0]):
            loose[inside[0][1]] = (inside[0][0], i)
    taken = set(exact.values())
    exact.update({i: cid for cid, (_, i) in loose.items() if cid not in taken})
    return exact


places = json.loads((ROOT / "src/data/bfPlaces.json").read_text(encoding="utf-8"))["items"]
target = ROOT / "public/places"
shutil.rmtree(target, ignore_errors=True)
target.mkdir(parents=True)
wiki_dir, *tour_dirs = map(Path, sys.argv[1:])
table = [{} for _ in places]


def use_photo(folder, name, entry, info):
    source = folder / "img" / f"{name}.webp"
    if "photo" in entry or not source.exists():
        return
    shutil.copyfile(source, target / source.name)
    entry.update(photo=source.name, **{k: v for k, v in info.items() if v})


def use_tour(folder, cid, m, entry, name):
    text = shorten(m.get("overview"))
    if text and "text" not in entry:
        entry.update(text=text, textFrom="tour")
    if m["license"] in KOGL:
        # A name that differs is shown, so a photo of the wider site is never passed off as this place.
        author = "한국관광공사" if norm(m["title"]) == norm(name) else f"한국관광공사 〈{m['title']}〉"
        license, url, whole = KOGL[m["license"]]
        use_photo(folder, cid, entry, {"author": author, "license": license, "licenseUrl": url, "whole": whole})


extra = {}
for folder in tour_dirs:
    media = json.loads((folder / "media.json").read_text(encoding="utf-8"))
    for i, cid in tour_matches(places, media).items():
        use_tour(folder, cid, media[cid], table[i], places[i][0])
    for wanted in tour_dirs:
        file = wanted / "extra_ids.json"
        for key, cid in (json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}).items():
            if cid in media:
                use_tour(folder, cid, media[cid], extra.setdefault(key, {}), key.split("|")[0])

rows = json.loads((wiki_dir / "wiki_media.json").read_text(encoding="utf-8"))
wiki = {}
for r in rows:
    for name in r["places"]:
        wiki.setdefault(name, []).append(r)
for i, p in enumerate(places):
    near = sorted(((km(p[4], p[5], r["lat"], r["lng"]), r["id"], r) for r in wiki.get(p[0], [])), key=lambda x: x[:2])
    if not near or near[0][0] > 3:
        continue
    r, entry = near[0][2], table[i]
    text = shorten(r.get("overview"))
    if text and "text" not in entry:
        entry.update(text=text, textFrom="wiki", textUrl="https://ko.wikipedia.org/wiki/" + r["article"].replace(" ", "_"))
    photo = r.get("photo")
    if photo and photo["license"]:
        use_photo(wiki_dir, r["id"], entry, {"author": photo["author"], "license": photo["license"],
                                             "licenseUrl": photo["licenseUrl"], "photoUrl": photo["source"]})

out = {f"{p[0]}|{p[4]}": e for p, e in zip(places, table) if e}
out.update({key: e for key, e in extra.items() if e})
(ROOT / "src/data/placeMedia.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
state = Counter(("사진" if "photo" in e else "-") + ("설명" if "text" in e else "-") for e in table)
print(len(places), dict(state), "사진 파일", len(list(target.iterdir())),
      f"{sum(f.stat().st_size for f in target.iterdir()) / 1e6:.0f}MB")
left = Counter(p[3] for p, e in zip(places, table) if not e)
print("둘 다 없음:", left.most_common(12))
