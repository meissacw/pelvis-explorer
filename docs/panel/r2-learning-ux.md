# R2 — Learning-UX positions

I accept rulings M1–M3. Because of M1, my R1 proposal to leave the vulva out of v1 is withdrawn. External genitalia are shown like
every other structure: same colour family, same badge rules, visible by default, and with no special toggle. Hiding them by
default would suggest they are shameful.

## 1. One GLB vs per-system files: AGREE (data)
A single GLB, if the budget in point 3 holds (≤ 3 MB). For a novice, a system toggle that shows a spinner looks broken. Both
builds then load the same file. In the single HTML file it is inlined, and at ~3 MB the HTML is ~4–5 MB, not 16 MB.
Fallback (web) only if the measured file is > 4 MB: two files, `core.glb` holding everything visible by default and `extra.glb`
holding everything hidden by default. That keeps the spinner off every default view.

## 2. Granularity: AGREE with both, with one change. DISAGREE (data) on kidneys and tubes
The rule is **tap selects the organ, a second tap on the same organ drills into its part**. The card shows a breadcrumb,
"Uterus › Cervix", and the tree works the same way.
- Uterus: fundus, body, cervix (data's 3). Bladder: 1, with the trigone as a hidden "detail" part.
- Hip bone L/R as the group, with ilium, ischium and pubis as parts. Novices meet "hip bone" first.
- Tubes: keep the 4 HRA regions as parts (infundibulum + fimbriae, ampulla, isthmus). The "Journey of an egg" tour needs them
  (fertilisation happens in the ampulla). If they turn out to be overlapping patches like the uterus, accept 1 mesh per tube.
- **Kidneys + full ureters: include them** (~4k tris), hidden by default and shown by the urine tour. A ureter cut off at the brim
  looks like an error to a learner.

## 3. Triangle budget: AGREE (data)
~150k triangles visible by default, ≤ 1.5–3 MB. The web engineer's 300k becomes the hard cap for "everything on". What matters
to users is the phone frame rate and the first paint, not the polygon count. Structures added by M1 (vulva, ligaments,
perineal muscles) are low-poly anyway.

## 4. Peel-away layers with our data (no skin/fat): 4 named stops
1. **Everything**
2. **Without muscles & ligaments** (pelvic floor, wall muscles, perineal muscles, uterine and pelvic ligaments hidden)
3. **Bones, vessels & nerves** (organs hidden: reproductive incl. external genitalia, urinary, bowel)
4. **Bones only**

This is a stepper with labels. It hides whole systems, so it is cheap. I am not proposing skin.

## 5. Fade/x-ray + outline on select: PARTLY AGREE (web)
The default depends on where the selection comes from:
- **Tap on the model**: outline + emissive pulse, nothing else changes. The user can already see the part.
- **Pick from tree, search, tour or quiz answer**: auto-*Focus* (others faded), because the target may be hidden behind bone.

The card has two plain-word buttons: "See through others" (web's Focus) and "Show only this" (web's Isolate).
I accept the web engineer's inverted-hull outline, tap-through on faded meshes, and the adaptive fallback.

## 6. Cut plane: AGREE (web), owner = data
Closed meshes are required. The pipeline guarantees this (voxel remesh where needed), and the contract test fails the build on
any open mesh. Exceptions are genuine sheets: broad ligament, perineal membrane, obturator membrane. They are flagged `sheet`
and rendered double-sided, and a hollow cut on them is correct. I accept the web engineer's back-face tint cap.
UI: name the planes "Front-back cut (sagittal)", "Front cut (coronal)" and "Top-down cut (axial)", which teaches the terms.

## 7. Content: write our own. DISAGREE with adapting Wikipedia
Wikipedia text is above our reading level and would need attribution per entry. We write our own, using Wikipedia and OpenStax
*Anatomy & Physiology* (CC BY 4.0) as references only. **UX drafts the text. The data expert checks every name and id against
Terminologia Anatomica (TA2) / UBERON (M3)**. Content lives in `content/en.json` keyed by id (web's split):
`name` (TA English), `taLatin`, `taId`, `plainName`, `synonyms[]`, `pronunciation`, `summary` (what it does, 1–3 sentences),
`where`, `neighbours[]`, `references[]`, `reviewStatus` (`draft|self-checked`).
Display change from R1: the **title is the TA English name** ("Uterus") and the subtitle is the everyday name ("the womb").
Students need the term they will be examined on.

## 8. UI framework: AGREE (web)
Preact + signals, hand-written CSS with design tokens, no shadcn/React. Required: the Parts list is a real ARIA `tree`, and
the info card is announced through a live region.

## 9. Colours: AGREE (data) that the app owns the palette. DISAGREE (web) on putting `color` in `structures.json`
The palette lives in the app (`theme/palettes.ts`, keyed by `system`), so "Okabe-Ito / Textbook" and light/dark switch
without touching data. A per-structure override is allowed only for shades inside a family.
Final systems (9):

| System | Colour |
|---|---|
| bones | ivory `#E9E3D3` |
| ligaments | cool grey `#9AA7B0` (matte, darker than bone) |
| muscles | orange `#E69F00` |
| reproductive incl. external genitalia | reddish purple `#CC79A7` |
| urinary | yellow `#F0E442` |
| digestive | bluish green `#009E73` |
| arteries | vermillion `#D55E00` |
| veins | blue `#0072B2` |
| nerves | sky blue `#56B4E9` |

Risk: orange muscle vs vermillion artery under deuteranopia. Shape helps (thin tubes vs blocks). We will run a simulation check;
if they clash, muscles move to rose `#E07A8F`.

## 10. Vessels: AGREE (data's list)
Learners need these to be named and correct:
- aorta/IVC ends, common/internal/external iliac artery and vein, uterine artery and vein, ovarian artery and vein,
  internal pudendal artery and vein.
- **Must-get-right relation:** the uterine artery crosses *over* the ureter near the cervix ("water under the bridge"), a classic
  exam point. The modelled vessels must reproduce it.

Rectal, sacral and sigmoid vessels go under "More vessels" (detail level, hidden by default). Modelled vessels get the
"simplified" badge.

## 11. Quiz and tours in v1
**Tours (6):**
1. Meet the bony pelvis
2. Journey of an egg
3. The pelvic floor
4. Where urine goes (kidney → urethra)
5. Neighbours front to back (cut-plane tour)
6. **External anatomy, from below** (vulva, urethral and vaginal openings, perineal body). Added because of M1; neutral captions.

**Quiz:** "Find it" (tap the model) and "Name it" (3 choices). 10 questions, filterable by system, core-level structures only,
no timer, score kept in localStorage. Tours and quiz pools live in `content/en.json`.

## 12. Other points
- AGREE (web): no long-press-only features. I drop my long-press menu; Hide/Show only/See through live on the card.
- AGREE (web): labels on demand, the selected label plus ≤ 8 nearby; URL-hash share links (good for teachers).
- AGREE (data): small intestine and gluteals present but hidden by default; the tree shows them with an eye-off icon.
- **Fidelity vocabulary (unify data + web):** `atlas` (HRA, no badge) | `fitted` ("Shape adapted from another body
  scan") | `modelled` ("Simplified drawing, shape approximate"). One "Why?" explainer.
- **M3 mitigation from the UX side:** a permanent About note, "Built from open anatomy atlases; not reviewed by a clinician",
  plus a "Report a mistake" link on every card. It goes to a public GitHub issue form, prefilled with the structure id and no
  personal data. Every card lists its references.
- Default view: front, all default systems visible. The opening turn goes once round (off with reduced motion).

## Still DISAGREE
1. Kidneys + full ureters in v1 (data had them out).
2. Fallopian tube 4 regions kept as parts (data merges them to 1).
3. Colour belongs in the app palette, not in `structures.json` (web).
4. Wikipedia-adapted text: no, we write our own (data left it open).
5. Fade on select: the default depends on where the selection comes from (web asked whether Focus should be the default).
