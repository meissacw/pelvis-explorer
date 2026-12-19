# Round 2 — Anatomy & 3D data pipeline expert

## New measurements (prototype, headless Blender 5.3; script `scratchpad/panel-data/proto.py`, outputs in `…/panel-data/out/`)
A prototype ran the whole proposed pipeline on real data: HRA pelvic set, plus Z-Anatomy muscles, nerves, ligaments, femur and L5 warped by affine ICP + TPS. It then merged parts, clipped to the pelvis, repaired, decimated to the R1 budgets, and exported.
- **105 meshes, 158.6k triangles.** Plain GLB (float32) is 2.99 MB, or 2.38 MB gzipped.
  **Draco GLB (14-bit positions, 8-bit normals) is 0.50 MB.**
- **The meshopt size is NOT measured.** The tool (gltf-transform or gltfpack) isn't installed, and the panel isn't allowed to install it.
  My expectation is meshopt + quantisation + gzip ≈ 0.6–1.0 MB. This needs one `npm i -D @gltf-transform/cli` in the build phase to confirm.
- **Closed (manifold) meshes:**
  - Raw input: 65 of 105 meshes are closed. HRA bones and most Z-Anatomy parts are closed. **All 21 HRA pelvic vessels,
    rectum, sigmoid, uterus, tubes and bladder are open.**
  - After voxel remesh (0.8 mm organs, 0.5 mm thin parts) and decimation: **99 of 105 are closed.**
  - The 6 left (uterus, both tubes, both femurs, IVC) have 2–12 bad edges each. These come from decimation or from clip-and-fill.
    A final repair pass will fix them, but I haven't verified that yet.
- Side effect of the voxel remesh: hollow HRA organs become solid shells, so a cut shows a filled section with no lumen.
- Blender warned "mesh not valid" on 15 meshes at export. The pipeline needs `mesh.validate()` after hole fill; this isn't done yet.
- Not done: no visual review of any of this.

## Positions

**1. One GLB vs per-system — DISAGREE (with web).**
Everything fits in roughly 1 MB (Draco measured at 0.50 MB). Splitting adds no first-paint gain, but it does add load-state UI, spinners and cache entries.
It also brings the single HTML file from ≈16 MB down to ≈2 MB. Proposal:
- v1 ships one `pelvis.glb` with system group nodes.
- The pipeline can emit per-system files with a config flag, and the loader takes a file list either way.
- If the measured meshopt size goes over 2 MB, I switch to web's split.

**2. Granularity — AGREE with web and UX: one mesh per learnable structure, plus a parent hierarchy** (group nodes in the GLB and `parent` in the JSON).
- **Hip bone**: an L/R parent, with ilium, ischium and pubis as children. Tapping selects the whole hip bone; the children are "More parts".
- **Uterus**: fundus, body and cervix. The merged shell is split back by nearest original patch.
- **Tubes**: 4 parts each as children. The "egg journey" tour needs the fimbriae and ampulla.
- **Bladder**: one mesh. Trigone and orifices are folded in.
- **Kidneys**: include the capsule only, decimated to about 1.5k triangles each, plus the full ureters. They are faded context, and tour 4 needs them.

**3. Triangle budget — DISAGREE with 300k / 3 MB; set the hard cap at 200k triangles and ≤ 1.5 MB.**
- What I measured: 158.6k triangles covers every source structure.
- M1 additions add about 25k: vulva, perineal muscles, uterine ligaments, modelled vessels, kidneys.
- At this viewing scale, more triangles don't teach anything more, and the lower count halves BVH memory and build time on phones.
- The pipeline's validation step fails the build if the cap is exceeded.

**4. Peel-away layers — the pipeline assigns a `layer` to every structure.** The stepper has 5 stops, each removing one layer from the outside in:
1. All
2. − Surface (vulva, superficial perineal muscles, perineal body)
3. − Muscles & ligaments (pelvic floor, wall muscles, all ligaments)
4. − Organs
5. − Vessels & nerves, which leaves bones only

