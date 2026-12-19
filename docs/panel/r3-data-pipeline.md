# Round 3 — Anatomy & 3D data pipeline expert

| Item | Answer | Note |
|---|---|---|
| R1 Files | ACCEPT | The pipeline will also be able to output one file per system, switched by a config flag. |
| R2 Budget | ACCEPT | |
| R3 Kidneys + full ureters | ACCEPT | Kidney capsule only, about 1.5k triangles each. |
| R4 Tubes | ACCEPT | Measured in the repair step; the result is recorded in `build/report`. |
| R5 Selection | ACCEPT | |
| R6 Peel-away | ACCEPT, with a mapping | The model now has a surface layer (M1: vulva, superficial perineal muscles, perineal body). Proposed `layer` integers: 1 surface, 2 muscles & ligaments, 3 organs (incl. Context), 4 vessels & nerves, 5 bones. Step 2 ("without muscles & ligaments") hides layers ≤ 2, step 3 hides ≤ 3, step 4 hides ≤ 4. |
| R7 Vessels | OBJECT (wording only) | Do not model the uterine artery: HRA already has it on both sides. The over-the-ureter relation is already correct (see below). The modelled set should be: aortic bifurcation, common/internal/external iliac A, external iliac V, internal pudendal A, vaginal A, ovarian A/V (L/R). That is about 16 tubes. |
| R8 Colours | ACCEPT | |
| R9 Data contract | ACCEPT | `fidelity` values: `atlas \| fitted \| modelled` (as in R7/R11). |
| R10 Closed meshes | ACCEPT | |
| R11 Quiz targets | ACCEPT | |
| R12 Tours | ACCEPT | The "from below" tour depends on the modelled surface layer. All of it is `modelled` and will be shown with the honesty badge. |
| R13 Tooling | ACCEPT | |
| R14 Picking | ACCEPT | The pipeline computes `labelAnchor` as the surface point nearest the centroid. |

## Check behind R7 (`scratchpad/panel-data/cross.py`)
- **Method:** I found where the HRA uterine artery and the HRA ureter come closest when viewed from the front (coronal projection), then compared their front-to-back position at that point.
- **Result:** on both sides the artery lies **in front of** the ureter (left gap 7 mm, right gap 21 mm). This is the textbook relationship, so no geometry needs editing.
- **Not done:** I have not checked this visually.
