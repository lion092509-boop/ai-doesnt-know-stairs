"""Finds the Wikimedia Commons original of each photo in public/photos and records its author and licence.

    python scripts/find-photo-credits.py      (needs Pillow and network access to Commons)

Searches Commons by place name, compares picture fingerprints, and writes src/data/photoCredits.json.
Photos without a confident match are listed at the end; replace those instead of guessing an author.
"""
import html, io, json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
API = "https://commons.wikimedia.org/w/api.php?"
UA = {"User-Agent": "stairs-map-photo-credits/1.0"}
MAX_DISTANCE = 24  # of 256 bits
SURE_DISTANCE = 6  # the same picture, stop looking


def fetch(url):
    for wait in (0, 5, 20, 60):
        time.sleep(wait + 0.3)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                data = r.read()
            if data.startswith(b'{"error"'):  # Commons reports a busy search with HTTP 200
                raise OSError(data[:120])
            return data
        except OSError as e:
            error = e
    raise error


def fingerprint(image, ratio):
    w, h = image.size
    cw, ch = (int(h * ratio), h) if w / h > ratio else (w, int(w / ratio))
    x, y = (w - cw) // 2, (h - ch) // 2
    p = list(image.convert("L").crop((x, y, x + cw, y + ch)).resize((17, 16)).getdata())
    return sum((p[r * 17 + c] > p[r * 17 + c + 1]) << (r * 16 + c) for r in range(16) for c in range(16))


def candidates(words):
    seen = set()
    for word in words:
        q = {"action": "query", "format": "json", "generator": "search", "gsrnamespace": 6, "gsrlimit": 50,
             "gsrsearch": f"{word} filetype:bitmap", "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": 330}
        pages = json.loads(fetch(API + urllib.parse.urlencode(q))).get("query", {}).get("pages", {})
        for p in sorted(pages.values(), key=lambda p: p.get("index", 0)):
            if p.get("imageinfo") and p["title"] not in seen:
                seen.add(p["title"])
                yield p["title"], p["imageinfo"][0]


def text(meta, key):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", meta.get(key, {}).get("value", "")))).strip()


spots = json.loads((ROOT / "src/data/spots.json").read_text(encoding="utf-8"))
known = ROOT / "src/data/photoCredits.json"
out, missing = (json.loads(known.read_text(encoding="utf-8")) if known.exists() else {}), []
for spot in spots:
    if spot["id"] in out:  # 16 were confirmed by eye from Wikipedia articles; delete an entry to look it up again
        continue
    photo = Image.open(ROOT / "public/photos" / f"{spot['id']}.jpg")
    ratio = photo.width / photo.height
    mine = fingerprint(photo, ratio)
    words = list(dict.fromkeys([spot["name"], *spot["aliases"], *sys.argv[1:]]))
    best = None
    failed = 0
    try:
        for title, info in candidates(words):
            try:
                image = Image.open(io.BytesIO(fetch(info.get("thumburl") or info["url"])))
                d = bin(mine ^ fingerprint(image, ratio)).count("1")
            except Exception as e:
                failed += 1
                print(spot["id"], "ERROR", title, e)
                continue
            if best is None or d < best[0]:
                best = (d, title, info)
                if d <= SURE_DISTANCE:
                    break
    except Exception as e:
        failed += 1
        print(spot["id"], "ERROR", e)
    if best and best[0] <= MAX_DISTANCE:
        meta = best[2]["extmetadata"]
        out[spot["id"]] = {"file": best[1], "author": text(meta, "Artist"), "license": text(meta, "LicenseShortName"),
                           "license_url": text(meta, "LicenseUrl"), "source": best[2]["descriptionurl"]}
        print(spot["id"], spot["name"], best[0], out[spot["id"]]["author"], out[spot["id"]]["license"])
    else:
        missing.append(f"{spot['id']} {spot['name']} (가장 가까운 거리 {best[0] if best else '-'}, 확인 실패 {failed})")
        print(missing[-1])
(ROOT / "src/data/photoCredits.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
print("찾지 못함:", len(missing), *missing, sep="\n")
