import type { Catalog } from '../data/catalog';
import type { VisState } from '../data/contract';

export interface VisInputs {
  selected: string | null;
  fade: boolean;
  peel: 0 | 1 | 2 | 3;
  hideBones: boolean;
  /** per-id user overrides (mesh or group id → shown/hidden) */
  overrides: Record<string, 'shown' | 'hidden'>;
  isolate: string | null;
  /** systems hidden from the legend chips */
  hiddenSystems: string[];
}

export interface MeshVis { state: VisState; pickable: boolean }

/** Peel step n hides layers ≤ hiddenUpTo(n): 0 → none, 1 → ≤2, 2 → ≤3, 3 → ≤4 (§6, R6 amended). */
export const peelHiddenUpTo = (peel: number): number => (peel <= 0 ? 0 : peel + 1);

/**
 * Combines defaultState, overrides, peel, hideBones, isolate, legend toggles and fade-others
 * into one state per mesh. Selected meshes are always shown (selection from list may reveal hidden parts).
 * Ghost meshes are pickable only when ghosted by default (Context kidneys: "one tap makes them solid", R3);
 * fade-others ghosts are not pickable (taps go through them).
 */
export function computeVisibility(cat: Catalog, v: VisInputs): Map<string, MeshVis> {
  const out = new Map<string, MeshVis>();
  const peelCut = peelHiddenUpTo(v.peel);
  const isoSet = v.isolate ? new Set(cat.meshesOf(v.isolate)) : null;
  const selSet = v.selected ? new Set(cat.meshesOf(v.selected)) : null;

  // expand overrides on groups to their meshes; mesh-level override wins over group-level
  const ov = new Map<string, 'shown' | 'hidden'>();
  const keys = Object.keys(v.overrides).sort((a, b) => cat.ancestors(a).length - cat.ancestors(b).length);
  for (const k of keys) for (const m of cat.meshesOf(k)) ov.set(m, v.overrides[k]);

  for (const s of cat.meshes) {
    let state: VisState = s.defaultState;
    let defaultGhost = s.defaultState === 'ghost';
    const o = ov.get(s.id);
    if (o) { state = o; defaultGhost = false; }
    if (state !== 'hidden') {
      if (s.layer <= peelCut) state = 'hidden';
      if (v.hideBones && s.layer === 5) state = 'hidden';
      if (v.hiddenSystems.includes(s.system)) state = 'hidden';
      if (isoSet && !isoSet.has(s.id)) state = 'hidden';
    }
    if (selSet?.has(s.id)) { state = 'shown'; defaultGhost = false; }
    else if (v.fade && selSet && state === 'shown') { state = 'ghost'; defaultGhost = false; }
    out.set(s.id, { state, pickable: state === 'shown' || (state === 'ghost' && defaultGhost) });
  }
  return out;
}
