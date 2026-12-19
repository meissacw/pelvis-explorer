import type { SystemId } from '../data/contract';

/**
 * Colour palettes are owned by the app (R8). Values from the UX proposal (Okabe-Ito based).
 * If the CVD check fails for muscle vs artery, set MUSCLE_FALLBACK_ROSE = true (UX R3 note).
 */
export const MUSCLE_FALLBACK_ROSE = false;

export type PaletteId = 'cvd' | 'textbook';

export const PALETTES: Record<PaletteId, Record<SystemId, string>> = {
  cvd: {
    bones: '#E9E3D3',
    ligaments: '#9AA5B1',
    muscles: MUSCLE_FALLBACK_ROSE ? '#E07A8F' : '#E69F00',
    reproductive: '#CC79A7',
    urinary: '#F0E442',
    digestive: '#009E73',
    arteries: '#D55E00',
    veins: '#0072B2',
    nerves: '#56B4E9',
  },
  textbook: {
    bones: '#EDE6D6',
    ligaments: '#D2CBB8',
    muscles: '#B5473E',
    reproductive: '#E59AA8',
    urinary: '#E2BE4E',
    digestive: '#C98B6B',
    arteries: '#D12E2E',
    veins: '#3355CC',
    nerves: '#F2D53C',
  },
};

export const SYSTEM_ORDER: SystemId[] = ['bones', 'ligaments', 'muscles', 'reproductive', 'urinary', 'digestive', 'arteries', 'veins', 'nerves'];

/** Default system names, used when content/en.json does not provide them. */
export const SYSTEM_NAMES: Record<SystemId, string> = {
  bones: 'Bones',
  ligaments: 'Ligaments',
  muscles: 'Muscles',
  reproductive: 'Reproductive',
  urinary: 'Urinary',
  digestive: 'Bowel',
  arteries: 'Arteries',
  veins: 'Veins',
  nerves: 'Nerves',
};

/** Lightness steps used so neighbouring parts of one system are distinguishable (UX §4). */
export const SHADE_STEPS = [0, 0.09, -0.09];

export const THEMES = {
  dark: { bg: '#1C1D22', outline: '#FFFFFF' },
  light: { bg: '#F2F1EE', outline: '#111111' },
} as const;
