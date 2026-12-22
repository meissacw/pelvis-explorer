// node prototypes/realism/shot.mjs <outDir> : screenshots for review
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
const out = process.argv[2], d = import.meta.dirname;
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1500, height: 860 } });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300)));
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(pathToFileURL(`${d}/realism-sample.html`).href);
await p.waitForSelector('body[data-ready]', { timeout: 90000 }); await p.waitForTimeout(1500);
const shot = (n) => p.screenshot({ path: `${out}/${n}.png` });
await shot('home');
const cam = async (n, ...c) => { await p.evaluate((c) => window.__sample.cam(...c), c); await p.waitForTimeout(400); await shot(n); };
if (!process.argv.includes('--quick')) {
  await cam('side', -62, 14, 36); await cam('close', -4, 10, 38);
  await p.click('[data-m=dissection]'); await cam('single', -14, 9, 62);
  await p.click('[data-m=both]'); await p.setViewportSize({ width: 390, height: 780 }); await p.click('#reset'); await p.waitForTimeout(800); await shot('phone');
}
console.log('ms per frame', await p.evaluate(() => { const gl = document.getElementById('c').getContext('webgl2'), px = new Uint8Array(4), t = performance.now(); for (let i = 0; i < 30; i++) { window.__sample.cam(-14 + i, 11, 92); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return ((performance.now() - t) / 30).toFixed(1); }));
console.log(JSON.stringify(await p.evaluate(() => window.__sample.info())));
await b.close();
