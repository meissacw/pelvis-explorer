# Status — Pelvis Explorer v1 (2026-12-19)

## Deliverables
- `app/dist-single/pelvis-explorer.html` — 2.33 MB, double-click to open, offline, no install.
- `app/dist/` — hosted PWA (installable, offline after first visit). Not yet deployed anywhere.
- `app/public/models/pelvis.glb` — 1.02 MB, 154 meshes, 172.7k triangles; `structures.json` 164 entries.
- `content/` — 164 structure texts, 6 tours (42 steps), quiz (Find it / Name it).
- Design record: `docs/ARCHITECTURE.md`, panel rounds in `docs/panel/` (R1 proposals → R2 positions → R3 consensus).

## Verified
- Pipeline full clean build (`npm run build:model`, ~6.5 min); Khronos validator 0 errors on uncompressed export; all meshes closed.
- 14 Blender preview renders reviewed (`pipeline/out/renders/`).
- Vitest 20/20; Playwright 55 passed / 0 failed / 18 platform skips (desktop Chromium, Pixel 7, iPhone 14 WebKit) incl. file:// single file, offline PWA, axe (no serious/critical).
- Content check: 164/164 ids, schema OK, Flesch 76.5.
- Single file opened manually in the app's built-in browser (phone width): loads, onboarding, tap-to-select, info card, honesty badge all work.

## Not verified
- Real hardware: all rendering ran on SwiftShader (software GPU). Frame rate on a real mid-range phone unknown.
- file:// and offline in Safari and Firefox (only Chromium for file://; WebKit for the hosted build).
- Anatomical accuracy: no clinician review. 54 structures are modelled ("Simplified drawing" badge), fitted parts carry 1.9–2.8 mm mean fit error. Texts are `reviewStatus: draft`.
- CI workflow `.github/workflows/ci.yml` never run (no git repo / remote).
- Whether Z-Anatomy's licence also requires a BodyParts3D/DBCLS credit (open question in `ATTRIBUTION.md`).

## Known limits
- Hollow organs are solid (no lumen) — stated in About.
- Uterine fundus surface slightly lumpy (HRA source patches); right uterine vein ends in a short stub; left ovarian vein ends where the (unmodelled) renal vein would be.
- `taId` (Terminologia Anatomica IDs) null for every structure — no offline TA2 source.
- Hosted JS 250.4 KiB gzip, just over the 250 KiB target (under the 300 KiB cap).

## Licence
Combined model CC BY-SA 4.0 (HRA CC BY 4.0 + Z-Anatomy CC BY-SA 4.0). See `ATTRIBUTION.md`.


## Hosting (2026-12-19)
- Live: https://meissacw.github.io/pelvis-explorer/ (repo github.com/meissacw/pelvis-explorer, public).
- Deployed by `.github/workflows/ci.yml` on push to `main`, gated on the Chromium E2E job (desktop, Pixel 7).
- iPhone 14 (WebKit) E2E runs on macOS, because Linux WebKit ignored the iPhone viewport. CI run 50459098201 is all green.
- Excluded from git: `data/raw/` (third-party sources), `pipeline/build/*.blend`, `.claude/`, build outputs.
- Open question: there is no skin layer (by design, ARCHITECTURE.md). Adding one is pending the user's decision.

## Goal added 2026-12-22: "Ultra realistic"
- Sample built: `app/prototypes/realism/realism-sample.html` (12.7 MB, offline). Left ovary + tube, illustration look and dissection look side by side.
- Rebuild: `bash pipeline/prototypes/build_realism_sample.sh [scale]` (~2 min at full size). Not wired into the app, CI or the hosted site.
- From our model: ovary shape, tube path. Tube thickness, fimbriae, mesosalpinx, vessels, follicles, corpus luteum and fat are procedural. Ligaments are shortened with cut ends. No clinician review.
- Checked: glTF validation has no errors; screenshots at desktop and phone widths; 8.1 ms/frame with both looks (1500x860, Intel laptop). Not checked: a real phone, Safari, Firefox.
- Known flaws: faint seam where the ligament meets the ovary and where the tube meets the fimbriae; about 340k triangles per look, too many to repeat for all 164 parts.
- Decision 2026-12-22: take the **illustration** look forward. The dissection look is parked.

## Illustration look in the app (2026-12-22)
- Applies to all 154 meshes. New default colours "Natural"; "Colour-blind safe" and "Textbook" remain in Settings and get the same surfaces. A device with saved settings keeps its saved colours.
- How: one shared tissue shader + one 62 KiB tiling texture (`pipeline/tissue_texture.py`), tissue settings in `app/src/config/tissue.ts`, part colours in `palette.ts`. Stage 50 adds `_SHADE` (crease shading from the part's own shape) and `_FIB` (fibre direction for muscles and ligaments).
- Studio reflections, key light with shadows, soft light falloff. Shadows are off on weak devices, when frames are slow, while cutting and in battery saver; battery saver also turns surface detail off.
- Fibres follow each part's long axis. Fibres, fine vessels and colours are artistic, not measured (stated in About). No clinician review.
- Size: `pelvis.glb` 1.57 MB (was 1.02; target 1.5, cap 2). Single file 3.27 MB (was 2.44; target 3.5 MiB, cap 4 MiB). JS 253.7 KB gzip (target 250, cap 300). 155 draw calls.
- Speed on an Intel i7-1365U laptop, 1366x820, time for two frames: 22.4 ms (was 19.7) at 1x, 24.7 ms (was 20.9) at 2x.
- Also fixed, from v1: genitofemoral nerves were partly inside out; dark patches on see-through bowel in X-ray mode; the "cut" visual test compared the wrong picture (it never loaded the cut view); taps are now timed by event timestamps, so a slow frame cannot turn a tap into a long press.
- Shapes are unchanged: the triangle count is the same, so close-ups still show v1 geometry (lumpy uterus top, simple fimbriae).
- Review tool: `npx tsx scripts/look.ts <outDir> [--phone]`.
- Not checked: a real phone, real Safari, Firefox.
