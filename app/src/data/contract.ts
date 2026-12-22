/** Types for the data contract — mirrors schemas/*.schema.json (ARCHITECTURE.md §3). */
export type SystemId = 'bones' | 'ligaments' | 'muscles' | 'reproductive' | 'urinary' | 'digestive' | 'arteries' | 'veins' | 'nerves';
export type Vec3 = [number, number, number];
export type VisState = 'shown' | 'ghost' | 'hidden';
export type Fidelity = 'atlas' | 'fitted' | 'modelled';

/** Layers a cut can show inside a part: its own tissue, a hollow space, and up to three inner tissues. */
export type LayerId = 'main' | 'cavity' | 'core' | 'core2' | 'core3';

export interface Structure {
  id: string;
  kind: 'mesh' | 'group';
  parent: string | null;
  system: SystemId;
  side: 'left' | 'right' | 'midline';
  layer: 1 | 2 | 3 | 4 | 5;
  level: 'core' | 'detail';
  defaultState: VisState;
  fidelity: Fidelity;
  source: 'hra' | 'zanatomy' | 'project';
  fitError: number | null;
  closed: boolean | null;
  /** open sheet (broad ligament, perineal membrane): no cut cap, not a quiz target */
  sheet?: boolean;
  /** layers inside the part (absent = one solid tissue) */
  inside?: LayerId[];
  /** the hollow space opens to the outside, so its wall can be seen without a cut */
  insideOpen?: boolean;
  tris: number;
  bounds: { center: Vec3; radius: number };
  labelAnchors: { name: string; p: Vec3 }[];
  neighbours: string[];
  taId?: string | null;
  uberon?: string | null;
}

export interface StructuresFile {
  schema: 1;
  version: string;
  units: 'm';
  up: '+Y';
  model: { file: string; bytes: number; tris: number; lazyFiles?: { file: string; systems: SystemId[] }[] };
  systems: SystemId[];
  structures: Structure[];
  attributions: Record<string, { title: string; license: string; url: string; note?: string }>;
}

export interface ContentEntry {
  title: string;
  everydayName: string;
  synonyms: string[];
  pronunciation?: string;
  whatItDoes: string;
  whereItIs: string;
  funFact?: string;
  references: { title: string; url?: string }[];
  reviewStatus: 'draft' | 'checked';
}

export interface InsideText { title: string; everydayName: string; text?: string }

export interface ContentFile {
  lang: string;
  ui: Record<string, string>;
  systems: Record<string, { name: string; description?: string }>;
  structures: Record<string, ContentEntry>;
  anchors?: Record<string, { title: string; everydayName?: string }>;
  /** names of the layers inside a part, keyed by id without its side: insides.ovary.core2 */
  insides?: Record<string, Partial<Record<LayerId, InsideText>>>;
}

export type CameraSpec = 'front' | 'side' | 'top' | 'below' | 'focus' | { pos: Vec3; target: Vec3 };
export type ClipPlane = 'sagittal' | 'coronal' | 'axial' | 'axialUp';

/** Same shape as the URL hash and tour steps. */
export interface ViewState {
  select?: string | null;
  fade?: boolean;
  peel?: 0 | 1 | 2 | 3;
  hideBones?: boolean;
  clip?: { plane: ClipPlane; offset: number } | null;
  camera?: CameraSpec;
  show?: string[];
  hide?: string[];
  highlight?: string[];
}

export interface Tour {
  id: string;
  title: string;
  summary?: string;
  steps: { caption: string; state: ViewState }[];
}

export interface QuizConfig {
  roundSize: number;
  modes: ('findIt' | 'nameIt')[];
  eligible: { fidelity: Fidelity[]; minDiameterMm: number; requireClosed: boolean; level: ('core' | 'detail')[] };
  nameIt: { choices: number; distractors: 'sameSystem' | 'any' };
  include: string[];
  exclude: string[];
}
