/**
 * Mock catalogue — every id from ARCHITECTURE.md §4 with a crude placeholder shape.
 * Coordinates: metres, Y up, +Z anterior, +X = patient's LEFT, origin ≈ pelvic centre.
 * Shapes are deliberately rough; they exist so Track B can build and test before Track A delivers.
 * `_l` entries are mirrored automatically to `_r`.
 */
export type V3 = [number, number, number];
export type Shape =
  | { t: 'ell'; c: V3; r: V3; rot?: V3 }
  | { t: 'tube'; p: V3[]; r: number; flat?: number }
  | { t: 'sheet'; c: V3; w: number; h: number; rot?: V3 }
  | { t: 'torus'; c: V3; R: number; r: number; rot?: V3 }
  | { t: 'box'; c: V3; s: V3 };

export type Sys = 'bones' | 'ligaments' | 'muscles' | 'reproductive' | 'urinary' | 'digestive' | 'arteries' | 'veins' | 'nerves';
export type Fid = 'A' | 'F' | 'M';

export interface MockItem {
  id: string; // without side suffix when `lr`
  lr?: boolean; // emits id_l (as given) and id_r (mirrored)
  sys: Sys;
  layer: number;
  fid: Fid;
  parent?: string | null; // may contain {s} placeholder for side
  level?: 'core' | 'detail';
  state?: 'shown' | 'ghost' | 'hidden';
  shape?: Shape; // omitted = group
  anchors?: { name: string; p: V3 }[];
}

const g = (id: string, sys: Sys, layer: number, parent: string | null = null, lr = false): MockItem => ({ id, sys, layer, fid: 'A', parent, lr });

