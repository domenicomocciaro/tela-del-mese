// =====================================================================
// LETTORE DI EMOZIONI
// Modello «Horizon-Labs/multilingual-emotions-small» (Apache 2.0): legge un testo
// in italiano e dà un punteggio a 28 sfumature (GoEmotions). Le raggruppiamo
// nelle 6 emozioni di base di Ekman + «neutro», come indica il modello stesso
// (ekman_mapping.json). Gira in locale: i testi non escono dal computer.
// =====================================================================
import { pipeline, env } from '@huggingface/transformers';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const QUI = path.dirname(fileURLToPath(import.meta.url));
export const MODELLO = 'Horizon-Labs/multilingual-emotions-small';
// il modello si scarica una volta sola in tela-hero/modelli (esclusa da git)
env.cacheDir = path.join(QUI, '..', 'modelli');

// le 6 emozioni di base + neutro, con il nome italiano usato nei dati
export const EMOZIONI = ['gioia', 'rabbia', 'tristezza', 'paura', 'sorpresa', 'disgusto', 'neutro'];
const DA_EKMAN = { joy: 'gioia', anger: 'rabbia', sadness: 'tristezza', fear: 'paura', surprise: 'sorpresa', disgust: 'disgusto' };

let classificatore, soglie, gruppo;

async function scaricaJson(nome) {
  const url = `https://huggingface.co/${MODELLO}/resolve/main/${nome}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${nome}: ${r.status}`);
  return r.json();
}

export async function preparaLettore() {
  if (classificatore) return;
  classificatore = await pipeline('text-classification', MODELLO, { dtype: 'q8' });
  // una soglia per sfumatura (tarate dagli autori): più affidabile di 0,5 per tutte
  soglie = await scaricaJson('thresholds.json');
  const ekman = await scaricaJson('ekman_mapping.json');
  gruppo = {};
  for (const [base, sfumature] of Object.entries(ekman)) for (const s of sfumature) gruppo[s] = DA_EKMAN[base];
  gruppo.neutral = 'neutro';
}

// Restituisce, per ogni testo: l'emozione principale, la sua intensità (0–1)
// e le sfumature riconosciute. Un testo senza emozioni sopra soglia è «neutro».
export async function leggiEmozioni(testi) {
  await preparaLettore();
  const uscite = await classificatore(testi, { top_k: null, truncation: true, max_length: 256 });
  return uscite.map((punteggi) => {
    const sopra = punteggi.filter((p) => p.score >= (soglie[p.label] ?? 0.5));
    const perEmozione = {};
    for (const p of sopra) {
      const e = gruppo[p.label];
      if (e) perEmozione[e] = Math.max(perEmozione[e] || 0, p.score);
    }
    // se c'è un'emozione vera, «neutro» non conta
    if (Object.keys(perEmozione).length > 1) delete perEmozione.neutro;
    const [principale, intensita] = Object.entries(perEmozione).sort((a, b) => b[1] - a[1])[0] || ['neutro', 0];
    return { principale, intensita, emozioni: perEmozione, sfumature: sopra.map((p) => p.label) };
  });
}
