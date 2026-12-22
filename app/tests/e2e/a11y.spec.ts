import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, state } from './helpers';

for (const theme of ['dark', 'light']) test(`no serious/critical axe violations, ${theme} (initial + card open)`, async ({ page }, ti) => {
  test.skip(ti.project.name === 'iphone14', 'axe run on Chromium');
  await page.addInitScript((t) => localStorage.setItem('pe.themeChoice', JSON.stringify(t)), theme);
  await open(page);
  const scan = async () => (await new AxeBuilder({ page }).exclude('canvas').analyze()).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const v1 = await scan();
  expect(v1.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
  await page.evaluate(() => (window as any).__pelvis.select('uterus'));
  await page.waitForTimeout(300);
  const v2 = await scan();
  expect(v2.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
});

test('keyboard only: tree arrows + Enter select a structure', async ({ page }, ti) => {
  test.skip(ti.project.name !== 'desktop', 'desktop keyboard path');
  await open(page);
  await page.keyboard.press('Tab'); // skip link
  await expect(page.getByRole('link', { name: 'Skip to parts list' })).toBeFocused();
  const tree = page.getByRole('tree');
  await tree.getByRole('treeitem').first().focus();
  await page.keyboard.press('ArrowDown'); // Ligaments
  await page.keyboard.press('ArrowDown'); // Muscles
  await page.keyboard.press('ArrowDown'); // Reproductive (expanded)
  await page.keyboard.press('ArrowDown'); // first reproductive item
  await page.keyboard.press('Enter');
  const s = await state(page);
  expect(typeof s.select).toBe('string');
  await expect(page.getByRole('status').last()).toContainText('selected');
});
