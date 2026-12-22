import { useEffect, useRef, useState } from 'preact/hooks';
import type { ClipPlane } from '../data/contract';
import { PALETTES } from '../config/palette';
import * as S from '../state/store';
import { CUT_START, CUT_VIEW, getCatalog, resetView, setClip, setClipOffset, setPeel, toggleFade, toggleHideBones, toggleSystem, view } from '../state/actions';
import type { Preset } from '../engine/engine';
import { IconCut, IconLayers, IconRedo, IconReset, IconTag, IconUndo, IconXray, IconCube } from './icons';

const PRESETS: { id: Preset; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'top', label: 'Top' },
  { id: 'below', label: 'From below' },
];
export const PEEL_LABELS = ['Everything', 'Without muscles & ligaments', 'Bones, vessels & nerves', 'Bones only'];
const PLANES: { id: ClipPlane; label: string }[] = [
  { id: 'coronal', label: 'Front-back' },
  { id: 'sagittal', label: 'Side-side' },
  { id: 'axial', label: 'Top-down' },
  { id: 'axialUp', label: 'Bottom-up' },
];

type Pop = null | 'views' | 'cut' | 'layers';

export function PeelControl() {
  const p = S.peel.value;
  return (
    <div class="peel">
      <div class="seg" role="radiogroup" aria-label="Peel away layers">
        {PEEL_LABELS.map((l, i) => (
          <button role="radio" aria-checked={p === i} class={p === i ? 'on' : ''} onClick={() => setPeel(i as 0 | 1 | 2 | 3)} title={l}>
            <span class="step-n">{i + 1}</span><span class="step-l">{l}</span>
          </button>
        ))}
      </div>
      <label class="switch">
        <input type="checkbox" checked={S.hideBones.value} onChange={toggleHideBones} />
        <span>Hide bones</span>
      </label>
    </div>
  );
}

export function CutControl() {
  const c = S.clip.value;
  return (
    <div class="cut">
      <div class="seg five" role="radiogroup" aria-label="Cut direction">
        <button role="radio" aria-checked={!c} class={!c ? 'on' : ''} onClick={() => setClip(null)}>Off</button>
        {PLANES.map((p) => (
          <button role="radio" aria-checked={c?.plane === p.id} class={c?.plane === p.id ? 'on' : ''}
            onClick={() => { setClip(p.id, CUT_START[p.id]); view(CUT_VIEW[p.id]); }}>{p.label}</button>
        ))}
      </div>
      <label class={`slider${c ? '' : ' disabled'}`}>
        <span>Cut position</span>
        <input type="range" min={-1} max={1} step={0.005} value={c?.offset ?? 0} disabled={!c} aria-label="Cut position"
          onInput={(e) => setClipOffset(Number((e.target as HTMLInputElement).value))} />
      </label>
    </div>
  );
}

export function Legend() {
  const cat = getCatalog();
  const pal = PALETTES[S.palette.value];
  const hidden = S.hiddenSystems.value;
  return (
    <div class="legend" role="group" aria-label="Body systems (tap to show or hide)">
      {cat.systems.map((sys) => {
        const off = hidden.includes(sys);
        return (
          <button class={`lchip${off ? ' off' : ''}`} aria-pressed={!off} onClick={() => toggleSystem(sys)} title={off ? `Show ${cat.systemName(sys)}` : `Hide ${cat.systemName(sys)}`}>
            <span class="dot" style={{ background: pal[sys] }} />{cat.systemName(sys)}
          </button>
        );
      })}
    </div>
  );
}

export function Toolbar({ compact }: { compact: boolean }) {
  const [pop, setPop] = useState<Pop>(null);
  const toggle = (p: Pop) => setPop(pop === p ? null : p);
  const ref = useRef<HTMLDivElement>(null);
  const mode = S.mode.value;
  useEffect(() => { setPop(null); }, [mode]);
  useEffect(() => {
    if (!pop) return;
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setPop(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPop(null); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey); };
  }, [pop]);
  const hasSel = !!S.selected.value;
  return (
    <div class={`toolbar${compact ? ' compact' : ''}`} ref={ref}>
      {pop && (
        <div class="popover" role="dialog" aria-label={pop === 'cut' ? 'Cut through the model' : pop === 'layers' ? 'Peel away layers' : 'Views'}>
          {pop === 'views' && (
            <div class="seg col">
              {PRESETS.map((p) => <button onClick={() => { view(p.id); setPop(null); }}>{p.label}</button>)}
            </div>
          )}
          {pop === 'cut' && <CutControl />}
          {pop === 'layers' && <PeelControl />}
        </div>
      )}
      <div class="tb-row">
        {compact ? (
          <button class="tb" aria-expanded={pop === 'views'} onClick={() => toggle('views')}><IconCube size={20} /><span>View</span></button>
        ) : (
          <div class="seg views" role="group" aria-label="Preset views">
            {PRESETS.map((p) => <button onClick={() => view(p.id)}>{p.label}</button>)}
          </div>
        )}
        <button class="tb" onClick={resetView} aria-label="Reset view" title="Reset view (R)"><IconReset size={20} />{!compact && <span>Reset</span>}</button>
        <span class="sep" />
        <button class={`tb${S.fade.value ? ' on' : ''}`} aria-pressed={S.fade.value} disabled={!hasSel} onClick={toggleFade}
          title={hasSel ? 'Fade everything except the selected part' : 'Select a part first'}>
          <IconXray size={20} /><span>X-ray</span>
        </button>
        <button class={`tb${S.clip.value ? ' on' : ''}`} aria-expanded={pop === 'cut'} onClick={() => toggle('cut')}><IconCut size={20} /><span>Cut</span></button>
        <button class={`tb${S.peel.value || S.hideBones.value ? ' on' : ''}`} aria-expanded={pop === 'layers'} onClick={() => toggle('layers')}><IconLayers size={20} /><span>Layers</span></button>
        <button class={`tb${S.labelsOn.value ? ' on' : ''}`} aria-pressed={S.labelsOn.value} onClick={() => { S.labelsOn.value = !S.labelsOn.value; S.persistSettings(); }}><IconTag size={20} /><span>Labels</span></button>
        {!compact && (
          <>
            <span class="sep" />
            <button class="tb" disabled={!S.canUndo.value} onClick={S.undo} aria-label="Undo" title="Undo (Ctrl+Z)"><IconUndo size={20} /></button>
            <button class="tb" disabled={!S.canRedo.value} onClick={S.redo} aria-label="Redo" title="Redo (Ctrl+Y)"><IconRedo size={20} /></button>
          </>
        )}
      </div>
    </div>
  );
}
