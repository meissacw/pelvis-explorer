import { expect, test } from '@playwright/test';
import { open } from './helpers';

// Screenshot baselines (SwiftShader, desktop only). Update with: npx playwright test visual --update-snapshots
test.describe('visual baselines', () => {
  test.beforeEach(({}, ti) => test.skip(ti.project.name !== 'desktop', 'baselines on desktop Chromium'));
  for (const theme of ['dark', 'light'] as const) {
    test(`front view, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      if (theme === 'light') await page.addInitScript(() => localStorage.setItem('pe.themeChoice', '"light"')); // dark is the default
      await open(page);
      await expect(page).toHaveScreenshot(`front-${theme}.png`);
    });
  }
  for (const v of ['side', 'below'] as const) {
    test(`${v} view`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await open(page);
      await page.evaluate((p) => (window as any).__pelvis.view(p), v);
      await page.waitForTimeout(300);
      await expect(page.locator('main canvas')).toHaveScreenshot(`${v}.png`);
    });
  }
  test('fade others + cut', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await open(page, '/?test#sel=uterus&fade=1');
    await page.waitForTimeout(300);
    await expect(page.locator('main canvas')).toHaveScreenshot('fade-uterus.png');
    await page.goto('about:blank'); // a hash-only change would not reload the app
    await open(page, '/?test#clip=sagittal:0&cam=side');
    await page.waitForTimeout(300);
    await expect(page.locator('main canvas')).toHaveScreenshot('cut-sagittal.png', { maxDiffPixelRatio: 0.004 });
    await page.goto('about:blank');
    await open(page, '/?test#clip=axialUp:-0.55&cam=below');
    await page.waitForTimeout(300);
    await expect(page.locator('main canvas')).toHaveScreenshot('cut-bottom-up.png', { maxDiffPixelRatio: 0.004 });
  });
});
