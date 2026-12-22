import type { ClipPlane, LayerId, SystemId } from '../data/contract';
import { sideless } from './tissue';

/** Pattern drawn on a cut face. Decorative, like the surface detail: not measured anatomy. */
export const CUT_KIND = { plain: 0, bundles: 1, spongy: 2, compact: 3, wet: 4, striped: 5 } as const;
type Kind = keyof typeof CUT_KIND;
type Face = [colour: string, kind: Kind];

/** What a part looks like inside. `main` is its own tissue; the others exist where the model has those layers. */
export interface Inside {
  main: Face;
  /** wall of the hollow space */ cavity?: string;
  core?: Face;
  core2?: Face;
  core3?: Face;
  /** cut that shows this part best */ plane?: ClipPlane;
}

const SYSTEM: Record<SystemId, Inside> = {
  bones: { main: ['#EFE3C6', 'compact'], core: ['#E3C79C', 'spongy'] },
  ligaments: { main: ['#E6DCC4', 'striped'] },
  muscles: { main: ['#9C3630', 'bundles'] },
  reproductive: { main: ['#CC8078', 'plain'] },
  urinary: { main: ['#D39C80', 'plain'], cavity: '#EDC0A8' },
  digestive: { main: ['#BF7A68', 'plain'], cavity: '#E2A595' },
  arteries: { main: ['#E3A097', 'plain'], core: ['#8C1217', 'wet'], plane: 'axial' },
  veins: { main: ['#A9B2D6', 'plain'], core: ['#4C1730', 'wet'], plane: 'axial' },
  nerves: { main: ['#F3E2A0', 'plain'] },
};

const uterus: Inside = { main: ['#C46C66', 'striped'], cavity: '#B8343C', core: ['#A8242F', 'plain'], plane: 'sagittal' };
const PARTS: Record<string, Inside> = {
  uterus_fundus: uterus, uterus_body: uterus,
  uterus_cervix: { main: ['#DDA59C', 'plain'], cavity: '#C9545A', plane: 'sagittal' },
  vagina: { main: ['#C9767C', 'plain'], cavity: '#E09AA0', plane: 'sagittal' },
  ovary: { main: ['#E9C3AB', 'plain'], core: ['#C46258', 'plain'], core2: ['#F4E7C8', 'wet'], core3: ['#E5B23A', 'striped'], plane: 'sagittal' },
  fallopian_tube_isthmus: { main: ['#C9695F', 'plain'], cavity: '#E9A49A', plane: 'sagittal' },
  fallopian_tube_ampulla: { main: ['#C9695F', 'plain'], cavity: '#E9A49A', plane: 'axial' },
  bladder: { main: ['#CB8468', 'bundles'], cavity: '#F0C2A9', plane: 'sagittal' },
  bladder_trigone: { main: ['#C9775F', 'plain'], plane: 'sagittal' },
  urethra: { main: ['#CF9072', 'plain'], cavity: '#EDB8A2', plane: 'sagittal' },
  ureter: { main: ['#D9A56C', 'plain'], cavity: '#EFC9A0', plane: 'axial' },
  kidney: { main: ['#A9544A', 'plain'], core: ['#7A2A2C', 'striped'], core2: ['#EBCF94', 'plain'], plane: 'coronal' },
  rectum: { main: ['#B5685A', 'plain'], cavity: '#DE9A8C', plane: 'sagittal' },
  anal_canal: { main: ['#A95A50', 'plain'], cavity: '#D98C82', plane: 'sagittal' },
  sigmoid_colon: { main: ['#BC7664', 'plain'], cavity: '#E2A290', plane: 'coronal' },
  small_intestine: { main: ['#C98A78', 'plain'], cavity: '#EAB3A0', plane: 'coronal' },
  disc_l5_s1: { main: ['#CBD3CF', 'striped'], core: ['#A9C4CC', 'wet'], plane: 'sagittal' },
  interpubic_disc: { main: ['#CBD3CF', 'plain'] },
  sacrum: { ...SYSTEM.bones, plane: 'sagittal' }, coccyx: { ...SYSTEM.bones, plane: 'sagittal' }, vertebra_l5: { ...SYSTEM.bones, plane: 'sagittal' },
  ilium: { ...SYSTEM.bones, plane: 'coronal' }, ischium: { ...SYSTEM.bones, plane: 'coronal' }, pubis: { ...SYSTEM.bones, plane: 'coronal' },
  femur: { ...SYSTEM.bones, plane: 'coronal' },
};

export const insideOf = (id: string, system: SystemId): Inside => PARTS[sideless(id)] ?? SYSTEM[system];

export const LAYERS: LayerId[] = ['cavity', 'core', 'core2', 'core3', 'main'];

/**
 * Tissue on each side of a surface, by the tag the model stores per vertex (pipeline/stages/45_insides.py).
 * [side the surface faces, side behind it]; null = open space outside the part.
 */
export const TAG_SIDES: Record<number, [LayerId | null, LayerId]> = {
  0: ['cavity', 'main'], 2: ['core', 'main'], 4: ['cavity', 'core'], 6: ['core2', 'main'], 8: ['core3', 'main'], 12: [null, 'core'], 15: [null, 'main'],
};

/** Order in which parts get inside labels when "Labels" is on during a cut. */
export const LABEL_FIRST = ['uterus_body', 'uterus_cervix', 'bladder', 'vagina', 'rectum', 'sacrum', 'ovary_l', 'ovary_r', 'urethra', 'anal_canal', 'kidney_l', 'kidney_r', 'femur_l', 'disc_l5_s1', 'ilium_l', 'pubis_l', 'aorta_terminal', 'sigmoid_colon'];
