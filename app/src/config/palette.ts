import type { SystemId } from '../data/contract';
import { sideless } from './tissue';

/**
 * Colour palettes are owned by the app (R8). Values from the UX proposal (Okabe-Ito based).
 * If the CVD check fails for muscle vs artery, set MUSCLE_FALLBACK_ROSE = true (UX R3 note).
 */
export const MUSCLE_FALLBACK_ROSE = false;

export type PaletteId = 'illustration' | 'cvd' | 'textbook';

export const PALETTES: Record<PaletteId, Record<SystemId, string>> = {
  illustration: {
    bones: '#E8DABD',
    ligaments: '#D9CDB4',
    muscles: '#A63F36',
    reproductive: '#DB8583',
    urinary: '#E3B77C',
    digestive: '#C4836A',
    arteries: '#C9262A',
    veins: '#3E62B0',
    nerves: '#EBCB52',
  },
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

/** Illustration look: natural colours for parts that differ from the rest of their system (sides share one entry). */
const PART_COLOURS: Record<string, string> = {
  disc_l5_s1: '#C3CFCF', interpubic_disc: '#C3CFCF', perineal_membrane: '#CDB9A6', tendinous_arch_levator: '#DCCDB2',
  uterus_fundus: '#D67A78', uterus_body: '#D67A78', uterus_cervix: '#E39C98', ovary: '#EBCDB4',
  fallopian_tube_isthmus: '#E08E7E', fallopian_tube_ampulla: '#E08E7E', fallopian_tube_infundibulum: '#DD7F76', fallopian_tube_fimbriae: '#D4666A',
  vagina: '#D98A94', labium_majus: '#DDA58F', labium_minus: '#CF8582', vestibular_bulb: '#9C5878', clitoris_glans: '#CF7F86', perineal_body: '#BF7D70',
  bladder: '#E2B08A', bladder_trigone: '#D9977A', ureter: '#E6C382', urethra: '#DDA878', kidney: '#96443A',
  rectum: '#B96E5C', anal_canal: '#B2685C', sigmoid_colon: '#CB8C70', small_intestine: '#DBA08A',
};

/** Colour of one part (hex), before the lightness steps used by the flat palettes. */
export const partColour = (palette: PaletteId, id: string, system: SystemId): string =>
  (palette === 'illustration' && PART_COLOURS[sideless(id)]) || PALETTES[palette][system];

export const THEMES = {
  dark: { bg: '#1C1D22', outline: '#FFFFFF' },
  light: { bg: '#F2F1EE', outline: '#111111' },
} as const;
