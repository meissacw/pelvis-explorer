# Round 2 agenda (moderator)

All three R1 proposals: `r1-data-pipeline.md`, `r1-web-engine.md`, `r1-learning-ux.md`.

## Moderator rulings (binding — from the user's request, not open for debate)
- M1. "All structures included": v1 includes external genitalia (vulva, clitoris, labia), vagina, urethra,
  perineal body, uterine ligaments, pelvic floor, vessels, nerves. Presentation is neutral and clinical;
  modelled parts carry an honesty badge. Nothing is dropped to a later version.
- M2. Must run on an average phone and open with no install. The double-click single HTML file and the
  hosted PWA are both required deliverables.
- M3. No anatomy reviewer exists. Mitigation must be designed in (sources, honesty badges, terminology
  from Terminologia Anatomica), not deferred.

## Contested points — each expert states a position + reason, max ~80 words each
1. One GLB vs per-system files (and how this works with the single-file HTML).
2. Granularity: uterus (fundus/body/cervix?), tubes (4 parts?), bladder parts, bones (left/right hip bone as one or ilium/ischium/pubis?). Kidneys/upper ureters as context?
3. Triangle budget: data said ~150k / ≤1.5 MB, web said ~300k / ~3 MB core. Pick one.
4. Peel-away layers: name the exact layers given the actual data (no skin/fat in our data unless added).
5. Fade/x-ray + outline: default behaviour on select (fade others or not), mobile cost.
6. Cut plane: closed/manifold meshes required? Who guarantees it, and fallback if not.
7. Content: write our own short descriptions vs adapt Wikipedia (CC BY-SA). Who drafts, what fields.
8. UI framework: Preact vs vanilla vs other.
9. Colours: palette ownership (app vs data); hue per system as UX proposed — any objection?
10. Vessels: HRA lacks iliac/ovarian vessels; modelled ones — how many, and is the HRA pelvic subset enough?
11. Quiz and tours scope for v1 — which exactly.
12. Anything else you disagree with in the other two proposals.

Write your answers to `docs/panel/r2-<your-role>.md`. Mark each point AGREE (with whom) or DISAGREE (+ proposal).
