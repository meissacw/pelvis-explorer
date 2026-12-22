import { useState } from 'preact/hooks';
import { partColour } from '../config/palette';
import { insideOf } from '../config/insides';
import * as S from '../state/store';
import { clearSelection, focusSelected, getCatalog, hide, isolateToggle, lookInside, selectFromList, setClip, toggleFade } from '../state/actions';
import { IconClose, IconCut, IconEyeOff, IconFocus, IconSolo, IconWarn, IconXray } from './icons';

export function InfoCard({ compact = false }: { compact?: boolean }) {
  const cat = getCatalog();
  const id = S.selected.value;
  const [why, setWhy] = useState(false);
  if (!id) {
    return (
      <div class="card empty">
        <p class="muted">{cat.ui('empty.card')}</p>
      </div>
    );
  }
  const s = cat.get(id);
  if (!s) return null;
  const e = cat.entry(id);
  const name = cat.name(id);
  const med = cat.medicalName(id);
  const badge = cat.badge(id);
  const color = partColour(S.palette.value, s.id, s.system);
  const kids = cat.children.get(id) ?? [];
  const inside = cat.insideList(id);
  const neighbours = s.neighbours.filter((n) => cat.get(n));

  return (
    <div class="card" aria-labelledby="card-title">
      <div class="card-head">
        <div>
          <h2 id="card-title">{name}</h2>
          {med !== name && <p class="medical">{med}{e?.pronunciation && <span class="pron"> · {e.pronunciation}</span>}</p>}
        </div>
        {!compact && <button class="icon-btn" aria-label="Close" onClick={clearSelection}><IconClose /></button>}
      </div>
      <div class="chips">
        <span class="chip"><span class="dot" style={{ background: color }} />{cat.systemName(s.system)}</span>
        {s.side !== 'midline' && <span class="chip ghost">{s.side === 'left' ? 'Left side' : 'Right side'}</span>}
      </div>
      {badge && (
        <div class="badge" role="note">
          <IconWarn size={16} />
          <span>{badge.text}</span>
          <button class="link" aria-expanded={why} onClick={() => setWhy(!why)}>Why?</button>
          {why && <p class="why">{badge.why}</p>}
        </div>
      )}
      <div class="actions">
        <button class={`btn${S.fade.value ? ' on' : ''}`} aria-pressed={S.fade.value} onClick={toggleFade}>
          <IconXray size={18} />{S.fade.value ? 'Show all' : 'Fade others'}
        </button>
        <button class={`btn${S.isolate.value === id ? ' on' : ''}`} aria-pressed={S.isolate.value === id} onClick={() => isolateToggle(id)}><IconSolo size={18} />Isolate</button>
        <button class="btn" onClick={() => hide(id)}><IconEyeOff size={18} />Hide</button>
        <button class="btn" onClick={focusSelected}><IconFocus size={18} />Focus</button>
        {inside.length > 0 && (S.clip.value
          ? <button class="btn on" onClick={() => setClip(null)}><IconCut size={18} />Close the cut</button>
          : <button class="btn" onClick={() => lookInside(id)}><IconCut size={18} />Look inside</button>)}
      </div>
      {e ? (
        <div class="text">
          {e.whatItDoes && (<><h3>What it does</h3><p>{e.whatItDoes}</p></>)}
          {e.whereItIs && (<><h3>Where it is</h3><p>{e.whereItIs}</p></>)}
          {e.funFact && <p class="fact">{e.funFact}</p>}
        </div>
      ) : (
        <p class="muted">{cat.ui('content.missing')}</p>
      )}
      {inside.length > 0 && (
        <>
          <h3>Inside</h3>
          <ul class="inside">
            {inside.map(({ mesh, layer, text }) => {
              const look = insideOf(mesh, cat.get(mesh)!.system);
              const c = layer === 'cavity' ? look.cavity : look[layer]?.[0];
              return (
                <li>
                  {S.palette.value === 'illustration' && <span class="dot" style={{ background: c }} />}
                  <div><strong>{text.everydayName}</strong> <span class="muted small">{text.title}</span>{text.text && <p>{text.text}</p>}</div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {kids.length > 0 && (
        <>
          <h3>Parts</h3>
          <div class="links">{kids.map((k) => <button class="pill" onClick={() => selectFromList(k.id)}>{cat.name(k.id)}</button>)}</div>
        </>
      )}
      {neighbours.length > 0 && (
        <>
          <h3>Next to</h3>
          <div class="links">{neighbours.map((n) => <button class="pill" onClick={() => selectFromList(n)}>{cat.name(n)}</button>)}</div>
        </>
      )}
      {e?.references?.length ? (
        <details class="refs">
          <summary>Sources</summary>
          <ul>{e.references.map((r) => <li>{r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title}</li>)}</ul>
          {e.reviewStatus === 'draft' && <p class="muted small">Text not yet checked by a reviewer.</p>}
        </details>
      ) : null}
    </div>
  );
}
