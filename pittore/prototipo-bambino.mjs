// Prototipo: disegno "da bambino" sulla tela, con il motore a pastello del sito.
// Ogni forma semplice (cerchio, linea, campitura) diventa tratti a mano: tremolio,
// chiusure imprecise, riempimenti a scarabocchio che non arrivano ai bordi.
import { chromium } from 'playwright-core';
const OUT = '/Users/emiliatarquini/Desktop/tela/tela-hero/screenshots';
let seme = 7; const rnd = () => ((seme = (seme * 16807) % 2147483647) / 2147483647);
const R = (a, b) => a + rnd() * (b - a);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.route('**/api/opera', (r) => r.abort());
await page.goto('http://localhost:8773/'); await page.waitForFunction(() => window.__tela?.pronto() && window.__tela.riproduzioneFinita()); await page.waitForTimeout(500);
await page.evaluate(() => { document.querySelector('.artista').style.display = 'none'; document.getElementById('suggerimento').style.display = 'none'; document.getElementById('pulisci').click(); });
await page.waitForTimeout(1200);

// --- primitive "a mano" ---
const tremolio = (pts, amp = 2.2) => { let fx = R(0, 9), fy = R(0, 9); return pts.map(([x, y], i) => [x + Math.sin(i * 0.35 + fx) * amp + R(-0.8, 0.8), y + Math.cos(i * 0.29 + fy) * amp + R(-0.8, 0.8)]); };
async function tratto(pts, colore, px = 9, op = 92) {
  await page.evaluate(([c, d, o]) => { const t = window.__tela.tavolozza; t.impostaColore(c); t.impostaDimensione(d); t.impostaOpacita(o); }, [colore, px, op]);
  await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1]);
  await page.mouse.up();
}
const linea = (x1, y1, x2, y2, passi = 14) => tremolio(Array.from({ length: passi + 1 }, (_, i) => [x1 + (x2 - x1) * i / passi, y1 + (y2 - y1) * i / passi]), 1.6);
// cerchio che non si chiude mai perfettamente (come quelli dei bambini)
const cerchio = (cx, cy, rx, ry = rx) => { const a0 = R(0, 6.28), giro = 6.28 + R(0.15, 0.5), n = Math.max(24, Math.round(rx / 2));
  return tremolio(Array.from({ length: n + 1 }, (_, i) => { const a = a0 + giro * i / n, k = 1 + R(-0.03, 0.03); return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]; }), 1.8); };