export const CATALOGUE: MockItem[] = [
  // ---------- bones (5)
  g('hip_bone', 'bones', 5, null, true),
  { id: 'ilium', lr: true, sys: 'bones', layer: 5, fid: 'A', parent: 'hip_bone_{s}', shape: { t: 'ell', c: [0.095, 0.06, -0.015], r: [0.062, 0.068, 0.014], rot: [0.15, 0.75, 0.25] } },
  { id: 'ischium', lr: true, sys: 'bones', layer: 5, fid: 'A', parent: 'hip_bone_{s}', shape: { t: 'ell', c: [0.068, -0.05, -0.012], r: [0.022, 0.042, 0.024], rot: [0.2, 0, 0.15] } },
  { id: 'pubis', lr: true, sys: 'bones', layer: 5, fid: 'A', parent: 'hip_bone_{s}', shape: { t: 'tube', p: [[0.08, -0.005, 0.02], [0.05, -0.025, 0.055], [0.008, -0.04, 0.072]], r: 0.011 } },
  { id: 'sacrum', sys: 'bones', layer: 5, fid: 'A', shape: { t: 'ell', c: [0, 0.035, -0.075], r: [0.05, 0.062, 0.018], rot: [-0.45, 0, 0] } },
  { id: 'coccyx', sys: 'bones', layer: 5, fid: 'A', shape: { t: 'tube', p: [[0, -0.02, -0.095], [0, -0.045, -0.088], [0, -0.06, -0.072]], r: 0.007 } },
  { id: 'disc_l5_s1', sys: 'bones', layer: 5, fid: 'A', level: 'detail', shape: { t: 'ell', c: [0, 0.1, -0.055], r: [0.026, 0.006, 0.02] } },
  { id: 'vertebra_l5', sys: 'bones', layer: 5, fid: 'F', shape: { t: 'ell', c: [0, 0.122, -0.05], r: [0.028, 0.014, 0.022] } },
  { id: 'femur', lr: true, sys: 'bones', layer: 5, fid: 'F', shape: { t: 'tube', p: [[0.1, -0.03, 0.0], [0.125, -0.06, 0.005], [0.13, -0.18, 0.02]], r: 0.014 } },

  // ---------- ligaments (2)
  { id: 'sacrospinous_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'F', shape: { t: 'tube', p: [[0.02, -0.03, -0.085], [0.05, -0.04, -0.035]], r: 0.005, flat: 0.5 } },
  { id: 'sacrotuberous_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'F', shape: { t: 'tube', p: [[0.03, 0.0, -0.095], [0.055, -0.04, -0.07], [0.065, -0.07, -0.035]], r: 0.006, flat: 0.5 } },
  { id: 'inguinal_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'F', shape: { t: 'tube', p: [[0.125, 0.045, 0.035], [0.07, 0.01, 0.07], [0.02, -0.02, 0.082]], r: 0.0035 } },
  { id: 'ant_sacroiliac_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'F', level: 'detail', shape: { t: 'ell', c: [0.05, 0.05, -0.055], r: [0.01, 0.022, 0.004] } },
  { id: 'post_sacroiliac_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'F', level: 'detail', shape: { t: 'ell', c: [0.05, 0.05, -0.088], r: [0.012, 0.022, 0.004] } },
  { id: 'iliolumbar_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'F', level: 'detail', shape: { t: 'tube', p: [[0.025, 0.115, -0.05], [0.07, 0.095, -0.055]], r: 0.004 } },
  { id: 'obturator_membrane', lr: true, sys: 'ligaments', layer: 2, fid: 'F', shape: { t: 'sheet', c: [0.055, -0.038, 0.03], w: 0.03, h: 0.026, rot: [0, 1.2, 0] } },
  { id: 'pubic_ligaments', sys: 'ligaments', layer: 2, fid: 'F', level: 'detail', shape: { t: 'tube', p: [[-0.015, -0.052, 0.074], [0.015, -0.052, 0.074]], r: 0.004 } },
  { id: 'interpubic_disc', sys: 'ligaments', layer: 2, fid: 'F', level: 'detail', shape: { t: 'box', c: [0, -0.036, 0.072], s: [0.006, 0.028, 0.012] } },
  { id: 'broad_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'M', shape: { t: 'sheet', c: [0.045, 0.02, -0.006], w: 0.045, h: 0.045, rot: [0, 0.15, 0] } },
  { id: 'round_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'M', shape: { t: 'tube', p: [[0.028, 0.042, 0.005], [0.07, 0.03, 0.045], [0.06, -0.005, 0.085]], r: 0.0028 } },
  { id: 'ovarian_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'M', shape: { t: 'tube', p: [[0.027, 0.035, -0.006], [0.048, 0.03, -0.014]], r: 0.0025 } },
  { id: 'suspensory_lig_ovary', lr: true, sys: 'ligaments', layer: 2, fid: 'M', shape: { t: 'tube', p: [[0.072, 0.032, -0.02], [0.088, 0.07, -0.035]], r: 0.0025 } },
  { id: 'uterosacral_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'M', shape: { t: 'tube', p: [[0.01, -0.005, -0.022], [0.025, 0.0, -0.052], [0.02, 0.02, -0.07]], r: 0.003 } },
  { id: 'cardinal_lig', lr: true, sys: 'ligaments', layer: 2, fid: 'M', shape: { t: 'tube', p: [[0.012, -0.012, -0.012], [0.06, -0.016, -0.015]], r: 0.004, flat: 0.5 } },

  // ---------- muscles (2)
  g('levator_ani', 'muscles', 2, null, true),
  { id: 'pubococcygeus', lr: true, sys: 'muscles', layer: 2, fid: 'F', parent: 'levator_ani_{s}', shape: { t: 'tube', p: [[0.014, -0.05, 0.055], [0.022, -0.058, -0.005], [0.004, -0.052, -0.075]], r: 0.0065, flat: 0.45 } },
  { id: 'puborectalis', lr: true, sys: 'muscles', layer: 2, fid: 'F', parent: 'levator_ani_{s}', shape: { t: 'tube', p: [[0.012, -0.056, 0.062], [0.024, -0.066, -0.015], [0.0, -0.07, -0.045]], r: 0.0065 } },
  { id: 'iliococcygeus', lr: true, sys: 'muscles', layer: 2, fid: 'F', parent: 'levator_ani_{s}', shape: { t: 'ell', c: [0.042, -0.045, -0.035], r: [0.026, 0.005, 0.034], rot: [0, 0, -0.35] } },
  { id: 'coccygeus', lr: true, sys: 'muscles', layer: 2, fid: 'F', shape: { t: 'ell', c: [0.03, -0.03, -0.078], r: [0.022, 0.005, 0.012], rot: [0, 0, -0.3] } },
  { id: 'tendinous_arch_levator', lr: true, sys: 'muscles', layer: 2, fid: 'F', level: 'detail', shape: { t: 'tube', p: [[0.04, -0.035, 0.06], [0.064, -0.036, -0.015], [0.058, -0.04, -0.055]], r: 0.002 } },
  { id: 'obturator_internus', lr: true, sys: 'muscles', layer: 2, fid: 'F', shape: { t: 'ell', c: [0.072, -0.032, 0.0], r: [0.008, 0.035, 0.04] } },
  { id: 'piriformis', lr: true, sys: 'muscles', layer: 2, fid: 'F', shape: { t: 'tube', p: [[0.03, 0.035, -0.09], [0.08, 0.005, -0.07], [0.12, -0.025, -0.035]], r: 0.01 } },
  { id: 'iliacus', lr: true, sys: 'muscles', layer: 2, fid: 'F', shape: { t: 'ell', c: [0.09, 0.07, 0.008], r: [0.045, 0.055, 0.01], rot: [0.15, 0.75, 0.25] } },
  { id: 'psoas_major', lr: true, sys: 'muscles', layer: 2, fid: 'F', shape: { t: 'tube', p: [[0.025, 0.21, -0.045], [0.045, 0.12, -0.02], [0.075, 0.03, 0.035], [0.1, -0.035, 0.05]], r: 0.016 } },
  { id: 'external_anal_sphincter', sys: 'muscles', layer: 2, fid: 'F', shape: { t: 'torus', c: [0, -0.088, -0.035], R: 0.011, r: 0.0045, rot: [Math.PI / 2 - 0.4, 0, 0] } },
  // muscles (1, surface)
  { id: 'perineal_membrane', sys: 'muscles', layer: 1, fid: 'M', shape: { t: 'sheet', c: [0, -0.074, 0.04], w: 0.06, h: 0.03, rot: [Math.PI / 2, 0, 0] } },
  { id: 'superficial_transverse_perineal', lr: true, sys: 'muscles', layer: 1, fid: 'M', shape: { t: 'tube', p: [[0.004, -0.087, 0.012], [0.05, -0.082, 0.004]], r: 0.003 } },
  { id: 'bulbospongiosus', lr: true, sys: 'muscles', layer: 1, fid: 'M', shape: { t: 'tube', p: [[0.006, -0.087, 0.018], [0.014, -0.093, 0.04], [0.005, -0.086, 0.064]], r: 0.0038 } },
  { id: 'ischiocavernosus', lr: true, sys: 'muscles', layer: 1, fid: 'M', shape: { t: 'tube', p: [[0.055, -0.08, 0.0], [0.035, -0.078, 0.045], [0.01, -0.076, 0.07]], r: 0.0035 } },

  // ---------- reproductive (3)
  g('uterus', 'reproductive', 3),
  { id: 'uterus_fundus', sys: 'reproductive', layer: 3, fid: 'A', parent: 'uterus', shape: { t: 'ell', c: [0, 0.05, 0.01], r: [0.028, 0.016, 0.02] } },
  { id: 'uterus_body', sys: 'reproductive', layer: 3, fid: 'A', parent: 'uterus', shape: { t: 'ell', c: [0, 0.027, 0.002], r: [0.025, 0.024, 0.02], rot: [0.35, 0, 0] } },
  { id: 'uterus_cervix', sys: 'reproductive', layer: 3, fid: 'A', parent: 'uterus', shape: { t: 'tube', p: [[0, 0.004, -0.008], [0, -0.012, -0.018], [0, -0.022, -0.024]], r: 0.012 } },
  g('fallopian_tube', 'reproductive', 3, null, true),
  { id: 'fallopian_tube_{s}_isthmus', lr: true, sys: 'reproductive', layer: 3, fid: 'A', level: 'detail', parent: 'fallopian_tube_{s}', shape: { t: 'tube', p: [[0.025, 0.046, 0.004], [0.042, 0.052, 0.0]], r: 0.0035 } },
  { id: 'fallopian_tube_{s}_ampulla', lr: true, sys: 'reproductive', layer: 3, fid: 'A', level: 'detail', parent: 'fallopian_tube_{s}', shape: { t: 'tube', p: [[0.042, 0.052, 0.0], [0.062, 0.05, -0.008], [0.074, 0.042, -0.014]], r: 0.0045 } },
  { id: 'fallopian_tube_{s}_infundibulum', lr: true, sys: 'reproductive', layer: 3, fid: 'A', level: 'detail', parent: 'fallopian_tube_{s}', shape: { t: 'tube', p: [[0.074, 0.042, -0.014], [0.079, 0.03, -0.02]], r: 0.0055 } },
  { id: 'fallopian_tube_{s}_fimbriae', lr: true, sys: 'reproductive', layer: 3, fid: 'A', level: 'detail', parent: 'fallopian_tube_{s}', shape: { t: 'ell', c: [0.074, 0.02, -0.026], r: [0.008, 0.008, 0.005] } },
  { id: 'ovary', lr: true, sys: 'reproductive', layer: 3, fid: 'A', shape: { t: 'ell', c: [0.058, 0.03, -0.022], r: [0.015, 0.009, 0.008], rot: [0, 0.4, 0.3] } },
  { id: 'vagina', sys: 'reproductive', layer: 3, fid: 'M', shape: { t: 'tube', p: [[0, -0.016, -0.03], [0, -0.045, -0.012], [0, -0.082, 0.022]], r: 0.012, flat: 0.45 } },
  // reproductive (1, surface)
  g('vulva', 'reproductive', 1),
  g('clitoris', 'reproductive', 1, 'vulva'),
  { id: 'labium_majus', lr: true, sys: 'reproductive', layer: 1, fid: 'M', parent: 'vulva', shape: { t: 'ell', c: [0.018, -0.1, 0.045], r: [0.008, 0.007, 0.03] } },
  { id: 'labium_minus', lr: true, sys: 'reproductive', layer: 1, fid: 'M', parent: 'vulva', shape: { t: 'ell', c: [0.008, -0.096, 0.045], r: [0.003, 0.006, 0.02] } },
  { id: 'vestibular_bulb', lr: true, sys: 'reproductive', layer: 1, fid: 'M', parent: 'vulva', shape: { t: 'ell', c: [0.013, -0.088, 0.04], r: [0.004, 0.006, 0.015] } },
  { id: 'clitoris_glans', sys: 'reproductive', layer: 1, fid: 'M', parent: 'clitoris', shape: { t: 'ell', c: [0, -0.09, 0.069], r: [0.0035, 0.0035, 0.004] } },
  { id: 'clitoris_body', sys: 'reproductive', layer: 1, fid: 'M', parent: 'clitoris', shape: { t: 'tube', p: [[0, -0.078, 0.076], [0, -0.087, 0.071]], r: 0.0035 } },
  { id: 'clitoris_crus', lr: true, sys: 'reproductive', layer: 1, fid: 'M', parent: 'clitoris', shape: { t: 'tube', p: [[0.002, -0.078, 0.075], [0.02, -0.079, 0.058], [0.032, -0.08, 0.035]], r: 0.0028 } },
  { id: 'perineal_body', sys: 'reproductive', layer: 1, fid: 'M', shape: { t: 'ell', c: [0, -0.086, 0.006], r: [0.008, 0.008, 0.008] } },

  // ---------- urinary (3)
  { id: 'bladder', sys: 'urinary', layer: 3, fid: 'A', shape: { t: 'ell', c: [0, 0.002, 0.048], r: [0.034, 0.025, 0.024] } },
  { id: 'bladder_trigone', sys: 'urinary', layer: 3, fid: 'A', level: 'detail', shape: { t: 'ell', c: [0, -0.016, 0.042], r: [0.014, 0.004, 0.011] } },
  { id: 'ureter', lr: true, sys: 'urinary', layer: 3, fid: 'A', shape: { t: 'tube', p: [[0.05, 0.27, -0.04], [0.045, 0.16, -0.04], [0.058, 0.06, -0.042], [0.045, 0.01, -0.02], [0.018, -0.01, 0.034]], r: 0.0025 } },
  { id: 'urethra', sys: 'urinary', layer: 3, fid: 'M', shape: { t: 'tube', p: [[0, -0.022, 0.05], [0, -0.06, 0.056], [0, -0.09, 0.054]], r: 0.003 } },
  g('context', 'urinary', 3),
  { id: 'kidney', lr: true, sys: 'urinary', layer: 3, fid: 'A', parent: 'context', state: 'ghost', shape: { t: 'ell', c: [0.062, 0.3, -0.05], r: [0.028, 0.055, 0.022], rot: [0, 0, -0.2] } },

  // ---------- digestive (3)
  { id: 'rectum', sys: 'digestive', layer: 3, fid: 'A', shape: { t: 'tube', p: [[0, 0.065, -0.062], [0, 0.015, -0.072], [0, -0.042, -0.052]], r: 0.016 } },
  { id: 'sigmoid_colon', sys: 'digestive', layer: 3, fid: 'A', shape: { t: 'tube', p: [[0.075, 0.11, 0.005], [0.05, 0.085, -0.02], [0.02, 0.09, -0.045], [0.0, 0.07, -0.06]], r: 0.014 } },
  { id: 'anal_canal', sys: 'digestive', layer: 3, fid: 'M', shape: { t: 'tube', p: [[0, -0.045, -0.05], [0, -0.088, -0.035]], r: 0.008 } },
  { id: 'small_intestine', sys: 'digestive', layer: 3, fid: 'A', state: 'hidden', shape: { t: 'ell', c: [0, 0.13, 0.03], r: [0.09, 0.05, 0.05] } },

  // ---------- arteries (4)
  { id: 'aorta_terminal', sys: 'arteries', layer: 4, fid: 'A', shape: { t: 'tube', p: [[0.004, 0.22, -0.035], [0.004, 0.14, -0.035]], r: 0.009 } },
  { id: 'aortic_bifurcation', sys: 'arteries', layer: 4, fid: 'M', shape: { t: 'ell', c: [0.004, 0.135, -0.035], r: [0.011, 0.008, 0.009] } },
  { id: 'common_iliac_artery', lr: true, sys: 'arteries', layer: 4, fid: 'M', shape: { t: 'tube', p: [[0.006, 0.133, -0.035], [0.04, 0.085, -0.038]], r: 0.0055 } },
  { id: 'internal_iliac_artery', lr: true, sys: 'arteries', layer: 4, fid: 'M', shape: { t: 'tube', p: [[0.04, 0.085, -0.038], [0.047, 0.045, -0.058], [0.047, 0.005, -0.05]], r: 0.004 } },
  { id: 'external_iliac_artery', lr: true, sys: 'arteries', layer: 4, fid: 'M', shape: { t: 'tube', p: [[0.04, 0.085, -0.038], [0.07, 0.045, 0.0], [0.09, 0.0, 0.05]], r: 0.0048 } },
  { id: 'uterine_artery', lr: true, sys: 'arteries', layer: 4, fid: 'A', shape: { t: 'tube', p: [[0.047, 0.02, -0.052], [0.04, 0.0, -0.012], [0.022, 0.006, 0.0], [0.024, 0.04, 0.004]], r: 0.0022 } },
  { id: 'internal_pudendal_artery', lr: true, sys: 'arteries', layer: 4, fid: 'M', shape: { t: 'tube', p: [[0.047, 0.0, -0.052], [0.056, -0.05, -0.042], [0.04, -0.075, 0.02]], r: 0.002 } },
  { id: 'vaginal_artery', lr: true, sys: 'arteries', layer: 4, fid: 'M', shape: { t: 'tube', p: [[0.047, 0.01, -0.052], [0.03, -0.02, -0.03], [0.014, -0.045, -0.012]], r: 0.0018 } },
  { id: 'ovarian_artery', lr: true, sys: 'arteries', layer: 4, fid: 'M', shape: { t: 'tube', p: [[0.01, 0.2, -0.03], [0.06, 0.1, -0.03], [0.085, 0.06, -0.03], [0.068, 0.034, -0.022]], r: 0.0016 } },

  // ---------- veins (4)
  { id: 'ivc_terminal', sys: 'veins', layer: 4, fid: 'A', shape: { t: 'tube', p: [[-0.022, 0.22, -0.042], [-0.022, 0.14, -0.044]], r: 0.011 } },
  { id: 'common_iliac_vein', lr: true, sys: 'veins', layer: 4, fid: 'A', shape: { t: 'tube', p: [[-0.02, 0.135, -0.046], [0.036, 0.078, -0.05]], r: 0.0065 } },
  { id: 'internal_iliac_vein', lr: true, sys: 'veins', layer: 4, fid: 'A', shape: { t: 'tube', p: [[0.036, 0.078, -0.05], [0.041, 0.038, -0.066], [0.041, 0.0, -0.058]], r: 0.005 } },
  { id: 'external_iliac_vein', lr: true, sys: 'veins', layer: 4, fid: 'M', shape: { t: 'tube', p: [[0.036, 0.078, -0.05], [0.063, 0.038, -0.008], [0.08, 0.0, 0.044]], r: 0.0058 } },
  { id: 'uterine_vein', lr: true, sys: 'veins', layer: 4, fid: 'A', shape: { t: 'tube', p: [[0.041, 0.014, -0.057], [0.035, -0.006, -0.016], [0.019, -0.002, -0.006]], r: 0.0025 } },
  { id: 'internal_pudendal_vein', lr: true, sys: 'veins', layer: 4, fid: 'A', shape: { t: 'tube', p: [[0.041, -0.005, -0.057], [0.05, -0.055, -0.047], [0.034, -0.08, 0.014]], r: 0.002 } },
  { id: 'superior_rectal_vessels', sys: 'veins', layer: 4, fid: 'A', shape: { t: 'tube', p: [[0.0, 0.11, -0.05], [0.0, 0.07, -0.082], [0, 0.03, -0.09]], r: 0.0028 } },
  { id: 'middle_rectal_vessels', lr: true, sys: 'veins', layer: 4, fid: 'A', level: 'detail', shape: { t: 'tube', p: [[0.041, 0.0, -0.062], [0.016, -0.02, -0.07]], r: 0.002 } },
  { id: 'inferior_rectal_vessels', lr: true, sys: 'veins', layer: 4, fid: 'A', level: 'detail', shape: { t: 'tube', p: [[0.046, -0.06, -0.042], [0.01, -0.078, -0.046]], r: 0.002 } },
  { id: 'median_sacral_vein', sys: 'veins', layer: 4, fid: 'A', level: 'detail', shape: { t: 'tube', p: [[0, 0.125, -0.062], [0, 0.03, -0.1]], r: 0.002 } },
  { id: 'sigmoid_vessels', sys: 'veins', layer: 4, fid: 'A', level: 'detail', shape: { t: 'tube', p: [[0.0, 0.125, -0.04], [0.05, 0.1, -0.025]], r: 0.0025 } },
  { id: 'ovarian_vein', lr: true, sys: 'veins', layer: 4, fid: 'M', shape: { t: 'tube', p: [[0.016, 0.2, -0.036], [0.066, 0.1, -0.036], [0.072, 0.04, -0.026]], r: 0.002 } },

  // ---------- nerves (4)
  { id: 'femoral_nerve', lr: true, sys: 'nerves', layer: 4, fid: 'F', shape: { t: 'tube', p: [[0.04, 0.15, -0.042], [0.078, 0.06, -0.012], [0.1, 0.0, 0.045], [0.11, -0.04, 0.058]], r: 0.003 } },
  { id: 'obturator_nerve', lr: true, sys: 'nerves', layer: 4, fid: 'F', shape: { t: 'tube', p: [[0.034, 0.14, -0.046], [0.06, 0.04, -0.03], [0.066, -0.02, 0.03]], r: 0.002 } },
  { id: 'genitofemoral_nerve', lr: true, sys: 'nerves', layer: 4, fid: 'F', shape: { t: 'tube', p: [[0.046, 0.16, -0.022], [0.07, 0.07, 0.0], [0.08, 0.02, 0.062]], r: 0.0015 } },
  { id: 'pudendal_nerve', lr: true, sys: 'nerves', layer: 4, fid: 'F', shape: { t: 'tube', p: [[0.03, 0.01, -0.084], [0.055, -0.03, -0.058], [0.05, -0.065, -0.02], [0.02, -0.08, 0.03]], r: 0.002 } },
  { id: 'sciatic_nerve', lr: true, sys: 'nerves', layer: 4, fid: 'F', shape: { t: 'tube', p: [[0.04, 0.02, -0.085], [0.09, -0.02, -0.065], [0.11, -0.12, -0.05]], r: 0.0055 } },
  { id: 'superior_gluteal_nerve', lr: true, sys: 'nerves', layer: 4, fid: 'F', level: 'detail', shape: { t: 'tube', p: [[0.04, 0.045, -0.085], [0.1, 0.055, -0.085]], r: 0.0022 } },
  { id: 'iliohypogastric_nerve', lr: true, sys: 'nerves', layer: 4, fid: 'F', level: 'detail', shape: { t: 'tube', p: [[0.04, 0.2, -0.042], [0.12, 0.12, 0.0], [0.08, 0.05, 0.072]], r: 0.0015 } },
  { id: 'sacral_plexus', lr: true, sys: 'nerves', layer: 4, fid: 'M', shape: { t: 'ell', c: [0.036, 0.02, -0.08], r: [0.012, 0.025, 0.005], rot: [-0.4, 0, 0] } },
];
