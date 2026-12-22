import { batch, effect, signal } from '@preact/signals';
import * as THREE from 'three';
import type { Catalog } from '../data/catalog';
import type { CameraSpec, ClipPlane, LayerId, ViewState } from '../data/contract';
import { insideOf, LABEL_FIRST, LAYERS } from '../config/insides';
import { ORGANISATIONAL_GROUPS } from '../config/budgets';
import { THEMES } from '../config/palette';
import type { Engine, Preset } from '../engine/engine';
import type { LabelSpec } from '../engine/labels';
import { attachInput } from '../engine/input';
import { computeVisibility } from '../engine/visibility';
import * as S from './store';
import { fromHash, toHash } from './urlHash';

let engine: Engine | null = null;
let cat: Catalog;
export const hoverPos = signal<{ x: number; y: number } | null>(null);
export const longPressMenu = signal<{ id: string; x: number; y: number } | null>(null);
/** Quiz hook: when set, 3D taps are routed here instead of selecting. */
export const tapInterceptor = signal<null | ((meshId: string | null, x?: number, y?: number) => void)>(null);

export const getEngine = () => engine;
export function setCatalog(c: Catalog) { cat = c; }
export const getCatalog = () => cat;

function announceSel(id: string | null) {
  if (!id) { S.announce.value = 'Selection cleared'; return; }
  const s = cat.get(id);
  S.announce.value = `${cat.name(id)} selected, ${s ? cat.systemName(s.system) : ''}`;
}

/** Ids of the chain a tapped mesh drills through: top group → … → mesh (organisational groups skipped). */
export function drillChain(meshId: string): string[] {
  return [...cat.ancestors(meshId).filter((a) => !ORGANISATIONAL_GROUPS.has(a)), meshId];
}

export function nextDrill(meshId: string, current: string | null): string {
  const chain = drillChain(meshId);
  const i = current ? chain.indexOf(current) : -1;
  if (i === -1) return chain[0];
  return chain[Math.min(i + 1, chain.length - 1)];
}

// ---------------------------------------------------------------- selection (R5)
/** Tap in 3D: outline + card, no fade. */
export function selectFrom3D(meshId: string | null) {
  if (!meshId) { clearSelection(); return; }
  const s = cat.get(meshId);
  if (s?.defaultState === 'ghost' && S.overrides.value[meshId] !== 'shown') {
    // Context parts: one tap makes them solid (R3)
    S.undoable(() => { S.overrides.value = { ...S.overrides.value, [meshId]: 'shown' }; });
  }
  const next = nextDrill(meshId, S.selected.value);
  batch(() => { S.selected.value = next; S.fade.value = false; });
  openInfo();
  announceSel(next);
}

/** Choosing from list/search/tour/quiz: outline + fade others + focus. */
export function selectFromList(id: string, opts: { fade?: boolean; focus?: boolean } = {}) {
  batch(() => { S.selected.value = id; S.fade.value = opts.fade ?? true; });
  if (opts.focus ?? true) engine?.focus(id);
  openInfo();
  announceSel(id);
}

export function clearSelection() {
  batch(() => { S.selected.value = null; S.fade.value = false; S.highlight.value = []; });
  announceSel(null);
}

function openInfo() {
  if (S.sheet.value === 'peek') S.sheet.value = 'half';
  S.sheetTab.value = 'info';
}

export function toggleFade() { S.undoable(() => { S.fade.value = !S.fade.value; }); }

export function isolateToggle(id: string) {
  const on = S.isolate.value !== id;
  S.undoable(() => { S.isolate.value = on ? id : null; });
  if (on) { engine?.focus(id); S.showToast(`Showing only: ${cat.name(id)}`, true); }
}

export function hide(id: string) {
  S.undoable(() => {
    S.overrides.value = { ...S.overrides.value, [id]: 'hidden' };
    if (S.selected.value && cat.isWithin(S.selected.value, id)) { S.selected.value = null; S.fade.value = false; }
    if (S.selected.value === id) S.selected.value = null;
  });
  S.showToast(`${cat.name(id)} hidden`, true);
}

export function isVisible(id: string): boolean {
  const vis = currentVis();
  return cat.meshesOf(id).some((m) => vis.get(m)?.state !== 'hidden');
}

export function toggleVisibility(id: string) {
  if (isVisible(id)) hide(id);
  else S.undoable(() => {
    const o = { ...S.overrides.value };
    // clear hidden overrides on the id and its descendants, then force shown
    for (const k of Object.keys(o)) if (k === id || cat.isWithin(k, id)) delete o[k];
    o[id] = 'shown';
    S.overrides.value = o;
    if (S.isolate.value && !cat.isWithin(id, S.isolate.value)) S.isolate.value = null;
    const s = cat.get(id);
    if (s && s.layer === 5) S.hideBones.value = false;
    S.hiddenSystems.value = S.hiddenSystems.value.filter((x) => x !== s?.system);
  });
}

