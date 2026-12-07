/* =====================================================================
   Tela d'artista — disegno a pastello in WebGL2
   Il disegno vive in un buffer nello spazio dell'immagine della tela renderizzata
   in Blender; ogni passata è registrata rispetto allo schermo dell'artista.

   Effetto PASTELLO (gessetto morbido) su tela:
   - il colore si posa prima sulle creste della trama e lascia chiari i solchi;
   - ripassando sullo stesso punto il colore si accumula e diventa pieno;
   - l'intensità resta costante per tutta la passata e non cala nel tempo
     (il pastello non si scarica e non asciuga);
   - ogni colore, bianco compreso, copre quello che c'è sotto con l'opacità scelta.

   - "Indietro" ricostruisce il disegno senza l'ultima azione;
   - "Pubblica" salva l'opera in assets/opera.json;
   - i visitatori vedono l'opera ridisegnarsi, senza poter disegnare.
   Si disegna solo in MODALITÀ ARTISTA: sito aperto dal proprio Mac
   (Apri-sito.command → localhost). Online, chiunque vede solo l'opera pubblicata.
   ===================================================================== */

// ---------------------------------------------------------------------
// PARAMETRI PRINCIPALI (modificabili)
// ---------------------------------------------------------------------
const CONFIG = {
  colore: '#E3141C',        // colore iniziale: rosso cadmio chiaro, acceso
  dimensionePennello: 40,   // diametro del pastello in px (regolabile nella tavolozza)
  opacita: 100,             // opacità del colore in % (regolabile nella tavolozza)
  copertura: 0.65,          // quanto colore lascia UNA passata (0–1); ripassando si arriva a 1
  grana: 1.0,               // quanto si vede la grana della tela nel pastello (0 = liscio, 1.5 = molto granuloso)
  durataPulizia: 900,       // ms della dissolvenza "Pulisci tela"
  dprMassimo: 2,
  // colori rapidi sotto al selettore (il selettore permette qualunque colore)
  tavolozza: [
    ['Bianco', '#FFFFFF'],
    ['Nero avorio', '#1E1C1A'],
    ['Rosso cadmio', '#E3141C'],
    ['Carminio', '#B0102E'],
    ['Arancio', '#F2600C'],
    ['Giallo cadmio', '#F6C200'],
    ['Verde smeraldo', '#0E8A5A'],
    ['Blu ceruleo', '#1C8CD0'],
    ['Blu oltremare', '#2335A8'],
    ['Viola', '#6A2A8E'],
    ['Terra di Siena', '#9A4E22'],
    ['Grigio caldo', '#8C857C'],
  ],
  durataRiproduzione: 5,    // secondi in cui i visitatori vedono ridipingere l'opera
};

// ---------------------------------------------------------------------
// Modalità: artista (può dipingere) o visitatore (vede l'opera pubblicata)
// ---------------------------------------------------------------------
const parametri = new URLSearchParams(location.search);
// Si dipinge solo dal sito avviato con Apri-sito.command (localhost). Aperto con doppio
// clic su index.html (file://) il browser non permette né la pittura realistica né il salvataggio.
const DA_FILE = location.protocol === 'file:';
const IN_LOCALE = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const ARTISTA = IN_LOCALE && !parametri.has('visitatore');
document.documentElement.classList.add(ARTISTA ? 'modo-artista' : 'modo-visitatore');

// ---------------------------------------------------------------------
// Elementi della pagina
// ---------------------------------------------------------------------
const tela = document.getElementById('pittura');
const sfondo = document.querySelector('.hero__tela');
const suggerimento = document.getElementById('suggerimento');
const pulisci = document.getElementById('pulisci');
const riduciMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.getElementById('cta').addEventListener('click', (e) => e.preventDefault());
if (!ARTISTA) {
  // testo segnaposto per chi guarda l'opera (personalizzabile)
  document.querySelector('.hero__sottotitolo').textContent = 'Un’opera dipinta a mano, pennellata dopo pennellata';
  tela.setAttribute('aria-label', 'Opera dipinta sulla tela');
}
// su schermi touch i suggerimenti parlano di dito, non di mouse
if (ARTISTA && matchMedia('(pointer: coarse)').matches) {
  document.querySelector('.hero__suggerimento small').textContent = 'Tocca «color» per scegliere il colore';
}

const isMobile = () => innerWidth < 768;

// Porzione di tela inquadrata da ciascun render, in mm (dalle camere di crea_tela.py:
// desktop 0,42 m di larghezza; mobile 0,42 × 0,59 m di altezza). Entrambe centrate:
// un'opera dipinta su desktop appare nello stesso punto della tela anche su mobile.
const TELA_MM = {
  desktop: [420, 420 * 2160 / 3840],
  mobile: [420 * 0.59 * 1440 / 2560, 420 * 0.59],
};

// Set di immagini (render + mappe allineate) in base allo schermo
function sceltaAsset() {
  if (isMobile()) {
    return { tipo: 'mobile', foto: 'tela-mobile', normal: 'tela-normal-mobile', height: 'tela-height-mobile', w: 1440, h: 2560, buffer: [1080, 1920], mm: TELA_MM.mobile };
  }
  const grande = innerWidth * Math.min(devicePixelRatio, CONFIG.dprMassimo) > 2100;
  return grande
    ? { tipo: 'desktop', foto: 'tela-desktop', normal: 'tela-normal', height: 'tela-height', w: 3840, h: 2160, buffer: [2560, 1440], mm: TELA_MM.desktop }
    : { tipo: 'desktop', foto: 'tela-desktop-1920', normal: 'tela-normal-2048', height: 'tela-height-2048', w: 3840, h: 2160, buffer: [2048, 1152], mm: TELA_MM.desktop };
}

function caricaImmagine(url) {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => ok(img);
    img.onerror = ko;
    img.src = url;
  });
}
// webp se possibile, altrimenti jpg
const caricaFoto = (nome) => caricaImmagine(`assets/${nome}.webp`).catch(() => caricaImmagine(`assets/${nome}.jpg`));

