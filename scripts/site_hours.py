"""Orari di apertura letti dal sito di un locale: dati schema.org oppure testo ("Mar-Dom 12:00-14:30, lunedì chiuso").

Regola di fondo: meglio nessun orario che uno sbagliato. Si scartano orari di uffici, consegne e cucina,
orari stagionali, pagine con più orari diversi (più sedi) e tutto quello che non si capisce fino in fondo.
"""
import html
import json
import re
import unicodedata
import urllib.parse

WEEK = range(7)  # 0 = lunedì
# anche in tedesco, per l'Alto Adige
_NAMES = [r"lunedi|lun|mondays?|mon|montags?", r"martedi|mart|mar|tuesdays?|tues|tue|dienstags?", r"mercoledi|merc|mer|wednesdays?|wed|mittwochs?",
          r"giovedi|giov|gio|thursdays?|thurs|thu|donnerstags?", r"venerdi|ven|fridays?|fri|freitags?", r"sabato|sab|saturdays?|sat|samstags?",
          r"domenica|domeniche|dom|sundays?|sun|sonntags?"]
_DAY = "(?:" + "|".join(_NAMES) + r")\b\.?"
_HOUR = r"(?:[01]?\d|2[0-4])"
_T = rf"{_HOUR}(?:\s?[:.]\s?[0-5]\d|,[0-5]\d)?(?!\d)(?:\s?(?:am|pm|a\.m\.|p\.m\.)(?![a-z]))?(?:\s?(?:h|uhr)\b)?"
_T2 = _T.replace(r",[0-5]\d", r",[0-5]\d(?!\s*-\s*\d)")  # "12-14,19-22" non finisce alle 14:19
_TOKEN = re.compile("|".join((
    rf"(?P<days>\b(?:da |dal |from |von )?(?P<d1>{_DAY})\s*(?:-|\balla\b|\bal\b|\ba\b|\bto\b|\bbis\b|\bfino a\b|\bthrough\b)\s*(?P<d2>{_DAY}))",
    rf"(?P<slash>\b(?P<s1>{_DAY})\s*/\s*(?P<s2>{_DAY}))",
    rf"(?P<day>\b{_DAY})",
    r"(?P<all>\btutti i giorni\b|\bogni giorno\b|\b7 giorni su 7\b|\b7/7\b|\bevery ?day\b|\bdaily\b|\btaglich\b)",
    r"(?P<weekend>\bweek ?-?end\b)",
    r"(?P<ph>\bfestivi\b|\bfestivo\b|\bpublic holidays\b|\bholidays\b)",
    r"(?P<closed>\bgiorno di (?:chiusura|riposo)\b|\b(?:chiusura|riposo) settimanale\b|\bchius[oiae]\b|\bchiusura\b|\bclosed\b|\briposo\b|\bruhetag\b|\bgeschlossen\b)",
    r"(?P<unless>\btranne\b|\beccetto\b|\besclus[oiae]\b|\bad eccezione\b|\bexcept\b)",
    rf"(?P<time>(?:(?<![\d.,:/+])|(?<=\d[:.]\d\d/))(?P<dalle>\bdalle (?:ore )?|\bfrom |\bvon )?(?P<t1>{_T})\s*(?:-|/|\||•|·|>|\balle ore\b|\balle\b|\ball'|\ba\b|\bto\b|\btill\b|\buntil\b|\bbis\b)\s*(?:ore )?(?P<t2>{_T2})(?![.:]?\d))",
)))
# tra un pezzo e l'altro sono ammesse solo queste parole: qualunque altra chiude il blocco
_FILLER = re.compile(r"(?:\b(?:dalle|alle|ore|orari|orario|o|a|e|ed|and|il|la|le|i|dal|dai|al|da|di|del|della|nei|con|giorni|giorno|pranzo|cena|pranzi|lunch|dinner|colazione"
                     r"|breakfast|mattina|mattino|pomeriggio|sera|continuato|apertura|aperto|aperti|aperta|siamo|open|hours|opening|anche|solo|solamente|tutto|oggi|today|only|on|from|the"
                     r"|ristorante|pizzeria|bar|h|hrs|und|von|bis|uhr|offnungszeiten|geoffnet)\b|[\s\-/|:;,.()•·&+>*–])*")
