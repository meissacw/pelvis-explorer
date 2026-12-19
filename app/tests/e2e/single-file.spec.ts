import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { open, relevantErrors, state, tapStructure } from './helpers';

const file = resolve(import.meta.dirname, '../../dist-single/pelvis-explorer.html');

test('single file opens from file:// with no server and no network', async ({ page }, ti) => {
  test.skip(!existsSync(file), 'run npm run build:single first');
  const requests: string[] = [];
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) requests.push(r.url()); });
  const errs = await open(page, pathToFileURL(file).href + '?test');
  expect(relevantErrors(errs)).toEqual([]);
  const info = await page.evaluate(() => (window as any).__pelvis.info());
  expect(info.meshes).toBeGreaterThan(100);
  await tapStructure(page, ti, 'bladder');
  expect((await state(page)).select).toBe('bladder');
  expect(requests).toEqual([]);
});
