"""Collects a photo and an introduction for the places in bfPlaces.json from the Korea Tourism
Organization's official open API (data.go.kr 15101897, KorWithService2).

    TOUR_API_KEY=... python scripts/collect-place-media.py OUT_DIR [EARLIER_DIR ...]      (needs Pillow)

Writes OUT_DIR/tour_list.json (every registered place), OUT_DIR/media.json (the matched ones)
and OUT_DIR/img/<contentid>.webp. It can be stopped and run again: finished work is kept.
Texts and photos already in an EARLIER_DIR are skipped, and the places most likely to be shown come first.
The key is read from the environment only and never printed.
"""
import html, io, json, math, os, re, sys, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

KEY = urllib.parse.unquote(os.environ.get("TOUR_API_KEY", "").strip())
BASE = os.environ.get("TOUR_API_BASE", "https://apis.data.go.kr/B551011/KorWithService2")
ROOT = Path(__file__).resolve().parent.parent
TYPES = {"12": "관광지", "14": "문화시설", "28": "레포츠"}
WIDTH = 640


class QuotaReached(Exception):
    pass


def get(url):
    error = None
    for _ in range(3):
        try:
            with urllib.request.urlopen(url, timeout=40) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429:
                raise QuotaReached from None
            error = f"HTTP {e.code}"
        except OSError as e:
            error = type(e).__name__
    raise RuntimeError(error)


def call(path, **params):
    q = {"serviceKey": KEY, "MobileOS": "ETC", "MobileApp": "StairsMap", "_type": "json", **params}
    raw = get(f"{BASE}/{path}?{urllib.parse.urlencode(q)}").decode("utf-8", "replace")
    try:
        response = json.loads(raw)["response"]
    except (ValueError, KeyError):
        if "LIMITED_NUMBER" in raw or "quota" in raw.lower():
            raise QuotaReached from None
        raise RuntimeError(f"{path}: {raw[:160].replace(KEY, '***')}") from None
    if response["header"]["resultCode"] != "0000":
        raise RuntimeError(f"{path}: {response['header']['resultMsg']}")
    body = response["body"]
    items = (body.get("items") or {}).get("item") or [] if body.get("items") else []
    return items if isinstance(items, list) else [items], int(body.get("totalCount") or 0)


def norm(s):
    return re.sub(r"[^0-9A-Za-z가-힣]", "", re.sub(r"\([^)]*\)|\[[^\]]*\]", "", s or "")).lower()


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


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


def load_list(out):
    file = out / "tour_list.json"
    if file.exists():
        return json.loads(file.read_text(encoding="utf-8"))
    rows = []
    for kind in TYPES:
        page, total = 1, 1
        while (page - 1) * 1000 < total:
            items, total = call("areaBasedList2", contentTypeId=kind, numOfRows=1000, pageNo=page, arrange="A")
            rows += [{"id": str(i["contentid"]), "type": kind, "title": clean(i["title"]), "addr": clean(i.get("addr1")),
                      "lat": float(i["mapy"] or 0), "lng": float(i["mapx"] or 0),
                      "image": i.get("firstimage") or "", "license": i.get("cpyrhtDivCd") or ""} for i in items]
            page += 1
        print(TYPES[kind], total)
    file.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return rows


def match(places, rows):
    """The same name within 3 km, one name inside the other within 500 m, or a spelling variant."""
    for r in rows:
        r["key"] = norm(r["title"])
    found = {}
    for index, place in enumerate(places):
        name, lat, lng = norm(place[0]), place[4], place[5]
        best = None
        for r in rows:
            if abs(r["lat"] - lat) > 0.03 or abs(r["lng"] - lng) > 0.04 or not r["key"]:
                continue
            distance = km(lat, lng, r["lat"], r["lng"])
            same = r["key"] == name
            inside = min(len(name), len(r["key"])) >= 3 and (name in r["key"] or r["key"] in name)
            if (same and distance <= 3) or (inside and distance <= 0.5) or similar(name, r["key"], distance):
                rank = (not same, distance)
                if best is None or rank < best[0]:
                    best = (rank, r)
        if best:
            found[index] = best[1]
    return found


