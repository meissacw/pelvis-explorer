# Round 1 — Web 3D / performance engineer

Versions checked with `npm view` on 2026-12-19: three 0.187.0, three-mesh-bvh 0.10.1, camera-controls 3.1.2,
vite 8.4.4, vite-plugin-pwa 2.0.0, vite-plugin-singlefile 2.3.4, @playwright/test 1.66.1, meshoptimizer 1.3.0,
@react-three/fiber 9.8.2, @google/model-viewer 4.4.0. Everything else below is design. Items marked **[spike]**
are assumptions I have not tested and that need a 1-hour prototype before we commit.

## 1. Stack — vanilla Three.js + Vite + TypeScript, with Preact for the UI panels
- **Not model-viewer**: it shows one model. Per-mesh picking, isolate, fade and clipping would all mean working against it.
- **Not xeokit**: the SDK is AGPL-3.0 (from memory, not re-checked). It is built for BIM, and its UI style doesn't suit students.
- **Not Babylon**: it works, but the core alone is several times larger than three, and the team skills here are Three.js skills.
- **Not React-Three-Fiber**: it adds React and the reconciler, about 45 KB more gzipped. It also makes per-frame
  render-on-demand and material swaps harder to reason about. The scene has about 200 static meshes and no
  component churn, so a declarative scene graph doesn't help. Debugging and performance work stay simplest in plain Three.js.
- **UI layer**: Preact plus signals (about 5 KB) for the structure tree, search, info card and toolbar. The 3D engine is
  a plain TS module (`engine/`) with an imperative API (`select(id)`, `setVisibility(id, mode)`,
  `setClip(...)`, `focus(id)`). The UI talks to it only through the store (§5), so the engine has no UI
  dependency and can be tested on its own.
- **Bundle target**: JS under 250 KB gzipped (three tree-shaken ≈150 KB, bvh ≈30 KB, camera-controls ≈15 KB, UI ≈30 KB).

## 2. Scene architecture
**Loading.** One GLB per organ system, compressed with meshopt (`EXT_meshopt_compression` + `KHR_mesh_quantization`).
I chose meshopt over Draco because its decoder is a single JS file with embedded WASM, which matters for the file:// build (§4), and it decodes faster on phones.
Load order:
1. `core.glb`: bony pelvis, uterus, tubes, ovaries, bladder, rectum. Shown as soon as it arrives.
2. Background, in order: urinary, GI, pelvic floor/muscles, vessels, nerves, ligaments.
   Each system's toggle shows a spinner until its file has loaded.

**Registry.** In the GLB, node name = `structure.id`, and there is one mesh per structure (the pipeline merges sub-parts unless
the metadata lists them as separate learnable structures). The engine keeps `Map<id, {mesh, system, baseMaterial, state}>`.

**Materials.** I recommend `MeshStandardMaterial` with no textures. Each system gets a base colour, and structures can override it.
Lighting is a hemisphere light, a camera-attached directional light, and a PMREM `RoomEnvironment` generated at runtime (no HDR download).
There are no shadows. Each structure gets its own material instance, so highlight and fade are uniform changes. All instances share
one shader program per variant, so per-structure materials cost no extra compiles.

**Picking.** three-mesh-bvh `computeBoundsTree` per mesh with `firstHitOnly`. BVH build time for about 300k tris is
assumed under 300 ms on a phone **[spike]**; if it is slower, build it in a worker or lazily on first tap. A raycast tests only meshes in
`shown` state; faded meshes are skipped, so users can tap through the x-ray layer.
A tap counts as a select only if the pointer moved less than 6 px and was down less than 300 ms; anything else is camera motion.

**Highlight.**
- Hover (pointer devices only): emissive tint at 0.25.
- Select: emissive pulse plus a thin outline. The outline is an inverted-hull back-face mesh drawn only for the selected structure,
  which is one extra draw call and needs no post-processing.
- I avoid `OutlinePass`/EffectComposer on mobile because full-screen passes cost fill-rate.

**Visibility modes per structure:** `shown | faded | hidden`.
- *Isolate* = selected is shown, everything else hidden.
- *Focus* = selected is shown, everything else faded.

**Fade / x-ray, and how it avoids transparency-sorting problems:**
- Faded meshes use opacity 0.12–0.2, `depthWrite:false`, `side:FrontSide` (DoubleSide transparent costs two passes)
  and a Fresnel rim added through `onBeforeCompile`, so a faded organ reads as a glassy outline rather than a muddy one.
