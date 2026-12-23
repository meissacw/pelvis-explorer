import { expect, type Page, type TestInfo } from '@playwright/test';

export type Hook = {
  ready(): boolean; pickAt(x: number, y: number): string | null; findTapPoint(id: string): { x: number; y: number } | null;
  info(): { calls: number; triangles: number; sceneTris: number; visibleMeshes: number; meshes: number };
  state(): Record<string, unknown>; vis(id: string): string | null; view(p: string): void; isolate(id: string | null): void; select(id: string): void;
};

export async function open(page: Page, url = '/?test') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => (window as unknown as { __pelvis?: { ready(): boolean } }).__pelvis?.ready(), null, { timeout: 40_000 });
  await page.waitForTimeout(300);
  return errors;
}

export const hook = <T>(page: Page, fn: (h: Hook) => T) => page.evaluate(`(${fn.toString()})(window.__pelvis)`) as Promise<Awaited<T>>;

export const isTouch = (info: TestInfo) => info.project.name !== 'desktop';

/** Tap (touch projects) or click (desktop) at a client point, then wait past the double-tap window. */
export async function tapAt(page: Page, info: TestInfo, x: number, y: number) {
  if (isTouch(info)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await page.waitForTimeout(420);
}

/** Wait until the opening turn or a camera move is over: a tap point looked up before that is out of date. */
export async function still(page: Page) {
  const frames = () => page.evaluate(() => (window as unknown as { __pelvis: { info(): { frames: number } } }).__pelvis.info().frames);
  for (let last = -1, i = 0; i < 80; i++) {
    const now = await frames();
    if (now === last) return;
    last = now;
    await page.waitForTimeout(400);
  }
}

export async function tapStructure(page: Page, info: TestInfo, id: string) {
  await still(page);
  const p = await page.evaluate((i) => (window as unknown as { __pelvis: { findTapPoint(i: string): { x: number; y: number } | null } }).__pelvis.findTapPoint(i), id);
  expect(p, `no tappable point for ${id}`).not.toBeNull();
  await tapAt(page, info, p!.x, p!.y);
  return p!;
}

export const state = (page: Page) => page.evaluate(() => (window as unknown as { __pelvis: { state(): Record<string, unknown> } }).__pelvis.state());
export const vis = (page: Page, id: string) => page.evaluate((i) => (window as unknown as { __pelvis: { vis(i: string): string } }).__pelvis.vis(i), id);
export const relevantErrors = (errs: string[]) => errs.filter((e) => !/GPU stall|GL Driver|WebGL|swiftshader/i.test(e));