// ---------------------------------------------------------------------
// Colori: #rrggbb ↔ rgb ↔ hsv, e conversione in lineare per gli shader
// ---------------------------------------------------------------------
function rgbDaHex(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function hexDaRgb([r, g, b]) {
  return '#' + [r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function hexLineare(hex) {
  return rgbDaHex(hex).map((c) => Math.pow(c / 255, 2.2));
}
function hsvDaRgb([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, max ? d / max : 0, max];
}
function rgbDaHsv(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}
// accetta "#abc", "abc", "#aabbcc", "aabbcc"
function normalizzaHex(testo) {
  let t = testo.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(t)) t = t.split('').map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(t) ? '#' + t.toUpperCase() : null;
}

// ---------------------------------------------------------------------
// Geometria "cover": come l'immagine riempie lo schermo (identica al CSS)
// ---------------------------------------------------------------------
const cover = { W: 1, H: 1, Dw: 1, Dh: 1, ox: 0, oy: 0 };
function aggiornaCover(iw, ih) {
  const r = tela.getBoundingClientRect();
  cover.W = r.width; cover.H = r.height;
  const s = Math.max(r.width / iw, r.height / ih);
  cover.Dw = iw * s; cover.Dh = ih * s;           // misura dell'immagine visualizzata (px CSS)
  cover.ox = (cover.Dw - r.width) / 2;            // parte di immagine tagliata a sinistra
  cover.oy = (cover.Dh - r.height) / 2;           // ... e in alto
}
// punto dello schermo (px CSS) → UV immagine (y verso l'alto)
function schermoUV(x, y) {
  return [(x + cover.ox) / cover.Dw, 1 - (y + cover.oy) / cover.Dh];
}
let assetAttivo = null;
// punto dello schermo → mm sulla tela (origine al centro, y in alto)
function schermoMm(x, y) {
  const [u, v] = schermoUV(x, y);
  return [(u - 0.5) * assetAttivo.mm[0], (v - 0.5) * assetAttivo.mm[1]];
}
// px CSS → mm (stessa scala in x e y: l'immagine non è mai deformata)
const pxInMm = (px) => px * assetAttivo.mm[0] / cover.Dw;

// ---------------------------------------------------------------------
// QUADRO DELL'OPERA: le pennellate sono registrate rispetto allo SCHERMO
// dell'artista (in px, origine al centro, y in alto), non rispetto all'immagine.
// Così l'opera occupa la stessa parte di schermo per chiunque la guardi:
// a parità di proporzioni dello schermo è identica a come l'hai dipinta;
// su schermi con proporzioni diverse è ingrandita o rimpicciolita per stare
// tutta dentro (come un quadro appeso), centrata.
// ---------------------------------------------------------------------
let quadro = null;                     // [larghezza, altezza] dello schermo dell'artista
const scalaQuadro = () => (quadro ? Math.min(cover.W / quadro[0], cover.H / quadro[1]) : 1);
// timbro nel quadro → timbro in mm di tela per lo schermo attuale
const _mm = new Float32Array(9);
function inMm(t, i = 0) {
  const s = scalaQuadro();
  const [xm, ym] = schermoMm(cover.W / 2 + t[i] * s, cover.H / 2 - t[i + 1] * s);
  _mm[0] = xm; _mm[1] = ym; _mm[2] = t[i + 2]; _mm[3] = t[i + 3];
  _mm[4] = pxInMm(t[i + 4] * s);
  _mm[5] = t[i + 5]; _mm[6] = t[i + 6]; _mm[7] = t[i + 7];
  _mm[8] = pxInMm(t[i + 8] * s);
  return _mm;
}

// =====================================================================
// SHADER
// =====================================================================
const VS_QUAD = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

// Impronta del pastello (istanziata): ogni istanza è un tocco lungo il percorso.
// I tocchi di UNA passata si sommano nel buffer "tratto": ripassare sullo stesso
// punto aggiunge colore (come strofinare di nuovo il gessetto), mai lo toglie.
const VS_TIMBRO = `#version 300 es
in vec2 aAngolo;          // vertice del quadrato [-1,1]
in vec2 iCentro;          // centro in mm (origine al centro della tela, y in alto)
in vec2 iDir;             // direzione del movimento (non usata dal pastello, resta nel formato)
in vec4 iParam;           // raggio mm, colore depositato dal tocco (0–1), –, –
in float iPercorso;
uniform vec2 uTelaMm;     // porzione di tela inquadrata dall'immagine (mm)
out vec2 vLocale;
out vec2 vMm;             // posizione sulla tela in mm: la grana resta ferma sulla tela
out float vQuanti;
void main(){
  float r = iParam.x;
  vec2 offMm = aAngolo * r * 1.15;
  vec2 mm = iCentro + offMm;
  vec2 uv = mm / uTelaMm + 0.5;
  vLocale = aAngolo * 1.15;
  vMm = mm;
  vQuanti = iParam.y;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

const FS_TIMBRO = `#version 300 es
precision highp float;
in vec2 vLocale;
in vec2 vMm;
in float vQuanti;
uniform float uGrana;
out vec4 frag;
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rumore2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y); }
void main(){
  float d = length(vLocale);             // raggio = 1
  // punta del gessetto: tonda, con il bordo che si sgrana sulla trama
  float g = rumore2(vMm * 2.5) * 0.6 + rumore2(vMm * 7.0) * 0.4;
  float punta = 1.0 - smoothstep(0.72, 1.0, d + (g - 0.5) * 0.35 * uGrana);
  float a = clamp(punta * vQuanti, 0.0, 1.0);
  frag = vec4(a, 0.0, 0.0, a);           // fusione: R = a + R × (1 − a) → si accumula
}`;

// GRANA DEL PASTELLO: data la quantità di colore di una passata (0–1), dice dove
// il colore si posa. Prima sulle creste della trama (height map di Blender), poi,
// con più colore, anche nei solchi. Ogni passata ha una sua polvere (uSeme): così
// ripassando si riempiono granelli nuovi, e un colore sopra un altro resta a grani.
const GLSL_GRANA = `
uniform sampler2D uAltezza;
uniform vec2 uRisoluzione;  // risoluzione del buffer del disegno
uniform float uGrana, uSeme;
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rumore2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y); }
float deposito(float a, vec2 uv){
  float h = texture(uAltezza, uv).r - textureLod(uAltezza, uv, 4.0).r;   // rilievo locale
  float cresta = clamp(0.5 + h * 6.0, 0.0, 1.0);
  vec2 px = uv * uRisoluzione + vec2(uSeme * 37.1, uSeme * 19.7);
  float polvere = rumore2(px * 0.55) * 0.6 + rumore2(px * 1.6) * 0.4;
  float r = mix(0.5, cresta * 0.55 + polvere * 0.45, uGrana);
  float soglia = 1.0 - a * 1.3;
  return smoothstep(soglia - 0.08, soglia + 0.08, r) * step(0.002, a);
}`;

// Fine passata: il tratto (colore + opacità) viene steso a grani sopra il disegno
const FS_STENDI = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTratto;
uniform vec3 uColore;      // colore lineare
uniform float uOpacita;
${GLSL_GRANA}
out vec4 frag;             // disegno: colore premoltiplicato + copertura
void main(){
  float a = deposito(texture(uTratto, vUv).r, vUv) * uOpacita;
  frag = vec4(uColore * a, a);           // fusione "sopra": nuovo + vecchio × (1 − a)
}`;

// Pass "moltiplica": dissolvenza di "Pulisci tela"
const FS_MOLTIPLICA = `#version 300 es
precision mediump float;
uniform vec4 uFattore;
out vec4 frag;
void main(){ frag = uFattore; }`;

