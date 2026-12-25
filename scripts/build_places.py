#!/usr/bin/env python3
"""Genera docs/places.json, i dati usati dalla web app.

Fonte: OpenStreetMap (Overpass API, nessuna chiave) per tutto il Comune di Milano.
I locali curati a mano (MilanoLocali/Resources/locali.json) arricchiscono la scheda
con descrizione, tag, prezzo e Instagram SOLO se il locale si ritrova in OpenStreetMap;
gli altri finiscono in data/curati-da-verificare.json e non compaiono nell'app.
Se manca Instagram lo si cerca nel sito del locale (risultati in data/instagram-dai-siti.json)
e poi nelle altre sedi con lo stesso nome e lo stesso sito.

Uso:
  python3 scripts/build_places.py                 # scarica e genera
  python3 scripts/build_places.py --input f.json  # usa una risposta Overpass salvata
  python3 scripts/build_places.py --no-sites      # non visita i siti, usa i profili già trovati
"""
import argparse
import html
import ipaddress
import json
import math
import re
import socket
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CURATED = ROOT / "MilanoLocali/Resources/locali.json"
OUT = ROOT / "docs/places.json"
REPORT = ROOT / "data/curati-da-verificare.json"
SITES = ROOT / "data/instagram-dai-siti.json"
OVERPASS = "https://overpass-api.de/api/interpreter"
MIN_PLACES = 4000  # sotto questa soglia la risposta è incompleta: non sovrascrivere

QUERY = """[out:json][timeout:150];
area["boundary"="administrative"]["admin_level"="8"]["name"="Milano"]->.m;
(
  nwr["amenity"~"^(restaurant|bar|cafe|pub|fast_food|food_court|ice_cream)$"]["name"](area.m);
  nwr["shop"~"^(pastry|bakery|confectionery)$"]["name"](area.m);
);
out tags center;"""

ZONES = {
    "Navigli": (45.4506, 9.1700), "Brera": (45.4728, 9.1869),
    "Porta Venezia": (45.4740, 9.2025), "Isola": (45.4883, 9.1889),
    "Tortona": (45.4540, 9.1631), "NoLo": (45.4930, 9.2170),
    "Centrale": (45.4862, 9.2046), "Duomo": (45.4641, 9.1919),
    "Moscova": (45.4796, 9.1870), "Lambrate": (45.4793, 9.2380),
    "Città Studi": (45.4753, 9.2259), "Loreto": (45.4861, 9.2143),
    "Chinatown": (45.4820, 9.1745), "Sempione": (45.4765, 9.1705),
    "Porta Romana": (45.4540, 9.2000), "Ticinese": (45.4570, 9.1810),
    "Repubblica": (45.4800, 9.1985), "Corvetto": (45.4400, 9.2220),
    "Bovisa": (45.5030, 9.1590), "Washington": (45.4630, 9.1570),
    "Niguarda": (45.5140, 9.1920), "Greco": (45.5020, 9.2110),
}
ZONE_MAX_M = 1100
OTHER_ZONE = "Altre zone"

DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
_DAY = r"(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)"
_DAYSEL = rf"{_DAY}(?:\s*[-,]\s*{_DAY})*"
_TIME = r"\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}"
_GROUP = re.compile(
    rf"\s*(?P<days>{_DAYSEL})?\s*:?\s*(?P<val>{_TIME}(?:\s*,\s*{_TIME})*|off|closed|unknown)\s*(?:,|$)"
)


def _expand_days(sel):
    out = []
    for part in re.split(r"\s*,\s*", sel):
        ends = re.split(r"\s*-\s*", part)
        if len(ends) == 1:
            out.append(ends[0])
        elif len(ends) == 2 and "PH" not in ends:
            i, j = DAYS.index(ends[0]), DAYS.index(ends[1])
            while True:
                out.append(DAYS[i])
                if i == j:
                    break
                i = (i + 1) % 7
        else:
            raise ValueError(sel)
    return out


def _clean_range(text):
    a, b = re.split(r"\s*-\s*", text.strip())
    ah, am = map(int, a.split(":"))
    bh, bm = map(int, b.split(":"))
    if ah > 23 or am > 59 or bm > 59 or bh > 30 or (bh * 60 + bm) > 30 * 60:
        raise ValueError(text)
    if bh * 60 + bm == 0:
        bh = 24
    if bh * 60 + bm > 24 * 60:
        bh -= 24
    if (ah, am) == (bh, bm):
        raise ValueError(text)
    return f"{ah:02d}:{am:02d}-{bh:02d}:{bm:02d}"


