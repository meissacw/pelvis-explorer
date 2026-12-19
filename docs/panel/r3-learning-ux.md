# R3 — Learning-UX answers

| # | Answer | Note |
|---|---|---|
| R1 | ACCEPT | |
| R2 | ACCEPT | |
| R3 | ACCEPT | Tree label for the group: "Context (kidneys & upper ureters)". |
| R4 | ACCEPT | |
| R5 | ACCEPT | Button wording: "Fade others" / "Show all". |
| R6 | ACCEPT | Name the bones toggle "Hide bones", next to the stepper. |
| R7 | ACCEPT | |
| R8 | ACCEPT | Fallback if the CVD check fails: muscles change to rose `#E07A8F`. |
| R9 | ACCEPT, with additions | `content/en.json` also carries `synonyms[]`, `pronunciation`, `references[]` and `reviewStatus`. Search needs the synonyms, and the M3 ruling needs the references. These are UX-owned fields and the pipeline is not affected. |
| R10 | ACCEPT | About-screen line: "Hollow organs are shown solid; their inner space is not modelled." |
| R11 | **OBJECT** | This rule leaves out the vagina, urethra, vulva/clitoris, perineal body and the iliac/ovarian vessels. They are core learning targets, and M1 requires them. **Counter:** "Find it" and "Name it" test *location*, not exact shape. So include `modelled` structures ≥ 8 mm whose anchors come from `anchors.yaml`. Exclude only `closed:false` sheets (broad ligament, membranes). If the question is about a modelled part, the answer feedback shows its "Simplified drawing" badge. |
| R12 | ACCEPT | |
| R13 | ACCEPT | |
| R14 | ACCEPT | |
