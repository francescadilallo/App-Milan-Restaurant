#!/usr/bin/env python3
"""Genera docs/data/, i dati usati dalla web app per tutta Italia.

Fonti:
- OpenStreetMap per i locali, dagli estratti giornalieri di Geofabrik (circa 2,3 GB, si leggono con "osmium");
- Overture Maps (dati di Meta, Foursquare e registri delle imprese) per i locali e i contatti che mancano lì;
- confini comunali ISTAT (openpolis/geojson-italy) per sapere in che comune si trovano.

Risultato:
- docs/data/index.json          comuni (nome, provincia, centro, numero di locali) e riquadri esistenti
- docs/data/t/<lat>_<lon>.json  i locali di un riquadro di 0,1 x 0,1 gradi: l'app scarica solo quelli vicini
Questi file non stanno in main: il workflow li conserva nel branch "data", senza storico.

I locali curati a mano (MilanoLocali/Resources/locali.json, solo Milano) arricchiscono la scheda SOLO se
il locale si ritrova in OpenStreetMap; gli altri finiscono in data/cache/curati-da-verificare.json.
Se mancano Instagram o gli orari si cercano nel sito del locale (gli orari con site_hours.py): prima quelli
che possono dare gli orari, poi gli altri mai visti, infine tutti a rotazione in 8 settimane.
Di chi non ha un sito si provano i domini più probabili: valgono solo se riportano il suo numero di telefono.

Uso:
  pip install osmium duckdb                         # una volta sola
  python3 scripts/build_places.py               # scarica e genera
  python3 scripts/build_places.py --raw DIR     # conserva e riusa in DIR gli estratti scaricati
  python3 scripts/build_places.py --no-sites    # non visita i siti, usa i profili già trovati
"""
import argparse
import datetime
import difflib
import html
import ipaddress
import json
import math
import os
import re
import resource
import shutil
import socket
import sys
import tempfile
import time
import zlib
import unicodedata
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import site_hours

ROOT = Path(__file__).resolve().parent.parent
CURATED = ROOT / "MilanoLocali/Resources/locali.json"
PROFILES = ROOT / "scripts/profili.json"  # profili controllati a mano: "places" per id, valgono più delle fonti; "chains" per nome (come lo scrive norm)
FOURSQUARE = ROOT / "scripts/foursquare.json"  # {id: profilo}: da Foursquare OS Places (Apache 2.0), solo dove manca
OUT = ROOT / "docs/data"
CACHE = ROOT / "data/cache"  # non versionata
REPORT = CACHE / "curati-da-verificare.json"  # locali di locali.json non ritrovati
SITES = CACHE / "instagram.json"  # {sito: {"i": profili, "h": orari o null}}; una lista = visto solo per Instagram
GUESSES = CACHE / "siti-indovinati.json"  # {id: sito, o NO_SITE se si è cercato senza trovarlo}
NO_SITE = "-"  # il vecchio "" vuol dire cercato quando si provavano meno indirizzi: si ricerca, per ultimo
COMUNI = CACHE / "comuni.geojson"
COMUNI_URL = "https://raw.githubusercontent.com/openpolis/geojson-italy/master/geojson/limits_IT_municipalities.geojson"
GEOFABRIK = "https://download.geofabrik.de/europe/italy/%s-latest.osm.pbf"
AREAS = ("nord-ovest", "nord-est", "centro", "sud", "isole")
AMENITIES = {"restaurant", "bar", "cafe", "pub", "fast_food", "food_court", "ice_cream"}
SHOPS = {"pastry", "bakery", "confectionery"}
MIN_PLACES = 130_000  # sotto questa soglia i dati sono incompleti: non pubblicare
TRIES = 3  # un sito che non risponde si riprova ai giri successivi, fino a tante volte
WEEKS = 8  # ogni sito già visto si ricontrolla dopo tante settimane
BIG_TOWNS = 60  # le città con più locali: i loro siti si leggono per primi
MAX_VISITS = 20_000  # siti per esecuzione: 25.000 vanno bene, con 40.000 e 100.000 GitHub ha spento la macchina
VISIT_MINUTES = 25   # e comunque non oltre questo tempo: i siti rimasti toccano alla volta dopo
GUESS_MINUTES = 35   # per cercare il sito di chi non ce l'ha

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