def main():
    if not KEY or len(sys.argv) < 2:
        sys.exit("TOUR_API_KEY와 저장할 폴더가 필요해요.")
    out = Path(sys.argv[1])
    (out / "img").mkdir(parents=True, exist_ok=True)
    rows = load_list(out)
    places = json.loads((ROOT / "src/data/bfPlaces.json").read_text(encoding="utf-8"))["items"]
    found = match(places, rows)
    earlier = {}
    for folder in map(Path, sys.argv[2:]):
        for cid, entry in json.loads((folder / "media.json").read_text(encoding="utf-8")).items():
            earlier[cid] = (bool(entry.get("overview")), (folder / "img" / f"{cid}.webp").exists())

    def rank(index):
        place = places[index]
        ranked = len(place) > 7 and bool(place[7])
        return -ranked, -bin(place[6] & 15).count("1")

    todo = list({found[i]["id"]: found[i] for i in sorted(found, key=rank)}.values())
    todo = [r for r in todo if not earlier.get(r["id"], (False,))[0] or (r["image"] and not earlier[r["id"]][1])]
    extra = out / "extra_ids.json"  # {"name|latitude": contentid} for places that are not in bfPlaces.json
    if extra.exists():
        wanted = set(json.loads(extra.read_text(encoding="utf-8")).values())
        todo = [r for r in rows if r["id"] in wanted] + [r for r in todo if r["id"] not in wanted]
    print(f"공식 목록 {len(rows)}곳 (사진 {sum(bool(r['image']) for r in rows)}), "
          f"우리 {len(places)}곳 가운데 {len(found)}곳 일치(새로 받을 곳 {len(todo)}), 그 가운데 사진 {sum(bool(r['image']) for r in found.values())}")

    file = out / "media.json"
    done = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
    stopped, failed = False, []

    def work(r):
        nonlocal stopped
        entry = done.get(r["id"]) or {k: r[k] for k in ("title", "addr", "type", "image", "license", "lat", "lng")}
        try:
            if "overview" not in entry and not stopped and not earlier.get(r["id"], (False,))[0]:
                items, _ = call("detailCommon2", contentId=r["id"])
                entry["overview"] = clean(items[0].get("overview")) if items else ""
            picture = out / "img" / f"{r['id']}.webp"
            if r["image"] and not picture.exists() and not earlier.get(r["id"], (False, False))[1]:
                im = Image.open(io.BytesIO(get(r["image"].replace("http://", "https://")))).convert("RGB")
                im.thumbnail((WIDTH, WIDTH))
                im.save(picture, "WEBP", quality=72)
        except QuotaReached:
            stopped = True
        except Exception as e:
            failed.append(f"{r['title']}: {str(e).replace(KEY, '***')[:100]}")
        return r["id"], entry

    with ThreadPoolExecutor(6) as pool:
        for n, (cid, entry) in enumerate(pool.map(work, todo), 1):
            done[cid] = entry
            if n % 100 == 0:
                file.write_text(json.dumps(done, ensure_ascii=False), encoding="utf-8")
                print(n, "/", len(todo), flush=True)
    for index, r in found.items():
        if r["id"] not in done:
            continue
        done[r["id"]].setdefault("places", [])
        if places[index][0] not in done[r["id"]]["places"]:
            done[r["id"]]["places"].append(places[index][0])
    file.write_text(json.dumps(done, ensure_ascii=False), encoding="utf-8")
    print(f"설명 {sum(bool(e.get('overview')) for e in done.values())}, 사진 파일 {len(list((out / 'img').glob('*.webp')))}, "
          f"실패 {len(failed)}, 하루 한도 도달 {stopped}")
    print("\n".join(failed[:20]))


main()
