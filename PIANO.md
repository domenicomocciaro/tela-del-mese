# Piano d'azione — «La tela del mese»

> Ogni mese leggiamo l'umore degli italiani online e rispondiamo con un disegno da bambino
> che prova a tirare su il morale: ironia, affetto, una frase scritta a mano.
> L'AI propone, l'artista sceglie e firma.

*Il titolo è provvisorio: il nome della rubrica lo decidiamo alla fase 4.*

## Decisioni prese
| Tema | Scelta |
|---|---|
| Fonte | Post pubblici **in italiano** su Bluesky (gratuito, filtrabile per lingua) |
| Dove girano gli agenti | **Ibrido**: la raccolta gira da sola ogni giorno (GitHub, gratis); gli agenti li lanci tu una volta al mese in Claude Code sul Mac (nessun costo extra) |
| Scelta del quadro | **Tu** scegli tra le proposte e puoi **ritoccarle** con la modalità artista |
| Instagram | La **tela con l'opera del mese**, da pubblicare su un account che creerai |
| Online | Vercel (o simile), **dopo** test di sicurezza e accessibilità |

## La squadra e il giro del mese
| # | Chi | Cosa fa |
|---|---|---|
| 0 | **Raccoglitore** (script, ogni giorno da solo) | Ascolta Bluesky, tiene i post in italiano, salva **solo numeri** (emozioni, parole frequenti). Nessun testo né autore. |
| 1 | **Analista** (agente) | Legge i dati del mese e **rileva l'umore**: emozione dominante, picchi, temi del mese, confronto col mese prima. Scrive una scheda breve. |
| 2 | **Autore** (agente) | In base all'umore scrive **5–10 frasi brevi** che provano a tirare su il morale (ironia, affetto) e per ognuna **suggerisce fino a 3 simboli** coerenti, scelti dall'elenco di quelli che il disegnatore sa fare. |
| 3 | **Tu — controllo qualità** | Approvi, scarti o correggi frasi e simboli. |
| 4 | **Pittore** (disegnatore) | Con frasi e simboli approvati prepara **3 bozze** sulla tela. |
| 5 | **Tu — scelta** | Approvi una bozza, chiedi di **rifarla**, oppure la **ritocchi** tu con la modalità artista. |
| 6 | **Grafico social** (agente) | Dalla tela pubblicata crea l'immagine per Instagram (1080×1350) e propone didascalia e hashtag. |
| 7 | **Guardiano** (agente QA) | Prima di ogni messa online prova ad attaccare il sito e ne testa l'accessibilità; se trova problemi, blocca la pubblicazione. |

Il **Regista** è un comando unico in Claude Code (es. `/tela-del-mese`) che chiama gli agenti in ordine e
**si ferma ai punti 3 e 5**, quando tocca a te.

## Fasi (una alla volta, ognuna finisce con qualcosa da vedere)

### Fase 0 — Fondamenta ✅ *(7 dic 2026)*
- Cartella progetto sotto git, copia di sicurezza dell'opera attuale.
- Struttura: `dati/AAAA-MM/`, `opere/AAAA-MM/`, `agenti/`.
- ❓ Hai già un account **GitHub**? (serve per la raccolta automatica e per Vercel)

### Fase 1 — Raccoglitore *(conviene partire da qui: la rubrica ha bisogno di un mese di dati)*
**Stato (7 dic 2026):** prototipo funzionante in `raccoglitore/` (`node raccogli.mjs --minuti 10`).
Modello scelto: *Horizon-Labs/multilingual-emotions-small* (Apache 2.0, italiano, 6 emozioni + neutro).
Volume misurato: ~7 post italiani al minuto la sera. Mancano: colori delle emozioni e automazione su GitHub.
- Prototipo sul Mac:
  1. ascolto Bluesky per qualche minuto;
  2. filtro i post in italiano;
  3. classifico le emozioni (candidato: modello italiano gratuito FEEL-IT, da verificare);
  4. ti mostro i risultati per controllare che "capisca" bene.
- Definiamo insieme le **emozioni e i loro colori** sulla tela.
- Automazione giornaliera gratuita su GitHub Actions: salva solo dati aggregati.
- ✅ Controllo: una settimana di dati raccolti senza errori.

### Fase 2 — Pittore: biglietti da bambino che tirano su il morale
**Decisione (8 dic 2026, aggiornata):** il quadro non *ritrae* l'umore, gli **risponde**. Se gli italiani
sono giù, il disegno prova a tirarli su; se sono felici, festeggia con loro. Tono: **ironia e affetto**.
- **Composizione:** foglio bianco (niente cielo colorato, niente persone).
  - **Frase al centro, in nero**, scritta a mano in stampatello maiuscolo: storta, lettere di misura
    diversa, ogni tanto una lettera allo specchio (TRAИQUILLI). Al massimo ~6–8 parole su 2–3 righe.
  - **Al massimo 3 simboli**, legati a quello che dice la frase, colorati coi colori "giusti",
    messi intorno al testo (in alto a sinistra, in basso a destra, sotto).
  - Niente contraddizioni (es. niente sole e pioggia insieme).
