import type { Catalog } from '../data/catalog';
import type { QuizConfig } from '../data/contract';

export const DEFAULT_QUIZ: QuizConfig = {
  roundSize: 10,
  modes: ['findIt', 'nameIt'],
  eligible: { fidelity: ['atlas', 'fitted', 'modelled'], minDiameterMm: 8, requireClosed: true, level: ['core'] },
  nameIt: { choices: 3, distractors: 'sameSystem' },
  include: [],
  exclude: [],
};

/** Quiz targets (R11 amended): mesh structures meeting fidelity/size/closed/level rules, plus include, minus exclude. */
export function eligibleTargets(cat: Catalog, cfg: QuizConfig): string[] {
  const e = cfg.eligible;
  const set = new Set<string>();
  for (const s of cat.meshes) {
    if (!e.fidelity.includes(s.fidelity)) continue;
    if (s.bounds.radius * 2 * 1000 < e.minDiameterMm) continue;
    if (e.requireClosed && (s.closed !== true || s.sheet)) continue;
    if (!e.level.includes(s.level)) continue;
    if (s.defaultState === 'hidden') continue;
    set.add(s.id);
  }
  for (const id of cfg.include) if (cat.get(id)) set.add(id);
  for (const id of cfg.exclude) set.delete(id);
  return [...set].sort();
}

/** Deterministic PRNG so tests can seed rounds. */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Pick a round of targets; avoid asking both sides of the same structure in one round. */
export function makeRound(cat: Catalog, cfg: QuizConfig, rnd: () => number): string[] {
  const pool = shuffle(eligibleTargets(cat, cfg), rnd);
  const seenBase = new Set<string>();
  const out: string[] = [];
  for (const id of pool) {
    const base = id.replace(/_[lr]$/, '');
    if (seenBase.has(base)) continue;
    seenBase.add(base);
    out.push(id);
    if (out.length >= cfg.roundSize) break;
  }
  return out;
}

/** Choices for "Name it": the answer plus distractors (same system preferred), distinct display names. */
export function nameItChoices(cat: Catalog, cfg: QuizConfig, answer: string, rnd: () => number): string[] {
  const target = cat.get(answer)!;
  const pool = eligibleTargets(cat, cfg).filter((id) => id !== answer);
  const base = answer.replace(/_[lr]$/, '');
  const notTwin = (id: string) => id.replace(/_[lr]$/, '') !== base;
  let cands = pool.filter(notTwin);
  if (cfg.nameIt.distractors === 'sameSystem') {
    const same = cands.filter((id) => cat.get(id)!.system === target.system);
    if (same.length >= cfg.nameIt.choices - 1) cands = same;
  }
  const names = new Set([cat.name(answer).replace(/ \((left|right)\)$/, '')]);
  const picked: string[] = [];
  for (const id of shuffle(cands, rnd)) {
    const n = cat.name(id).replace(/ \((left|right)\)$/, '');
    if (names.has(n)) continue;
    names.add(n);
    picked.push(id);
    if (picked.length >= cfg.nameIt.choices - 1) break;
  }
  return shuffle([answer, ...picked], rnd);
}
