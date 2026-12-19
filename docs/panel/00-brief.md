# Panel brief — Female Pelvis 3D Explorer

## What the user wants (their words, condensed)
- A 3D model of female pelvis anatomy "with all structures included", shown in a 3D controllable
  interface "like Blender but for end users" (web or desktop).
- Different organs highlighted in different colours.
- Must run on an average laptop **or mobile**. Portable, very easy to install or start.
- **Usability is the key value**: users are students, not domain experts — exploring and learning.
- Free learning tool for students (non-commercial). May build on any open-source project.
- Blender 5.3 is installed (`C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`). Node 22, Python 3.13.

## Decided already (do not reopen)
- Delivery: offline-capable web app (PWA) built on Three.js; opens by link or locally with no install.
  Optional desktop wrapper later is out of scope for v1.
- Data pipeline is scripted in Blender (headless `blender -b --python`), reproducible.
- Licensing: free/non-commercial, share-alike data allowed. Attribution screen required.

## Data on disk (verified 2026-12-19)
### `data/raw/hra/` — NIH Human Reference Atlas, Visible Human **Female**, CC BY 4.0, GLB
All files share ONE coordinate space (metres, Z up, +Y posterior; checked: ovaries sit lateral to
the uterus, rectum in front of sacrum, ureters run up to z≈0.23). Full mesh list with polygon counts
and world bounding boxes: `docs/data-inventory/hra-meshes.txt`.
- pelvis (14 meshes, 87k tris): ilium/ischium/pubis L/R each as compact + spongy bone, sacrum, coccyx
- uterus (11 meshes, 41k): fundus, body, anterior/posterior wall, cervix, internal/external os,
  cornua, lower uterine segment, cervicovaginal junction, abdominal ostium of tube
- fallopian tubes L/R (4 parts each: infundibulum, fimbria, ampulla, isthmus), ovaries L/R (~420 tris each)
- urinary bladder (6 parts), ureters L/R (incl. renal calyces & pelvis), kidneys L/R
- large intestine (10 parts incl. rectum, sigmoid colon), small intestine
- blood vasculature (110 meshes, 394k tris — whole body; must be filtered to the pelvis)
- spinal cord (289k tris), intervertebral discs (605k tris — huge, whole spine)

### `data/raw/zanatomy/` — Z-Anatomy (CC BY-SA 4.0), FBX, **male** body
Visceral, Muscular, Nervous, Skeletal, Joints systems. Inventories: `docs/data-inventory/zanatomy-*.tsv`
(name, vertex count, location). Names ending `.j`/`.i` are 8-vertex label placeholders, not anatomy.
Useful pelvic content found: levator ani (`Levator ani.ol/.or`), iliococcygeus, coccygeus, external
anal sphincter, obturator internus/piriformis (check), femur L/R, L4–L5 and L5–S1 discs,
femoral/obturator/genitofemoral/iliohypogastric nerves, inguinal & iliolumbar ligaments, urethra (male).
It has NO uterus, ovaries or vagina, and its bony pelvis is male-shaped.

### Gaps with no open female source found
vagina, female urethra, vulva/clitoris, perineal body, female pelvic floor fitted to a female pelvis,
pelvic nerves fitted to female pelvis, ligaments of the uterus (broad, round, uterosacral, ovarian).

## Panel roles
1. **Anatomy & 3D data pipeline expert** — sources, fitting male-derived parts to the female pelvis,
   mesh reduction, naming/taxonomy, file size budget, Blender scripting, glTF/Draco/meshopt/KTX2.
2. **Web 3D / performance engineer** — Three.js architecture, framework choice, picking, highlighting,
   x-ray/fade, clipping, mobile GPU budget, PWA/offline, packaging so it "just opens".
3. **Learning-UX designer for non-experts** — first-run experience, navigation, colour system per
   organ system (incl. colour-blind safety), labels, info cards, guided tours, quiz, touch gestures,
   accessibility, language level.

## Output location
Write to `docs/panel/` only. Do not write product code or install anything during the panel.