- **Simboli che il disegnatore sa fare** (si allarga quando serve): sole, casa, cuore, stella, fiore,
  arcobaleno, palloncino, gelato, panettone, alberello di Natale, nota musicale, faccina che sorride, scintille.
  - **braccia** (approvato l'8 dic 2026): due braccia che partono a punta sopra la frase, scendono
    lungo i fianchi e chiudono le mani sotto, come per stringerla. Per le frasi d'affetto; conta come
    uno dei 3 simboli, e l'eventuale altro simbolo va sopra, tra le punte. Prova: `screenshots/abbraccio-7.png`.
- **Come l'umore guida la frase** (indicazioni per l'Autore):
  | Umore del mese | Risposta | Esempio | Simboli |
  |---|---|---|---|
  | tristezza | affetto, consolazione | «TI VEDO GIÙ, TI HO DISEGNATO UN SOLE!» | sole |
  | rabbia | ironia che sdrammatizza | «RESPIRA… E MANGIA UN GELATO» | gelato |
  | paura | coraggio, protezione | «NON AVERE PAURA, CI SONO IO» | cuore, stella |
  | gioia | festa, condivisione | «CHE BELLO! BALLIAMO?» | nota, palloncino |
  | sorpresa | meraviglia | «WOW!» | scintille, stella |
  | disgusto | ironia leggera | «BLEAH! MEGLIO UN GELATO» | gelato, scintille |
  | neutro | una carezza qualunque | «UN ABBRACCIO GRANDE COSÌ» | braccia, cuore |
  Più i **temi del mese** (es. dicembre → «TRANQUILLI, MANCA POCO AL PANETTONE!» con panettone e alberello).
- Disegnatore: `pittore/mano-bambino.js` → `disegnaScena(seme, { frase, simboli })`.
  Prove: `screenshots/frase-3.png`, `frase-11.png`, `frase-7.png`, `frase-5.png`.
- ✅ Controllo: ti piacciono e "sembrano fatte da un bambino".

### Fase 3 — Analista, Autore e Regista
**Stato (8 dic 2026):** creati i due agenti, da provare quando ci saranno abbastanza dati.
- `agenti/riassumi-mese.mjs AAAA-MM` fa i conti del mese (percentuali, picchi, settimane, parole,
  confronto col mese prima, avvisi sul campione): l'Analista non fa conti a mano.
- `.claude/agents/analista.md` → scrive `opere/AAAA-MM/umore.md` (solo umore, niente frasi).
- `.claude/agents/autore.md` → scrive `opere/AAAA-MM/frasi.md`: 8 frasi con tono, simboli e perché;
  tu segni `[x]` su quelle approvate o le correggi nel file.
- `pittore/catalogo.json`: simboli che il Pittore sa disegnare, caratteri ammessi e limiti. L'Autore usa solo quelli.
- **Mai uguali:** le frasi sono diverse tra loro (idee e toni diversi) e diverse da quelle dei mesi passati;
  anche le 3 bozze dello stesso mese saranno diverse tra loro.
- Ancora da fare: il Pittore che prepara le 3 bozze dalle frasi approvate, e il comando `/tela-del-mese`.
- Gli agenti si trovano aprendo Claude Code nella cartella `tela-hero`.
- ✅ Controllo: una prova completa sui dati raccolti fino a quel momento.

### Fase 4 — Sito pubblico
- Home: il quadro del mese che si ridipinge, poi la rubrica, la legenda delle emozioni e l'archivio dei mesi.
- Pagina «Come nasce il quadro»: fonte, metodo, limiti del campione, privacy.
- La modalità artista resta **solo sul tuo Mac**.
- ❓ Nome della rubrica e del sito, testi, eventuale lingua inglese.

### Fase 5 — Grafica Instagram
- Pulsante «Esporta per Instagram» in modalità artista: la tela con l'opera in 1080×1350 (eventualmente anche la storia 1080×1920).
- Il Grafico social propone la didascalia.
- ❓ Solo la tela, oppure anche mese e titolo piccoli in un angolo?

### Fase 6 — Sicurezza e accessibilità *(prima di pubblicare)*
**Attacco (sul sito in anteprima, è tuo):**
- prove di XSS e di iniezioni tramite `opera.json`, testi della rubrica e parametri nell'indirizzo;
- verifica che online **non esistano** la modalità artista né il salvataggio (`/api/opera`);
- header di sicurezza: CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, divieto di incorniciare il sito;
- nessun segreto nel codice né nel repository;
- dipendenze controllate e permessi minimi per l'automazione su GitHub;
- scansione con OWASP ZAP (gratuito).

**Accessibilità:**
- test automatici con axe;
- uso solo da tastiera, contrasto, VoiceOver;
- descrizione del quadro per gli screen reader;
- animazioni ridotte per chi le disattiva;
- zoom e uso da telefono.

✅ Controllo: un rapporto con cosa è stato trovato e cosa è stato corretto.

### Fase 7 — Messa online
- Vercel collegato a GitHub: ogni pubblicazione aggiorna il sito; header di sicurezza in `vercel.json`.
- Ripeto i test di sicurezza sul sito vero.
- ❓ Dominio tuo (es. `nomerubrica.it`) o indirizzo gratuito di Vercel?
- ❓ Il sito avrà **uso commerciale**? Il piano gratuito di Vercel è solo per uso non commerciale; in alternativa c'è Cloudflare Pages.

### Fase 8 — Il rito mensile
1. Il primo del mese lanci `/tela-del-mese`.
2. L'Analista rileva l'umore, l'Autore propone frasi e simboli.
3. **Tu** approvi frasi e simboli.
4. Il Pittore prepara 3 bozze.
5. **Tu** ne approvi una, la fai rifare o la ritocchi, poi pubblichi.
6. Il Guardiano controlla e il sito va online.
7. Esporti l'immagine e la pubblichi su Instagram.

## Regole che valgono sempre
- **Privacy:** solo numeri aggregati, mai testi o nomi di chi scrive.
- **Onestà:** il quadro è un'interpretazione artistica di un campione di post italiani su Bluesky, non una misura di "tutta l'Italia". Va scritto sul sito.
- **Costo zero:** tutto gratuito tranne il tuo abbonamento a Claude, e un eventuale dominio.