// Composizione finale: tela fotografata + pastello
const FS_COMPOSIZIONE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uFoto, uPittura, uTratto;
uniform vec4 uCover;        // scala.xy, offset.zw: schermo → UV immagine
uniform vec3 uColTratto;    // passata in corso: colore lineare
uniform float uOpTratto;    // ... e opacità
${GLSL_GRANA}
out vec4 frag;

void main(){
  vec2 uv = vUv * uCover.xy + uCover.zw;
  vec3 foto = pow(texture(uFoto, uv).rgb, vec3(2.2));

  // disegno già fatto + passata in corso, con la stessa formula di FS_STENDI
  vec4 P = texture(uPittura, uv);
  float aT = uOpTratto > 0.0 ? deposito(texture(uTratto, uv).r, uv) * uOpTratto : 0.0;
  P = vec4(uColTratto * aT, aT) + P * (1.0 - aT);
  float cop = clamp(P.a, 0.0, 1.0);
  if (cop < 0.002) {                     // tela pulita: costo minimo
    frag = vec4(pow(foto, vec3(1.0/2.2)), 1.0);
    return;
  }

  // colore pieno (il pastello è pigmento puro, opaco e senza riflessi) con
  // le ombre della trama e la luce della galleria sotto
  vec3 mediaTela = pow(textureLod(uFoto, vec2(0.5), 20.0).rgb, vec3(2.2));
  vec3 luceTela = foto / max(mediaTela, vec3(0.05));
  vec3 colore = P.rgb / max(P.a, 1e-4);
  vec3 pastello = colore * mix(vec3(1.0), luceTela, 0.8);
  frag = vec4(pow(max(mix(foto, pastello, cop), 0.0), vec3(1.0/2.2)), 1.0);
}`;

// =====================================================================
// AVVIO
// =====================================================================
let motore = null;

let glAttivo = null;   // contesto WebGL in uso (null = Canvas 2D)
async function caricaAsset(asset) {
  return Promise.all([
    caricaFoto(asset.foto),
    caricaImmagine(`assets/${asset.normal}.jpg`),
    caricaImmagine(`assets/${asset.height}.jpg`),
  ]);
}
async function creaMotoreGL(gl, asset) {
  const [foto, normal, height] = await caricaAsset(asset);
  return motoreGL(gl, asset, foto, normal, height);
}

// Se la finestra passa da formato telefono a desktop (o viceversa) serve un altro
// render della tela: si caricano le sue immagini e si ridipinge l'opera.
let cambioAsset = null;
async function aggiornaAsset() {
  const nuovo = sceltaAsset();
  if (!glAttivo || cambioAsset || nuovo.foto === assetAttivo.foto) return false;
  cambioAsset = nuovo;
  try {
    const immagini = await caricaAsset(nuovo);
    while (pennello.attivo) await new Promise((ok) => setTimeout(ok, 200));
    motore.distruggi();
    assetAttivo = nuovo;
    motore = motoreGL(glAttivo, nuovo, ...immagini);
    motore.ricostruisci(storia.trattiVisibili());
  } catch (e) {
    console.warn('Cambio di formato non riuscito:', e);
  }
  cambioAsset = null;
  aggiornaAsset();      // la finestra potrebbe essere cambiata ancora nel frattempo
  return true;
}

(async function avvia() {
  const asset = sceltaAsset();
  assetAttivo = asset;
  // Aperta col doppio clic su index.html (file://): il browser vieta a WebGL di
  // leggere le immagini locali → solo anteprima, e si spiega come dipingere.
  if (DA_FILE) {
    motore = motore2D(asset);
    avviso('Stai guardando il file index.html. Per dipingere e pubblicare apri il sito con «Apri-sito.command».', 0);
    return;
  }
  const gl = tela.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
  if (!gl) { motore = motore2D(asset); await caricaOpera(); return; }
  try {
    motore = await creaMotoreGL(gl, asset);
    glAttivo = gl;
  } catch (e) {
    console.warn('WebGL non utilizzabile, uso Canvas 2D:', e);
    motore = motore2D(asset);
  }
  await caricaOpera();
})();

// ---------------------------------------------------------------------
// Motore WebGL2
// ---------------------------------------------------------------------
function motoreGL(gl, asset, foto, normal, height) {
  const compila = (tipo, src) => {
    const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const programma = (vs, fs) => {
    const p = gl.createProgram();
    gl.attachShader(p, compila(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compila(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n);
    }
    return { p, u, a: (n) => gl.getAttribLocation(p, n) };
  };

  const progTimbro = programma(VS_TIMBRO, FS_TIMBRO);
  const progStendi = programma(VS_QUAD, FS_STENDI);
  const progMolt = programma(VS_QUAD, FS_MOLTIPLICA);
  const progComp = programma(VS_QUAD, FS_COMPOSIZIONE);

  // --- texture della tela (la normal map non serve al pastello, che è opaco e piatto)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const parametriTex = (filtroMin) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtroMin);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const texDaImmagine = (img) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    parametriTex(gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };
  const texFoto = texDaImmagine(foto);
  const texAltezza = texDaImmagine(height);

  // --- buffer del disegno: half-float se possibile, altrimenti 8 bit
  const halfOk = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const [bw, bh] = asset.buffer;
  const nuovaTex = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (halfOk) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, bw, bh, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    parametriTex(gl.LINEAR);
    return t;
  };
  const texPittura = nuovaTex();   // colore premoltiplicato + copertura
  const texTratto = nuovaTex();    // passata in corso (copertura)
  const fboDa = (tex) => {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('buffer del disegno non supportato');
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return f;
  };
  const fboPittura = fboDa(texPittura);
  const fboTratto = fboDa(texTratto);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // --- geometrie
  const vaoQuad = gl.createVertexArray();
  gl.bindVertexArray(vaoQuad);
  const bufQuad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bufQuad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  // tutti i programmi a schermo intero usano l'attributo aPos nella stessa posizione
  for (const prog of [progStendi, progMolt, progComp]) {
    const loc = prog.a('aPos');
    if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); }
  }

  const MAX_TIMBRI = 4096, STRIDE = 9; // centro2, dir2, param4, percorso1
  const datiTimbri = new Float32Array(MAX_TIMBRI * STRIDE);
  const vaoTimbro = gl.createVertexArray();
  gl.bindVertexArray(vaoTimbro);
  gl.bindBuffer(gl.ARRAY_BUFFER, bufQuad);
  const locAng = progTimbro.a('aAngolo');
  gl.enableVertexAttribArray(locAng); gl.vertexAttribPointer(locAng, 2, gl.FLOAT, false, 0, 0);
  const bufIst = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bufIst);
  gl.bufferData(gl.ARRAY_BUFFER, datiTimbri.byteLength, gl.DYNAMIC_DRAW);
  const istanza = (nome, n, off) => {
    const l = progTimbro.a(nome);
    if (l < 0) return;                  // attributo non usato dallo shader
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, n, gl.FLOAT, false, STRIDE * 4, off * 4);
    gl.vertexAttribDivisor(l, 1);
  };
  istanza('iCentro', 2, 0); istanza('iDir', 2, 2); istanza('iParam', 4, 4); istanza('iPercorso', 1, 8);
  gl.bindVertexArray(null);

  // --- stato
  let nTimbri = 0, sporco = true, pulizia = null;
  let tratto = null;                 // { colore: [r,g,b] lineare, opacita }

  function ridimensiona() {
    const dpr = Math.min(devicePixelRatio || 1, CONFIG.dprMassimo);
    aggiornaCover(asset.w, asset.h);
    tela.width = Math.round(cover.W * dpr);
    tela.height = Math.round(cover.H * dpr);
    sporco = true;
  }

  // t = tocco nel quadro: [x, y, dirX, dirY, raggio, colore depositato, –, –, percorso]
  function aggiungiTimbro(t, i = 0) {
    if (nTimbri >= MAX_TIMBRI) scaricaTimbri();
    datiTimbri.set(inMm(t, i), nTimbri * STRIDE);
    nTimbri++;
  }

  // disegna i tocchi in coda nel buffer della passata in corso
  function scaricaTimbri() {
    if (!nTimbri) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboTratto);
    gl.viewport(0, 0, bw, bh);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);   // il colore si accumula
    gl.useProgram(progTimbro.p);
    gl.uniform2f(progTimbro.u.uTelaMm, asset.mm[0], asset.mm[1]);
    gl.uniform1f(progTimbro.u.uGrana, CONFIG.grana);
    gl.bindVertexArray(vaoTimbro);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufIst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, datiTimbri.subarray(0, nTimbri * STRIDE));
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nTimbri);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    nTimbri = 0; sporco = true;
  }

  function iniziaTratto(hex, opacita, seme = 0) {
    fineTratto();
    tratto = { colore: hexLineare(hex), opacita, seme };
  }
  // uniform della grana (comuni a stesura e composizione)
  function uniformGrana(prog, unita) {
    gl.activeTexture(gl.TEXTURE0 + unita); gl.bindTexture(gl.TEXTURE_2D, texAltezza);
    gl.uniform1i(prog.u.uAltezza, unita);
    gl.uniform2f(prog.u.uRisoluzione, bw, bh);
    gl.uniform1f(prog.u.uGrana, CONFIG.grana);
    gl.uniform1f(prog.u.uSeme, tratto ? tratto.seme : 0);
  }

  // stende la passata sul disegno e svuota il buffer del tratto
  function fineTratto() {
    if (!tratto) return;
    scaricaTimbri();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboPittura);
    gl.viewport(0, 0, bw, bh);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(progStendi.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texTratto);
    gl.uniform1i(progStendi.u.uTratto, 0);
    gl.uniform3fv(progStendi.u.uColore, tratto.colore);
    gl.uniform1f(progStendi.u.uOpacita, tratto.opacita);
    uniformGrana(progStendi, 1);
    gl.bindVertexArray(vaoQuad);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboTratto);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    tratto = null; sporco = true;
  }

  function moltiplica(f) {                  // disegno *= f
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboPittura);
    gl.viewport(0, 0, bw, bh);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    gl.useProgram(progMolt.p);
    gl.uniform4f(progMolt.u.uFattore, f, f, f, f);
    gl.bindVertexArray(vaoQuad);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    sporco = true;
  }

  function componi() {
    gl.viewport(0, 0, tela.width, tela.height);
    gl.useProgram(progComp.p);
    const u = progComp.u;
    gl.uniform4f(u.uCover, cover.W / cover.Dw, cover.H / cover.Dh, cover.ox / cover.Dw, 1 - (cover.oy + cover.H) / cover.Dh);
    gl.uniform3fv(u.uColTratto, tratto ? tratto.colore : [0, 0, 0]);
    gl.uniform1f(u.uOpTratto, tratto ? tratto.opacita : 0);
    [[texFoto, 'uFoto'], [texPittura, 'uPittura'], [texTratto, 'uTratto']].forEach(([t, n], i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[n], i);
    });
    uniformGrana(progComp, 3);
    gl.bindVertexArray(vaoQuad);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function svuota() {
    nTimbri = 0; pulizia = null; tratto = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboPittura); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboTratto); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    sporco = true;
  }

  // ciclo: ridisegna solo quando serve (nuovi tocchi, pulizia). Il pastello non
  // asciuga: il colore resta identico nel tempo.
  let tPrec = performance.now();
  let vivo = true;
  function ciclo(t) {
    if (!vivo) return;
    const dt = Math.min((t - tPrec) / 1000, 0.1); tPrec = t;
    scaricaTimbri();
    if (pulizia) {
      const k = Math.min((t - pulizia.t0) / pulizia.durata, 1);
      if (k >= 1) svuota();
      else moltiplica(Math.pow(0.02, dt * 1000 / pulizia.durata)); // dissolvenza esponenziale
    }
    if (sporco) { componi(); sporco = false; }
    requestAnimationFrame(ciclo);
  }

  addEventListener('resize', ridimensiona);
  ridimensiona();
  requestAnimationFrame(ciclo);
  tela.classList.add('is-pronta');
  sfondo.style.visibility = 'hidden';  // lo shader disegna già la tela

  return {
    // libera la GPU quando si passa a un altro formato di tela
    distruggi() {
      vivo = false;
      removeEventListener('resize', ridimensiona);
      [texFoto, texAltezza, texPittura, texTratto].forEach((t) => gl.deleteTexture(t));
      [fboPittura, fboTratto].forEach((f) => gl.deleteFramebuffer(f));
    },
    aggiungiTimbro,
    iniziaTratto,
    fineTratto,
    pulisci() { fineTratto(); pulizia = { t0: performance.now(), durata: riduciMovimento ? 1 : CONFIG.durataPulizia }; },
    // ridisegna da zero un elenco di passate (per "Indietro" e per caricare un'opera)
    ricostruisci(tratti) {
      svuota();
      for (const tr of tratti) {
        iniziaTratto(tr.colore, tr.opacita, tr.timbri[7]);
        for (let i = 0; i < tr.timbri.length; i += STRIDE) aggiungiTimbro(tr.timbri, i);
        fineTratto();
      }
    },
  };
}

// ---------------------------------------------------------------------
// Fallback Canvas 2D (senza WebGL o da file): pittura semplificata
// ---------------------------------------------------------------------
function motore2D(asset) {
  // canvas separato: quello principale può avere già un contesto WebGL e resta
  // comunque la superficie che riceve il puntatore
  const tela2d = document.createElement('canvas');
  tela2d.className = 'hero__pittura is-2d';
  tela2d.setAttribute('aria-hidden', 'true');
  tela.after(tela2d);
  const ctx = tela2d.getContext('2d');
  sfondo.style.visibility = 'visible';
  let dpr = 1;
  // la pittura si conserva in un canvas nello spazio immagine (per il resize)
  const mem = document.createElement('canvas');
  mem.width = asset.buffer[0]; mem.height = asset.buffer[1];
  const m = mem.getContext('2d');
  const disegna = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, tela2d.width, tela2d.height);
    ctx.drawImage(mem, -cover.ox * dpr, -cover.oy * dpr, cover.Dw * dpr, cover.Dh * dpr);
  };
  const ridimensiona = () => {
    dpr = Math.min(devicePixelRatio || 1, CONFIG.dprMassimo);
    aggiornaCover(asset.w, asset.h);
    tela2d.width = Math.round(cover.W * dpr); tela2d.height = Math.round(cover.H * dpr);
    disegna();
  };
  addEventListener('resize', ridimensiona);
  ridimensiona();
  let richiesto = false;
  let corrente = { colore: CONFIG.colore, opacita: 1 };
  return {
    aggiungiTimbro(t, i = 0) {
      const [xm, ym, , , rm, quanti, secco] = inMm(t, i);
      const cx = (xm / asset.mm[0] + 0.5) * mem.width;
      const cy = (0.5 - ym / asset.mm[1]) * mem.height;
      const rr = rm / asset.mm[0] * mem.width;
      const a = Math.min(quanti * corrente.opacita, 1);   // i tocchi si sovrappongono e si sommano
      const [cr, cg, cb] = rgbDaHex(corrente.colore);
      const g = m.createRadialGradient(cx, cy, 0, cx, cy, rr);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`);
      g.addColorStop(0.75, `rgba(${cr},${cg},${cb},${a * 0.9})`);
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      m.fillStyle = g;
      m.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
      if (!richiesto) { richiesto = true; requestAnimationFrame(() => { richiesto = false; disegna(); }); }
    },
    iniziaTratto(hex, opacita) { corrente = { colore: hex, opacita }; },
    fineTratto() {},
    ricostruisci(tratti) {
      m.clearRect(0, 0, mem.width, mem.height);
      for (const tr of tratti) {
        corrente = { colore: tr.colore, opacita: tr.opacita };
        for (let i = 0; i < tr.timbri.length; i += 9) this.aggiungiTimbro(tr.timbri, i);
      }
      disegna();
    },
    pulisci() {
      const t0 = performance.now(), dur = riduciMovimento ? 1 : CONFIG.durataPulizia;
      const passo = (t) => {
        const k = Math.min((t - t0) / dur, 1);
        tela2d.style.opacity = String(1 - k);
        if (k < 1) requestAnimationFrame(passo);
        else { m.clearRect(0, 0, mem.width, mem.height); disegna(); tela2d.style.opacity = '1'; }
      };
      requestAnimationFrame(passo);
    },
  };
}

