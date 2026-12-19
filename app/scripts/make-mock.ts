/**
 * Generates app/dev-mock/pelvis.glb + structures.json from mock-catalogue.ts.
 * The GLB goes through the same meshopt + quantisation path Track A will use, so the
 * app's decoder path is exercised. Run: npm run mock
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, quantize, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGUE, type MockItem, type Shape, type V3 } from './mock-catalogue.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '../dev-mock');

const SRC = { A: 'hra', F: 'zanatomy', M: 'project' } as const;
const FID = { A: 'atlas', F: 'fitted', M: 'modelled' } as const;

const mirror = (v: V3): V3 => [-v[0], v[1], v[2]];
function mirrorShape(s: Shape): Shape {
  switch (s.t) {
    case 'ell': return { ...s, c: mirror(s.c), rot: s.rot ? [s.rot[0], -s.rot[1], -s.rot[2]] : undefined };
    case 'tube': return { ...s, p: s.p.map(mirror) };
    case 'sheet': return { ...s, c: mirror(s.c), rot: s.rot ? [s.rot[0], -s.rot[1], -s.rot[2]] : undefined };
    case 'torus': return { ...s, c: mirror(s.c) };
    case 'box': return { ...s, c: mirror(s.c) };
  }
}

function buildGeometry(s: Shape): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry;
  switch (s.t) {
    case 'ell': {
      geo = new THREE.SphereGeometry(1, 28, 18);
      geo.scale(...s.r);
      if (s.rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...s.rot)));
      geo.translate(...s.c);
      break;
    }
    case 'tube': {
      const curve = new THREE.CatmullRomCurve3(s.p.map((p) => new THREE.Vector3(...p)));
      const segs = Math.max(8, Math.round(curve.getLength() / 0.004));
      const tube = new THREE.TubeGeometry(curve, segs, s.r, 10, false);
      // round end caps so the mesh is closed
      const a = new THREE.SphereGeometry(s.r, 10, 8).translate(...s.p[0]);
      const b = new THREE.SphereGeometry(s.r, 10, 8).translate(...s.p[s.p.length - 1]);
      geo = mergeGeometries([tube.toNonIndexed(), a.toNonIndexed(), b.toNonIndexed()].map((g) => { g.deleteAttribute('uv'); return g; }))!;
      break;
    }
    case 'sheet': {
      geo = new THREE.PlaneGeometry(s.w, s.h, 4, 4);
      if (s.rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...s.rot)));
      geo.translate(...s.c);
      break;
    }
    case 'torus': {
      geo = new THREE.TorusGeometry(s.R, s.r, 10, 28);
      if (s.rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...s.rot)));
      geo.translate(...s.c);
      break;
    }
    case 'box': {
      geo = new THREE.BoxGeometry(...s.s);
      geo.translate(...s.c);
      break;
    }
  }
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo.index ? geo.toNonIndexed() : geo, 1e-6);
  geo.computeVertexNormals();
  return geo;
}

interface Expanded { item: MockItem; id: string; side: 'left' | 'right' | 'midline'; parent: string | null; shape?: Shape }
function expand(): Expanded[] {
  const out: Expanded[] = [];
  for (const item of CATALOGUE) {
    if (item.lr) {
      for (const [suf, side] of [['l', 'left'], ['r', 'right']] as const) {
        out.push({
          item, id: item.id.includes('{s}') ? item.id.replace('{s}', suf) : `${item.id}_${suf}`, side,
          parent: item.parent ? item.parent.replace('{s}', suf) : null,
          shape: item.shape ? (suf === 'l' ? item.shape : mirrorShape(item.shape)) : undefined,
        });
      }
    } else {
      out.push({ item, id: item.id, side: 'midline', parent: item.parent ?? null, shape: item.shape });
    }
  }
  return out;
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const entries = expand();
  const ids = new Set<string>();
  for (const e of entries) { if (ids.has(e.id)) throw new Error(`duplicate id ${e.id}`); ids.add(e.id); }
  for (const e of entries) if (e.parent && !ids.has(e.parent)) throw new Error(`${e.id}: unknown parent ${e.parent}`);

  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('pelvis');
  const sysNodes = new Map<string, ReturnType<typeof doc.createNode>>();
  const sysMats = new Map<string, ReturnType<typeof doc.createMaterial>>();

  const geoms = new Map<string, THREE.BufferGeometry>();
  let totalTris = 0;
  for (const e of entries) {
    if (!e.shape) continue;
    const geo = buildGeometry(e.shape);
    geoms.set(e.id, geo);
    const sys = e.item.sys;
    if (!sysNodes.has(sys)) {
      const n = doc.createNode(sys);
      scene.addChild(n);
      sysNodes.set(sys, n);
      sysMats.set(sys, doc.createMaterial(sys).setBaseColorFactor([0.8, 0.8, 0.8, 1]).setRoughnessFactor(0.6).setMetallicFactor(0));
    }
    const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array(geo.getAttribute('position').array)).setBuffer(buffer);
    const nor = doc.createAccessor().setType('VEC3').setArray(new Float32Array(geo.getAttribute('normal').array)).setBuffer(buffer);
    const idx = doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(geo.index!.array)).setBuffer(buffer);
    const prim = doc.createPrimitive().setAttribute('POSITION', pos).setAttribute('NORMAL', nor).setIndices(idx).setMaterial(sysMats.get(sys)!);
    const mesh = doc.createMesh(e.id).addPrimitive(prim);
    const node = doc.createNode(e.id).setMesh(mesh).setExtras({ id: e.id });
    sysNodes.get(sys)!.addChild(node);
    totalTris += geo.index!.count / 3;
  }

  await MeshoptEncoder.ready;
  await doc.transform(prune(), quantize({ quantizePosition: 14, quantizeNormal: 8 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const glbPath = resolve(outDir, 'pelvis.glb');
  await io.write(glbPath, doc);
  const bytes = statSync(glbPath).size;

  // --- structures.json
  const bounds = new Map<string, { center: V3; radius: number; box: THREE.Box3 }>();
  for (const [id, geo] of geoms) {
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const s = geo.boundingSphere!;
    bounds.set(id, { center: s.center.toArray() as V3, radius: s.radius, box: geo.boundingBox!.clone() });
  }
  const childrenOf = (gid: string): string[] => entries.filter((e) => e.parent === gid).flatMap((e) => (e.shape ? [e.id] : childrenOf(e.id)));
  for (const e of entries) {
    if (e.shape) continue;
    const box = new THREE.Box3();
    for (const c of childrenOf(e.id)) box.union(bounds.get(c)!.box);
    const sph = box.getBoundingSphere(new THREE.Sphere());
    bounds.set(e.id, { center: sph.center.toArray() as V3, radius: sph.radius, box });
  }

  // nearest-surface anchor: closest vertex to centroid
  const anchorFor = (id: string): V3 => {
    const geo = geoms.get(id);
    const c = new THREE.Vector3(...bounds.get(id)!.center);
    if (!geo) return bounds.get(id)!.center.map((v) => +v.toFixed(5)) as V3;
    const p = geo.getAttribute('position');
    let best = Infinity; const v = new THREE.Vector3(); const out = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const d = v.distanceToSquared(c); if (d < best) { best = d; out.copy(v); } }
    return out.toArray().map((x) => +x.toFixed(5)) as V3;
  };

  const meshIds = [...geoms.keys()];
  const neighboursOf = (id: string): string[] => {
    const b = bounds.get(id)!.box;
    return meshIds
      .filter((o) => o !== id)
      .map((o) => ({ o, d: b.distanceToPoint(new THREE.Vector3(...bounds.get(o)!.center)) - bounds.get(o)!.radius }))
      .sort((a, b2) => a.d - b2.d)
      .slice(0, 4)
      .map((x) => x.o);
  };

  const worstFid = (e: Expanded): 'A' | 'F' | 'M' => {
    if (e.shape) return e.item.fid;
    const kids = childrenOf(e.id).map((c) => entries.find((x) => x.id === c)!.item.fid);
    return kids.includes('M') ? 'M' : kids.includes('F') ? 'F' : 'A';
  };

  const structures = entries.map((e) => {
    const fid = worstFid(e);
    const b = bounds.get(e.id)!;
    return {
      id: e.id,
      kind: e.shape ? 'mesh' : 'group',
      parent: e.parent,
      system: e.item.sys,
      side: e.side,
      layer: e.item.layer,
      level: e.item.level ?? 'core',
      defaultState: e.item.state ?? 'shown',
      fidelity: FID[fid],
      source: SRC[fid],
      fitError: fid === 'F' ? 2.5 : null,
      closed: e.shape ? true : null,
      ...(e.shape?.t === 'sheet' ? { sheet: true } : {}),
      tris: geoms.get(e.id) ? geoms.get(e.id)!.index!.count / 3 : 0,
      bounds: { center: b.center.map((v) => +v.toFixed(5)), radius: +b.radius.toFixed(5) },
      labelAnchors: [
        { name: 'default', p: anchorFor(e.id) },
        ...((e.item.anchors ?? []).map((a) => ({ name: a.name, p: e.side === 'right' ? mirror(a.p) : a.p }))),
      ],
      neighbours: e.shape ? neighboursOf(e.id) : childrenOf(e.id).slice(0, 4),
    };
  });

  const json = {
    schema: 1,
    version: '0.0.1-mock',
    units: 'm',
    up: '+Y',
    model: { file: 'pelvis.glb', bytes, tris: totalTris },
    systems: ['bones', 'ligaments', 'muscles', 'reproductive', 'urinary', 'digestive', 'arteries', 'veins', 'nerves'],
    structures,
    attributions: {
      project: { title: 'Pelvis Explorer placeholder geometry (mock, not anatomy)', license: 'CC-BY-SA-4.0', url: null, note: 'Generated by app/scripts/make-mock.ts' },
    },
  };
  writeFileSync(resolve(outDir, 'structures.json'), JSON.stringify(json, null, 1));
  console.log(`mock: ${structures.length} entries (${meshIds.length} meshes), ${totalTris} tris, ${(bytes / 1024).toFixed(0)} KB → ${outDir}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
