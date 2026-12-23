import { expect, test } from '@playwright/test';
import { isTouch, open, relevantErrors, state, tapAt, tapStructure, vis } from './helpers';

test.describe('core app (hosted build)', () => {
  test('loads the model with no errors and within budgets', async ({ page }) => {
    const errs = await open(page);
    const info = await page.evaluate(() => (window as any).__pelvis.info());
    expect(info.meshes).toBeGreaterThan(100);
    expect(info.calls).toBeLessThanOrEqual(250);
    expect(info.sceneTris).toBeLessThanOrEqual(250_000);
    expect(relevantErrors(errs)).toEqual([]);
    await expect(page.locator('canvas[role="img"]')).toBeVisible();
  });

  test('tap selects the group first, second tap drills into the part (R5: no fade)', async ({ page }, ti) => {
    await open(page);
    await tapStructure(page, ti, 'uterus_body');
    expect((await state(page)).select).toBe('uterus');
    expect((await state(page)).fade).toBe(false);
    // on phones the sheet opens and the view shifts up, so look the part up again (as a user would)
    await tapStructure(page, ti, 'uterus_body');
    expect((await state(page)).select).toBe('uterus_body');
    // tapping empty space clears
    const box = (await page.locator('main canvas').boundingBox())!;
    await tapAt(page, ti, box.x + 6, box.y + box.height * 0.3);
    expect((await state(page)).select).toBeNull();
  });

  test('thin structures are tappable via the 12 px ring', async ({ page }) => {
    await open(page);
    await page.evaluate(() => (window as any).__pelvis.isolate('pudendal_nerve_l'));
    await page.waitForTimeout(200);
    const p = await page.evaluate(() => (window as any).__pelvis.findTapPoint('pudendal_nerve_l'));
    expect(p).not.toBeNull();
    const near = await page.evaluate(({ x, y }) => [9, -9].map((d) => (window as any).__pelvis.pickAt(x + d, y)), p);
    expect(near).toContain('pudendal_nerve_l');
    const far = await page.evaluate(({ x, y }) => (window as any).__pelvis.pickAt(x + 60, y + 60), p);
    expect(far).toBeNull();
  });

  test('search selects, fades others and opens the info card', async ({ page }, ti) => {
    await open(page);
    await page.getByRole('combobox', { name: 'Search a part' }).fill('womb');
    await page.getByRole('option').first().click();
    const s = await state(page);
    expect(s.select).toBe('uterus');
    expect(s.fade).toBe(true);
    expect(await vis(page, 'bladder')).toBe('ghost');
    await expect(page.getByRole('heading', { level: 2, name: /womb/i }).first()).toBeVisible();
    // R5: a 3D tap then shows no fade
    await tapStructure(page, ti, 'uterus_body');
    expect((await state(page)).fade).toBe(false);
  });

  test('peel steps and Hide bones', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Layers' }).click();
    await page.getByRole('radio', { name: /Without muscles/ }).click();
    expect(await vis(page, 'obturator_internus_l')).toBe('hidden');
    expect(await vis(page, 'bladder')).toBe('shown');
    await page.getByRole('radio', { name: /Bones only/ }).click();
    expect(await vis(page, 'bladder')).toBe('hidden');
    expect(await vis(page, 'sacrum')).toBe('shown');
    await page.getByRole('checkbox', { name: 'Hide bones' }).check();
    expect(await vis(page, 'sacrum')).toBe('hidden');
  });

  test('cut plane on, picking ignores the removed half', async ({ page }, ti) => {
    await open(page);
    await page.getByRole('button', { name: 'Cut' }).click();
    await page.getByRole('radio', { name: 'Side-side' }).click();
    expect((await state(page)).clip).toEqual({ plane: 'sagittal', offset: 0 });
    await page.waitForTimeout(700);
    // the left ovary sits in the removed (+X) half → must not be pickable
    const p = await page.evaluate(() => (window as any).__pelvis.findTapPoint('ovary_l'));
    expect(p).toBeNull();
    expect(ti.project.name).toBeTruthy();
  });

  test('bottom-up cut removes the lower part', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Cut' }).click();
    await page.getByRole('radio', { name: 'Bottom-up' }).click();
    expect((await state(page)).clip).toEqual({ plane: 'axialUp', offset: -0.55 });
    await page.waitForTimeout(700);
    // the labia lie below the cut, the hip muscle runs above it
    const tap = (id: string) => page.evaluate((i) => (window as any).__pelvis.findTapPoint(i), id);
    expect(await tap('labium_majus_l')).toBeNull();
    await page.evaluate(() => (window as any).__pelvis.view('front'));
    await page.waitForTimeout(300);
    expect(await tap('psoas_major_l')).not.toBeNull();
  });

  test('Look inside cuts the part open and names its layers', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); // no camera glide
    await open(page);
    await page.evaluate(() => (window as any).__pelvis.select('uterus'));
    await page.getByRole('button', { name: 'Look inside' }).click();
    expect((await state(page)).clip).toMatchObject({ plane: 'sagittal' });
    await expect(page.locator('.label', { hasText: /Space inside the womb|Canal of the cervix/ }).filter({ visible: true }).first()).toBeVisible() /* small screens have no room for all labels */;
    await expect(page.locator('.label', { hasText: 'Womb lining' })).toBeVisible();
    await expect(page.locator('.inside')).toContainText('Muscle wall of the womb');
    await page.getByRole('button', { name: 'Close the cut' }).click();
    expect((await state(page)).clip).toBeNull();
    await expect(page.locator('.label', { hasText: /Womb lining|Canal of the cervix/ })).toHaveCount(0);
  });

  test('tapping a cut face names the layer under the finger', async ({ page }, ti) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); // no camera glide
    await open(page);
    await page.evaluate(() => (window as any).__pelvis.lookInside('femur_l'));
    await expect(async () => { // a slow renderer may still be laying out the view: read the position again
      const p = await page.evaluate(() => (window as any).__pelvis.insidePoint('femur_l', 'core'));
      await tapAt(page, ti, p.x, p.y);
      await expect(page.locator('.label.primary', { hasText: 'Spongy bone' })).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 40_000 });
  });

  test('the model stays visible with panels closed and on a sideways phone', async ({ page }, ti) => {
    test.skip(ti.project.name !== 'desktop', 'sets its own window sizes');
    const width = () => page.locator('main canvas').evaluate((c) => c.clientWidth);
    await open(page);
    await page.getByRole('button', { name: 'Hide parts list' }).click();
    await expect.poll(width).toBe(1366 - 340);
    await page.getByRole('button', { name: 'Hide this panel' }).click();
    await expect.poll(width).toBe(1366);
    await page.setViewportSize({ width: 915, height: 412 });
    await page.reload();
    await expect.poll(width).toBe(915);
  });

  test('nothing is redrawn while the picture stands still', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.evaluate(() => (window as any).__pelvis.lookInside('uterus')); // a view with labels
    const frames = () => page.evaluate(() => (window as any).__pelvis.info().frames);
    await expect.poll(async () => { const a = await frames(); await page.waitForTimeout(1200); return (await frames()) - a; }, { timeout: 40_000 }).toBe(0);
  });

  test('slow frames never remove detail from the picture at rest', async ({ page }, ti) => {
    test.skip(ti.project.name !== 'desktop', 'mouse drags');
    await page.setViewportSize({ width: 960, height: 420 }); // quick to draw …
    await page.addInitScript(() => { // … but capped at about 25 frames a second, like a browser saving energy
      const raf = window.requestAnimationFrame.bind(window);
      let last = 0;
      window.requestAnimationFrame = (f) => raf(function wait(t) { if (t !== last && t - last < 40) raf(wait); else { last = t; f(t); } });
    });
    await open(page, '/?test&adaptive');
    const info = () => page.evaluate(() => (window as any).__pelvis.info());
    const full = (await info()).pixelRatio;
    let slowed = false;
    for (let i = 0; i < 20 && !slowed; i++) {
      await page.mouse.move(480, 240);
      await page.mouse.down();
      await page.mouse.move(520 - (i % 2) * 80, 240, { steps: 12 });
      await page.waitForTimeout(400);
      await page.mouse.up();
      slowed = (await info()).tier === 2; // the last step
    }
    expect(slowed).toBe(true); // otherwise this test proves nothing
    await expect.poll(async () => (await info()).pixelRatio).toBe(full);
    expect((await info()).detail).toBe(true);
  });

  test('hide from the card can be undone from the toast', async ({ page }, ti) => {
    await open(page);
    await tapStructure(page, ti, 'bladder');
    if (isTouch(ti)) await page.getByRole('tab', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    expect(await vis(page, 'bladder')).toBe('hidden');
    await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
    expect(await vis(page, 'bladder')).toBe('shown');
  });

  test('kidneys are solid at the start and can be tapped', async ({ page }, ti) => {
    await open(page);
    for (const id of ['kidney_l', 'kidney_r']) expect(await vis(page, id)).toBe('shown');
    await tapStructure(page, ti, 'kidney_l');
    expect((await state(page)).select).toBe('kidney_l');
  });

  test('dark by default, even on a light device; a chosen Light is kept', async ({ page }) => {
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    await page.emulateMedia({ colorScheme: 'light' });
    await open(page);
    expect(await theme()).toBe('dark');
    // settings saved by the previous version
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pe.theme', '"system"'); });
    await page.reload();
    await expect.poll(theme).toBe('dark');
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pe.theme', '"light"'); });
    await page.reload();
    await expect.poll(theme).toBe('light');
  });

  test('URL hash restores a shared view', async ({ page }) => {
    await open(page, '/?test#sel=bladder&fade=1&peel=1');
    const s = await state(page);
    expect(s.select).toBe('bladder');
    expect(s.peel).toBe(1);
    expect(await vis(page, 'rectum')).toBe('ghost');
  });

  test('a tour runs end to end', async ({ page }) => {
    await open(page);
    if (await page.getByRole('button', { name: 'Tours' }).isVisible()) await page.getByRole('button', { name: 'Tours' }).click();
    else { await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('menuitem', { name: 'Tours' }).click(); }
    const items = page.locator('.tour-item');
    expect(await items.count()).toBeGreaterThanOrEqual(1);
    await items.first().click();
    expect((await state(page)).mode).toBe('tour');
    for (let i = 0; i < 20; i++) {
      const next = page.getByRole('button', { name: 'Next' });
      if (await next.isVisible()) { await next.click(); await page.waitForTimeout(80); continue; }
      break;
    }
    await page.getByRole('button', { name: 'Finish' }).click();
    expect((await state(page)).mode).toBe('explore');
  });

  test('quiz "Name it" round completes with a score', async ({ page }) => {
    await open(page, '/?test&seed=5');
    await page.evaluate(() => (window as any).__pelvis);
    if (await page.getByRole('button', { name: 'Quiz' }).isVisible()) await page.getByRole('button', { name: 'Quiz' }).click();
    else { await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('menuitem', { name: 'Quiz' }).click(); }
    await page.getByRole('button', { name: /Name it/ }).click();
    for (let i = 0; i < 10; i++) {
      const target = await page.evaluate(() => (window as any).__pelvisQuiz().round[(window as any).__pelvisQuiz().i]);
      expect((await state(page)).select).toBe(target);
      await page.locator('.choice').first().click();
      await page.getByRole('button', { name: /Next|See score/ }).click();
    }
    await expect(page.getByText(/You scored \d+ out of 10/)).toBeVisible();
  });

  test('quiz "Find it": tapping the right part scores', async ({ page }, ti) => {
    await open(page, '/?test&seed=9');
    if (await page.getByRole('button', { name: 'Quiz' }).isVisible()) await page.getByRole('button', { name: 'Quiz' }).click();
    else { await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('menuitem', { name: 'Quiz' }).click(); }
    await page.getByRole('button', { name: /Find it/ }).click();
    let scored = 0;
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(900); // camera settles after each question (software rendering is slow)
      const q = await page.evaluate(() => (window as any).__pelvisQuiz());
      const target = q.round[q.i];
      const p = await page.evaluate((t) => (window as any).__pelvis.findTapPoint(t), target);
      if (p) { await tapAt(page, ti, p.x, p.y); scored++; }
      else { await page.getByRole('button', { name: "I don't know" }).click(); await page.getByRole('button', { name: "I don't know" }).click(); }
      await page.getByRole('button', { name: 'Next' }).click();
    }
    const q = await page.evaluate(() => (window as any).__pelvisQuiz());
    expect(q.score).toBe(scored);
    expect(scored).toBeGreaterThan(0);
  });

  test('keyboard: R resets the view, Esc clears selection', async ({ page }, ti) => {
    test.skip(isTouch(ti), 'keyboard path is desktop-only');
    await open(page);
    await tapStructure(page, ti, 'bladder');
    await page.keyboard.press('Escape');
    expect((await state(page)).select).toBeNull();
    await page.getByRole('button', { name: 'Layers' }).click();
    await page.getByRole('radio', { name: /Bones only/ }).click();
    await page.locator('canvas').focus();
    await page.keyboard.press('r');
    expect((await state(page)).peel).toBe(0);
  });
});