There is also a separate **"Hide bones"** toggle, because organs seen without the bony bowl in the way is the view students want most.

**5. Fade on select — AGREE with UX** (fade others to about 15 % and keep the selected part's colour), with a "keep context" setting.
On the pipeline side I guarantee outward, consistent normals (recalculated), which FrontSide fading needs. Mobile cost is web's call.

**6. Cut plane — the pipeline owns the guarantee.**
- `validate` fails the build if any mesh has non-manifold or boundary edges, apart from an explicit whitelist that has a stated reason.
- Repair order: merge by distance → voxel remesh if open → decimate → manifold repair → validate.
- Fallback for whitelisted meshes: web's back-face tint, which still renders on open meshes.
- Hollow organs are solid in v1. The info text says "cut surface", not "inside of the bladder".

**7. Content — AGREE with UX: write our own text.** Wikipedia and open textbooks are fact sources only; we don't copy their text. Content is split by owner:
- **`structures.json` (pipeline-generated):** id, parent, system, layer, side, bounds, labelAnchor, tris, source, licence, fidelity, fitErrorMm, and **neighbours**.
  The pipeline computes neighbours as structures within 3 mm of each other, then a person curates the list. This feeds UX's "Next to" links for free.
- **`content/en.json` (UX drafts, I check terms):** name, medicalName, the **TA2 term and ID** (M3), synonyms, pronunciation, summary, where, function, accuracyNote, reviewStatus.

**8. UI framework — AGREE with web (Preact + signals).** It has no effect on data.

**9. Colours — AGREE: the palette belongs to the app, keyed by `system`; the data carries no colour.** Web's `systems[].color` should therefore live in app config.
One check for UX: muscle orange `#E69F00` next to arterial vermillion `#D55E00` may merge for deuteranopes, and in the model they touch (iliacus and psoas run beside the iliac arteries). Please simulate that pair.

**10. Vessels — the HRA subset is NOT enough.**
- After filtering, HRA gives 21 pelvic meshes: the iliac veins, uterine A/V, rectal and sigmoid vessels, median sacral V, internal pudendal V, and the aorta and IVC tails.
- It has no aortic bifurcation and no iliac or ovarian arteries, so the uterine artery is connected to nothing.
- **Model 16 schematic tubes:** common, internal and external iliac A (L/R), external iliac V (L/R), internal pudendal A (L/R), ovarian A and V (L/R), plus the bifurcation joining them. All are marked `schematic`.
- The left ovarian vein drains into the HRA left renal vein and the right one into the IVC. Arteries are routed alongside the HRA veins.

**11. Tours and quiz — AGREE with UX's 5 tours + "Find it" + "Name it".**
- Data needed: tour 4 needs the kidneys and tour 2 needs the tube parts, both covered in point 2.
- **Proposal:** "Find it" draws only `atlas` and `fitted` structures, and only those whose bounds radius is at least 8 mm. Tiny or schematic targets make an unfair tap test. Schematic parts can still appear in "Name it".

**12. Other points.**
- (a) UX §7 "no external genitalia" is overruled by M1. The vulva is modelled smooth, low-poly and untextured, on the `surface` layer, with a `schematic` badge.
- (b) **Unify honesty values:** `fidelity` = `atlas | fitted | schematic` (web's names). UX maps them to wording. Fitted parts show their measured fit error in "Why?", e.g. "adapted from a male model; bones matched within 2.5 mm".
- (c) Web's `"up":"+Z"` is wrong for the GLB. glTF export is Y-up, so drop the field.
- (d) The pipeline computes `labelAnchor` as the surface point nearest the centroid, and `bounds`.
- (e) AGREE with web: meshopt over Draco, because the single-file build needs it.
- (f) **Needed from the user or coordinator:** approval to install `@gltf-transform/cli` (MIT, npm) as a dev dependency in the build phase, to measure the real meshopt size.