_NOT_VENUE = re.compile(r"consegn|deliver|domicilio|segreteri|uffic|office|assistenz|servizio clienti|customer|whats ?app|officina|cucin|kitchen|spedizion|shop online"
                        r"|call center|telefonic|reception|check.?in|visit|messa|sportell|magazzino|appuntament|biglietteri|happy hour|brunch|aperitiv|negozio|asporto|take ?away"
                        r"|piscina|spiaggia|colazione\?|breakfast|informazioni\W*$|servizio navetta|parchegg|parking|\bztl\b|laborator|rispond|chiama|disponibil|support|contattaci dal|shop\b|store\b|kuche|fruhstuck|lieferung|buro")
# nei siti sono anche voci del menu ("La cucina · Eventi · Contatti"): contano solo accanto agli orari
_MENU_WORDS = re.compile(r"^(?:cucin|aperitiv|brunch|kitchen|negozio|asporto|take ?away|consegn|shop|store|visit|spiaggia|piscina|parchegg|parking|kuche)")
_SEASON = re.compile(r"\b(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|january|february|march|april|june|july|august"
                     r"|september|october|november|december|estate|estiv[oiae]|invern[oiae]|invernal[ei]|autunno|primavera|stagion\w*|summer|winter|season\w*|temporane\w*|natal\w*|pasqua\w*|ferie|covid|januar|februar|marz|juni|juli|august|oktober|dezember|sommer|winterzeit|saison\w*)\b")
_MEAL = re.compile(r"\b(?:pranz[oi]|cena|sera|serale|mattin[ao]|pomeriggio|lunch|dinner|evening|mittags?|abends?)\b")
_ONLY_MEAL = re.compile(r"\(\s*(?:solo|only)\b[^()\d]{0,20}\)")  # "sabato 19-23 (solo a cena), domenica chiuso"
_PARTLY = re.compile(r"(?:chius|closed).{0,20}" + _MEAL.pattern)  # "lunedì chiusi a pranzo"
_TITLE = re.compile(r"orari[o]? (?:di |d'\s?)?apertura|opening (?:hours|times)|siamo aperti|aperti\b")
# orari giusti ma locale chiuso per mesi, o per sempre
_SHUT = re.compile(r"\b(?:chius[oiae]|closed)\b.{0,12}\b(?:stagion\w*|season|lavori|ristrutturazione|definitivamente|temporaneamente|permanently|temporarily|cessat\w*|cessazione|cessione)\b"
                   r"|\b(?:definitivamente|temporaneamente|permanently|temporarily) (?:chius[oiae]|closed)|\b(?:riapriremo|riapertura prevista|ci rivediamo a|we reopen|we will reopen)\b|\bwinterpause\b")
_AFTER = re.compile(r"appuntament|su prenotazione|su richiesta|by appointment|on request|consegn|deliver")


_HOURS_LABEL = re.compile(r"\b(?:orari|orario|offnungszeiten|opening hours)\s*:?\s*$")
_TITLED = re.compile(r"\b(?:orari[o]? (?:di |d'\s?)?apertura|opening (?:hours|times)|offnungszeiten)\W*(?:pranzo\W*)?$")

_LOOSE = re.compile(r"\b\d{1,2}[:.]\d\d\b(?![\d.])")


def plain(page):
    """Il testo visibile, minuscolo e senza accenti."""
    # un pezzo alla volta e in tempo lineare: una pagina malformata non deve bloccare tutto il lavoro
    kept, inside = [], None
    first, *rest = page[:1_500_000].split("<!--")
    page = first + " ".join(x.partition("-->")[2] for x in rest)
    for part in re.split(r"(</?(?:script|style|noscript|template|svg|select)\b[^<>]*>)", page, flags=re.I):
        tag = re.match(r"<(/?)(script|style|noscript|template|svg|select)\b", part, re.I)
        if not tag:
            kept.append(part if inside is None else " ")
        elif inside is None and not tag[1] and not part.endswith("/>"):
            inside = tag[2].lower()
        elif tag[1] and tag[2].lower() == inside:
            inside = None
    text = html.unescape(re.sub(r"<[^<>]*>", " ", "".join(kept)))
    text = re.sub("[\u2010-\u2015\u2212~→]", "-", text).replace("’", "'").replace("`", "'")
    text = unicodedata.normalize("NFKD", text.replace("•", " | ").replace("·", " | ")).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"(?<=di)'(?=\W)", "", text)  # lunedi'
    return re.sub(r"\s+", " ", text)


