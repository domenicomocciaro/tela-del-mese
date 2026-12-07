# Piano d'azione — «La tela del mese»

> Ogni mese l'umore degli italiani online diventa un quadro a pastello sulla tela.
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

## La squadra
| Chi | Cosa fa | Quando |
|---|---|---|
| **Raccoglitore** (script) | Ascolta Bluesky in più fasce orarie e tiene solo i post in italiano. Classifica le emozioni con un modello gratuito e salva **solo numeri**: quante emozioni di ogni tipo e le parole più frequenti. Nessun testo né autore. | ogni giorno, da solo |
| **Analista** (agente) | Legge i dati del mese e scrive la rubrica: emozione dominante, picchi, giorni notevoli, temi, confronto col mese prima. Scrive anche la descrizione del quadro per chi usa uno screen reader. | fine mese |
| **Pittore** (agente + disegnatore) | Inventa 5–10 scene in stile disegno da bambino che raccontano l'umore del mese; il codice le traccia a mano sulla tela, nello stesso formato della tua opera (`opera.json`). | dopo l'Analista |
| **Critico** (agente, consigliere) | Non sceglie: ti dà una scheda breve per ogni proposta (fedeltà ai dati, equilibrio, impatto). | dopo il Pittore |
| **Tu** | Scegli, ritocchi a mano, pubblichi. | |
| **Grafico social** (agente) | Dalla tela pubblicata crea l'immagine per Instagram (1080×1350) e propone didascalia e hashtag. | dopo la pubblicazione |
| **Guardiano** (agente QA) | Prima di ogni messa online prova ad attaccare il sito e ne testa l'accessibilità. Se trova problemi, blocca la pubblicazione. | prima di ogni deploy |

Il **Regista** è un comando unico in Claude Code (es. `/tela-del-mese`) che chiama gli agenti in ordine e si ferma quando tocca a te.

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

### Fase 2 — Pittore: disegni come quelli dei bambini
**Decisione (8 dic 2026):** il quadro del mese è un **disegno da bambino** a pastelli: soggetti
riconoscibili (persone, sole, nuvole, case, prato…) fatti a mano, imperfetti, con i colori "giusti"
(sole giallo, cielo blu, prato verde). L'umore si legge da **cosa c'è nella scena** e **dalle facce**.
Prototipo: `pittore/prototipo-bambino.mjs` → `screenshots/bambino-prova.png`.

- **Come si traduce l'umore in scena** (da rifinire insieme):
  | Emozione | Nel disegno |
  |---|---|
  | gioia | sole grande, sorrisi, fiori, arcobaleno, colori accesi |
  | tristezza | nuvole, pioggia, bocche all'ingiù, lacrime, colori spenti |
  | rabbia | temporale, fulmini, scarabocchi rossi furiosi, sopracciglia aggrottate |
  | paura | notte, ombre, occhi grandi, colori scuri |
  | sorpresa | fuochi d'artificio, bocche a «O», stelle, punti esclamativi |
  | disgusto | facce con la lingua fuori, fango, verde acido |
  | neutro | scena di tutti i giorni, colori tenui |
  Le proporzioni del mese decidono quanto spazio prende ogni elemento (es. 60% gioia → sole grande e quasi tutti sorridono).
- **Chi fa cosa:** il **Pittore** (agente Claude) inventa la scena a partire dalla rubrica, compresi i temi
  del mese (es. Natale, scioperi, una partita), e la descrive come elenco di elementi e posizioni.
  Il **disegnatore** (codice) la traccia "a mano": tremolio, cerchi che non si chiudono, riempimenti a
  scarabocchio, nello stesso formato della tua opera, così si ridipinge sul sito.
- **5–10 proposte** = scene diverse per lo stesso mese (famiglia al parco, città, tavola di Natale, cortile di scuola…).
- ✅ Controllo: ti piacciono le proposte e "sembrano fatte da un bambino".

### Fase 3 — Analista, Critico e Regista
- Agenti di Claude Code (`.claude/agents/`) e comando `/tela-del-mese`.
- Rubrica in italiano, con fonti e numeri verificabili. Nessun post citato per esteso, per la privacy.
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
2. Leggi la rubrica e scegli tra le proposte.
3. Ritocchi e pubblichi.
4. Il Guardiano controlla.
5. Il sito va online.
6. Esporti l'immagine e la pubblichi su Instagram.

## Regole che valgono sempre
- **Privacy:** solo numeri aggregati, mai testi o nomi di chi scrive.
- **Onestà:** il quadro è un'interpretazione artistica di un campione di post italiani su Bluesky, non una misura di "tutta l'Italia". Va scritto sul sito.
- **Costo zero:** tutto gratuito tranne il tuo abbonamento a Claude, e un eventuale dominio.
