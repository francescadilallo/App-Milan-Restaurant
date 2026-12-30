import sys, time, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from build_places import parse_hours
from site_hours import site_hours, hours_link, phones

read = lambda *pages: site_hours(pages, parse_hours)
LP, DP = "12:00-15:00", "19:00-23:00"

class Text(unittest.TestCase):
    def same(self, page, *week):
        self.assertEqual(read(page), list(week), page)
    def test_table(self):
        self.same("<td>Lunedì</td><td>chiuso</td> Mar-Ven 12-15, 19-23 Sab: 19.00 – 1:00 Domenica 12:00/15:00", None, *[f"{LP},{DP}"] * 4, "19:00-01:00", LP)
    def test_closed_day(self):
        for t in ("Aperti tutti i giorni dalle 19:00 alle 23:00, chiuso il lunedì", "Chiusi il lunedì. Dalle 19:00 alle 23:00",
                  "Tutti i giorni tranne il lunedì 19:00-23:00", "dal martedì al lunedì (lunedì chiuso) 19.00-23.00", "Lunedì chiuso, mar/dom 19-23"):
            self.same(t, None, *[DP] * 6)
    def test_exception_replaces(self):
        self.same("tutti i giorni 11:00-20:00 domenica e festivi 11:00-15:00", *["11:00-20:00"] * 6, "11:00-15:00")
    def test_english(self):
        self.same("Monday - Saturday 7:00 am - 12:00 am, Sunday closed", *["07:00-24:00"] * 6, None)
    def test_exception_named(self):
        two = "12:30-14:30,19:30-22:30"
        self.same("Dalle 12:30 alle 14:30 e dalle 19:30 alle 22:30 tutti i giorni ad eccezione del martedì", two, None, *[two] * 5)
    def test_slash_between_ranges(self):
        self.same("Mar-Dom: 12.30-14.30/19.30-23.30, lunedì chiuso", None, *["12:30-14:30,19:30-23:30"] * 6)
    def test_only_dinner(self):
        self.same("Mar-Ven 12:00-15:00 19:00-23:00 Sabato 19:00-23:00 (solo a cena) Domenica e lunedì chiuso", None, *[f"{LP},{DP}"] * 4, DP, None)
    def test_hours_before_every_day(self):
        self.same("Orari di apertura 6:30 - 00:30 Lunedì - Domenica", *["06:30-00:30"] * 7)
    def test_text_knows_the_closed_day(self):
        schema = '<script type="application/ld+json">{"@type":"Restaurant","openingHours":"Mo-Su 19:00-23:00"}</script>'
        self.same(schema + "Mar-Dom 19:00-23:00, lunedì chiuso", None, *[DP] * 6)
        self.assertIsNone(read(schema + "Mar-Dom 18:00-22:00, lunedì chiuso"))
    def test_still_refused(self):
        for t in ("Milano: lun-dom 12:00-15:00. Per la sede di Roma in centro: lun-dom 19:00-23:00", "Orario estivo: lun-dom 19:00-23:00",
                  "Consegne a domicilio lun-dom 19:00-23:00", "Uffici: lun-dom 9:00-18:00"):
            self.assertIsNone(read(t), t)
    def test_hours_before_closed_day(self):
        self.same("Orari: 12:00-15:00 / 19:00-23:00, chiuso il martedì", f"{LP},{DP}", None, *[f"{LP},{DP}"] * 5)
        self.same("Dalle 12:00 alle 15:00, domenica chiuso <p>Venite a trovarci, vi aspettiamo in centro</p> Lun-Ven 12:00-15:00 Sab 19:00-23:00 Dom chiuso", *[LP] * 5, DP, None)
        self.assertIsNone(read("Il sabato solo la sera dalle 19:00 alle 23:00. Chiuso la domenica"))
    def test_closed_then_range(self):
        self.same("Chiuso il lunedì mar-dom 12:00-15:00 mar-dom 19:00-23:00", None, *[f"{LP},{DP}"] * 6)
    def test_german(self):
        self.same("Öffnungszeiten: Montag - Samstag: 12.00 - 15.00 und 19.00 bis 23.00 Uhr, Sonntag: Ruhetag", *[f"{LP},{DP}"] * 6, None)
    def test_menu_words(self):
        self.same("Home La cucina Eventi privati Il menu Galleria Foto Contatti Tutti i giorni 12:00-15:00", *[LP] * 7)
        self.assertIsNone(read("Orari della cucina: tutti i giorni 12:00-15:00"))
    def test_shut(self):
        for t in ("Siamo chiusi per la stagione invernale!", "Riapriremo a marzo", "Permanently closed", "Il locale è temporaneamente chiuso"):
            self.assertIsNone(read(t + " <p>Vi aspettiamo in riva al lago con le nostre specialità</p> Aperti tutti i giorni 12:00-15:00"), t)
    def test_doubts(self):
        for t in ("Orari uffici: lun-ven 9:00-13:00, sab 9:00-12:00", "Tutti i giorni 00:00-23:59", "Tutti i giorni 00:00-24:00", "Orari di consegna: tutti i giorni 19:00-22:00", "Orario estivo: tutti i giorni 9:00-24:00",
                  "Tutti i giorni 12:00-15:00 19:00-23:00, chiuso domenica sera", "Lunedì chiuso, da lunedì a venerdì 12:00-24:00, sab-dom 10:00-24:00",
                  "Lunedì dalle 18:00 da martedì a sabato 12:00-14:00 domenica chiuso", "Lun-Ven 9:00-18:00 sab e dom chiuso", "Venerdì 21:00-24:00 musica dal vivo",
                  "Via Roma: lun-dom 12:00-15:00. Prenota ora il tuo tavolo nella nostra seconda sede di via Verdi, aperta: lun-dom 19:00-23:00"):
            self.assertIsNone(read(t), t)
        self.assertIsNone(read("tutti i giorni / all days 12.30 - 14.30 lunedì chiusi a pranzo", "Lun-Dom 12-24"))
    def test_pages_must_agree(self):
        a, b = "Tutti i giorni 12:00-15:00", "Tutti i giorni 19:00-23:00"
        self.assertIsNone(read(a, b)); self.assertEqual(read(a, a, "Aperti a pranzo"), [LP] * 7)
        self.assertIsNone(read(a + " <p>Vi aspettiamo in centro</p> chiuso il lunedì"))

