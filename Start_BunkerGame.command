#!/bin/zsh
# Doppelklick-Starter für BUNKER 09 (startet lokalen Server & öffnet Google Chrome)

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
GAME_DIR="$SCRIPT_DIR/game"
URL="http://localhost:5173/"

echo "=========================================="
echo "  BUNKER 09 — Lokaler Spiel-Starter"
echo "=========================================="

open_browser() {
  if [ -d "/Applications/Google Chrome.app" ]; then
    open -a "Google Chrome" "$URL"
  else
    open "$URL"
  fi
}

# Prüfen, ob der Server bereits auf Port 5173 läuft
if curl -s -o /dev/null "$URL"; then
  echo "✓ Server läuft bereits auf $URL"
  echo "→ Öffne Google Chrome..."
  open_browser
  exit 0
fi

cd "$GAME_DIR" || {
  echo "Fehler: Ordner '$GAME_DIR' nicht gefunden!"
  read -k 1 "?Taste drücken zum Schließen..."
  exit 1
}

# Falls node_modules fehlen, einmalig installieren
if [ ! -d "node_modules" ]; then
  echo "→ Installiere Abhängigkeiten (npm install)..."
  npm install
fi

echo "→ Starte Vite-Server in $GAME_DIR ..."
npm run dev &
SERVER_PID=$!

# Sauberes Beenden beim Schließen / Ctrl+C
trap 'echo ""; echo "→ Stoppe Server..."; kill $SERVER_PID 2>/dev/null; exit 0' INT TERM EXIT

# Warten bis der Server antwortet (max. 15 Sekunden)
for i in {1..30}; do
  if curl -s -o /dev/null "$URL"; then
    echo "✓ Server bereit auf $URL"
    echo "→ Öffne Google Chrome..."
    open_browser
    break
  fi
  sleep 0.5
done

echo ""
echo "Spiel läuft! Zum Beenden des Servers dieses Fenster schließen oder Ctrl+C drücken."
wait $SERVER_PID