def clean_facebook(raw):
    """Il nome o il numero della pagina: "https://www.facebook.com/<questo>"."""
    raw = (raw or "").split(";")[0].strip()
    m = re.match(r"^(?:https?://)?(?:[\w-]+\.)?facebook\.com/(?:pages/[^/?#]+/|people/[^/?#]+/|pg/)?([^/?#]+)", raw, re.I)
    page = m[1] if m else raw.lstrip("@")
    if page.lower() in ("profile.php", "groups", "events", "sharer", "watch", "pages", "people", "search", "p", "story.php"):
        return None
    return page if re.fullmatch(r"[A-Za-z0-9.\-_]{3,100}", page) else None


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
    fb = clean_facebook(t.get("contact:facebook") or t.get("facebook"))
    if website and "facebook.com" in website.lower():
        fb, website = fb or clean_facebook(website), None
    p = {
        "id": f"osm-{el['type'][0]}{el['id']}",
        "name": name,
        "categoria": categorize(t),
        # a Milano i civici interni sono scritti "6n02": all'utente basta "6"
        "address": " ".join(filter(None, [t.get("addr:street"),
                                          re.sub(r"n\d+$", "", t.get("addr:housenumber", ""))])),
        "latitude": round(pos["lat"], 6),
        "longitude": round(pos["lon"], 6),
        "tags": build_tags(t),
        "instagramHandle": ig,
        "websiteURL": website,
        "facebook": fb,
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


def apply_profiles(places, profiles):
    """Mette i dati controllati a mano (Instagram, sito, orari letti sul sito): singoli locali, poi le insegne riconoscibili dal nome che ne sono senza.
    Restituisce gli id che non ci sono più."""
    by_id = {p["id"]: p for p in places}
    for key, profile in profiles["places"].items():
        p = by_id.get(key)
        if p and "instagram" in profile:
            p["instagramHandle"] = clean_instagram(profile["instagram"])
        if p and "website" in profile:  # null: il dominio è scaduto o finito ad altri
            p["websiteURL"] = profile["website"]
        if p and "hours" in profile and not p.get("hours"):  # se una fonte li ha, i suoi restano aggiornati da soli
            p["hours"], p["holidayHours"] = parse_hours(profile["hours"])
            p["hoursText"], p["hoursFrom"] = None, "site"
    for p in places:
        p["instagramHandle"] = p["instagramHandle"] or profiles["chains"].get(norm(p["name"]))
    return [key for key in profiles["places"] if key not in by_id]


# --- Overture Maps ---

OVERTURE = "https://overturemaps-us-west-2.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/"
BEVERAGE = {"wine_bar": {"amenity": "bar", "bar": "wine_bar"}, "cafe": {"amenity": "cafe"}, "tea_room": {"amenity": "cafe"},
            "coffee_shop": {"amenity": "cafe"}, "coffee_roastery": {"amenity": "cafe"}, "bubble_tea_shop": {"amenity": "cafe"},
            "smoothie_juice_bar": {"amenity": "cafe"}, "bakery": {"shop": "bakery"}, "bistro": {"amenity": "restaurant"}}
for _names, _tags in (
        ("cocktail_bar speakeasy lounge", {"amenity": "bar", "cocktails": "yes"}),
        ("pub irish_pub gastropub beer_bar beer_garden brewery", {"amenity": "pub"}),
        ("bar bar_tabac sports_bar dive_bar hotel_bar beach_bar gay_bar hookah_bar tapas_bar", {"amenity": "bar"}),
        ("ice_cream_shop gelato_shop frozen_yogurt_shop", {"amenity": "ice_cream"}),
        ("cupcake_shop dessert_shop pancake_house chocolatier donut_shop", {"shop": "pastry"}),
        ("fast_food_restaurant food_truck_stand doner_kebab_restaurant piadina_restaurant falafel_restaurant "
         "fish_and_chips_restaurant hot_dog_restaurant", {"amenity": "fast_food"}),
        ("sandwich_shop", {"amenity": "fast_food", "cuisine": "sandwich"}), ("diner salad_bar", {"amenity": "restaurant"}),
        ("burger_restaurant", {"amenity": "restaurant", "cuisine": "burger"}), ("steakhouse", {"amenity": "restaurant", "cuisine": "steak_house"})):
    BEVERAGE.update({n: _tags for n in _names.split()})
LEGAL = re.compile(r"[\s,]+(s\.?\s?r\.?\s?l\.?\s?s?\.?|s\.?n\.?c\.?|s\.?a\.?s\.?|s\.?p\.?a\.?)(?=\s|$).*$", re.I)


# registri e Foursquare elencano anche titolari e ditte di altro tipo: senza sito né social, il nome deve parlare di cibo
FOOD = re.compile(r"bar\b|caff|cafe|coffee|pizz|risto|restaurant|trattor|oster|hoster|tavern|locanda|panific|panett|forno|\bpane\b|pasticc|dolc|gelat"
                  r"|crep|pub\b|birr|beer|\bvin[io]\b|enotec|wine|sushi|poke|kebab|doner|burger|panin|piadin|focacc|grill|griglia|brace|bracer"
                  r"|cucin|bistro|buffet|tavola|cibo|food|gusto|sapor|cocktail|lounge|bakery|ramen|wok|agritur|rosticc|frigg|pescat|\bpesce\b", re.I)


def overture_tags(cat):
    """La categoria di Overture con le etichette di OpenStreetMap. None: cantine, gastronomie, mense e simili."""
    if cat in BEVERAGE:
        return dict(BEVERAGE[cat])
    if cat == "cafeteria" or not (cat or "").endswith("restaurant"):
        return None
    cuisine = cat[:-len("restaurant")].strip("_")
    return {"amenity": "restaurant", "cuisine": cuisine if cuisine in CUISINE_IT or cuisine in ("pizza", "sushi", "poke", "ramen") else ""}


def nice_case(s):
    """I registri scrivono tutto maiuscolo: "VIA DEI MILLE 3" -> "Via dei Mille 3"."""
    if s != s.upper():
        return s
    small = {"di", "del", "della", "dei", "degli", "delle", "da", "la", "e", "al", "alla"}
    words = s.lower().split()
    return " ".join(w if i and w in small else w.upper() if re.fullmatch(r"[ivx]{2,},?", w)
                    else re.sub(r"(^|['.(\-/])([^\W\d_])", lambda m: m[1] + m[2].upper(), w) for i, w in enumerate(words))


MAIL = set("""gmail googlemail libero hotmail yahoo ymail virgilio alice tiscali live outlook icloud me msn tin fastwebnet pec legalmail
    arubapec email mail inwind iol aruba gmx teletu vodafone tim katamail interfree supereva poste""".split())
GUESSED = set()  # siti ricavati dalle email: si mostrano solo se rispondono


def site_from_email(email, name):
    """info@trattoriarossi.it: il sito probabile, se il dominio somiglia al nome del locale."""
    host = (email or "").rsplit("@", 1)[-1].strip().lower()
    if not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}", host) or MAIL & set(host.split(".")[:-1]) or not resembles(host.rsplit(".", 1)[0], name):
        return None
    GUESSED.add(f"https://{host}/")
    return f"https://{host}/"


def from_overture(row):
    name = LEGAL.sub("", " ".join((row["name"] or "").split())).strip(" -,")
    tags = overture_tags(row["cat"])
    links = [u for u in (row["websites"] or []) + (row["socials"] or []) if u]
    phone = next(filter(None, map(clean_phone, row["phones"] or [])), None)
    ig = next(filter(None, (clean_instagram(u) for u in links if "instagram.com/" in u.lower())), None)
    fb = next(filter(None, (clean_facebook(u) for u in links if "facebook.com/" in u.lower())), None)
    site = next((u for u in map(clean_url, row["websites"] or []) if u and not PORTALS.search(host_of(u))
                 and "instagram.com" not in host_of(u)), None)
    site = site or site_from_email((row.get("emails") or [None])[0], name)
    if re.match(r"poste italiane|ufficio postale", norm(name)):
        return None
    if not name or not tags or row["confidence"] < (0.6 if row["meta"] else 0.75) or not (phone or ig or fb or site):
        return None
    if not row["meta"] and not (ig or fb or site or FOOD.search(norm(name))):
        return None
    tags["name"] = name
    return {
        "id": "ov-" + row["id"].replace("-", "")[:16], "name": name, "categoria": categorize(tags),
        "address": nice_case(" ".join((row["address"] or "").replace("\\n", " ").split())),
        "latitude": round(row["lat"], 6), "longitude": round(row["lon"], 6), "tags": build_tags(tags),
        "instagramHandle": ig, "websiteURL": site, "facebook": fb, "phone": phone,
    }


def read_overture(folder):
    """Locali italiani non chiusi, prima quelli con una pagina Facebook e più affidabili."""
    import duckdb
    db, path = duckdb.connect(), Path(folder) / "overture.parquet"
    if not path.exists():
        with urllib.request.urlopen(OVERTURE, timeout=60) as r:
            release = max(re.findall(r"release/(\d[^/<]*)/", r.read().decode()))
        print("Overture", release, flush=True)
        db.execute("install httpfs; load httpfs; set s3_region='us-west-2'")
        db.execute(f"""copy (
            select id, names.primary as name, confidence, taxonomy.primary as cat, addresses[1].freeform as address,
                   websites, socials, phones, emails, len(list_filter(sources, lambda s: s.dataset = 'meta')) > 0 as meta,
                   bbox.xmin as lon, bbox.ymin as lat
            from read_parquet('s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*')
            where bbox.xmin between 6.5 and 18.6 and bbox.ymin between 35.4 and 47.2
              and list_contains(taxonomy.hierarchy, 'food_and_drink') and confidence >= 0.6
              and coalesce(addresses[1].country, 'IT') = 'IT' and coalesce(operating_status, 'open') = 'open'
        ) to '{path}.part' (format parquet)""")
        Path(f"{path}.part").rename(path)
    cur = db.execute(f"select * from '{path}' order by meta desc, confidence desc, id")
    cols = [d[0] for d in cur.description]
    while rows := cur.fetchmany(10_000):
        yield from filter(None, (from_overture(dict(zip(cols, r))) for r in rows))


