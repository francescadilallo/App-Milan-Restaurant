import sys, unittest
from concurrent.futures import ThreadPoolExecutor
from unittest import mock
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_places as b
from build_places import (parse_hours, clean_url, clean_instagram, categorize, extract_instagram, choose_instagram,
                          add_from_sites, share_between_branches, check_public,
                          Comuni, assign_comuni, center_of, tile_of, due)

class Hours(unittest.TestCase):
    def test_split_day(self):
        h, ph = parse_hours("Mo-Fr 12:00-15:00,19:00-23:00; Sa 19:00-24:00; PH off")
        self.assertEqual(h[0], "12:00-15:00,19:00-23:00"); self.assertEqual(h[5], "19:00-24:00")
        self.assertIsNone(h[6]); self.assertEqual(ph, "off")
    def test_comma_rules_add(self):
        h, ph = parse_hours("Mo-Fr 12:00-15:00, Mo-Su 19:30-23:30")
        self.assertEqual(h[0], "12:00-15:00,19:30-23:30"); self.assertEqual(h[6], "19:30-23:30"); self.assertIsNone(ph)
    def test_semicolon_overrides(self):
        h, _ = parse_hours("Mo-Su 08:00-20:00; Su off; We 09:00-12:00")
        self.assertIsNone(h[6]); self.assertEqual(h[2], "09:00-12:00")
    def test_wrapping_days_and_midnight(self):
        h, _ = parse_hours("Su-Th 17:30-01:00, Fr,Sa 17:30-00:00")
        self.assertEqual((h[6], h[0], h[4]), ("17:30-01:00", "17:30-01:00", "17:30-24:00"))
    def test_past_24(self):
        self.assertEqual(parse_hours("Sa 09:00-25:00")[0][5], "09:00-01:00")
    def test_always(self):
        self.assertEqual(parse_hours("24/7")[0], ["00:00-24:00"] * 7)
    def test_no_days(self):
        self.assertEqual(parse_hours("08:00 - 01:00")[0][3], "08:00-01:00")
    def test_ambiguous_is_rejected(self):
        for raw in ("Mo-Su 12:00+", "Mo-Sa", "May-Sep: Su off; Mo 08:00-10:00", 'Mo 08:00-20:00 "inverno"',
                    "Mo-Su 18:00-02:00; Dec 24 off", "sunrise-sunset", "off", "Mo 15:00-15:00", "Mo 30:00-31:00"):
            self.assertIsNone(parse_hours(raw), raw)

