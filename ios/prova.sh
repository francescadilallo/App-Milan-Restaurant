#!/bin/bash
# Apre l'app nel simulatore, controlla le funzioni native e fotografa le schermate.
# Uso: ios/prova.sh <cartella>, dopo aver costruito in ios/build
set -u
out=$(cd "$1" && pwd)
app=$(cd "$(dirname "$0")" && pwd)/build/Build/Products/Debug-iphonesimulator/Aperto.app
id=com.francescadilallo.aperto
log="$out/registro.txt"

phone=$(xcrun simctl list devices available -j | python3 -c "
import json, sys
phones = [d for r, ds in sorted(json.load(sys.stdin)['devices'].items()) if 'iOS' in r for d in ds if 'iPhone' in d['name']]
best = [d for d in phones if 'Pro Max' in d['name']] or phones
print(best[-1]['udid'], best[-1]['name'])")
echo "telefono: $phone" | tee -a "$log"
udid=${phone%% *}
xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
xcrun simctl status_bar "$udid" override --time 18:30 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
xcrun simctl location "$udid" set 45.4655,9.189
xcrun simctl install "$udid" "$app" || exit 1

wait_data='const until = async (f, s) => { for (let i = 0; i < s * 10; i++) { try { if (f()) return true; } catch {} await new Promise(r => setTimeout(r, 100)); } return false; };
const pause = s => new Promise(r => setTimeout(r, s * 1000));
const ready = await until(() => dataState === "ready" && here.km >= 8, 60);'

# scena <nome> <lingua> <secondi> <script>: apre l'app, esegue lo script e fotografa
scena() {
  echo "== $1" | tee -a "$log"
  xcrun simctl terminate "$udid" $id 2>/dev/null
  SIMCTL_CHILD_APERTO_JS="$4" xcrun simctl launch --console-pty "$udid" $id -AppleLanguages "($2)" -AppleLocale "$2_IT" > /tmp/scena.txt 2>&1 &
  for _ in $(seq 100); do grep -q "APERTO_" /tmp/scena.txt && break; sleep 1; done
  sleep "$3"
  xcrun simctl io "$udid" screenshot --type=jpeg "$out/$1.jpg" >/dev/null 2>&1
  grep "APERTO_" /tmp/scena.txt | tee -a "$log" || { echo "NESSUNA RISPOSTA" | tee -a "$log"; tail -20 /tmp/scena.txt >> "$log"; }
}

scena 0-benvenuto it 2 'return "benvenuto";'
xcrun simctl privacy "$udid" grant location $id
scena 1-vicino it 2 "localStorage.mlObSeen = '1'; if (geoState === 'pending') locate(); $wait_data
  const l = Store.all().find(x => x.instagramHandle);
  const before = history.length; showDetail(l); const deep = location.hash; history.back(); await pause(1);
  return JSON.stringify({ ready, fonte: here.source, citta: here.city.name, aperti: document.getElementById('vicino-subtitle').textContent, lingua: I18N.lang,
    native: !!nativeApp, cronologia: history.length > before && deep.startsWith('#locale=') && isActive('vicino'), memoria: localStorage.mlObSeen, indirizzo: location.href });"
scena 2-mappa it 3 "$wait_data openTab('mappa'); const gl = await until(() => mapLayers.size > 0, 40); await pause(6);
  return JSON.stringify({ gl, pin: document.querySelectorAll('.pin').length, riserva: document.querySelectorAll('.leaflet-tile').length });"
scena 3-quartieri it 2 "$wait_data openTab('scopri'); await pause(1); document.querySelector('[data-rail=districts]').scrollIntoView({ block: 'center' }); await pause(5);
  return JSON.stringify({ foto: [...document.querySelectorAll('#city-list img')].filter(i => i.naturalWidth).length });"
scena 4-dettaglio it 2 "$wait_data showDetail(Store.all().find(x => x.id === 'marchesi-duomo')); await pause(5); return currentDetail.name;"
scena 5-condividi it 3 "$wait_data shareLocale(Store.all().find(x => x.id === 'marchesi-duomo')); return 'condividi';"
scena 6-scuro-inglese en 2 "localStorage.mlTheme = 'dark'; applyLook(); applyTexts(); $wait_data const lingua = I18N.lang; showZona('Milano', 'Navigli'); await pause(4); localStorage.removeItem('mlTheme'); return lingua;"
grep -q '"ready":true,"fonte":"gps","citta":"Milano"' "$log" || { echo "PROVA FALLITA" | tee -a "$log"; exit 1; }