def phones(page):
    """Le ultime otto cifre dei numeri di telefono scritti nella pagina (o nei link "chiama")."""
    text = plain(page) + " " + " ".join(re.findall(r"tel:([+\d\s().%-]{8,40})", page))
    return {d[-8:] for d in (re.sub(r"\D", "", x.replace("%20", "")) for x in re.findall(r"\+?\d[\d\s./()%-]{6,24}\d", text)) if 8 <= len(d) <= 14}


def _day(text):
    text = text.strip(" .")
    return next(i for i, n in enumerate(_NAMES) if re.fullmatch(n, text))


def _span(a, b):
    return [(a + k) % 7 for k in range((b - a) % 7 + 1)]


def _minutes(text):
    m = re.match(r"(\d{1,2})(?:(?:\s?[:.]\s?|,)(\d\d))?\s*([ap])?", text)
    h, mins = int(m[1]), int(m[2] or 0)
    if m[3]:
        if not 1 <= h <= 12:
            raise ValueError(text)
        h = h % 12 + (12 if m[3] == "p" else 0)
    if h * 60 + mins > 1440:
        raise ValueError(text)
    return h * 60 + mins


def _range(a, b):
    """Un intervallo plausibile, in minuti; la fine può superare la mezzanotte."""
    a, b = a % 1440, b % 1440
    end = b if b > a else b + 1440
    if not 45 <= end - a <= 20 * 60:
        raise ValueError("durata")
    if end > 1440 + 6 * 60:
        raise ValueError("chiusura")
    return a, end


def _finish(week):
    """{giorno: intervalli} -> 7 stringhe o None, oppure None se si sovrappongono."""
    out = []
    for d in WEEK:
        spans = sorted(set(week.get(d) or ()))
        if len(spans) > 3 or any(y[0] < x[1] for x, y in zip(spans, spans[1:])):
            return None
        out.append(",".join(f"{a // 60:02d}:{a % 60:02d}-{'24:00' if b == 1440 else f'{b % 1440 // 60:02d}:{b % 60:02d}'}" for a, b in spans) or None)
    return out if any(out) else None


class Incomplete(ValueError):
    """Mancano giorni o orari: da sola la frase non basta, ma quel che dice deve tornare con gli altri orari della pagina."""
    def __init__(self, why, week=None, closed=()):
        super().__init__(why)
        self.week, self.closed = week or {}, set(closed)

    def agrees(self, hours):
        open_spans = [[_range(*(int(t[:2]) * 60 + int(t[3:]) for t in r.split("-"))) for r in (h or "").split(",") if r] for h in hours]
        return not any(hours[d] for d in self.closed - {"ph"}) and all(
            any(a <= x[0] and x[1] <= b for a, b in open_spans[d]) for d, spans in self.week.items() for x in spans)


class Loose(list):
    """Orari dedotti da "12:00-15:00, chiuso il martedì": valgono solo se il sito non ne scrive di più precisi."""


def _overlap(x, spans):
    return any(x[0] < b and a < x[1] for a, b in spans)


