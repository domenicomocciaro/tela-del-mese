"""
ottimizza_asset.py — crea le versioni web (ridotte / WebP / JPG) dei render.
Viene eseguito automaticamente alla fine di crea_tela.py, ma si può lanciare da solo:
    /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/ottimizza_asset.py
"""
import bpy, os

QUI = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(os.path.dirname(QUI), "web", "assets")
MASTER = os.path.join(QUI, "render")


def converti(sorgente, destinazione, larghezza=None, formato="JPEG", qualita=80):
    """Carica un'immagine, la riduce (se serve) e la salva nel formato richiesto, senza
    alcuna trasformazione di colore (i pixel sono già quelli definitivi)."""
    percorso = sorgente if os.path.isabs(sorgente) else os.path.join(ASSETS, sorgente)
    img = bpy.data.images.load(percorso)
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    if larghezza and larghezza < w:
        img.scale(larghezza, round(h * larghezza / w))
    img.file_format = formato
    img.filepath_raw = os.path.join(ASSETS, destinazione)
    img.save(quality=qualita)
    bpy.data.images.remove(img)
    kb = os.path.getsize(os.path.join(ASSETS, destinazione)) // 1024
    print(f"  {destinazione}: {kb} KB")


def ottimizza():
    print("Ottimizzazione asset web:")
    # render (partendo dai PNG "master" a qualità piena)
    converti(os.path.join(MASTER, "tela-desktop-master.png"), "tela-desktop.jpg", None, "JPEG", 60)   # < 1,5 MB
    converti(os.path.join(MASTER, "tela-desktop-master.png"), "tela-desktop.webp", None, "WEBP", 58)
    converti(os.path.join(MASTER, "tela-desktop-master.png"), "tela-desktop-1920.jpg", 1920, "JPEG", 82)
    converti(os.path.join(MASTER, "tela-desktop-master.png"), "tela-desktop-1920.webp", 1920, "WEBP", 80)
    converti(os.path.join(MASTER, "tela-mobile-master.png"), "tela-mobile.jpg", None, "JPEG", 76)
    converti(os.path.join(MASTER, "tela-mobile-master.png"), "tela-mobile.webp", None, "WEBP", 74)
    # mappe: PNG ridotti + JPG leggeri usati dal sito
    for nome, rid in (("tela-normal", 2048), ("tela-height", 2048),
                      ("tela-normal-mobile", 1024), ("tela-height-mobile", 1024)):
        converti(f"{nome}.png", f"{nome}-{rid}.png", rid, "PNG")
        converti(f"{nome}.png", f"{nome}-{rid}.jpg", rid, "JPEG", 92)
    # versione "grande" delle mappe per schermi ampi/retina
    converti("tela-normal.png", "tela-normal.jpg", None, "JPEG", 90)
    converti("tela-height.png", "tela-height.jpg", None, "JPEG", 90)
    converti("tela-normal-mobile.png", "tela-normal-mobile.jpg", None, "JPEG", 90)
    converti("tela-height-mobile.png", "tela-height-mobile.jpg", None, "JPEG", 90)
    # Blender scrive nelle immagini il percorso del file .blend (con il nome utente
    # del Mac): lo si toglie prima di pubblicarle
    import sys
    sys.path.insert(0, QUI)
    import pulisci_metadati
    pulisci_metadati.pulisci_cartella(ASSETS)


if __name__ == "__main__":
    ottimizza()
