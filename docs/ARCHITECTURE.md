# Pelvis Explorer — Architecture (single source of truth)

Panel consensus 2026-12-19 (`docs/panel/r1…r3-*.md`). Change this file only through the coordinator.

## 1. Goals and binding rulings
- Students who are not experts explore a female pelvis in 3D: they tap a part to learn its name, what it does and where it is.
  It must run on an average laptop or phone. **Usability comes first.**
- Deliverables are equal:
  - a **hosted PWA** (GitHub Pages, installable, works offline);
  - **`app/dist-single/pelvis-explorer.html`**, which opens by double-click with no server or install.
- **M1**: all structures are included — external genitalia, vagina, urethra, perineal body, uterine ligaments, pelvic floor,
  vessels and nerves. The tone is neutral and clinical.
- **M3**: no anatomy reviewer exists, so honesty is built into the data:
  - every structure carries `fidelity` and `source`;
  - the badge is derived from them, never typed by hand;
  - terminology follows Terminologia Anatomica (TA2);
  - every text entry has `references[]` and a `reviewStatus`;
  - the credits say "not clinically reviewed".
- Licences: the model is CC BY-SA 4.0 (it contains Z-Anatomy-derived meshes) and the code is MIT. A credits screen and `ATTRIBUTION.md` are required.

## 2. Repo layout
```
data/raw/{hra,zanatomy}/        read-only source data (never modified)
pipeline/                        TRACK A
  config/structures.yaml         id → source meshes, ops, system, layer, level, fidelity
  config/anchors.yaml            named anchor points for modelled parts
  stages/10_import.py 20_fit_zanatomy.py 30_model_gaps.py 40_clean_decimate.py 45_insides.py 50_export.py
  build.py                       runs blender -b stages → gltf-transform → validate → budgets → structures.json
  build/                         intermediates + report.html (fit errors, tris, closed, 6-view renders) [git-ignored]
app/                             TRACK B
  public/models/pelvis.glb       ← written by Track A only
  public/models/structures.json  ← written by Track A only
  mock/structures.mock.json, mock/pelvis.mock.glb, scripts/make-mock.ts
  src/{main.ts, config/, data/, state/, engine/, ui/}
  tests/{unit,e2e}/
content/                         TRACK C
  en.json  tours.en.json  quiz.en.json
schemas/                         TRACK B writes on day 1 from §3, then frozen
  structures.schema.json  content.schema.json  tours.schema.json  quiz.schema.json
ATTRIBUTION.md                   TRACK A
package.json, .github/workflows/ TRACK B
```

## 3. Data contract
### 3.1 `app/public/models/structures.json` (pipeline-owned)
- Each mesh has glTF node name = `id`, which is also stored in `extras.id`. The GLB is Y-up, in metres, recentred on the pelvic centre.
- Groups (`kind:"group"`) have no mesh. A group's members point to it with `parent`.

```json
{
  "schema": 1, "version": "1.0.0", "units": "m", "up": "+Y",
  "model": { "file": "pelvis.glb", "bytes": 1650000, "tris": 182000 },
  "systems": ["bones","ligaments","muscles","reproductive","urinary","digestive","arteries","veins","nerves"],
  "structures": [{
    "id": "uterus_body", "kind": "mesh", "parent": "uterus",
    "system": "reproductive", "side": "midline", "layer": 3, "level": "core",
    "defaultState": "shown",
    "fidelity": "atlas", "source": "hra", "fitError": null, "closed": true,
    "tris": 4210,
    "bounds": { "center": [0.0, 0.012, -0.004], "radius": 0.031 },
    "labelAnchors": [{ "name": "default", "p": [0.0, 0.03, -0.02] }],
    "neighbours": ["bladder", "rectum", "uterus_fundus", "uterus_cervix"],
    "taId": "TA2:3509", "uberon": "UBERON:0009853"
  }],
  "attributions": { "hra": {"title":"…","license":"CC-BY-4.0","url":"…"}, "zanatomy": {…}, "project": {…} }
}
```

Field values and meanings:

