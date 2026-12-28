#!/bin/bash
# Captures de l'écran CarPlay dans le simulateur (Mac seulement).
# Usage : scripts/captures-carplay.sh <UDID du simulateur> <dossier>
# L'app doit être signée avec Config/CarPlay.entitlements. Le journal de l'app et ses rapports de panne vont dans <dossier>.
set -u
UDID=$1 OUT=$2 BID=com.azzdrive.app APP="build/Build/Products/Debug-iphonesimulator/AZZ DRIVE.app"
mkdir -p "$OUT"
car() { xcrun simctl io "$UDID" screenshot --display=external "$OUT/$1.png" 2>/dev/null || true; }
simulateur() { osascript -e "tell application \"System Events\" to tell process \"Simulator\" to $1"; }
visible() { xcrun simctl spawn "$UDID" log show --start "$DEBUT" --predicate 'subsystem == "com.azzdrive.app"' 2>/dev/null | grep -E "Écran de la voiture (au premier plan|quitté)" | tail -1 | grep -q "premier plan"; }

# Au clavier : la première icône est entourée, comme avec la molette d'une voiture. Flèche vers le bas, puis Entrée.
clavier() {
  simulateur 'perform action "AXRaise" of (first window whose name contains "CarPlay")' >/dev/null
  IFS=', ' read -r X Y L _ <<< "$(simulateur 'get {position, size} of (first window whose name contains "CarPlay")')"
  cliclick "c:$((X + L / 2)),$((Y + 12))" w:500 kp:arrow-down w:700
  car "carplay-$n-clavier-1"
  cliclick kp:return; sleep 4
  car "carplay-$n-clavier-2"
}

# Par un essai d'interface, qui touche l'icône. Captures sans arrêt, car lire le journal prend trop de temps : on garde les 14 dernières.
essai() {
  TEST_RUNNER_AZZ_OPTIONS="$1" xcodebuild test -project AZZ-DRIVE.xcodeproj -scheme AZZ-DRIVE-CarPlay -destination "id=$UDID" \
    -derivedDataPath build -parallel-testing-enabled NO CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= \
    CARPLAY_ENTITLEMENTS=Config/CarPlay.entitlements > "$OUT/carplay-essai-$n.txt" 2>&1 &
  local fin=$! k=100
  while kill -0 "$fin" 2>/dev/null; do car "carplay-$n-essai-$k"; k=$((k + 1)); sleep 2; done
  find "$OUT" -name "carplay-$n-essai-*.png" | sort | tail -r | tail -n +15 | xargs rm -f
  grep -E "VOITURE (com|icônes)|error:|TEST (SUCCEEDED|FAILED)" "$OUT/carplay-essai-$n.txt" | head -20
}

command -v cliclick >/dev/null || brew install --quiet cliclick
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b >/dev/null
[ -d "$APP" ] && xcrun simctl install "$UDID" "$APP"
xcrun simctl privacy "$UDID" grant location "$BID" || true
xcrun simctl location "$UDID" set 50.4480,3.9040 || true
open -a Simulator --args -CurrentDeviceUDID "$UDID"
sleep 12
osascript -e 'tell application "Simulator" to activate'
sleep 2
simulateur 'click menu item "CarPlay" of menu 1 of menu item "External Displays" of menu "I/O" of menu bar 1'
sleep 8
xcrun simctl location "$UDID" set 50.4480,3.9040 || true # la fenêtre du simulateur remet sa propre position à l'ouverture
car carplay-0-accueil

# Carte seule, aperçu de l'itinéraire, puis guidage.
n=1
for options in "" "-AZZDemo -AZZDemoPreview" "-AZZDemo"; do
  DEBUT=$(date "+%Y-%m-%d %H:%M:%S")
  # shellcheck disable=SC2086
  xcrun simctl launch "$UDID" "$BID" $options
  sleep 5
  clavier
  if visible; then
    echo "$n : ouverte au clavier"; sleep 6; car "carplay-$n"
  else
    xcrun simctl terminate "$UDID" "$BID"; sleep 1
    DEBUT=$(date "+%Y-%m-%d %H:%M:%S")
    essai "$options"
    if visible; then echo "$n : ouverte par l'essai"; else echo "$n : jamais ouverte"; fi
  fi
  xcrun simctl terminate "$UDID" "$BID" 2>/dev/null
  sleep 3
  n=$((n + 1))
done
screencapture -x "$OUT/carplay-bureau.png" || true
xcrun simctl spawn "$UDID" log show --last 5m --style compact --predicate 'process == "AZZ DRIVE" AND (subsystem == "com.azzdrive.app" OR messageType >= 16)' 2>/dev/null | tail -150 > "$OUT/carplay-journal.txt"
find ~/Library/Logs/DiagnosticReports -name 'AZZ*' -exec cp {} "$OUT/" \; 2>/dev/null || true
