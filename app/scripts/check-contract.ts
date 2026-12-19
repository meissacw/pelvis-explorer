/**
 * npm run check:contract — ARCHITECTURE.md §7/§8.
 * Validates structures.json (real model if present, else dev mock), content/*.json against schemas/,
 * cross-checks ids (structures ↔ GLB nodes ↔ content ↔ tours/quiz) and budgets. Exit 1 on any error.
 * Flags: --mock (force dev mock), --strict-content (missing content entries are errors, default: errors).
 */
import Ajv2020 from 'ajv/dist/2020.js';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = resolve(here, '..');
const repo = resolve(app, '..');
const args = process.argv.slice(2);
const forceMock = args.includes('--mock') || process.env.VITE_MOCK === '1';

const realDir = resolve(app, 'public/models');
const useReal = !forceMock && existsSync(resolve(realDir, 'structures.json')) && existsSync(resolve(realDir, 'pelvis.glb'));
const modelDir = useReal ? realDir : resolve(app, 'dev-mock');

const errors: string[] = [];
const warnings: string[] = [];
const err = (m: string) => errors.push(m);
const warn = (m: string) => warnings.push(m);

const BUDGET = { trisCap: 250_000, trisTarget: 200_000, glbCap: 2 * 1024 * 1024, glbTarget: 1.5 * 1024 * 1024, jsGzCap: 300 * 1024, jsGzTarget: 250 * 1024, singleCap: 4 * 1024 * 1024, singleTarget: 3.5 * 1024 * 1024, drawCalls: 250 };

const ajv = new Ajv2020({ allErrors: true, strict: false });
const schema = (n: string) => JSON.parse(readFileSync(resolve(repo, 'schemas', n), 'utf8'));
function validate(name: string, schemaFile: string, data: unknown) {
  const v = ajv.compile(schema(schemaFile));
  if (!v(data)) for (const e of (v.errors ?? []).slice(0, 25)) err(`${name}: ${e.instancePath || '/'} ${e.message}${e.params ? ' ' + JSON.stringify(e.params) : ''}`);
}
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

// ---------------------------------------------------------------- structures
const structuresPath = resolve(modelDir, 'structures.json');
const st = readJson(structuresPath);
validate('structures.json', 'structures.schema.json', st);
type S = { id: string; kind: string; parent: string | null; neighbours: string[]; tris: number; closed: boolean | null; sheet?: boolean; labelAnchors: { name: string }[] };
const structs: S[] = st.structures ?? [];
const ids = new Set<string>();
for (const s of structs) { if (ids.has(s.id)) err(`duplicate id ${s.id}`); ids.add(s.id); }
for (const s of structs) {
  if (s.parent && !ids.has(s.parent)) err(`${s.id}: parent ${s.parent} does not exist`);
  if (s.parent && structs.find((x) => x.id === s.parent)?.kind !== 'group') err(`${s.id}: parent ${s.parent} is not a group`);
  for (const n of s.neighbours ?? []) if (!ids.has(n)) err(`${s.id}: neighbour ${n} does not exist`);
  if (s.kind === 'group' && !structs.some((x) => x.parent === s.id)) err(`group ${s.id} has no children`);
  if (!s.labelAnchors?.some((a) => a.name === 'default')) err(`${s.id}: no 'default' label anchor`);
  if (s.kind === 'mesh' && s.closed === false && !s.sheet) warn(`${s.id}: open mesh that is not marked sheet (cut face will not be capped)`);
  if (s.kind === 'mesh' && s.closed === null) err(`${s.id}: mesh must have closed true/false`);
}

// ---------------------------------------------------------------- GLB nodes
const glbPath = resolve(modelDir, st.model?.file ?? 'pelvis.glb');
const glbBytes = statSync(glbPath).size;
const buf = readFileSync(glbPath);
if (buf.readUInt32LE(0) !== 0x46546c67) err('pelvis.glb: not a GLB file');
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const meshNodes = new Set<string>();
for (const n of gltf.nodes ?? []) if (n.mesh !== undefined) meshNodes.add(n.extras?.id ?? n.name);
const meshIds = structs.filter((s) => s.kind === 'mesh').map((s) => s.id);
for (const id of meshIds) if (!meshNodes.has(id)) err(`mesh structure ${id} has no GLB node`);
for (const n of meshNodes) if (!ids.has(n)) err(`GLB node ${n} has no structures.json entry`);
const tris = structs.reduce((a, s) => a + (s.kind === 'mesh' ? s.tris : 0), 0);
if (st.model?.bytes !== undefined && st.model.bytes !== glbBytes) warn(`model.bytes (${st.model.bytes}) ≠ actual GLB size (${glbBytes})`);
const exts: string[] = gltf.extensionsUsed ?? [];
if (!exts.includes('EXT_meshopt_compression')) warn('GLB does not use EXT_meshopt_compression');
if (tris > BUDGET.trisCap) err(`triangles ${tris} > hard cap ${BUDGET.trisCap}`); else if (tris > BUDGET.trisTarget) warn(`triangles ${tris} > target ${BUDGET.trisTarget}`);
if (glbBytes > BUDGET.glbCap) err(`GLB ${glbBytes} B > hard cap 2 MB`); else if (glbBytes > BUDGET.glbTarget) warn(`GLB ${glbBytes} B > target 1.5 MB`);
if (meshIds.length > BUDGET.drawCalls - 10) warn(`${meshIds.length} meshes: close to the ${BUDGET.drawCalls} draw-call cap`);