// =====================================================================
// PENNELLO: input puntatore → timbri interpolati
// =====================================================================
const pennello = {
  attivo: false, id: null,
  x: 0, y: 0,           // posizione levigata
  velocita: 0,          // px/ms levigata
  percorso: 0,          // px percorsi nella pennellata
  residuo: 0,           // distanza avanzata dall'ultimo timbro
  seme: 0,
  t: 0,
};

function nuovoSeme() { return Math.random() * 100; }

// px di movimento oltre i quali un clic diventa una pennellata
const SOGLIA_MOTO = 4;

function inizia(e) {
  if (!ARTISTA || !motore || riproduzione || pennello.attivo || e.button > 0) return;
  const [x, y] = posizione(e);
  pennello.attivo = true; pennello.id = e.pointerId;
  tela.setPointerCapture?.(e.pointerId);
  [pennello.x, pennello.y] = [x, y];
  pennello.x0 = x; pennello.y0 = y; pennello.mosso = false;
  pennello.velocita = 0; pennello.percorso = 0; pennello.residuo = 0;
  pennello.seme = nuovoSeme(); pennello.t = e.timeStamp;
  pennello.dir = [1, 0];
  pennello.pressione = e.pressure;
}

function muovi(e) {
  if (!pennello.attivo || e.pointerId !== pennello.id) return;
  const eventi = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of (eventi.length ? eventi : [e])) {
    const [x, y] = posizione(ev);
    passo(x, y, ev.timeStamp, ev.pressure);
  }
}

