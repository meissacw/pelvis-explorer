// Realism sample viewer: the same organ in two looks, one camera. Built by build.mjs into one offline HTML file.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import illustrationUrl from './models/illustration.min.glb';
import dissectionUrl from './models/dissection.min.glb';

type Look = 'illustration' | 'dissection';
const stage = document.getElementById('stage')!;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setScissorTest(true);

const HOME = new THREE.Vector3(-14, 11, 92);
const TARGET = new THREE.Vector3(3, 4.5, 0);
const camera = new THREE.PerspectiveCamera(30, 1, 5, 400);
const controls = new OrbitControls(camera, stage);
controls.enableDamping = true;
controls.minDistance = 22; controls.maxDistance = 130;
controls.minPolarAngle = 0.35; controls.maxPolarAngle = Math.PI - 0.35;
controls.minAzimuthAngle = -1.35; controls.maxAzimuthAngle = 1.35;

/** Studio reflections: bright panels in a dim room, prefiltered for image-based lighting. */
function studio(room: number, panels: [number, number, number, number, number, number, number][]) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: room, side: THREE.BackSide })));
  for (const [x, y, z, w, h, power, color] of panels) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  }
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, 0.01).texture; p.dispose();
  return t;
}

/** Light bleeds past the shadow edge, red furthest, as it does in soft tissue. */
function softTissue(m: THREE.MeshPhysicalMaterial, wrap: THREE.Vector3) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWrap = { value: wrap };
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment;
    const from = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
    if (!chunk.includes(from)) throw new Error('three.js shader changed: soft tissue patch no longer applies');
    sh.fragmentShader = 'uniform vec3 uWrap;\n' + sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk.replace(from,
      `vec3 wrapped = pow( clamp( ( vec3( dot( geometryNormal, directLight.direction ) ) + uWrap ) / ( 1.0 + uWrap ), 0.0, 1.0 ), vec3( 1.25 ) );
	reflectedLight.directDiffuse += wrapped * directLight.color * diffuseBRDF * ( 1.0 - F );`));
  };
}

function key(scene: THREE.Scene, color: number, power: number, pos: [number, number, number], radius: number) {
  const l = new THREE.DirectionalLight(color, power);
  l.position.set(...pos); l.castShadow = true;
  l.shadow.mapSize.set(2048, 2048); l.shadow.radius = radius; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.12;
  Object.assign(l.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 220 });
  scene.add(l);
}
function fill(scene: THREE.Scene, color: number, power: number, pos: [number, number, number]) {
  const l = new THREE.DirectionalLight(color, power); l.position.set(...pos); scene.add(l);
}

function drape() {
  const n = 512, d = new Uint8Array(n * n * 4), hgt = (x: number, y: number) => {
    const a = Math.sin((x / n) * Math.PI * 2 * 64), b = Math.sin((y / n) * Math.PI * 2 * 64);
    return (Math.floor((x / n) * 64) + Math.floor((y / n) * 64)) % 2 ? Math.abs(a) : Math.abs(b);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = new THREE.Vector3((hgt(x - 1, y) - hgt(x + 1, y)) * 0.8, (hgt(x, y - 1) - hgt(x, y + 1)) * 0.8, 1).normalize();
    d.set([v.x * 127 + 128, v.y * 127 + 128, v.z * 127 + 128, 255], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 26);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  const g = new THREE.PlaneGeometry(420, 420, 200, 200), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), r = Math.min(1, Math.hypot(x, y) / 60);
    p.setZ(i, r * (2.2 * Math.sin(x * 0.045 + y * 0.03 + 1.3 * Math.sin(y * 0.03)) + 1.1 * Math.sin(x * 0.02 - y * 0.08)) - r * 1.5);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2c6673, roughness: 0.92, normalMap: t, normalScale: new THREE.Vector2(0.35, 0.35) }));
  m.receiveShadow = true; return m;
}

const scenes = {} as Record<Look, THREE.Scene>;
const EXPOSURE: Record<Look, number> = { illustration: 1.0, dissection: 1.0 };