class Links(unittest.TestCase):
    def test_hand_checked_profiles(self):
        places = [{"id": "a", "name": "A", "instagramHandle": None}, {"id": "b", "name": "B", "instagramHandle": "vecchio"},
                  {"id": "c", "name": "Grom", "instagramHandle": "grom_mio"}, {"id": "d", "name": "GROM", "instagramHandle": None},
                  {"id": "e", "name": "Gromo", "instagramHandle": None}]
        gone = b.apply_profiles(places, {"places": {"a": {"instagram": "nuovo"}, "b": {"instagram": "https://www.instagram.com/giusto/"}, "z": {"instagram": "z"}},
                                         "chains": {"grom": "gromgelato"}})
        self.assertEqual([p["instagramHandle"] for p in places], ["nuovo", "giusto", "grom_mio", "gromgelato", None])
        self.assertEqual(gone, ["z"])

    def test_hand_checked_hours_and_site(self):
        places = [{"id": "a", "name": "A", "instagramHandle": "a", "websiteURL": "https://scaduto.it/", "hoursText": "boh"},
                  {"id": "b", "name": "B", "instagramHandle": None, "hours": ["09:00-10:00"] * 7}]
        b.apply_profiles(places, {"places": {"a": {"hours": "Mo-Sa 12:00-15:00", "website": None}, "b": {"hours": "Mo 12:00-15:00"}}, "chains": {}})
        self.assertEqual(places[0]["hours"], ["12:00-15:00"] * 6 + [None])
        self.assertEqual([places[0][k] for k in ("instagramHandle", "websiteURL", "hoursText", "hoursFrom")], ["a", None, None, "site"])
        self.assertEqual(places[1]["hours"], ["09:00-10:00"] * 7)

    def test_profiles_file(self):
        import json
        profiles = json.loads(b.PROFILES.read_text())
        for name, handle in [(None, x["instagram"]) for x in profiles["places"].values() if "instagram" in x] + list(profiles["chains"].items()):
            self.assertEqual(clean_instagram(handle), handle)
            self.assertTrue(name is None or b.norm(name) == name, name)
        for key, x in profiles["places"].items():
            self.assertTrue({"instagram", "website", "hours"} & set(x), key)
            self.assertTrue("hours" not in x or parse_hours(x["hours"]), key)

    def test_url(self):
        self.assertEqual(clean_url("jadecafe.it"), "https://jadecafe.it")
        for bad in ("javascript:alert(1)", 'https://x.it/"onclick=1', "data:text/html,x", ""):
            self.assertIsNone(clean_url(bad), bad)
    def test_instagram(self):
        self.assertEqual(clean_instagram("https://www.instagram.com/a.b_c/?igshid=1"), "a.b_c")
        self.assertEqual(clean_instagram("starbucks_mil?igshid=Y"), "starbucks_mil")
        self.assertIsNone(clean_instagram("https://www.instagram.com/explore/locations/25"))
        self.assertIsNone(clean_instagram('"><img src=x>'))
    def test_pastry(self):
        self.assertEqual(categorize({"shop": "pastry", "name": "Rossi"}), "Pasticceria")

def place(name, site, ig=None):
    return {"name": name, "websiteURL": site, "latitude": 45.0, "longitude": 9.0, "instagramHandle": ig}