// posizione del puntatore in px CSS rispetto alla tela
function posizione(e) {
  const r = tela.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

function passo(xr, yr, t, pressione) {
  // il tratto parte dopo qualche px (un clic fermo lascia solo un tocco di colore)
  if (!pennello.mosso) {
    if (Math.hypot(xr - pennello.x0, yr - pennello.y0) < SOGLIA_MOTO) { pennello.t = t; return; }
    pennello.mosso = true;
    timbro(pennello.x, pennello.y, pressione);
    primaPennellata();
  }
  // leggera stabilizzazione: il pennello "segue" il puntatore (niente tremolii)
  const nx = pennello.x + (xr - pennello.x) * 0.6;
  const ny = pennello.y + (yr - pennello.y) * 0.6;
  const dx = nx - pennello.x, dy = ny - pennello.y;
  const dist = Math.hypot(dx, dy);
  const dt = Math.max(t - pennello.t, 1);
  pennello.t = t;
  pennello.velocita += (dist / dt - pennello.velocita) * 0.2;
  if (dist < 0.01) return;
  const dir = [dx / dist, dy / dist];
  // direzione levigata: le setole girano dolcemente
  pennello.dir = normalizza([pennello.dir[0] * 0.7 + dir[0] * 0.3, pennello.dir[1] * 0.7 + dir[1] * 0.3]);
  const r = raggioCorrente(pressione);
  const spazio = Math.max(r * 0.15, 0.5);       // timbri fitti: nessun puntino staccato
  let fatto = -pennello.residuo;
  while (fatto + spazio <= dist) {
    fatto += spazio;
    const k = fatto / dist;
    pennello.percorso += spazio;
    timbro(pennello.x + dx * k, pennello.y + dy * k, pressione, spazio);
  }
  pennello.residuo = dist - fatto;
  pennello.x = nx; pennello.y = ny;
}

function normalizza(v) { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }

// raggio in px: è quello scelto nella tavolozza (diametro / 2); cambia solo con
// la pressione di una penna (Apple Pencil, tavoletta grafica)
function raggioCorrente(pressione) {
  const base = CONFIG.dimensionePennello / 2;
  const p = pressione && pressione !== 0.5 ? 0.7 + pressione * 0.6 : 1;
  return Math.max(0.5, base * p);
}

// Un tocco di pastello. Il colore che lascia è calcolato in modo che UNA passata
// copra sempre "copertura", qualunque siano dimensione e velocità: intensità costante
// dall'inizio alla fine, e più si ripassa più il colore si fa pieno.
function timbro(x, y, pressione, spazio) {
  const r = raggioCorrente(pressione);
  spazio = spazio ?? Math.max(r * 0.15, 0.5);
  const quanti = 1 - Math.pow(1 - CONFIG.copertura, spazio / (2 * r));
  const secco = 0;
  if (!trattoCorrente) {
    // tela vuota: il quadro dell'opera diventa lo schermo su cui stai dipingendo
    if (!storia.trattiVisibili().length) quadro = [cover.W, cover.H];
    trattoCorrente = { colore: CONFIG.colore, opacita: CONFIG.opacita / 100, timbri: [] };
    motore.iniziaTratto(trattoCorrente.colore, trattoCorrente.opacita, pennello.seme);
  }
  // tutto in unità del quadro (px dello schermo dell'artista); direzione con y verso l'alto
  const s = scalaQuadro();
  const t = [(x - cover.W / 2) / s, (cover.H / 2 - y) / s, pennello.dir[0], -pennello.dir[1], r / s, quanti, secco, pennello.seme, pennello.percorso / s];
  trattoCorrente.timbri.push(...t);
  motore.aggiungiTimbro(t);
}

// pennellata in corso: diventa un'azione della storia quando si stacca il pennello
let trattoCorrente = null;
function chiudiTratto() {
  if (!trattoCorrente) return;
  motore.fineTratto();
  storia.aggiungi({ tipo: 'tratto', colore: trattoCorrente.colore, opacita: trattoCorrente.opacita, timbri: new Float32Array(trattoCorrente.timbri) });
  trattoCorrente = null;
}

function fine(e) {
  if (e.pointerId !== pennello.id) return;
  pennello.attivo = false; pennello.id = null;   // staccando il pennello si ricarica
  chiudiTratto();
  if (!pennello.mosso && e.type === 'pointerup') {
    // clic fermo: lascia un tocco di colore
    const { x, y, pressione } = pennello;
    for (let i = 0; i < 6; i++) timbro(x + i * 0.3, y, pressione, raggioCorrente(pressione) * 0.3);
    chiudiTratto();
    primaPennellata();
  }
}

tela.addEventListener('pointerdown', inizia);
tela.addEventListener('pointermove', muovi);
tela.addEventListener('pointerup', fine);
tela.addEventListener('pointercancel', fine);
tela.addEventListener('contextmenu', (e) => e.preventDefault());

// suggerimento iniziale
let haDipinto = false;
function primaPennellata() {
  if (haDipinto) return;
  haDipinto = true;
  suggerimento.classList.add('is-nascosto');
}
// "Elimina" (cestino) = Pulisci tela: è un'azione della storia, quindi si può annullare
pulisci.addEventListener('click', () => {
  if (!motore || !storia.trattiVisibili().length) return;
  storia.aggiungi({ tipo: 'pulisci', quadro });
  motore.pulisci();
});

// =====================================================================
// STORIA: elenco di azioni (pennellate e pulizie) → "Indietro", "Avanti" e pubblicazione
// =====================================================================
const storia = (() => {
  const azioni = [];
  const annullate = [];   // azioni tolte con "Indietro", che "Avanti" può rimettere
  const btnIndietro = document.getElementById('indietro');
  const btnAvanti = document.getElementById('avanti');
  const visibili = () => {
    let i = azioni.length - 1;
    while (i >= 0 && azioni[i].tipo !== 'pulisci') i--;
    return azioni.slice(i + 1);
  };
  // i pulsanti si disattivano quando non c'è niente da fare
  function aggiorna() {
    btnIndietro.disabled = azioni.length === 0;
    btnAvanti.disabled = annullate.length === 0;
    pulisci.disabled = visibili().length === 0;
  }
  aggiorna();
  const libero = () => motore && !pennello.attivo;
  return {
    // una nuova azione cancella quelle annullate (come in ogni programma di disegno)
    aggiungi(a) { azioni.push(a); annullate.length = 0; aggiorna(); },
    // pennellate ancora visibili: quelle dopo l'ultima "Pulisci tela"
    trattiVisibili: visibili,
    indietro() {
      if (!azioni.length || !libero()) return;
      const tolta = azioni.pop();
      annullate.push(tolta);
      if (tolta.tipo === 'pulisci') quadro = tolta.quadro;   // torna l'opera di prima, col suo quadro
      motore.ricostruisci(visibili());
      aggiorna();
    },
    avanti() {
      if (!annullate.length || !libero()) return;
      azioni.push(annullate.pop());
      motore.ricostruisci(visibili());
      aggiorna();
    },
    sostituisci(tratti) { azioni.length = 0; annullate.length = 0; azioni.push(...tratti); aggiorna(); },
  };
})();
document.getElementById('indietro').addEventListener('click', () => storia.indietro());
document.getElementById('avanti').addEventListener('click', () => storia.avanti());
addEventListener('keydown', (e) => {
  if (!ARTISTA || e.target instanceof HTMLInputElement) return;
  const tasto = e.key.toLowerCase();
  // Cmd+Z (Mac) / Ctrl+Z: indietro · Cmd+Shift+Z / Ctrl+Y: avanti
  if ((e.metaKey || e.ctrlKey) && tasto === 'z') {
    e.preventDefault();
    if (e.shiftKey) storia.avanti(); else storia.indietro();
  } else if (e.ctrlKey && tasto === 'y') {
    e.preventDefault();
    storia.avanti();
  }
  // [ e ] come in Photoshop: pastello più piccolo / più grande
  if (e.key === '[' || e.key === ']') {
    const passo = CONFIG.dimensionePennello < 20 ? 2 : CONFIG.dimensionePennello < 60 ? 5 : 10;
    tavolozza.impostaDimensione(CONFIG.dimensionePennello + (e.key === ']' ? passo : -passo));
  }
});

// ---------------------------------------------------------------------
// Opera pubblicata: formato JSON con le pennellate (Float32 in base64)
// ---------------------------------------------------------------------
const URL_OPERA = 'assets/opera.json';

function inBase64(f32) {
  const b = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function daBase64(str) {
  const s = atob(str);
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return new Float32Array(b.buffer);
}

function operaInJSON() {
  return JSON.stringify({
    formato: 'tela-hero/opera', versione: 4, creata: new Date().toISOString(),
    quadro: quadro || [cover.W, cover.H],     // schermo su cui è stata dipinta (px)
    tratti: storia.trattiVisibili().map((t) => ({ c: t.colore, o: t.opacita, d: inBase64(t.timbri) })),
  });
}

// Opere della versione 1 (pigmenti che si sommavano): la quantità di ogni timbro
// era una piccola dose da accumulare (≈ 0,035 per un tratto pieno); ora è la
// copertura del pennello (0–1). Il vecchio "bianco titanio" diventa bianco puro.
function convertiV1(timbri) {
  for (let i = 5; i < timbri.length; i += 9) timbri[i] = Math.min(1, timbri[i] / 0.035);
  return timbri;
}
const coloreV1 = (hex) => (hex.toUpperCase() === '#F4F1EA' ? '#FFFFFF' : hex);
// Opere delle versioni 1–2: timbri in mm di tela. Si portano in un quadro 16:9
// di 1440 × 810 px, cioè com'erano su uno schermo desktop di quelle proporzioni.
const QUADRO_V2 = [1440, 810];
function convertiV2(timbri) {
  const k = QUADRO_V2[0] / TELA_MM.desktop[0];   // px per mm
  for (let i = 0; i < timbri.length; i += 9) {
    timbri[i] *= k; timbri[i + 1] *= k; timbri[i + 4] *= k; timbri[i + 8] *= k;
  }
  return timbri;
}

// Opere delle versioni 1–3 (pennello): ogni timbro aveva la copertura piena del
// pennello. Col pastello i tocchi si sommano: si converte nel colore che lascia un
// tocco (passo tipico del pennello: 0,15 × raggio), così il disegno resta pieno.
function convertiV3(timbri) {
  for (let i = 5; i < timbri.length; i += 9) {
    timbri[i] = 1 - Math.pow(1 - 0.85 * Math.min(1, timbri[i]), 0.075);
  }
  return timbri;
}

async function caricaOpera() {
  let dati = null;
  try {
    const r = await fetch(URL_OPERA, { cache: 'no-cache' });
    if (r.ok) dati = await r.json();
  } catch (e) { /* nessuna opera pubblicata */ }
  const versione = dati?.versione || 1;
  const v1 = versione < 2;
  const tratti = (dati?.tratti || []).map((t) => {
    let timbri = daBase64(t.d);
    if (v1) timbri = convertiV1(timbri);
    if (versione < 3) timbri = convertiV2(timbri);
    if (versione < 4) timbri = convertiV3(timbri);
    return { tipo: 'tratto', colore: v1 ? coloreV1(t.c) : t.c, opacita: t.o ?? 1, timbri };
  });
  if (!tratti.length) return;
  quadro = versione < 3 ? QUADRO_V2 : dati.quadro;
  storia.sostituisci(tratti);
  if (ARTISTA) {
    // l'artista riparte dall'opera pubblicata e può continuare a lavorarci
    motore.ricostruisci(tratti); primaPennellata();
  } else {
    riproduci(tratti);
  }
}

// I visitatori vedono l'opera ridipingersi, pennellata dopo pennellata
let riproduzione = null;
function riproduci(tratti) {
  const totale = tratti.reduce((n, t) => n + t.timbri.length / 9, 0);
  if (riduciMovimento || !totale) { motore.ricostruisci(tratti); return; }
  const durata = CONFIG.durataRiproduzione * 1000;
  let iTratto = 0, iTimbro = 0, fatti = 0;
  const t0 = performance.now();
  const stato = { annullata: false };
  riproduzione = stato;
  motore.iniziaTratto(tratti[0].colore, tratti[0].opacita, tratti[0].timbri[7]);
  const passoAnim = (t) => {
    if (stato.annullata) return;          // finestra ridimensionata: l'opera è già stata ridipinta
    // curva morbida: parte lenta, accelera, rallenta alla fine
    const k = Math.min((t - t0) / durata, 1);
    const obiettivo = Math.round(totale * (k * k * (3 - 2 * k)));
    while (fatti < obiettivo && iTratto < tratti.length) {
      const tr = tratti[iTratto];
      motore.aggiungiTimbro(tr.timbri, iTimbro * 9);
      iTimbro++; fatti++;
      if (iTimbro * 9 >= tr.timbri.length) {
        motore.fineTratto();
        iTratto++; iTimbro = 0;
        if (iTratto < tratti.length) motore.iniziaTratto(tratti[iTratto].colore, tratti[iTratto].opacita, tratti[iTratto].timbri[7]);
      }
    }
    if (iTratto < tratti.length) requestAnimationFrame(passoAnim);
    else riproduzione = null;
  };
  requestAnimationFrame(passoAnim);
}

// Quando la finestra cambia misura l'opera viene ridipinta nel nuovo schermo
// (stessa parte di schermo, stesse proporzioni), anche mentre dipingi.
let timerRidisegno = null, misuraPrec = '';
addEventListener('resize', () => {
  clearTimeout(timerRidisegno);
  timerRidisegno = setTimeout(function ridipingi() {
    if (!motore) return;
    if (pennello.attivo) { timerRidisegno = setTimeout(ridipingi, 200); return; }
    const misura = `${Math.round(cover.W)}x${Math.round(cover.H)}`;
    if (misura === misuraPrec) return;
    misuraPrec = misura;
    if (riproduzione) { riproduzione.annullata = true; riproduzione = null; }
    motore.ricostruisci(storia.trattiVisibili());
    aggiornaAsset();
  }, 150);
});

// Pubblica: salva l'opera nel sito (server locale) o, se non c'è, la scarica
async function pubblica() {
  const json = operaInJSON();
  try {
    const r = await fetch('api/opera', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json });
    if (!r.ok) throw new Error(r.status);
    avviso('Opera pubblicata: è quella che vedranno i visitatori.');
  } catch (e) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = 'opera.json';
    a.click();
    URL.revokeObjectURL(a.href);
    avviso('Ho scaricato opera.json: mettilo nella cartella web/assets del sito.');
  }
}
document.getElementById('pubblica').addEventListener('click', pubblica);

