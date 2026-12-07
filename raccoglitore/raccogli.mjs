// =====================================================================
// RACCOGLITORE — ascolta Bluesky per qualche minuto, tiene i post pubblici
// in italiano, ne legge le emozioni e salva SOLO NUMERI nel file del giorno:
//   tela-hero/dati/AAAA-MM/AAAA-MM-GG.json
//
// Privacy: testi, autori e link dei post non vengono mai salvati.
// Restano soltanto conteggi (emozioni, sfumature, ore del giorno) e le parole
// più usate nel giorno, solo se comparse in molti post diversi.
//
// Uso:  node raccogli.mjs [--minuti 10]
//       (più finestre nello stesso giorno si sommano nello stesso file)
// =====================================================================
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { leggiEmozioni, preparaLettore, EMOZIONI, MODELLO } from './emozioni.mjs';

const CONFIG = {
  minuti: 10,                 // durata dell'ascolto
  lunghezzaMinima: 15,        // caratteri: sotto, il post è troppo corto per capirne l'emozione
  lotto: 32,                  // post letti insieme dal modello
  paroleDaSalvare: 40,        // parole più usate tenute nel file del giorno
  minimoPostPerParola: 5,     // una parola si salva solo se è comparsa in almeno 5 post diversi
  fusoOrario: 'Europe/Rome',
  // server pubblici di Bluesky (Jetstream): se uno non risponde si prova il successivo
  server: [
    'wss://jetstream2.us-east.bsky.network/subscribe',
    'wss://jetstream1.us-east.bsky.network/subscribe',
    'wss://jetstream1.us-west.bsky.network/subscribe',
    'wss://jetstream2.us-west.bsky.network/subscribe',
  ],
};

const QUI = path.dirname(fileURLToPath(import.meta.url));
const DATI = path.join(QUI, '..', 'dati');
const argomento = (nome) => { const i = process.argv.indexOf(nome); return i > 0 ? process.argv[i + 1] : undefined; };
const minuti = +(argomento('--minuti') ?? CONFIG.minuti);
// solo per controllare a occhio il modello: stampa (non salva) qualche esempio
const verifica = +(argomento('--verifica') ?? 0);

// ---------------------------------------------------------------------
// Data e ora italiane
// ---------------------------------------------------------------------
const formato = new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.fusoOrario, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
function dataOra(d) {
  const p = Object.fromEntries(formato.formatToParts(d).map((x) => [x.type, x.value]));
  return { giorno: `${p.year}-${p.month}-${p.day}`, mese: `${p.year}-${p.month}`, ora: +p.hour };
}

// ---------------------------------------------------------------------
// Parole: si tolgono link, menzioni, numeri e parole vuote (articoli, ecc.)
// ---------------------------------------------------------------------
const VUOTE = new Set(`a ad al allo alla ai agli alle anche ancora avere aveva avevo avete abbiamo hanno ha ho hai c ce che chi ci come con contro cosa cui da dal dallo dalla dai dagli dalle dei degli delle del dello della di dove e ed è era erano essere fa fare fatto già gli ha i il in io la le lei li lo loro lui ma me mi mia mie miei mio molto ne nei negli nelle nel nello nella no noi non nostra nostro o oggi ogni per perché però più poi può quale quando quanto quella quelle quelli quello questa queste questi questo qui se sei si sia siamo sono sta stato stessa stesso su sua sue suo suoi sul sullo sulla sui sugli sulle te ti tra tu tua tue tuo tutti tutto un una uno uno vi voi vostro anzi allora cioè così ecco qua là lì via sì solo sempre mai proprio tanto troppo poco bene male fra quel quei dei del nn x xké cmq tipo the and to of is in it you that for on are this with be at by`.split(/\s+/));
function parole(testo) {
  return new Set(testo.toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')        // link
    .replace(/@[\w.-]+/g, ' ')              // menzioni di persone: mai salvate
    .replace(/[^\p{L}#\s']/gu, ' ')
    .split(/[\s']+/)
    .filter((w) => w.length >= 4 && !VUOTE.has(w) && !/^\d+$/.test(w)));
}

// ---------------------------------------------------------------------
// Ascolto di Bluesky
// ---------------------------------------------------------------------
function ascolta(durataMs, quandoArriva) {
  return new Promise((risolvi) => {
    let indiceServer = 0, ws, fine = false;
    const stop = setTimeout(() => { fine = true; ws?.close(); risolvi(); }, durataMs);
    function collega() {
      const url = `${CONFIG.server[indiceServer % CONFIG.server.length]}?wantedCollections=app.bsky.feed.post`;
      ws = new WebSocket(url);
      ws.onopen = () => console.log(`  collegato a ${new URL(url).host}`);
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.kind !== 'commit' || m.commit?.operation !== 'create') return;
        const r = m.commit.record;
        if (!r?.langs?.includes('it') || typeof r.text !== 'string') return;
        quandoArriva(r.text, new Date(r.createdAt || Date.now()));
      };
      // se la connessione cade prima della fine, si riprova con il server successivo
      ws.onclose = () => {
        if (fine) return;
        console.log(`  ${new URL(url).host} non risponde: provo il server successivo`);
        indiceServer++; setTimeout(collega, 2000);
      };
      ws.onerror = () => {};
    }
    collega();
    process.once('SIGINT', () => { clearTimeout(stop); fine = true; ws?.close(); risolvi(); });
  });
}

// ---------------------------------------------------------------------
// File del giorno: struttura vuota e somma di più finestre
// ---------------------------------------------------------------------
const vuotoEmozioni = () => Object.fromEntries(EMOZIONI.map((e) => [e, 0]));
function giornoVuoto(giorno) {
  return {
    formato: 'tela/dati-giorno', versione: 1, giorno,
    fonte: 'Bluesky, post pubblici con lingua italiana', modello: MODELLO,
    finestre: [],                       // quando si è ascoltato e quanti post
    post: 0,
    emozioni: vuotoEmozioni(),          // post per emozione principale
    intensita: vuotoEmozioni(),         // somma delle intensità (per la media)
    ore: Array.from({ length: 24 }, vuotoEmozioni),   // emozioni per ora italiana
    sfumature: {},                      // le 28 sfumature riconosciute
    parole: {},                         // parola → { post, emozioni }
  };
}
async function leggiGiorno(file, giorno) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return giornoVuoto(giorno); }
}
// scrittura sicura: prima un file temporaneo, poi lo si rinomina
async function scriviGiorno(file, dati) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(dati, null, 1));
  await rename(`${file}.tmp`, file);
}

