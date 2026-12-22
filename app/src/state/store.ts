import { batch, computed, signal } from '@preact/signals';
import type { ClipPlane, LayerId, ViewState } from '../data/contract';
import type { PaletteId } from '../config/palette';
import { UndoStack } from './undo';

export type Mode = 'explore' | 'tour' | 'quiz';
export type ThemePref = 'system' | 'dark' | 'light';

const ls = (() => { try { return window.localStorage; } catch { return null; } })();
const load = <T,>(k: string, d: T): T => { try { const v = ls?.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const save = (k: string, v: unknown) => { try { ls?.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

// ---- scene state (undoable part)
export const selected = signal<string | null>(null);
export const hovered = signal<string | null>(null);
export const fade = signal(false);
export const peel = signal<0 | 1 | 2 | 3>(0);
export const hideBones = signal(false);
export const overrides = signal<Record<string, 'shown' | 'hidden'>>({});
export const isolate = signal<string | null>(null);
export const hiddenSystems = signal<string[]>([]);
export const clip = signal<{ plane: ClipPlane; offset: number } | null>(null);
/** layer last tapped on a cut face */
export const insideTap = signal<{ id: string; layer: LayerId; p: [number, number, number] } | null>(null);
export const highlight = signal<string[]>([]); // tour extra outlines / anchors ("id" or "id#anchor")

// ---- app / UI state
export const mode = signal<Mode>('explore');
export const labelsOn = signal<boolean>(load('pe.labels', false));
/** Before dark became the default, 'system' was saved for everyone, chosen or not: only an explicit Light is carried over. */
const oldTheme = load<ThemePref>('pe.theme', 'dark');
export const themePref = signal<ThemePref>(load('pe.themeChoice', oldTheme === 'light' ? 'light' : 'dark'));
export const palette = signal<PaletteId>(load('pe.palette', 'illustration'));
export const textSize = signal<0 | 1 | 2>(load('pe.textSize', 0));
export const announce = signal(''); // aria-live text
export const toast = signal<{ text: string; undo: boolean; id: number } | null>(null);
export const loadProgress = signal(0);
export const ready = signal(false);
export const loadError = signal<string | null>(null);
export const panel = signal<null | 'tours' | 'quiz' | 'settings' | 'about' | 'help'>(null);
export const sheet = signal<'peek' | 'half' | 'full'>('peek');
export const sheetTab = signal<'info' | 'parts'>('info');
export const userInteracted = signal(false);
export const lowQuality = signal(false); // adaptive-quality fallback reached (ghost → opaque grey)

const systemDark = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
const sysDarkSig = signal(systemDark ? systemDark.matches : true);
systemDark?.addEventListener('change', (e) => { sysDarkSig.value = e.matches; });
export const theme = computed<'dark' | 'light'>(() => (themePref.value === 'system' ? (sysDarkSig.value ? 'dark' : 'light') : themePref.value));
export const reducedMotion = signal(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

export function persistSettings() {
  save('pe.labels', labelsOn.value);
  save('pe.themeChoice', themePref.value);
  save('pe.palette', palette.value);
  save('pe.textSize', textSize.value);
}

// ---- undo
interface Snap { fade: boolean; peel: 0 | 1 | 2 | 3; hideBones: boolean; overrides: Record<string, 'shown' | 'hidden'>; isolate: string | null; clip: { plane: ClipPlane; offset: number } | null; hiddenSystems: string[] }
const undoStack = new UndoStack<Snap>(20);
export const canUndo = signal(false);
export const canRedo = signal(false);
const snap = (): Snap => ({ fade: fade.value, peel: peel.value, hideBones: hideBones.value, overrides: overrides.value, isolate: isolate.value, clip: clip.value, hiddenSystems: hiddenSystems.value });
const restore = (s: Snap) => batch(() => { fade.value = s.fade; peel.value = s.peel; hideBones.value = s.hideBones; overrides.value = s.overrides; isolate.value = s.isolate; clip.value = s.clip; hiddenSystems.value = s.hiddenSystems; });
const syncUndo = () => { canUndo.value = undoStack.canUndo; canRedo.value = undoStack.canRedo; };

/** Run a state change as one undoable step. */
export function undoable(fn: () => void) {
  undoStack.push(snap());
  batch(fn);
  syncUndo();
}
export function undo() { const s = undoStack.undo(snap()); if (s) restore(s); syncUndo(); }
export function redo() { const s = undoStack.redo(snap()); if (s) restore(s); syncUndo(); }

let toastId = 0;
export function showToast(text: string, withUndo = false) {
  const id = ++toastId;
  toast.value = { text, undo: withUndo, id };
  setTimeout(() => { if (toast.value?.id === id) toast.value = null; }, 6000);
}

/** Current shareable view state (for the URL hash). */
export function currentViewState(): ViewState {
  const hide = Object.entries(overrides.value).filter(([, v]) => v === 'hidden').map(([k]) => k);
  const show = Object.entries(overrides.value).filter(([, v]) => v === 'shown').map(([k]) => k);
  return { select: selected.value, fade: fade.value, peel: peel.value, hideBones: hideBones.value, clip: clip.value, hide, show };
}

/** Apply a ViewState (tour step / URL hash). Camera is handled by the engine binding. */
export function applyViewState(s: ViewState) {
  batch(() => {
    selected.value = s.select ?? null;
    fade.value = !!s.fade;
    peel.value = s.peel ?? 0;
    hideBones.value = !!s.hideBones;
    clip.value = s.clip ?? null;
    isolate.value = null;
    hiddenSystems.value = [];
    const o: Record<string, 'shown' | 'hidden'> = {};
    for (const id of s.show ?? []) o[id] = 'shown';
    for (const id of s.hide ?? []) o[id] = 'hidden';
    overrides.value = o;
    highlight.value = s.highlight ?? [];
  });
}

export function resetScene() {
  undoable(() => {
    selected.value = null; fade.value = false; peel.value = 0; hideBones.value = false;
    overrides.value = {}; isolate.value = null; clip.value = null; hiddenSystems.value = []; highlight.value = [];
  });
}
