import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import CameraControls from 'camera-controls';
import type { Catalog } from '../data/catalog';
import type { ClipPlane, LayerId, SystemId, Vec3, VisState } from '../data/contract';
import { PALETTES, partColour, SHADE_STEPS, type PaletteId } from '../config/palette';
import { tissueOf } from '../config/tissue';
import { insideOf, TAG_SIDES } from '../config/insides';
import tissueUrl from '../assets/tissue.webp';
import { BUDGETS, ORGANISATIONAL_GROUPS } from '../config/budgets';
import { loadTissueTexture, makeDepthOnly, makeDim, makeGhost, makeNear, makeOutline, makeReveal, makeSolid, paintInside, shade, studioEnvironment, surface } from './materials';
import { Labels, type LabelSpec } from './labels';
import type { MeshVis } from './visibility';

// three-mesh-bvh accelerated raycasting
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

CameraControls.install({
  THREE: {
    Vector2: THREE.Vector2, Vector3: THREE.Vector3, Vector4: THREE.Vector4, Quaternion: THREE.Quaternion,
    Matrix4: THREE.Matrix4, Spherical: THREE.Spherical, Box3: THREE.Box3, Sphere: THREE.Sphere,
    Raycaster: THREE.Raycaster,
  },
});

export type Preset = 'front' | 'side' | 'top' | 'below';

interface Entry {
  id: string;
  mesh: THREE.Mesh;
  solid: THREE.MeshStandardMaterial;
  base: THREE.Color;
  state: VisState;
  pickable: boolean;
  system: SystemId;
  outline?: THREE.Mesh;
  /** triangles of the outer surface come first; how many index entries they take */
  outerCount?: number;
  near?: THREE.MeshStandardMaterial;
  nearDepth?: THREE.Mesh;
  reveal?: THREE.Mesh;
  /** fade-others ghost (hidden while the camera is inside it) */
  fadeGhost?: boolean;
}

/** metres: pipeline/stages/50_export.py stores _FIB divided by this (FIB_SCALE) */
const FIB_SCALE = 0.25;
/** key light direction in camera space (upper left, behind the viewer) */
const KEY_DIR = new THREE.Vector3(-0.45, 0.62, 0.8).normalize();

const PRESET_ANGLES: Record<Preset, [number, number]> = { front: [0, Math.PI / 2], side: [Math.PI / 2, Math.PI / 2], top: [0, 0.02], below: [0, Math.PI - 0.02] };

export interface EngineOptions {
  reducedMotion: boolean;
}