async function load(look: Look, url: string) {
  const s = (scenes[look] = new THREE.Scene());
  const ill = look === 'illustration';
  if (ill) {
    s.background = new THREE.Color(0xf3ece4);
    s.environment = studio(0x8d8782, [[-22, 20, 22, 26, 26, 5, 0xfff4e8], [26, 4, 18, 14, 34, 2.2, 0xeaf1ff], [0, 34, -8, 40, 14, 2.5, 0xffffff]]);
    s.environmentIntensity = 0.55;
    key(s, 0xfff1e2, 2.7, [-40, 62, 78], 7); fill(s, 0xdfe9ff, 0.55, [70, 5, 50]); fill(s, 0xffd9cc, 0.7, [30, 30, -70]);
  } else {
    s.environment = studio(0x23282b, [[-10, 30, 26, 9, 9, 34, 0xfffaf0], [12, 32, 20, 7, 7, 26, 0xfffaf0], [-34, -4, 14, 8, 26, 1.6, 0xcfe2ff]]);
    s.environmentIntensity = 0.8;
    key(s, 0xfff6e8, 3.3, [-28, 58, 74], 3); fill(s, 0xbcd4e6, 0.35, [60, -20, 40]);
  }
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene: g } = await loader.loadAsync(url);
  const wrap = ill ? new THREE.Vector3(0.42, 0.2, 0.16) : new THREE.Vector3(0.24, 0.08, 0.06);
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshPhysicalMaterial;
    o.castShadow = o.receiveShadow = true;
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
    m.aoMapIntensity = ill ? 0.8 : 1.0; m.clearcoatNormalScale.setScalar(ill ? 0.5 : 0.75);
    if (m.transparent) { m.depthWrite = true; m.alphaTest = 0.05; m.shadowSide = THREE.DoubleSide; }
    softTissue(m, wrap);
  });
  s.add(g);
  if (!ill) {
    const b = new THREE.Box3().setFromObject(g), d = drape();
    d.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.min.z - 0.4); s.add(d);
  }
}

let mode: 'both' | Look = 'both', dirty = 2;
const invalidate = () => { dirty = Math.max(dirty, 2); };
function size() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); invalidate();
}
const stacked = () => mode === 'both' && stage.clientWidth < stage.clientHeight;

function draw() {
  const W = stage.clientWidth, H = stage.clientHeight, st = stacked();
  const looks: Look[] = mode === 'both' ? ['illustration', 'dissection'] : [mode];
  const w = mode === 'both' && !st ? W / 2 : W, h = st ? H / 2 : H;
  looks.forEach((k, i) => {
    const x = st ? 0 : i * w, y = st ? (1 - i) * h : 0;
    renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h);
    camera.aspect = w / h; camera.fov = 30 * Math.min(1.7, Math.max(1, 1.02 / camera.aspect)); camera.updateProjectionMatrix();
    renderer.toneMapping = k === 'illustration' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = EXPOSURE[k];
    renderer.render(scenes[k], camera);
  });
}
function frame() {
  requestAnimationFrame(frame);
  if (controls.update()) invalidate();
  if (dirty > 0) { dirty--; draw(); }
}
function setMode(m: typeof mode) {
  mode = m; document.body.dataset.mode = m;
  document.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
  invalidate();
}
function home() { camera.position.copy(HOME); controls.target.copy(TARGET); controls.update(); invalidate(); }

document.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m as typeof mode)));
document.getElementById('reset')!.addEventListener('click', home);
addEventListener('keydown', (e) => {
  const step = 0.12, sp = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  if (e.key === 'ArrowLeft') sp.theta -= step; else if (e.key === 'ArrowRight') sp.theta += step;
  else if (e.key === 'ArrowUp') sp.phi -= step; else if (e.key === 'ArrowDown') sp.phi += step;
  else if (e.key === '+' || e.key === '=') sp.radius *= 0.9; else if (e.key === '-') sp.radius *= 1.1; else return;
  e.preventDefault(); camera.position.setFromSpherical(sp).add(controls.target); controls.update(); invalidate();
});
new ResizeObserver(size).observe(stage);
size(); home();
Promise.all([load('illustration', illustrationUrl), load('dissection', dissectionUrl)]).then(() => {
  document.getElementById('msg')!.remove(); document.body.dataset.ready = '1'; frame();
}).catch((e) => { document.getElementById('msg')!.textContent = 'Could not load the 3D models: ' + e.message; });
(window as unknown as Record<string, unknown>).__sample = { cam: (x: number, y: number, z: number) => { camera.position.set(x, y, z); controls.update(); draw(); }, setMode, info: () => renderer.info.render };
