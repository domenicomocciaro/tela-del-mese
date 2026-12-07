"""
server.py — server locale del sito (usato da Apri-sito.command).

- Serve la cartella web/ su http://localhost:<porta>
- Riceve "Pubblica" dalla modalità artista (POST /api/opera) e salva
  l'opera in web/assets/opera.json.
Ascolta solo su 127.0.0.1: nessun altro computer può raggiungerlo.
Quando metti online la cartella web/ su un hosting normale, l'API non esiste:
i visitatori vedono l'opera pubblicata ma non possono dipingere né salvare.

Uso: python3 server.py [porta]
"""
import json
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

QUI = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(QUI, "web")
OPERA = os.path.join(WEB, "assets", "opera.json")
LIMITE_BYTE = 40 * 1024 * 1024  # un'opera molto ricca pesa pochi MB


class Gestore(SimpleHTTPRequestHandler):
    def end_headers(self):
        # l'opera cambia spesso: il browser non deve tenerne una copia vecchia
        if self.path.split("?")[0].endswith("opera.json"):
            self.send_header("Cache-Control", "no-store")
        else:
            # pagina, stile e codice: il browser ricontrolla sempre se sono cambiati,
            # così dopo una modifica basta ricaricare (niente versioni vecchie in cache)
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_POST(self):
        if self.path != "/api/opera":
            self.send_error(404)
            return
        lunghezza = int(self.headers.get("Content-Length") or 0)
        if not 0 < lunghezza <= LIMITE_BYTE:
            self.send_error(413, "Opera troppo grande o vuota")
            return
        corpo = self.rfile.read(lunghezza)
        try:
            dati = json.loads(corpo)
            if dati.get("formato") != "tela-hero/opera" or not isinstance(dati.get("tratti"), list):
                raise ValueError("formato non valido")
        except ValueError as e:
            self.send_error(400, str(e))
            return
        # scrittura "atomica": prima un file temporaneo, poi lo si rinomina
        tmp = OPERA + ".tmp"
        with open(tmp, "wb") as f:
            f.write(corpo)
        os.replace(tmp, OPERA)
        print(f"Opera pubblicata: {len(dati['tratti'])} pennellate → {OPERA}")
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    porta = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = ThreadingHTTPServer(("127.0.0.1", porta), partial(Gestore, directory=WEB))
    print(f"Tela d'artista → http://localhost:{porta}")
    print("Modalità artista attiva. Chiudi questa finestra (o premi Ctrl+C) per fermare il server.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