class InstagramFromSites(unittest.TestCase):
    def test_extract(self):
        page = r'''<a href="https://www.instagram.com/Da_Mario/?hl=it"> "https:\/\/instagram.com\/da_mario"
                   <a href="https://instagram.com/p/Cxyz"> <a href="https://notinstagram.com/altro">'''
        self.assertEqual(extract_instagram(page), ["Da_Mario"])
    def test_doubtful_is_rejected(self):
        self.assertEqual(choose_instagram(["marchesi1824"], "Pasticceria Marchesi", "x.it", True), "marchesi1824")
        self.assertEqual(choose_instagram(["luini_panzerotti"], "Panificio", "luini.it", False), "luini_panzerotti")
        self.assertIsNone(choose_instagram(["thefork"], "Da Mario", "thefork.it", True))
        self.assertIsNone(choose_instagram(["justeat_it"], "Pizzeria Olona", "justeat.it", False))
        self.assertIsNone(choose_instagram(["starbucksuk"], "Starbucks", "starbucks.it", False))
        self.assertIsNone(choose_instagram(["webstudio"], "Da Mario", "damario.it", False))
        self.assertIsNone(choose_instagram(["ristorantemilano"], "Ristorante Milano Rossi", "rossi.it", False))
        self.assertIsNone(choose_instagram(["damario_milano", "damario_roma"], "Da Mario", "damario.it", False))
        self.assertIsNone(choose_instagram(["visit.asti", "webstudio"], "Da Mario", "damario.it", False))
    def test_encoded_links(self):
        self.assertEqual(extract_instagram('<a href="/url?q=https%3A%2F%2Fwww.instagram.com%2Ftrattoria.x%3Figsh%3D1"><a href="https://www.instagram.com/@pizza.y/">'), ["pizza.y", "trattoria.x"])
    def test_site_from_email(self):
        self.assertEqual(b.site_from_email("info@pasticceriavernuccio.it", "Pasticceria Vernuccio"), "https://pasticceriavernuccio.it/")
        for email in ("info@alice.it", "x@pec.it", "info@gceventsrl.com", "", None):
            self.assertIsNone(b.site_from_email(email, "Alice Pizza"))
        ps = [place("Pasticceria Vernuccio", "https://pasticceriavernuccio.it/"), place("Gibi", "https://gibi.it/")]
        b.GUESSED.add("https://gibi.it/")
        kept = add_from_sites(ps, {}, None, 0, guess=lambda u: (["vernuccio"], None, "http://pasticceriavernuccio.it/") if "vern" in u else None)
        self.assertEqual([(p["websiteURL"], p["instagramHandle"]) for p in ps], [("http://pasticceriavernuccio.it/", "vernuccio"), (None, None)])
        self.assertEqual(kept["https://pasticceriavernuccio.it/"]["u"], "http://pasticceriavernuccio.it/")
    def test_picks_among_several(self):
        self.assertEqual(choose_instagram(["bar.brera", "cocacola", "suitebrera"], "Bar Brera", "barbrera.com", False), "bar.brera")
        self.assertEqual(choose_instagram(["panarello1885", "panarello_usa"], "Panarello", "panarello.com", True), "panarello1885")
        self.assertEqual(choose_instagram(["doppiomalto_people", "doppiomalto_rende"], "Doppio Malto Rende", "doppiomalto.com", True), "doppiomalto_rende")
    def test_town_and_domain_decide(self):
        pick = lambda hs, name, host, shared=False, town="": choose_instagram(hs, name, host, shared, town)
        self.assertEqual(pick(["mikaku_fano", "mikaku_rimini"], "Mikaku Sushi", "mikaku.it", True, "Rimini"), "mikaku_rimini")
        self.assertIsNone(pick(["mikaku_fano", "mikaku_rimini"], "Mikaku Sushi", "mikaku.it", False, "Pesaro"))
        self.assertEqual(pick(["colottibros", "pasticceriacolotti"], "Colotti Pastry", "pasticceriacolotti.com"), "pasticceriacolotti")
        self.assertEqual(pick(["mec.palermo"], "MEC Restaurant", "mecrestaurant.it", False, "Palermo"), "mec.palermo")
        self.assertEqual(pick(["81ristorante"], "Ristorante 81", "ristorante81.it"), "81ristorante")
        self.assertIsNone(pick(["webstudio"], "Ristorante 81", "ristorante81.it"))
    def test_guess_needs_the_phone(self):
        page = '<title>Koffea</title><a href="/contatti/">Contatti</a>' + "caffe " * 80
        self.assertTrue(b.shows_phone("Tel. +39 091 / 54.52-70", "+39091545270"))
        self.assertFalse(b.shows_phone("id 1091545270", "+39091545270"))
        self.assertFalse(b.shows_phone("tutto qui", None))
        ps = [{**place(n, s), "id": n, "phone": "+39091545270", "categoria": "Bar", "c": 1} for n, s in (("Koffea", None), ("Altro Nome", None), ("Sito Suo", "https://s.it"))]
        def fetch(u):
            if "koffea" not in u:
                raise OSError
            return u, page + ("tel 091 545270" if "contatti" in u else "")
        seen = []
        find = lambda p, hosts: seen.append(p["id"]) or b.find_site(p, hosts, fetch)
        known, left = b.guess_sites(ps, {"sparito": ""}, {1: "Palermo"}, find, lambda h: True)
        self.assertEqual(known, {"Koffea": "https://koffea.it/", "Altro Nome": b.NO_SITE})
        self.assertEqual(left, 0)
        self.assertEqual([p["websiteURL"] for p in ps], ["https://koffea.it/", None, "https://s.it"])
        seen.clear()
        ps[0]["websiteURL"] = None
        b.guess_sites(ps, known, {1: "Palermo"}, find, lambda h: True)
        self.assertEqual((seen, ps[0]["websiteURL"]), ([], "https://koffea.it/"))
        self.assertEqual(b.likely_hosts({"name": "Bar Milano"}, "Milano"), [])
        self.assertIn("la-lampara.it", b.likely_hosts({"name": "La Lampara"}, "Fano"))
        # chi ha un sito spento ne cerca uno nuovo; chi era stato cercato con meno indirizzi si ricerca
        ps[0]["websiteURL"], ps[1]["websiteURL"] = "https://vecchio.it/x", None
        known, _ = b.guess_sites(ps, {"Altro Nome": ""}, {1: "Palermo"}, find, lambda h: True, dead={"vecchio.it"})
        self.assertEqual((sorted(seen), ps[0]["websiteURL"], ps[1]["websiteURL"]), (["Altro Nome", "Koffea"],  # cercano insieme: l'ordine cambia
                          "https://koffea.it/", None))
        add_from_sites(ps[:1], {}, lambda u: self.fail("dominio spento"), dead={"koffea.it"})
    def test_guess_visits_every_town(self):
        ps = [{**place(f"Locale {c} {i}", None), "id": f"{c}-{i}", "phone": "+39091545270", "c": c} for c, n in ((1, 400), (2, 200), (3, 50)) for i in range(n)]
        order = []
        b.guess_sites(ps, {}, {}, lambda p, hosts: order.append(p["c"]) or "", lambda h: False, batch=1)
        self.assertEqual((len(order), set(order[600:])), (650, {3}))
        self.assertTrue(90 <= order[:300].count(2) <= 110)
    def test_unreachable_keeps_previous(self):
        ps = [place("Marchesi", "https://m.it"), place("Luini", "https://l.it")]
        kept = add_from_sites(ps, {"https://m.it": ["marchesi1824"], "https://l.it": ["luini"]},
                              lambda u: None if "m.it" in u else ([], None), next(w for w in range(8) if due("https://l.it", w)))
        self.assertEqual([p["instagramHandle"] for p in ps], ["marchesi1824", None])
        for v in kept.values():
            v.pop("w")
        self.assertEqual(kept, {"https://m.it": {"i": ["marchesi1824"], "v": b.READER, "h": None, "n": 1}, "https://l.it": {"i": [], "h": None, "v": b.READER}})
    def test_silent_site_is_tried_again(self):
        """Chi non risponde si riprova ai giri dopo, ma non all'infinito; appena risponde il conto riparte."""
        u, seen = "https://marchesi.it", []
        week = next(w for w in range(8) if not due(u, w))
        kept = {u: {"i": [], "h": None, "v": b.READER}}  # letto quando non si annotava se rispondeva
        for _ in range(6):
            kept = add_from_sites([place("Marchesi", u)], kept, lambda x: seen.append(x), week)
        self.assertEqual((len(seen), kept[u]["n"]), (b.TRIES, b.TRIES))
        kept[u]["n"] = 1
        kept = add_from_sites([place("Marchesi", u)], kept, lambda x: (["marchesi1824"], None), week)
        self.assertEqual(kept[u], {"i": ["marchesi1824"], "h": None, "v": b.READER, "w": week})
        add_from_sites([place("Marchesi", u)], kept, lambda x: self.fail("già visto"), week)
    def test_empty_page_does_not_erase(self):
        """Una pagina vuota una volta sola non cancella; se manca anche la settimana dopo, sì."""
        h, u = ["12:00-15:00"] * 7, "https://marchesi.it"
        week = next(w for w in range(8) if due(u, w))
        kept = {u: {"i": ["marchesi1824"], "h": h, "v": b.READER}}
        def visit(result, w):
            ps = [place("Marchesi", u)]
            return add_from_sites(ps, kept, lambda _: result, w), (ps[0]["instagramHandle"], ps[0].get("hours"))
        empty = ([], None)
        kept, shown = visit(empty, week)
        self.assertEqual(shown, ("marchesi1824", h))
        same, shown = visit((["altro"], None), week)  # già visto in questa settimana: non si rilegge
        self.assertEqual((same, shown), (kept, ("marchesi1824", h)))
        self.assertNotIn("m", visit((["marchesi1824"], h), week + 1)[0][u])
        kept, shown = visit(empty, week + 1)
        self.assertEqual((shown, kept[u]), ((None, None), {"i": [], "h": None, "v": b.READER, "w": week + 1}))
    def test_phone_ties_the_site_to_the_place(self):
        week = ["12:00-15:00"] * 7
        for found, hours in ((([], week, True), week), (([], week), None)):
            p = {**place("Fermati Qui", "https://lorologiosrl.it"), "phone": "+39 02 12345678"}
            kept = add_from_sites([p], {}, lambda u: self.assertEqual(b.PHONES[u], {"12345678"}) or found)
            self.assertEqual(p.get("hours"), hours)
            p = {**place("Fermati Qui", "https://lorologiosrl.it"), "phone": "+39 02 12345678"}
            add_from_sites([p], kept, lambda u: None)  # e resta anche senza rileggerlo
            self.assertEqual(p.get("hours"), hours)
    def test_rotation(self):
        urls = [f"https://s{i}.it" for i in range(200)]
        turns = [sum(due(u, w) for w in range(8)) for u in urls]
        self.assertEqual(set(turns), {1})
        seen = []
        week = next(w for w in range(8) if not due("https://old.it", w))
        add_from_sites([place("Old", "https://old.it"), place("New", "https://new.it")], {"https://old.it": {"i": [], "h": None, "v": b.READER, "w": -1}},
                       lambda u: seen.append(u) or ([], None), week)
        self.assertEqual(seen, ["https://new.it"])
    def test_big_towns_first(self):
        towns = [("grande", 0, 30)] + [(f"medio{n}", n, 5) for n in range(1, b.BIG_TOWNS)] + [("paese", 99, 2)]
        ps = [{**place(f"{name} {i}", f"https://{name}{i}.it"), "c": c} for name, c, many in towns for i in range(many)]
        seen = []
        with mock.patch.object(b, "ThreadPoolExecutor", lambda n: ThreadPoolExecutor(1)):
            add_from_sites(ps, {}, lambda u: seen.append(u) or ([], None))
        self.assertEqual(len(seen), len(ps))
        self.assertTrue(all("paese" in u for u in seen[-2:]))

    def test_visit_limit(self):
        """I siti rimasti fuori non risultano visti: toccherà a loro la volta dopo."""
        ps, kept = [place(f"P{i}", f"https://p{i}.it") for i in range(5)], {}
        for n in (2, 4, 5):
            kept = add_from_sites(ps, kept, lambda u: ([], None), next(w for w in range(8) if not any(due(p["websiteURL"], w) for p in ps)), limit=2)
            self.assertEqual(len(kept), n)
    def test_hours_from_site(self):
        """Un sito visto solo per Instagram si rivisita; valgono solo i siti propri, e gli orari di OSM hanno la precedenza."""
        h = ["12:00-15:00"] * 7
        ps = [place("Marchesi", "https://marchesi.it", "m"), place("Luini", "https://luini.it", "l"), place("Bar Rossi", "https://centrocommerciale.it", "r"),
              place("Bagno Classe", "https://bagnoclasse.it", "b")]
        ps[1]["hours"] = ["08:00-20:00"] * 7
        ps[0]["hoursText"] = "?"
        week = next(w for w in range(8) if not due("https://marchesi.it", w))
        kept = add_from_sites(ps, {"https://marchesi.it": ["m"]}, lambda u: (["m"], h), week)
        self.assertEqual((ps[0]["hours"], ps[0]["hoursFrom"], "hoursText" in ps[0]), (h, "site", False))
        self.assertEqual(ps[1]["hours"][0], "08:00-20:00"); self.assertNotIn("hours", ps[2]); self.assertNotIn("hours", ps[3])
        self.assertEqual(kept["https://marchesi.it"], {"i": ["m"], "h": h, "v": b.READER, "w": week})
        add_from_sites(ps[:1], kept, lambda u: self.fail("già visto"), week)
    def test_small_towns_do_not_wait(self):
        """Prima gli orari, poi Instagram; il paese con 4 siti si completa mentre la città da 400 avanza."""
        ps = [{**place(f"Trattoria Numero{i:03}", f"https://numero{i:03}.it"), "c": int(i >= 400)} for i in range(404)]
        ps += [{**place("Zeta", "https://nomediverso.it"), "c": 2}]
        seen = []
        add_from_sites(ps, {}, lambda u: seen.append(u) or ([], None), limit=60)
        self.assertEqual(len(seen), 60); self.assertNotIn("https://nomediverso.it", seen)
        self.assertEqual(sum(u >= "https://numero400" for u in seen), 4)
    def test_new_reader_reads_again(self):
        seen, sites = [], {"https://rossi.it": {"i": [], "h": None}, "https://verdi.it": {"i": [], "h": ["12:00-15:00"] * 7}}
        ps = [place("Rossi", "https://rossi.it", "r"), place("Verdi", "https://verdi.it", "v")]
        add_from_sites(ps, sites, lambda u: seen.append(u) or ([], None), limit=1)
        self.assertEqual(seen, ["https://rossi.it"]) # prima chi non ha orari
    def test_hijacked(self):
        page = lambda title, body: f"<title>{title}</title><body>{body}</body>"
        bets = "casino slot roulette jackpot poker " * 5
        self.assertTrue(b.is_hijacked("http://www.aromaosteria.it", "http://www.aromaosteria.it/", page("Mafia Casino Italia: Bonus", bets)))
        self.assertTrue(b.is_hijacked("http://a.it", "https://www.afternic.com/a.it", page("", "x" * 900)))
        self.assertTrue(b.is_hijacked("http://a.it", "http://a.it/", "<script>window.onload=function(){window.location.href=\"/lander\"}</script>"))
        self.assertTrue(b.is_hijacked("http://a.it", "http://a.it/", page("a.it", "Questo sito web è in vendita!")))
        self.assertFalse(b.is_hijacked("https://officinamilano.eu", "https://officinamilano.eu/", page("Cocktail Bar - Officina Milano", bets)))  # spam nascosto
        self.assertFalse(b.is_hijacked("https://ristorantecasino.it", "https://ristorantecasino.it/", page("Casinò di Sanremo, ristorante", bets)))
        self.assertFalse(b.is_hijacked("https://luini.it", "https://luini.it/", page("Panzerotti", "Serata poker e slot machine. " + "menu " * 90)))
    def test_lost_sites(self):
        ps = [{**place("A", "https://a.it", "a_ig"), "hours": ["12:00-15:00"] * 7, "hoursFrom": "site"}, {**place("B", "https://www.b.it"), "hours": ["12:00-15:00"] * 7},
              place("C", "https://c.it/sede?x=1"), place("D", "https://d.it"), place("E", None)]
        self.assertEqual(b.drop_lost_sites(ps, {"https://a.it": {"x": b.GONE}, "https://c.it/sede?x=1": {"x": b.HOME}, "https://d.it": {"i": []}}, {"www.b.it"}), (2, 1))
        self.assertEqual([p["websiteURL"] for p in ps], [None, None, "https://c.it/", "https://d.it", None])
        self.assertEqual((ps[0]["instagramHandle"], "hours" in ps[0], "hoursFrom" in ps[0], "hours" in ps[1]), ("a_ig", False, False, True))
    def test_dead_hosts(self):
        asked = []
        self.assertEqual(b.dead_hosts({"vivo.it", "morto.it", "lento.it"}, lambda h: asked.append(h) or h == "vivo.it" or (h == "lento.it" and asked.count(h) > 1)), {"morto.it"})
        self.assertEqual(b.dead_hosts({f"s{i}.it" for i in range(200)}, lambda h: False), set())  # è la rete che non va
    def test_chain_site_is_nobodys(self):
        ps = [place("Roadhouse", "https://roadhouse.it"), place("Roadhouse", "https://roadhouse.it"), place("Luini", "https://luini.it")]
        ps[1]["latitude"] += 1
        self.assertEqual(b.owned_sites(ps), {"https://luini.it"})
    def test_branches(self):
        ps = [place("Grom", "https://www.grom.it/a", "gromgelato"), place("GROM", "https://grom.it"), place("Altro", "https://grom.it")]
        self.assertEqual(share_between_branches(ps), 1)
        self.assertEqual([p["instagramHandle"] for p in ps], ["gromgelato", "gromgelato", None])
        ps = [place("A", "https://a.it", "a1"), place("A", "https://a.it", "a2"), place("A", "https://a.it")]
        self.assertEqual(share_between_branches(ps), 0)
    def test_private_addresses(self):
        for bad in ("http://127.0.0.1/", "http://192.168.1.1/", "http://169.254.169.254/", "http://1.1.1.1:8080/", "file:///etc/passwd"):
            with self.assertRaises(ValueError, msg=bad): check_public(bad)