def parse_hours(raw):
    """opening_hours -> (7 stringhe Lun-Dom o None=chiuso, festivi).

    festivi: "off", una stringa di orari, o None se non dichiarati.
    Restituisce None se la sintassi non è interpretabile con certezza.
    """
    raw = raw.strip()
    if raw == "24/7":
        return ["00:00-24:00"] * 7, "00:00-24:00"
    week = {d: None for d in DAYS + ["PH"]}
    try:
        for rule in filter(None, (r.strip() for r in raw.split(";"))):
            pos, touched = 0, set()
            while pos < len(rule):
                m = _GROUP.match(rule, pos)
                if not m or m.end() == pos:
                    return None
                pos = m.end()
                days = _expand_days(m["days"]) if m["days"] else list(DAYS)
                val = m["val"]
                for d in days:
                    if val == "unknown":
                        if d != "PH":
                            return None
                        week[d] = None
                    elif val in ("off", "closed"):
                        week[d] = "off"
                    else:
                        times = [_clean_range(t) for t in val.split(",")]
                        # nella stessa regola gli orari si sommano, dopo ";" sostituiscono
                        prev = week[d] if d in touched and week[d] not in (None, "off") else None
                        merged = (prev.split(",") if prev else []) + times
                        week[d] = ",".join(sorted(dict.fromkeys(merged)))
                    touched.add(d)
    except (ValueError, IndexError):
        return None
    hours = [None if week[d] in (None, "off") else week[d] for d in DAYS]
    if not any(hours):
        return None
    return hours, week["PH"]


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


def distance_m(a, b, c, d):
    r = math.radians
    x = math.sin(r(c - a) / 2) ** 2 + math.cos(r(a)) * math.cos(r(c)) * math.sin(r(d - b) / 2) ** 2
    return 12742000 * math.asin(math.sqrt(x))


def zone_for(lat, lon):
    name, dist = min(((z, distance_m(lat, lon, *c)) for z, c in ZONES.items()), key=lambda t: t[1])
    return name if dist <= ZONE_MAX_M else OTHER_ZONE


def categorize(t):
    amenity, shop = t.get("amenity", ""), t.get("shop", "")
    cuisine, name = t.get("cuisine", "").lower(), norm(t.get("name", ""))
    if amenity == "ice_cream" or (amenity in ("cafe", "fast_food") and "ice_cream" in cuisine) or "gelateria" in name:
        return "Gelateria"
    if "pasticceria" in name or shop in ("pastry", "confectionery"):
        return "Pasticceria"
    if not amenity and shop == "bakery":
        return "Panetteria"
    if "burger" in cuisine or "burger" in name or "hamburgheria" in name:
        return "Hamburgheria"
    if "sushi" in cuisine or "sushi" in name:
        return "Sushi"
    if "pizza" in cuisine or "pizzeria" in name:
        return "Pizza"
    if re.search(r"\b(enoteca|vineria|wine|vini|vino)\b", name) or "wine" in cuisine or t.get("bar") == "wine_bar":
        return "Vineria"
    if t.get("cocktails") == "yes" or "cocktail" in name or "cocktail" in cuisine:
        return "Cocktail Bar"
    if amenity == "cafe":
        return "Caffè"
    if amenity == "fast_food":
        return "Street Food"
    if amenity == "pub":
        return "Pub"
    if amenity == "bar":
        return "Bar"
    if re.search(r"\b(osteria|hosteria|trattoria)\b", name):
        return "Osteria"
    return "Ristorante"


CUISINE_IT = {
    "italian": "italiana", "regional": "regionale", "chinese": "cinese", "japanese": "giapponese",
    "indian": "indiana", "mexican": "messicana", "seafood": "pesce", "fish": "pesce", "steak_house": "carne",
    "barbecue": "griglia", "vegetarian": "vegetariano", "vegan": "vegano", "thai": "thailandese",
    "korean": "coreana", "greek": "greca", "spanish": "spagnola", "american": "americana",
    "lebanese": "libanese", "peruvian": "peruviana", "coffee_shop": "caffetteria", "sandwich": "panini",
    "chicken": "pollo", "ice_cream": "gelato", "vietnamese": "vietnamita", "french": "francese",
    "turkish": "turca", "ethiopian": "etiope", "eritrean": "eritrea", "african": "africana",
    "asian": "asiatica", "brazilian": "brasiliana", "pasta": "pasta", "salad": "insalate",
}


