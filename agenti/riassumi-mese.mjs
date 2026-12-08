// =====================================================================
// RIASSUNTO DEL MESE — prepara i numeri per l'Analista.
// Legge i file del giorno in dati/AAAA-MM/ e stampa un riassunto in JSON:
// percentuali delle emozioni, giorni con picchi, parole più usate,
// andamento per settimana e confronto con il mese prima.
// L'Analista non deve fare conti a mano: parte da qui.
//
// Uso:  node agenti/riassumi-mese.mjs 2026-12
//       (senza mese: il mese in corso, ora italiana)
// =====================================================================
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const DATI = path.join(QUI, '..', 'dati');
const EMOZIONI = ['gioia', 'rabbia', 'tristezza', 'paura', 'sorpresa', 'disgusto', 'neutro'];
const SENZA_NEUTRO = EMOZIONI.filter((e) => e !== 'neutro');
const MINIMO_POST_MESE = 1000;      // sotto questa soglia il campione è troppo piccolo: si avvisa
const MINIMO_POST_PICCO = 40;       // un giorno con pochi post non fa "picco"

const meseOggi = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit' }).format(new Date());
const mese = process.argv[2] ?? meseOggi();
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mese)) { console.error('Mese non valido: usa AAAA-MM'); process.exit(1); }
const mesePrima = (() => { const [a, m] = mese.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; })();

const pct = (x, tot) => (tot ? +(x / tot * 100).toFixed(1) : 0);
const somma = (a) => a.reduce((x, y) => x + y, 0);

async function leggiMese(m) {
  let nomi = [];
  try { nomi = (await readdir(path.join(DATI, m))).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort(); } catch { return []; }
  const giorni = [];
  for (const n of nomi) {
    try {
      const d = JSON.parse(await readFile(path.join(DATI, m, n), 'utf8'));
      if (d.formato === 'tela/dati-giorno' && d.post > 0) giorni.push(d);
    } catch { /* file rotto: si salta, e lo si segnala sotto */ }
  }
  return giorni;
}

function totali(giorni) {
  const emozioni = Object.fromEntries(EMOZIONI.map((e) => [e, somma(giorni.map((g) => g.emozioni[e] || 0))]));
  const intensita = Object.fromEntries(EMOZIONI.map((e) => [e, somma(giorni.map((g) => g.intensita[e] || 0))]));
  const post = somma(Object.values(emozioni));
  const nonNeutri = post - emozioni.neutro;
  return {
    post,
    percentuali: Object.fromEntries(EMOZIONI.map((e) => [e, pct(emozioni[e], post)])),
    // senza i post neutri: dice quale emozione "colora" il mese
    percentualiSenzaNeutro: Object.fromEntries(SENZA_NEUTRO.map((e) => [e, pct(emozioni[e], nonNeutri)])),
    intensitaMedia: Object.fromEntries(EMOZIONI.map((e) => [e, emozioni[e] ? +(intensita[e] / emozioni[e]).toFixed(2) : 0])),
    conteggi: emozioni,
  };
}
const dominante = (perc) => Object.entries(perc).sort((a, b) => b[1] - a[1])[0]?.[0];

const giorni = await leggiMese(mese);
if (!giorni.length) { console.log(JSON.stringify({ mese, errore: `Nessun dato in dati/${mese}/` }, null, 2)); process.exit(0); }
const T = totali(giorni);

// giorno per giorno
const perGiorno = giorni.map((g) => {
  const t = totali([g]);
  return { giorno: g.giorno, post: g.post, dominanteSenzaNeutro: dominante(t.percentualiSenzaNeutro), percentuali: t.percentuali };
});

// picchi: giorni in cui un'emozione è molto sopra la sua media del mese
const picchi = [];
for (const e of SENZA_NEUTRO) {
  const validi = perGiorno.filter((g) => g.post >= MINIMO_POST_PICCO);
  if (validi.length < 3) continue;
  const v = validi.map((g) => g.percentuali[e]), media = somma(v) / v.length;
  const dev = Math.sqrt(somma(v.map((x) => (x - media) ** 2)) / v.length);
  for (const g of validi) if (dev > 0 && g.percentuali[e] > media + 2 * dev) picchi.push({ giorno: g.giorno, emozione: e, percentuale: g.percentuali[e], mediaDelMese: +media.toFixed(1) });
}

// settimane (1–7, 8–14, 15–21, 22–fine)
const settimane = [[1, 7], [8, 14], [15, 21], [22, 31]].map(([a, b]) => {
  const gg = giorni.filter((g) => { const d = +g.giorno.slice(8); return d >= a && d <= b; });
  if (!gg.length) return null;
  const t = totali(gg);
  return { giorni: `${a}–${Math.min(b, 31)}`, post: t.post, dominanteSenzaNeutro: dominante(t.percentualiSenzaNeutro), percentuali: t.percentuali };
}).filter(Boolean);

// parole: somma sui giorni, con l'emozione con cui compaiono più spesso
const parole = {};
for (const g of giorni) for (const [w, p] of Object.entries(g.parole || {})) {
  const x = (parole[w] ||= { post: 0, giorni: 0, emozioni: {} });
  x.post += p.post; x.giorni++;
  for (const [e, n] of Object.entries(p.emozioni)) x.emozioni[e] = (x.emozioni[e] || 0) + n;
}
const paroleTop = Object.entries(parole).sort((a, b) => b[1].post - a[1].post).slice(0, 40)
  .map(([parola, p]) => ({ parola, post: p.post, giorni: p.giorni, emozionePrevalente: dominante(Object.fromEntries(Object.entries(p.emozioni).filter(([e]) => e !== 'neutro'))) ?? 'neutro' }));

// sfumature (le 28 etichette fini del modello)
const sfumature = {};
for (const g of giorni) for (const [s, n] of Object.entries(g.sfumature || {})) sfumature[s] = (sfumature[s] || 0) + n;
const sfumatureTop = Object.entries(sfumature).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([s, n]) => ({ sfumatura: s, post: n, percentuale: pct(n, T.post) }));

// confronto con il mese prima
const prima = await leggiMese(mesePrima);
const confronto = prima.length ? (() => {
  const P = totali(prima);
  return { mese: mesePrima, post: P.post, differenzaPunti: Object.fromEntries(EMOZIONI.map((e) => [e, +(T.percentuali[e] - P.percentuali[e]).toFixed(1)])) };
})() : null;

// avvisi onesti sul campione
const avvisi = [];
if (T.post < MINIMO_POST_MESE) avvisi.push(`Campione piccolo: ${T.post} post (consigliati almeno ${MINIMO_POST_MESE}). Le percentuali possono cambiare molto.`);
const ultimoGiorno = new Date(+mese.slice(0, 4), +mese.slice(5), 0).getDate();
if (giorni.length < ultimoGiorno) avvisi.push(`Dati per ${giorni.length} giorni su ${ultimoGiorno}.`);
if (!confronto) avvisi.push(`Nessun dato del mese prima (${mesePrima}): niente confronto.`);

console.log(JSON.stringify({
  mese,
  fonte: 'Post pubblici in italiano su Bluesky (campione, non tutta l\'Italia)',
  giorniConDati: giorni.length,
  post: T.post,
  emozioni: { percentuali: T.percentuali, percentualiSenzaNeutro: T.percentualiSenzaNeutro, intensitaMedia: T.intensitaMedia },
  dominanteSenzaNeutro: dominante(T.percentualiSenzaNeutro),
  settimane, picchi, paroleTop, sfumatureTop, confronto, perGiorno, avvisi,
}, null, 2));
