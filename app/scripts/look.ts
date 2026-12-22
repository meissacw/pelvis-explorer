/** Quick look at the single-file build on this computer's own GPU: npx tsx scripts/look.ts <outDir> [html] [--phone] */
import { chromium, devices } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const out = process.argv[2];
const file = process.argv[3]?.endsWith('.html') ? process.argv[3] : resolve(import.meta.dirname, '../dist-single/pelvis-explorer.html');
const phone = process.argv.includes('--phone');
const url = pathToFileURL(file).href + '?test';
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const views: [string, string][] = [
  ['front', ''], ['side', '#cam=side'], ['peel', '#peel=2&bones=0'], ['cut', '#clip=sagittal:0&cam=side'],
  ['uterus', '#sel=uterus&fade=1'], ['ovary', '#sel=ovary_l&bones=0&cam=focus'], ['muscle', '#sel=psoas_major_l'], ['below', '#cam=below'], ['bladder', '#sel=bladder&bones=0&cam=focus'], ['levator', '#sel=levator_ani_l&peel=3&cam=focus'],
];
// look at the cut-open parts: --only=womb,bottomup  (runs `lookInside` for names that are part ids)
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const insides: [string, string][] = [
  ['bottomup', '#clip=axialUp:-0.3&cam=below'], ['bottomup2', '#clip=axialUp:-0.1&cam=below'], ['topdown', '#clip=axial:-0.15&cam=top'], ['coronal', '#clip=coronal:0&cam=front'],
  ...['uterus', 'ovary_l', 'kidney_l', 'bladder', 'femur_l', 'sacrum', 'rectum', 'vagina', 'aorta_terminal', 'ilium_l'].map((i): [string, string] => ['in_' + i, '']),
];
await Promise.all((only ? [...views, ...insides].filter(([n]) => only.split(',').includes(n)) : phone ? views.slice(0, 1) : views).map(async ([n, hash]) => {
  const ctx = await b.newContext(phone ? { ...devices['Pixel 7'], colorScheme: 'dark' } : { viewport: { width: 1366, height: 820 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  let left = 2;
  p.on('pageerror', (e) => console.log(n, 'pageerror', e.message));
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && left-- > 0 && console.log(n, m.type(), m.text().slice(0, 400)));
  await p.goto(url + hash);
  await p.waitForFunction(() => (window as any).__pelvis?.ready?.(), null, { timeout: 60000 });
  if (n.startsWith('in_')) await p.evaluate((i) => (window as any).__pelvis.lookInside(i), n.slice(3));
  if (process.argv.includes('--labels')) await p.getByRole('button', { name: 'Labels' }).click();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/${phone ? 'phone' : n}.png` });
}));
await b.close();
