# Aperto. 🍽️

Bar, ristoranti e pasticcerie **aperti adesso, vicino a te**, in tutta Italia, con link diretto a Instagram, sito e
indicazioni. In italiano e in inglese; il titolo segue la città in cui ti trovi ("Aperto a Bologna.").

Il repository contiene:
- **Web app** (`docs/`), pubblicata con GitHub Pages: è quella aggiornata.
- **App per iPhone** (`ios/`): le stesse pagine del sito dentro un'app nativa. Vedi [App per iPhone](#app-per-iphone).

`MilanoLocali/` è la prima versione in SwiftUI, solo Milano: non viene più compilata, ma `locali.json` contiene ancora i locali curati a mano.

## Web app

```bash
pip install osmium duckdb                                       # serve solo per scaricare i dati
python3 scripts/build_places.py                                 # scarica i dati in docs/data (serve la prima volta)
python3 scripts/build_places.py --no-sites                      # come sopra, senza visitare i siti dei locali
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs   # poi apri http://localhost:8080
python3 tests/test_build_places.py                              # test importazione dati
python3 tests/test_site_hours.py                               # test orari letti dai siti
node --test tests/*.test.js                                     # test orari, testi e quartieri
node tests/browser.mjs                                         # prove nel browser come su iPhone (serve Chrome)
```

Su Mac, se Python non trova i certificati: `SSL_CERT_FILE=/etc/ssl/cert.pem python3 scripts/build_places.py`.

| File | Contenuto |
|---|---|
| `docs/app.js` | schermate, filtri, scelta del momento ("Quando"), mappa, preferiti |
| `docs/store.js` | carica solo i dati intorno al punto in cui si cerca |
| `docs/zones.js` | quartieri di 12 grandi città: centro, foto e descrizione nelle due lingue |
| `docs/sw.js` | uso senza rete |
| `docs/i18n.js` | testi in italiano e inglese |
| `docs/hours.js` | calcolo di aperto/chiuso, festività e patroni, prossima apertura |
| `scripts/build_places.py` | unisce i dati di OpenStreetMap e Overture Maps, toglie i doppioni e cerca nei loro siti Instagram e orari |
| `scripts/site_hours.py` | legge gli orari dal sito di un locale; nel dubbio non restituisce nulla |

**I dati non stanno in `main`.** Il workflow *Aggiorna locali* li rigenera ogni giorno e li salva nel branch `data`,
che contiene sempre un solo commit; *Deploy GitHub Pages* li unisce a `docs/` al momento della pubblicazione.
A ogni esecuzione cerca Instagram e orari in al massimo 20.000 siti (`MAX_VISITS`): i siti nuovi si completano in più volte.
Toglie anche i siti che non sono più del locale: domini spenti, pagine sparite, domini in vendita o finiti a casinò online.
Se si migliora `site_hours.py`, aumentare `READER` in `build_places.py`: i siti senza orari verranno riletti.
Gli orari trovati così hanno `hoursFrom: "site"`; valgono solo se il sito è di quel locale e quelli di OpenStreetMap mancano.
GitHub esegue i workflow programmati solo dal branch predefinito, che quindi deve essere `main`.

- `docs/data/index.json`: i comuni con almeno un locale e l'elenco dei riquadri.
- `docs/data/t/<lat>_<lon>.json`: i locali di un riquadro di 0,1 × 0,1 gradi.

Per aggiungere un quartiere basta una riga in `docs/zones.js`: ogni locale va al quartiere con il centro più vicino, entro 1,1 km.

