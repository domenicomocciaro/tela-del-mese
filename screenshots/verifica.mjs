// Verifica automatica: screenshot desktop/mobile, pennellate simulate, zoom 2x, resize.
// Uso: node screenshots/verifica.mjs http://localhost:8770   (richiede playwright-core)
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = process.argv[2] || 'http://localhost:8765';
const OUT = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist'] });

// pennellata simulata: punti lungo una curva, pausa reale fra un evento e l'altro
async function pennellata(page, [x0, y0, x1, y1, curv], passi, ms) {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= passi; i++) {
    const t = i / passi;
    await page.mouse.move(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * curv);
    await page.waitForTimeout(ms);
  }
  await page.mouse.up();
}

async function apri(w, h, dpr) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: w < 768 });
  page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
  await page.goto(URL);
  await page.waitForFunction(() => window.__tela?.pronto());
  await page.waitForTimeout(600);
  return page;
}

// ---- desktop 1440×900
let page = await apri(1440, 900, 2);
await page.screenshot({ path: `${OUT}/desktop-vuota.png` });
await pennellata(page, [720, 190, 1320, 230, -60], 300, 12);   // lenta → piena
await pennellata(page, [720, 360, 1360, 400, 50], 22, 12);     // veloce → secca
await pennellata(page, [760, 540, 1300, 500, -30], 110, 12);   // media
await pennellata(page, [930, 140, 1010, 660, 40], 260, 12);    // incrocio: accumulo
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/desktop-pennellate.png` });
// zoom 2x (deviceScaleFactor 2 → ritaglio a piena risoluzione)
await page.screenshot({ path: `${OUT}/zoom-lenta-incrocio.png`, clip: { x: 880, y: 150, width: 300, height: 190 } });
await page.screenshot({ path: `${OUT}/zoom-veloce-secca.png`, clip: { x: 900, y: 330, width: 300, height: 120 } });
await page.screenshot({ path: `${OUT}/zoom-bordo.png`, clip: { x: 1180, y: 470, width: 160, height: 100 } });
// asciugatura: dopo qualche secondo la lucentezza cala
await page.waitForTimeout(7000);
await page.screenshot({ path: `${OUT}/zoom-asciutta.png`, clip: { x: 880, y: 150, width: 300, height: 190 } });
// resize: la pittura deve restare sulla stessa trama
await page.setViewportSize({ width: 1100, height: 900 });
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}/desktop-resize-1100.png` });
await page.close();

// ---- mobile 390×844
page = await apri(390, 844, 3);
await page.screenshot({ path: `${OUT}/mobile-vuota.png` });
await pennellata(page, [60, 200, 330, 240, -30], 160, 12);
await pennellata(page, [50, 330, 340, 300, 20], 18, 12);
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/mobile-pennellate.png` });
await page.close();

await browser.close();
console.log('screenshot salvati in', OUT);