def build_tags(t):
    out = []
    for c in re.split(r"[;,]", t.get("cuisine", "")):
        c = c.strip().lower()
        if c:
            out.append(CUISINE_IT.get(c, c.replace("_", " ")))
    if t.get("diet:vegan") in ("yes", "only"):
        out.append("vegano")
    if t.get("diet:vegetarian") in ("yes", "only"):
        out.append("vegetariano")
    if t.get("diet:gluten_free") in ("yes", "only"):
        out.append("senza glutine")
    for key, label in (("outdoor_seating", "dehor"), ("takeaway", "asporto"), ("wheelchair", "accessibile")):
        if t.get(key) == "yes":
            out.append(label)
    return list(dict.fromkeys(out))[:6]


def clean_url(raw):
    raw = (raw or "").split(";")[0].strip()
    if not raw or re.search(r"[\s<>\"'\\]", raw):
        return None
    if not re.match(r"^[a-z][a-z0-9+.-]*:", raw, re.I):
        raw = "https://" + raw.lstrip("/")
    u = urllib.parse.urlsplit(raw)
    return raw if u.scheme.lower() in ("http", "https") and "." in u.netloc else None


def clean_instagram(raw):
    raw = (raw or "").split(";")[0].strip()
    m = re.match(r"^(?:https?://)?(?:www\.|m\.)?instagram\.com/([^/?#]+)", raw, re.I)
    handle = m[1] if m else re.split(r"[/?#]", raw.lstrip("@"))[0]
    if handle.lower() in ("explore", "p", "reel", "stories", "accounts"):
        return None
    return handle if re.fullmatch(r"[A-Za-z0-9_.]{1,30}", handle) else None


def clean_phone(raw):
    p = re.sub(r"[^\d+]", "", re.split(r"[;,/]", raw or "")[0])
    return p if 6 <= len(p) <= 16 else None


def to_place(el):
    t = el.get("tags", {})
    pos = el.get("center", el)
    name = " ".join(t.get("name", "").split())
    if not name or "lat" not in pos:
        return None
    website = clean_url(t.get("website") or t.get("contact:website") or t.get("url"))
    ig = clean_instagram(t.get("contact:instagram") or t.get("instagram"))
    if website and "instagram.com" in website.lower():
        ig, website = ig or clean_instagram(website), None
    p = {
        "id": f"osm-{el['type'][0]}{el['id']}",
        "name": name,
        "zona": zone_for(pos["lat"], pos["lon"]),
        "categoria": categorize(t),
        # a Milano i civici interni sono scritti "6n02": all'utente basta "6"
        "address": " ".join(filter(None, [t.get("addr:street"),
                                          re.sub(r"n\d+$", "", t.get("addr:housenumber", ""))])),
        "latitude": round(pos["lat"], 6),
        "longitude": round(pos["lon"], 6),
        "tags": build_tags(t),
        "instagramHandle": ig,
        "websiteURL": website,
        "phone": clean_phone(t.get("phone") or t.get("contact:phone")),
    }
    raw = t.get("opening_hours")
    if raw:
        parsed = parse_hours(raw)
        if parsed:
            p["hours"], p["holidayHours"] = parsed
        else:
            p["hoursText"] = raw[:200]
    return p


GENERIC = set("ristorante trattoria osteria pizzeria pasticceria gelateria caffe cafe bar milano the di da la il e al del".split())
STREET_TYPES = set("via viale piazza piazzale corso largo vicolo ripa alzaia galleria di del della dei da de la".split())


def street_key(address):
    street = re.split(r"[,(]", address)[0]
    return {w for w in norm(street).split() if w not in STREET_TYPES and not w.isdigit() and len(w) > 2}


def house_number(address):
    m = re.search(r"\b(\d+)", re.sub(r"^\D*?\b(?:XX|II)\b", "", address))
    return m and m[1]


def find_match(cur, places):
    """Stesso nome nella stessa via, oppure nome simile allo stesso civico."""
    cn, cs, best = norm(cur["name"]), street_key(cur["address"]), None
    for p in places:
        pn, ps = norm(p["name"]), street_key(p["address"])
        exact = cn == pn
        d = distance_m(cur["latitude"], cur["longitude"], p["latitude"], p["longitude"])
        same_street = bool(cs and ps) and (cs <= ps or ps <= cs)
        if exact:
            ok = (same_street and d < 3000) or (not ps and d < 700)
        else:
            # le parole generiche o prese dalla via non bastano a riconoscere un locale
            ct, pt = (set(n.split()) - GENERIC - cs - ps for n in (cn, pn))
            ok = (same_street and ct and pt and (ct <= pt or pt <= ct)
                  and house_number(cur["address"]) is not None
                  and house_number(cur["address"]) == house_number(p["address"]))
        if ok:
            score = (not exact, d)
            if best is None or score < best[0]:
                best = (score, p)
    return best and best[1]


