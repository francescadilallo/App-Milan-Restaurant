#!/usr/bin/env python3
"""Immagini per l'App Store (1320 x 2868, iPhone 6,9"), dalle schermate fatte da ios/prova.sh.
Uso: python3 ios/store/crea.py <cartella delle schermate>   (serve Google Chrome)"""
import os, subprocess, sys, tempfile
from pathlib import Path

CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
shots, out = Path(sys.argv[1]).resolve(), Path(__file__).resolve().parent / "immagini"
out.mkdir(exist_ok=True)
SCENE = [  # nome, schermata, titolo italiano e inglese, sfondo scuro
    ("1-lista", "1-vicino", "I locali intorno a te,<br>in una lista semplice", "Places around you,<br>in one simple list", False),
    ("2-instagram", "4b-aperto", "Guarda Instagram<br>prima di andarci", "Check Instagram<br>before you go", True),
    ("3-mappa", "2-mappa", "Tutti sulla mappa,<br>in tutta Italia", "All on the map,<br>all over Italy", False),
    ("4-quando", "3b-quando", "Stasera, domani<br>o adesso", "Tonight, tomorrow<br>or right now", True),
    ("5-widget", "8-widget", "Chi è aperto,<br>senza aprire l’app", "See who’s open<br>at a glance", False),
]
CSS = """*{box-sizing:border-box;margin:0}body{width:1320px;height:2868px;overflow:hidden;font-family:-apple-system,'SF Pro Display',sans-serif;background:#e9ecf6;color:#1b2a6b}
body.scuro{background:#1b2a6b;color:#fff}h1{padding:170px 60px 0;height:560px;font-size:112px;line-height:1.08;letter-spacing:-.035em;font-weight:700;text-align:center}
.tel{width:1080px;height:2346px;margin:0 auto;border-radius:150px;border:16px solid #0b0d14;overflow:hidden;box-shadow:0 50px 120px rgb(10 16 45/.35)}.tel img{width:100%;display:block}
.w{position:relative;overflow:hidden;margin:0 auto 90px}.w img{position:absolute;width:1320px}"""


def widget(shot, x, y, w, h, zoom):
    """Un riquadro della foto dei widget, ingrandito."""
    return (f'<div class="w" style="width:{w*zoom}px;height:{h*zoom}px;border-radius:{74*zoom}px">'
            f'<img src="file://{shots}/{shot}.jpg" style="width:{1320*zoom}px;left:{-x*zoom}px;top:{-y*zoom}px"></div>')


for lang, name, shot, title, dark in [("it", n, s, it, d) for n, s, it, en, d in SCENE] + [("en", n, "en-" + s, en, d) for n, s, it, en, d in SCENE]:
    if not (shots / f"{shot}.jpg").exists():
        print("manca", shot)
        continue
    (out / lang).mkdir(exist_ok=True)
    body = (f'<div style="height:200px"></div>{widget(shot, 408, 200, 504, 506, 1.75)}{widget(shot, 117, 783, 1086, 506, 1.1)}' if shot.endswith("8-widget")
            else f'<div class="tel"><img src="file://{shots}/{shot}.jpg"></div>')
    with tempfile.TemporaryDirectory() as t:
        page = Path(t) / "p.html"
        page.write_text(f'<!doctype html><meta charset="utf-8"><style>{CSS}</style><body class="{"scuro" if dark else ""}"><h1>{title}</h1>{body}')
        subprocess.run([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--force-device-scale-factor=1",
                        f"--user-data-dir={t}/profilo", f"--screenshot={t}/p.png", "--window-size=1320,2868", page.as_uri()], check=True, stderr=subprocess.DEVNULL, timeout=60)
        # JPEG: Apple non accetta la trasparenza
        subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "90", f"{t}/p.png", "--out", str(out / lang / f"{name}.jpg")], check=True, stdout=subprocess.DEVNULL)