def name_key(p):
    if "_key" not in p:
        n = norm(p["name"])
        core = [w for w in n.split() if w not in GENERIC and len(w) > 1]
        p["_key"] = (n, frozenset(core), "".join(core), (p["phone"] or "")[-9:])
    return p["_key"]


def same_place(a, b):
    """Stesso telefono, stesso nome o nome quasi uguale, a pochi passi."""
    d = distance_m(a["latitude"], a["longitude"], b["latitude"], b["longitude"])
    if d > 400:
        return False
    (na, ca, ja, ta), (nb, cb, jb, tb) = name_key(a), name_key(b)
    if na == nb:
        return True
    if not ca or not cb or d > 150:
        return False
    if ca <= cb or cb <= ca or (ta and ta == tb and ca & cb):
        return True
    short, long = sorted((ja, jb), key=len)
    return (len(short) >= 6 and short in long) or (len(short) >= 5 and difflib.SequenceMatcher(None, ja, jb).ratio() >= 0.88)


def exact_key(p):
    """Stesso nome, via e civico: è lo stesso posto anche se il segnaposto è spostato."""
    number, street = house_number(p["address"]), frozenset(street_key(p["address"]))
    return number and street and (norm(p["name"]), street, number)


def merge_overture(places, extra):
    """Completa i locali già presenti e aggiunge gli altri. Restituisce (completati, aggiunti)."""
    cell = lambda p: (math.floor(p["latitude"] * 250), math.floor(p["longitude"] * 200))  # circa 400 m
    grid, exact = defaultdict(list), defaultdict(list)
    def add(p):
        grid[cell(p)].append(p)
        if exact_key(p):
            exact[exact_key(p)].append(p)
    for p in places:
        add(p)
    filled = added = 0
    for e in extra:
        y, x = cell(e)
        near = [p for dy in (-1, 0, 1) for dx in (-1, 0, 1) for p in grid.get((y + dy, x + dx), ()) if same_place(p, e)]
        near = near or [p for p in exact.get(exact_key(e), ())
                        if distance_m(p["latitude"], p["longitude"], e["latitude"], e["longitude"]) < 3000]
        if near:
            m = min(near, key=lambda p: (name_key(p)[0] != name_key(e)[0],
                                         distance_m(p["latitude"], p["longitude"], e["latitude"], e["longitude"])))
            missing = [k for k in CONTACTS if e[k] and not m[k]]
            m.update({k: e[k] for k in missing})
            filled += bool(missing)
        else:
            places.append(e)
            add(e)
            added += 1
    for p in places:
        p.pop("_key", None)
    return filled, added


CONTACTS = ("address", "instagramHandle", "websiteURL", "facebook", "phone")


def is_twin(a, b):
    """Due schede dello stesso posto: stesso nome a pochi metri, o stesso nome a parte "bar", "ristorante" e simili."""
    d = distance_m(a["latitude"], a["longitude"], b["latitude"], b["longitude"])
    if d > 40 or (a.get("hours") and b.get("hours") and a["hours"] != b["hours"]):
        return False
    names = [norm(re.sub(r"['’`´]", "", p["name"])).split() for p in (a, b)]
    if "".join(names[0]) == "".join(names[1]):
        return True
    cores = ["".join(w for w in n if w not in GENERIC) for n in names]
    if d > 25 or cores[0] != cores[1] or len(cores[0]) < 4 or (a["phone"] and b["phone"] and a["phone"][-9:] != b["phone"][-9:]):
        return False
    return a["categoria"] == b["categoria"] or bool(exact_key(a) and exact_key(a)[1:] == (exact_key(b) or (0,))[1:])


def merge_twins(places):
    """Tiene la scheda più completa e ci aggiunge quello che sa solo l'altra. Restituisce (locali, unioni)."""
    cell = lambda p: (math.floor(p["latitude"] * 2000), math.floor(p["longitude"] * 1500))  # circa 55 m
    richness = lambda p: (bool(p.get("hours")), sum(bool(p.get(k)) for k in CONTACTS), p["id"].startswith("osm-"))
    grid, out = defaultdict(list), []
    for p in sorted(places, key=richness, reverse=True):
        y, x = cell(p)
        twin = next((q for dy in (-1, 0, 1) for dx in (-1, 0, 1) for q in grid.get((y + dy, x + dx), ()) if is_twin(q, p)), None)
        if not twin:
            grid[y, x].append(p)
            out.append(p)
            continue
        twin.update({k: p[k] for k in CONTACTS if p.get(k) and not twin.get(k)})
        if not twin.get("hours") and not twin.get("hoursText") and p.get("hoursText"):
            twin["hoursText"] = p["hoursText"]
        twin["tags"] = list(dict.fromkeys((twin["tags"] or []) + (p["tags"] or [])))[:8]
    return out, len(places) - len(out)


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
    page = re.sub(r"%3f", "?", re.sub(r"%2f", "/", html.unescape(page).replace("\\/", "/"), flags=re.I), flags=re.I)
    found = {}
    for h in re.findall(r"(?<![\w.-])(?:www\.|m\.)?instagram\.com/@?([A-Za-z0-9_.]{2,30})(?![\w.%-])", page):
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


def closeness(handle, name):
    """Quanto un profilo somiglia al nome: identico, o quante parole distintive contiene."""
    h, words = re.sub(r"[^a-z0-9]", "", handle.lower()), norm(name).split()
    joined = "".join(words)
    return 100 if h == joined else sum(len(w) >= 4 and w not in COMMON and w in h for w in words) + (len(joined) >= 5 and joined in h)


def core(text, town):
    """Quel che resta di un nome senza le parole comuni e la città: "Ristorante 81 Fondi" -> "81"."""
    return "".join(w for w in norm(text).split() if w not in COMMON and w not in norm(town).split())


def choose_instagram(handles, name, host, shared_host, town=""):
    """Il profilo che somiglia al nome o, se è l'unico, al dominio; altrimenti è un caso dubbio."""
    flat = lambda s: re.sub(r"[^a-z0-9]", "", norm(s))
    handles = [h for h in handles if not ABROAD.search(h)]
    # accanto al suo il sito può linkare l'agenzia web, uno sponsor, un'altra sede: vale solo se uno somiglia più degli altri
    alike = sorted((h for h in handles if resembles(h, name)), key=lambda h: -closeness(h, name))
    if alike:
        if len(alike) == 1 or closeness(alike[0], name) > closeness(alike[1], name):
            return alike[0]
        # più sedi, o due profili dello stesso locale: decide la città, poi l'indirizzo del sito
        here = [h for h in alike if len(flat(town)) >= 4 and flat(town) in flat(h) and flat(town) not in flat(name)]
        same = [h for h in alike if not shared_host and flat(h) == flat(host.rsplit(".", 1)[0])]
        return here[0] if len(here) == 1 else same[0] if len(same) == 1 and not here else None
    # nomi corti: "MEC Restaurant" è mec.palermo, "Ristorante 81" è 81ristorante
    short = core(name, town)
    if len(short) >= (2 if short.isdigit() else 3) and not shared_host and not PORTALS.search(host):
        same = [h for h in handles if core(re.sub(r"(\d+)", r" \1 ", h), town) == short]
        if len(same) == 1:
            return same[0]
    if len(handles) != 1:
        return None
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