def merge_curated(places, curated):
    missing, used = [], set()
    for c in curated:
        m = find_match(c, [p for p in places if p["id"] not in used])
        if not m:
            missing.append({k: c.get(k) for k in ("id", "name", "categoria", "zona", "address")})
            continue
        m["id"] = c["id"]  # conserva i preferiti già salvati
        used.add(c["id"])
        m["categoria"] = c["categoria"]
        # stelle e premi cambiano ogni anno: le frasi che li citano non sono verificabili
        m["description"] = " ".join(x for x in re.split(r"(?<=[.!?])\s+", c["description"])
                                    if not re.search(r"michelin|stell[ae]\b|stellat", x, re.I))
        m["priceRange"] = c["priceRange"]
        m["tags"] = list(dict.fromkeys(c["tags"] + m["tags"]))[:8]
        m["address"] = m["address"] or re.sub(r",\s*Milano$", "", c["address"])
        m["instagramHandle"] = m["instagramHandle"] or clean_instagram(c.get("instagramHandle"))
        m["websiteURL"] = m["websiteURL"] or clean_url(c.get("websiteURL"))
    return missing


# --- Instagram dai siti dei locali ---

NOT_PROFILES = set("p reel reels explore stories accounts tv embed.js about developer legal direct web share".split())
# parole troppo comuni per riconoscere un locale dal nome del profilo
COMMON = GENERIC | set("""milan italia italy official ufficiale restaurant ristoranti pizza food cucina
    gelato sushi burger coffee hotel wine vino cocktail bistrot bistro house casa""".split())


# siti che parlano del locale ma non sono suoi: il profilo linkato è il loro
PORTALS = re.compile(r"(^|\.)(justeat|gamberorosso|thefork|tripadvisor|facebook|deliveroo|glovoapp|ubereats|quandoo"
                     r"|google|superstudiogroup|linktr|paginegialle)\.[a-z.]+$")
ABROAD = re.compile(r"(uk|usa|london|paris|dubai)$", re.I)


def host_of(url):
    return re.sub(r"^www\.", "", (urllib.parse.urlsplit(url or "").hostname or "").lower())


def extract_instagram(page):
    """Profili Instagram linkati in una pagina (anche dentro JSON con le barre "\\/")."""
    page = html.unescape(page).replace("\\/", "/")
    found = {}
    for h in re.findall(r"(?<![\w.-])(?:www\.|m\.)?instagram\.com/([A-Za-z0-9_.]{2,30})(?![\w.%-])", page):
        h = h.rstrip(".")
        if h.lower() not in NOT_PROFILES:
            found.setdefault(h.lower(), h)
    return sorted(found.values())


def resembles(handle, text):
    """Il profilo contiene una parola distintiva del testo, o viceversa."""
    h = re.sub(r"[^a-z0-9]", "", handle.lower())
    words = norm(text).split()
    if any(len(w) >= 4 and w not in COMMON and w in h for w in words):
        return True
    joined = "".join(words)
    rest = h
    for w in sorted(COMMON, key=len, reverse=True):
        rest = rest.replace(w, "") if len(w) >= 4 else rest
    return len(rest) >= 3 and len(h) >= 4 and len(joined) >= 4 and joined not in COMMON and (h in joined or joined in h)


def choose_instagram(handles, name, host, shared_host):
    """Un solo profilo, e che somigli al nome o al dominio; altrimenti è un caso dubbio."""
    if len(handles) != 1 or ABROAD.search(handles[0]):
        return None
    if resembles(handles[0], name):
        return handles[0]
    # portali, hotel e centri commerciali ospitano più locali: lì il dominio non basta
    domain = host.rsplit(".", 1)[0].replace(".", " ")
    return handles[0] if not shared_host and not PORTALS.search(host) and resembles(handles[0], domain) else None


def check_public(url):
    """Gli indirizzi vengono da OpenStreetMap, dove chiunque può scrivere: niente reti private."""
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ("http", "https") or not u.hostname or u.port not in (None, 80, 443):
        raise ValueError("indirizzo non ammesso")
    for info in socket.getaddrinfo(u.hostname, None):
        if not ipaddress.ip_address(info[4][0].split("%")[0]).is_global:
            raise ValueError("indirizzo non pubblico")


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_public(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_instagram(url):
    """Profili trovati nel sito, oppure None se il sito non risponde."""
    try:
        check_public(url)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; milano-web-app/2.0)"})
        with urllib.request.build_opener(SafeRedirect).open(req, timeout=12) as r:
            return extract_instagram(r.read(3_000_000).decode("utf-8", "ignore"))
    except Exception:
        return None