def square(name, x0, y0, x1, y1):
    return {"properties": {"name": name, "prov_acr": "XX"},
            "geometry": {"type": "Polygon", "coordinates": [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]}}

class Geography(unittest.TestCase):
    comuni = Comuni({"features": [square("Alfa/Alpha", 9.0, 45.0, 9.1, 45.1), square("Beta", 9.1, 45.0, 9.2, 45.1)]})
    def test_comune(self):
        self.assertEqual(self.comuni.items[self.comuni.find(45.05, 9.05)][0], "Alfa")
        self.assertEqual(self.comuni.items[self.comuni.find(45.05, 9.15)][0], "Beta")
        self.assertIsNone(self.comuni.find(45.05, 9.25))
    def test_outside_takes_nearest(self):
        ps = [{"latitude": 45.05, "longitude": x} for x in (9.19, 9.21, 12.0)]
        kept, lost, dropped = assign_comuni(ps, self.comuni)
        self.assertEqual(([p["c"] for p in kept], lost, dropped), ([1, 1], 2, 1))
    def test_center_is_the_dense_part(self):
        ps = [{"latitude": 45.0521, "longitude": 9.0521}] * 5 + [{"latitude": 45.09, "longitude": 9.01}] * 3
        self.assertEqual(center_of(ps), (45.0521, 9.0521))
    def test_tile(self):
        self.assertEqual(tile_of({"latitude": 45.4655, "longitude": 9.189}), "454_91")