def read_all(r, limit=3_000_000, seconds=25):
    """La pagina, ma senza aspettare all'infinito chi la manda a gocce (o una radio che non finisce mai)."""
    parts, size, end = [], 0, time.monotonic() + seconds
    while size < limit and (part := r.read1(min(65_536, limit - size))):
        parts.append(part)
        size += len(part)
        if time.monotonic() > end:
            raise TimeoutError("pagina troppo lenta")
    return b"".join(parts)


def fetch_page(url, timeout=12):
    """(indirizzo finale, pagina)"""
    check_public(url)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; aperto-web-app/3.0)"})
    with urllib.request.build_opener(SafeRedirect).open(req, timeout=timeout) as r:
        return r.geturl(), read_all(r).decode("utf-8", "ignore")


def is_shallow(url):
    """La home del sito (o quella di una lingua), non la pagina di una sede."""
    return len([x for x in urllib.parse.urlsplit(url).path.split("/") if x]) <= 1


START = time.monotonic()
READER = 5  # aumentarlo quando la lettura dei siti impara qualcosa: si rileggono tutti, un po' per volta
GONE, HOME, LATER = "sparito", "solo la home", "un'altra volta"
_GAMBLING = re.compile(r"\b(casinos?|slots?|betting|jackpot|roulette|blackjack|free spins|giri gratis|scommesse|bookmakers?|poker|judi|gacor|sportsbook)\b")
_FOR_SALE = re.compile(r"domain (?:is|may be) for sale|buy this domain|sito web e in vendita|dominio (?:e )?in vendita|acquista questo dominio|domain has expired|\bdomain name for sale\b")
_MARKET = re.compile(r"(^|\.)(expireddomains|afternic|hugedomains|sedo|sedoparking|dan|bodis|parkingcrew)\.com$")


def is_hijacked(url, final, page):
    """Il dominio non è più del locale: è in vendita, oppure l'ha preso un sito di scommesse."""
    if _MARKET.search(host_of(final)):
        return True
    text = site_hours.plain(page)
    if len(text) < 300 and (_FOR_SALE.search(text) or re.search(r"sedoparking|location\.href\s*=\s*[\"']/lander", page) or _FOR_SALE.search(page[:20_000].lower())):
        return True
    title = norm((re.search(r"<title[^<>]*>([^<]*)", page, re.I) or ["", ""])[1])
    site = re.sub(r"[^a-z0-9]", "", host_of(url).rsplit(".", 1)[0])
    if any(len(w) > 3 and w in site for w in title.split()):
        return False  # si presenta ancora con il suo nome (magari con spam nascosto, o si chiama proprio "Casinò")
    words = _GAMBLING.findall(text)
    return len(words) >= 8 and len(set(words)) >= (2 if _GAMBLING.search(title) else 4)


def is_missing(error):
    return getattr(error, "code", None) in (404, 410)


PHONES = {}  # sito: le ultime cifre del telefono dei locali che lo dichiarano


def visit_site(url):
    """(profili Instagram, orari o None) trovati nel sito, e True se c'è scritto il telefono del locale; None se non risponde; GONE se non c'è più; HOME se resta solo la pagina iniziale."""
    try:
        final, page = fetch_page(url)
    except Exception as e:
        if not is_missing(e):
            return None
        home = urllib.parse.urljoin(url, "/")
        if home.rstrip("/") == url.rstrip("/"):
            return GONE
        try:
            return GONE if is_hijacked(home, *fetch_page(home)) else HOME
        except Exception as e:
            return GONE if is_missing(e) else None
    try:
        if is_hijacked(url, final, page):
            return GONE
        pages = [page]
        # dalla pagina di una sede "contatti" porta agli uffici della catena
        link = site_hours.hours_link(page, final) if is_shallow(final) else None
        if link:
            try:
                pages.append(fetch_page(link)[1])
            except Exception:
                pass  # basta la prima pagina
        handles = next(filter(None, map(extract_instagram, pages)), [])
        if not handles and not is_shallow(final):
            try:
                handles = extract_instagram(fetch_page(urllib.parse.urljoin(final, "/"))[1])
            except Exception:
                pass
        hours = site_hours.site_hours(pages, parse_hours)
        return (handles, hours, True) if hours and any(PHONES.get(url, set()) & site_hours.phones(x) for x in pages) else (handles, hours)
    except Exception:
        return None


def visit_guess(url):
    """Come visit_site, più l'indirizzo che risponde. Un sito ricavato da un'email può non esserci, o essere ancora vuoto."""
    host = host_of(url)
    for u in (f"https://{host}/", f"https://www.{host}/", f"http://{host}/"):
        try:
            final, page = fetch_page(u)
        except Exception:
            continue
        if is_hijacked(u, final, page) or (len(site_hours.plain(page)) < 250 and not extract_instagram(page)):
            return GONE
        found = visit_site(u)
        return (*found[:2], u) if isinstance(found, tuple) else found
    return None


def notice(text):
    """Una riga nel resoconto di GitHub (si legge anche se la macchina si ferma dopo), con la memoria usata."""
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
    print(f"{'::notice::' if os.environ.get('GITHUB_ACTIONS') else ''}{text} · memoria {peak} MB · minuto {(time.monotonic() - START) / 60:.0f}", flush=True)


def resolve(host):
    """False solo se il dominio non esiste; nel dubbio (rete lenta, server in errore) True."""
    try:
        socket.getaddrinfo(host, 443)
    except socket.gaierror as e:
        return e.errno not in (socket.EAI_NONAME, getattr(socket, "EAI_NODATA", socket.EAI_NONAME))
    except (OSError, UnicodeError):
        pass
    return True


def dead_hosts(hosts, alive=resolve):
    """I domini che non esistono più, chiesti due volte."""
    hosts = sorted(hosts)
    dead = hosts
    for _ in range(2):
        with ThreadPoolExecutor(64) as pool:
            dead = [h for h, ok in zip(dead, pool.map(alive, dead)) if not ok]
    if len(dead) > len(hosts) * .4 and len(hosts) > 100:
        print(f"domini: {len(dead)} su {len(hosts)} non trovati, troppi: non mi fido", flush=True)
        return set()
    return set(dead)