// piccolo messaggio in basso (durata 0 = resta)
function avviso(testo, durata = 4000) {
  const el = document.createElement('p');
  el.className = 'hero__avviso';
  el.setAttribute('role', 'status');
  el.textContent = testo;
  document.getElementById('hero').appendChild(el);
  if (durata) setTimeout(() => el.remove(), durata);
}

// =====================================================================
// TAVOLOZZA (pannello sotto il menu), come in Photoshop:
// quadrato saturazione/luminosità + barra della tinta + codice esadecimale,
// dimensione del pastello (px) e opacità (%).
// Colori rapidi, cursori e anteprima del pastello sono facoltativi: se rimetti
// nell'HTML gli elementi con quegli id (#tavolozza-colori, #dimensione, #opacita,
// #anteprima-pennello) tornano a funzionare da soli.
// =====================================================================
const tavolozza = (() => {
  const pannello = document.getElementById('tavolozza');
  const apriBtn = document.getElementById('apri-tavolozza');
  const sv = document.getElementById('sv');
  const svCursore = document.getElementById('sv-cursore');
  const tinta = document.getElementById('tinta');
  const tintaCursore = document.getElementById('tinta-cursore');
  const hexInput = document.getElementById('hex');
  const nuovo = document.getElementById('colore-nuovo');
  const griglia = document.getElementById('tavolozza-colori');
  const dimRange = document.getElementById('dimensione');
  const dimNum = document.getElementById('dimensione-px');
  const opRange = document.getElementById('opacita');
  const opNum = document.getElementById('opacita-pct');
  const anteprimaPennello = document.getElementById('anteprima-pennello');

  let [h, s, v] = hsvDaRgb(rgbDaHex(CONFIG.colore));

  // aggiorna tutta l'interfaccia a partire da h, s, v
  function disegna({ daHex = false } = {}) {
    const hex = hexDaRgb(rgbDaHsv(h, s, v));
    CONFIG.colore = hex;
    sv.style.setProperty('--tinta', `hsl(${h}, 100%, 50%)`);
    svCursore.style.left = `${s * 100}%`;
    svCursore.style.top = `${(1 - v) * 100}%`;
    tintaCursore.style.left = `${(h / 360) * 100}%`;
    if (!daHex) hexInput.value = hex;
    nuovo.style.background = hex;
    apriBtn.style.setProperty('--scelto', hex);
    anteprimaPennello?.style.setProperty('--colore', hex);
    griglia?.querySelectorAll('button').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.colore === hex)));
  }

  function impostaHex(hex) {
    const n = normalizzaHex(hex);
    if (!n) return false;
    const [nh, ns, nv] = hsvDaRgb(rgbDaHex(n));
    // per grigi, bianco e nero la tinta non è definita: si tiene quella attuale
    if (ns > 0 && nv > 0) h = nh;
    s = ns; v = nv;
    return true;
  }

  // trascinamento su un'area (quadrato o barra)
  function trascina(el, aggiorna) {
    const muoviSu = (e) => {
      const r = el.getBoundingClientRect();
      aggiorna(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
               Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
      disegna();
    };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      muoviSu(e);
      const mm = (ev) => muoviSu(ev);
      const su = () => { el.removeEventListener('pointermove', mm); el.removeEventListener('pointerup', su); el.removeEventListener('pointercancel', su); };
      el.addEventListener('pointermove', mm);
      el.addEventListener('pointerup', su);
      el.addEventListener('pointercancel', su);
    });
  }
  trascina(sv, (x, y) => { s = x; v = 1 - y; });
  trascina(tinta, (x) => { h = Math.min(359.9, x * 360); });

  // tastiera: frecce sul quadrato e sulla barra (accessibilità)
  sv.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? 0.1 : 0.02;
    if (e.key === 'ArrowLeft') s = Math.max(0, s - d);
    else if (e.key === 'ArrowRight') s = Math.min(1, s + d);
    else if (e.key === 'ArrowUp') v = Math.min(1, v + d);
    else if (e.key === 'ArrowDown') v = Math.max(0, v - d);
    else return;
    e.preventDefault(); disegna();
  });
  tinta.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? 15 : 3;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') h = (h - d + 360) % 360;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') h = (h + d) % 360;
    else return;
    e.preventDefault(); disegna();
  });

  // codice esadecimale: si applica mentre scrivi (se valido) e con Invio
  hexInput.addEventListener('input', () => {
    const ok = impostaHex(hexInput.value);
    hexInput.classList.toggle('is-errato', !ok && hexInput.value.replace('#', '').length >= 6);
    if (ok) disegna({ daHex: true });
  });
  hexInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { hexInput.blur(); } });
  hexInput.addEventListener('blur', () => { hexInput.classList.remove('is-errato'); disegna(); });

  // colori rapidi (solo se c'è il contenitore nell'HTML)
  if (griglia) CONFIG.tavolozza.forEach(([nome, hex]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tavolozza__colore';
    b.dataset.colore = hex.toUpperCase();
    b.style.setProperty('--c', hex);
    b.title = `${nome} ${hex.toUpperCase()}`;
    b.setAttribute('aria-label', nome);
    b.addEventListener('click', () => { impostaHex(hex); disegna(); });
    griglia.appendChild(b);
  });

  // dimensione (px) e opacità (%): campo numerico (e cursore, se presente) sincronizzati
  function impostaDimensione(px) {
    const val = Math.round(Math.min(300, Math.max(1, +px || 1)));
    CONFIG.dimensionePennello = val;
    if (dimRange) dimRange.value = Math.min(val, +dimRange.max);
    if (document.activeElement !== dimNum) dimNum.value = val;
    anteprimaPennello?.style.setProperty('--d', `${Math.min(val, 64)}px`);
  }
  function impostaOpacita(pct) {
    const val = Math.round(Math.min(100, Math.max(1, +pct || 1)));
    CONFIG.opacita = val;
    if (opRange) opRange.value = val;
    if (document.activeElement !== opNum) opNum.value = val;
    anteprimaPennello?.style.setProperty('--o', val / 100);
  }
  dimRange?.addEventListener('input', () => impostaDimensione(dimRange.value));
  dimNum.addEventListener('input', () => { if (dimNum.value !== '') impostaDimensione(dimNum.value); });
  dimNum.addEventListener('blur', () => { dimNum.value = CONFIG.dimensionePennello; });
  opRange?.addEventListener('input', () => impostaOpacita(opRange.value));
  opNum.addEventListener('input', () => { if (opNum.value !== '') impostaOpacita(opNum.value); });
  opNum.addEventListener('blur', () => { opNum.value = CONFIG.opacita; });

  impostaDimensione(CONFIG.dimensionePennello);
  impostaOpacita(CONFIG.opacita);
  disegna();

  // apri/chiudi: il pannello compare e sparisce all'istante (nessuna animazione);
  // il pulsante «color» resta blu scuro finché è aperto (aria-expanded="true")
  const aperta = () => pannello.classList.contains('is-aperta');
  function apri() {
    pannello.classList.add('is-aperta');
    pannello.removeAttribute('inert');
    pannello.setAttribute('aria-hidden', 'false');
    apriBtn.setAttribute('aria-expanded', 'true');
  }
  function chiudi() {
    pannello.classList.remove('is-aperta');
    pannello.setAttribute('inert', '');
    pannello.setAttribute('aria-hidden', 'true');
    apriBtn.setAttribute('aria-expanded', 'false');
  }
  document.getElementById('chiudi-tavolozza').addEventListener('click', chiudi);
  apriBtn.addEventListener('click', () => (aperta() ? chiudi() : apri()));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && aperta()) chiudi(); });
  return { apri, chiudi, impostaDimensione, impostaOpacita, impostaColore: (hex) => { impostaHex(hex); disegna(); } };
})();

// Esposto per i test automatici (simulazione pennellate)
window.__tela = { CONFIG, pronto: () => !!motore, tavolozza, storia, artista: ARTISTA, riproduzioneFinita: () => !riproduzione };
