import { describe, expect, it } from 'vitest';
import { fromHash, toHash } from '../../src/state/urlHash';
import { UndoStack } from '../../src/state/undo';
import { scoreTerm, search } from '../../src/data/search';
import { DEFAULT_QUIZ, eligibleTargets, makeRound, mulberry32, nameItChoices } from '../../src/state/quiz';
import { drillChain, nextDrill, setCatalog } from '../../src/state/actions';
import { humanize } from '../../src/data/catalog';
import { cat } from './fixtures';

describe('URL hash', () => {
  it('round-trips a full state', () => {
    const s = { select: 'uterus_body', fade: true, peel: 2 as const, hideBones: true, clip: { plane: 'sagittal' as const, offset: 0.25 }, camera: 'side' as const, hide: ['bladder'], show: ['kidney_l'] };
    expect(fromHash(toHash(s))).toEqual(s);
  });
  it('empty state → empty hash; garbage is ignored', () => {
    expect(toHash({})).toBe('');
    expect(fromHash('#sel=<script>&peel=9&clip=foo:1&cam=evil')).toEqual({});
    expect(fromHash('#clip=axialUp:-0.55').clip).toEqual({ plane: 'axialUp', offset: -0.55 });
    expect(fromHash('#clip=axial:5').clip).toEqual({ plane: 'axial', offset: 1 });
  });
});

describe('undo stack', () => {
  it('undo/redo with limit', () => {
    const u = new UndoStack<number>(3);
    [1, 2, 3, 4].forEach((n) => u.push(n));
    expect(u.undo(5)).toBe(4);
    expect(u.redo(4)).toBe(5);
    expect(u.undo(5)).toBe(4); expect(u.undo(4)).toBe(3); expect(u.undo(3)).toBe(2); expect(u.undo(2)).toBeNull();
  });
});

describe('search', () => {
  it('scores prefix above substring above subsequence', () => {
    expect(scoreTerm('blad', 'Bladder')).toBeGreaterThan(scoreTerm('ladd', 'Bladder'));
    expect(scoreTerm('ladd', 'Bladder')).toBeGreaterThan(scoreTerm('bldr', 'Bladder'));
    expect(scoreTerm('xyz', 'Bladder')).toBe(0);
  });
  it('finds the womb by everyday name and the uterus by medical name', () => {
    expect(search(cat, 'womb')[0]?.id).toBe('uterus');
    expect(search(cat, 'uterus')[0]?.id).toBe('uterus');
    expect(search(cat, 'bladder').map((h) => h.id)).toContain('bladder');
  });
});

describe('quiz eligibility (R11 amended)', () => {
  const ids = eligibleTargets(cat, DEFAULT_QUIZ);
  it('includes modelled closed parts ≥ 8 mm, excludes open sheets and hidden parts', () => {
    expect(ids).toContain('vagina');
    expect(ids).toContain('bladder');
    expect(ids).not.toContain('broad_lig_l'); // closed:false sheet
    expect(ids).not.toContain('perineal_membrane');
    expect(ids).not.toContain('small_intestine'); // hidden by default
    for (const id of ids) expect(cat.get(id)!.bounds.radius * 2000).toBeGreaterThanOrEqual(8);
  });
  it('rounds have 10 distinct targets without L/R twins; nameIt has 3 distinct names incl. answer', () => {
    const r = makeRound(cat, DEFAULT_QUIZ, mulberry32(7));
    expect(r).toHaveLength(10);
    expect(new Set(r.map((x) => x.replace(/_[lr]$/, ''))).size).toBe(10);
    const ch = nameItChoices(cat, DEFAULT_QUIZ, r[0], mulberry32(3));
    expect(ch).toHaveLength(3);
    expect(ch).toContain(r[0]);
  });
});

describe('tap drill-down', () => {
  setCatalog(cat);
  it('first tap selects the top group, then drills down', () => {
    expect(drillChain('clitoris_glans')).toEqual(['vulva', 'clitoris', 'clitoris_glans']);
    expect(nextDrill('clitoris_glans', null)).toBe('vulva');
    expect(nextDrill('clitoris_glans', 'vulva')).toBe('clitoris');
    expect(nextDrill('clitoris_glans', 'clitoris')).toBe('clitoris_glans');
    expect(nextDrill('uterus_body', 'bladder')).toBe('uterus');
  });
  it('organisational group "context" is skipped', () => {
    expect(nextDrill('kidney_l', null)).toBe('kidney_l');
  });
});

describe('names', () => {
  it('humanizes ids as fallback', () => {
    expect(humanize('round_lig_l')).toBe('Round ligament (left)');
    expect(humanize('ivc_terminal')).toBe('Inferior vena cava terminal');
    expect(humanize('fallopian_tube_l_ampulla')).toBe('Fallopian tube ampulla (left)');
  });
  it('badge derives from fidelity (M3)', () => {
    expect(cat.badge('bladder')).toBeNull();
    expect(cat.badge('vagina')?.text).toBeTruthy();
    expect(cat.badge('femur_l')?.text).toBeTruthy();
  });
});
