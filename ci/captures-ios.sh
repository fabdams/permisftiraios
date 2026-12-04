#!/usr/bin/env bash
set -euo pipefail

output="$PWD/capture-output"
mkdir -p "$output"
if ! xcrun simctl list runtimes -j | jq -e '.runtimes[] | select(.isAvailable and .version == "27.2.1")' >/dev/null; then
  python3 -c 'import subprocess; subprocess.run(["xcodebuild", "-downloadPlatform", "iOS", "-buildVersion", "27.2.1", "-architectureVariant", "arm64"], timeout=100, check=True)' > "$output/runtime-download.log" 2>&1 || true
fi
runtime="$(xcrun simctl list runtimes -j | jq -er '
  [.runtimes[] | select(.isAvailable and (.version == "27.2" or .version == "27.2.1"))]
  | sort_by(.version) | last | .identifier
')"
model="com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro"
device="$(xcrun simctl create "FTIRA Screenshots" "$model" "$runtime")"
printf "%s\n%s\n" "$runtime" "$model" > "$output/simulateur.txt"
xcrun simctl boot "$device"
open -gj -a DeviceHub || true
xcrun simctl bootstatus "$device" -b
xcrun simctl spawn "$device" defaults write NSGlobalDomain AppleLanguages -array fr-FR fr
xcrun simctl spawn "$device" defaults write NSGlobalDomain AppleLocale -string fr_FR
xcrun simctl shutdown "$device"
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b
xcrun simctl status_bar "$device" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 --batteryState unplugged --batteryLevel 100 || true
xcrun simctl ui "$device" appearance light || true

snapshot() {
  local name="$1"
  xcrun simctl io "$device" screenshot "$output/$name.png"
  axe describe-ui --udid "$device" --minimal-keys > "$output/$name.json" || true
}

tap_first() {
  local label
  for label in "$@"; do
    if axe tap --label "$label" --udid "$device" >/dev/null 2>&1; then
      sleep 1
      return 0
    fi
  done
  return 1
}

show_site() {
  xcrun simctl openurl "$device" 'https://fabdams.github.io/permisftiraios/'
  sleep 5
}

show_site
if tap_first "Continuer" "Continue" "Commencer" "Start Browsing" "Start Using Safari"; then
  tap_first "Continuer" "Continue" "OK" "Done" "Terminé" || true
  show_site
fi
snapshot "01-ouvrir-dans-safari"
if ! tap_first "Partager" "Share"; then
  if ! tap_first "Menu de la page" "Menu de page" "Page menu" "Page Menu" "Plus" "More"; then
    axe tap -x 375 -y 835 --udid "$device" || true
    sleep 1
  fi
  snapshot "02-menu-safari"
  tap_first "Partager" "Share" || { echo "Le bouton Partager est introuvable."; exit 1; }
fi

ready=false
for attempt in 1 2 3 4; do
  axe describe-ui --udid "$device" --minimal-keys > "$output/03-partage-accessibilite.json"
  snapshot "03-sur-ecran-accueil"
  if tap_first "Sur l’écran d’accueil" "Sur l'écran d'accueil" "Ajouter à l’écran d’accueil" "Add to Home Screen"; then
    ready=true
    break
  fi
  axe gesture scroll-down --distance 0.45 --udid "$device" || axe swipe --start-x 165 --start-y 770 --end-x 165 --end-y 410 --udid "$device" || true
  sleep 1
done
if [[ "$ready" != true ]]; then echo "L’action Sur l’écran d’accueil est introuvable."; exit 1; fi

snapshot "04-ajouter"
tap_first "Ajouter" "Add" || { echo "Le bouton Ajouter est introuvable."; exit 1; }
sleep 2
axe button home --udid "$device" || true
sleep 1
for attempt in 1 2 3; do
  snapshot "05-icone-permis-ftira"
  if tap_first "Permis FTIRA" "FTIRA – Permis de pénétrer" "Permis de pénétrer"; then break; fi
  axe gesture scroll-right --distance 0.55 --udid "$device" || axe swipe --start-x 370 --start-y 425 --end-x 65 --end-y 425 --udid "$device" || true
  sleep 1
done
tap_first "J’ai compris" "J'ai compris" || true
sleep 4
snapshot "06-pret-hors-connexion"
