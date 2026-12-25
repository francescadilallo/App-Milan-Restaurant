import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from build_places import parse_hours, clean_url, clean_instagram, categorize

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

if __name__ == "__main__":
    unittest.main()
