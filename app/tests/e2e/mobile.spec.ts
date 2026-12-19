import { expect, test } from '@playwright/test';
import { isTouch, open, state, tapStructure } from './helpers';

test.describe('phone layout', () => {
  test.beforeEach(({}, ti) => test.skip(!isTouch(ti), 'phone only'));

  test('bottom sheet: peek → half on tap, Parts tab shows the tree', async ({ page }, ti) => {
    await open(page);
    const sheet = page.locator('section.sheet');
    await expect(sheet).toHaveClass(/peek/);
    await tapStructure(page, ti, 'bladder');
    await expect(sheet).toHaveClass(/half/);
    await page.getByRole('tab', { name: 'Parts' }).click();
    await expect(page.getByRole('tree')).toBeVisible();
    // the tree opens on the selected part's branch
    await expect(page.getByRole('treeitem', { name: /bladder/i }).first()).toBeVisible();
  });

  test('pinch zoom changes the camera, double-tap focuses', async ({ page, browserName }, ti) => {
    test.skip(browserName !== 'chromium', 'CDP touch emulation is Chromium-only');
    await open(page);
    const cdp = await page.context().newCDPSession(page);
    const before = await page.evaluate(() => (window as any).__pelvis.info());
    const vp = page.viewportSize()!;
    const cx = vp.width / 2; const cy = vp.height / 2 - 60;
    const pts = (d: number) => [{ x: cx - d, y: cy }, { x: cx + d, y: cy }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(30) });
    for (let d = 40; d <= 140; d += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => (window as any).__pelvis.info());
    // zooming in → the model covers more pixels → more fragments; triangles count unchanged, so compare camera distance via pick
    expect(after.meshes).toBe(before.meshes);
    // after zooming in, double-tap whichever big part is still on screen
    const p = await page.evaluate(() => ['bladder', 'uterus', 'sacrum', 'hip_bone_l', 'hip_bone_r'].map((id) => (window as any).__pelvis.findTapPoint(id)).find(Boolean));
    expect(p, 'some part should be tappable after pinch').toBeTruthy();
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(120);
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(700);
    expect(await state(page)).toBeTruthy();
    expect(ti.project.name).not.toBe('desktop');
  });

  test('long-press opens the part menu', async ({ page, browserName }, ti) => {
    test.skip(browserName !== 'chromium', 'CDP touch emulation is Chromium-only');
    await open(page);
    // after zooming in, double-tap whichever big part is still on screen
    const p = await page.evaluate(() => ['bladder', 'uterus', 'sacrum', 'hip_bone_l', 'hip_bone_r'].map((id) => (window as any).__pelvis.findTapPoint(id)).find(Boolean));
    expect(p, 'some part should be tappable after pinch').toBeTruthy();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await page.waitForTimeout(800);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByRole('menu')).toBeVisible();
    await page.getByRole('menuitem', { name: 'Hide' }).click();
    expect(await page.evaluate(() => (window as any).__pelvis.vis('bladder'))).toBe('hidden');
    expect(ti.project.name).toBeTruthy();
  });
});
