"""Finds openly licensed photos and introductions for the places in bfPlaces.json on Wikidata,
Korean Wikipedia and Wikimedia Commons.

    python scripts/collect-wiki-media.py OUT_DIR      (needs Pillow; no key)

Writes OUT_DIR/wiki_items.json, OUT_DIR/wiki_media.json and OUT_DIR/img/<Q id>.webp.
A place matches an item only when the names are the same and they are within 3 km.
"""
import html, io, json, math, re, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
UA = {"User-Agent": "stairs-map-photo-credits/1.0"}
SPARQL = """SELECT ?item ?ko ?coord ?img ?article WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point(%s %s)"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point(%s %s)"^^geo:wktLiteral . }
  ?item rdfs:label ?ko . FILTER(LANG(?ko) = "ko")
  OPTIONAL { ?item wdt:P18 ?img }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://ko.wikipedia.org/> }
}"""


def get(url):
    error = None
    for wait in (0, 5, 20, 60):
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=70) as r:
                return r.read()
        except OSError as e:
            error = e
    raise RuntimeError(str(error))


def ask(host, **params):
    return json.loads(get(f"https://{host}/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "formatversion": 2, **params})))


def norm(s):
    return re.sub(r"[^0-9A-Za-z가-힣]", "", re.sub(r"\([^)]*\)|\[[^\]]*\]", "", s or "")).lower()


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()


def km(a, b, c, d):
    r = math.pi / 180
    h = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def load_items(out):
    file = out / "wiki_items.json"
    if file.exists():
        return json.loads(file.read_text(encoding="utf-8"))
    items = {}
    for lat in range(33, 39):
        for lng in range(125, 131):
            q = SPARQL % (lng, lat, lng + 1, lat + 1)
            data = json.loads(get("https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": q, "format": "json"})))
            for b in data["results"]["bindings"]:
                point = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", b["coord"]["value"])
                if not point:
                    continue
                qid = b["item"]["value"].rsplit("/", 1)[1]
                items.setdefault(qid, {
                    "id": qid, "title": b["ko"]["value"], "lng": float(point[1]), "lat": float(point[2]),
                    "file": urllib.parse.unquote(b["img"]["value"].rsplit("/", 1)[1]) if "img" in b else "",
                    "article": urllib.parse.unquote(b["article"]["value"].rsplit("/", 1)[1]).replace("_", " ") if "article" in b else ""})
        print("위도", lat, len(items), flush=True)
    rows = list(items.values())
    file.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return rows


def main():
    out = Path(sys.argv[1])
    (out / "img").mkdir(parents=True, exist_ok=True)
    by_name = {}
    for r in load_items(out):
        by_name.setdefault(norm(r["title"]), []).append(r)
    places = json.loads((ROOT / "src/data/bfPlaces.json").read_text(encoding="utf-8"))["items"]
    found = {}
    for p in places:
        near = [(km(p[4], p[5], r["lat"], r["lng"]), r) for r in by_name.get(norm(p[0]), []) if r["file"] or r["article"]]
        near = sorted((x for x in near if x[0] <= 3), key=lambda x: x[0])
        if near:
            found.setdefault(near[0][1]["id"], {**near[0][1], "places": []})["places"].append(p[0])
    rows = list(found.values())
    print(f"일치 {len(rows)}곳, 사진 {sum(bool(r['file']) for r in rows)}, 문서 {sum(bool(r['article']) for r in rows)}", flush=True)

    texts = [r for r in rows if r["article"]]
    for i in range(0, len(texts), 20):
        part = texts[i:i + 20]
        data = ask("ko.wikipedia.org", prop="extracts", exintro=1, explaintext=1, exlimit=20, titles="|".join(r["article"] for r in part))["query"]
        got = {p["title"]: p.get("extract", "") for p in data["pages"]}
        for r in part:
            r["overview"] = clean(got.get(r["article"]))
    photos = [r for r in rows if r["file"]]
    for i in range(0, len(photos), 40):
        part = photos[i:i + 40]
        data = ask("commons.wikimedia.org", prop="imageinfo", iiprop="url|extmetadata", iiurlwidth=640, titles="|".join("File:" + r["file"] for r in part))["query"]
        got = {p["title"][5:]: p["imageinfo"][0] for p in data["pages"] if p.get("imageinfo")}
        for r in part:
            info = got.get(r["file"].replace("_", " "))
            if info:
                meta = {k: clean(v.get("value") if isinstance(v.get("value"), str) else "") for k, v in info["extmetadata"].items()}
                r["photo"] = {"author": meta.get("Artist", "")[:120], "license": meta.get("LicenseShortName", ""),
                              "licenseUrl": meta.get("LicenseUrl", ""), "source": info["descriptionurl"], "thumb": info.get("thumburl", "")}

    failed = []

    def save(r):
        target = out / "img" / f"{r['id']}.webp"
        if target.exists() or not r.get("photo", {}).get("thumb"):
            return
        try:
            im = Image.open(io.BytesIO(get(r["photo"]["thumb"]))).convert("RGB")
            im.thumbnail((640, 640))
            im.save(target, "WEBP", quality=72)
        except Exception as e:
            failed.append(f"{r['title']}: {str(e)[:80]}")

    with ThreadPoolExecutor(2) as pool:
        list(pool.map(save, rows))
    (out / "wiki_media.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    print(f"설명 {sum(bool(r.get('overview')) for r in rows)}, 사진 파일 {len(list((out / 'img').glob('*.webp')))}, 실패 {len(failed)}")
    print("\n".join(failed[:20]))


main()
