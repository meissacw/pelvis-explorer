import * as THREE from 'three';

export interface LabelSpec {
  key: string;
  text: string;
  p: THREE.Vector3; // world anchor on the surface
  owner: string[]; // mesh ids that "are" this label (for the occlusion test)
  primary?: boolean; // selected structure label
}

interface LabelEl { el: HTMLDivElement; line: SVGLineElement; dot: SVGCircleElement; occluded: boolean; spec: LabelSpec }

/**
 * DOM label layer + SVG leader lines (ARCHITECTURE.md §5). Positions update only when the engine renders;
 * occlusion is tested by a throttled BVH ray per label.
 */
export class Labels {
  private els = new Map<string, LabelEl>();
  private svg: SVGSVGElement;
  private lastOcclusion = 0;
  /** the view was drawn since the last occlusion test */
  private stale = false;
  private v = new THREE.Vector3();

  constructor(private root: HTMLElement, private occlusionTest: (spec: LabelSpec) => boolean) {
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'label-lines');
    this.svg.setAttribute('aria-hidden', 'true');
    root.appendChild(this.svg);
  }

  set(specs: LabelSpec[]) {
    const keep = new Set(specs.map((s) => s.key));
    for (const [k, l] of this.els) {
      if (!keep.has(k)) { l.el.remove(); l.line.remove(); l.dot.remove(); this.els.delete(k); }
    }
    for (const s of specs) {
      let l = this.els.get(s.key);
      if (!l) {
        const el = document.createElement('div');
        el.className = 'label';
        el.setAttribute('aria-hidden', 'true');
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('r', '2.5');
        this.svg.append(line, dot);
        this.root.appendChild(el);
        l = { el, line, dot, occluded: false, spec: s };
        this.els.set(s.key, l);
      }
      l.spec = s;
      l.el.textContent = s.text;
      l.el.classList.toggle('primary', !!s.primary);
    }
    this.lastOcclusion = 0;
    this.stale = true;
  }

  update(camera: THREE.Camera, w: number, h: number) {
    const now = performance.now();
    const doOcc = now - this.lastOcclusion > 150;
    if (doOcc) this.lastOcclusion = now;
    this.stale = !doOcc;
    const cx = w / 2;
    const cy = h / 2;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    // primary first so it wins overlap
    const list = [...this.els.values()].sort((a, b) => Number(!!b.spec.primary) - Number(!!a.spec.primary));
    for (const l of list) {
      this.v.copy(l.spec.p).project(camera);
      const behind = this.v.z > 1;
      const x = (this.v.x * 0.5 + 0.5) * w;
      const y = (-this.v.y * 0.5 + 0.5) * h;
      if (doOcc) l.occluded = !l.spec.primary && this.occlusionTest(l.spec);
      let visible = !behind && x > -50 && x < w + 50 && y > -50 && y < h + 50 && !l.occluded;
      // push label outward from the screen centre
      let dx = x - cx;
      let dy = y - cy;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const off = 34;
      const lw = l.el.offsetWidth || 80;
      const lh = l.el.offsetHeight || 22;
      let lx = x + dx * off - (dx < 0 ? lw : 0);
      let ly = y + dy * off - lh / 2;
      lx = Math.max(4, Math.min(w - lw - 4, lx));
      ly = Math.max(4, Math.min(h - lh - 4, ly));
      if (visible && !l.spec.primary) {
        for (const r of placed) {
          if (lx < r.x + r.w && lx + lw > r.x && ly < r.y + r.h && ly + lh > r.y) { visible = false; break; }
        }
      }
      if (visible) placed.push({ x: lx, y: ly, w: lw, h: lh });
      l.el.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px)`;
      l.el.style.visibility = visible ? 'visible' : 'hidden';
      const ex = dx < 0 ? lx + lw : lx;
      const ey = ly + lh / 2;
      l.line.setAttribute('x1', x.toFixed(1)); l.line.setAttribute('y1', y.toFixed(1));
      l.line.setAttribute('x2', ex.toFixed(1)); l.line.setAttribute('y2', ey.toFixed(1));
      l.line.style.visibility = visible ? 'visible' : 'hidden';
      l.dot.setAttribute('cx', x.toFixed(1)); l.dot.setAttribute('cy', y.toFixed(1));
      l.dot.style.visibility = visible ? 'visible' : 'hidden';
    }
  }

  /** One more frame is needed to test the final view; after that nothing is drawn until something changes. */
  get pendingOcclusion(): boolean { return this.stale && this.els.size > 0 && performance.now() - this.lastOcclusion > 150; }
}
