#!/bin/bash
# Captures de l'écran CarPlay dans le simulateur (Mac seulement).
# Usage : scripts/captures-carplay.sh <UDID du simulateur> <dossier>
# L'app doit être signée avec Config/CarPlay.entitlements. Le journal de l'app et ses rapports de panne vont dans <dossier>.
set -u
UDID=$1 OUT=$2 BID=com.azzdrive.app APP="build/Build/Products/Debug-iphonesimulator/AZZ DRIVE.app"
mkdir -p "$OUT"
car() { xcrun simctl io "$UDID" screenshot --display=external "$OUT/$1.png" 2>/dev/null || true; }
simulateur() { osascript -e "tell application \"System Events\" to tell process \"Simulator\" to $1"; }
visible() { xcrun simctl spawn "$UDID" log show --last 2m --predicate 'subsystem == "com.azzdrive.app"' 2>/dev/null | grep "Écran de la voiture" | tail -1 | grep -q "premier plan"; }

# Ouvre AZZ DRIVE sur l'écran CarPlay (800 × 480) : icône de la barre de gauche (45, 202), puis celle de la grille (196, 287).
# La fenêtre contient l'écran, à l'échelle de sa largeur, sous sa barre de titre. Le premier clic, sur le titre, la rend active.
# Une capture après chaque geste montre lequel ouvre ou referme l'app.
ouvre() {
  car "carplay-$n-lancement"
  if visible; then echo "Déjà au premier plan au lancement"; return; fi
  simulateur 'perform action "AXRaise" of (first window whose name contains "CarPlay")' >/dev/null
  IFS=', ' read -r X Y L H <<< "$(simulateur 'get {position, size} of (first window whose name contains "CarPlay")')"
  local cx cy x y k=1
  for point in "45 202" "196 287"; do
    read -r cx cy <<< "$point"
    x=$((X + L * cx / 800)) y=$((Y + H - L * 480 / 800 + L * cy / 800))
    cliclick "c:$((X + L / 2)),$((Y + 12))" w:400 "m:$x,$y" w:200 "dd:$x,$y" w:180 "du:$x,$y"
    sleep 4; car "carplay-$n-geste-$k"; k=$((k + 1))
    if visible; then echo "Ouverte par un clic en $x, $y (fenêtre $X, $Y, $L × $H)"; return; fi
    osascript -e "tell application \"System Events\" to click at {$x, $y}" >/dev/null 2>&1 || true
    sleep 4; car "carplay-$n-geste-$k"; k=$((k + 1))
    if visible; then echo "Ouverte par System Events en $x, $y"; return; fi
    echo "Aucune ouverture en $x, $y"
  done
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
car carplay-0-accueil

# Carte seule, aperçu de l'itinéraire, puis guidage.
n=1
for options in "" "-AZZDemo -AZZDemoPreview" "-AZZDemo"; do
  # shellcheck disable=SC2086
  xcrun simctl launch "$UDID" "$BID" $options
  sleep 5
  ouvre
  sleep 6
  car "carplay-$n"
  xcrun simctl terminate "$UDID" "$BID"
  sleep 3
  n=$((n + 1))
done
screencapture -x "$OUT/carplay-bureau.png" || true
xcrun simctl spawn "$UDID" log show --last 5m --style compact --predicate 'process == "AZZ DRIVE" AND (subsystem == "com.azzdrive.app" OR messageType >= 16)' 2>/dev/null | tail -150 > "$OUT/carplay-journal.txt"
find ~/Library/Logs/DiagnosticReports -name 'AZZ*' -exec cp {} "$OUT/" \; 2>/dev/null || true
