#!/usr/bin/env python3
"""Scrive docs/crediti.html: autore e licenza di ogni foto usata in docs/zones.js, presi da Wikimedia Commons.

Da rilanciare quando si cambia una foto: python3 scripts/build_credits.py
"""
import html
import json
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "docs"
API = "https://commons.wikimedia.org/w/api.php?"
FREE = re.compile(r"^(CC0|CC BY(-SA)? |Public domain)", re.I)
# dove Commons ha una frase al posto del nome
AUTHORS = {"Quartiere Coppedé 09.jpg": "Andrea Bertozzi", "Vucciaria.JPG": "Inviaggiocommons", "Catania Park1.jpg": "autore non indicato",
           "Palermo-Politeama-bjs-1 edit.jpg": "Bjs, MrPanyGoff"}


def file_name(path):
    parts = path.split("/")
    name = parts[parts.index("thumb") + 3] if "thumb" in parts else parts[-1]
    return urllib.parse.unquote(name).replace("_", " ")


def photos():
    js = ('const z=require("./zones.js");JSON.stringify([...z.BIG_CITIES.map(c=>[c[0],"",c[2]]),'
          '...Object.entries(z.ZONES).flatMap(([c,q])=>Object.entries(q).map(([k,v])=>[c,k,v[2]]))])')
    rows = json.loads(subprocess.run(["node", "-p", js], cwd=DOCS, capture_output=True, text=True, check=True).stdout)
    return [(city, zone, path) for city, zone, path in rows if path]


def main():
    rows, info = photos(), {}
    foreign = [r for r in rows if "commons/" not in r[2]]
    if foreign:
        sys.exit(f"Foto non di Commons, forse non libere: {foreign}")
    names = sorted({file_name(p) for _, _, p in rows})
    for i in range(0, len(names), 40):
        query = {"action": "query", "titles": "|".join("File:" + n for n in names[i:i + 40]), "prop": "imageinfo", "format": "json",
                 "iiprop": "extmetadata|url", "iiextmetadatafilter": "Artist|LicenseShortName|LicenseUrl"}
        req = urllib.request.Request(API + urllib.parse.urlencode(query), headers={"User-Agent": "aperto-web-app/3.0"})
        with urllib.request.urlopen(req, timeout=60) as r:
            pages = json.load(r)["query"]["pages"].values()
        for p in pages:
            image = p["imageinfo"][0]
            get = lambda k: image["extmetadata"].get(k, {}).get("value", "")
            name = p["title"][5:]
            author = AUTHORS.get(name) or " ".join(html.unescape(re.sub(r"<[^>]+>", " ", get("Artist"))).split())
            if not author or len(author) > 90 or not FREE.match(get("LicenseShortName")):
                sys.exit(f"Da controllare a mano: {name} · {author[:90]!r} · {get('LicenseShortName')}")
            info[name] = (author, get("LicenseShortName"), get("LicenseUrl"), image["descriptionurl"])
        time.sleep(2)
    link = lambda url, text: f'<a href="{html.escape(url)}">{html.escape(text)}</a>' if url.startswith("http") else html.escape(text)
    items = []
    for city, zone, path in rows:
        author, licence, licence_url, page = info[file_name(path)]
        items.append(f"      <li>{link(page, f'{city}, {zone}' if zone else city)}: {html.escape(author)}, {link(licence_url, licence)}</li>")
    page = DOCS / "crediti.html"
    text = page.read_text()
    text = re.sub(r"(<!-- foto -->\n).*?(\s*<!-- /foto -->)", lambda m: m[1] + "\n".join(items) + m[2], text, flags=re.S)
    page.write_text(text)
    print(f"{len(items)} foto, {len(info)} file")


if __name__ == "__main__":
    main()