Se un orario manca o è ambiguo l'app lo dice, senza indovinare. Per correggerlo basta modificarlo su
[OpenStreetMap](https://www.openstreetmap.org). Dati © OpenStreetMap contributors, licenza ODbL.
Locali e contatti mancanti: [Overture Maps Foundation](https://overturemaps.org) (Meta, Microsoft e altri, CDLA Permissive 2.0;
Foursquare, Apache 2.0).
Mappa: [OpenFreeMap](https://openfreemap.org) © OpenMapTiles, senza chiave; se non si carica resta quella classica di OpenStreetMap.
Foto di città e quartieri: [Wikimedia Commons](https://commons.wikimedia.org).
Confini dei comuni: ISTAT, elaborati da [openpolis](https://github.com/openpolis/geojson-italy).

## App per iPhone

`ios/` contiene un guscio in Swift senza librerie esterne: le pagine di `docs/` vengono copiate nell'app, i dati si scaricano dal sito.

| File | Contenuto |
|---|---|
| `ios/project.yml` | progetto; il file di Xcode si genera con `cd ios && xcodegen generate` |
| `ios/Aperto/WebViewController.swift` | mostra le pagine; i link esterni si aprono nelle loro app |
| `ios/Aperto/SiteFiles.swift` | pagine incluse e copia dei dati per l'uso senza rete |
| `ios/Aperto/Bridge.swift`, `bridge.js` | posizione, condivisione, vibrazione, barra di stato |
| `ios/Widget/`, `ios/Shared/` | widget "Aperti vicino a te" (schermata Home e di blocco); usa lo stesso `docs/hours.js` dell'app |
| `ios/prova.sh` | prova l'app nel simulatore e fotografa le schermate |
| `ios/archivia.sh` | compila la versione per lo store e ne controlla il contenuto |

Non serve un Mac con Xcode: il workflow *App iPhone* la compila su GitHub e salva schermate e registro nel branch `ios-anteprime`.
Le modifiche a `docs/` arrivano sull'app solo con una nuova versione; i dati dei locali invece sono sempre quelli del sito.

I siti che mancano si ricavano dal dominio delle email (`info@nomelocale.it`) e si mostrano solo se rispondono. Per chi ha solo il telefono, o un sito che non esiste più, si provano gli indirizzi più probabili (`nomelocale.it`, `nome-locale.it`…): valgono solo se nella pagina c'è lo stesso numero di telefono. `scripts/foursquare.json` contiene i profili Instagram presi da Foursquare OS Places (Apache 2.0, copia di novembre 2024) e abbinati per nome e posizione.

Per aggiungere o correggere a mano un profilo Instagram: `scripts/profili.json`, con l'id del locale o, per le catene, con il nome.

### Pubblicare

Serve un account Apple Developer. Una volta sola:

1. In [App Store Connect](https://appstoreconnect.apple.com) → *Utenti e accessi* → *Integrazioni* → *API di App Store Connect* crea una chiave con ruolo *Admin* e scarica il file `.p8` (si scarica una volta sola).
2. Nel repository, *Settings → Secrets and variables → Actions*, aggiungi: `APPLE_KEY` (tutto il contenuto del file `.p8`), `APPLE_KEY_ID`, `APPLE_ISSUER_ID` e `APPLE_TEAM_ID`. Non vanno mai scritti nel codice o in chat.
3. In [Identifiers](https://developer.apple.com/account/resources/identifiers/list) registra `com.francescadilallo.aperto` e `com.francescadilallo.aperto.widget`.
4. In App Store Connect crea l'app con l'ID `com.francescadilallo.aperto` e i testi di `ios/store/testi.md`.

Poi, a ogni versione: *Actions → TestFlight → Run workflow*. Il numero di build aumenta da solo; quello di versione è `MARKETING_VERSION` in `ios/project.yml`.

Dopo aver cambiato una foto in `docs/zones.js` va rilanciato `python3 scripts/build_credits.py`, che aggiorna autori e licenze in `docs/crediti.html`.

---

# Prima versione iOS (non più aggiornata)

## Setup Xcode

### 1. Crea il progetto

1. Apri **Xcode** → File → New → Project
2. Scegli **iOS → App**
3. Impostazioni:
   - Product Name: `MilanoLocali`
   - Team: il tuo Apple ID
   - Bundle Identifier: `com.tuonome.MilanoLocali`
   - Interface: **SwiftUI**
   - Language: **Swift**
   - Storage: **SwiftData** ✅
4. Salva il progetto nella cartella `App-Milan-Restaurant/`

### 2. Aggiungi i file sorgente

Trascina nella navigator di Xcode la cartella `MilanoLocali/` (quella con i file Swift).  
Seleziona **"Add to target: MilanoLocali"** per tutti i file.

Elimina il file `ContentView.swift` generato da Xcode (il nostro lo sostituisce).

### 3. Aggiungi il JSON come resource

1. Trascina `MilanoLocali/Resources/locali.json` nel progetto Xcode
2. Spunta **"Copy items if needed"** e **"Add to target"**

### 4. Aggiungi permessi Info.plist

Aggiungi in `Info.plist`:
```
NSLocationWhenInUseUsageDescription → "Per mostrarti i locali vicino a te"
```

### 5. Build & Run

Seleziona un simulatore iPhone e premi **⌘R**.

---

## Come aggiornare i dati

Modifica il file `MilanoLocali/Resources/locali.json` e fai push su GitHub.  
L'app scarica automaticamente i dati aggiornati all'avvio dal URL:

```
https://raw.githubusercontent.com/francescadilallo-cpu/app-milan-restaurant/main/MilanoLocali/Resources/locali.json
```

### Struttura di un locale nel JSON

```json
{
  "id": "id-unico",
  "name": "Nome Locale",
  "zona": "Navigli",
  "categoria": "Cocktail Bar",
  "address": "Via Example, 1, Milano",
  "description": "Descrizione del locale...",
  "latitude": 45.4551,
  "longitude": 9.1730,
  "priceRange": 2,
  "tags": ["cocktail", "aperitivo"],
  "instagramHandle": "handle_instagram",
  "websiteURL": "https://www.sito.it",
  "imageURL": null,
  "isNew": false
}
```

**Zone valide:** Navigli, Brera, Porta Venezia, Isola, Tortona, NoLo, Centrale, Duomo, Moscova, Lambrate, Città Studi, Loreto

**Categorie valide:** Ristorante, Cocktail Bar, Aperitivo, Caffè, Pizza, Osteria, Sushi, Street Food, Rooftop, Vineria

**priceRange:** 1 (€) · 2 (€€) · 3 (€€€) · 4 (€€€€)

---

## Struttura del progetto

```
MilanoLocali/
├── MilanoLocaliApp.swift       # Entry point
├── Models/
│   └── Locale.swift            # LocaleDTO, FavoriteLocale, Zona, Categoria
├── Services/
│   └── DataService.swift       # Fetch remoto + fallback locale
├── ViewModels/
│   └── LocaliViewModel.swift   # Stato app, filtri, preferiti
├── Views/
│   ├── ContentView.swift       # TabView principale
│   ├── HomeView.swift          # Grid zone + filtro categorie
│   ├── ZonaListView.swift      # Lista locali per zona
│   ├── LocaleDetailView.swift  # Scheda dettaglio + mappa
│   ├── MapaView.swift          # Mappa full screen con pin
│   └── FavoritesView.swift     # Preferiti salvati
└── Resources/
    └── locali.json             # Database locali (aggiornabile su GitHub)
```

## Features

- **Scopri per zona** — Navigli, Brera, Isola, NoLo e altre 8 zone
- **Mappa interattiva** — pin per ogni locale con anteprima rapida
- **Filtri** — per categoria (cocktail bar, pizza, osteria…) e zona
- **Ricerca** — cerca per nome, tag o descrizione
- **Preferiti** — salvati localmente con SwiftData (persistono tra le sessioni)
- **Navigazione** — apri direttamente in Apple Maps con indicazioni
- **Aggiornamento dati** — basta modificare il JSON su GitHub