class Overture(unittest.TestCase):
    ROW = {"id": "0123abcd-0000-4000-8000-000000000000", "name": "Caffe Brisotti S.r.l.", "confidence": 0.98, "cat": "coffee_shop",
           "address": "CORSO VITTORIO EMANUELE II, 45", "websites": None, "socials": ["https://www.facebook.com/292098690892967"],
           "phones": ["+390874000000"], "meta": True, "lat": 41.5603, "lon": 14.6627}

    def place(self, **k):
        return b.from_overture({**self.ROW, **k})

    def test_conversione(self):
        p = self.place()
        self.assertEqual((p["name"], p["categoria"], p["facebook"]), ("Caffe Brisotti", "Caffè", "292098690892967"))
        self.assertEqual(p["address"], "Corso Vittorio Emanuele II, 45")
        self.assertEqual(self.place(websites=["https://www.instagram.com/shabby/?hl=it"])["instagramHandle"], "shabby")

    def test_scarti(self):
        self.assertIsNone(self.place(confidence=0.5))
        self.assertIsNone(self.place(cat="winery"))
        self.assertIsNone(self.place(meta=False, confidence=0.7))
        self.assertIsNone(self.place(socials=None, phones=None))
        self.assertIsNone(self.place(meta=False, socials=None, name="Elettromeccanica Di Rienzo"))
        self.assertIsNotNone(self.place(meta=False, socials=None, name="Cafe Prestige"))

    def test_unione(self):
        osm = b.to_place({"type": "node", "id": 1, "lat": 41.5604, "lon": 14.6628, "tags": {"amenity": "cafe", "name": "Brisotti"}})
        places = [osm]
        far = self.place(id="ffff", lat=41.60)
        shifted = self.place(id="dddd", lat=41.605)  # stesso indirizzo, segnaposto spostato
        other = self.place(id="eeee", name="Bar Centrale", socials=["https://facebook.com/barcentrale"], phones=None)
        self.assertEqual(b.merge_overture(places, [self.place(), far, shifted, other]), (1, 2))
        self.assertEqual((osm["facebook"], osm["id"], osm["address"]), ("292098690892967", "osm-n1", "Corso Vittorio Emanuele II, 45"))
        self.assertNotIn("_key", osm)

    def test_doppioni(self):
        def osm(id, name, lat=41.5604, hours=None, **k):
            tags = {"amenity": "bar", "name": name, **k, **({"opening_hours": hours} if hours else {})}
            return b.to_place({"type": "node", "id": id, "lat": lat, "lon": 14.6628, "tags": tags})
        open_, phone = osm(1, "Bar Da Po'", hours="Mo-Su 08:00-20:00"), osm(2, "Bar da Po", phone="+39 0874 000000")
        kept, n = b.merge_twins([phone, open_])
        self.assertEqual((n, [p["id"] for p in kept]), (1, ["osm-n1"]))
        self.assertTrue(kept[0]["hours"] and kept[0]["phone"])
        separate = [[osm(1, "Bar Sport"), osm(2, "Bar Sport", lat=41.561)],                        # 67 metri
                    [osm(1, "Bar Roma"), osm(2, "Bar Milano")], [osm(1, "Bar"), osm(2, "Caffè")],  # nomi solo generici
                    [osm(1, "Bar Sport", hours="Mo-Su 08:00-20:00"), osm(2, "Bar Sport", hours="Mo-Su 18:00-23:00")],
                    [osm(1, "Il Cibreo"), osm(2, "Il Cibreo Trattoria", amenity="restaurant")]]
        for pair in separate:
            self.assertEqual(b.merge_twins(pair)[1], 0, pair)
        self.assertEqual(b.merge_twins([osm(1, "La Palma Bar"), osm(2, "La Palma")])[1], 1)

    def test_facebook(self):
        self.assertEqual(b.clean_facebook("https://it-it.facebook.com/pages/Bar-Sport/123456?ref=x"), "123456")
        self.assertIsNone(b.clean_facebook("https://www.facebook.com/profile.php?id=1"))
        self.assertIsNone(b.clean_facebook("https://evil.example/x"))