def _read_block(tokens):
    """Una sequenza di giorni, orari e chiusure -> 7 orari. ValueError se è ambigua o incompleta."""
    text = tokens[0].string
    ends = [m.start() for m in tokens[1:]] + [tokens[-1].end() + 25]
    week, closed, spread, general, groups = {}, set(), set(), set(), []
    adding = False  # "tutti i giorni 12-15, cena dom-gio 19-22, ven e sab 19-23": anche l'ultimo si aggiunge
    fresh = excluding = closing = timed = meal = False  # fresh: giorni letti e non ancora usati
    kinds = [next(k for k in ("days", "slash", "time", "day", "all", "weekend", "ph", "closed", "unless") if m[k]) for m in tokens]
    early = []  # orari scritti prima dei giorni: "12:00-15:00 19:00-23:00, chiuso il martedì"
    for i, (m, end, kind) in enumerate(zip(tokens, ends, kinds)):
        if closing and kind == "days" and closed and kinds[i + 1:i + 2] == ["time"]:
            closing = False  # "chiuso il lunedì, mar-dom 12-15": il secondo gruppo è aperto
        gap = _ONLY_MEAL.sub(" ", text[m.end():end]) if kind == "time" else text[m.end():end]
        current = [d for g in groups for d in g]
        if kind == "time":
            if closing and not fresh and not closed:
                raise ValueError("chiuso senza giorni")
            if not m["dalle"] and not re.search(r"[:.,]|[ap]m", m["t1"] + m["t2"]) and not (current or closed):
                raise ValueError("numeri qualunque")
            span = _range(_minutes(m["t1"]), _minutes(m["t2"]))
            if not current:
                if not closed and not week and re.search(r"[:.]", m["t1"]) and re.search(r"[:.]", m["t2"]):
                    if not early and _TOKEN.search(text[max(0, tokens[0].start() - 70):tokens[0].start()]):
                        raise Incomplete("orario senza giorni")  # è la coda di una frase non capita
                    early.append(span)
                    continue
                if not closed or week:
                    raise Incomplete("orario senza giorni", week, closed)
                current = [d for d in WEEK if d not in closed]
                groups = [current]
                spread |= set(current)
            for d in current:
                if d == "ph":
                    continue
                if fresh and d in general and len(current) < 7:  # "tutti i giorni 11-20, domenica 11-15"
                    if len(set(current) - {"ph"}) <= 2 and _overlap(span, week[d]):
                        week[d] = []
                    elif meal:
                        adding = True
                    elif not adding or _overlap(span, week[d]):
                        raise ValueError("si aggiunge o sostituisce?")
                week.setdefault(d, []).append(span)
            if len(set(current) - {"ph"}) == 7:
                general |= set(WEEK)
            else:
                general -= set(current)
            fresh = excluding = closing = False
            timed = True
        elif kind == "closed":
            if fresh and not excluding:
                if meal or _MEAL.search(gap):
                    raise ValueError("chiuso solo in parte")
                if len(groups) > 1 and len(groups[0]) > 2 and len(groups[-1]) < 3:  # "mer-lun (martedì chiuso) 19-24"
                    closed |= set(groups.pop())
                else:
                    closed |= set(current)
                    groups, fresh = [], False
            else:
                closing, groups, fresh = True, [], False
        elif kind == "unless":
            excluding = True
        else:
            if kind in ("days", "slash"):
                days = _span(_day(m["d1"] or m["s1"]), _day(m["d2"] or m["s2"]))
            else:
                days = {"day": lambda: [_day(m[0])], "all": lambda: list(WEEK), "weekend": lambda: [5, 6], "ph": lambda: ["ph"]}[kind]()
            if excluding or closing:
                if _MEAL.search(gap):
                    raise ValueError("chiuso solo in parte")
                closed |= set(days)
                if excluding:
                    groups = [[d for d in g if d not in days] for g in groups]
            else:
                if len(days) > 2:  # "lun-sab ... martedì chiuso" ha senso, "mar-ven ... martedì chiuso" no
                    spread |= set(days if len(days) == 7 else days[1:-1])
                groups = groups + [days] if fresh else [days]
                fresh = True
        meal = bool(_MEAL.search(gap)) or (meal and kind not in ("time", "closed"))
    if early:
        if fresh and groups == [[d for d in WEEK if d not in closed]] and not week and len(early) <= 2 and not _MEAL.search(text[ends[-1] - 25:ends[-1]]):
            fresh = False  # "dalle 12:30 alle 14:30 e dalle 19:30 alle 22:30 tutti i giorni"
            closed.add("ph")
        elif not closed - {"ph"}:
            raise Incomplete("orario senza giorni", week, closed)
        if week or fresh or len(early) > 2:
            raise Incomplete("orario senza giorni", week, closed)
        week, timed = {d: list(early) for d in WEEK if d not in closed}, True
    if fresh and groups != [["ph"]]:
        raise Incomplete("giorni senza orario", week, closed)
    if not timed:
        raise Incomplete("nessun orario", week, closed)
    closed.discard("ph")
    for d in closed & week.keys():
        if d not in spread:
            raise ValueError("aperto e chiuso")
        del week[d]
    if len(closed | week.keys()) < 5:
        raise Incomplete("pochi giorni", week, closed)
    out = _finish(week)
    if not out:
        raise ValueError("orari sovrapposti")
    return Loose(out) if early else out


