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
