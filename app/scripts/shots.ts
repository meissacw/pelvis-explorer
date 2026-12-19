/** Visual review screenshots against the single-file build (no server): npx tsx scripts/shots.ts [outDir] */
import { chromium, devices, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const out = process.argv[2] ?? 'test-results/shots';
const url = pathToFileURL(resolve(import.meta.dirname, '../dist-single/pelvis-explorer.html')).href;
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ args });
const ready = (p: Page) => p.waitForFunction(() => (window as any).__pelvis?.ready?.(), null, { timeout: 40000 });
const shot = async (p: Page, n: string) => { await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${n}.png` }); };

async function desktop() {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 820 }, colorScheme: 'dark' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(url + '?test'); await ready(p);
  await shot(p, 'd1-open-dark');
  await p.getByRole('combobox').fill('ovary');
  await shot(p, 'd2-search');
  await p.getByRole('option').first().click();
  await p.waitForTimeout(2000);
  await shot(p, 'd3-ovary-faded');
  await p.getByRole('button', { name: 'Labels' }).click();
  await p.keyboard.press('Escape');
  await p.evaluate(() => (window as any).__pelvis.view('front'));
  await shot(p, 'd4-labels');
  await p.getByRole('button', { name: 'Labels' }).click();
  await p.getByRole('button', { name: 'Cut' }).click();
  await p.getByRole('radio', { name: 'Side-side' }).click();
  await shot(p, 'd5-cut');
  await p.getByRole('radio', { name: 'Off' }).click();
  await p.getByRole('button', { name: 'Layers' }).click();
  await shot(p, 'd6-layers');
  await p.getByRole('radio', { name: /Bones, vessels/ }).click();
  await shot(p, 'd7-peel2');
  await p.getByRole('radio', { name: /Everything/ }).click();
  await p.getByRole('button', { name: 'Tours' }).click();
  await shot(p, 'd8-tours');
  await p.locator('.tour-item').nth(1).click();
  await p.getByRole('button', { name: 'Next' }).click();
  await p.waitForTimeout(2500); // camera flight is slow under software rendering
  await shot(p, 'd9-tour-step');
  await p.getByRole('button', { name: 'Exit tour' }).click();
  await p.getByRole('button', { name: 'Quiz' }).click();
  await p.getByRole('button', { name: /Name it/ }).click();
  await shot(p, 'd10-quiz-nameit');
  await ctx.close();
}
async function phone() {
  const ctx = await b.newContext({ ...devices['Pixel 7'], colorScheme: 'dark' });
  const p = await ctx.newPage();
  await p.goto(url); await ready(p).catch(() => {});
  await p.waitForTimeout(1200);
  await shot(p, 'p0-first-run');
  await p.goto(url + '?test'); await ready(p);
  await shot(p, 'p1-open');
  const pt = await p.evaluate(() => (window as any).__pelvis.findTapPoint('bladder'));
  await p.touchscreen.tap(pt.x, pt.y);
  await p.waitForTimeout(500);
  await shot(p, 'p2-tap-half-sheet');
  await p.getByRole('tab', { name: 'Parts' }).click();
  await shot(p, 'p3-parts');
  await p.getByRole('tab', { name: 'Info' }).click();
  for (let i = 0; i < 3 && !/peek/.test((await p.locator('section.sheet').getAttribute('class')) ?? ''); i++) {
    await p.locator('.grab').click(); await p.waitForTimeout(300);
  }
  await shot(p, 'p4-peek');
  await p.getByRole('button', { name: 'Cut' }).click();
  await shot(p, 'p5-cut-popover');
  await p.getByRole('button', { name: 'Cut' }).click();
  await p.getByRole('button', { name: 'Menu' }).click();
  await shot(p, 'p6-menu');
  await ctx.close();
}
await desktop();
await phone();
await b.close();
console.log('shots in', out);