def drop_lost_sites(places, sites, dead):
    """Toglie i siti che non sono più del locale; gli orari letti lì non valgono più. I profili Instagram restano."""
    gone = home = 0
    for p in places:
        url = p["websiteURL"]
        if not url:
            continue
        state = sites.get(url, {}).get("x")
        if state == GONE or urllib.parse.urlsplit(url).hostname in dead:
            p["websiteURL"] = None
            if p.pop("hoursFrom", None):
                del p["hours"]
            gone += 1
        elif state == HOME:
            p["websiteURL"] = urllib.parse.urljoin(url, "/")
            home += 1
    return gone, home


def owned_sites(places):
    """I siti che appartengono a un solo locale: gli orari di catene, hotel e centri commerciali non valgono per la singola insegna."""
    by_url, by_host = defaultdict(list), defaultdict(list)
    for p in places:
        if p["websiteURL"]:
            by_url[p["websiteURL"]].append(p)
            by_host[host_of(p["websiteURL"])].append(p)

    def one_spot(group):
        a = group[0]
        return all(distance_m(a["latitude"], a["longitude"], b["latitude"], b["longitude"]) < 400 for b in group)

    out = set()
    for url, group in by_url.items():
        host = host_of(url)
        if one_spot(group) and not PORTALS.search(host) and (not is_shallow(url) or one_spot(by_host[host])):
            out.add(url)
    return out


# scrivono "tutti i giorni 7-20" e d'inverno sono chiusi: dal sito non si capisce
SEASONAL = re.compile(r"\b(bagn[oi]|lido|beach|stabilimento|spiaggia)\b")


def site_matches(p):
    """Il nome del locale si ritrova nell'indirizzo del sito."""
    u = urllib.parse.urlsplit(p["websiteURL"])
    return resembles(host_of(p["websiteURL"]).rsplit(".", 1)[0], p["name"]) or (not is_shallow(p["websiteURL"]) and resembles(u.path, p["name"]))


def due(url, week, seen={}):
    """Il turno di un sito già visitato: una volta sola nella settimana, e subito quella dopo se l'ultima volta mancava qualcosa.
    Chi non ha risposto si riprova già al prossimo giro."""
    if 0 < seen.get("n", 0) < TRIES:
        return True
    if seen.get("w") == week:
        return False
    return "m" in seen or zlib.crc32(url.encode()) % WEEKS == week % WEEKS


def add_from_sites(places, previous, fetch=visit_site, week=0, limit=MAX_VISITS, guess=visit_guess, towns={}, dead=frozenset()):
    """Completa Instagram e orari dai siti; restituisce da conservare
    {sito: {"i": profili, "h": orari, "v": versione che li ha letti, "x": GONE o HOME se la pagina non c'è più,
    "u": indirizzo che risponde, per i siti ricavati dalle email, "t": 1 se c'è scritto il telefono del locale, "w": settimana dell'ultima visita,
    "n": quante volte di fila non ha risposto, "m": 1 se all'ultima visita mancava qualcosa che c'era: si tiene, ma solo fino alla visita dopo}}."""
    previous = {u: v if isinstance(v, dict) else {"i": v} for u, v in previous.items()}
    owned = owned_sites(places)
    no_hours = {p["websiteURL"] for p in places if not p.get("hours") and p["websiteURL"] in owned
                and (site_matches(p) or p.get("phone")) and not SEASONAL.search(norm(p["name"]))}
    PHONES.clear()
    for p in places:
        if p["websiteURL"] in no_hours and p.get("phone"):
            PHONES.setdefault(p["websiteURL"], set()).add(re.sub(r"\D", "", p["phone"])[-8:])
    todo = [p for p in places if p["websiteURL"] and not PORTALS.search(host_of(p["websiteURL"]))]  # anche solo per sapere se c'è ancora
    urls = sorted({p["websiteURL"] for p in todo})
    # quanto è urgente: 0 = può dare gli orari e non si sono cercati, 1 = mai visto, 2 = da ricontrollare, None = non ora
    def turn(u):
        if urllib.parse.urlsplit(u).hostname in dead:
            return None  # il dominio non esiste: inutile provarci
        seen = previous.get(u)
        # letto senza trovare nulla quando non si annotava ("w") se il sito aveva risposto: si riprova
        old = seen is None or seen.get("v") != READER or not (seen.get("i") or seen.get("h") or "x" in seen or "w" in seen)
        return 0 if u in no_hours and old and not (seen or {}).get("h") else 1 if old else 2 if due(u, week, seen) else None
    # prima le città più grandi, poi a giro tra gli altri comuni; i siti solo da ricontrollare restano in fondo
    big = {c for c, _ in Counter(p.get("c") for p in places).most_common(BIG_TOWNS)}
    lines = defaultdict(list)
    town = {p["websiteURL"]: p.get("c") for p in todo}
    for u in sorted(urls, key=lambda u: zlib.crc32(u.encode())):
        if turn(u) is not None:
            lines[turn(u), town[u]].append(u)
    visit = [u for *_, u in sorted((t == 2, c not in big, t, i / math.sqrt(len(line)), zlib.crc32(u.encode()), u) for (t, c), line in lines.items() for i, u in enumerate(line))]
    count = [sum(turn(u) == n for u in visit) for n in range(3)]
    visit_all, visit = visit, visit[:limit]
    print(f"siti: {len(urls)} · orari da cercare {count[0]} · mai visti {count[1]} · da ricontrollare {count[2]}"
          f" · da visitare ora {len(visit)}", flush=True)
    end = time.monotonic() + VISIT_MINUTES * 60
    with ThreadPoolExecutor(48) as pool:
        results = dict(zip(visit, pool.map(lambda u: (guess if u in GUESSED else fetch)(u) if time.monotonic() < end else LATER, visit)))
    results = {u: r for u, r in results.items() if r != LATER}
    left = sum(turn(u) != 2 for u in visit_all) - sum(turn(u) != 2 for u in results)
    silent = sum(r is None for r in results.values())
    empty = lambda v: not v or not (v.get("i") or v.get("h"))
    fresh = sum(isinstance(r, tuple) and bool(r[0] or r[1]) and empty(previous.get(u)) for u, r in results.items())
    notice(f"siti letti {len(results)}, da fare ancora {left}; non rispondono {silent}, danno qualcosa per la prima volta {fresh}")
    if os.environ.get("GITHUB_OUTPUT"):  # il workflow riparte da solo, ma non se la rete non va e non si legge nulla
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"continua={'si' if left > 0 and len(results) >= 5000 else 'no'}\n")
    found = {}
    for u in urls:
        old, new = previous.get(u), results.get(u)
        if new in (GONE, HOME):
            found[u] = {"i": (old or {}).get("i", []), "h": None, "v": READER, "x": new}
        elif new is not None:
            found[u] = {"i": new[0], "h": new[1], "v": READER, **({} if len(new) < 3 else {"t": 1} if new[2] is True else {"u": new[2]})}
            # una pagina vuota o a metà non cancella quanto già trovato: deve mancare anche la volta dopo
            if old and old.get("v") == READER and "m" not in old and "x" not in old:
                for k in "ih":
                    if old.get(k) and not found[u][k]:
                        found[u][k], found[u]["m"] = old[k], 1
                        if k == "h" and old.get("t"):
                            found[u]["t"] = 1
        elif u in results:  # momentaneamente irraggiungibile: vale quanto trovato la volta prima
            found[u] = {"i": [], "h": None, **(old or {}), "v": READER, "n": (old or {}).get("n", 0) + 1}
        elif old is not None:
            found[u] = old
        if u in results:
            found[u]["w"] = week
    names = defaultdict(set)
    for p in places:
        names[host_of(p["websiteURL"])].add(norm(p["name"]))
    for p in todo:
        site, host = found.get(p["websiteURL"], {}), host_of(p["websiteURL"])
        if not p["instagramHandle"]:
            p["instagramHandle"] = choose_instagram(site.get("i") or [], p["name"], host, len(names[host]) > 2, towns.get(p.get("c"), ""))
        if not p.get("hours") and site.get("h") and not site_hours.round_the_clock(site["h"]) and p["websiteURL"] in no_hours and (site_matches(p) or site.get("t")) and not SEASONAL.search(norm(p["name"])):
            p["hours"], p["hoursFrom"] = site["h"], "site"
            p.pop("hoursText", None)
    for p in places:
        if p["websiteURL"] in GUESSED:
            p["websiteURL"] = found.get(p["websiteURL"], {}).get("u")
    return found