def add_from_sites(places, previous, fetch=fetch_instagram):
    """Completa instagramHandle dai siti; restituisce {sito: profili} da conservare."""
    todo = [p for p in places if p["websiteURL"] and not p["instagramHandle"]]
    urls = sorted({p["websiteURL"] for p in todo})
    with ThreadPoolExecutor(24) as pool:
        results = dict(zip(urls, pool.map(fetch, urls)))
    # sito momentaneamente irraggiungibile: vale quanto trovato la volta prima
    found = {u: (previous.get(u) if r is None else r) for u, r in results.items()}
    names = defaultdict(set)
    for p in places:
        names[host_of(p["websiteURL"])].add(norm(p["name"]))
    for p in todo:
        host = host_of(p["websiteURL"])
        p["instagramHandle"] = choose_instagram(found[p["websiteURL"]] or [], p["name"], host, len(names[host]) > 2)
    return {u: h for u, h in found.items() if h}


def share_between_branches(places):
    """Stesso nome e stesso sito: è la stessa insegna, quindi lo stesso profilo (se è uno solo)."""
    groups = defaultdict(list)
    for p in places:
        if p["websiteURL"]:
            groups[norm(p["name"]), host_of(p["websiteURL"])].append(p)
    n = 0
    for group in groups.values():
        handles = {p["instagramHandle"].lower(): p["instagramHandle"] for p in group if p["instagramHandle"]}
        if len(handles) == 1:
            for p in group:
                if not p["instagramHandle"]:
                    p["instagramHandle"] = next(iter(handles.values()))
                    n += 1
    return n


def download():
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    for attempt in range(5):
        try:
            req = urllib.request.Request(OVERPASS, data=body, headers={"User-Agent": "milano-web-app/2.0"})
            with urllib.request.urlopen(req, timeout=200) as r:
                return json.load(r)
        except Exception as e:  # Overpass è spesso occupato: riprova
            print(f"Tentativo {attempt + 1} fallito: {e}", file=sys.stderr)
            time.sleep(20 * (attempt + 1))
    sys.exit("Overpass non disponibile: dati non aggiornati.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input")
    ap.add_argument("--no-sites", action="store_true")
    args = ap.parse_args()
    data = json.loads(Path(args.input).read_text()) if args.input else download()
    places = [p for p in map(to_place, data.get("elements", [])) if p]
    if len(places) < MIN_PLACES:
        sys.exit(f"Solo {len(places)} locali ricevuti: dati non aggiornati.")
    missing = merge_curated(places, json.loads(CURATED.read_text()))
    previous = json.loads(SITES.read_text()) if SITES.exists() else {}
    before = sum(1 for p in places if p["instagramHandle"])
    sites = add_from_sites(places, previous, (lambda url: None) if args.no_sites else fetch_instagram)
    from_sites = sum(1 for p in places if p["instagramHandle"]) - before
    from_branches = share_between_branches(places)
    places.sort(key=lambda p: p["id"])
    assert len({p["id"] for p in places}) == len(places), "ID duplicati"
    # campi vuoti omessi; una riga per locale, così le differenze in git sono leggibili
    rows = [json.dumps({k: v for k, v in p.items() if v not in (None, "", [])},
                       ensure_ascii=False, separators=(",", ":")) for p in places]
    updated = data.get("osm3s", {}).get("timestamp_osm_base", "")[:10]
    OUT.write_text(f'{{"updated":"{updated}","places":[\n' + ",\n".join(rows) + "\n]}\n")
    REPORT.parent.mkdir(exist_ok=True)
    REPORT.write_text(json.dumps(missing, ensure_ascii=False, indent=2) + "\n")
    SITES.write_text(json.dumps(sites, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    n = lambda f: sum(1 for p in places if f(p))
    print(f"{len(places)} locali · {n(lambda p: p.get('hours'))} con orari · "
          f"{n(lambda p: p.get('hoursText'))} orari solo testo · "
          f"{n(lambda p: p.get('instagramHandle') or p.get('websiteURL'))} con link · "
          f"curati non trovati: {len(missing)}\n"
          f"Instagram: {before} da OpenStreetMap + {from_sites} dai siti + {from_branches} da altre sedi")


if __name__ == "__main__":
    main()
