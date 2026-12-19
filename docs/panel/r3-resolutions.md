# Round 3 — proposed resolutions (moderator)

Each expert answers ACCEPT or OBJECT (+ one-line reason and counter) per item. Silence = accept.

- R1. **Files:** one `pelvis.glb` (meshopt + quantisation). Split into per-system files only if measured size > 2 MB.
- R2. **Budget:** target ≤ 200k triangles with everything on; CI hard caps 250k triangles and 2 MB compressed GLB.
- R3. **Kidneys + full ureters:** included in group "Context", rendered faded (ghost) by default so the ureter never looks cut off; one tap makes them solid.
- R4. **Fallopian tubes:** keep 4 selectable regions IF, after the pipeline's repair pass, each region is a closed, non-overlapping mesh; otherwise one mesh per tube, with region names shown as label anchors in the "Journey of an egg" tour. The pipeline decides by measurement and records it in the build report.
- R5. **Selection behaviour (UX version):** tapping in 3D = outline + card, no fade. Choosing from list/search/tour/quiz = outline + fade others (it may be hidden). The card always has a "Fade others / Show all" toggle.
- R6. **Peel-away:** 4 steps (UX wording): Everything → without muscles & ligaments → bones, vessels & nerves → bones only. Separate "Hide bones" toggle. Each structure has an integer `layer` set by the pipeline.
- R7. **Vessels:** keep HRA pelvic vessels + ~16 modelled schematic vessels (aortic bifurcation, common/internal/external iliac, ovarian, uterine, vaginal etc.), `fidelity: "modelled"`. The uterine artery must cross over the ureter.
- R8. **Colours** live in the app config (palettes: colour-blind-safe default, textbook, light/dark). Data carries only `system`. Muscle-orange vs artery-red pair checked with a CVD simulator during build.
- R9. **Data contract:** `structures.json` (pipeline-owned: id, parent, system, layer, fidelity, fitError, closed, labelAnchor on surface, neighbours, taId) + `content/en.json` (UX-owned: title (TA term), everyday name, what it does, where it is). Joined on `id`. GLB axis is Y-up (glTF standard).
- R10. **Closed meshes:** pipeline runs repair + validation; any structure still open is flagged `closed:false` and rendered with back-face tint, no cap. Hollow organs are solid in v1 (no lumen) — stated in the about screen.
- R11. **Quiz targets:** only `fidelity` ∈ {atlas, fitted} and ≥ 8 mm.
- R12. **Tours (6):** the 5 UX tours + "External anatomy, from below". Both quiz modes.
- R13. **Tooling:** `@gltf-transform/cli` approved as a dev dependency.
- R14. **Picking:** BVH + 12 px ring fallback for thin structures; label anchors on surface.

After this round the web engineer writes the consolidated `docs/ARCHITECTURE.md`.

## Round 3 outcome — CONSENSUS (2026-12-19)
All 14 resolutions accepted, with these amendments (each accepted by the moderator; no expert objected to another's amendment):
- R1/R2 (web): > 2 MB compressed fails the build; fix by shrinking or splitting vessels+nerves into a lazily loaded second GLB.
- R6 (data): `layer` 1 surface (vulva, superficial perineal muscles, perineal body), 2 muscles & ligaments, 3 organs incl. Context, 4 vessels & nerves, 5 bones. Peel steps hide 1–2, then 1–3, then 1–4. "Hide bones" toggle hides 5.
- R7 (data): uterine arteries come from HRA (not modelled); ~16 modelled tubes = aortic bifurcation, common/internal/external iliac arteries, external iliac veins, internal pudendal, vaginal, ovarian arteries & veins (L/R). Uterine-artery-over-ureter verified numerically (7 mm L, 21 mm R anterior), not yet visually.
- R9 (web + UX): structures.json adds side, level, defaultVisible, bounds, source, tris, named labelAnchors[]; content/en.json adds synonyms[], pronunciation, references[], reviewStatus.
- R11 (UX): quiz includes modelled structures ≥ 8 mm with anchors from anchors.yaml; excludes `closed:false` sheets; feedback shows the "Simplified drawing" badge.
