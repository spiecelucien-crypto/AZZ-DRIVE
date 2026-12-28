#!/bin/bash
# Captures de l'écran CarPlay dans le simulateur (Mac seulement).
# Usage : scripts/captures-carplay.sh <UDID du simulateur> <dossier>
# L'app doit être installée et signée avec Config/CarPlay.entitlements.
set -u
UDID=$1 OUT=$2 BID=com.azzdrive.app
mkdir -p "$OUT"
car() { xcrun simctl io "$UDID" screenshot --display=external "$OUT/$1.png" || true; }

open -a Simulator --args -CurrentDeviceUDID "$UDID"
sleep 12
osascript <<'OSA'
tell application "Simulator" to activate
delay 2
tell application "System Events" to tell process "Simulator"
  click menu item 1 of (menu 1 of menu item "External Displays" of menu "I/O" of menu bar 1 whose name contains "CarPlay")
end tell
OSA
osascript -e 'tell application "System Events" to tell process "Simulator" to get name of menu items of menu 1 of menu item "External Displays" of menu "I/O" of menu bar 1' || true
sleep 8
car carplay-0-accueil
xcrun simctl launch "$UDID" "$BID" -AZZDemo
sleep 15
car carplay-1-navigation
osascript -e 'tell application "System Events" to tell process "Simulator" to get {name, position, size} of windows' || true
screencapture -x "$OUT/carplay-bureau.png" || true