def from_text(page):
    """(orari, dubbio, altri). dubbio: ci sono orari del locale che non si capiscono; altri: consegne, uffici, cucina."""
    text = re.sub(r"\b(?:mezzanotte|midnight)\b", "24:00", plain(page))
    tokens, blocks = list(_TOKEN.finditer(text)), []
    for m in tokens:
        if blocks and len(blocks[-1]) < 100 and _FILLER.fullmatch(text, blocks[-1][-1].end(), m.start()) and m.start() - blocks[-1][-1].end() < 60:
            blocks[-1].append(m)
        else:
            blocks.append([m])
    good, partial, others, doubt = [], [], [], False
    sure = []  # sotto il titolo "orari di apertura"
    unsure = []  # capiti, ma con accanto qualcosa che non torna: se dicono gli stessi orari di una frase chiara non sono un dubbio
    blocks = [b for b in blocks if any(m["time"] or m["closed"] for m in b) or len(b) > 2]
    for i, b in enumerate(blocks):
        start, end = b[0].start(), b[-1].end()
        before = _TITLE.split(re.split(r"\d{5,}|@\S+", text[max(0, start - 70):start])[-1])[-1]
        after = text[end:end + 60]
        if not any(m[k] for m in b for k in ("days", "slash", "day", "all", "weekend")):
            continue  # solo ore: cucina, eventi, telefoni
        if _SEASON.search(text[max(0, start - 90):end + 60]):
            doubt = True
            continue
        if _HOURS_LABEL.search(before):
            before = before[-28:]  # "WhatsApp · Instagram · Orari: lun-sab …": quel che precede è un'altra voce
        elsewhere = any(not _MENU_WORDS.match(m[0]) or len(before) - m.end() < 25 for m in _NOT_VENUE.finditer(before))
        try:
            hours = _read_block(b)
        except Incomplete as e:
            if not elsewhere and _PARTLY.search(text[start:end + 25]):
                doubt = True
            elif not elsewhere:
                partial.append(e)
            continue
        except ValueError:
            doubt |= not elsewhere
            continue
        if elsewhere:
            if not isinstance(hours, Loose):
                others.append(hours)
            continue
        titled = bool(_TITLED.search(text[max(0, start - 40):start]))
        near = i + 1 < len(blocks) and blocks[i + 1][0].start() - end < 40
        # un orario spaiato accanto ("lunedì dalle 18:00") vuol dire che manca un pezzo
        loose = _LOOSE.search(before[-35:]) or _LOOSE.search(_NOT_VENUE.split(after)[0][:45])
        if near and any(m[k] for m in blocks[i + 1] for k in ("days", "slash", "day", "all")) or loose or _AFTER.search(after):
            unsure.append(hours)
            continue
        good.append(hours)
        if titled:
            sure.append(hours)
    doubt |= any(list(h) not in map(list, good) for h in unsure)
    others = [h for h in others if list(h) not in map(list, sure)]
    return good, doubt or not all(e.agrees(h) for e in partial for h in good), others


_SCHEMA_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


def _walk(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from _walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v)


def _as_list(v):
    return v if isinstance(v, list) else [] if v is None else [v]