// riempimento a scarabocchio: avanti e indietro, inclinato, senza arrivare ai bordi
function scarabocchio(dentro, box, passo = 7, angolo = 0.5) {
  const [x0, y0, x1, y1] = box, pts = []; const c = Math.cos(angolo), s = Math.sin(angolo);
  const diag = Math.hypot(x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let dir = 1;
  for (let v = -diag / 2; v < diag / 2; v += passo * R(0.8, 1.3)) {
    const riga = [];
    for (let u = -diag / 2; u < diag / 2; u += 4) { const x = cx + u * c - v * s, y = cy + u * s + v * c; if (dentro(x, y)) riga.push([x, y]); }
    if (riga.length < 2) continue;
    const a = riga[0], b = riga[riga.length - 1];
    const accorcia = (p, q) => [p[0] + (q[0] - p[0]) * R(0.02, 0.12), p[1] + (q[1] - p[1]) * R(0.02, 0.12)];
    const [p, q] = dir > 0 ? [accorcia(a, b), accorcia(b, a)] : [accorcia(b, a), accorcia(a, b)];
    pts.push(p, q); dir *= -1;
  }
  return tremolio(pts, 1.2);
}
const inEllisse = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
const inRett = (x0, y0, x1, y1) => (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
const inTriangolo = (ax, ay, bx, by, cx, cy) => (x, y) => { const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / d, v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / d; return u > 0 && v > 0 && u + v < 1; };

// --- motivi ---
async function sole(cx, cy, r) {
  await tratto(scarabocchio(inEllisse(cx, cy, r * 0.95, r * 0.95), [cx - r, cy - r, cx + r, cy + r], 5, 0.7), '#F6C200', 13, 95);
  await tratto(cerchio(cx, cy, r), '#F2A600', 9);
  for (let k = 0; k < 13; k++) { const a = k / 13 * 6.28 + R(-0.1, 0.1), l = r * R(0.45, 0.8); await tratto(linea(cx + Math.cos(a) * (r + 10), cy + Math.sin(a) * (r + 10), cx + Math.cos(a) * (r + 10 + l), cy + Math.sin(a) * (r + 10 + l), 6), '#F6C200', 8); }
}
async function cielo(y1) { // scarabocchi blu in alto, a fasce irregolari
  for (let k = 0; k < 5; k++) { const x0 = R(-20, 1300), w = R(180, 380), y0 = R(10, y1 - 60);
    await tratto(scarabocchio(inEllisse(x0 + w / 2, y0 + 40, w / 2, R(30, 55)), [x0, y0 - 20, x0 + w, y0 + 100], 9, R(-0.5, -0.2)), '#1C8CD0', 10, 70); }
}
async function nuvola(cx, cy, w, pioggia) {
  const bolle = [[-0.3, 0.05, 0.28], [0, -0.12, 0.34], [0.3, 0.04, 0.27]];
  for (const [dx, dy, r] of bolle) await tratto(cerchio(cx + dx * w, cy + dy * w, r * w, r * w * 0.8), '#5B6B82', 8);
  for (const [dx, dy, r] of bolle) await tratto(scarabocchio(inEllisse(cx + dx * w, cy + dy * w, r * w * 0.85, r * w * 0.68), [cx - w, cy - w * 0.5, cx + w, cy + w * 0.4], 9, 0.3), '#8C96A8', 10, 60);
  for (let k = 0; k < pioggia; k++) { const x = cx + R(-0.5, 0.5) * w, y = cy + w * 0.3 + R(0, 30); await tratto(linea(x, y, x - 8, y + R(25, 40), 4), '#2335A8', 6); }
}
async function persona(cx, piedi, h, { pelle = '#F6C200', vestito, gambe, capelli, umore = 'felice', gonna = false, manoS, manoD, manoY }) {
  const rt = h * 0.17, ty = piedi - h + rt;
  await tratto(scarabocchio(inEllisse(cx, ty, rt * 0.9, rt * 0.9), [cx - rt, ty - rt, cx + rt, ty + rt], 7, 0.9), pelle, 9, 55);
  await tratto(cerchio(cx, ty, rt), '#E3141C', 7);
  // occhi e bocca: l'umore si vede in faccia
  for (const s of [-1, 1]) await tratto(cerchio(cx + s * rt * 0.35, ty - rt * 0.15, 3), '#1E1C1A', 6);
  const by = ty + rt * 0.35, bw = rt * 0.5, curva = umore === 'felice' ? 1 : umore === 'triste' ? -1 : 0;
  await tratto(tremolio(Array.from({ length: 11 }, (_, i) => { const t = i / 10 * 2 - 1; return [cx + t * bw, by + curva * (1 - t * t) * rt * 0.3 - curva * rt * 0.1]; }), 1), '#E3141C', 6);
  if (capelli) for (let k = 0; k < 9; k++) { const a = Math.PI + k / 8 * Math.PI; await tratto(linea(cx + Math.cos(a) * rt * 0.9, ty + Math.sin(a) * rt * 0.9, cx + Math.cos(a) * rt * 1.25 + R(-4, 4), ty + Math.sin(a) * rt * 1.3, 4), capelli, 7); }
  const sp = ty + rt, vita = piedi - h * 0.38, lb = h * 0.2;
  // vestito (triangolo se gonna, rettangolo altrimenti) riempito a scarabocchio
  const forma = gonna ? inTriangolo(cx, sp, cx - lb, vita + h * 0.05, cx + lb, vita + h * 0.05) : inRett(cx - lb * 0.6, sp + 4, cx + lb * 0.6, vita);
  await tratto(scarabocchio(forma, [cx - lb, sp, cx + lb, vita + h * 0.06], 4.5, 1.4), vestito, 10, 96);
  // contorno del vestito, come nei disegni veri
  const bordo = gonna ? [[cx, sp], [cx - lb, vita + h * 0.05], [cx + lb, vita + h * 0.05], [cx + R(-3, 3), sp + R(-3, 3)]]
                      : [[cx - lb * 0.6, sp + 4], [cx - lb * 0.6, vita], [cx + lb * 0.6, vita], [cx + lb * 0.6, sp + 4], [cx - lb * 0.62, sp + 6]];
  const contorno = []; for (let i = 0; i < bordo.length - 1; i++) contorno.push(...linea(...bordo[i], ...bordo[i + 1], 10));
  await tratto(contorno, vestito, 6, 100);
  // gambe e braccia: linee semplici
  if (gambe) await tratto(scarabocchio(inRett(cx - lb * 0.55, vita, cx + lb * 0.55, piedi - 6), [cx - lb, vita, cx + lb, piedi], 4.5, 1.5), gambe, 10, 96);
  else for (const s of [-1, 1]) await tratto(linea(cx + s * lb * 0.3, vita + h * 0.05, cx + s * lb * 0.35, piedi, 6), '#E3141C', 6);
  // braccia: partono dalle spalle e arrivano alle mani (che si toccano con quelle vicine)
  const spalla = sp + h * 0.07, larghezzaSpalla = gonna ? lb * 0.25 : lb * 0.6;
  for (const s of [-1, 1]) await tratto(linea(cx + s * larghezzaSpalla, spalla, s < 0 ? (manoS ?? cx - lb * 1.6) : (manoD ?? cx + lb * 1.6), manoY ?? sp + h * 0.3, 8), '#E3141C', 6);
}
async function erba(y0) { for (let x = -10; x < 1450; x += R(4, 8)) await tratto(linea(x, y0 + R(20, 60), x + R(-6, 10), y0 - R(10, 45), 4), '#3FA34D', 8, 85); }
async function fiore(x, y, colore) { await tratto(linea(x, y, x + R(-4, 4), y - 70, 6), '#3FA34D', 6);
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28; await tratto(cerchio(x + Math.cos(a) * 13, y - 78 + Math.sin(a) * 13, 9, 7), colore, 6); }
  await tratto(cerchio(x, y - 78, 6), '#F2600C', 6); }

// --- scena di prova: «un mese per lo più sereno, con qualche nuvola» ---
await cielo(260);
await sole(720, 150, 85);
await nuvola(1180, 170, 170, 14);
await erba(830);
const piedi = 790;
await persona(420, piedi, 420, { vestito: '#D81B60', capelli: '#E3141C', gonna: true, manoD: 528, manoY: 600 });
await persona(590, piedi, 300, { vestito: '#E3141C', capelli: '#E3141C', gonna: true, manoS: 532, manoD: 662, manoY: 600 });
await persona(740, piedi, 290, { vestito: '#1C8CD0', gambe: '#1C8CD0', capelli: '#1E1C1A', manoS: 666, manoD: 832, manoY: 600 });
await persona(930, piedi, 460, { vestito: '#F6C200', gambe: '#1C8CD0', capelli: '#1E1C1A', umore: 'neutro', manoS: 836, manoY: 600 });
await fiore(180, 840, '#F6C200'); await fiore(1220, 850, '#E3141C'); await fiore(1320, 830, '#D81B60');
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/bambino-prova.png` });
await browser.close();
