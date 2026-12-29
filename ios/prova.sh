#!/bin/bash
# Apre l'app nel simulatore, controlla le funzioni native e fotografa le schermate.
# Uso: ios/prova.sh <cartella>, dopo aver costruito in ios/build
set -u
out=$(cd "$1" && pwd)
app=$(cd "$(dirname "$0")" && pwd)/build/Build/Products/Debug-iphonesimulator/Aperto.app
id=com.francescadilallo.aperto
log="$out/registro.txt"
# a volte un comando del simulatore non finisce mai: dopo 5 minuti si passa oltre
xcrun() { perl -e 'alarm 300; exec @ARGV' /usr/bin/xcrun "$@"; }

phone=$(xcrun simctl list devices available -j | python3 -c "
import json, sys
phones = [d for r, ds in sorted(json.load(sys.stdin)['devices'].items()) if 'iOS' in r for d in ds if 'iPhone' in d['name']]
best = [d for d in phones if 'Pro Max' in d['name']] or phones
print(best[-1]['udid'], best[-1]['name'])")
echo "telefono: $phone" | tee -a "$log"
udid=${phone%% *}
xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
# telefono in italiano, con l'ora su 24
xcrun simctl spawn "$udid" defaults write -g AppleLanguages -array it-IT
xcrun simctl spawn "$udid" defaults write -g AppleLocale it_IT
xcrun simctl shutdown "$udid"; xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
xcrun simctl status_bar "$udid" override --time 18:30 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
xcrun simctl install "$udid" "$app" || exit 1

wait_data='const until = async (f, s) => { for (let i = 0; i < s * 10; i++) { try { if (f()) return true; } catch {} await new Promise(r => setTimeout(r, 100)); } return false; };
const pause = s => new Promise(r => setTimeout(r, s * 1000));
const ready = await until(() => dataState === "ready" && here.km >= 8, 60), secondi = Math.round(performance.now() / 100) / 10;'

# le strade arrivano a pezzi: la foto si fa quando ci sono tutte
mappa_pronta='await until(() => [...mapLayers].every(l => l.getMaplibreMap()?.areTilesLoaded()), 40); await pause(8);'
# per lo store: il locale aperto più vicino che ha Instagram, sito e telefono
scheda='showDetail(nearby().map(x => x.l).find(l => isOpen(l) && l.instagramHandle && l.websiteURL && l.phone)); await pause(5);'
# scena <nome> <lingua> <secondi> <script>: apre l'app, esegue lo script e fotografa
quando="2026-12-18T17:30:00Z" # un venerdì normale, 18:30 in Italia
scena() {
  echo "== $1 ($(date +%H:%M:%S))" | tee -a "$log"
  xcrun simctl terminate "$udid" $id 2>/dev/null
  xcrun simctl location "$udid" set 45.4655,9.189 2>&1 | tee -a "$log"
  SIMCTL_CHILD_APERTO_DATE="$quando" SIMCTL_CHILD_APERTO_JS="$4" xcrun simctl launch --console-pty "$udid" $id -AppleLanguages "($2)" -AppleLocale "$2_IT" > /tmp/scena.txt 2>&1 &
  for _ in $(seq 100); do grep -qa "APERTO_RESULT" /tmp/scena.txt && break; sleep 1; done
  sleep "$3"
  foto "$1"
  grep -a "APERTO_POSIZIONE" /tmp/scena.txt | tee -a "$log"
  grep -a "APERTO_RESULT" /tmp/scena.txt | tee -a "$log" || { echo "NESSUNA RISPOSTA" | tee -a "$log"; tail -20 /tmp/scena.txt >> "$log"; }
}
# il simulatore a volte non dà la posizione appena acceso: fino a tre tentativi, tutti nel registro
con_posizione() {
  for _ in 1 2 3; do
    scena "$@"
    grep -qaE 'widget senza posizione|"fonte":"city"' /tmp/scena.txt || return 0
    xcrun simctl location "$udid" clear; sleep 5
  done
}
foto() { xcrun simctl io "$udid" screenshot --type=jpeg "$out/$1.jpg" >/dev/null 2>&1; }

scena 0-benvenuto it 2 'return "benvenuto";'
xcrun simctl privacy "$udid" grant location $id
con_posizione 1-vicino it 2 "if (!localStorage.mlObSeen) document.getElementById('ob-start').click(); $wait_data
  const l = Store.all().find(x => x.instagramHandle);
  const before = history.length; showDetail(l); const deep = location.hash; history.back(); await pause(1);
  return JSON.stringify({ ready, fonte: here.source, citta: here.city.name, aperti: document.getElementById('vicino-subtitle').textContent, lingua: I18N.lang,
    native: !!nativeApp, cronologia: history.length > before && deep.startsWith('#locale=') && isActive('vicino'), benvenuto: localStorage.mlObSeen, secondi });"
# riaperta: i locali dell'ultima volta si vedono subito
scena 1b-riaperta it 1 "$wait_data return JSON.stringify({ riaperta: ready, fonte: here.source, secondi });"
scena 2-mappa it 3 "$wait_data openTab('mappa'); const gl = await until(() => mapLayers.size > 0, 40); $mappa_pronta
  return JSON.stringify({ gl, pin: document.querySelectorAll('.pin').length, riserva: document.querySelectorAll('.leaflet-tile').length });"
scena 3-quartieri it 2 "$wait_data openTab('scopri'); await pause(6);
  return JSON.stringify({ foto: [...document.querySelectorAll('#city-list img')].filter(i => i.naturalWidth).length });"
scena 3b-quando it 2 "$wait_data document.querySelector('#cat-bar .when-chip').click(); await pause(1); document.querySelector('[data-when=cena]').click(); await pause(2); return document.getElementById('clock').textContent + ' ' + document.getElementById('vicino-subtitle').textContent;"
scena 4-dettaglio it 2 "$wait_data showDetail(Store.all().find(x => x.id === 'marchesi-duomo')); await pause(5); return currentDetail.name;"
scena 4b-aperto it 2 "$wait_data $scheda return currentDetail.name;"
scena 4c-confronto it 1 "$wait_data document.querySelector('#vicino-list .locale-open').click(); await pause(2); document.getElementById('compare-next').click(); await pause(4); const giusto = currentDetail === _rows[1]; history.back(); await pause(1); const elenco = isActive('vicino'); document.querySelector('#vicino-list .locale-open').click(); document.getElementById('compare-next').click(); await pause(4); return 'confronto giusto=' + giusto + ' indietro=' + elenco;"
scena 5-condividi it 3 "$wait_data shareLocale(Store.all().find(x => x.id === 'marchesi-duomo')); return 'condividi';"
scena 6-scuro-inglese en 2 "localStorage.mlTheme = 'dark'; applyLook(); applyTexts(); $wait_data const lingua = I18N.lang; showZona('Milano', 'Navigli'); await pause(4); localStorage.removeItem('mlTheme'); return lingua;"
# testo ingrandito nelle impostazioni dell'iPhone: si misura una scritta vera, che deve crescere
xcrun simctl ui "$udid" content_size accessibility-extra-large || echo "testo non ingrandito" | tee -a "$log"
sleep 3
scena 6b-testo-grande it 2 "$wait_data const root = document.documentElement, scritta = document.createRange(); scritta.selectNodeContents(document.querySelector('.logo')); const larga = () => scritta.getBoundingClientRect().width, ora = larga(), testo = getComputedStyle(root).getPropertyValue('--text'); root.style.setProperty('--text', 1); const prima = larga(); root.style.setProperty('--text', testo); return JSON.stringify({ testo, esceDiLato: root.scrollWidth > innerWidth, scritteIngrandite: ora / prima > 1.25 });"
xcrun simctl ui "$udid" content_size large
export SIMCTL_CHILD_APERTO_OFFLINE=1
scena 7-senza-rete it 1 "$wait_data return JSON.stringify({ senzaRete: ready, locali: Store.all().length });"
unset SIMCTL_CHILD_APERTO_OFFLINE
export SIMCTL_CHILD_APERTO_WIDGET=1
con_posizione 8-widget it 2 ""
unset SIMCTL_CHILD_APERTO_WIDGET

# un locale toccato nel widget apre la sua scheda
link=$(grep -ao 'apertoapp://[^ ]*' "$log" | tail -1)
SIMCTL_CHILD_APERTO_LINK="$link" scena 9-dal-widget it 1 "$wait_data await until(() => isActive('detail'), 10); await pause(4); return 'dal widget: ' + currentDetail.name;"

# Comandi Rapidi, ricerca dell'iPhone e scorciatoie dell'icona
export SIMCTL_CHILD_APERTO_COMANDO=1
con_posizione 11-comando it 2 ""
con_posizione en-11-comando en 2 ""
unset SIMCTL_CHILD_APERTO_COMANDO
scena 12-preferito it 1 "$wait_data favorites.clear(); toggleFav(Store.all().find(x => x.id === 'marchesi-duomo')); await pause(4); return 'preferito ' + favorites.size;"
# la barra in basso è quella di iOS e quella della pagina è nascosta; con un pannello aperto sparisce
scena 15-barra it 2 "$wait_data await pause(1); const barra = document.documentElement.classList.contains('native-tabs') && getComputedStyle(document.querySelector('.tab-bar')).display === 'none' && getComputedStyle(document.documentElement).getPropertyValue('--tab-h'); showDetail(nearby()[0].l); await pause(4); return 'barra di iOS=' + barra;"
scena 15b-pannello it 1 "$wait_data document.querySelector('#cat-bar .when-chip').click(); await pause(2); return 'pannello';"
# segni e lista per gli amici: si apre il foglio di condivisione dell'iPhone
scena 14-lista it 2 "$wait_data const due = nearby().slice(0, 2).map(x => x.l); due.forEach(l => { if (!favorites.has(l.id)) toggleFav(l); }); showDetail(due[0]); document.querySelector('[data-mark=want]').click(); await pause(1); const segno = marks.get(due[0].id); openTab('preferiti'); document.getElementById('fav-share').click(); document.querySelectorAll('.pick').forEach((b, i) => { if (i < 2) b.click(); }); const pronta = !document.getElementById('list-send').disabled; document.getElementById('list-send').click(); await pause(3); return 'lista pronta=' + pronta + ' segno=' + segno;"
SIMCTL_CHILD_APERTO_SCORCIATOIA=preferiti scena 13-scorciatoia it 1 "$wait_data await pause(1); return 'scorciatoia ' + activeScreen();"

# le stesse schermate in inglese, per lo store
con_posizione en-1-vicino en 2 "$wait_data return 'inglese ' + I18N.lang;"
scena en-2-mappa en 3 "$wait_data openTab('mappa'); await until(() => mapLayers.size > 0, 40); $mappa_pronta return 'mappa';"
scena en-3b-quando en 2 "$wait_data document.querySelector('#cat-bar .when-chip').click(); await pause(1); document.querySelector('[data-when=cena]').click(); await pause(2); return 'quando';"
scena en-4b-aperto en 2 "$wait_data $scheda return currentDetail.name;"
export SIMCTL_CHILD_APERTO_WIDGET=1
con_posizione en-8-widget en 2 ""
unset SIMCTL_CHILD_APERTO_WIDGET

# per ultima: la finestra del permesso resta sopra a tutto
xcrun simctl terminate "$udid" $id; xcrun simctl privacy "$udid" reset location $id
scena 10-permesso it 4 "locate(); return 'permesso';"

xcrun simctl listapps "$udid" | grep -a "aperto" | tee -a "$log"
for atteso in '"ready":true,"fonte":"gps","citta":"Milano"' '"riaperta":true,"fonte":"gps"' '"gl":true' '"senzaRete":true' '"testo":"1.35","esceDiLato":false,"scritteIngrandite":true' 'Stasera alle 20:30.' 'widget aperti=' 'widget di notte: ' 'dal widget: ' 'comando rapido: Ci sono ' 'comando rapido: There are ' 'comando=true' 'preferiti nella ricerca=1 primo=marchesi-duomo@' 'scorciatoia preferiti' 'confronto giusto=true indietro=true' 'lista pronta=true segno=want' 'barra di iOS=49px'; do
  grep -qaF "$atteso" "$log" || { echo "PROVA FALLITA: $atteso" | tee -a "$log"; exit 1; }
done
# app e widget devono contare gli stessi locali; pochi di scarto: il widget esclude chi chiude entro 15 minuti
app=$(sed -n 's/.*"fonte":"gps".*"aperti":"\([0-9]*\).*/\1/p' "$log" | head -1)
widget=$(sed -n 's/.*widget aperti=\([0-9]*\).*/\1/p' "$log" | tail -1)
[ $((app - widget)) -ge -3 ] && [ $((app - widget)) -le 3 ] || { echo "PROVA FALLITA: app $app aperti, widget $widget" | tee -a "$log"; exit 1; }
echo "PROVE SUPERATE" | tee -a "$log"