def likely_hosts(p, town):
    """I domini che un locale senza sito potrebbe avere, dal nome e dalla pagina Facebook."""
    name = norm(p["name"])
    joined, near = name.replace(" ", ""), norm(town).replace(" ", "")
    if len(joined) < 5 or not any(len(w) >= 4 and w not in COMMON for w in name.split()):
        return []
    out = [joined + ".it", joined + ".com"]
    if near and near not in joined:
        out.append(joined + near + ".it")
    kind = norm(p.get("categoria") or "")
    if kind in ("ristorante", "pizzeria", "pasticceria", "bar") and kind not in joined:
        out.append(kind + joined + ".it")
    if " " in name:
        out += [name.replace(" ", "-") + ".it", name.replace(" ", "-") + ".com"]
    page = re.sub(r"[^a-z0-9]", "", (p.get("facebook") or "").lower())
    if len(page) >= 5 and not page.isdigit():
        out += [page + ".it", page + ".com"]
    return [h for h in dict.fromkeys(out) if len(h) <= 60]


def shows_phone(page, phone):
    """Nella pagina c'è proprio questo numero, comunque sia scritto."""
    digits = re.sub(r"\D", "", re.sub(r"^(\+|00)39", "", phone or ""))
    if len(digits) < 8:
        return False
    gap = r"(?:[\s./()\-]|&nbsp;|%20)*"
    return re.search(r"(?<!\d)(?:(?:\+|00)?39" + gap + ")?" + gap.join(digits) + r"(?!\d)", page) is not None


def find_site(p, hosts, fetch=lambda u: fetch_page(u, 6)):
    """Il sito del locale tra i domini probabili: vale solo se riporta il suo numero di telefono."""
    for host in hosts:
        for u in (f"https://{host}/", f"https://www.{host}/", f"http://{host}/"):
            try:
                final, page = fetch(u)
            except Exception as e:
                if isinstance(e, TimeoutError) or isinstance(getattr(e, "reason", None), TimeoutError):
                    break  # non risponde: inutile riprovare con un altro indirizzo
                continue
            if PORTALS.search(host_of(final)) or is_hijacked(u, final, page):
                break
            if shows_phone(page, p["phone"]):
                return u
            link = re.search(r"""href=["']([^"'#]*contatt[^"'#]*)["']""", page, re.I)
            try:
                if link and shows_phone(fetch(urllib.parse.urljoin(final, html.unescape(link[1])))[1], p["phone"]):
                    return u
            except Exception:
                pass
            break
    return ""


def guess_sites(places, known, towns, find=find_site, alive=resolve, minutes=GUESS_MINUTES, batch=2000, dead=frozenset()):
    """Cerca il sito di chi ha solo il telefono, o un sito che non esiste più ("dead": i domini spenti),
    un po' per volta in tutte le città; restituisce (known aggiornato, quanti ne restano per un altro giro)."""
    without = lambda p: not p["websiteURL"] or urllib.parse.urlsplit(p["websiteURL"]).hostname in dead
    ids = {p["id"] for p in places}
    known = {i: u for i, u in known.items() if i in ids}
    todo = [p for p in places if without(p) and p.get("phone") and not known.get(p["id"])]
    lines = defaultdict(list)
    for p in sorted(todo, key=lambda p: zlib.crc32(p["id"].encode())):
        lines[p.get("c")].append(p)
    rank = {p["id"]: (p["id"] in known, len(line) < 100, (i + 1) / len(line)) for line in lines.values() for i, p in enumerate(line)}
    todo.sort(key=lambda p: rank[p["id"]])  # un pezzetto di ogni città per volta, i paesi alla fine
    end, tried = time.monotonic() + minutes * 60, 0
    with ThreadPoolExecutor(48) as pool:
        for start in range(0, len(todo), batch):
            if time.monotonic() >= end:
                break
            group = todo[start:start + batch]
            hosts = {p["id"]: likely_hosts(p, towns.get(p.get("c"), "")) for p in group}
            every = sorted({h for hs in hosts.values() for h in hs})
            live = {h for h, ok in zip(every, pool.map(alive, every)) if ok}
            look = lambda p: find(p, [h for h in hosts[p["id"]] if h in live]) if time.monotonic() < end else None
            for p, url in zip(group, pool.map(look, group)):
                if url is not None:
                    known[p["id"]] = url or NO_SITE
                    tried += 1
    for p in places:
        url = known.get(p["id"]) or NO_SITE
        if without(p) and url != NO_SITE:
            p["websiteURL"] = url
    left, good = len(todo) - tried, sum(bool(u) and u != NO_SITE for u in known.values())
    notice(f"siti cercati dal nome: {tried} locali, da fare {left}, trovati finora {good}")
    return known, left if tried >= 1000 else 0  # se la rete non va non serve ripartire


def share_between_branches(places):
    """Stesso nome, sito e comune: è la stessa insegna, quindi lo stesso profilo (se è uno solo).

    Non tra comuni diversi: spesso le catene hanno un profilo per città."""
    groups = defaultdict(list)
    for p in places:
        if p["websiteURL"]:
            groups[norm(p["name"]), host_of(p["websiteURL"]), p.get("c")].append(p)
    n = 0
    for group in groups.values():
        handles = {p["instagramHandle"].lower(): p["instagramHandle"] for p in group if p["instagramHandle"]}
        if len(handles) == 1:
            for p in group:
                if not p["instagramHandle"]:
                    p["instagramHandle"] = next(iter(handles.values()))
                    n += 1
    return n


# --- Comuni ---

def in_ring(x, y, ring):
    inside, j = False, len(ring) - 1
    for i in range(len(ring)):
        xi, yi, xj, yj = ring[i][0], ring[i][1], ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


