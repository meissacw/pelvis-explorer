import { useMemo, useRef, useState } from 'preact/hooks';
import { PALETTES } from '../config/palette';
import { search } from '../data/search';
import * as S from '../state/store';
import { getCatalog, selectFromList } from '../state/actions';
import { IconSearch } from './icons';

export function Search() {
  const cat = getCatalog();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => search(cat, q), [q]);
  const pal = PALETTES[S.palette.value];

  const choose = (id: string) => {
    selectFromList(id);
    setQ('');
    setOpen(false);
    input.current?.blur();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { setActive((a) => Math.min(hits.length - 1, a + 1)); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { setActive((a) => Math.max(0, a - 1)); e.preventDefault(); }
    else if (e.key === 'Enter' && hits[active]) { choose(hits[active].id); e.preventDefault(); }
    else if (e.key === 'Escape') { setOpen(false); setQ(''); input.current?.blur(); }
  };

  const showList = open && q.trim().length > 0;
  return (
    <div class="search" role="search">
      <IconSearch size={18} />
      <input
        ref={input}
        type="search"
        placeholder="Search a part… (e.g. womb, bladder)"
        aria-label="Search a part"
        role="combobox"
        aria-expanded={showList}
        aria-controls="search-list"
        aria-autocomplete="list"
        aria-activedescendant={showList && hits[active] ? `sr-${hits[active].id}` : undefined}
        value={q}
        onInput={(e) => { setQ((e.target as HTMLInputElement).value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
      />
      {showList && (
        <ul id="search-list" role="listbox" class="search-list">
          {hits.length === 0 && <li class="muted none" role="option" aria-disabled="true">No part found for “{q}”</li>}
          {hits.map((h, i) => {
            const s = cat.get(h.id)!;
            const med = cat.medicalName(h.id);
            const name = cat.name(h.id);
            return (
              <li
                id={`sr-${h.id}`}
                role="option"
                aria-selected={i === active}
                class={i === active ? 'active' : ''}
                onMouseDown={(e) => { e.preventDefault(); choose(h.id); }}
                onMouseEnter={() => setActive(i)}
              >
                <span class="dot" style={{ background: pal[s.system] }} />
                <span class="sname">{name}</span>
                {med !== name && <span class="smed">{med}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
