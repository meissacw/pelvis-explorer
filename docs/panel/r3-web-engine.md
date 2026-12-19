# Round 3 — Web 3D / performance engineer

| # | Answer | Note |
|---|---|---|
| R1 | ACCEPT | R1 and R2 interact. With a hard cap of 2 MB, the split clause can only apply if the cap is raised. I read the rule as "over 2 MB → the build fails; the fix is either reducing the data or splitting vessels and nerves into a lazy second file". The engine supports both. |
| R2 | ACCEPT | A 200k target is fine for overdraw because the fade fallback tier exists. The cap is checked in CI with `renderer.info` and the GLB inspection. |
| R3 | ACCEPT | Kidneys and ureters are drawn as ghosts by default: a few more transparent meshes, but the overdraw is small because they sit at the edge of the view. |
| R4 | ACCEPT | Label anchors are needed for tube regions even when the tube is one mesh. The pipeline should emit `labelAnchors` (plural, named) for that case. |
| R5 | ACCEPT | This is cheaper on mobile than fade-by-default, because fade appears only when the user asks for it. |
| R6 | ACCEPT | "Hide bones" is an independent visibility mask applied after the layer step. |
| R7 | ACCEPT | One mesh per named vessel and side. The 12 px ring picking (R14) is what makes them tappable. |
| R8 | ACCEPT | The CVD check goes on the palette test page and into a Playwright screenshot. |
| R9 | ACCEPT | Additions to the pipeline file that the engine needs: `side`, `level` (core/detail, used for labels and quiz), `defaultVisible`, `bounds` (sphere, for focus), `source` (drives the badge together with `fidelity`), and `tris`. These are additions, not an objection. |
| R10 | ACCEPT | The about screen will say that hollow organs are shown solid. |
| R11 | ACCEPT | "≥ 8 mm" will be measured as the bounding-sphere diameter from `bounds`. |
| R12 | ACCEPT | A tour step uses the URL-hash state schema plus a caption. |
| R13 | ACCEPT | — |
| R14 | ACCEPT | — |

No objections.
