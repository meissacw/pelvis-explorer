import type { Catalog } from './catalog';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim();

/** Small fuzzy scorer: exact > prefix > word prefix > substring > subsequence. Higher is better, 0 = no match. */
export function scoreTerm(query: string, term: string): number {
  const q = norm(query);
  const t = norm(term);
  if (!q || !t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 80 - Math.min(20, t.length - q.length) * 0.5;
  if (t.split(' ').some((w) => w.startsWith(q))) return 60;
  if (t.includes(q)) return 40;
  // all query words present as word prefixes, any order
  const qw = q.split(' ');
  const tw = t.split(' ');
  if (qw.length > 1 && qw.every((w) => tw.some((x) => x.startsWith(w)))) return 55;
  // subsequence
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  if (i === q.length && q.length >= 3) return 10 + q.length;
  return 0;
}

export interface SearchHit { id: string; score: number }

export function search(cat: Catalog, query: string, limit = 8): SearchHit[] {
  if (norm(query).length < 1) return [];
  const hits: SearchHit[] = [];
  for (const s of cat.structures) {
    if (s.id === 'context') continue;
    let best = 0;
    for (const term of cat.searchTerms(s.id)) best = Math.max(best, scoreTerm(query, term));
    if (best > 0) hits.push({ id: s.id, score: best + (s.level === 'core' ? 2 : 0) + (s.kind === 'group' ? 3 : 0) });
  }
  return hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit);
}