# capoluoghi che non si chiamano come la provincia
CAPITALS = {"RC": ["Reggio di Calabria"], "FC": ["Forlì", "Cesena"], "MB": ["Monza"], "PU": ["Pesaro", "Urbino"], "VB": ["Verbania"],
            "BT": ["Barletta", "Andria", "Trani"], "MS": ["Massa", "Carrara"], "AO": ["Aosta"], "OT": ["Olbia"], "VS": ["Sanluri"],
            "OG": ["Tortolì"], "CI": ["Carbonia", "Iglesias"]}


class Comuni:
    CELL = 0.05

    def __init__(self, geojson):
        self.items, self.grid = [], defaultdict(list)
        self.regions = defaultdict(list)  # regione -> capoluoghi
        for f in geojson["features"]:
            g, p = f["geometry"], f["properties"]
            polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
            n = len(self.items)
            name, prov = p["name"].split("/")[0].strip(), p["prov_acr"]
            self.items.append((name, prov))
            if name in CAPITALS.get(prov, [p.get("prov_name", "").split("/")[0]]):
                self.regions[p["reg_name"].split("/")[0]].append(n)
            for poly in polys:
                xs, ys = [c[0] for c in poly[0]], [c[1] for c in poly[0]]
                box = (min(xs), min(ys), max(xs), max(ys))
                for gx in range(int(box[0] / self.CELL), int(box[2] / self.CELL) + 1):
                    for gy in range(int(box[1] / self.CELL), int(box[3] / self.CELL) + 1):
                        self.grid[gx, gy].append((n, box, poly))

    def find(self, lat, lon):
        for n, (x0, y0, x1, y1), poly in self.grid.get((int(lon / self.CELL), int(lat / self.CELL)), ()):
            if x0 <= lon <= x1 and y0 <= lat <= y1 and in_ring(lon, lat, poly[0]) \
                    and not any(in_ring(lon, lat, hole) for hole in poly[1:]):
                return n
        return None


def assign_comuni(places, comuni):
    """p["c"] = indice del comune. Moli e coste fuori dai confini semplificati: vale il locale più vicino."""
    near, lost = defaultdict(list), []
    for p in places:
        p["c"] = comuni.find(p["latitude"], p["longitude"])
        if p["c"] is None:
            lost.append(p)
        else:
            near[int(p["latitude"] * 20), int(p["longitude"] * 20)].append(p)
    out = []
    for p in lost:
        gy, gx = int(p["latitude"] * 20), int(p["longitude"] * 20)
        around = [q for dy in (-1, 0, 1) for dx in (-1, 0, 1) for q in near.get((gy + dy, gx + dx), ())]
        if around:
            p["c"] = min(around, key=lambda q: distance_m(p["latitude"], p["longitude"], q["latitude"], q["longitude"]))["c"]
        else:
            out.append(p)
    return [p for p in places if p["c"] is not None], len(lost), len(out)


def center_of(group):
    """Il punto con più locali intorno: è il centro che interessa a chi cerca dove mangiare."""
    cells = defaultdict(list)
    for p in group:
        cells[int(p["latitude"] * 200), int(p["longitude"] * 200)].append(p)
    best = max(cells, key=lambda k: (sum(len(cells.get((k[0] + a, k[1] + b), ())) for a in (-1, 0, 1) for b in (-1, 0, 1)), k))
    pts = cells[best]
    return (round(sum(p["latitude"] for p in pts) / len(pts), 5), round(sum(p["longitude"] for p in pts) / len(pts), 5))


def tile_of(p):
    return f'{math.floor(p["latitude"] * 10)}_{math.floor(p["longitude"] * 10)}'


# --- Scaricamento e scrittura ---

def download(area, folder):
    path = Path(folder) / f"{area}.osm.pbf"
    if not path.exists():
        part = path.with_suffix(".part")
        req = urllib.request.Request(GEOFABRIK % area, headers={"User-Agent": "aperto-web-app/3.0"})
        for attempt, pause in enumerate((30, 60, 120, 240, 480, 0)):  # il server a volte si ferma per qualche minuto
            try:
                with urllib.request.urlopen(req, timeout=120) as r, open(part, "wb") as f:
                    shutil.copyfileobj(r, f, 1 << 20)
                    size = int(r.headers.get("Content-Length") or 0)
                if size and part.stat().st_size != size:
                    raise ValueError("file incompleto")
                part.rename(path)
                break
            except Exception as e:
                notice(f"{area}, tentativo {attempt + 1} fallito: {e}")
                time.sleep(pause)
        else:
            sys.exit(f"Estratto {area} non disponibile: dati non aggiornati.")
    return path


def is_place(tags):
    return bool(tags.get("name")) and (tags.get("amenity") in AMENITIES or tags.get("shop") in SHOPS)


def read_extract(path):
    """Data dell'estratto e locali. Edifici e aree contano come il centro del loro riquadro."""
    import osmium
    from osmium.filter import IdFilter, KeyFilter
    from osmium.osm import NODE, RELATION, WAY
    path = str(path)
    found, refs, members = [], {}, {}
    for o in osmium.FileProcessor(path, NODE | WAY | RELATION).with_filter(KeyFilter("amenity", "shop")):
        if not is_place(o.tags):
            continue
        el = {"id": o.id, "tags": dict(o.tags)}
        if o.is_node():
            el.update(type="node", lat=o.location.lat, lon=o.location.lon)
        elif o.is_way():
            el["type"] = "way"
            refs[o.id] = [n.ref for n in o.nodes]
        else:
            el["type"] = "relation"
            members[o.id] = [m.ref for m in o.members if m.type == "w"]
        found.append(el)
    missing = {w for ways in members.values() for w in ways} - refs.keys()
    if missing:
        for w in osmium.FileProcessor(path, WAY).with_filter(IdFilter(missing)):
            refs[w.id] = [n.ref for n in w.nodes]
    where = {}
    for n in osmium.FileProcessor(path, NODE).with_filter(IdFilter({n for nodes in refs.values() for n in nodes})):
        where[n.id] = (n.location.lat, n.location.lon)
    for el in found:
        if el["type"] == "node":
            continue
        ways = [el["id"]] if el["type"] == "way" else members[el["id"]]
        points = [where[n] for w in ways for n in refs.get(w, ()) if n in where]
        if points:
            lats, lons = zip(*points)
            el["center"] = {"lat": (min(lats) + max(lats)) / 2, "lon": (min(lons) + max(lons)) / 2}
    header = osmium.io.Reader(path).header()
    return header.get("osmosis_replication_timestamp")[:10], found


def load_comuni():
    if not COMUNI.exists():
        COMUNI.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(COMUNI_URL, timeout=120) as r:
            COMUNI.write_bytes(r.read())
    return Comuni(json.loads(COMUNI.read_text()))


