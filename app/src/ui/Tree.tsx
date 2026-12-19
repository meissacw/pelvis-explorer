import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Structure, SystemId } from '../data/contract';
import { PALETTES } from '../config/palette';
import * as S from '../state/store';
import { currentVis, getCatalog, isolateToggle, selectFromList, toggleSystem, toggleVisibility, visVersion } from '../state/actions';
import { IconChevron, IconEye, IconEyeOff, IconSolo } from './icons';

interface Node { key: string; id: string | null; label: string; sys: SystemId; children: Node[]; system?: boolean; more?: boolean }

function buildTree(): Node[] {
  const cat = getCatalog();
  const make = (s: Structure): Node => {
    const kids = (cat.children.get(s.id) ?? []);
    return { key: s.id, id: s.id, label: cat.name(s.id), sys: s.system, children: kids.map(make) };
  };
  return cat.systems.map((sys) => {
    const roots = cat.structures.filter((s) => s.system === sys && s.parent === null);
    const core = roots.filter((s) => s.level === 'core').map(make);
    const detail = roots.filter((s) => s.level === 'detail').map(make);
    const children = [...core];
    if (detail.length) children.push({ key: `${sys}#more`, id: null, label: `More parts (${detail.length})`, sys, children: detail, more: true });
    return { key: `sys:${sys}`, id: null, label: cat.systemName(sys), sys, children, system: true };
  });
}

interface Row { node: Node; level: number; parentKey: string | null; posinset: number; setsize: number }

export function Tree() {
  const cat = getCatalog();
  const tree = useMemo(buildTree, []);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['sys:reproductive']));
  const [focusKey, setFocusKey] = useState<string>(tree[0]?.key ?? '');
  const ref = useRef<HTMLUListElement>(null);
  void visVersion.value; // re-render on visibility change
  const sel = S.selected.value;
  const vis = currentVis();
  const pal = PALETTES[S.palette.value];

  // expand to the selected structure
  useEffect(() => {
    if (!sel) return;
    const s = cat.get(sel);
    if (!s) return;
    setExpanded((prev) => {
      const n = new Set(prev);
      n.add(`sys:${s.system}`);
      for (const a of cat.ancestors(sel)) n.add(a);
      if (s.level === 'detail' && !s.parent) n.add(`${s.system}#more`);
      return n;
    });
    setFocusKey(sel);
    requestAnimationFrame(() => ref.current?.querySelector(`[data-key="${sel}"]`)?.scrollIntoView({ block: 'nearest' }));
  }, [sel]);

  const rows: Row[] = [];
  const walk = (nodes: Node[], level: number, parentKey: string | null) => {
    nodes.forEach((n, i) => {
      rows.push({ node: n, level, parentKey, posinset: i + 1, setsize: nodes.length });
      if (n.children.length && expanded.has(n.key)) walk(n.children, level + 1, n.key);
    });
  };
  walk(tree, 1, null);

  const visState = (n: Node): 'all' | 'some' | 'none' => {
    const meshes = n.system ? cat.meshes.filter((m) => m.system === n.sys).map((m) => m.id) : n.id ? cat.meshesOf(n.id) : n.children.flatMap((c) => (c.id ? cat.meshesOf(c.id) : []));
    let on = 0;
    for (const m of meshes) if (vis.get(m)?.state !== 'hidden') on++;
    return on === 0 ? 'none' : on === meshes.length ? 'all' : 'some';
  };

  const toggle = (key: string, open?: boolean) => setExpanded((prev) => {
    const n = new Set(prev);
    const want = open ?? !n.has(key);
    if (want) n.add(key); else n.delete(key);
    return n;
  });

  const activate = (n: Node) => {
    if (n.id) selectFromList(n.id);
    else toggle(n.key);
  };

  const onKey = (e: KeyboardEvent) => {
    const i = rows.findIndex((r) => r.node.key === focusKey);
    if (i < 0) return;
    const r = rows[i];
    let next: string | null = null;
    switch (e.key) {
      case 'ArrowDown': next = rows[Math.min(rows.length - 1, i + 1)].node.key; break;
      case 'ArrowUp': next = rows[Math.max(0, i - 1)].node.key; break;
      case 'Home': next = rows[0].node.key; break;
      case 'End': next = rows[rows.length - 1].node.key; break;
      case 'ArrowRight':
        if (r.node.children.length && !expanded.has(r.node.key)) toggle(r.node.key, true);
        else if (r.node.children.length) next = r.node.children[0].key;
        break;
      case 'ArrowLeft':
        if (r.node.children.length && expanded.has(r.node.key)) toggle(r.node.key, false);
        else if (r.parentKey) next = r.parentKey;
        break;
      case 'Enter': case ' ': activate(r.node); break;
      default: return;
    }
    e.preventDefault();
    if (next) {
      setFocusKey(next);
      requestAnimationFrame(() => (ref.current?.querySelector(`[data-key="${CSS.escape(next!)}"]`) as HTMLElement | null)?.focus());
    }
  };

  return (
    <ul class="tree" role="tree" aria-label="Parts of the pelvis" ref={ref} onKeyDown={onKey}>
      {rows.map(({ node: n, level, posinset, setsize }) => {
        const vs = visState(n);
        const isSel = !!n.id && n.id === sel;
        const hasKids = n.children.length > 0;
        const color = pal[n.sys];
        return (
          <li
            key={n.key}
            data-key={n.key}
            role="treeitem"
            aria-level={level}
            aria-posinset={posinset}
            aria-setsize={setsize}
            aria-expanded={hasKids ? expanded.has(n.key) : undefined}
            aria-selected={isSel}
            tabIndex={n.key === focusKey ? 0 : -1}
            class={`row lvl${level}${isSel ? ' sel' : ''}${vs === 'none' ? ' off' : ''}${n.system ? ' sysrow' : ''}`}
            style={{ paddingLeft: `${(level - 1) * 14 + 6}px` }}
            onClick={(e) => { e.stopPropagation(); setFocusKey(n.key); activate(n); }}
            onFocus={() => setFocusKey(n.key)}
          >
            <span class="chev" onClick={(e) => { if (hasKids) { e.stopPropagation(); toggle(n.key); } }}>{hasKids ? <IconChevron open={expanded.has(n.key)} /> : null}</span>
            {!n.more && <span class="dot" style={{ background: color }} />}
            <span class="name" title={n.label}>{n.label}</span>
            {(n.id || n.system) && (
              <span class="row-actions">
                <button
                  class="icon-btn sm"
                  tabIndex={-1}
                  aria-label={`${vs === 'none' ? 'Show' : 'Hide'} ${n.label}`}
                  title={vs === 'none' ? 'Show' : 'Hide'}
                  onClick={(e) => { e.stopPropagation(); if (n.system) toggleSystem(n.sys); else if (n.id) toggleVisibility(n.id); }}
                >
                  {vs === 'none' ? <IconEyeOff size={16} /> : <span class={vs === 'some' ? 'half' : ''}><IconEye size={16} /></span>}
                </button>
                {n.id && (
                  <button class={`icon-btn sm${S.isolate.value === n.id ? ' on' : ''}`} tabIndex={-1} aria-label={`Show only ${n.label}`} title="Show only this" aria-pressed={S.isolate.value === n.id}
                    onClick={(e) => { e.stopPropagation(); isolateToggle(n.id!); }}>
                    <IconSolo size={16} />
                  </button>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