/** Imperative 3D engine. The UI talks to it only through the store binding (bind.ts). */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: CameraControls;
  readonly labels: Labels;
  private entries = new Map<string, Entry>();
  private root = new THREE.Group();
  private ghostFade: THREE.ShaderMaterial;
  private ghostBone: THREE.ShaderMaterial;
  private ghostSys = new Map<SystemId, THREE.ShaderMaterial>();
  private dim = makeDim();
  private depthOnly = makeDepthOnly();
  private key = new THREE.DirectionalLight(0xfff1e2, 2.5);
  private fill = new THREE.DirectionalLight(0xdfe9ff, 0.5);
  private caster: THREE.Mesh | null = null;
  private casterStart = new Map<string, number>();
  private casterKey = '-';
  /** false on weak devices: they never draw shadows */
  private shadowsOk = true;
  private modelSphere = new THREE.Sphere(new THREE.Vector3(), 0.3);
  private outlineSel: THREE.ShaderMaterial;
  private outlineHover: THREE.ShaderMaterial;
  private resolution = new THREE.Vector2(1, 1);
  private needsRender = true;
  private timer = new THREE.Timer();
  private raycaster = new THREE.Raycaster();
  private clipPlane = new THREE.Plane();
  private clipOn = false;
  private homeSphere = new THREE.Sphere(new THREE.Vector3(), 0.2);
  private homeBox = new THREE.Box3();
  private modelBox = new THREE.Box3();
  private spinLeft = 0;
  private pulseUntil = 0;
  private pulseIds: string[] = [];
  private selectedIds: string[] = [];
  private hoverId: string | null = null;
  private frameTimes: number[] = [];
  private tier = 0;
  lowQuality = false;
  /** tests (SwiftShader) disable adaptive quality so screenshots are deterministic */
  adaptiveOff = typeof location !== 'undefined' && location.search.includes('test') && !location.search.includes('adaptive');
  private fullRatio = 1;
  private slowMedian = 0;
  private stillAt = 0;
  private resizeObs: ResizeObserver;
  reducedMotion: boolean;
  onRender?: () => void;

  constructor(private canvas: HTMLCanvasElement, labelRoot: HTMLElement, private cat: Catalog, opts: EngineOptions) {
    this.reducedMotion = opts.reducedMotion;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const weak = (nav.deviceMemory !== undefined && nav.deviceMemory <= 4) || (navigator.hardwareConcurrency || 8) <= 4;
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak, powerPreference: 'high-performance', alpha: false });
    this.fullRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
    this.renderer.setPixelRatio(this.fullRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.info.autoReset = true;

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.005, 20);
    this.scene.add(this.camera);
    this.scene.add(this.root);

    // Lighting: studio reflections (made at start-up, no download) + key light with shadows + cool fill, both following the camera
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5a55, 0.45));
    this.scene.environment = studioEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.5;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.shadowsOk = !weak;
    this.key.castShadow = this.shadowsOk;
    this.key.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
    this.key.shadow.radius = 4;
    this.key.shadow.intensity = 0.75;
    this.scene.add(this.key, this.key.target, this.fill, this.fill.target);

    // fade-others context (R-moderator): far parts = faint silhouette only; bones = light ghost for orientation
    this.ghostFade = makeGhost(new THREE.Color(0x9aa0a8), 0.08, 0.03, 5);
    this.ghostBone = makeGhost(new THREE.Color(0xe9e3d3), 0.13, 0.25, 2.5);
    this.outlineSel = makeOutline(2.5, new THREE.Color(0xffffff), this.resolution);
    this.outlineHover = makeOutline(1.25, new THREE.Color(0xffffff), this.resolution);

    this.controls = new CameraControls(this.camera, canvas);
    this.controls.smoothTime = 0.25;
    this.controls.draggingSmoothTime = 0.08;
    this.controls.dollyToCursor = true;
    this.controls.infinityDolly = false;
    this.controls.mouseButtons.left = CameraControls.ACTION.ROTATE;
    this.controls.mouseButtons.right = CameraControls.ACTION.TRUCK;
    this.controls.mouseButtons.wheel = CameraControls.ACTION.DOLLY;
    this.controls.touches.one = CameraControls.ACTION.TOUCH_ROTATE;
    this.controls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;
    this.controls.touches.three = CameraControls.ACTION.TOUCH_TRUCK;
    this.controls.addEventListener('controlstart', () => { this.spinLeft = 0; this.atHome = null; });
    this.controls.addEventListener('update', () => { this.needsRender = true; });

    this.labels = new Labels(labelRoot, (spec) => this.isOccluded(spec));

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  // ------------------------------------------------------------------ loading
  async load(bytes: ArrayBuffer): Promise<void> {
    // surface detail is optional: without the texture the parts are drawn plain
    const detail = loadTissueTexture(tissueUrl, Math.min(4, this.renderer.capabilities.getMaxAnisotropy()))
      .then((t) => { surface.uTissue.value = t; surface.uDetail.value = this.lowQuality ? 0 : 1; })
      .catch((e) => console.warn('[pelvis] surface texture not loaded:', e));
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(bytes, '');
    gltf.scene.updateMatrixWorld(true);
    const found: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) found.push(o as THREE.Mesh);
    });
    for (const m of found) {
      // id: node name = id (extras.id as backup). GLTFLoader may put the name on the parent node for multi-primitive meshes.
      const id = (m.userData?.id as string) || (m.parent?.userData?.id as string) || m.name;
      const s = this.cat.get(id);
      if (!s || s.kind !== 'mesh') { console.warn('[pelvis] GLB node without structure entry:', id); continue; }
      const geo = this.bakeGeometry(m);
      const mesh = new THREE.Mesh(geo);
      mesh.name = id;
      mesh.userData.id = id;
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      this.entries.set(id, { id, mesh, solid: null as unknown as THREE.MeshStandardMaterial, base: new THREE.Color(), state: 'shown', pickable: true, system: s.system });
      if (s.inside && !s.insideOpen) this.entries.get(id)!.outerCount = geo.userData.outerCount;
    }
    this.showInsides();
    const missing = this.cat.meshes.filter((s) => !this.entries.has(s.id)).map((s) => s.id);
    if (missing.length) console.warn('[pelvis] structures without GLB node:', missing);

    // home view = bones (the pelvis itself); fallback all
    const box = new THREE.Box3();
    for (const e of this.entries.values()) if (e.system === 'bones') box.expandByObject(e.mesh);
    if (box.isEmpty()) box.setFromObject(this.root);
    box.getBoundingSphere(this.homeSphere);
    this.homeBox.copy(box);
    this.modelBox.setFromObject(this.root);
    this.modelBox.getBoundingSphere(this.modelSphere);
    this.fitShadow();
    this.makeCaster();
    await detail;
    this.controls.minDistance = 0.04;
    this.controls.maxDistance = this.homeSphere.radius * 8;
    this.setPalette('illustration');
    this.view('front', false);
    this.needsRender = true;
  }

  /** Dequantise (KHR_mesh_quantization) + bake world transform, build BVH. */
  private bakeGeometry(src: THREE.Mesh): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const pos = src.geometry.getAttribute('position');
    const nor = src.geometry.getAttribute('normal');
    const p = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { p[i * 3] = pos.getX(i); p[i * 3 + 1] = pos.getY(i); p[i * 3 + 2] = pos.getZ(i); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    if (nor) {
      const n = new Float32Array(nor.count * 3);
      for (let i = 0; i < nor.count; i++) { n[i * 3] = nor.getX(i); n[i * 3 + 1] = nor.getY(i); n[i * 3 + 2] = nor.getZ(i); }
      g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    }
    // baked by the pipeline: openness of creases + fibre axis weight; straightened fibre coordinates (muscles, ligaments)
    const copy = (from: string, to: string, size: number, scale: number, fallback: number) => {
      const a = src.geometry.getAttribute(from);
      const v = new Float32Array(pos.count * size).fill(fallback);
      if (a) for (let i = 0; i < pos.count; i++) for (let c = 0; c < size; c++) v[i * size + c] = a.getComponent(i, c) * scale;
      g.setAttribute(to, new THREE.BufferAttribute(v, size));
    };
    copy('_shade', 'aShade', 2, 1, 1);
    copy('_fib', 'aFib', 3, FIB_SCALE, 0);
    if (src.geometry.index) g.setIndex(src.geometry.index);
    if (g.index) this.outerFirst(g);
    g.applyMatrix4(src.matrixWorld);
    if (!nor) g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundsTree({ indirect: true }); // keeps the triangle order: outer surface first
    return g;
  }

  /** Sort the triangles so the outer surface can be drawn alone while nothing is cut. */
  private outerFirst(g: THREE.BufferGeometry) {
    const idx = g.index!;
    const shade = g.getAttribute('aShade');
    const outer: number[] = []; const inner: number[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      const list = shade.getY(idx.getX(i)) * 15 > 11 ? outer : inner;
      list.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
    }
    g.userData.outerCount = outer.length;
    g.setIndex(outer.concat(inner));
  }

  /** The outer surface alone (shares the vertex data): outlines must not trace the inner layers. */
  private outerGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
    if (!g.index || g.userData.outerCount === g.index.count) return g;
    const o = new THREE.BufferGeometry();
    for (const n of ['position', 'normal']) o.setAttribute(n, g.getAttribute(n));
    o.setIndex(new THREE.BufferAttribute((g.index.array as Uint32Array).slice(0, g.userData.outerCount), 1));
    o.boundingSphere = g.boundingSphere;
    return o;
  }

  /** Inner surfaces are drawn only while cutting (parts whose hollow space opens to the outside always show theirs). */
  private showInsides() {
    for (const e of this.entries.values()) if (e.outerCount) e.mesh.geometry.setDrawRange(0, this.clipOn ? Infinity : e.outerCount);
  }

  // ------------------------------------------------------------------ appearance
  setPalette(id: PaletteId) {
    const pal = PALETTES[id];
    const counters = new Map<string, number>();
    for (const s of this.cat.meshes) {
      const e = this.entries.get(s.id);
      if (!e) continue;
      // shade alternates within a parent/system so neighbouring parts differ (both sides get the same shade)
      const key = s.parent ?? s.system;
      const base = s.id.replace(/_[lr]$/, '');
      const ck = `${key}|${base}`;
      if (!counters.has(ck)) counters.set(ck, [...counters.keys()].filter((k) => k.startsWith(key + '|')).length);
      const idx = counters.get(ck)!;
      // natural colours already differ between organs, so neighbours need only a slight step there
      const c = shade(partColour(id, s.id, s.system), SHADE_STEPS[idx % SHADE_STEPS.length] * (id === 'illustration' ? 0.35 : 1));
      e.base.copy(c);
      if (!e.solid) e.solid = makeSolid(c, s.closed === true && !s.sheet, tissueOf(s.id, s.system), !!s.inside);
      else e.solid.color.copy(c);
      paintInside(e.solid, c, insideOf(s.id, s.system), id === 'illustration');
    }
    for (const [sys, hex] of Object.entries(pal) as [SystemId, string][]) {
      const g = this.ghostSys.get(sys);
      if (g) g.uniforms.uColor.value.set(hex);
      else this.ghostSys.set(sys, makeGhost(new THREE.Color(hex), 0.22));
    }
    this.refreshMaterials();
  }

  setTheme(bg: string, outline: string) {
    this.scene.background = new THREE.Color(bg);
    this.outlineSel.uniforms.uColor.value.set(outline);
    this.outlineHover.uniforms.uColor.value.set(outline);
    this.needsRender = true;
  }

  applyVisibility(vis: Map<string, MeshVis>) {
    for (const [id, v] of vis) {
      const e = this.entries.get(id);
      if (!e) continue;
      e.state = v.state;
      e.pickable = v.pickable;
    }
    this.refreshMaterials();
  }

  setLowQuality(on: boolean) {
    this.lowQuality = on;
    surface.uDetail.value = on || !surface.uTissue.value ? 0 : 1;
    this.key.castShadow = this.shadowsOk && !on;
    this.refreshMaterials();
  }

  /** One merged mesh throws every shadow, so shadows cost one draw call instead of one per part. */
  private makeCaster() {
    const list = [...this.entries.values()];
    const count = list.reduce((n, e) => n + e.mesh.geometry.getAttribute('position').count, 0);
    const pos = new Float32Array(count * 3);
    let v = 0;
    for (const e of list) {
      const p = e.mesh.geometry.getAttribute('position');
      pos.set(p.array as Float32Array, v * 3);
      this.casterStart.set(e.id, v);
      v += p.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.boundingSphere = this.modelSphere.clone();
    this.caster = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ shadowSide: THREE.DoubleSide }));
    this.caster.castShadow = true;
    this.caster.raycast = () => {};
    // drawn only into the shadow map: the normal pass sees an empty range
    this.caster.onBeforeShadow = () => g.setDrawRange(0, Infinity);
    this.caster.onAfterShadow = () => g.setDrawRange(0, 0);
    g.setDrawRange(0, 0);
    this.scene.add(this.caster);
    this.updateCaster();
  }

  /** Only solid parts throw shadows; none while cutting, or removed halves would darken what is left. */
  private updateCaster() {
    if (!this.caster) return;
    const on = this.clipOn ? [] : [...this.entries.values()].filter((e) => e.state === 'shown');
    const key = on.map((e) => e.id).join();
    if (key === this.casterKey) return;
    this.casterKey = key;
    const idx = new Uint32Array(on.reduce((n, e) => n + (e.mesh.geometry.index?.count ?? 0), 0));
    let k = 0;
    for (const e of on) {
      const src = e.mesh.geometry.index;
      const start = this.casterStart.get(e.id)!;
      if (src) for (let i = 0; i < src.count; i++) idx[k++] = src.getX(i) + start;
    }
    this.caster.geometry.dispose(); // frees the old index on the GPU
    this.caster.geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    this.caster.visible = k > 0;
  }

  /** The shadow camera covers the whole model once; it only turns with the view. */
  private fitShadow() {
    const r = this.modelSphere.radius;
    Object.assign(this.key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: r * 0.2, far: r * 4 });
    this.key.shadow.camera.updateProjectionMatrix();
    this.key.shadow.normalBias = r * 0.004;
    this.key.shadow.bias = -0.0004;
  }

  /** Lights keep their place relative to the viewer, so the side being looked at is always lit. */
  private aimLights() {
    const { center, radius } = this.modelSphere;
    this.key.target.position.copy(center);
    this.key.position.copy(KEY_DIR).applyQuaternion(this.camera.quaternion).multiplyScalar(radius * 2).add(center);
    this.fill.target.position.copy(center);
    this.fill.position.set(0.8, -0.1, 0.5).applyQuaternion(this.camera.quaternion).multiplyScalar(radius * 2).add(center);
  }

  /** Meshes next to the selection: neighbours of the selected meshes and of their parent group. */
  private neighbourMeshes(sel: Set<string>): Set<string> {
    const ids = new Set<string>();
    for (const m of sel) {
      const s = this.cat.get(m);
      if (!s) continue;
      for (const n of s.neighbours) ids.add(n);
      const p = s.parent ? this.cat.get(s.parent) : null;
      if (p && !ORGANISATIONAL_GROUPS.has(p.id)) for (const n of p.neighbours ?? []) ids.add(n);
    }
    const out = new Set<string>();
    for (const id of ids) for (const m of this.cat.meshesOf(id)) if (!sel.has(m)) out.add(m);
    return out;
  }

  private refreshMaterials() {
    const sel = new Set(this.selectedIds);
    const near = this.neighbourMeshes(sel);
    let fading = false;
    for (const e of this.entries.values()) {
      const s = this.cat.get(e.id)!;
      e.mesh.visible = e.state !== 'hidden';
      e.fadeGhost = false;
      if (e.nearDepth) e.nearDepth.visible = false;
      e.mesh.receiveShadow = true;
      if (e.state === 'ghost') {
        const defaultGhost = e.pickable; // default-ghost context parts keep their system tint
        if (defaultGhost) { e.mesh.material = this.ghostSys.get(e.system)!; e.mesh.renderOrder = 3; }
        else {
          fading = true;
          e.fadeGhost = true;
          if (near.has(e.id)) {
            // neighbours: readable context in their own colour (depth-written, drawn first among see-through parts)
            if (!e.near) e.near = makeNear(e.base);
            else e.near.color.copy(e.base);
            e.mesh.material = e.near;
            if (!e.nearDepth) {
              e.nearDepth = new THREE.Mesh(e.mesh.geometry, this.depthOnly);
              e.nearDepth.raycast = () => {};
              e.nearDepth.matrixAutoUpdate = false;
              e.mesh.add(e.nearDepth);
            }
            e.nearDepth.visible = true;
          } else {
            e.mesh.material = this.lowQuality ? this.dim : e.system === 'bones' ? this.ghostBone : this.ghostFade;
            e.mesh.renderOrder = 3;
          }
        }
      } else {
        e.mesh.material = e.solid;
        e.mesh.renderOrder = 0;
        const side = this.clipOn || s.sheet || s.closed === false ? THREE.DoubleSide : THREE.FrontSide;
        if (e.solid.side !== side) { e.solid.side = side; e.solid.needsUpdate = true; }
        const emis = sel.has(e.id) ? 0.12 : e.id === this.hoverId ? 0.07 : 0;
        e.solid.emissive.copy(e.base).multiplyScalar(emis);
      }
      // outlines
      const wantOutline = e.state !== 'hidden' && (sel.has(e.id) || e.id === this.hoverId);
      if (wantOutline) {
        if (!e.outline) {
          e.outline = new THREE.Mesh(this.outerGeometry(e.mesh.geometry), this.outlineSel);
          e.outline.raycast = () => {};
          e.outline.matrixAutoUpdate = false;
          e.outline.renderOrder = 1;
          e.mesh.add(e.outline);
        }
        e.outline.material = sel.has(e.id) ? this.outlineSel : this.outlineHover;
        e.outline.visible = true;
      } else if (e.outline) e.outline.visible = false;
    }
    // fade mode: the selection shows through any neighbour in front of it
    for (const e of this.entries.values()) {
      const want = fading && sel.has(e.id) && e.state === 'shown';
      if (want && !e.reveal) {
        e.reveal = new THREE.Mesh(e.mesh.geometry, makeReveal(e.base));
        e.reveal.raycast = () => {};
        e.reveal.matrixAutoUpdate = false;
        e.reveal.renderOrder = 5;
        e.mesh.add(e.reveal);
      }
      if (e.reveal) { e.reveal.visible = want; if (want) (e.reveal.material as THREE.MeshStandardMaterial).color.copy(e.base); }
    }
    this.updateCaster();
    this.needsRender = true;
  }

  /** See-through neighbours are drawn far to near, each right after its own depth pass, so nearer ones never erase farther ones. */
  private sortNeighbours() {
    const cam = this.camera.position;
    const dist = (e: Entry) => cam.distanceTo(e.mesh.geometry.boundingSphere!.center);
    [...this.entries.values()].filter((e) => e.nearDepth?.visible).sort((a, b) => dist(b) - dist(a)).forEach((e, i) => {
      e.nearDepth!.renderOrder = 2 + i * 0.002;
      e.mesh.renderOrder = 2.001 + i * 0.002;
    });
  }

  /** Hide fade-others ghosts the camera is inside (they would fill the screen with a flat tint). */
  private hideGhostsAroundCamera() {
    const cam = this.camera.position;
    for (const e of this.entries.values()) {
      if (!e.fadeGhost || e.state !== 'ghost') continue;
      const g = e.mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const b = g.boundingSphere!;
      e.mesh.visible = cam.distanceTo(b.center) > b.radius * 0.85;
    }
  }

  setSelection(meshIds: string[]) { this.selectedIds = meshIds; this.refreshMaterials(); }
  setHover(id: string | null) { if (id !== this.hoverId) { this.hoverId = id; this.refreshMaterials(); } }

  /** Quiz hint: pulse these meshes for ~2.5 s. */
  pulse(ids: string[]) { this.pulseIds = ids; this.pulseUntil = performance.now() + 2500; this.needsRender = true; }

  // ------------------------------------------------------------------ clipping
  setClip(spec: { plane: ClipPlane; offset: number } | null) {
    this.clipOn = !!spec;
    if (spec) {
      const c = this.modelBox.getCenter(new THREE.Vector3());
      const half = this.modelBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      // remove the half nearest the matching preset camera so the cut face is visible from it
      if (spec.plane === 'sagittal') this.clipPlane.set(new THREE.Vector3(-1, 0, 0), c.x + spec.offset * half.x);
      else if (spec.plane === 'coronal') this.clipPlane.set(new THREE.Vector3(0, 0, -1), c.z + spec.offset * half.z);
      else if (spec.plane === 'axial') this.clipPlane.set(new THREE.Vector3(0, -1, 0), c.y + spec.offset * half.y);
      else this.clipPlane.set(new THREE.Vector3(0, 1, 0), -(c.y + spec.offset * half.y)); // bottom-up: seen from below
      this.renderer.clippingPlanes = [this.clipPlane];
    } else this.renderer.clippingPlanes = [];
    this.showInsides();
    this.refreshMaterials();
  }

  /** Slider position (-1..1) of the cut that goes through the middle of what is inside these parts. */
  cutThrough(ids: string[], plane: ClipPlane): number {
    const axis = plane === 'sagittal' ? 0 : plane === 'coronal' ? 2 : 1;
    let sum = 0; let n = 0;
    for (const id of ids) {
      const g = this.entries.get(id)?.mesh.geometry;
      if (!g) continue;
      const p = g.getAttribute('position'); const t = g.getAttribute('aShade');
      let lo = Infinity; let hi = -Infinity;
      const layered = !!this.cat.get(id)?.inside;
      for (let i = 0; i < p.count; i++) if (!layered || t.getY(i) * 15 < 11) { const v = p.getComponent(i, axis); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (hi >= lo) { sum += (lo + hi) / 2; n++; }
    }
    if (!n) return 0;
    const c = this.modelBox.getCenter(new THREE.Vector3()).getComponent(axis);
    const half = this.modelBox.getSize(new THREE.Vector3()).getComponent(axis) / 2;
    return THREE.MathUtils.clamp((sum / n - c) / half, -1, 1);
  }

  /** Where the cut goes through each layer of a part: one point in the widest spot of every layer, for its label. */
  cutPoints(id: string): Partial<Record<LayerId, THREE.Vector3>> {
    const out: Partial<Record<LayerId, THREE.Vector3>> = {};
    const e = this.entries.get(id);
    if (!this.clipOn || !e || e.state !== 'shown') return out;
    const g = e.mesh.geometry;
    const pos = g.getAttribute('position'); const tag = g.getAttribute('aShade'); const idx = g.index!;
    const layered = !!this.cat.get(id)?.inside;
    const n = this.clipPlane.normal;
    const b = g.boundingSphere!;
    if (Math.abs(this.clipPlane.distanceToPoint(b.center)) > b.radius) return out;
    // axes of the cut plane (the planes are aligned with the model axes)
    const [u, v] = n.x ? [1, 2] : n.y ? [0, 2] : [0, 1];
    const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const nor = new THREE.Vector3(); const e1 = new THREE.Vector3();
    interface Seg { a: THREE.Vector3; b: THREE.Vector3; nu: number; nv: number; front: LayerId | null; back: LayerId }
    const segs: Seg[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      const d = [0, 0, 0];
      for (let k = 0; k < 3; k++) { P[k].fromBufferAttribute(pos, idx.getX(i + k)); d[k] = this.clipPlane.distanceToPoint(P[k]); }
      if (d[0] < 0 === d[1] < 0 && d[1] < 0 === d[2] < 0) continue;
      const q: THREE.Vector3[] = [];
      for (let k = 0; k < 3; k++) { const j = (k + 1) % 3; if (d[k] < 0 !== d[j] < 0) q.push(P[k].clone().lerp(P[j], d[k] / (d[k] - d[j]))); }
      nor.subVectors(P[1], P[0]).cross(e1.subVectors(P[2], P[0]));
      const nu = nor.getComponent(u); const nv = nor.getComponent(v); const l = Math.hypot(nu, nv) || 1;
      const [front, back] = TAG_SIDES[layered ? Math.round(tag.getY(idx.getX(i)) * 15) : 15] ?? [null, 'main'];
      segs.push({ a: q[0], b: q[1], nu: nu / l, nv: nv / l, front, back });
    }
    const best: Partial<Record<LayerId, number>> = {};
    const step = Math.max(1, Math.floor(segs.length / 120));
    for (let i = 0; i < segs.length; i += step) {
      const s = segs[i];
      const mid = s.a.clone().lerp(s.b, 0.5);
      for (const [layer, sg] of [[s.front, 1], [s.back, -1]] as [LayerId | null, number][]) {
        if (!layer) continue;
        const du = s.nu * sg; const dv = s.nv * sg;
        let hit = Infinity;
        for (const t of segs) {
          if (t === s) continue;
          const au = t.a.getComponent(u) - mid.getComponent(u); const av = t.a.getComponent(v) - mid.getComponent(v);
          const eu = t.b.getComponent(u) - t.a.getComponent(u); const ev = t.b.getComponent(v) - t.a.getComponent(v);
          const det = du * ev - dv * eu;
          if (Math.abs(det) < 1e-12) continue;
          const w = (au * ev - av * eu) / det; const r = (au * dv - av * du) / det;
          if (w > 1e-5 && r >= 0 && r <= 1 && w < hit) hit = w;
        }
        if (hit < Infinity && hit > (best[layer] ?? 0)) {
          best[layer] = hit;
          const c = mid.clone();
          c.setComponent(u, mid.getComponent(u) + du * hit / 2); c.setComponent(v, mid.getComponent(v) + dv * hit / 2);
          out[layer] = c;
        }
      }
    }
    return out;
  }

  isCutAway(p: THREE.Vector3): boolean { return this.clippedAway(p); }

  private clippedAway(p: THREE.Vector3): boolean { return this.clipOn && this.clipPlane.distanceToPoint(p) < 0; }

  // ------------------------------------------------------------------ camera
  /** Preset the camera is resting at (null after the user moves or focuses), so a layout change can re-frame it. */
  private atHome: Preset | null = null;

  view(preset: Preset, animate = true) {
    const t = animate && !this.reducedMotion;
    const [az, pol] = PRESET_ANGLES[preset];
    this.spinLeft = 0;
    // fit the pelvis box (not its bounding sphere) to the free area between the legend and the toolbar/sheet
    this.fitBox(this.modelBox, az, pol, 0.96, t);
    this.atHome = preset;
    this.needsRender = true;
  }

  /**
   * Fly to a structure (or group), framed with its closest neighbours so the learner keeps their bearings:
   * target + neighbours fill about half the free view; the current viewing angle is kept.
   * `close` frames the part alone (looking inside it).
   */
  focus(id: string, animate = true, from?: Preset, close = false) {
    const meshes = this.cat.meshesOf(id).map((m) => this.entries.get(m)?.mesh).filter(Boolean) as THREE.Mesh[];
    if (!meshes.length) return;
    const box = new THREE.Box3();
    for (const m of meshes) box.expandByObject(m);
    const tSph = box.getBoundingSphere(new THREE.Sphere());
    const reach = Math.max(tSph.radius * 3, 0.03);
    const cands: { d: number; m: THREE.Mesh }[] = [];
    for (const n of this.neighbourMeshes(new Set(this.cat.meshesOf(id)))) {
      const e = this.entries.get(n);
      if (!e || e.state === 'hidden') continue;
      const g = e.mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const b = g.boundingSphere!;
      if (b.radius > Math.max(tSph.radius * 3, 0.015)) continue; // big neighbours (hip bone, broad ligament) would zoom right out
      const d = b.center.distanceTo(tSph.center);
      if (d < reach) cands.push({ d, m: e.mesh });
    }
    cands.sort((a, b) => a.d - b.d);
    const ctx = box.clone();
    for (const c of close ? [] : cands.slice(0, 4)) ctx.expandByObject(c.m);
    // keep the target in the middle: make the box symmetric around the target centre
    const half = ctx.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const off = ctx.getCenter(new THREE.Vector3()).sub(tSph.center);
    half.add(new THREE.Vector3(Math.abs(off.x), Math.abs(off.y), Math.abs(off.z)));
    // a small target must stay prominent: context reaches at most ~2.5 target radii either side
    const cap = Math.max(tSph.radius * 2.5, 0.012);
    half.min(new THREE.Vector3(cap, cap, cap));
    const minHalf = 0.012; // never closer than ~2.4 cm across
    half.max(new THREE.Vector3(minHalf, minHalf, minHalf));
    const framed = new THREE.Box3(tSph.center.clone().sub(half), tSph.center.clone().add(half));
    this.spinLeft = 0;
    const [az, pol] = from ? PRESET_ANGLES[from] : [this.controls.azimuthAngle, this.controls.polarAngle];
    this.fitBox(framed, az, pol, close ? 0.72 : 0.6, animate && !this.reducedMotion);
    this.atHome = null;
    this.needsRender = true;
  }

  /** Put `box` in front of the camera at (azimuth, polar) so it fills `fill` of the free view in its limiting direction. */
  private fitBox(box: THREE.Box3, az: number, pol: number, fill: number, animate: boolean) {
    const dir = new THREE.Vector3().setFromSphericalCoords(1, pol, az);
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, right).normalize();
    const c = box.getCenter(new THREE.Vector3());
    let hw = 0; let hh = 0; let hd = 0;
    const p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
      hw = Math.max(hw, Math.abs(p.dot(right))); hh = Math.max(hh, Math.abs(p.dot(up))); hd = Math.max(hd, p.dot(dir));
    }
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const h = this.canvas.clientHeight || 1;
    const band = Math.max(0.3, (h - this.insetTop - this.insetBottom) / h); // share of the height left free by overlays
    const d = Math.max(hh / (tanV * band), hw / (tanV * this.camera.aspect)) / fill + hd;
    const pos = c.clone().addScaledVector(dir, Math.max(d, this.controls.minDistance));
    void this.controls.setLookAt(pos.x, pos.y, pos.z, c.x, c.y, c.z, animate);
  }

  setCamera(pos: Vec3, target: Vec3, animate = true) {
    void this.controls.setLookAt(...pos, ...target, animate && !this.reducedMotion);
  }

  /** One slow turn on first open (UX §1), skipped under reduced motion. */
  spinOnce() { if (!this.reducedMotion) this.spinLeft = Math.PI * 2; }

  rotateBy(az: number, pol: number) { void this.controls.rotate(az, pol, !this.reducedMotion); }
  dollyBy(f: number) { void this.controls.dolly(f * this.controls.distance, !this.reducedMotion); }
  truckBy(x: number, y: number) { const d = this.controls.distance; void this.controls.truck(x * d, y * d, !this.reducedMotion); }

  // ------------------------------------------------------------------ picking
  private ndc = new THREE.Vector2();
  private pickMeshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const e of this.entries.values()) if (e.mesh.visible && e.pickable) out.push(e.mesh);
    return out;
  }

  private rayAt(x: number, y: number, list: THREE.Mesh[]): THREE.Intersection | null {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    (this.raycaster as THREE.Raycaster & { firstHitOnly?: boolean }).firstHitOnly = !this.clipOn;
    const hits = this.raycaster.intersectObjects(list, false);
    for (const h of hits) if (!this.clippedAway(h.point)) return h;
    return null;
  }

  /**
   * Pick at client coords: centre ray first; on a miss, a 12 px fallback for thin structures (R14).
   * The fallback samples a sunflower (golden-angle) disc of 64 rays out to 12 px, ~2.7 px apart, so a 2 px nerve
   * crossing the disc at any angle is hit; the hit closest to the tap point wins.
   */
  pick(x: number, y: number, fallback = true): string | null {
    const list = this.pickMeshes();
    const h = this.rayAt(x, y, list);
    if (h) return h.object.userData.id as string;
    if (!fallback) return null;
    const N = 64;
    const R = 12;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 1; i <= N; i++) {
      const r = R * Math.sqrt(i / N);
      const a = i * golden;
      const hh = this.rayAt(x + Math.cos(a) * r, y + Math.sin(a) * r, list);
      if (hh) return hh.object.userData.id as string; // samples go outward, so the first hit is the closest
    }
    return null;
  }

  /** The layer of a part that the cut shows at client coords, and the point on the cut. */
  pickInside(x: number, y: number): { id: string; layer: LayerId; p: THREE.Vector3 } | null {
    if (!this.clipOn) return null;
    const h = this.rayAt(x, y, this.pickMeshes());
    if (!h?.face) return null;
    const id = h.object.userData.id as string;
    if (!this.cat.get(id)?.inside) return null;
    const g = (h.object as THREE.Mesh).geometry;
    const [front, back] = TAG_SIDES[Math.round(g.getAttribute('aShade').getY(h.face.a) * 15)] ?? [null, 'main'];
    const layer = h.face.normal.dot(this.raycaster.ray.direction) < 0 ? front : back;
    if (!layer) return null;
    const onCut = layer === 'cavity' ? null : this.raycaster.ray.intersectPlane(this.clipPlane, new THREE.Vector3());
    return { id, layer, p: onCut ?? h.point.clone() };
  }

  private isOccluded(spec: LabelSpec): boolean {
    const camPos = this.camera.position;
    const dir = spec.p.clone().sub(camPos);
    const dist = dir.length();
    this.raycaster.set(camPos, dir.normalize());
    (this.raycaster as THREE.Raycaster & { firstHitOnly?: boolean }).firstHitOnly = !this.clipOn; // the first hit may be on the removed half
    const list: THREE.Mesh[] = [];
    for (const e of this.entries.values()) if (e.mesh.visible && e.state === 'shown') list.push(e.mesh);
    const hits = this.raycaster.intersectObjects(list, false);
    const h = hits.find((x) => !this.clippedAway(x.point));
    if (!h) return false;
    if (spec.owner.includes(h.object.userData.id)) return false;
    return h.distance < dist - 0.004;
  }

  /** Screen position of a world point (client coords). */
  project(p: THREE.Vector3): { x: number; y: number; onScreen: boolean } {
    const r = this.canvas.getBoundingClientRect();
    const v = p.clone().project(this.camera);
    return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height, onScreen: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1 };
  }

  /** Test helper: find a client point where a tap picks a mesh within `id`. */
  /** True if the visible surface of `id` is under (x, y) or within `R` px of it (quiz near-miss tolerance for thin parts). */
  hitsNear(x: number, y: number, id: string, R = 12): boolean {
    const target = new Set(this.cat.meshesOf(id));
    const list = this.pickMeshes();
    // dense 1 px grid (~450 BVH rays, a few ms): parts can be under a pixel wide at overview zoom
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R) continue;
        const h = this.rayAt(x + dx + 0.5, y + dy + 0.5, list);
        if (h && target.has(h.object.userData.id as string)) return true;
      }
    }
    return false;
  }

  findTapPoint(id: string): { x: number; y: number } | null {
    const target = new Set(this.cat.meshesOf(id));
    this.camera.updateMatrixWorld();
    for (const mid of target) {
      const e = this.entries.get(mid);
      if (!e || !e.mesh.visible) continue;
      const pos = e.mesh.geometry.getAttribute('position');
      const step = Math.max(1, Math.floor(pos.count / 60));
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i);
        const s = this.project(v);
        if (!s.onScreen) continue;
        if (document.elementFromPoint(s.x, s.y) !== this.renderer.domElement) continue; // covered by a panel or sheet
        const h = this.rayAt(s.x, s.y, this.pickMeshes()); // centre ray only, so the point is really on the part
        const got = h ? (h.object.userData.id as string) : null;
        if (got && target.has(got)) return { x: s.x, y: s.y };
      }
    }
    return null;
  }

  private frames = 0;
  stats() {
    let tris = 0; let visible = 0;
    for (const e of this.entries.values()) if (e.mesh.visible) { visible++; tris += (e.mesh.geometry.index?.count ?? 0) / 3; }
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, sceneTris: tris, visibleMeshes: visible, meshes: this.entries.size, frames: this.frames, tier: this.tier, detail: surface.uDetail.value === 1, pixelRatio: this.renderer.getPixelRatio() };
  }

  hasMesh(id: string) { return this.entries.has(id); }
  invalidate() { this.needsRender = true; }

  /** Shift the projection so the model is centred above a bottom overlay (phone bottom sheet). */
  private insetTop = 0;
  private insetBottom = 0;
  /**
   * Overlays (legend chips on top; toolbar and phone sheet below) cover parts of the canvas. The camera frustum
   * is defined on the free band between them and the canvas shows a little extra above/below, so the model is
   * framed and centred in the area the learner can actually see.
   */
  setInsets(top: number, bottom: number) {
    if (Math.abs(top - this.insetTop) < 1 && Math.abs(bottom - this.insetBottom) < 1) return;
    this.insetTop = top; this.insetBottom = bottom;
    this.resize();
    // re-frame only an untouched home view with nothing selected (a phone tap opens the sheet: keep the scale)
    if (this.atHome && !this.selectedIds.length) this.view(this.atHome, false);
  }

  // ------------------------------------------------------------------ loop
  private resize() {
    const parent = this.canvas.parentElement ?? this.canvas;
    const w = parent.clientWidth || 1;
    const h = parent.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // centre the projection on the free band; the scale stays the same (fitBox sizes things to the band)
    const shift = (this.insetBottom - this.insetTop) / 2;
    if (Math.abs(shift) >= 1) this.camera.setViewOffset(w, h, 0, shift, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.renderer.getDrawingBufferSize(this.resolution);
    this.needsRender = true;
  }

  private tick() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    if (this.spinLeft > 0) {
      const step = Math.min(this.spinLeft, dt * 0.7);
      this.spinLeft -= step;
      void this.controls.rotate(step, 0, false);
    }
    const moved = this.controls.update(dt);
    const pulsing = performance.now() < this.pulseUntil;
    if (pulsing) {
      const k = 0.25 + 0.25 * Math.sin(performance.now() / 120);
      for (const id of this.pulseIds) { const e = this.entries.get(id); if (e && e.state !== 'ghost') e.solid.emissive.copy(e.base).multiplyScalar(k); }
    } else if (this.pulseIds.length) { this.pulseIds = []; this.refreshMaterials(); }
    this.adaptRatio(moved);
    if (!(moved || this.needsRender || pulsing || this.labels.pendingOcclusion)) return;
    this.hideGhostsAroundCamera();
    this.sortNeighbours();
    this.aimLights();
    this.renderer.render(this.scene, this.camera);
    this.frames++;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.labels.update(this.camera, w, h);
    this.needsRender = false;
    this.onRender?.();
    if (moved) this.trackFrame(dt * 1000);
  }

  /**
   * Adaptive quality: median frame time over 30 moving frames > 28 ms → lower the resolution one step, but only while
   * the model moves. The picture at rest and the surface detail never change by themselves (only by battery saver).
   */
  private trackFrame(frameMs: number) {
    if (this.adaptiveOff) return;
    this.frameTimes.push(frameMs);
    if (this.frameTimes.length < 30) return;
    const median = this.frameTimes.sort((a, b) => a - b)[15];
    this.frameTimes = [];
    if (median <= BUDGETS.slowFrameMs) return;
    if (this.tier === 0) this.slowMedian = median;
    if (this.tier < 2) { this.tier++; return; }
    // fewer pixels did not help, so they are not what is slow (e.g. the browser caps the frame rate): stay sharp
    if (median > this.slowMedian * 0.85) { this.tier = 0; this.adaptiveOff = true; }
  }

  private adaptRatio(moved: boolean) {
    const now = performance.now();
    if (moved) this.stillAt = now + 150;
    const low = this.tier > 0 && now < this.stillAt;
    const ratio = !low ? this.fullRatio : this.tier === 1 ? Math.min(1, this.fullRatio) : Math.min(1, this.fullRatio) * 0.7;
    if (ratio === this.renderer.getPixelRatio()) return;
    this.renderer.setPixelRatio(ratio);
    this.resize(); // asks for a new frame, so the canvas is never left empty
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.resizeObs.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
