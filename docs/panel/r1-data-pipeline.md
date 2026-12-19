# Round 1 — Anatomy & 3D data pipeline proposal

Tags: **HRA** = NIH Visible Human Female, used as-is · **ZF** = Z-Anatomy (male) warped onto HRA female bones ·
**MOD** = modelled by us in Blender from anchors. Confidence: H / M / L.

## Verified facts this proposal rests on (scratch scripts in `%TEMP%\…\scratchpad\panel-data\`)
- Z-Anatomy and HRA use the same axes (Z up, +Y posterior, `.l`/`_L` at +X). Z pelvis sits at z≈0.85 m, HRA at z≈0.05 m.
- **Bone-to-bone warp works.** Affine ICP (Z hip bones + sacrum + coccyx → HRA compact bone + sacrum + coccyx) gives mean
  surface error 3.7 mm (p95 13 mm); adding a thin-plate-spline (TPS, 239 auto control points) gives **2.5 mm mean on hip
  bones, 1.8 mm on sacrum** (p95 ≤ 10 mm). Female scale factors vs male: ×1.16 width, ×1.23 depth, ×0.95 height — the
  expected wider/shallower female pelvis.
- Warped muscles land correctly: obturator internus 6.5 mm mean from bone wall, ≤ 4 % of any muscle's vertices inside
  bone; levator parts span the pelvic outlet between pubis and coccyx; external anal sphincter wraps the bottom of HRA rectum.
- **HRA spongy bone is a duplicate of the compact surface** (100 % of vertices within 0.5 mm) → drop it.
- **HRA uterus sub-parts are overlapping open patches** (anterior/posterior wall coincide with "body" on ~70 % of vertices,
  957 non-manifold edges) → they z-fight if shown together; must be merged and rebuilt.
- **HRA vasculature has no iliac arteries, external iliac/femoral vessels, or ovarian vessels**; aorta stops at z 0.166.
  Z-Anatomy files have **no arteries at all**, no sacral plexus, no perineal muscles, no puborectalis by that name.
- Not verified: visual look of the warped parts, vagina/levator clash, anything about the modelled structures.

## 1. v1 structure list (~70 pickable meshes)
| System | Structures | Source | Conf. |
|---|---|---|---|
| Bones | ilium, ischium, pubis (L/R, compact only), sacrum, coccyx | HRA | H |
| | L5–S1 disc (filtered out of the 605 k-tri disc file) | HRA | H |
| | L5 vertebra; femur L/R clipped below lesser trochanter, head re-seated by sphere fit to acetabulum | ZF | M |
| Pelvic floor & wall muscles | pubococcygeus, pubo-analis (≈puborectalis), iliococcygeus, coccygeus, tendinous arch, obturator internus, piriformis, external anal sphincter, iliacus, psoas major (clipped at L4) — all L/R | ZF | M |
| | perineal membrane, superficial transverse perineal, bulbospongiosus, ischiocavernosus | MOD | L |
| Reproductive | uterus as 3 parts: fundus, body, cervix | HRA (rebuilt) | H |
| | fallopian tube L/R (4 HRA parts merged), ovary L/R | HRA | H |
| | vagina; vulva (labia majora/minora, clitoris glans+body+crura, vestibular bulbs) | MOD | L |
| Urinary | bladder (6 parts merged; trigone kept as separate inner mesh), ureter L/R clipped at pelvic brim | HRA | H |
| | female urethra | MOD | M |
| Digestive | rectum, sigmoid colon | HRA | H |
| | anal canal | MOD | M |
| | small-intestine loops (context, hidden by default) | HRA | H |
| Vessels | common & internal iliac veins, uterine A/V, internal pudendal V, superior/middle/inferior rectal, median sacral V, sigmoid A/V, aorta & IVC tails | HRA | H |
| | aortic bifurcation, common/internal/external iliac arteries, external iliac veins, ovarian A/V | MOD (schematic) | L |
| Nerves | femoral, obturator, genitofemoral, pudendal, sciatic (proximal), superior gluteal, iliohypogastric — L/R | ZF | M |
| | sacral plexus (S1–S4 → sciatic/pudendal) | MOD (schematic) | L |
| Ligaments | sacrospinous, sacrotuberous, inguinal, anterior/posterior sacro-iliac, iliolumbar, obturator membrane, pubic ligaments + interpubic disc | ZF | M |
| | broad, round, ovarian, suspensory (of ovary), uterosacral, cardinal; perineal body | MOD | L |

Out of v1: kidneys, spinal cord, skin/fat, gluteal muscles (gluteus maximus could be an optional hidden layer).

## 2. Fitting male Z-Anatomy onto the female HRA pelvis
1. **Stage A — bone warp (automatic, no hand-picked landmarks).** Source = Z hip bones+sacrum+coccyx; target = HRA compact
   bone. Bbox init → 40 iterations symmetric affine ICP with 10 % outlier trimming → TPS on 250 farthest-point-sampled
   correspondences (reject > 15 mm, regulariser λ=1e-4). Apply the same warp to every ZF mesh. Store the warp
   (`build/warp.npz`) and an error report. Prototype verified (numbers above).
2. **Stage B — soft-tissue correction.** A bone-only warp keeps the *male* levator hiatus (urethra+rectum only). Add a
   second, local TPS with soft-tissue landmarks (HRA bladder neck, cervix/vagina axis, anorectal junction) so the hiatus opens
   around the modelled vagina, then a collision pass (push muscle vertices out of organs, ≥ 1 mm gap). Not yet verified.
3. Femur: warp, then rigid-correct so the head sphere centre = acetabulum sphere centre; clip shaft (the TPS extrapolates
   linearly outside the control region).
