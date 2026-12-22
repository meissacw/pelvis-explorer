import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { structures, isMock } from 'virtual:pelvis-data';
import * as S from '../state/store';
import { getCatalog, getEngine, hide, hoverPos, isolateToggle, longPressMenu, selectFromList } from '../state/actions';
import { IconClose } from './icons';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, [href], input, select')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, summary, [tabindex="0"]')].filter((x) => !x.hasAttribute('disabled'));
      if (!f.length) return;
      const first = f[0]; const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, []);
  return (
    <div class="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={ref}>
        <header><h2 id="modal-title">{title}</h2><button class="icon-btn" aria-label="Close" onClick={onClose}><IconClose /></button></header>
        <div class="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function SettingsBody() {
  const set = (fn: () => void) => { fn(); S.persistSettings(); };
  return (
    <div class="settings">
      <fieldset><legend>Theme</legend>
        {(['system', 'dark', 'light'] as const).map((t) => (
          <label class="radio"><input type="radio" name="theme" checked={S.themePref.value === t} onChange={() => set(() => { S.themePref.value = t; })} />{t === 'system' ? 'Match my device' : t === 'dark' ? 'Dark' : 'Light'}</label>
        ))}
      </fieldset>
      <fieldset><legend>Colours</legend>
        <label class="radio"><input type="radio" name="pal" checked={S.palette.value === 'illustration'} onChange={() => set(() => { S.palette.value = 'illustration'; })} />Natural (like a medical illustration)</label>
        <label class="radio"><input type="radio" name="pal" checked={S.palette.value === 'cvd'} onChange={() => set(() => { S.palette.value = 'cvd'; })} />Colour-blind safe</label>
        <label class="radio"><input type="radio" name="pal" checked={S.palette.value === 'textbook'} onChange={() => set(() => { S.palette.value = 'textbook'; })} />Textbook colours (red muscle, yellow nerves)</label>
      </fieldset>
      <fieldset><legend>Text size</legend>
        {(['Normal', 'Large', 'Larger'] as const).map((l, i) => (
          <label class="radio"><input type="radio" name="ts" checked={S.textSize.value === i} onChange={() => set(() => { S.textSize.value = i as 0 | 1 | 2; })} />{l}</label>
        ))}
      </fieldset>
      <fieldset><legend>Model</legend>
        <label class="switch"><input type="checkbox" checked={S.labelsOn.value} onChange={() => set(() => { S.labelsOn.value = !S.labelsOn.value; })} /><span>Show name labels</span></label>
        <label class="switch"><input type="checkbox" checked={S.reducedMotion.value} onChange={() => { S.reducedMotion.value = !S.reducedMotion.value; }} /><span>Reduce motion (no camera animation)</span></label>
        <label class="switch"><input type="checkbox" checked={S.lowQuality.value} onChange={() => { S.lowQuality.value = !S.lowQuality.value; }} /><span>Battery saver (plain surfaces, no shadows)</span></label>
      </fieldset>
    </div>
  );
}

export function AboutBody() {
  const cat = getCatalog();
  return (
    <div class="about">
      <p><strong>{cat.ui('app.title')}</strong> is a free learning tool for exploring the anatomy of the female pelvis. {cat.ui('app.tagline')}.</p>
      {isMock && <p class="badge"><strong>Preview build:</strong> the shapes on screen are placeholders, not anatomy. The real model is still being prepared.</p>}
      <h3>How accurate is it?</h3>
      <ul>
        <li><strong>No label</strong> — shape taken from a scan of a real female body (NIH Visible Human Female, Human Reference Atlas).</li>
        <li><strong>{cat.ui('badge.fitted')}</strong> — {cat.ui('badge.why.fitted')}</li>
        <li><strong>{cat.ui('badge.modelled')}</strong> — {cat.ui('badge.why.modelled')}</li>
      </ul>
      <p>{cat.ui('about.hollow')}</p>
      <p>{cat.ui('about.surface')}</p>
      <p class="badge">{cat.ui('about.review')}</p>
      <h3>Sources and licences</h3>
      <ul>
        {(Object.entries(structures.attributions) as [string, { title: string; license: string; url: string; note?: string }][]).map(([k, a]) => (
          <li key={k}><a href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a> — {a.license}{a.note ? `. ${a.note}` : ''}</li>
        ))}
      </ul>
      <p class="muted small">3D model: CC BY-SA 4.0. App code: MIT. Model version {structures.version} · app {__APP_VERSION__}.</p>
    </div>
  );
}

