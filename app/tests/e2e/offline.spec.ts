import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('PWA works offline after the first visit', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'service-worker offline emulation checked in Chromium');
  await open(page, '/?test');
  await page.waitForFunction(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; }, null, { timeout: 30_000 });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30_000 }).catch(async () => { await page.reload(); });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => (window as any).__pelvis?.ready(), null, { timeout: 30_000 });
  const info = await page.evaluate(() => (window as any).__pelvis.info());
  expect(info.meshes).toBeGreaterThan(100);
  await context.setOffline(false);
});

test('manifest is installable-shaped', async ({ request }) => {
  const r = await request.get('/manifest.webmanifest');
  expect(r.ok()).toBe(true);
  const m = await r.json();
  expect(m.display).toBe('standalone');
  expect(m.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
});