4. Every warped mesh gets `fitted: true` and an error number in the report; anything > 5 mm mean from its expected
   neighbour is flagged for manual check.

## 3. Filling the gaps (MOD)
All built by script from **named anchor points** read off HRA/ZF geometry (e.g. external os, bladder-neck centroid, pubic
symphysis inferior edge, perineal midpoint between ischial tuberosities, S2 anterior face), stored in `anchors.yaml` so they
are reviewable and re-runnable:
- **Vagina**: lofted flattened tube from HRA cervicovaginal junction (fornices wrap the cervix) down/forward through the
  levator hiatus to the vestibule, ~8 cm, H-shaped cross-section.
- **Urethra**: tube from bladder neck to external meatus anterior to vagina, ~4 cm.
- **Vulva/clitoris**: low-poly sculpted primitives positioned on the pubic arch; deliberately simple.
- **Uterine ligaments**: round = curve tube cornua → deep inguinal ring (on fitted inguinal ligament) → labium majus;
  ovarian, suspensory, uterosacral (cervix → S2–S3), cardinal = short tubes/bands; broad = cloth-like sheet draped from
  uterus lateral edge over tube/ovary to the side wall.
- **Iliac arteries/ovarian vessels**: curve + bevel tubes following HRA veins (artery runs anterior/lateral to vein), joined
  to the HRA uterine artery and aorta tail.
- **Labelling**: every MOD structure shows "Simplified model — shape approximate" in its info card (`source:"modelled"`).

## 4. Merging, naming, metadata
- Drop spongy bone. Uterus: join 11 patches → voxel remesh 0.8 mm → decimate → split back into fundus/body/cervix by
  nearest original patch. Tubes: 4→1 per side. Bladder: base+dome+neck→1, trigone separate.
- IDs: `snake_case`, side suffix `_l`/`_r`, unique, stable across rebuilds (`uterus_body`, `levator_iliococcygeus_l`).
  glTF node name **= id**; nothing else lives in the GLB except `extras.id`.
- `structures.json` (app reads this; text kept out of the GLB so it can be translated/edited without a rebuild):
```json
{ "version":"1.0.0", "units":"m",
  "systems":[{"id":"reproductive","name":"Reproductive organs"}],
  "structures":[{ "id":"uterus_body", "name":"Body of uterus", "plainName":"Main part of the womb",
    "system":"reproductive", "group":"uterus", "side":null, "parent":"uterus",
    "source":"hra", "fitted":false, "confidence":"high", "uberon":"UBERON:0009853",
    "summary":"…", "descriptionSource":"Written for this project (CC BY-SA 4.0)",
    "defaultVisible":true, "attribution":"hra" }],
  "attributions":{"hra":{…},"zanatomy":{…},"project":{…}} }
```
Colours are **not** in the data; the app maps `system`→palette (UX owns that).

## 5. Optimisation
- Budget ≈ **150 k triangles total** (bones 40 k, muscles 25 k, reproductive 30 k, urinary 11 k, digestive 6 k,
  vessels 20 k, nerves 12 k, ligaments 6 k). Raw relevant input ≈ 400 k. Decimate per structure with a ratio in config,
  floor of 300 tris for tiny parts; voxel-remesh only the patchy HRA organs.
- **meshopt** (EXT_meshopt_compression) + KHR_mesh_quantization (positions 14-bit, normals 8-bit) via `gltf-transform`;
  no textures, one plain material per system. Faster decode and smaller decoder than Draco on mobile.
- **Single GLB, target ≤ 1.5 MB** (estimate, unverified); systems are top-level groups. No LOD in v1 — 150 k tris is light.
- Recentre so origin = pelvic centre (HRA midline is at x ≈ −0.009 m); glTF export converts to Y-up.

## 6. Pipeline layout
```
pipeline/
  config/structures.yaml   # id, source file+mesh names, ops (merge/clip/remesh/decimate ratio), system, metadata keys
  config/anchors.yaml      # named anchor points for MOD structures
  content/<id>.md          # plain-language text → summary field
  stages/10_import.py 20_fit_zanatomy.py 30_model_gaps.py 40_clean_decimate.py 50_export.py   (blender -b)
  build.py                 # runs stages, then gltf-transform optimize, gltf-validator, budget checks, writes structures.json
  build/                   # intermediate .blend, warp.npz, report.html (fit errors, tri counts, 6-view renders)
→ app/public/model/pelvis.glb + app/public/model/structures.json
```
Rerun: `python pipeline/build.py` (or `npm run build:model`). Raw data never modified.

## 7. Licensing / attribution
- The GLB contains Z-Anatomy-derived meshes → it is an adaptation under **CC BY-SA 4.0**; HRA (CC BY 4.0) may be included.
  App code licensed separately (e.g. MIT).
- `ATTRIBUTION.md` + in-app credits screen + glTF `asset.copyright`: HRA (NIH HuBMAP, version, URL), Z-Anatomy (link,
  "warped to a female pelvis, decimated"), and BodyParts3D/DBCLS if Z-Anatomy's licence file requires it (**to verify**).
  Per-structure `source` field drives "where does this shape come from" in the info card.

## 8. Expected disagreements / open questions
1. Single GLB vs per-system lazy files (I say single; web engineer may want split for first paint).
2. Uterus/tube sub-regions: 3 uterus parts + 1 tube per side may be too coarse for teachers, too fine for novices.
3. Showing low-confidence MOD structures at all (vulva, broad ligament) vs hiding behind a "simplified" toggle.
4. Ureters clipped at the brim look truncated — include kidneys as faded context?
5. Who checks anatomical accuracy? No domain reviewer on the panel; I propose a checklist + renders for an external reviewer.
6. Descriptions: write our own vs adapt CC BY-SA Wikipedia text (licence-compatible, needs attribution).