class Schema(unittest.TestCase):
    page = staticmethod(lambda x: '<script type="application/ld+json">{"@type":"Restaurant",%s}</script>' % x)
    def test_specification(self):
        s = '"openingHoursSpecification":[{"dayOfWeek":["Monday","https://schema.org/Tuesday","Friday"],"opens":"07:00 PM","closes":"12:00 AM"},{"dayOfWeek":"Sunday","opens":"00:00","closes":"00:00"}]'
        self.assertEqual(read(self.page(s)), ["19:00-24:00", "19:00-24:00", None, None, "19:00-24:00", None, None])
    def test_short_form_and_defaults(self):
        self.assertEqual(read(self.page('"openingHours":["Mo-Su 12:00-15:00"]')), [LP] * 7)
        self.assertIsNone(read(self.page('"openingHours":["Mo,Tu,We,Th,Fr,Sa,Su 09:00-17:00"]')))

    def test_text_completes_the_schema(self):
        schema = self.page('"openingHours":["Mo-Su 19:00-23:00"]')
        both = [LP + ",19:00-23:00"] * 7
        self.assertEqual(read(schema + "Tutti i giorni 12:00-15:00 e 19:00-23:00"), both)
        self.assertIsNone(read(schema + "Tutti i giorni 12:00-15:00 e 18:00-23:00"))
        self.assertIsNone(read(self.page('"openingHours":["Mo-Su 12:00-15:00, 19:00-23:00"]') + "Tutti i giorni 19:00-23:00"))
        broken = self.page('"openingHours":["aperto sempre"]')
        self.assertIsNone(read(broken)); self.assertEqual(read(broken + "Tutti i giorni 12:00-15:00"), [LP] * 7)
    def test_midnight(self):
        self.assertEqual(read("Tutti i giorni dalle 18:00 a mezzanotte"), ["18:00-24:00"] * 7)

class Pages(unittest.TestCase):
    def test_phones(self):
        page = 'Tel. 02 1234 5678 <a href="tel:+39%20340%201112223">chiama</a> P.IVA 01234567890'
        self.assertLessEqual({"12345678", "01112223"}, phones(page))
    def test_link(self):
        page = '<a href="/menu">Menu</a><a href="https://altro.it/orari">Orari</a><a href="/contatti">Contatti</a>'
        self.assertEqual(hours_link(page, "https://a.it/"), "https://a.it/contatti")
        self.assertIsNone(hours_link(page, "https://a.it/contatti/"))
    def test_hostile_pages_are_fast(self):
        t = time.time()
        for p in ("<!--" * 200_000, "<" * 1_000_000, "lun mar mer " * 100_000, "<script type=application/ld+json>" * 30_000, "<a " * 300_000):
            self.assertIsNone(read(p)); hours_link(p, "https://a.it/")
        self.assertLess(time.time() - t, 30)

if __name__ == "__main__":
    unittest.main()