export function toggleSystem(sys: string) {
  S.undoable(() => {
    const h = S.hiddenSystems.value;
    S.hiddenSystems.value = h.includes(sys) ? h.filter((x) => x !== sys) : [...h, sys];
  });
}

export function showAll() {
  S.undoable(() => {
    S.overrides.value = {}; S.isolate.value = null; S.fade.value = false; S.hiddenSystems.value = [];
    S.peel.value = 0; S.hideBones.value = false;
  });
}

export function setPeel(n: 0 | 1 | 2 | 3) { if (n !== S.peel.value) S.undoable(() => { S.peel.value = n; }); }
export function toggleHideBones() { S.undoable(() => { S.hideBones.value = !S.hideBones.value; }); }

export function setClip(plane: ClipPlane | null, offset = 0) {
  S.undoable(() => { S.clip.value = plane ? { plane, offset } : null; });
}
/** Slider drags update without flooding the undo stack. */
export function setClipOffset(offset: number) {
  if (S.clip.value) S.clip.value = { ...S.clip.value, offset };
}

/** Camera side from which each cut is seen. */
export const CUT_VIEW: Record<ClipPlane, Preset> = { coronal: 'front', sagittal: 'side', axial: 'top', axialUp: 'below' };

/** Where each cut starts: through the pelvic organs, not the middle of the model (the kidneys pull that up). */
export const CUT_START: Record<ClipPlane, number> = { coronal: 0, sagittal: 0, axial: -0.25, axialUp: -0.55 };

/** Cut a part through its middle, in the direction that shows it best, and look at the cut. */
export function lookInside(id: string) {
  const parts = cat.meshesOf(id).filter((m) => cat.get(m)?.inside);
  if (!parts.length || !engine) return;
  const planes = parts.map((m) => insideOf(m, cat.get(m)!.system).plane ?? 'sagittal');
  const plane = [...planes].sort((a, b) => planes.filter((x) => x === b).length - planes.filter((x) => x === a).length)[0];
  const offset = engine.cutThrough(parts, plane);
  S.undoable(() => { S.clip.value = { plane, offset }; S.fade.value = false; S.selected.value = id; });
  engine.focus(id, true, CUT_VIEW[plane], true);
  S.announce.value = `${cat.name(id)} cut open`;
}

export function view(p: Preset) { engine?.view(p); }
export function focusSelected() { if (S.selected.value) engine?.focus(S.selected.value); }
export function resetView() { S.resetScene(); engine?.view('front'); }

export function applyCamera(c: CameraSpec | undefined, selectId?: string | null) {
  if (!engine) return;
  if (!c || c === 'front' || c === 'side' || c === 'top' || c === 'below') {
    // preset angle; with a selection, frame the selected part from that angle (tours, shared links)
    if (selectId && cat.get(selectId)) engine.focus(selectId, true, c ?? 'front');
    else engine.view(c ?? 'front');
  }
  else if (c === 'focus') { if (selectId) engine.focus(selectId); }
  else engine.setCamera(c.pos, c.target);
}

export function applyStep(st: ViewState) {
  S.applyViewState(st);
  applyCamera(st.camera, st.select);
  if (st.select) announceSel(st.select);
}

// ---------------------------------------------------------------- visibility plumbing
let visCache: ReturnType<typeof computeVisibility> | null = null;
export function currentVis() {
  if (!visCache) visCache = computeVisibility(cat, {
    selected: S.selected.value, fade: S.fade.value, peel: S.peel.value, hideBones: S.hideBones.value,
    overrides: S.overrides.value, isolate: S.isolate.value, hiddenSystems: S.hiddenSystems.value,
  });
  return visCache;
}
export const visVersion = signal(0);

/** Names of the layers on the cut face: the tapped layer, those of the selected part, and with labels on the main organs. */
function insideLabels(): LabelSpec[] {
  const out: LabelSpec[] = [];
  if (!engine || !S.clip.value) return out;
  const seen = new Set<string>();
  const add = (id: string, layer: LayerId, p: THREE.Vector3, primary: boolean) => {
    const t = cat.insideText(id, layer);
    if (!t || seen.has(t.title)) return;
    seen.add(t.title);
    out.push({ key: `in:${t.title}`, text: t.everydayName, p, owner: [id], primary });
  };
  const tap = S.insideTap.value;
  if (tap) add(tap.id, tap.layer, new THREE.Vector3(...tap.p), true);
  const sel = S.selected.value ? cat.meshesOf(S.selected.value) : [];
  const ids = [...sel, ...(S.labelsOn.value ? LABEL_FIRST : [])].filter((m) => cat.get(m)?.inside);
  for (const id of ids) {
    const at = engine.cutPoints(id);
    for (const l of LAYERS) if (at[l]) add(id, l, at[l]!, false);
    if (out.length >= 14) break;
  }
  return out;
}

