#!/usr/bin/env bash
set -euo pipefail

output="$PWD/capture-output"
mkdir -p "$output"
selected="$(xcrun simctl list devices available -j | jq -er '
  [.devices | to_entries[]
   | select(.key == "com.apple.CoreSimulator.SimRuntime.iOS-27-2" or .key == "com.apple.CoreSimulator.SimRuntime.iOS-27-2-1")
   | .key as $runtime | .value[] | select(.name == "iPhone 18 Pro")
   | {runtime: $runtime, name: .name, udid: .udid}]
  | sort_by(.runtime) | last
')"
runtime="$(jq -er .runtime <<< "$selected")"
model="$(jq -er .name <<< "$selected")"
device="$(jq -er .udid <<< "$selected")"
printf "%s\n%s\n" "$runtime" "$model" | tee "$output/simulateur.txt"
prefs_directory="$HOME/Library/Developer/CoreSimulator/Devices/$device/data/Library/Preferences"
mkdir -p "$prefs_directory"
prefs="$prefs_directory/.GlobalPreferences.plist"
if [[ ! -f "$prefs" ]]; then plutil -create xml1 "$prefs"; fi
plutil -replace AppleLanguages -json '["fr-FR","fr"]' "$prefs" || plutil -insert AppleLanguages -json '["fr-FR","fr"]' "$prefs"
plutil -replace AppleLocale -string fr_FR "$prefs" || plutil -insert AppleLocale -string fr_FR "$prefs"
echo "Démarrage du simulateur $runtime"
xcrun simctl boot "$device"
open -gj -a DeviceHub || true
python3 -c 'import subprocess,sys; subprocess.run(["xcrun","simctl","bootstatus",sys.argv[1],"-b"],timeout=170,check=True)' "$device"
echo "Simulateur démarré"
xcrun simctl spawn "$device" defaults read NSGlobalDomain AppleLanguages || true
xcrun simctl status_bar "$device" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 --batteryState unplugged --batteryLevel 100 || true
xcrun simctl ui "$device" appearance light || true

snapshot() {
  local name="$1"
  echo "Capture $name"
  xcrun simctl io "$device" screenshot "$output/$name.png"
  python3 -c 'import subprocess,sys; subprocess.run(["axe","describe-ui","--udid",sys.argv[1],"--minimal-keys"],timeout=10,check=True)' "$device" > "$output/$name.json" || true
}

tap_first() {
  local label
  for label in "$@"; do
    if python3 -c 'import subprocess,sys; subprocess.run(["axe","tap","--label",sys.argv[1],"--udid",sys.argv[2]],timeout=6,check=True)' "$label" "$device" >/dev/null 2>&1; then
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
tap_point() {
  axe tap -x "$1" -y "$2" --udid "$device"
  sleep 2
}

snapshot "01-ouvrir-dans-safari"
tap_point 116 817
snapshot "02-menu-safari"
tap_point 183 351
sleep 3
snapshot "03-partage"

ready=false
for attempt in 1 2 3 4; do
  label_point="$(jq -r '
    [.. | objects | select(.AXLabel? | strings | ascii_downcase | test("sur l.ec.ran d.accueil|sur l.écran d.accueil|ajouter.+écran d.accueil|add to home screen"))
    | .frame? | select(. != null and .y > 80 and (.y + .height) < 870)]
    | first // empty | "\((.x + .width / 2) | floor) \((.y + .height / 2) | floor)"
  ' "$output/03-partage.json" 2>/dev/null || true)"
  if [[ -n "$label_point" ]]; then
    snapshot "03-sur-ecran-accueil"
    read -r px py <<< "$label_point"
    tap_point "$px" "$py"
    ready=true
    break
  fi
  if [[ "$attempt" != 4 ]]; then
    axe swipe --start-x 195 --start-y 784 --end-x 195 --end-y 480 --udid "$device"
    sleep 2
    snapshot "03-partage"
  fi
done
if [[ "$ready" != true ]]; then echo "L’action Sur l’écran d’accueil est introuvable."; exit 1; fi

snapshot "04-ajouter"
if ! tap_first "Ajouter" "Add"; then
  tap_point 354 79
fi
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
