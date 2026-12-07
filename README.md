# Tela d'artista — hero interattiva

Una tela bianca renderizzata in Blender (Cycles, luce radente da galleria) su cui si dipinge
col mouse o col dito. Il disegno simula un pastello morbido in WebGL2: si posa prima sulle creste
della trama e, ripassando, riempie anche i solchi. Il colore è opaco, riceve la stessa luce del render
e non perde intensità né lungo la passata né col tempo.

## Modalità artista e visitatori
- **Tu (artista):** apri il sito con `Apri-sito.command`. In alto a sinistra compare il menu
  *Artist Mode*: **color** (apre il pannello colore), **Indietro** (⌘Z), **Avanti** (⌘⇧Z),
  **Elimina** (cestino rosso: pulisce la tela, si può annullare con Indietro) e **Salva**.
- **Salva** (icona download) pubblica l'opera in `web/assets/opera.json`.
- **Visitatori:** quando metti online la cartella `web/` (qualsiasi hosting statico), chi arriva
  vede la tua opera ridipingersi pennellata dopo pennellata, ma non può dipingere.
- Per vedere il sito come un visitatore: aggiungi `?visitatore` all'indirizzo
  (es. `http://localhost:8765/?visitatore`).
- **Quello che dipingi è quello che vedono:** l'opera è registrata rispetto al tuo schermo.
  Un visitatore con uno schermo delle stesse proporzioni la vede identica; con proporzioni
  diverse (per esempio un telefono) la vede ingrandita o rimpicciolita per starci tutta, centrata.
  Conviene quindi dipingere nella finestra del browser a tutto schermo, come la vedrà la
  maggior parte dei visitatori.

## Aprire il sito
Doppio clic su **`Apri-sito.command`** (avvia `server.py`). Si apre il browser su `http://localhost:8765` in modalità artista.
Per fermare il server chiudi la finestra del Terminale.

> La prima volta macOS potrebbe bloccarlo: tasto destro → **Apri** → **Apri**.

## Rigenerare il render
Dalla cartella `tela-hero`:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b -P blender/crea_tela.py
```

- Solo le anteprime delle varianti di luce: aggiungi `-- --solo-anteprime`
- Prova veloce con pochi campioni: aggiungi `-- --veloce`

Lo script crea `blender/tela.blend`, le anteprime in `blender/anteprime/` e tutti gli asset in
`web/assets/` (render desktop/mobile in JPG e WebP, normal map e height map allineate).

Parametri in cima a `blender/crea_tela.py`:

| Parametro | Cosa fa |
|---|---|
| `RIPETIZIONI_PER_METRO` | scala della trama (più alto = fili più fini) |
| `RILIEVO` | profondità del displacement |
| `BIANCO_GESSO` | colore del primer |
| `VARIANTI` / `VARIANTE_SCELTA` | elevazione e potenza di key e fill light |
| `LARGHEZZA_VISTA` | quanta tela entra nell'inquadratura |

Texture: *Rough Linen* di Poly Haven (CC0).

## Personalizzare la pittura
Oggetto `CONFIG` in cima a `web/app.js`:

| Parametro | Cosa fa |
|---|---|
| `colore` | colore iniziale (default `#E3141C`, rosso cadmio acceso) |
| `dimensionePennello` | diametro iniziale del pastello in px |
| `opacita` | opacità iniziale del colore in % |
| `tavolozza` | colori rapidi (compaiono solo se nell'HTML c'è `#tavolozza-colori`) |
| `durataRiproduzione` | secondi in cui i visitatori vedono ridipingere l'opera |
| `copertura` | quanto colore lascia una passata (0–1); ripassando si arriva al colore pieno |
| `grana` | quanto si vede la grana della tela nel pastello (0 liscio – 1,5 molto granuloso) |

**Pannello colore:** il pulsante **color** lo apre sotto al menu (Esc, × o di nuovo **color** per chiuderlo):
- selettore come in Photoshop: quadrato per la tonalità (saturazione e luminosità) e barra della tinta;
- cerchio con il colore scelto e codice esadecimale (es. `#2335A8` o `fff`), applicato mentre scrivi;
- **Pencil:** **Size** (diametro in px) e **Opacity** (%): scrivi il valore o usa le frecce ↑↓. `[` e `]` cambiano la dimensione.

L'aspetto del menu e del pannello (colori, misure, distanze, font Space Mono) si regola con le
variabili CSS nel secondo blocco `:root` in cima a `web/style.css`.

Ogni colore, bianco compreso, si stende sopra quello che c'è sotto, come su una tela vera:
con opacità 100 % copre, con opacità bassa lascia trasparire i colori sotto.

Se WebGL non è disponibile si usa automaticamente una versione Canvas 2D semplificata.

## Verifica automatica (facoltativa)
`screenshots/verifica.mjs` apre il sito con Playwright (usa Google Chrome già installato),
simula pennellate lente/veloci e salva screenshot desktop, mobile, zoom 2x e dopo il resize.

```bash
npm install playwright-core
node screenshots/verifica.mjs http://localhost:8765
```

`blender/ottimizza_asset.py` rigenera solo le versioni web (JPG/WebP ridotti) senza rifare il render.
