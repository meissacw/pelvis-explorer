# Round 2 — Web 3D / performance engineer

Rulings M1–M3 are accepted. A consequence of M2: the "≈16 MB single HTML" worry in my R1 goes away if the data budget
below holds, because a GLB under 3 MB becomes under 4 MB once base64-encoded.

**1. One GLB vs per-system — AGREE (data).**
- One `pelvis.glb` with the systems as top-level groups. At ≤ 3 MB, lazy-loading per system saves under 1 s on 4G but
  adds loading states to every toggle and a second code path in the single-file build.
- The engine still reads one `AssetSource` (fetch or inline), so splitting later is a config change.
- Condition: if the compressed GLB goes over 4 MB, the pipeline splits off `vessels+nerves.glb` as a lazy file. CI enforces this.

**2. Granularity — AGREE (UX) on behaviour, AGREE (data) on meshes, DISAGREE (data) on kidneys.**
- Meshes:
  - uterus: fundus, body and cervix;
  - tubes: one per side;
  - bladder: one mesh plus the trigone;
  - bones: ilium, ischium and pubis kept separate, grouped as "Hip bone L/R".
- Engine rule: the **first tap selects the parent group** (Uterus, Hip bone), and a **second tap on the same group selects the
  sub-part**. The tree mirrors this. A parent can be selected only if `parent` is set in the data.
- **Kidneys and full ureters stay in** as context, hidden by default, at about 2k tris each. UX tour 4 ("kidney → ureter →
  bladder") needs them, and a ureter clipped at the brim looks broken.

**3. Triangle budget — AGREE (data), with a hard cap.**
- Target **150k** tris and **≤ 2 MB** GLB. The CI hard limit is **250k / 3 MB**, which leaves room for the M1 additions (vulva,
  perineal muscles, extra vessels) without arguing again.
- My R1 300k was a ceiling, not a target. 150k is better for overdraw in x-ray mode.

**4. Peel-away layers — AGREE (UX, 4 stops).**
- Every structure gets an integer `layer` in `structures.json`, assigned in pipeline config. It is not derived from `system`,
  because the vulva is reproductive but superficial.
- The 4 stops:
  1. **Everything**
  2. **Without muscles**: hides pelvic floor, perineal and wall muscles. The vulva goes with the perineal layer.
  3. **Bones, vessels & nerves**: hides organs.
  4. **Bones only**: ligaments stay with the bones.
- There is no skin/fat stop, because we have no skin data.
- UX owns the stop labels.

**5. Fade + outline on select — AGREE (UX): fade-others on by default, with tier fallback.**
- **Outline**: a screen-space inverted hull, with the vertex offset in clip space so the thickness is in pixels (2 px for select, 1 px for hover).
  It adds one draw call and needs no post-processing.
- **Cost**: fade-others means about 100 transparent meshes overlapping. Overdraw is the mobile risk, not draw calls.
  Faded meshes are FrontSide only, use `depthWrite:false`, and the Fresnel ghost shader.
- **Fallback**: if the adaptive-quality check measures a median frame time over 28 ms, faded parts become *opaque desaturated
  grey* (UX's own fallback), with no transparency.

**6. Cut plane — AGREE (UX on a tinted cap); DATA guarantees closure.**
- The pipeline must emit `closed: true|false` per structure after its manifold check, and CI rejects a non-closed mesh unless it is
  on a sheet whitelist (broad ligament, perineal membrane, obturator membrane).
- **Closed meshes**: back faces are drawn as a darker flat colour, which reads as a solid cut.
- **Open meshes**: both sides are drawn in the normal colour, with no cap. This is honest about being a sheet.
- There is no stencil capping. Its per-structure stencil passes would double draw calls.

**7. Content — AGREE (UX: write our own).**
- We write short text ourselves, so it carries no CC BY-SA text-licence entanglement, and fact-check it against cited open sources (OpenStax
  *Anatomy & Physiology*, CC BY; Wikipedia only as a cross-check).
- **Drafting**: UX drafts the text and the data expert checks the anatomy.
- **Content fields** (I need only these): `name`, `medicalName` (TA2 term), `synonyms`, `summary`, `where`,
  `neighbours[]`, `sources[]`, `reviewStatus`.
- **Engine rule for the badge** (it is never hand-entered, so it can't drift — this addresses M3):
  - `source:"hra"` → no badge;
  - `fitted` → "Approximate";
  - `modelled` → "Simplified shape".

**8. UI framework — keep Preact + signals.**
- The bottom sheet, ARIA tree, search, tours, quiz and undo add up to roughly 15 components. Hand-built DOM gets messy at that size,
  and React adds about 40 KB for nothing we need.
- Neither proposal asked for React or shadcn, so I treat this as agreed unless someone objects.

**9. Colours — AGREE (UX owns the palette in the app; data ships no colours).**
- I retract the `color` field from my R1 schema. The app maps `system` plus an optional `shade` index (0–2) from UX's table.
- Two caveats to check under real lighting:
  - muscle `#E69F00` vs artery `#D55E00` can merge in shadow, so I suggest lowering muscle lightness;
  - urinary yellow next to ivory bone needs more saturation.
- I will build a palette test page (all systems, both themes, CVD simulation) as part of the build.

**10. Vessels — AGREE (data's list; about 13 modelled meshes).**
- HRA's pelvic subset plus the modelled aortic bifurcation, common, internal and external iliac arteries, external iliac veins, and
  ovarian A/V (L/R) is enough.
- One mesh per *named* vessel and side. Unnamed small branches are merged into their parent or dropped.
- **Engine addition: thin-structure picking.** If the centre ray misses, it casts 8 rays in a 12 px ring and picks the nearest
  hit. Without this, nerves and vessels can't be tapped on a phone.

**11. Tours and quiz — AGREE (UX): all 5 tours plus both quiz modes ("Find it", "Name it").**
- A tour step is a serialised app state (the same schema as the URL hash) plus a caption, in `content/tours.en.json`.
- Quiz items are generated from structures with `level:"core"`. No hand-authored quiz data is needed.
- M1 implies a 6th tour, "External anatomy & perineum", worded clinically. UX writes it.

**12. Other points**
- **DISAGREE (UX §7, now overruled by M1)**: the vulva and external genitalia are in v1. I propose they belong to layer 1,
  visible under "Everything", with no special hiding. A "hidden by default" carve-out would contradict M1, so it is UX's call
  on wording only.
- **Schema merge** (resolves a data vs UX clash: data's `name`/`plainName` vs UX's `name`/`medicalName`):
  - **`structures.json` (pipeline-owned)**: `id` (snake_case — AGREE data), `system`, `parent`, `side`, `layer`, `level`, `source`,
    `fitted`, `confidence`, `closed`, `uberon`, `tris`, `bounds`, `labelAnchor`, `defaultVisible`.
  - **`content/en.json` (UX-owned)**: all text.
  - The two files are joined on `id`. CI checks that every id has content and a GLB node.
- **`labelAnchor`** must be a point *on the surface* (nearest surface point to the centroid). A centroid can fall outside
  curved parts such as tubes and ureters.
- **Long-press → hide (UX)**: accepted, because the card button gives the same action, so nothing is long-press-only.
- **Opening one-turn spin**: accepted. Render-on-demand stops it after the turn, and reduced-motion disables it.
- **Still to spike, unchanged from R1**: the file:// single-file build in 4 browsers, BVH build time on a phone, and real overdraw
  fps with fade-others on a mid-range phone.
