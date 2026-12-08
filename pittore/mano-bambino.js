// =====================================================================
// MANO DI BAMBINO — prototipo del disegnatore (fase 2)
// Si carica nella pagina del sito in modalità artista e disegna con il motore
// a pastello vero, simulando il gesto di un bambino:
//  - la mano ha inerzia: segue la forma "pensata" in ritardo, sbanda e va oltre
//    negli angoli, e la forma deriva piano piano (i cerchi diventano ovali)
//  - la pressione cambia lungo il tratto (più spesso / più sottile)
//  - i riempimenti sono scarabocchi veloci avanti e indietro, con buchi,
//    righe storte e colore che esce dal contorno
//  - proporzioni da bambino: testa enorme, braccia a stecco, mani a rastrello,
//    niente è allineato né simmetrico
// Uso (nella console o da Playwright):  disegnaScena(semeNumerico)
// =====================================================================
(() => {
  const tela = document.getElementById('pittura');
  tela.setPointerCapture = () => {};          // gli eventi sono simulati: nessuna cattura reale

  // ---------------- casualità riproducibile ----------------
  let s = 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const R = (a, b) => a + rnd() * (b - a);
  const scegli = (a) => a[Math.floor(rnd() * a.length)];
  const forse = (p) => rnd() < p;
  // rumore morbido (per la deriva della mano e la pressione)
  function rumore() {
    const p = Array.from({ length: 256 }, () => rnd() * 2 - 1);
    return (t) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); const a = p[((i % 256) + 256) % 256], b = p[(((i + 1) % 256) + 256) % 256]; return a + (b - a) * u; };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------------- il pastello ----------------
  function evento(tipo, x, y, p) {
    const r = tela.getBoundingClientRect();
    tela.dispatchEvent(new PointerEvent(tipo, {
      pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true, button: 0,
      buttons: tipo === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y, pressure: p,
    }));
  }
  function stendi(punti, colore, px, op) {
    if (punti.length < 2) return;
    const t = window.__tela.tavolozza;
    t.impostaColore(colore); t.impostaDimensione(px); t.impostaOpacita(clamp(Math.round(op), 1, 100));
    evento('pointerdown', punti[0][0], punti[0][1], punti[0][2]);
    for (const [x, y, p] of punti) evento('pointermove', x, y, p);
    const u = punti[punti.length - 1];
    evento('pointerup', u[0], u[1], 0);
  }

  // percorso pensato → punti ogni ~passo px
  function ricampiona(pts, passo) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(d / passo));
      for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
    }
    return out;
  }

  // LA MANO: una molla con inerzia insegue il percorso; la pressione varia
  function mano(percorso, { colore, px = 9, op = 95, fretta = 1, tremito = 1, deriva = 1, ripassa = 0 } = {}) {
    const pts = ricampiona(percorso, 2.2 * fretta);
    if (pts.length < 2) return;
    const nx = rumore(), ny = rumore(), np = rumore();
    const molla = 0.13 + 0.05 * fretta, smorza = 0.70 + 0.06 * fretta;
    let [x, y] = pts[0]; x += R(-3, 3); y += R(-3, 3);
    let vx = 0, vy = 0;
    const base = R(0.3, 0.95), L = pts.length, out = [];
    const passi = L + Math.round(4 * fretta);           // la mano va un po' oltre la fine
    for (let i = 0; i < passi; i++) {
      const [px0, py0] = pts[Math.min(i, L - 1)];
      const tx = px0 + nx(i * 0.025) * 9 * deriva, ty = py0 + ny(i * 0.025) * 9 * deriva;
      vx = vx * smorza + (tx - x) * molla + R(-0.5, 0.5) * tremito;
      vy = vy * smorza + (ty - y) * molla + R(-0.5, 0.5) * tremito;
      x += vx; y += vy;
      const attacco = Math.min(1, (i + 1) / 6), stacco = Math.min(1, (passi - i) / 5);
      out.push([x, y, clamp((base + np(i * 0.04) * 0.45) * attacco * stacco, 0.02, 1)]);
    }
    stendi(out, colore, px, op + R(-10, 5));
    // a volte il bambino ripassa la linea (un po' spostata, non tutta)
    if (forse(ripassa)) {
      const da = Math.floor(R(0, 0.4) * L), a = Math.floor(R(0.6, 1) * L);
      const off = [R(-4, 4), R(-4, 4)];
      mano(percorso.length > 2 ? ricampiona(percorso, 3).slice(da, a).map(([a1, b1]) => [a1 + off[0], b1 + off[1]]) : percorso,
        { colore, px: px * R(0.8, 1), op: op * 0.85, fretta, tremito, deriva, ripassa: 0 });
    }
  }

  // ---------------- forme pensate ----------------
  const linea = (x1, y1, x2, y2) => [[x1, y1], [x2, y2]];
  // ovale che non si chiude bene (si sovrappone o resta aperto)
  function ovale(cx, cy, rx, ry, giro = R(1.02, 1.25)) {
    const a0 = R(0, Math.PI * 2), n = 40, pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + Math.PI * 2 * giro * i / n, k = 1 + 0.06 * Math.sin(a * 2 + a0); pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
    return pts;
  }
  const poligono = (v) => [...v, v[0], [v[1][0] + R(-6, 6), v[1][1] + R(-6, 6)]];   // chiude e sbava un po'
  const ruota = (pts, cx, cy, ang) => pts.map(([x, y]) => [cx + (x - cx) * Math.cos(ang) - (y - cy) * Math.sin(ang), cy + (x - cx) * Math.sin(ang) + (y - cy) * Math.cos(ang)]);

  // SCARABOCCHIO di riempimento: zig-zag veloce, righe irregolari, buchi, sbavature
  // tratto "ad anelli": la mano avanza facendo ghirigori (come il cielo dei bambini)
  function anelli(a, b, r) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), giri = Math.max(1, L / (r * R(0.8, 1.6))), out = [], f = R(0, 6);
    for (let i = 0; i <= giri * 12; i++) { const t = i / (giri * 12), g = t * giri * Math.PI * 2 + f, rr = r * R(0.6, 1.2);
      out.push([a[0] + (b[0] - a[0]) * t + Math.cos(g) * rr, a[1] + (b[1] - a[1]) * t + Math.sin(g) * rr * 0.75]); }
    return out;
  }
  function scarabocchia(dentro, [x0, y0, x1, y1], { colore, px = 11, op = 90, passo = 7, angolo = R(-0.9, 0.9), esci = 6, buchi = 0.12, strati = 1, giri = 0, fretta = 2.4 }) {
    for (let st = 0; st < strati; st++) {
      const ang = angolo + st * R(0.6, 1.4), c = Math.cos(ang), sn = Math.sin(ang);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, D = Math.hypot(x1 - x0, y1 - y0) / 2 + 10;
      let pts = [], dir = 1;
      for (let v = -D; v < D; v += passo * R(0.5, 1.7)) {
        // la riga si spezza in tratti dove la forma ha dei buchi (es. il cielo intorno a una testa)
        const tratti = []; let cur = null;
        for (let u = -D; u <= D; u += 3) { const x = cx + u * c - v * sn, y = cy + u * sn + v * c;
          if (dentro(x, y)) { if (!cur) tratti.push(cur = []); cur.push([x, y]); } else cur = null; }
        const validi = tratti.filter((t) => t.length >= 2);
        if (!validi.length) continue;
        if (forse(buchi)) { if (pts.length > 3) { mano(pts, { colore, px, op, fretta, tremito: 1.4 * Math.min(1, fretta / 2.4), deriva: 0.4 * Math.min(1, fretta / 2.4) }); } pts = []; continue; }
        // a volte non arriva al bordo, a volte lo supera
        const esten = (p, q, e0) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, e = R(-0.18 * L, e0); return [p[0] - (q[0] - p[0]) / L * e, p[1] - (q[1] - p[1]) / L * e]; };
        if (validi.length > 1 && pts.length > 2) { mano(pts, { colore, px, op, fretta, tremito: 1.4 * Math.min(1, fretta / 2.4), deriva: 0.4 * Math.min(1, fretta / 2.4) }); pts = []; }
        const ordine = dir > 0 ? validi : [...validi].reverse();
        for (const t of ordine) {
          // sui bordi interni (vicino a una cosa già disegnata) il bambino sta più attento
          let a = esten(t[0], t[t.length - 1], t === validi[0] ? esci : esci * 0.2), b = esten(t[t.length - 1], t[0], t === validi[validi.length - 1] ? esci : esci * 0.2);
          if (giri) pts.push(...anelli(dir > 0 ? a : b, dir > 0 ? b : a, Math.min(giri, Math.hypot(b[0] - a[0], b[1] - a[1]) / 3))); else pts.push(...(dir > 0 ? [a, b] : [b, a]));
          if (validi.length > 1) { if (pts.length > 1) mano(pts, { colore, px, op, fretta, tremito: 1.4 * Math.min(1, fretta / 2.4), deriva: 0.4 * Math.min(1, fretta / 2.4) }); pts = []; }
        }
        dir *= -1;
        if (pts.length > 40) { mano(pts, { colore, px, op, fretta, tremito: 1.4 * Math.min(1, fretta / 2.4), deriva: 0.4 * Math.min(1, fretta / 2.4) }); pts = [pts[pts.length - 1]]; }
      }
      if (pts.length > 2) mano(pts, { colore, px, op, fretta, tremito: 1.4 * Math.min(1, fretta / 2.4), deriva: 0.4 * Math.min(1, fretta / 2.4) });
      op *= 0.8;
    }
  }
  const inOvale = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
  function inPoligono(v) {
    return (x, y) => { let d = false; for (let i = 0, j = v.length - 1; i < v.length; j = i++) { const [xi, yi] = v[i], [xj, yj] = v[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d; } return d; };
  }
  const box = (v) => [Math.min(...v.map((p) => p[0])), Math.min(...v.map((p) => p[1])), Math.max(...v.map((p) => p[0])), Math.max(...v.map((p) => p[1]))];

  // ---------------- motivi ----------------
  const NERO = '#1E1C1A';
  function sole(cx, cy, r, faccia = true) {
    scarabocchia(inOvale(cx, cy, r, r * R(0.9, 1.05)), [cx - r, cy - r, cx + r, cy + r], { colore: '#F6C200', px: 12, passo: 9, strati: 1, esci: 10, giri: 7 });
    scarabocchia(inOvale(cx, cy, r * 0.9, r * 0.9), [cx - r, cy - r, cx + r, cy + r], { colore: '#F2A600', px: 10, op: 55, passo: 12, esci: 4 });
    mano(ovale(cx, cy, r * R(0.98, 1.06), r * R(0.92, 1.02)), { colore: scegli(['#F2A600', '#F2600C']), px: 9, ripassa: 0.5 });
    const n = Math.round(R(9, 15));
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2 + R(-0.18, 0.18), l = r * R(0.35, 1.0), d0 = r * R(1.1, 1.3);
      const ondulato = forse(0.25);
      const p = ondulato ? Array.from({ length: 6 }, (_, i) => { const t = i / 5; return [cx + Math.cos(a) * (d0 + l * t) + Math.sin(t * 9) * 5 * Math.sin(a), cy + Math.sin(a) * (d0 + l * t) - Math.sin(t * 9) * 5 * Math.cos(a)]; })
                         : linea(cx + Math.cos(a) * d0, cy + Math.sin(a) * d0, cx + Math.cos(a + R(-0.1, 0.1)) * (d0 + l), cy + Math.sin(a + R(-0.1, 0.1)) * (d0 + l));
      mano(p, { colore: '#F6C200', px: R(7, 10), fretta: 1.5 });
    }
    if (faccia) {
      for (const sx of [-1, 1]) mano(ovale(cx + sx * r * 0.32 + R(-4, 4), cy - r * 0.15 + R(-4, 4), R(3, 5), R(4, 6)), { colore: NERO, px: 6 });
      mano(Array.from({ length: 9 }, (_, i) => { const t = i / 8 * 2 - 1; return [cx + t * r * 0.4, cy + r * 0.25 + (1 - t * t) * r * 0.22]; }), { colore: '#E3141C', px: 6 });
    }
  }
  // cielo: tutto pieno di ghirigori azzurri leggeri, più fitti in alto, con buchi bianchi
  // il bambino colora il cielo "intorno" alle cose già pensate: `occupato` dice dove non passare
  function cielo(orizzonte, occupato = () => false) {
    const sotto = (x, y) => y < orizzonte - 40 * Math.sin(x / 260) - 20 && !occupato(x, y);
    scarabocchia(sotto, [-40, -40, 1480, orizzonte], { colore: '#6FB3E0', px: 8, op: 42, passo: 26, angolo: R(-0.25, 0.25), giri: 14, buchi: 0.2, esci: 30 });
    scarabocchia((x, y) => y < orizzonte * 0.45 && !occupato(x, y), [-40, -40, 1480, orizzonte * 0.5], { colore: '#4C9BD6', px: 9, op: 50, passo: 34, angolo: R(-0.4, 0.4), giri: 20, buchi: 0.3, esci: 40 });
  }
  // terreno: poche linee ondulate lunghe (colline), colore leggero, un po' di riempimento
  function terreno(y0, colore = '#F2A23A') {
    // archi lunghi e ondulati, uno sotto l'altro, che a volte si toccano
    let y = y0;
    while (y < 930) { const amp = R(12, 40), f = R(0, 6), fr = R(0.25, 0.45);
      mano(Array.from({ length: 30 }, (_, i) => [-30 + i * 52 + R(-8, 8), y + Math.sin(i * fr + f) * amp]), { colore: forse(0.6) ? colore : '#E9894A', px: R(7, 11), op: R(50, 85), fretta: 2, deriva: 2 });
      y += R(22, 48); }
    // riempimento leggero e orizzontale, più fitto in basso
    scarabocchia((x, y) => y > y0 + 60 + Math.sin(x / 200) * 25, [-40, y0 + 40, 1480, 930], { colore, px: 9, op: 35, passo: 16, angolo: R(-0.15, 0.15), buchi: 0.35, esci: 50, giri: 10 });
  }
  function nuvola(cx, cy, w, gocce) {
    const nb = Math.round(R(3, 5));
    const bolle = Array.from({ length: nb }, (_, i) => [cx + (i / (nb - 1) - 0.5) * w * 0.8 + R(-10, 10), cy + R(-0.15, 0.08) * w, R(0.2, 0.32) * w]);
    const dentro = (x, y) => bolle.some(([bx, by, r]) => inOvale(bx, by, r, r * 0.75)(x, y));
    const col = gocce ? '#5B6B82' : '#1C8CD0';
    scarabocchia(dentro, [cx - w, cy - w * 0.5, cx + w, cy + w * 0.4], { colore: col, px: 11, op: 75, passo: 11, giri: 9, esci: 14, buchi: 0.15 });
    scarabocchia(dentro, [cx - w, cy - w * 0.5, cx + w, cy + w * 0.4], { colore: col, px: 10, op: 55, passo: 13, angolo: R(0.5, 1), esci: 6, buchi: 0.3 });
    for (let k = 0; k < gocce; k++) { const x = cx + R(-0.45, 0.45) * w, y = cy + w * 0.25 + R(0, 50); mano(linea(x, y, x - R(4, 12), y + R(20, 45)), { colore: '#2335A8', px: 7, fretta: 1.6 }); }
  }
  function casa(x, base, w, h) {
    const t = R(-0.06, 0.06);
    const muro = ruota([[x, base], [x, base - h], [x + w, base - h + R(-10, 10)], [x + w + R(-6, 6), base]], x, base, t);
    scarabocchia(inPoligono(muro), box(muro), { colore: scegli(['#F6C200', '#F2600C', '#D81B60']), px: 11, op: 75, passo: 8 });
    mano(poligono(muro), { colore: '#9A4E22', px: 8, ripassa: 0.4 });
    const tetto = ruota([[x - R(20, 40), base - h], [x + w * R(0.4, 0.6), base - h - R(90, 140)], [x + w + R(20, 40), base - h + R(-8, 8)]], x, base, t);
    scarabocchia(inPoligono(tetto), box(tetto), { colore: '#E3141C', px: 11, passo: 6, strati: 2 });
    mano(poligono(tetto), { colore: '#B0102E', px: 8 });
    // porta e finestra
    const px0 = x + w * R(0.15, 0.3), pw = w * 0.22, ph = h * R(0.45, 0.6);
    const porta = ruota([[px0, base], [px0, base - ph], [px0 + pw, base - ph], [px0 + pw, base]], x, base, t);
    scarabocchia(inPoligono(porta), box(porta), { colore: '#9A4E22', px: 10, passo: 5 });
    const fx = x + w * R(0.58, 0.66), fy = base - h * R(0.62, 0.75), fw = w * 0.24;
    const fin = ruota([[fx, fy], [fx + fw, fy + R(-4, 4)], [fx + fw, fy + fw], [fx, fy + fw]], x, base, t);
    scarabocchia(inPoligono(fin), box(fin), { colore: '#1C8CD0', px: 9, passo: 6, op: 70 });
    mano(poligono(fin), { colore: NERO, px: 6 });
    mano(linea(fx + fw / 2, fy - 4, fx + fw / 2 + R(-3, 3), fy + fw + 4), { colore: NERO, px: 6 });
    mano(linea(fx - 4, fy + fw / 2, fx + fw + 4, fy + fw / 2 + R(-4, 4)), { colore: NERO, px: 6 });
    // fumo a spirale dal comignolo
    const cx = x + w * 0.75, cy = base - h - 60;
    mano([[cx, cy + 30], [cx, cy - 10], [cx + 22, cy - 10], [cx + 22, cy + 22]], { colore: '#9A4E22', px: 9 });
    mano(Array.from({ length: 40 }, (_, i) => { const a = i * 0.45; return [cx + 11 + Math.cos(a) * (6 + i * 0.6) + i * 1.2, cy - 20 - i * 3.2 + Math.sin(a) * (6 + i * 0.5)]; }), { colore: '#8C857C', px: 7, op: 80 });
  }
  function albero(x, base, h) {
    const tronco = [[x - 18, base], [x - 12, base - h * 0.55], [x + 14, base - h * 0.55], [x + 20, base]];
    scarabocchia(inPoligono(tronco), box(tronco), { colore: '#9A4E22', px: 11, passo: 5, angolo: 1.4 });
    const cy = base - h * 0.75, r = h * R(0.3, 0.38);
    const chioma = (xx, yy) => inOvale(x, cy, r, r * 0.85)(xx, yy) || inOvale(x - r * 0.6, cy + r * 0.25, r * 0.6, r * 0.5)(xx, yy) || inOvale(x + r * 0.6, cy + r * 0.2, r * 0.6, r * 0.5)(xx, yy);
    scarabocchia(chioma, [x - r * 1.3, cy - r, x + r * 1.3, cy + r], { colore: '#0E8A5A', px: 12, passo: 7, strati: 2, esci: 12 });
    mano(Array.from({ length: 30 }, (_, i) => { const a = Math.PI * 0.95 - i / 29 * Math.PI * 1.9; const k = 1 + 0.18 * Math.sin(i * 1.3); return [x + Math.cos(a) * r * 1.25 * k, cy + Math.sin(a) * -r * 0.95 * k]; }), { colore: '#0E6B45', px: 8 });
    for (let k = 0; k < 5; k++) { const ax = x + R(-r, r), ay = cy + R(-r * 0.6, r * 0.5); scarabocchia(inOvale(ax, ay, 9, 9), [ax - 10, ay - 10, ax + 10, ay + 10], { colore: '#E3141C', px: 8, passo: 4 }); }
  }
  function uccello(x, y, w) { mano([[x - w, y - w * R(0.2, 0.6)], [x - w * 0.4, y - w * 0.5], [x, y], [x + w * 0.5, y - w * 0.6], [x + w, y - w * R(0.1, 0.5)]], { colore: NERO, px: 6, fretta: 1.4 }); }
  function fiore(x, y, h, colore) {
    mano([[x, y], [x + R(-8, 8), y - h * 0.5], [x + R(-6, 6), y - h]], { colore: '#3FA34D', px: 7 });
    if (forse(0.7)) mano([[x, y - h * 0.4], [x + R(14, 26) * (forse(0.5) ? 1 : -1), y - h * 0.55], [x, y - h * 0.45]], { colore: '#3FA34D', px: 7 });
    const n = Math.round(R(5, 8)), r = R(9, 16);
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; mano(ovale(x + Math.cos(a) * r * 1.1, y - h + Math.sin(a) * r * 1.1, r * 0.75, r * 0.5, R(0.9, 1.15)), { colore, px: 7 }); }
    scarabocchia(inOvale(x, y - h, r * 0.55, r * 0.55), [x - r, y - h - r, x + r, y - h + r], { colore: '#F6C200', px: 8, passo: 4 });
  }
  function prato(y0) {
    for (const [verde, op] of [['#3FA34D', 85], ['#2E8B3E', 70]]) {
      let x = R(-30, 0);
      while (x < 1470) {
        const pts = [], n = Math.round(R(6, 16));
        for (let k = 0; k < n; k++) { pts.push([x, y0 + R(15, 60)]); x += R(5, 12); pts.push([x, y0 - R(5, 55)]); x += R(5, 12); }
        mano(pts, { colore: verde, px: R(7, 10), op, fretta: 2.2, tremito: 1.3 });
        x += R(-20, 10);
      }
    }
  }

  // PERSONA da bambino: testa enorme, corpo piccolo, braccia a stecco
  function persona(cx, piedi, h, o) {
    const ang = R(-0.07, 0.07), T = (pts) => ruota(pts, cx, piedi, ang);
    const rt = h * R(0.17, 0.21), ty = piedi - h + rt;
    const pelle = o.pelle || '#F6C200', contorno = o.contorno || '#E3141C';
    // corpo
    const collo = ty + rt * R(0.85, 1.05), vita = piedi - h * R(0.33, 0.42), lb = h * R(0.15, 0.22);
    const corpo = o.gonna
      ? T([[cx + R(-6, 6), collo], [cx - lb * R(1, 1.3), vita], [cx + lb * R(1, 1.3), vita + R(-8, 8)]])
      : T([[cx - lb * 0.6, collo + 4], [cx - lb * R(0.55, 0.75), vita], [cx + lb * R(0.55, 0.75), vita], [cx + lb * 0.6, collo + R(0, 8)]]);
    scarabocchia(inPoligono(corpo), box(corpo), { colore: o.vestito, px: 11, passo: R(4, 7), strati: forse(0.5) ? 2 : 1, esci: 9 });
    if (forse(0.6)) mano(poligono(corpo), { colore: o.vestito, px: 7 });
    // gambe: stecchi o pantaloni scarabocchiati, di lunghezza diversa
    const anca = o.gonna ? vita - 4 : vita;
    if (o.pantaloni) {
      for (const sx of [-1, 1]) { const g = T([[cx + sx * lb * 0.1, anca], [cx + sx * lb * 0.6, anca], [cx + sx * lb * R(0.5, 0.7), piedi - R(0, 12)], [cx + sx * lb * R(0.05, 0.2), piedi - R(0, 12)]]);
        scarabocchia(inPoligono(g), box(g), { colore: o.pantaloni, px: 11, passo: 5, angolo: R(1.2, 1.8) }); }
    } else for (const sx of [-1, 1]) mano(T(linea(cx + sx * lb * R(0.2, 0.4), anca, cx + sx * lb * R(0.3, 0.6), piedi - R(0, 14))), { colore: contorno, px: 7 });
    // piedi: ovali scarabocchiati che guardano di lato
    for (const sx of [-1, 1]) { const [fx, fy] = T([[cx + sx * lb * R(0.4, 0.75), piedi - 4]])[0]; scarabocchia(inOvale(fx, fy, R(12, 18), R(6, 9)), [fx - 20, fy - 10, fx + 20, fy + 10], { colore: o.scarpe || NERO, px: 8, passo: 4 }); }
    // braccia: dalla spalla verso la mano (alzata, abbassata o verso il vicino)
    const spalla = collo + h * R(0.03, 0.08);
    for (const sx of [-1, 1]) {
      const mn = (sx < 0 ? o.manoS : o.manoD) || (o.saluta === sx ? [cx + sx * lb * R(1.4, 2), spalla - h * R(0.25, 0.4)] : [cx + sx * lb * R(1.5, 2.3), spalla + h * R(0.05, 0.25)]);
      const [ax, ay] = T([[cx + sx * lb * R(0.2, 0.5), spalla]])[0];
      mano([[ax, ay], [(ax + mn[0]) / 2 + R(-8, 8), (ay + mn[1]) / 2 + R(-8, 8)], mn], { colore: contorno, px: 7 });
      // mano a rastrello (3-5 dita) o a pallina
      if (forse(0.6)) { const n = Math.round(R(3, 5)), dir = Math.atan2(mn[1] - ay, mn[0] - ax); for (let k = 0; k < n; k++) { const a = dir + (k / (n - 1) - 0.5) * R(1.2, 2); mano(linea(mn[0], mn[1], mn[0] + Math.cos(a) * R(9, 16), mn[1] + Math.sin(a) * R(9, 16)), { colore: contorno, px: 5, fretta: 1.5 }); } }
      else mano(ovale(mn[0], mn[1], R(6, 9), R(6, 9)), { colore: contorno, px: 6 });
    }
    // testa: ovale storto, faccia riempita, contorno ripassato
    const [hx, hy] = T([[cx + R(-6, 6), ty]])[0], rx = rt * R(0.92, 1.08), ry = rt * R(0.92, 1.1);
    scarabocchia(inOvale(hx, hy, rx, ry), [hx - rx, hy - ry, hx + rx, hy + ry], { colore: pelle, px: 12, op: 70, passo: R(5, 8), esci: 5 });
    mano(ovale(hx, hy, rx, ry), { colore: contorno, px: 8, ripassa: 0.4 });
    // capelli
    const cap = o.capelli, stile = o.stileCapelli || scegli(['punte', 'ricci', 'lunghi', 'codini']);
    if (stile === 'punte') for (let k = 0; k < Math.round(R(7, 13)); k++) { const a = Math.PI * R(1.08, 1.92); mano(linea(hx + Math.cos(a) * rx * 0.95, hy + Math.sin(a) * ry * 0.95, hx + Math.cos(a) * rx * R(1.2, 1.5), hy + Math.sin(a) * ry * R(1.2, 1.5)), { colore: cap, px: 7, fretta: 1.6 }); }
    if (stile === 'ricci') mano(Array.from({ length: 60 }, (_, i) => { const a = Math.PI * 1.05 + i / 59 * Math.PI * 0.9, w = Math.sin(i * 1.1) * 10; return [hx + Math.cos(a) * (rx + 8 + w), hy + Math.sin(a) * (ry + 8 + w)]; }), { colore: cap, px: 8, fretta: 1.4 });
    if (stile === 'lunghi' || stile === 'codini') {
      for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) { const x0 = hx + sx * rx * R(0.4, 1), y0 = hy - ry * R(0.5, 0.9); mano([[x0, y0], [hx + sx * rx * R(1.05, 1.3), hy + R(-10, 20)], [hx + sx * rx * R(1, 1.35), hy + ry * R(0.6, 1.4)]], { colore: cap, px: 7, fretta: 1.5 }); }
      mano(Array.from({ length: 12 }, (_, i) => { const a = Math.PI * 1.1 + i / 11 * Math.PI * 0.8; return [hx + Math.cos(a) * rx * 1.05, hy + Math.sin(a) * ry * 1.08 + Math.sin(i * 2) * 4]; }), { colore: cap, px: 9 });
      if (stile === 'codini') for (const sx of [-1, 1]) { const bx = hx + sx * rx * 1.5, by = hy - ry * 0.3; scarabocchia(inOvale(bx, by, 18, 26), [bx - 20, by - 28, bx + 20, by + 28], { colore: cap, px: 8, passo: 4 }); }
    }
    // occhi diversi tra loro, guance, bocca secondo l'umore
    for (const sx of [-1, 1]) { const ex = hx + sx * rx * R(0.28, 0.42), ey = hy - ry * R(0.05, 0.25); scarabocchia(inOvale(ex, ey, R(3, 6), R(4, 7)), [ex - 7, ey - 8, ex + 7, ey + 8], { colore: NERO, px: 6, passo: 2.5 }); }
    if (forse(0.5)) for (const sx of [-1, 1]) { const gx = hx + sx * rx * 0.55, gy = hy + ry * 0.25; scarabocchia(inOvale(gx, gy, 10, 7), [gx - 12, gy - 9, gx + 12, gy + 9], { colore: '#F48FB1', px: 8, passo: 3, op: 60 }); }
    const umore = o.umore || 'felice', bw = rx * R(0.35, 0.55), by = hy + ry * R(0.3, 0.45);
    if (umore === 'sorpreso') mano(ovale(hx, by, 7, 9), { colore: '#E3141C', px: 6 });
    else { const c = { felice: 1, triste: -1, neutro: 0, arrabbiato: -0.6 }[umore];
      mano(Array.from({ length: 10 }, (_, i) => { const t = i / 9 * 2 - 1; return [hx + t * bw, by + c * (1 - t * t) * ry * 0.3 - c * ry * 0.08 + t * R(-3, 3)]; }), { colore: '#E3141C', px: 6 });
      if (umore === 'arrabbiato') for (const sx of [-1, 1]) mano(linea(hx + sx * rx * 0.55, hy - ry * 0.45, hx + sx * rx * 0.15, hy - ry * 0.3), { colore: NERO, px: 6 });
      if (umore === 'triste') { const lx = hx + rx * 0.35, ly = hy + 4; mano([[lx, ly], [lx - 3, ly + 14], [lx + 3, ly + 16], [lx, ly]], { colore: '#1C8CD0', px: 6 }); }
    }
    return { testa: [hx, hy, rx, ry] };
  }

  // ---------------- scena di prova ----------------
  // =================================================================
  // SCRITTURA A MANO: stampatello maiuscolo, come scrivono i bambini
  // Ogni lettera è fatta di tratti "pensati" in un quadrato alto 1 (y in giù);
  // la mano li ripassa con tremolio, e la riga sale, scende e si stringe in fondo.
  // =================================================================
  function arco(cx, cy, rx, ry, a0, a1, n = 14) { return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; }); }
  const PI = Math.PI;
  const GLIFI = {
    A: [0.7, [[[0, 1], [0.35, 0], [0.7, 1]], [[0.15, 0.6], [0.55, 0.6]]]],
    B: [0.6, [[[0, 1], [0, 0]], [[0, 0], [0.42, 0.04], [0.55, 0.22], [0.42, 0.44], [0, 0.5]], [[0, 0.5], [0.48, 0.55], [0.6, 0.76], [0.48, 0.96], [0, 1]]]],
    C: [0.62, [arco(0.36, 0.5, 0.36, 0.5, -0.25 * PI, -1.75 * PI)]],
    D: [0.62, [[[0, 0], [0, 1]], [[0, 0], [0.36, 0.04], [0.62, 0.5], [0.36, 0.96], [0, 1]]]],
    E: [0.55, [[[0.55, 0], [0, 0], [0, 1], [0.58, 1]], [[0, 0.5], [0.42, 0.5]]]],
    F: [0.55, [[[0.55, 0], [0, 0], [0, 1]], [[0, 0.5], [0.42, 0.5]]]],
    G: [0.66, [[...arco(0.36, 0.5, 0.36, 0.5, -0.25 * PI, -1.85 * PI), [0.68, 0.55], [0.4, 0.55]]]],
    H: [0.6, [[[0, 0], [0, 1]], [[0.6, 0], [0.6, 1]], [[0, 0.5], [0.6, 0.5]]]],
    I: [0.12, [[[0.06, 0], [0.06, 1]]]],
    J: [0.5, [[[0.5, 0], [0.5, 0.78], [0.36, 1], [0.12, 0.96], [0, 0.78]]]],
    K: [0.6, [[[0, 0], [0, 1]], [[0.58, 0], [0, 0.55], [0.6, 1]]]],
    L: [0.5, [[[0, 0], [0, 1], [0.52, 1]]]],
    M: [0.82, [[[0, 1], [0, 0], [0.41, 0.62], [0.82, 0], [0.82, 1]]]],
    N: [0.62, [[[0, 1], [0, 0], [0.62, 1], [0.62, 0]]]],
    O: [0.72, [arco(0.36, 0.5, 0.36, 0.5, -0.5 * PI, 1.6 * PI, 18)]],
    P: [0.56, [[[0, 1], [0, 0], [0.42, 0.04], [0.56, 0.24], [0.42, 0.46], [0, 0.5]]]],
    Q: [0.74, [arco(0.36, 0.5, 0.36, 0.5, -0.5 * PI, 1.6 * PI, 18), [[0.42, 0.7], [0.78, 1.05]]]],
    R: [0.6, [[[0, 1], [0, 0], [0.42, 0.04], [0.56, 0.24], [0.42, 0.46], [0, 0.5], [0.6, 1]]]],
    S: [0.58, [[[0.56, 0.1], [0.36, 0], [0.1, 0.04], [0, 0.24], [0.14, 0.44], [0.44, 0.56], [0.58, 0.76], [0.48, 0.95], [0.2, 1], [0, 0.88]]]],
    T: [0.68, [[[0, 0], [0.68, 0]], [[0.34, 0], [0.34, 1]]]],
    U: [0.6, [[[0, 0], [0, 0.74], [0.14, 0.97], [0.46, 0.97], [0.6, 0.74], [0.6, 0]]]],
    V: [0.68, [[[0, 0], [0.34, 1], [0.68, 0]]]],
    W: [0.9, [[[0, 0], [0.2, 1], [0.45, 0.35], [0.7, 1], [0.9, 0]]]],
    X: [0.6, [[[0, 0], [0.6, 1]], [[0.6, 0], [0, 1]]]],
    Y: [0.66, [[[0, 0], [0.33, 0.5], [0.66, 0]], [[0.33, 0.5], [0.33, 1]]]],
    Z: [0.6, [[[0, 0], [0.6, 0], [0, 1], [0.64, 1]]]],
    0: [0.5, [arco(0.25, 0.5, 0.25, 0.5, -0.5 * PI, 1.6 * PI, 16)]],
    1: [0.32, [[[0, 0.22], [0.28, 0], [0.28, 1]]]],
    2: [0.56, [[[0, 0.2], [0.2, 0], [0.46, 0.04], [0.54, 0.28], [0, 1], [0.58, 1]]]],
    3: [0.54, [[[0, 0.1], [0.28, 0], [0.52, 0.16], [0.46, 0.4], [0.2, 0.5], [0.52, 0.6], [0.56, 0.84], [0.3, 1], [0, 0.9]]]],
    4: [0.62, [[[0.44, 1], [0.44, 0], [0, 0.7], [0.62, 0.7]]]],
    5: [0.56, [[[0.54, 0], [0.06, 0], [0, 0.44], [0.34, 0.4], [0.58, 0.6], [0.52, 0.9], [0.28, 1], [0, 0.9]]]],
    6: [0.56, [[[0.5, 0], [0.14, 0.3], [0, 0.7], [0.2, 1], [0.48, 0.96], [0.58, 0.7], [0.38, 0.5], [0.08, 0.6]]]],
    7: [0.58, [[[0, 0], [0.58, 0], [0.18, 1]]]],
    8: [0.54, [[[0.48, 0.12], [0.27, 0], [0.06, 0.12], [0.1, 0.36], [0.44, 0.6], [0.52, 0.86], [0.27, 1], [0.02, 0.86], [0.1, 0.6], [0.44, 0.36], [0.48, 0.12]]]],
    9: [0.56, [[[0.54, 0.36], [0.3, 0.5], [0.04, 0.36], [0.08, 0.06], [0.38, 0], [0.56, 0.24], [0.5, 1]]]],
    "'": [0.12, [[[0.08, -0.02], [0.03, 0.26]]]],
    ',': [0.16, [[[0.12, 0.84], [0.02, 1.16]]]],
    '-': [0.42, [[[0, 0.55], [0.42, 0.53]]]],
    '!': [0.16, [[[0.08, 0], [0.1, 0.68]], 'punto:0.1']],
    '?': [0.56, [[[0, 0.2], [0.16, 0], [0.44, 0.02], [0.56, 0.2], [0.3, 0.45], [0.28, 0.68]], 'punto:0.28']],
    '.': [0.14, ['punto:0.07']],
    ':': [0.14, ['punto:0.07', 'punto2:0.07']],
  };
  const ACCENTI = { 'À': 'A', 'È': 'E', 'É': 'E', 'Ì': 'I', 'Ò': 'O', 'Ù': 'U' };
  const PASTELLI = ['#E3141C', '#1C8CD0', '#3FA34D', '#F2600C', '#D81B60', '#6A2A8E', '#2335A8'];
  // IMPAGINA: decide prima dove va ogni lettera (misure, pendenze, lettere allo specchio),
  // così il blocco di testo si può centrare sulla tela prima di scriverlo
  const larghezzaRiga = (riga) => [...riga].reduce((a, c) => a + (c === ' ' ? 0.48 : (GLIFI[ACCENTI[c] || c]?.[0] ?? 0.6) * 0.9 + 0.27), 0);
  function impagina(testo, h, { colore = NERO, specchio = 0.12, interlinea = 1.62 } = {}) {
    const righe = testo.toUpperCase().split('\n'), lettere = [];
    let yy = 0, specchiate = 0;
    righe.forEach((riga, r) => {
      const car = [...riga], fase = R(0, 6), pend = R(-0.04, 0.04);
      // ogni riga è centrata "a occhio": un po' più a destra o a sinistra
      let xx = -larghezzaRiga(riga) * h / 2 + R(-0.35, 0.35) * h;
      const x0 = xx;
      car.forEach((c, i) => {
        if (c === ' ') { xx += h * R(0.32, 0.64); return; }
        const base = ACCENTI[c] || c, g = GLIFI[base];
        if (!g) { xx += h * 0.5; return; }
        const hh = h * R(0.86, 1.14), w = g[0] * hh * 0.9;
        const yb = yy + h + Math.sin(i * 0.45 + fase) * h * 0.07 + pend * (xx - x0) + R(-0.05, 0.05) * h;
        const sp = specchiate < 1 && 'NSZJ34'.includes(base) && forse(specchio); if (sp) specchiate++;
        lettere.push({ c, g, xx, yb, hh, w, ang: R(-0.12, 0.12), sp, colore });
        xx += w + hh * R(0.2, 0.34);
      });
      yy += h * interlinea * R(0.95, 1.06);
    });
    const x0 = Math.min(...lettere.map((l) => l.xx)), x1 = Math.max(...lettere.map((l) => l.xx + l.w));
    const y0 = Math.min(...lettere.map((l) => l.yb - l.hh)), y1 = Math.max(...lettere.map((l) => l.yb));
    return { lettere, h, box: [x0, y0, x1, y1] };
  }
  // TRACCIA: la mano scrive le lettere già impaginate, spostate di (dx, dy)
  function traccia({ lettere, h }, dx, dy) {
    for (const { c, g, xx: lx, yb: ly, hh, w, ang, sp, colore } of lettere) {
      const xx = lx + dx, yb = ly + dy;
      const T = ([gx, gy]) => ruota([[xx + (sp ? g[0] - gx : gx) * hh * 0.9, yb - hh + gy * hh]], xx + w / 2, yb - hh / 2, ang)[0];
      const opz = { colore, px: clamp(h * 0.1, 7, 12), op: 100, fretta: 0.7, tremito: 0.7, deriva: clamp(h / 300, 0.12, 0.35) };
      for (const tr of g[1]) {
        if (typeof tr === 'string') { const [k, v] = tr.split(':'); const [px0, py0] = T([+v, k === 'punto2' ? 0.4 : 0.94]); mano(ovale(px0, py0, h * 0.035, h * 0.035), { ...opz, deriva: 0.05 }); continue; }
        mano(tr.map(T), opz);
      }
      if (ACCENTI[c]) mano([T([g[0] * 0.25, -0.34]), T([g[0] * 0.6, -0.12])], opz);
    }
  }

  // =================================================================
  // SIMBOLI: pochi (massimo 3) e legati alla frase. Ognuno ha il suo colore "giusto".
  // (x, y) = centro, d = misura indicativa in px
  // =================================================================
  function cuorePunti(x, y, s) { return Array.from({ length: 33 }, (_, i) => { const t = i / 32 * PI * 2; return [x + 16 * Math.sin(t) ** 3 * s / 34, y - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s / 34]; }); }
  const riempi = (forma, colore, o = {}) => scarabocchia(typeof forma === 'function' ? forma : inPoligono(forma), o.box || box(forma), { colore, px: 10, passo: 6, esci: 4, fretta: 1.2, angolo: R(-0.6, 0.6), ...o });
  const SIMBOLI = {
    sole: (x, y, d) => sole(x, y, d * 0.3),
    casa: (x, y, d) => casa(x - d * 0.4, y + d * 0.5, d * 0.8, d * 0.6),
    cuore(x, y, d, col = '#E3141C') { const p = cuorePunti(x, y + d * 0.1, d * 0.8); riempi(p, col, { esci: 3 }); mano(p, { colore: col, px: 9, fretta: 0.7, deriva: 0.15 }); },
    stella(x, y, d, col = '#F6C200') {
      const v = Array.from({ length: 10 }, (_, k) => { const a = -PI / 2 + k * PI / 5, r = d * (k % 2 ? 0.2 : 0.48) * R(0.9, 1.1); return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
      riempi(v, col); mano(poligono(v), { colore: '#F2A600', px: 8, fretta: 0.8, deriva: 0.15 });
    },
    fiore: (x, y, d, col = '#E3141C') => fiore(x, y + d * 0.5, d * 0.75, col),
    arcobaleno(x, y, d) { ['#E3141C', '#F2600C', '#F6C200', '#3FA34D', '#1C8CD0', '#6A2A8E'].forEach((c, i) => { const r = d * 0.55 - i * d * 0.06; mano(arco(x, y + d * 0.25, r, r * 0.9, PI * R(1.02, 1.08), PI * R(1.92, 1.98), 20), { colore: c, px: 11, fretta: 1.2, deriva: 0.4 }); }); },
    palloncino(x, y, d, col = '#E3141C') {
      const cy = y - d * 0.15; riempi(inOvale(x, cy, d * 0.26, d * 0.32), col, { box: [x - d * 0.3, cy - d * 0.35, x + d * 0.3, cy + d * 0.35] });
      mano(ovale(x, cy, d * 0.27, d * 0.33), { colore: col, px: 8, deriva: 0.2 });
      mano(Array.from({ length: 10 }, (_, i) => [x + Math.sin(i * 1.1) * 8, cy + d * 0.33 + i * d * 0.06]), { colore: NERO, px: 6, deriva: 0.2 });
    },
    gelato(x, y, d) {
      const cono = [[x - d * 0.2, y - d * 0.05], [x + d * 0.2, y - d * 0.05], [x + R(-4, 4), y + d * 0.5]];
      riempi(cono, '#E9A23A', { passo: 5 }); mano(poligono(cono), { colore: '#9A4E22', px: 8, deriva: 0.15 });
      for (let k = 0; k < 3; k++) mano(linea(x - d * 0.16 + k * d * 0.12, y - d * 0.02, x - d * 0.04 + k * d * 0.06, y + d * 0.3), { colore: '#9A4E22', px: 6, deriva: 0.1 });
      riempi(inOvale(x, y - d * 0.2, d * 0.24, d * 0.2), '#F48FB1', { box: [x - d * 0.26, y - d * 0.42, x + d * 0.26, y] });
      mano(ovale(x, y - d * 0.2, d * 0.25, d * 0.21), { colore: '#D81B60', px: 8, deriva: 0.2 });
    },
    panettone(x, y, d) {
      const base = [[x - d * 0.34, y - d * 0.05], [x + d * 0.34, y - d * 0.05], [x + d * 0.3, y + d * 0.35], [x - d * 0.3, y + d * 0.35]];
      riempi(base, '#D9B68C', { passo: 5, angolo: 1.5 }); mano(poligono(base), { colore: '#9A4E22', px: 8, deriva: 0.15 });
      const cupola = (xx, yy) => yy < y - d * 0.04 && inOvale(x, y - d * 0.05, d * 0.38, d * 0.36)(xx, yy);
      riempi(cupola, '#C8741E', { box: [x - d * 0.4, y - d * 0.45, x + d * 0.4, y] });
      mano(arco(x, y - d * 0.05, d * 0.38, d * 0.36, PI * 1.02, PI * 1.98, 16), { colore: '#8A4A16', px: 8, deriva: 0.2 });
      for (let k = 0; k < 6; k++) mano(ovale(x + R(-0.25, 0.25) * d, y + R(-0.3, -0.12) * d, 4, 4), { colore: '#5A2A0C', px: 7, deriva: 0 });
    },
    alberello(x, y, d) {
      for (let k = 0; k < 3; k++) { const w = d * (0.45 - k * 0.1), yb = y + d * 0.3 - k * d * 0.22; const t = [[x - w, yb], [x + w, yb + R(-6, 6)], [x + R(-5, 5), yb - d * 0.32]]; riempi(t, '#0E8A5A'); mano(poligono(t), { colore: '#0E6B45', px: 8, deriva: 0.15 }); }
      riempi([[x - 9, y + d * 0.3], [x + 9, y + d * 0.3], [x + 9, y + d * 0.45], [x - 9, y + d * 0.45]], '#9A4E22', { passo: 4 });
      SIMBOLI.stella(x, y - d * 0.42, d * 0.3);
      for (let k = 0; k < 6; k++) mano(ovale(x + R(-0.25, 0.25) * d, y + R(-0.15, 0.25) * d, 5, 5), { colore: scegli(['#E3141C', '#1C8CD0', '#F6C200']), px: 8, deriva: 0 });
    },
    nota(x, y, d, col = '#2335A8') { for (const dx of [-0.18, 0.18]) { riempi(inOvale(x + dx * d - d * 0.08, y + d * 0.28, d * 0.11, d * 0.08), col, { box: [x - d, y, x + d, y + d * 0.5], passo: 4 }); mano([[x + dx * d, y + d * 0.28], [x + dx * d, y - d * 0.3]], { colore: col, px: 8, deriva: 0.1 }); } mano([[x - d * 0.18, y - d * 0.3], [x + d * 0.18, y - d * 0.36]], { colore: col, px: 10, deriva: 0.1 }); },
    sorriso(x, y, d, col = '#F6C200') { riempi(inOvale(x, y, d * 0.4, d * 0.4), col, { box: [x - d * 0.42, y - d * 0.42, x + d * 0.42, y + d * 0.42] }); mano(ovale(x, y, d * 0.42, d * 0.41), { colore: '#F2A600', px: 8, deriva: 0.2 }); for (const sx of [-1, 1]) mano(ovale(x + sx * d * 0.14, y - d * 0.1, 3, 5), { colore: NERO, px: 7, deriva: 0 }); mano(arco(x, y + d * 0.02, d * 0.22, d * 0.18, 0.15 * PI, 0.85 * PI, 8), { colore: NERO, px: 7, deriva: 0.1 }); },
    scintille(x, y, d, col = '#F6C200') { for (let j = 0; j < 3; j++) { const cx = x + R(-0.3, 0.3) * d, cy = y + R(-0.3, 0.3) * d, l = d * R(0.08, 0.16); for (let k = 0; k < 4; k++) { const a = k * PI / 4; mano(linea(cx - Math.cos(a) * l, cy - Math.sin(a) * l, cx + Math.cos(a) * l, cy + Math.sin(a) * l), { colore: col, px: 7, deriva: 0.1 }); } } },
  };
  window.SIMBOLI_DISPONIBILI = [...Object.keys(SIMBOLI), 'braccia'];
  // BRACCIA che abbracciano la frase: partono a punta sopra il testo, scendono lungo i fianchi
  // e le mani si chiudono sotto. Maniche colorate, mani a rastrello.
  function braccia([X0, Y0, X1, Y1], { manica = '#E3141C', pelle = '#F5C58A' } = {}) {
    const cy = (Y0 + Y1) / 2, sp = 34;
    const mani = [];
    for (const lato of [-1, 1]) {
      // ogni braccio è una grande parentesi intorno alla frase
      const Xb = lato < 0 ? X0 : X1
      // parte a punta sopra la frase, scende lungo il fianco e la mano finisce sotto, verso il centro
      const guida = [[Xb - lato * R(0, 40), Y0 - R(115, 135)], [Xb + lato * R(110, 135), Y0 - R(60, 80)], [Xb + lato * R(165, 190), cy + R(-20, 20)], [Xb + lato * R(110, 135), Y1 + R(60, 80)], [Xb - lato * R(20, 60), Y1 + R(100, 120)]];
      let pts = guida;
      for (let k = 0; k < 4; k++) { const q = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1]; q.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]); } q.push(pts[pts.length - 1]); pts = q; }
      pts = ricampiona(pts, 10);
      const n = pts.length;
      const norm = (i) => { const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n - 1, i + 1)], L = Math.hypot(bx - ax, by - ay) || 1; return [-(by - ay) / L, (bx - ax) / L]; };
      const spess = (i) => sp * Math.min(1, i / (n * 0.35)) ** 0.9 * (1.2 - 0.4 * i / n);   // inizio a punta, poi si assottiglia verso il polso
      const A = pts.map(([x, y], i) => { const [nx, ny] = norm(i); return [x + nx * spess(i), y + ny * spess(i)]; });
      const B = pts.map(([x, y], i) => { const [nx, ny] = norm(i); return [x - nx * spess(i), y - ny * spess(i)]; });
      const tubo = [...A, ...B.slice().reverse()];
      scarabocchia(inPoligono(tubo), box(tubo), { colore: manica, px: 9, passo: 6, esci: 0, fretta: 1.4, angolo: R(-0.4, 0.4) });
      // contorno in un solo tratto: giù da un lato, la punta, su dall'altro
      mano([...A.slice().reverse(), ...B], { colore: manica, px: 8, fretta: 1, deriva: 0.25 });
      // polsino a righe
      mano([A[n - 2], B[n - 2]], { colore: '#FFFFFF', px: 7, op: 70, deriva: 0.05 });
      mani.push(() => {
      const ang = Math.atan2(pts[n - 1][1] - pts[n - 4][1], pts[n - 1][0] - pts[n - 4][0]);
      const mx = pts[n - 1][0] + Math.cos(ang) * 38, my = pts[n - 1][1] + Math.sin(ang) * 38;
      const dita = [-0.45, -0.15, 0.15, 0.45].map((d) => ang + d + R(-0.05, 0.05));
      const palmo = (x, y) => inOvale(mx, my, 42, 38)(x, y);
      riempi(palmo, pelle, { box: [mx - 44, my - 40, mx + 44, my + 40], passo: 5, esci: 2 });
      for (const a of dita) { const l = R(44, 58);
        const dito = [[mx + Math.cos(a) * 32 - Math.sin(a) * 9, my + Math.sin(a) * 32 + Math.cos(a) * 9], [mx + Math.cos(a) * (32 + l), my + Math.sin(a) * (32 + l)], [mx + Math.cos(a) * 32 + Math.sin(a) * 9, my + Math.sin(a) * 32 - Math.cos(a) * 9]];
        riempi(dito, pelle, { passo: 4, esci: 1 }); mano(dito, { colore: '#C9813E', px: 7, deriva: 0.06, fretta: 0.6 }); }
      // il pollice, verso l'alto
      const ap = ang - 1.25 * (lato < 0 ? 1 : -1), pol = [[mx + Math.cos(ap) * 30, my + Math.sin(ap) * 30], [mx + Math.cos(ap) * 70, my + Math.sin(ap) * 70]];
      mano(pol, { colore: '#C9813E', px: 9, deriva: 0.05, fretta: 0.6 });
      mano(ovale(mx, my, 43, 39), { colore: '#C9813E', px: 7, deriva: 0.12 });
      });
    }
    // le mani alla fine, così stanno sopra alle maniche
    mani.forEach((m) => m());
  }


  // =================================================================
  // SCENA: foglio bianco, la frase al centro in nero, al massimo 3 simboli intorno.
  //   disegnaScena(seme, { frase: 'RIGA 1\nRIGA 2', simboli: ['sole', 'cuore'] })
  // =================================================================
  window.disegnaScena = (seme = 1, o = {}) => {
    s = seme;
    const W = 1440, H = 900;
    const frase = o.frase ?? 'TI VEDO GIÙ,\nTI HO DISEGNATO\nUN SOLE!';
    const conBraccia = (o.simboli ?? []).includes('braccia');
    const simboli = (o.simboli ?? ['sole']).filter((n) => SIMBOLI[n]).slice(0, conBraccia ? 2 : 3);
    // misura delle lettere: la riga più lunga occupa al massimo ~62% della tela
    const piuLunga = Math.max(...frase.toUpperCase().split('\n').map(larghezzaRiga));
    const h = clamp(W * (conBraccia ? 0.5 : 0.62) / piuLunga, 60, 120);
    const testo = impagina(frase, h, { colore: o.colore ?? NERO });
    const [bx0, by0, bx1, by1] = testo.box;
    const dx = W / 2 - (bx0 + bx1) / 2 + R(-20, 20), dy = H / 2 - (by0 + by1) / 2 + R(-15, 15);
    traccia(testo, dx, dy);
    // posti intorno al testo: in alto a sinistra, in basso a destra, poi sotto al centro
    const X0 = bx0 + dx, Y0 = by0 + dy, X1 = bx1 + dx, Y1 = by1 + dy, d = o.misura ?? clamp(Math.min(X0, H - Y1) * 1.1, 130, 220);
    if (conBraccia) {
      braccia([X0, Y0, X1, Y1], { manica: o.manica ?? scegli(['#E3141C', '#1C8CD0', '#3FA34D', '#6A2A8E']) });
      // gli altri simboli: piccoli, sopra la frase, tra le punte delle braccia
      simboli.forEach((n, i) => SIMBOLI[n]((X0 + X1) / 2 + (simboli.length > 1 ? (i - 0.5) * 160 : 0) + R(-20, 20), Y0 - 85, 85));
      return;
    }
    const posti = simboli.length === 1
      ? [scegli([[X1 + d * 0.4, Y1 + d * 0.55], [X0 - d * 0.15, Y0 - d * 0.45]])]
      : [[X0 - d * 0.3, Y0 - d * 0.5], [X1 + d * 0.4, Y1 + d * 0.55], [(X0 + X1) / 2 + R(-80, 80), Y1 + d * 0.65]];
    simboli.forEach((n, i) => {
      const [x, y] = posti[i];
      SIMBOLI[n](clamp(x + R(-20, 20), d * 0.55, W - d * 0.55), clamp(y + R(-15, 15), d * 0.5, H - d * 0.5), d);
    });
  };
})();