def write(places, comuni, updated):
    groups, tiles = defaultdict(list), defaultdict(list)
    for p in places:
        groups[p["c"]].append(p)
    order = sorted(groups, key=lambda c: (-len(groups[c]), comuni.items[c]))
    renum, cities = {c: i for i, c in enumerate(order)}, []
    for c in order:
        name, prov = comuni.items[c]
        lat, lon = (45.4642, 9.19) if (name, prov) == ("Milano", "MI") else center_of(groups[c])
        cities.append([name, prov, lat, lon, len(groups[c]), c])  # c non cambia da un aggiornamento all'altro
    for p in places:
        tiles[tile_of(p)].append(p)
    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    tmp = OUT.with_name("data.tmp")
    shutil.rmtree(tmp, ignore_errors=True)
    (tmp / "t").mkdir(parents=True)
    for key, items in tiles.items():
        # prima chi ha gli orari: l'app mostra gli aperti mentre il resto si scarica. Per via, il file si comprime meglio
        items.sort(key=lambda p: (not p.get("hours"), p.get("address") or "", p["id"]))
        rows = [dump({k: round(v, 5) if k in ("latitude", "longitude") else v for k, v in p.items() if v not in (None, "", [])}) for p in items]
        (tmp / "t" / f"{key}.json").write_text("[\n" + ",\n".join(rows) + "\n]\n")
    (tmp / "index.json").write_text(dump({"updated": updated, "build": int(time.time()), "hoursFirst": 1, "cities": cities,
                                          "regions": [[r, sorted(renum[c] for c in cs if c in renum)] for r, cs in sorted(comuni.regions.items())],
                                          "tiles": {k: len(v) for k, v in sorted(tiles.items())}}) + "\n")
    shutil.rmtree(OUT, ignore_errors=True)
    tmp.rename(OUT)
    return cities, tiles


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw")
    ap.add_argument("--no-sites", action="store_true")
    args = ap.parse_args()
    by_id, updated = {}, ""
    folder = args.raw or tempfile.mkdtemp()
    for area in AREAS:
        path = download(area, folder)
        day, elements = read_extract(path)
        if not args.raw:
            path.unlink()  # sono file grandi
        updated = max(updated, day)
        for p in filter(None, map(to_place, elements)):
            by_id[p["id"]] = p
        print(f"{area}: totale {len(by_id)}", flush=True)
    if len(by_id) < MIN_PLACES:
        sys.exit(f"Solo {len(by_id)} locali ricevuti: dati non aggiornati.")
    osm = list(by_id.values())
    filled, added = merge_overture(osm, read_overture(folder))
    if added < 150_000:
        sys.exit(f"Solo {added} locali aggiunti da Overture: dati non aggiornati.")
    notice("dati scaricati")
    print(f"Overture: {filled} schede completate, {added} locali aggiunti", flush=True)
    osm, twins = merge_twins(osm)
    print(f"doppioni uniti: {twins}", flush=True)
    comuni = load_comuni()
    places, lost, dropped = assign_comuni(osm, comuni)
    milano = [p for p in places if comuni.items[p["c"]] == ("Milano", "MI")]
    missing = merge_curated(milano, json.loads(CURATED.read_text()))
    CACHE.mkdir(parents=True, exist_ok=True)
    previous = json.loads(SITES.read_text()) if SITES.exists() else {}
    towns = {c: item[0] for c, item in (comuni.items.items() if isinstance(comuni.items, dict) else enumerate(comuni.items))}
    hosts = {urllib.parse.urlsplit(p["websiteURL"]).hostname for p in places if p["websiteURL"]} - {None}
    dead = set() if args.no_sites else dead_hosts(hosts)
    for p in places:  # il sito spento può essere sostituito da uno nuovo: il profilo letto lì a suo tempo resta
        old = previous.get(p["websiteURL"]) if p["websiteURL"] and urllib.parse.urlsplit(p["websiteURL"]).hostname in dead else None
        if isinstance(old, dict) and old.get("i") and not p["instagramHandle"]:
            p["instagramHandle"] = choose_instagram(old["i"], p["name"], host_of(p["websiteURL"]), True, towns.get(p.get("c"), ""))
    guesses, unsearched = guess_sites(places, json.loads(GUESSES.read_text()) if GUESSES.exists() else {}, towns,
                                      minutes=0 if args.no_sites else GUESS_MINUTES, dead=dead)
    GUESSES.write_text(json.dumps(guesses, ensure_ascii=False, indent=0, sort_keys=True) + "\n")
    before = sum(1 for p in places if p["instagramHandle"])
    week = datetime.date.today().toordinal() // 7
    if args.no_sites:
        sites = add_from_sites(places, previous, lambda url: None, week, guess=lambda url: None, towns=towns)
    else:
        sites = add_from_sites(places, previous, visit_site, week, towns=towns, dead=dead)
        if unsearched and os.environ.get("GITHUB_OUTPUT"):  # anche per questi il workflow riparte da solo
            with open(os.environ["GITHUB_OUTPUT"], "a") as f:
                f.write("continua=si\n")
        SITES.write_text(json.dumps(sites, ensure_ascii=False, indent=0, sort_keys=True) + "\n")
    from_sites = sum(1 for p in places if p["instagramHandle"]) - before
    hours_from_sites = sum(1 for p in places if p.get("hoursFrom"))
    from_branches = share_between_branches(places)
    gone, home = drop_lost_sites(places, sites, dead)
    notice(f"domini spenti: {len(dead)} su {len(hosts)}, siti tolti da {gone} schede")
    print(f"domini spenti: {len(dead)} su {len(hosts)} · siti tolti: {gone} schede · riportati alla pagina iniziale: {home}", flush=True)
    # per ultimi: non devono passare alle altre sedi
    for key in apply_profiles(places, json.loads(PROFILES.read_text())):
        notice(f"profili.json: {key} non c'è più")
    known = json.loads(FOURSQUARE.read_text())
    for p in places:
        p["instagramHandle"] = p["instagramHandle"] or known.get(p["id"])
    places.sort(key=lambda p: p["id"])
    assert len({p["id"] for p in places}) == len(places), "ID duplicati"
    cities, tiles = write(places, comuni, updated)
    REPORT.write_text(json.dumps(missing, ensure_ascii=False, indent=2) + "\n")
    n = lambda f: sum(1 for p in places if f(p))
    print(f"{len(places)} locali in {len(cities)} comuni, {len(tiles)} riquadri (il più grande {max(map(len, tiles.values()))})\n"
          f"fuori dai confini: {lost}, scartati {dropped}\n"
          f"{n(lambda p: p.get('hours'))} con orari ({hours_from_sites} dai siti) · {n(lambda p: p.get('hoursText'))} orari solo testo · "
          f"{n(lambda p: p.get('websiteURL'))} con sito · {n(lambda p: p.get('phone'))} con telefono\n"
          f"{n(lambda p: p.get('facebook'))} con Facebook · {n(lambda p: not any(p.get(k) for k in ('facebook', 'instagramHandle', 'websiteURL', 'phone')))} senza contatti\n"
          f"Instagram: {before} dalle fonti + {from_sites} dai siti + {from_branches} da altre sedi\n"
          f"curati non trovati: {len(missing)}")


if __name__ == "__main__":
    main()
