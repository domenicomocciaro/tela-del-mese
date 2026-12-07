"""
pulisci_metadati.py — toglie dalle immagini del sito i metadati testuali che Blender
ci scrive (per esempio il percorso del file .blend, che contiene il nome utente del Mac).
I pixel non vengono toccati: si eliminano solo i "commenti" del file.

Viene eseguito alla fine di ottimizza_asset.py; si può lanciare anche da solo:
    python3 blender/pulisci_metadati.py
"""
import os
import struct
import sys

QUI = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(os.path.dirname(QUI), "web", "assets")

# PNG: si tengono solo i blocchi che servono a disegnare l'immagine
PNG_DA_TOGLIERE = {b"tEXt", b"zTXt", b"iTXt", b"tIME", b"eXIf"}
# JPEG: si tolgono commenti (COM), EXIF/XMP (APP1) e Photoshop (APP13)
JPEG_DA_TOGLIERE = {0xFE, 0xE1, 0xED}


def pulisci_png(dati):
    firma, pos, uscita = dati[:8], 8, [dati[:8]]
    if firma != b"\x89PNG\r\n\x1a\n":
        return None
    while pos < len(dati):
        lunghezza, = struct.unpack(">I", dati[pos:pos + 4])
        tipo = dati[pos + 4:pos + 8]
        blocco = dati[pos:pos + 12 + lunghezza]
        if tipo not in PNG_DA_TOGLIERE:
            uscita.append(blocco)
        pos += 12 + lunghezza
    return b"".join(uscita)


def pulisci_jpeg(dati):
    if dati[:2] != b"\xff\xd8":
        return None
    uscita, pos = [dati[:2]], 2
    while pos < len(dati):
        if dati[pos] != 0xFF:
            return None                      # struttura inattesa: meglio non toccare
        marcatore = dati[pos + 1]
        if marcatore == 0xDA:                # inizio dei pixel: da qui si copia tutto
            uscita.append(dati[pos:])
            break
        lunghezza, = struct.unpack(">H", dati[pos + 2:pos + 4])
        segmento = dati[pos:pos + 2 + lunghezza]
        if marcatore not in JPEG_DA_TOGLIERE:
            uscita.append(segmento)
        pos += 2 + lunghezza
    return b"".join(uscita)


def pulisci_cartella(cartella=ASSETS):
    for nome in sorted(os.listdir(cartella)):
        percorso = os.path.join(cartella, nome)
        est = nome.lower().rsplit(".", 1)[-1]
        if est not in ("png", "jpg", "jpeg"):
            continue
        with open(percorso, "rb") as f:
            dati = f.read()
        pulito = pulisci_png(dati) if est == "png" else pulisci_jpeg(dati)
        if pulito is not None and pulito != dati:
            with open(percorso, "wb") as f:
                f.write(pulito)
            print(f"  metadati tolti: {nome} (-{len(dati) - len(pulito)} byte)")


if __name__ == "__main__":
    pulisci_cartella(sys.argv[1] if len(sys.argv) > 1 else ASSETS)