| Field | Values / meaning |
|---|---|
| `side` | `left` \| `right` \| `midline` |
| `layer` | 1 surface · 2 muscles & ligaments · 3 organs (incl. Context) · 4 vessels & nerves · 5 bones |
| `level` | `core` \| `detail` (detail is listed under "More parts") |
| `defaultState` | `shown` \| `ghost` \| `hidden`. This replaces `defaultVisible`. Small intestine = `hidden`; no part uses `ghost` now (the kidneys did until 2026-12-22). |
| `fidelity` | `atlas` \| `fitted` \| `modelled` |
| `source` | `hra` \| `zanatomy` \| `project` |
| `fitError` | mean mm, for fitted parts |
| `closed` | `true` = manifold and watertight |
| `bounds` | a sphere |
| `labelAnchors` | surface points. `default` is the surface point nearest the centroid; extra named anchors are used for tube regions (R4). |
| `neighbours` | computed from mesh proximity |
| `inside` | layers a cut through the part can show (cavity, core, …); names and texts are in `content/en.json` → `insides` |
| `insideOpen` | the part's hollow space runs on into the next part, so its mesh is open at the ends |

**Inside surfaces.** A part's inner surfaces are in the same mesh as its outer surface. `_SHADE.y × 15` is a tag that says which
tissue lies on each side of that surface (list at the top of `45_insides.py`; sides in `config/insides.ts`). Muscles and ligaments
have no inner surfaces and keep their fibre weight there. Bounds, anchors and neighbours use the outer surface only.

### 3.2 `content/en.json` (Track C-owned)
```json
{
  "lang": "en",
  "ui": { "badge.fitted": "Approximate shape", "badge.modelled": "Simplified drawing",
          "about.hollow": "You can cut the organs and bones open to see inside. …", "…": "…" },
  "systems": { "reproductive": { "name": "Reproductive organs" } },
  "structures": {
    "uterus_body": {
      "title": "Body of uterus", "everydayName": "Main part of the womb",
      "synonyms": ["corpus uteri", "womb"], "pronunciation": "YOO-ter-us",
      "whatItDoes": "Its thick muscle wall stretches as a baby grows and squeezes during birth.",
      "whereItIs": "In the middle of the pelvis, behind the bladder and in front of the rectum.",
      "funFact": "About the size of a pear when not pregnant.",
      "references": [{ "title": "OpenStax Anatomy & Physiology 2e, §27.2", "url": "https://openstax.org/…" }],
      "reviewStatus": "draft"
    }
  },
  "anchors": { "fallopian_tube_l#ampulla": { "title": "Ampulla", "everydayName": "Widest part of the tube" } }
}
```

Rules for the text:
- Every `id` in `structures.json` (mesh **and** group) has an entry, and `title` is the TA2 English term.
- Reading age is 12–14. The text is written by us, with no copied text.
- `reviewStatus` is `draft` or `checked`.

### 3.3 `content/tours.en.json` and `content/quiz.en.json`
```json
[{ "id": "egg_journey", "title": "Journey of an egg",
   "steps": [{ "caption": "Each month an egg leaves an ovary…",
               "state": { "select": "ovary_l", "fade": true, "peel": 1, "hideBones": false,
                          "clip": null, "camera": "side", "show": [], "hide": [] } }] }]
```
- `state` uses the same schema as the URL hash (§4.2).

```json
{ "roundSize": 10, "modes": ["findIt", "nameIt"],
  "eligible": { "fidelity": ["atlas","fitted","modelled"], "minDiameterMm": 8, "requireClosed": true, "level": ["core"] },
  "nameIt": { "choices": 3, "distractors": "sameSystem" },
  "include": [], "exclude": [] }
```
- `modelled` targets give feedback that shows the badge.
- Sheets with `closed:false` are excluded.

## 4. Structure list (v1, ids are binding)
Suffix `_{l,r}` means one mesh per side. Groups are in *italics*. Fidelity: A = atlas (HRA), F = fitted (Z-Anatomy warped
onto HRA bones), M = modelled.