export function HelpBody({ onTour }: { onTour: () => void }) {
  return (
    <div class="help">
      <table>
        <thead><tr><th>To…</th><th>Mouse</th><th>Touch</th><th>Keys</th></tr></thead>
        <tbody>
          <tr><td>Turn the model</td><td>Drag</td><td>1-finger drag</td><td>Arrow keys</td></tr>
          <tr><td>Zoom</td><td>Scroll wheel</td><td>Pinch</td><td>+ / −</td></tr>
          <tr><td>Move sideways</td><td>Right-drag</td><td>2-finger drag</td><td>Shift + arrows</td></tr>
          <tr><td>Name a part</td><td>Click it</td><td>Tap it</td><td>Parts list + Enter</td></tr>
          <tr><td>Go inside a group</td><td>Click again</td><td>Tap again</td><td>—</td></tr>
          <tr><td>Fly to a part</td><td>Double-click</td><td>Double-tap</td><td>F</td></tr>
          <tr><td>Show only / hide</td><td>Card buttons</td><td>Long-press</td><td>I / H</td></tr>
          <tr><td>Clear / undo</td><td>Click empty space</td><td>Tap empty space</td><td>Esc / Ctrl+Z</td></tr>
          <tr><td>Start again</td><td>Reset</td><td>Reset</td><td>R</td></tr>
        </tbody>
      </table>
      <p><button class="btn primary" onClick={onTour}>Show the quick intro again</button></p>
    </div>
  );
}

export function Tooltip() {
  const id = S.hovered.value;
  const p = hoverPos.value;
  if (!id || !p || S.mode.value === 'quiz' || getCatalog().isWithin(id, S.selected.value)) return null;
  return <div class="tooltip" style={{ transform: `translate(${p.x + 14}px, ${p.y + 12}px)` }} aria-hidden="true">{getCatalog().name(id)}</div>;
}

export function LongPressMenu() {
  const m = longPressMenu.value;
  if (!m) return null;
  const cat = getCatalog();
  const close = () => { longPressMenu.value = null; };
  return (
    <div class="lp-menu" role="menu" aria-label={cat.name(m.id)} style={{ left: `${Math.min(m.x, innerWidth - 190)}px`, top: `${Math.min(m.y, innerHeight - 200)}px` }}>
      <div class="lp-title">{cat.name(m.id)}</div>
      <button role="menuitem" onClick={() => { selectFromList(m.id); close(); }}>Fly to it</button>
      <button role="menuitem" onClick={() => { isolateToggle(m.id); close(); }}>Show only this</button>
      <button role="menuitem" onClick={() => { hide(m.id); close(); }}>Hide</button>
      <button role="menuitem" onClick={close}>Cancel</button>
    </div>
  );
}

export function Toast() {
  const t = S.toast.value;
  if (!t) return null;
  return (
    <div class="toast" role="status">
      <span>{t.text}</span>
      {t.undo && <button class="link" onClick={() => { S.undo(); S.toast.value = null; }}>Undo</button>}
    </div>
  );
}

const ONBOARD_KEY = 'pe.onboarded';
export const onboardStep = (() => {
  let v = 0;
  try { v = localStorage.getItem(ONBOARD_KEY) ? -1 : 0; } catch { v = -1; }
  if (location.search.includes('test')) v = -1;
  return v;
})();

export function Onboarding({ step, setStep }: { step: number; setStep: (n: number) => void }) {
  const cat = getCatalog();
  if (step < 0) return null;
  const steps = [cat.ui('hint.drag'), cat.ui('hint.tap'), cat.ui('hint.tours')];
  const done = () => { setStep(-1); try { localStorage.setItem(ONBOARD_KEY, '1'); } catch { /* ignore */ } };
  return (
    <div class={`coach step${step}`} role="dialog" aria-label="Quick intro" aria-live="polite">
      {step === 0 && <div class="hand" aria-hidden="true" />}
      <p>{steps[step]}</p>
      <div class="coach-actions">
        <span class="muted small">{step + 1} / 3</span>
        <button class="btn" onClick={done}>Skip</button>
        <button class="btn primary" onClick={() => (step >= 2 ? done() : setStep(step + 1))}>{step >= 2 ? 'Got it' : 'Next'}</button>
      </div>
    </div>
  );
}

/** Pulsing hint on the uterus after 8 s without input (skipped with reduced motion). */
export function HintDot() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (S.userInteracted.value || S.reducedMotion.value) return;
    const t = setTimeout(() => {
      if (S.userInteracted.value || S.selected.value) return;
      const cat = getCatalog();
      const id = cat.get('uterus') ? 'uterus' : cat.meshes.find((m) => m.system === 'reproductive')?.id;
      const e = getEngine();
      const p = id ? e?.findTapPoint(id) : null;
      if (p) setPos(p);
    }, 8000);
    return () => clearTimeout(t);
  }, [S.userInteracted.value]);
  if (!pos || S.userInteracted.value || S.selected.value) return null;
  return <div class="hint-dot" style={{ left: `${pos.x}px`, top: `${pos.y}px` }} aria-hidden="true" />;
}