/** Label candidates (§5 labels): primary = selected; others = up to 12 core top-level items that are visible. */
function buildLabels(): LabelSpec[] {
  const specs: LabelSpec[] = [];
  if (S.mode.value === 'quiz') return specs; // labels would give the answer away
  const vis = currentVis();
  const visibleId = (id: string) => cat.meshesOf(id).some((m) => vis.get(m)?.state === 'shown');
  const anchorOf = (id: string, name = 'default') => {
    const a = cat.get(id)?.labelAnchors.find((x) => x.name === name);
    return a ? new THREE.Vector3(...a.p) : null;
  };
  const sel = S.selected.value;
  if (sel) {
    const p = anchorOf(sel);
    if (p && !engine?.isCutAway(p)) specs.push({ key: sel, text: cat.name(sel), p, owner: cat.meshesOf(sel), primary: true });
  }
  for (const h of S.highlight.value) {
    const [id, an] = h.split('#');
    const p = anchorOf(id, an ?? 'default');
    if (p && id !== sel) specs.push({ key: h, text: an ? cat.anchorName(id, an) : cat.name(id), p, owner: cat.meshesOf(id), primary: !!an });
  }
  specs.push(...insideLabels());
  if (S.labelsOn.value) {
    const cands = cat.structures.filter((s) => (s.parent === null || ORGANISATIONAL_GROUPS.has(s.parent)) && !ORGANISATIONAL_GROUPS.has(s.id) && s.level === 'core' && s.id !== sel && visibleId(s.id) && !(sel && cat.isWithin(s.id, sel)));
    // organs first, then bones, surface, muscles/ligaments, vessels/nerves; big before small; one label per L/R pair
    const rank: Record<number, number> = { 3: 0, 5: 1, 1: 2, 2: 3, 4: 4 };
    cands.sort((a, b) => rank[a.layer] - rank[b.layer] || b.bounds.radius - a.bounds.radius);
    const seen = new Set<string>();
    const picked = cands.filter((s) => { const k = s.id.replace(/_[lr]$/, ''); if (seen.has(k)) return false; seen.add(k); return true; });
    for (const s of picked.slice(0, 12)) {
      const p = anchorOf(s.id);
      if (p && !engine?.isCutAway(p)) specs.push({ key: s.id, text: cat.name(s.id), p, owner: cat.meshesOf(s.id) });
    }
  }
  return specs;
}