| System (layer) | Structures |
|---|---|
| bones (5) | *hip_bone_{l,r}* = ilium_{l,r}, ischium_{l,r}, pubis_{l,r} (A); sacrum, coccyx, disc_l5_s1 (A); vertebra_l5, femur_{l,r} (F) |
| ligaments (2) | sacrospinous_lig_{l,r}, sacrotuberous_lig_{l,r}, inguinal_lig_{l,r}, ant_sacroiliac_lig_{l,r}, post_sacroiliac_lig_{l,r}, iliolumbar_lig_{l,r}, obturator_membrane_{l,r}, pubic_ligaments, interpubic_disc (F); broad_lig_{l,r}, round_lig_{l,r}, ovarian_lig_{l,r}, suspensory_lig_ovary_{l,r}, uterosacral_lig_{l,r}, cardinal_lig_{l,r} (M) |
| muscles (2) | *levator_ani_{l,r}* = pubococcygeus_{l,r}, puborectalis_{l,r}, iliococcygeus_{l,r}; coccygeus_{l,r}, tendinous_arch_levator_{l,r}, obturator_internus_{l,r}, piriformis_{l,r}, iliacus_{l,r}, psoas_major_{l,r}, external_anal_sphincter (F) |
| muscles (1, surface) | perineal_membrane, superficial_transverse_perineal_{l,r}, bulbospongiosus_{l,r}, ischiocavernosus_{l,r} (M) |
| reproductive (3) | *uterus* = uterus_fundus, uterus_body, uterus_cervix (A, rebuilt); fallopian_tube_{l,r} (A; named regions are anchors, or meshes if R4's measurement allows); ovary_{l,r} (A); vagina (M) |
| reproductive (1, surface) | *vulva* = labium_majus_{l,r}, labium_minus_{l,r}, vestibular_bulb_{l,r}, *clitoris* = clitoris_glans, clitoris_body, clitoris_crus_{l,r} (M); perineal_body (M) |
| urinary (3) | bladder, bladder_trigone (A); ureter_{l,r} full length (A); urethra (M); *context* = kidney_{l,r} (A) |
| digestive (3) | rectum, sigmoid_colon (A); anal_canal (M); small_intestine (A, hidden by default) |
| arteries (4) | aorta_terminal, uterine_artery_{l,r} (A); aortic_bifurcation, common_iliac_artery_{l,r}, internal_iliac_artery_{l,r}, external_iliac_artery_{l,r}, internal_pudendal_artery_{l,r}, vaginal_artery_{l,r}, ovarian_artery_{l,r} (M) |
| veins (4) | ivc_terminal, common_iliac_vein_{l,r}, internal_iliac_vein_{l,r}, uterine_vein_{l,r}, internal_pudendal_vein_{l,r}, superior_rectal_vessels, middle_rectal_vessels_{l,r}, inferior_rectal_vessels_{l,r}, median_sacral_vein, sigmoid_vessels (A); external_iliac_vein_{l,r}, ovarian_vein_{l,r} (M) |
| nerves (4) | femoral_nerve_{l,r}, obturator_nerve_{l,r}, genitofemoral_nerve_{l,r}, pudendal_nerve_{l,r}, sciatic_nerve_{l,r}, superior_gluteal_nerve_{l,r}, iliohypogastric_nerve_{l,r} (F); sacral_plexus_{l,r} (M) |

Not included: HRA spongy bone (a duplicate surface), spinal cord, skin and fat.
- **Adding or renaming an id**: Track A states it in `STATUS.md`. Track B updates the mock and Track C adds the text.

## 5. Engine (Track B) — vanilla Three.js r187 + TypeScript + Vite 8; Preact + signals for the UI
**`config/`**
- `palette.ts`: UX-owned values. Palettes: CVD-safe (Okabe-Ito, the default), textbook, light/dark. Muscles fall back to rose
  `#E07A8F` if the CVD check fails.
- `budgets.ts`

**`data/`**
- `assetSource.ts`: `fetch` in the hosted build; in the single-file build the GLB is a base64 import and goes through `GLTFLoader.parse`.
- `contract.ts`: types plus runtime validation of `structures.json` and the content.
- `content.ts`: the join on `id`.
- `structures.json` and the content are imported statically, so they are bundled in both builds.

**`state/`**
- `store.ts` holds the signals:
  - `visibility` per id;
  - `selected`;
  - `fade`;
  - `peel` (0–3);
  - `hideBones`;
  - `clip` {plane, offset};
  - `mode` (explore, tour, quiz);
  - `palette`, `theme`, `labels`.
- `urlHash.ts` (shareable state) and `undo.ts` (20 steps; the camera is excluded).

**`engine/` modules**

| Module | Responsibility |
|---|---|
| `renderer.ts` | WebGLRenderer; renders **only on demand** (camera motion, tween, state change); adaptive tiers |
| `scene.ts` | Weak hemisphere light + key and fill lights that follow the camera + studio environment made at start-up. Key light casts shadows from one merged mesh (1 draw call; off on weak devices, in battery saver and while cutting). One shared 512 px tissue texture (`app/src/assets/tissue.webp`, from `pipeline/tissue_texture.py`); settings per tissue in `config/tissue.ts`; `_SHADE` (creases) and `_FIB` (fibre direction) vertex attributes come from stage 50 |
| `registry.ts` | `Map<id, {mesh, entry, materials}>`; groups resolved to their member meshes |
| `materials.ts` | One `MeshStandardMaterial` per structure (shared program). Variants: ghost (Fresnel rim, opacity 0.15, `depthWrite:false`, FrontSide); clip (DoubleSide; the first surface behind the cut tells which tissue was cut, and the shader draws that tissue on the cut plane: colour and pattern from `config/insides.ts`, no extra draw calls). This needs parts that do not overlap, which stage 45 takes care of; desaturated opaque fallback |
| `outline.ts` | Screen-space inverted hull: 2 px for select, 1 px for hover; one extra draw call |
| `visibility.ts` | Combines `defaultState`, peel (peel 0 hides none; peel 1/2/3 hides layers ≤ 2/3/4, see §6), hideBones (layer 5), per-id hide, isolate and fade into a `shown\|ghost\|hidden` state for each mesh |
| `picking.ts` | three-mesh-bvh `firstHitOnly` on shown meshes only (taps go through ghosts). On a miss, tries a ring of 8 rays at 12 px. Tap = moved < 6 px and held < 300 ms. Two taps on the same group drill down to the part. |
| `camera.ts` | camera-controls: damping, presets (Front, Side, Top, From below), `fitToSphere` focus in 400 ms (snaps under reduced motion), distance clamps, orbit around the selection |
| `clipping.ts` | One global plane: sagittal, coronal, axial (from the top) or axialUp (from the bottom), plus an offset. Start positions in `CUT_START` |
| `labels.ts` | DOM label layer plus SVG leader lines. At most 12 labels, `core` level only. Updated only while the camera moves. Labels hide when occluded (throttled BVH ray). |
| `testHook.ts` | `window.__pelvis` (test builds only): `pickAt`, `project(id)`, `info()`, `state()` |

**Adaptive quality.** Pixel ratio is min(dpr, 2) on desktop and 1.5 on mobile, with MSAA on. If the median frame time over 30 moving frames is above 28 ms, the
resolution goes down one step (pixel ratio 1, then 0.7), **only while the model moves**; at rest the picture is always at full resolution. If two steps do not
help, resolution is not the bottleneck (e.g. a capped frame rate) and the app stays sharp. Surface detail and shadows only change through Battery saver in Settings.

## 6. UI and behaviours (from UX)
**First run**
- The model is on screen with all systems coloured, in the front view. It turns once and then stops (no turn under reduced motion).
- A pelvis-outline progress bar shows while loading. The screen is never blank.
- Three skippable coach marks appear (drag/pinch, tap a part, tours). A "?" button replays them.
- A hint dot pulses on the uterus after 8 s with no input.
- The line "Educational anatomy model" is shown.

**Desktop (≥ 900 px)**
- Top bar: search, Tours, Quiz, ? and ⚙.
- Left: Structures tree (280 px). Right: info card (320 px). Both can be collapsed; the 3D view never has less than 60 % of the width.
- Bottom of the view: preset views, ⟲ reset, peel stepper with **Hide bones** next to it, cut control, labels toggle, legend chips.

**Phone**
- The 3D view fills the screen, with search at the top and a ⋮ menu (Tours, Quiz, Settings, Credits).
- A floating toolbar holds the presets, ⟲, ◐ fade and ✂ cut, all with 48 px targets.
- A bottom sheet has 3 stops (peek 72 px, half, full) and tabs "Info | Parts".
- In landscape, the desktop layout is used with the panels collapsed.

**Tree**
- Order is system → group → structure, at most 3 levels.
- "Context (kidneys & upper ureters)" is its own group.
- Each row has a colour dot, 👁 (tri-state on the system row) and ◎ solo.
- Parts with `level: detail` sit under "More parts".
- It is a real ARIA tree, so it is the full screen-reader alternative to the 3D view.

**Search** is fuzzy and matches the title, the everyday name and the synonyms. Choosing a result selects and focuses the part and expands the tree to it.

**Selection (R5)**
- A **3D tap** gives an outline and the card, with **no fade**.
- Choosing from **list, search, tour or quiz** gives an outline, **fades the others** and focuses the camera on the part.
- The card always has a "Fade others" / "Show all" toggle, plus Isolate and Hide.
- A tap on empty space or Esc clears the selection.
- The card shows the everyday name, the TA title, the system chip, what it does, where it is, and neighbour links (which select the neighbour). It also shows the badge — Approximate shape (`fitted`) or Simplified drawing (`modelled`) — with a "Why?" link, and the references.

**Peel (R6 amended)** has 4 steps:
1. Everything.
2. Without muscles & ligaments (hides layers 1–2).
3. Bones, vessels & nerves (hides layers 1–3).
4. Bones only (hides layers 1–4).

**Hide bones** hides layer 5 on its own.

**Cut** uses the chips "Off | Front-back | Side-side | Top-down | Bottom-up" and a slider. The cut face shows the tissue that was cut. "Look inside" on the card cuts
the selected part open along its best plane and labels its layers; tapping a cut face names that layer.

**Inputs**

| Action | Mouse | Touch | Keys |
|---|---|---|---|
| Rotate | left-drag | 1 finger | arrows |
| Zoom | wheel | pinch | +/− |
| Pan | right/shift-drag | 2 fingers | shift+arrows |
| Focus | double-click | double-tap | F |
| Isolate / Hide | — | long-press menu (also on the card) | I / H |
| Reset | — | — | R |
| Undo | Ctrl+Z | toast button for 6 s | — |

- Hover gives a name tooltip after 150 ms on desktop only. Nothing is hover-only.

**Accessibility**
- Live region announces the selection; the canvas has `role="img"` with a description that updates.
- 3 text sizes; targets at least 44 px; text contrast at least 4.5:1.
- Dark theme by default on every device; Light and "Match my device" are in Settings. The light theme has a mid slate background (`#8FA3B3`), because bones and nerves vanish on a near-white one.

**Tours (6)**, with Next/Back and no autoplay:
1. Meet the pelvis.
2. Journey of an egg.
3. The pelvic floor.
4. Where urine goes.
5. Neighbours in a small space.
6. External anatomy, from below.

**Quiz** has two modes, "Find it" and "Name it": 10 per round, the part pulses after 2 misses, and the score is kept in localStorage only.

**About screen** gives sources, licences, the badge explanation, the hollow-organ note and "not clinically reviewed".

## 7. Build commands, outputs and budgets
```
npm run build:model     # python pipeline/build.py  (blender -b stages → gltf-transform meshopt+quantize → gltf-validator → budgets)
npm run dev             # app with real model if present, else mock (VITE_MOCK=1 forces mock)
npm run build           # app/dist/  hosted PWA (vite-plugin-pwa/Workbox precaches shell + GLB; hashed file names)
npm run build:single    # app/dist-single/pelvis-explorer.html (vite-plugin-singlefile, GLB inlined base64, no SW)
npm run check:contract  # ids ↔ GLB nodes ↔ content entries ↔ tours/quiz ids; schemas; budgets
npm test / npm run test:e2e
```
- Deployment: a GitHub Actions workflow runs `check:contract`, the tests and the build, then deploys `app/dist` to Pages and attaches `pelvis-explorer.html` to the release.

**Budgets (CI-enforced)**

| Item | Target | Hard cap |
|---|---|---|
| Triangles, everything on | ≤ 200k | 250k |
| `pelvis.glb` compressed | ≤ 1.5 MB | **2 MB.** Above this the build fails; the fix is to reduce the data or split vessels and nerves into a lazily loaded second GLB. |
| Draw calls | ≈ 1 per mesh + 1 outline | 250 |
| JS bundle (gzipped) | ≤ 250 KB | 300 KB |
| `pelvis-explorer.html` | ≤ 3.5 MB | 4 MB |
| First model on screen | ≤ 3 s on 4G; ≤ 1 s from cache | — |
| Frame rate while orbiting | 60 fps on a laptop; ≥ 30 fps on a mid-range phone | — |
| Textures | 1 shared, 62 KiB | — |

## 8. Test plan
- **Pipeline (Track A)**, in `build.py`:
  - gltf-validator reports 0 errors;
  - every `structures.yaml` id is exported exactly once;
  - `closed` is reported per mesh, and any non-closed mesh outside the sheet whitelist (broad ligaments, membranes) fails the build;
  - fit error above 5 mm is flagged;
  - triangle and byte budgets are checked;
  - `report.html` contains 6-view renders;
  - the uterine artery passes anterior to the ureter (numeric check).
- **Contract (B)**: `check:contract` against `schemas/`, joining the real or mock data with the content.
- **Unit (B, Vitest)**: store and undo, URL-hash round trip, `visibility.ts` peel arithmetic, the tap classifier, quiz eligibility.
- **E2E (B, Playwright, Chromium `--use-angle=swiftshader` + WebKit)**:
  - Picking: tap at `project("uterus_body")` selects `uterus`, and a second tap selects `uterus_body`. Ring picking hits `pudendal_nerve_l`.
  - Behaviour: R5 selection rules, peel steps, Hide bones, cut, search → focus, one tour runs end to end, a quiz round completes.
  - Screenshot baselines for front/side/from-below, fade, cut, and both themes.
  - Budgets: `renderer.info` draw calls and triangles stay within §7.
  - Devices: emulated Pixel 7 and iPhone 14 for touch (tap, pinch, double-tap) and the bottom sheet.
  - The `file://` single-file build opens and renders.
  - The PWA works offline after a reload.
- **Accessibility (B)**: axe-core run in Playwright; keyboard-only path to select every core structure.
- **Content (C)**: `check:contract` fails on any missing id. A readability script requires Flesch ≥ 60, and every entry must have at least one reference.
- **Manual before release**: one mid-range Android and one iPhone (fps overlay `?debug`); Chrome, Edge, Firefox and Safari opening `pelvis-explorer.html` from disk; a CVD simulation of the palette page.

## 9. Parallel build tracks (no shared files)
| Track | Owns (writes only these) | Reads | Done when |
|---|---|---|---|
| **A — Pipeline** | `pipeline/**`, `app/public/models/pelvis.glb`, `app/public/models/structures.json`, `ATTRIBUTION.md` | `data/raw/**`, `schemas/structures.schema.json`, §4 ids | `npm run build:model` is reproducible; every id in §4 is exported or its change is noted in `STATUS.md`; budgets pass; report renders exist |
| **B — App** | `app/**` except `app/public/models/**`, `schemas/**`, root `package.json`, `.github/**` | §3 schemas, `content/**` | Engine and UI run against `app/mock/` (a generated GLB of primitives, one per §4 id, plus a mock `structures.json`); then swaps to the real files with no code change; both outputs build; tests in §8 pass |
| **C — Content** | `content/**` | §3.2–3.3 and the §4 id list | `en.json` has an entry for every §4 mesh and group id plus the tube-region anchors; 6 tours; `quiz.en.json`; readability and reference checks pass |

**Order**
- **Day 1:** B writes `schemas/*.json` from §3 and the mock generator, then freezes the schemas. Changes to them go through the coordinator.
- **Integration:**
  1. A delivers the files.
  2. B runs `check:contract`.
  3. Mismatches go back to whichever track owns the field.

**Open items, to be verified during the build**
- The `file://` single-file build in 4 browsers.
- BVH build time on a phone.
- Fade overdraw fps on a mid-range phone.
- Stage B soft-tissue warp quality.
- Measurement of the R4 tube regions.
- A visual check of the artery over the ureter.
- Whether Z-Anatomy's licence requires BodyParts3D attribution.