- Opaque meshes draw first, then faded ones sorted back-to-front by object (three's default).
- At such low opacity with no depth writes, wrong order between overlapping faded organs is barely visible. Nothing opaque is ever
  transparent, so the classic "organ disappears behind a transparent one" bug cannot happen.
- No order-independent transparency; it isn't needed at this opacity.

**Clipping.** One global clipping plane, offered as the three anatomical planes (sagittal, coronal, axial), plus a slider.
This also teaches the planes themselves.
- Use `renderer.localClippingEnabled` and set the plane on every material.
- Cut faces are capped cheaply: clipped materials render `DoubleSide`, and back faces are shaded as a flat, darker version of the
  structure colour (`gl_FrontFacing` in the shader). This looks like a solid cut without a stencil pass.
- It requires closed meshes. HRA meshes are assumed watertight **[spike — the pipeline must check this]**.

**Camera.** camera-controls instead of OrbitControls, because it has built-in smooth transitions (`fitToSphere(sphere, true)`,
`setLookAt(..., true)`), damping, dolly-to-cursor and configurable touch mapping.
- Focus = animate to the structure's bounding sphere and orbit around its centre.
- A "Reset view" button and preset views (front, side, top, from below/perineal) are one tap each.
- Zoom is clamped to the model bounds so users can't get lost inside or far away.

**Labels.** DOM labels in one absolutely-positioned layer, projected each frame only while the camera moves.
I chose DOM over sprites because the text is crisp, screen readers can read it, it can be translated, and CSS can style it.
- Show at most the selected label plus about 8 nearby ones; never all 200.
- Leader lines are drawn in one SVG overlay.
- Occlusion is optional (one BVH ray per visible label, throttled).
- I don't use CSS2DRenderer as-is because it updates every label every frame; the custom layer is about 80 lines.

**Touch** (camera-controls `touches`):
- One finger: rotate. Two fingers: pinch zoom plus pan. Tap: select. Double-tap: focus. Tap on empty space: clear selection.
- No long-press-only features, because they can't be discovered.

## 3. Performance budget — mid-range phone (≈ Snapdragon 6-series / Mali-G57, 4 GB RAM)
| Item | Budget |
|---|---|
| Triangles visible, full scene | ≤ 300k (core ≤ 150k) |
| Draw calls | ≤ 250 (≈1 per structure + selection outline) |
| Textures | none (colour comes from materials) — 0 MB |
| GPU memory | ≤ 60 MB (geometry ≈15 MB quantized + BVH CPU-side ≈20 MB) |
| Download | core ≤ 3 MB, total ≤ 12 MB (meshopt + gzip) |
| Time to first model | ≤ 3 s on 4G after shell cached; ≤ 1 s from PWA cache |
| Frame rate | 60 fps desktop, ≥ 30 fps worst-case phone while orbiting |

**Render on demand.** The loop renders only when the camera is moving, a tween is running, or the state changed. When the model is
idle, GPU use is zero, which matters for phone battery.

**Adaptive quality.** Start at pixel ratio `min(devicePixelRatio, 2)` on desktop and 1.5 on mobile, with MSAA on.
Measure the median frame time over 30 moving frames. If it is above 28 ms:
1. Drop the pixel ratio to 1.
2. Then turn MSAA off (needs a context recreate, so do it only once).
3. Then turn the Fresnel x-ray into a plain transparent material.

Over-budget data (whole-body vessels at 394k, spinal cord, discs) must be cropped and decimated in the pipeline, not culled at runtime.

## 4. Distribution & "very easy to start"
1. **Hosted PWA** (primary): `vite build` → static `dist/` → GitHub Pages via an Actions workflow.
   - vite-plugin-pwa (Workbox) precaches the app shell and all system GLBs. With the "Install app" prompt, users get offline use
     from then on.
   - GLBs are named by content hash so updates replace the cache cleanly.
2. **Double-click file, no server**: a second build target produces **one self-contained `pelvis-explorer.html`**.
   - It uses vite-plugin-singlefile; the GLBs are embedded as base64 inside the bundle.
   - Instead of `fetch`, the loader calls `GLTFLoader.parse(arrayBuffer)` on the decoded data, which avoids all the file://
     restrictions on fetch and module imports.
   - The meshopt decoder carries its WASM inline, so no extra files are needed.
   - Cost: +33 % size (≈16 MB HTML) and roughly a second of decoding on start.
   - It can go on a USB stick, an LMS upload or an email attachment.
   - **[spike]**: confirm Chrome, Edge, Firefox and Safari open it from file:// with WebGL and the WASM decoder working.
3. **No `.exe` launcher.** SmartScreen and antivirus warnings would undo the "easy" goal, and the single HTML file covers the same need.

Both targets come from the same code. The only difference is an `AssetSource` interface: `fetch` in the hosted build, `inline` in the file build.

## 5. App state & data contract
**Store state:** `{ visibility: Record<id,'shown'|'faded'|'hidden'>, selected?: id, hovered?: id, mode: 'explore'|'tour'|'quiz',
clip: {plane:'sagittal'|'coronal'|'axial'|null, offset:number}, camera: preset|{pos,target}, loadedSystems: Set }`.
- It is serialised to the URL hash (`#sel=uterus&clip=sagittal:0.1`) so a teacher can share a link to a view. The hash holds no personal data.

**`structures.json` (pipeline → app)** — the GLB stays geometry-only and the text stays out of it:
```json
{ "schema": 1, "units": "m", "up": "+Z",
  "systems": [{ "id":"reproductive", "name":"Reproductive organs", "color":"#D9779A",
                "file":"reproductive.glb", "load":"core|lazy", "defaultVisible":true }],
  "structures": [{ "id":"uterus-body", "system":"reproductive", "parent":"uterus",
                   "name":"Body of uterus", "plainName":"Main part of the womb", "synonyms":["corpus uteri"],
                   "side":"midline|left|right", "color":null, "labelAnchor":[x,y,z],
                   "bounds":{"center":[..],"radius":..}, "tris":1234,
                   "source":"HRA-VH-F", "license":"CC-BY-4.0", "fidelity":"atlas|fitted|schematic",
                   "infoKey":"uterus-body" }],
  "groups": [{ "id":"uterus", "name":"Uterus", "children":["uterus-body","cervix", "..."] }] }
```
- Descriptions, tours and quizzes live in `content/<lang>.json` keyed by `infoKey`, so content authors never touch the pipeline.
- `fidelity` drives a small badge ("approximate shape") on fitted or schematic parts.
- A validation script checks the contract:
  - every `id` exists as a node in exactly one GLB, and every GLB node has an `id`;
  - the triangle budgets per system are met.
  - It runs in CI and in the pipeline.

## 6. Testing
- **Unit (Vitest)**: store reducers, URL-hash round trip, the tap-vs-drag classifier, the contract validator.
- **Pipeline/contract check (Node, @gltf-transform/core)**: node names, triangle counts, file sizes against budget, and that every mesh is closed.
- **E2E (Playwright, headless Chromium with `--use-angle=swiftshader`)** using a test hook, `window.__pelvis`, present only in test builds:
  - `pickAt(x,y)` returns an id. Assert that tapping the projected uterus centre selects `uterus-body`.
  - Isolate / fade / clip tests compare screenshots against stored baselines with a tolerance (SwiftShader output is deterministic enough on one CI image).
  - `renderer.info` asserts draw calls ≤ 250 and visible triangles ≤ 300k.
  - Mobile: Playwright `devices['Pixel 7']` and `['iPhone 14']` (WebKit), using touch events for tap, pinch and double-tap.
  - file:// build: open `file:///…/pelvis-explorer.html` and assert the first model renders.
  - PWA: go offline after first load, reload, and assert the app works.
- **Not CI-testable: real GPU frame rate.** Before each release, run a manual checklist on one mid-range Android phone and one iPhone,
  using an on-screen fps overlay (`?debug`).

## 7. Open questions / expected disagreements
1. **Data expert**: per-structure meshes (≈200 draw calls, needed for picking and highlight) vs merging for size. I will push back on
   merging anything that a student can select. Draco vs meshopt: I need meshopt for the single-file build.
2. **Data expert**: how much splitting? HRA gives the uterus 11 parts (internal os, cornua…). These are probably too granular
   for novices as separate meshes; I suggest the pipeline merges them, keeping the parts as `groups` only where UX wants them.
3. **UX expert**: hover effects don't exist on touch, so every feature must work by tap alone. Is "Focus" (fade others) better as the
   default on select than "keep context"? Do we show a label for every visible structure or only on demand? (I recommend on demand
   for performance and clutter.)
4. **UX expert**: Preact is enough for panels, search and cards. If UX wants a component library (e.g. shadcn), that pulls in React;
   about 40 KB more is acceptable but should be a conscious decision.
5. **Both**: the single-file HTML is ≈16 MB. Is that acceptable to share, or should the offline package ship as a small zip
   holding the HTML plus a `.glb` folder? No: file:// fetch blocks that layout, which is why I prefer one file.
6. **Spikes to run before the build phase**:
   - file:// single-file load in 4 browsers;
   - BVH build time on a phone;
   - whether HRA meshes are watertight (for clip caps);
   - meshopt size of the cropped dataset.