// ---------------------------------------------------------------- content
const contentDir = resolve(repo, 'content');
const enPath = resolve(contentDir, 'en.json');
let contentIds = new Set<string>();
if (!existsSync(enPath)) err('content/en.json is missing');
else {
  const en = readJson(enPath);
  validate('content/en.json', 'content.schema.json', en);
  contentIds = new Set(Object.keys(en.structures ?? {}));
  const missing = [...ids].filter((i) => !contentIds.has(i));
  if (missing.length) err(`content/en.json misses ${missing.length} ids: ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? ' …' : ''}`);
  const extra = [...contentIds].filter((i) => !ids.has(i));
  if (extra.length) warn(`content/en.json has ${extra.length} ids not in structures.json: ${extra.slice(0, 15).join(', ')}`);
  for (const k of Object.keys(en.anchors ?? {})) {
    const [sid, an] = k.split('#');
    const s = structs.find((x) => x.id === sid);
    if (!s) warn(`content anchor ${k}: unknown structure`);
    else if (!s.labelAnchors.some((a) => a.name === an)) warn(`content anchor ${k}: structures.json has no anchor '${an}'`);
  }
  for (const sys of st.systems ?? []) if (!en.systems?.[sys]) warn(`content/en.json: no name for system ${sys}`);
}

const toursPath = resolve(contentDir, 'tours.en.json');
if (existsSync(toursPath)) {
  const tours = readJson(toursPath);
  validate('content/tours.en.json', 'tours.schema.json', tours);
  for (const t of Array.isArray(tours) ? tours : []) {
    t.steps?.forEach((step: { state: Record<string, unknown> }, i: number) => {
      const s = step.state ?? {};
      const refs: string[] = [...(s.select ? [s.select as string] : []), ...((s.show as string[]) ?? []), ...((s.hide as string[]) ?? []), ...((s.highlight as string[]) ?? [])];
      for (const r of refs) {
        const [id, an] = r.split('#');
        const st2 = structs.find((x) => x.id === id);
        if (!st2) err(`tour ${t.id} step ${i + 1}: unknown id ${id}`);
        else if (an && !st2.labelAnchors.some((a) => a.name === an)) warn(`tour ${t.id} step ${i + 1}: ${id} has no anchor '${an}' in this model`);
      }
    });
  }
  if (Array.isArray(tours) && tours.length !== 6) warn(`${tours.length} tours (ARCHITECTURE.md §6 lists 6)`);
} else err('content/tours.en.json is missing');

const quizPath = resolve(contentDir, 'quiz.en.json');
if (existsSync(quizPath)) {
  const q = readJson(quizPath);
  validate('content/quiz.en.json', 'quiz.schema.json', q);
  for (const id of [...(q.include ?? []), ...(q.exclude ?? [])]) if (!ids.has(id)) err(`quiz include/exclude: unknown id ${id}`);
} else err('content/quiz.en.json is missing');

// ---------------------------------------------------------------- build outputs (if built)
const dist = resolve(app, 'dist/assets');
if (existsSync(dist)) {
  let gz = 0;
  for (const f of readdirSync(dist)) if (f.endsWith('.js')) gz += gzipSync(readFileSync(resolve(dist, f))).length;
  const kb = (gz / 1024).toFixed(1);
  if (gz > BUDGET.jsGzCap) err(`JS bundle ${kb} KB gzip > cap 300 KB`); else if (gz > BUDGET.jsGzTarget) warn(`JS bundle ${kb} KB gzip > target 250 KB`);
  console.log(`dist JS (gzip): ${kb} KB`);
}
const single = resolve(app, 'dist-single/pelvis-explorer.html');
if (existsSync(single)) {
  const b = statSync(single).size;
  if (b > BUDGET.singleCap) err(`pelvis-explorer.html ${b} B > cap 4 MB`); else if (b > BUDGET.singleTarget) warn(`pelvis-explorer.html ${b} B > target 3.5 MB`);
  console.log(`pelvis-explorer.html: ${(b / 1024 / 1024).toFixed(2)} MB`);
}

console.log(`model: ${useReal ? 'REAL (app/public/models)' : 'DEV MOCK (app/dev-mock)'} — ${structs.length} structures, ${meshIds.length} meshes, ${tris} tris, GLB ${(glbBytes / 1024).toFixed(0)} KB`);
console.log(`content entries: ${contentIds.size}`);
for (const w of warnings) console.log(`WARN  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(errors.length ? `\ncheck:contract FAILED (${errors.length} errors, ${warnings.length} warnings)` : `\ncheck:contract OK (${warnings.length} warnings)`);
process.exit(errors.length ? 1 : 0);
