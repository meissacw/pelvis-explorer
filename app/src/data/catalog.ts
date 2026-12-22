import type { ContentEntry, ContentFile, InsideText, LayerId, Structure, StructuresFile, SystemId } from './contract';
import { SYSTEM_NAMES, SYSTEM_ORDER } from '../config/palette';
import { sideless } from '../config/tissue';

/** Default UI strings; content/en.json `ui` overrides any of these. */
export const UI_DEFAULTS: Record<string, string> = {
  'app.title': 'Pelvis Explorer',
  'app.tagline': 'Educational anatomy model',
  'badge.fitted': 'Approximate shape',
  'badge.modelled': 'Simplified drawing',
  'badge.why.fitted': 'This part comes from a male anatomy model that we reshaped by computer to fit this female pelvis. Its position is right, but its exact shape may differ from a real body.',
  'badge.why.modelled': 'No open 3D scan of this part exists, so we drew it ourselves from anatomy references. Its position and connections are right; its shape is simplified.',
  'about.hollow': 'You can cut the organs and bones open to see inside. The insides are drawn from typical textbook proportions, not measured from a scan.',
  'about.review': 'This model and its text have not been clinically reviewed. Use it for learning, not for diagnosis or treatment.',
  'hint.tap': 'Tap a part to learn about it',
  'hint.drag': 'Drag to turn · pinch or scroll to zoom',
  'hint.tours': 'Want a guided start? Try a tour',
  'empty.card': 'Tap any part of the model, or search for one, to learn about it.',
  'content.missing': 'A description for this part is being written.',
};

export function humanize(id: string): string {
  let side = '';
  let base = id;
  const m = /_(l|r)(?=_|$)/.exec(id);
  if (m) { side = m[1] === 'l' ? ' (left)' : ' (right)'; base = id.slice(0, m.index) + id.slice(m.index + 2); }
  const words = base.replace(/_lig\b/g, '_ligament').replace(/^ant_/, 'anterior_').replace(/^post_/, 'posterior_').replace(/^ivc_/, 'inferior_vena_cava_').split('_');
  const s = words.join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1) + side;
}

export class Catalog {
  readonly structures: Structure[];
  readonly byId = new Map<string, Structure>();
  readonly children = new Map<string, Structure[]>();
  readonly meshes: Structure[];
  private meshCache = new Map<string, string[]>();

  constructor(readonly file: StructuresFile, readonly content: ContentFile | null) {
    this.structures = file.structures;
    for (const s of this.structures) this.byId.set(s.id, s);
    for (const s of this.structures) {
      if (s.parent) {
        if (!this.children.has(s.parent)) this.children.set(s.parent, []);
        this.children.get(s.parent)!.push(s);
      }
    }
    this.meshes = this.structures.filter((s) => s.kind === 'mesh');
  }

  get(id: string): Structure | undefined { return this.byId.get(id); }

  /** All mesh ids under (and including) an id. */
  meshesOf(id: string): string[] {
    const hit = this.meshCache.get(id);
    if (hit) return hit;
    const s = this.byId.get(id);
    let out: string[] = [];
    if (s?.kind === 'mesh') out = [id];
    else for (const c of this.children.get(id) ?? []) out = out.concat(this.meshesOf(c.id));
    this.meshCache.set(id, out);
    return out;
  }

  /** Root-first chain of ancestors (excluding the id itself). */
  ancestors(id: string): string[] {
    const out: string[] = [];
    let p = this.byId.get(id)?.parent ?? null;
    while (p) { out.unshift(p); p = this.byId.get(p)?.parent ?? null; }
    return out;
  }

  isWithin(meshId: string, selectionId: string | null): boolean {
    if (!selectionId) return false;
    return meshId === selectionId || this.ancestors(meshId).includes(selectionId);
  }

  entry(id: string): ContentEntry | null { return this.content?.structures[id] ?? null; }

  /** Everyday name first (UX: common name first, medical name second). */
  name(id: string): string {
    const e = this.entry(id);
    if (e) return e.everydayName || e.title;
    const a = this.regionAnchor(id);
    if (a) return (a.everydayName || a.title) + this.sideSuffix(id);
    return humanize(id);
  }

  medicalName(id: string): string {
    const e = this.entry(id);
    if (e) return e.title;
    const a = this.regionAnchor(id);
    if (a) return a.title + this.sideSuffix(id);
    return humanize(id);
  }

  private sideSuffix(id: string): string {
    const s = this.byId.get(id)?.side;
    return s === 'left' ? ' (left)' : s === 'right' ? ' (right)' : '';
  }

  /** R4: a region mesh (e.g. fallopian_tube_l_ampulla) may be named by its parent's content anchor (fallopian_tube_l#ampulla). */
  private regionAnchor(id: string): { title: string; everydayName?: string } | null {
    const p = this.byId.get(id)?.parent;
    if (!p || !id.startsWith(p + '_')) return null;
    return this.content?.anchors?.[`${p}#${id.slice(p.length + 1)}`] ?? null;
  }

  anchorName(id: string, anchor: string): string {
    const a = this.content?.anchors?.[`${id}#${anchor}`];
    return a?.everydayName || a?.title || humanize(anchor);
  }

  /** Name and one-line text of a layer inside a part, or null when the content has none. */
  insideText(meshId: string, layer: LayerId): InsideText | null { return this.content?.insides?.[sideless(meshId)]?.[layer] ?? null; }

  /** Named layers inside a part or group, each listed once. */
  insideList(id: string): { mesh: string; layer: LayerId; text: InsideText }[] {
    const seen = new Set<string>();
    const out: { mesh: string; layer: LayerId; text: InsideText }[] = [];
    for (const m of this.meshesOf(id)) for (const layer of this.byId.get(m)?.inside ?? []) {
      const text = this.insideText(m, layer);
      if (text && !seen.has(text.title)) { seen.add(text.title); out.push({ mesh: m, layer, text }); }
    }
    return out;
  }

  searchTerms(id: string): string[] {
    const e = this.entry(id);
    return [this.name(id), this.medicalName(id), ...(e?.synonyms ?? []), humanize(id)];
  }

  systemName(sys: SystemId): string { return this.content?.systems[sys]?.name ?? SYSTEM_NAMES[sys]; }

  get systems(): SystemId[] { return SYSTEM_ORDER.filter((s) => this.file.systems.includes(s)); }

  ui(key: string): string { return this.content?.ui[key] ?? UI_DEFAULTS[key] ?? key; }

  /** Badge text from fidelity — never hand-entered (M3). */
  badge(id: string): { text: string; why: string } | null {
    const s = this.byId.get(id);
    if (!s || s.fidelity === 'atlas') return null;
    return { text: this.ui(`badge.${s.fidelity}`), why: this.ui(`badge.why.${s.fidelity}`) };
  }
}
