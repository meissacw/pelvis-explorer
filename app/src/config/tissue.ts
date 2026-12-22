import type { SystemId } from '../data/contract';

/**
 * Illustration look: how each kind of tissue is painted. One tiling texture and one shader serve every part;
 * these numbers are the only difference between bone, muscle, bowel and so on.
 * Surface detail is decorative. It is not measured anatomy.
 */
export interface Tissue {
  /** metres covered by one texture tile: across the fibres, along the fibres (equal when there are no fibres) */
  tile: [number, number];
  /** colour variation */ mottle: number;
  /** visible fibre strands (needs the _FIB attribute: muscles and ligaments) */ fibre: number;
  /** fine surface vessels */ vessels: number;
  /** relief height in metres */ bump: number;
  roughness: number;
  /** how far light bleeds past the shadow edge, per channel */ wrap: [number, number, number];
  /** colour of creases */ crease: string;
}

const SOFT: [number, number, number] = [0.42, 0.2, 0.16];
export const TISSUES = {
  bone: { tile: [0.055, 0.055], mottle: 0.2, fibre: 0, vessels: 0, bump: 0.0005, roughness: 0.62, wrap: [0.2, 0.15, 0.1], crease: '#A9794A' },
  cartilage: { tile: [0.03, 0.03], mottle: 0.1, fibre: 0, vessels: 0, bump: 0.0002, roughness: 0.42, wrap: [0.25, 0.25, 0.25], crease: '#7F8C94' },
  muscle: { tile: [0.026, 0.1], mottle: 0.12, fibre: 0.5, vessels: 0, bump: 0.00055, roughness: 0.47, wrap: [0.34, 0.12, 0.1], crease: '#5A1616' },
  ligament: { tile: [0.02, 0.09], mottle: 0.08, fibre: 0.34, vessels: 0, bump: 0.0003, roughness: 0.4, wrap: [0.3, 0.24, 0.2], crease: '#94785C' },
  membrane: { tile: [0.05, 0.12], mottle: 0.16, fibre: 0.12, vessels: 0.35, bump: 0.0001, roughness: 0.38, wrap: [0.3, 0.24, 0.2], crease: '#94785C' },
  organ: { tile: [0.06, 0.06], mottle: 0.2, fibre: 0, vessels: 0.55, bump: 0.00035, roughness: 0.36, wrap: SOFT, crease: '#8C2F33' },
  ovary: { tile: [0.03, 0.03], mottle: 0.24, fibre: 0, vessels: 0.45, bump: 0.0004, roughness: 0.4, wrap: SOFT, crease: '#A5594C' },
  skin: { tile: [0.022, 0.022], mottle: 0.14, fibre: 0, vessels: 0, bump: 0.0002, roughness: 0.56, wrap: SOFT, crease: '#8F3F3A' },
  vessel: { tile: [0.03, 0.03], mottle: 0.12, fibre: 0, vessels: 0, bump: 0.0001, roughness: 0.3, wrap: [0.3, 0.12, 0.12], crease: '#3A1220' },
  nerve: { tile: [0.02, 0.02], mottle: 0.12, fibre: 0, vessels: 0, bump: 0.0002, roughness: 0.42, wrap: [0.3, 0.24, 0.1], crease: '#A87420' },
} satisfies Record<string, Tissue>;

const BY_SYSTEM: Record<SystemId, keyof typeof TISSUES> = {
  bones: 'bone', ligaments: 'ligament', muscles: 'muscle', reproductive: 'organ', urinary: 'organ', digestive: 'organ',
  arteries: 'vessel', veins: 'vessel', nerves: 'nerve',
};

const BY_PART: Record<string, keyof typeof TISSUES> = {
  disc_l5_s1: 'cartilage', interpubic_disc: 'cartilage', broad_lig: 'membrane', obturator_membrane: 'membrane', perineal_membrane: 'membrane', tendinous_arch_levator: 'ligament',
  ovary: 'ovary', labium_majus: 'skin', labium_minus: 'skin', clitoris_glans: 'skin', ureter: 'skin', urethra: 'skin',
};

/** `ovary_l` → `ovary`: both sides share one entry. */
export const sideless = (id: string) => id.replace(/_[lr](?=_|$)/, '');
export const tissueOf = (id: string, system: SystemId): Tissue => TISSUES[BY_PART[sideless(id)] ?? BY_SYSTEM[system]];