// ---------------------------------------------------------------------
// Programma
// ---------------------------------------------------------------------
console.log(`Preparo il lettore di emozioni…`);
await preparaLettore();
const inizio = new Date();
console.log(`Ascolto Bluesky per ${minuti} minuti (Ctrl+C per fermare prima)…`);

const inAttesa = [];          // { testo, data } da leggere
const risultati = [];         // { data, principale, intensita, sfumature, parole } — senza testo
let esempi = 0, letti = 0, scartati = 0;
let lettura = Promise.resolve();

async function leggiLotto(lotto) {
  const emo = await leggiEmozioni(lotto.map((p) => p.testo));
  emo.forEach((e, i) => {
    const { testo, data } = lotto[i];
    if (esempi < verifica) { esempi++; console.log(`  [${e.principale} ${e.intensita.toFixed(2)}] ${testo.replace(/\s+/g, ' ').slice(0, 120)}`); }
    // da qui in poi il testo non serve più: si tengono solo le parole, per il conteggio di oggi
    risultati.push({ data, principale: e.principale, intensita: e.intensita, sfumature: e.sfumature, parole: parole(testo) });
  });
  letti += lotto.length;
  process.stdout.write(`\r  post italiani letti: ${letti}   `);
}

await ascolta(minuti * 60_000, (testo, data) => {
  if (testo.trim().length < CONFIG.lunghezzaMinima) { scartati++; return; }
  inAttesa.push({ testo, data });
  if (inAttesa.length >= CONFIG.lotto) {
    const lotto = inAttesa.splice(0, CONFIG.lotto);
    lettura = lettura.then(() => leggiLotto(lotto));
  }
});
if (inAttesa.length) { const lotto = inAttesa.splice(0); lettura = lettura.then(() => leggiLotto(lotto)); }
await lettura;
console.log('');

// somma nei file dei giorni (una finestra a cavallo della mezzanotte finisce in due file)
const perGiorno = new Map();
for (const r of risultati) {
  const { giorno } = dataOra(r.data);
  if (!perGiorno.has(giorno)) perGiorno.set(giorno, []);
  perGiorno.get(giorno).push(r);
}
const fineAscolto = new Date();
for (const [giorno, lista] of perGiorno) {
  const file = path.join(DATI, giorno.slice(0, 7), `${giorno}.json`);
  const d = await leggiGiorno(file, giorno);
  d.finestre.push({ inizio: inizio.toISOString(), fine: fineAscolto.toISOString(), post: lista.length });
  for (const r of lista) {
    d.post++;
    d.emozioni[r.principale]++;
    d.intensita[r.principale] = +(d.intensita[r.principale] + r.intensita).toFixed(4);
    d.ore[dataOra(r.data).ora][r.principale]++;
    for (const s of r.sfumature) d.sfumature[s] = (d.sfumature[s] || 0) + 1;
    for (const w of r.parole) {
      const p = (d.parole[w] ||= { post: 0, emozioni: {} });
      p.post++;
      p.emozioni[r.principale] = (p.emozioni[r.principale] || 0) + 1;
    }
  }
  // si tengono solo le parole frequenti: nessuna parola rara (nomi, dettagli personali)
  d.parole = Object.fromEntries(Object.entries(d.parole)
    .filter(([, p]) => p.post >= CONFIG.minimoPostPerParola)
    .sort((a, b) => b[1].post - a[1].post)
    .slice(0, CONFIG.paroleDaSalvare));
  await scriviGiorno(file, d);
  console.log(`Salvato ${path.relative(path.join(QUI, '..'), file)}: ${lista.length} post in questa finestra, ${d.post} in tutto oggi.`);
}

// riepilogo leggibile
const conta = vuotoEmozioni();
for (const r of risultati) conta[r.principale]++;
console.log(`Post italiani: ${risultati.length} (scartati perché troppo corti: ${scartati})`);
for (const e of EMOZIONI) console.log(`  ${e.padEnd(10)} ${String(conta[e]).padStart(4)}  ${'█'.repeat(Math.round(conta[e] / Math.max(1, risultati.length) * 50))}`);
process.exit(0);
