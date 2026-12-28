#!/bin/bash
# Compila la versione per lo store (iPhone vero, Release) in ios/build/Aperto.xcarchive e ne controlla il contenuto.
# Non è firmata: la firma si mette al momento di caricarla (.github/workflows/testflight.yml).
# Uso: ios/archivia.sh [numero di build]
set -eu -o pipefail
cd "$(dirname "$0")"
xcodegen generate >/dev/null
rm -rf build/Aperto.xcarchive
xcodebuild archive -project Aperto.xcodeproj -scheme Aperto -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath build -archivePath build/Aperto.xcarchive CURRENT_PROJECT_VERSION="${1:-1}" CODE_SIGNING_ALLOWED=NO 2>&1 \
  | tee /tmp/archivio.log | grep -E "error:|warning:|ARCHIVE" || { tail -40 /tmp/archivio.log; exit 1; }

app=build/Aperto.xcarchive/Products/Applications/Aperto.app
manca() { echo "ARCHIVIO NON VALIDO: $1"; exit 1; }
for file in web/index.html web/hours.js PrivacyInfo.xcprivacy Assets.car PlugIns/Widget.appex/hours.js; do
  [ -f "$app/$file" ] || manca "$file"
done
[ -d "$app/Metadata.appintents" ] || manca "l'azione per Comandi Rapidi"
[ "$(plutil -extract UIApplicationShortcutItems raw "$app/Info.plist")" = 3 ] || manca "le scorciatoie dell'icona"
[ ! -e "$app/web/data" ] || manca "contiene i dati dei locali"
for plist in "$app/Info.plist" "$app/PlugIns/Widget.appex/Info.plist"; do
  [ "$(plutil -extract CFBundleVersion raw "$plist")" = "${1:-1}" ] || manca "numero di build in $plist"
  # con l'iPad Apple pretende anche l'orientamento orizzontale e rifiuta il caricamento
  [ "$(plutil -extract UIDeviceFamily json -o - "$plist")" = "[1]" ] || manca "non è solo per iPhone: $plist"
done
# le funzioni per le prove automatiche non devono finire nello store
if grep -qa "APERTO_JS" "$app/Aperto"; then manca "codice di prova"; fi
echo "ARCHIVIO PRONTO: $(du -sh "$app" | cut -f1 | tr -d ' '), $(lipo -archs "$app/Aperto")"