// ---------------------------------------------------------------- binding
export function bindEngine(e: Engine, c: Catalog) {
  engine = e;
  cat = c;

  effect(() => {
    // recompute visibility whenever any input changes
    visCache = computeVisibility(cat, {
      selected: S.selected.value, fade: S.fade.value, peel: S.peel.value, hideBones: S.hideBones.value,
      overrides: S.overrides.value, isolate: S.isolate.value, hiddenSystems: S.hiddenSystems.value,
    });
    e.applyVisibility(visCache);
    visVersion.value = visVersion.peek() + 1;
  });
  effect(() => {
    const sel = S.selected.value;
    const extra = S.highlight.value.filter((h) => !h.includes('#')).flatMap((h) => cat.meshesOf(h));
    e.setSelection([...(sel ? cat.meshesOf(sel) : []), ...extra]);
  });
  effect(() => { e.setHover(S.hovered.value); });
  effect(() => { e.setClip(S.clip.value); S.insideTap.value = null; });
  effect(() => { e.setPalette(S.palette.value); });
  effect(() => { const t = THEMES[S.theme.value]; e.setTheme(t.bg, t.outline); });
  effect(() => { e.setLowQuality(S.lowQuality.value); });
  effect(() => { e.reducedMotion = S.reducedMotion.value; });
  effect(() => {
    void visVersion.value; void S.labelsOn.value; void S.highlight.value; void S.selected.value; void S.mode.value; void S.clip.value; void S.insideTap.value;
    e.labels.set(buildLabels());
    e.invalidate();
  });

  // URL hash ↔ state (explore mode only)
  const initial = fromHash(location.hash);
  if (Object.keys(initial).length) {
    if (initial.select && !cat.get(initial.select)) delete initial.select;
    S.applyViewState(initial);
    applyCamera(initial.camera ?? (initial.select ? 'focus' : 'front'), initial.select);
  }
  let hashTimer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const st = S.currentViewState();
    if (S.mode.value !== 'explore') return;
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      const h = toHash(st);
      if (h !== location.hash && !(h === '' && location.hash === '')) history.replaceState(null, '', h || location.pathname + location.search);
    }, 300);
  });

  // pointer input
  attachInput(e.renderer.domElement, {
    anyInput: () => { S.userInteracted.value = true; longPressMenu.value = null; },
    tap: (x, y) => {
      const id = e.pick(x, y);
      const intercept = tapInterceptor.value;
      if (intercept) { intercept(id, x, y); return; }
      selectFrom3D(id);
      const at = e.pickInside(x, y);
      S.insideTap.value = at && cat.insideText(at.id, at.layer) ? { id: at.id, layer: at.layer, p: at.p.toArray() } : null;
      if (S.insideTap.value) S.announce.value = `${cat.insideText(at!.id, at!.layer)!.everydayName}, inside ${cat.name(at!.id)}`;
    },
    doubleTap: (x, y) => {
      const id = e.pick(x, y);
      if (tapInterceptor.value) return;
      if (id) { const target = S.selected.value && cat.isWithin(id, S.selected.value) ? S.selected.value : id; e.focus(target); }
      else e.view('front');
    },
    longPress: (x, y) => {
      const id = e.pick(x, y);
      if (!id || tapInterceptor.value) return;
      const target = nextDrill(id, S.selected.value);
      selectFrom3D(id);
      longPressMenu.value = { id: target, x, y };
    },
    hover: (x, y, leave) => {
      if (leave) { S.hovered.value = null; hoverPos.value = null; return; }
      const id = e.pick(x, y, false); // hover: centre ray only (cheap)
      S.hovered.value = id;
      hoverPos.value = id ? { x, y } : null;
    },
  });

  // keyboard
  window.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const inTree = !!t?.closest?.('[role="tree"]');
    const k = ev.key;
    if ((ev.ctrlKey || ev.metaKey) && (k === 'z' || k === 'Z')) { ev.preventDefault(); if (ev.shiftKey) S.redo(); else S.undo(); return; }
    if ((ev.ctrlKey || ev.metaKey) && (k === 'y' || k === 'Y')) { ev.preventDefault(); S.redo(); return; }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (k === 'Escape') {
      if (longPressMenu.value) longPressMenu.value = null;
      else if (S.panel.value) S.panel.value = null;
      else clearSelection();
      return;
    }
    if (inTree) return; // tree handles its own arrows/enter
    const sel = S.selected.value;
    switch (k) {
      case 'ArrowLeft': ev.shiftKey ? e.truckBy(-0.08, 0) : e.rotateBy(-0.2, 0); break;
      case 'ArrowRight': ev.shiftKey ? e.truckBy(0.08, 0) : e.rotateBy(0.2, 0); break;
      case 'ArrowUp': ev.shiftKey ? e.truckBy(0, -0.08) : e.rotateBy(0, -0.2); break;
      case 'ArrowDown': ev.shiftKey ? e.truckBy(0, 0.08) : e.rotateBy(0, 0.2); break;
      case '+': case '=': e.dollyBy(0.2); break;
      case '-': case '_': e.dollyBy(-0.25); break;
      case 'f': case 'F': if (sel) e.focus(sel); break;
      case 'i': case 'I': if (sel) isolateToggle(sel); break;
      case 'h': case 'H': if (sel) hide(sel); break;
      case 'r': case 'R': case 'Home': resetView(); break;
      default: return;
    }
    ev.preventDefault();
    S.userInteracted.value = true;
  });
}

/** Test hook (?test in URL): pick/project/stats for Playwright. */
export function installTestHook() {
  const w = window as unknown as Record<string, unknown>;
  w.__pelvis = {
    lookInside,
    insidePoint: (id: string, layer: LayerId) => { const p = engine?.cutPoints(id)[layer]; return p ? engine!.project(p) : null; },
    ready: () => S.ready.value,
    pickAt: (x: number, y: number) => engine?.pick(x, y) ?? null,
    findTapPoint: (id: string) => engine?.findTapPoint(id) ?? null,
    project: (id: string) => {
      const s = cat.get(id);
      if (!s || !engine) return null;
      return engine.project(new THREE.Vector3(...s.labelAnchors[0].p));
    },
    info: () => engine?.stats(),
    state: () => ({ ...S.currentViewState(), isolate: S.isolate.value, mode: S.mode.value, hiddenSystems: S.hiddenSystems.value }),
    vis: (id: string) => currentVis().get(id)?.state ?? null,
    ids: () => cat.structures.map((s) => s.id),
    view: (p: Preset) => engine?.view(p, false),
    isolate: (id: string | null) => { S.isolate.value = id; },
    focus: (id: string) => engine?.focus(id, false),
    select: (id: string) => selectFromList(id, { focus: false }),
  };
}