class Files(unittest.TestCase):
    def test_hours_come_first(self):
        import json, tempfile
        from types import SimpleNamespace
        ps = [{"id": f"p{i}", "name": f"P{i}", "address": a, "latitude": 45.4612345, "longitude": 9.1912345, "c": 1, **({"hours": ["12:00-15:00"] * 7} if h else {})}
              for i, (a, h) in enumerate([("Via Z", False), ("Via A", False), ("Via M", True)])]
        old = b.OUT
        try:
            with tempfile.TemporaryDirectory() as t:
                b.OUT = Path(t) / "data"
                b.write(ps, SimpleNamespace(items={1: ("Milano", "MI")}, regions={"Lombardia": [1]}), "2026-12-27")
                rows = (b.OUT / "t" / "454_91.json").read_text().splitlines()
                self.assertEqual([rows[0], rows[-1]], ["[", "]"])  # una riga per locale: ci conta store.js
                self.assertEqual([x["id"] for x in json.loads("".join(rows))], ["p2", "p1", "p0"])
                self.assertIn('"hours":[', rows[1]); self.assertIn('"latitude":45.46123,', rows[1])
                self.assertEqual(json.loads((b.OUT / "index.json").read_text())["hoursFirst"], 1)
        finally:
            b.OUT = old

if __name__ == "__main__":
    unittest.main()
