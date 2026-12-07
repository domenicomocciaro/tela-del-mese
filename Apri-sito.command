#!/bin/bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
# Doppio clic: avvia il server locale (modalità artista) e apre il sito nel browser.
cd "$(dirname "$0")" || exit 1
PORTA=8765
# se la porta è occupata ne cerca una libera
while lsof -iTCP:$PORTA -sTCP:LISTEN >/dev/null 2>&1; do PORTA=$((PORTA+1)); done
( sleep 1; open "http://localhost:$PORTA" ) &
exec python3 server.py $PORTA
