#!/bin/bash
# Captures de l'écran CarPlay dans le simulateur (Mac seulement).
# Usage : scripts/captures-carplay.sh <UDID du simulateur> <dossier>
# L'app doit être installée et signée avec Config/CarPlay.entitlements.
set -u
UDID=$1 OUT=$2 BID=com.azzdrive.app
mkdir -p "$OUT"
car() { xcrun simctl io "$UDID" screenshot --display=external "$OUT/$1.png" || true; }
simulateur() { osascript -e "tell application \"System Events\" to tell process \"Simulator\" to $1"; }

# Touche l'icône d'AZZ DRIVE dans la barre de gauche de l'écran CarPlay (800 × 480, icône à 45, 202).
# La fenêtre contient l'écran, à l'échelle de sa largeur, sous sa barre de titre.
touche() {
  simulateur 'perform action "AXRaise" of (first window whose name contains "CarPlay")' >/dev/null
  IFS=', ' read -r X Y L H <<< "$(simulateur 'get {position, size} of (first window whose name contains "CarPlay")')"
  local x=$((X + L * 45 / 800)) y=$((Y + H - L * 480 / 800 + L * 202 / 800))
  echo "Icône touchée en $x, $y (fenêtre $X, $Y, $L × $H)"
  cliclick "c:$x,$y" || osascript -e "tell application \"System Events\" to click at {$x, $y}" || true
}

command -v cliclick >/dev/null || brew install --quiet cliclick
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
  sleep 8
  touche
  sleep 10
  car "carplay-$n"
  xcrun simctl terminate "$UDID" "$BID"
  sleep 3
  n=$((n + 1))
done
screencapture -x "$OUT/carplay-bureau.png" || true
