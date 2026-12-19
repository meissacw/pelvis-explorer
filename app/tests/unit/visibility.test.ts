import { describe, expect, it } from 'vitest';
import { computeVisibility, peelHiddenUpTo, type VisInputs } from '../../src/engine/visibility';
import { cat } from './fixtures';

const base: VisInputs = { selected: null, fade: false, peel: 0, hideBones: false, overrides: {}, isolate: null, hiddenSystems: [] };
const st = (v: Partial<VisInputs>, id: string) => computeVisibility(cat, { ...base, ...v }).get(id)!;

describe('peel arithmetic (R6 amended)', () => {
  it('maps steps to hidden layers', () => {
    expect([0, 1, 2, 3].map(peelHiddenUpTo)).toEqual([0, 2, 3, 4]);
  });
  it('step 1 hides surface + muscles/ligaments, keeps organs', () => {
    expect(st({ peel: 1 }, 'labium_majus_l').state).toBe('hidden');
    expect(st({ peel: 1 }, 'obturator_internus_l').state).toBe('hidden');
    expect(st({ peel: 1 }, 'bladder').state).toBe('shown');
  });
  it('step 2 leaves bones, vessels & nerves', () => {
    expect(st({ peel: 2 }, 'bladder').state).toBe('hidden');
    expect(st({ peel: 2 }, 'femoral_nerve_l').state).toBe('shown');
    expect(st({ peel: 2 }, 'sacrum').state).toBe('shown');
  });
  it('step 3 = bones only; hideBones hides layer 5', () => {
    expect(st({ peel: 3 }, 'femoral_nerve_l').state).toBe('hidden');
    expect(st({ peel: 3 }, 'sacrum').state).toBe('shown');
    expect(st({ hideBones: true }, 'sacrum').state).toBe('hidden');
    expect(st({ hideBones: true }, 'bladder').state).toBe('shown');
  });
});

describe('defaults, overrides, isolate, fade', () => {
  it('context kidneys are ghost and pickable; small intestine hidden', () => {
    expect(st({}, 'kidney_l')).toEqual({ state: 'ghost', pickable: true });
    expect(st({}, 'small_intestine').state).toBe('hidden');
    expect(st({ overrides: { kidney_l: 'shown' } }, 'kidney_l').state).toBe('shown');
  });
  it('group override applies to members, mesh override wins', () => {
    expect(st({ overrides: { uterus: 'hidden' } }, 'uterus_body').state).toBe('hidden');
    expect(st({ overrides: { uterus: 'hidden', uterus_body: 'shown' } }, 'uterus_body').state).toBe('shown');
  });
  it('isolate shows only the isolated group', () => {
    expect(st({ isolate: 'uterus' }, 'uterus_cervix').state).toBe('shown');
    expect(st({ isolate: 'uterus' }, 'bladder').state).toBe('hidden');
  });
  it('fade ghosts others (not pickable), selection always shown', () => {
    expect(st({ selected: 'uterus', fade: true }, 'bladder')).toEqual({ state: 'ghost', pickable: false });
    expect(st({ selected: 'uterus', fade: true }, 'uterus_fundus').state).toBe('shown');
    expect(st({ selected: 'bladder', peel: 2 }, 'bladder').state).toBe('shown');
  });
  it('legend system toggle hides that system', () => {
    expect(st({ hiddenSystems: ['nerves'] }, 'pudendal_nerve_l').state).toBe('hidden');
  });
});