def from_schema(page, parse_text):
    """Orari in JSON-LD schema.org. parse_text legge la forma breve "Mo-Fr 09:00-13:00"."""
    good, doubt = [], False
    for part in re.split(r"</script", page, flags=re.I):
        start = re.search(r"<script[^<>]*application/ld\+json[^<>]*>", part, re.I)
        if not start:
            continue
        try:
            data = json.loads(part[start.end():].strip(), strict=False)
        except (ValueError, RecursionError):
            continue
        for node in _walk(data):
            hours = None
            try:
                if node.get("openingHoursSpecification"):
                    week = {}
                    for s in _as_list(node["openingHoursSpecification"]):
                        if not isinstance(s, dict) or s.get("validFrom") or s.get("validThrough"):
                            continue
                        if not s.get("opens") or not s.get("closes") or s["opens"][:5] == s["closes"][:5]:
                            continue  # 00:00-00:00 vuol dire chiuso
                        for d in _as_list(s.get("dayOfWeek")):
                            name = re.split(r"[/#]", d if isinstance(d, str) else d.get("@id") or d.get("name") or "")[-1].lower()
                            if name in _SCHEMA_DAYS:
                                closes = 1440 if s["closes"].startswith("23:59") else _minutes(s["closes"].lower())
                                week.setdefault(_SCHEMA_DAYS.index(name), []).append(_range(_minutes(s["opens"].lower()), closes))
                    if not week:
                        continue
                    hours = _finish(week)
                elif node.get("openingHours"):
                    texts = _as_list(node["openingHours"])
                    if not all(isinstance(t, str) for t in texts):
                        continue
                    parsed = parse_text("; ".join(texts))
                    hours = parsed and parsed[0]
                else:
                    continue
            except (ValueError, TypeError, AttributeError):
                hours = None
            if not hours:
                doubt = True
            elif {h for h in hours if h} <= {"09:00-17:00"} or sum(map(bool, hours)) < 3:
                continue  # valori predefiniti dei programmi per fare siti
            else:
                good.append(hours)
    return good, doubt


def site_hours(pages, parse_text):
    """Gli orari del locale, solo se tutte le pagine dicono la stessa cosa."""
    found, schema, others, doubt, broken = [], [], [], False, False
    for page in pages:
        good, unsure = from_schema(page, parse_text)
        schema += good
        doubt |= bool(_SHUT.search(plain(page)))
        written, unclear, extra = from_text(page)
        found += written
        others += extra
        broken |= unsure
        doubt |= unclear
    if found and any(h is None for h in found[0]):
        schema = [s for s in schema if any(a != b and b is not None for a, b in zip(s, found[0]))]
    # i dati nascosti nella pagina spesso perdono un turno o sono scritti male: se non dicono altro che gli orari del testo, vale il testo
    clear = [h for h in found if not isinstance(h, Loose)]
    if clear and all(h == clear[0] for h in clear):
        schema = [s for s in schema if any(set((a or "").split(",")) - set((b or "").split(",")) - {""} for a, b in zip(s, clear[0]) if b)]
    else:
        doubt |= broken
    found = schema + found
    found = [h for h in found if not isinstance(h, Loose)] or [list(h) for h in found]
    if not found or doubt or any(h != found[0] for h in found) or found[0] in others or _office(found[0]) or round_the_clock(found[0]):
        return None
    return found[0]


def round_the_clock(hours):
    """Sui siti "24 ore" è la reception dell'albergo o un valore mai compilato."""
    return any(h in ("00:00-24:00", "00:00-23:59") for h in hours)


def _office(hours):
    """Lun-ven di giorno e fine settimana chiuso: quasi sempre è l'orario dell'ufficio, non del locale."""
    return not hours[5] and not hours[6] and all(h is None or "08:00" <= h[:5] <= "11:00" and h[-5:] <= "19:00" for h in hours)


_LINK = re.compile(r"<a\b[^<>]{0,2000}?href\s*=\s*[\"']([^\"'#<>]{1,1000})[^<>]{0,2000}>(.{0,400}?)</a>", re.I | re.S)


def hours_link(page, url):
    """La pagina dello stesso sito che più probabilmente riporta gli orari (orari, contatti, dove siamo)."""
    best = (0, None)
    here = urllib.parse.urlsplit(url)
    for href, label in _LINK.findall(page):
        try:
            target = urllib.parse.urljoin(url, html.unescape(href.strip()))
            u = urllib.parse.urlsplit(target)
        except ValueError:
            continue
        if u.scheme not in ("http", "https") or u.netloc != here.netloc or u.path.rstrip("/") == here.path.rstrip("/") \
                or re.search(r"\.(pdf|jpe?g|png|webp)$", u.path, re.I):
            continue
        k = (u.path + " " + re.sub(r"<[^>]*>", " ", label)).lower()
        score = 3 if re.search(r"\borari|opening|\bhours", k) else 2 if re.search("contatt|contact", k) else 1 if re.search("dove.siamo", k) else 0
        if score > best[0]:
            best = (score, target)
    return best[1]
