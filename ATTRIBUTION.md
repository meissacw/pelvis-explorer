# Attribution and licences

Pelvis Explorer is a free learning tool. It has two parts, and they are licensed separately:

| Part | Licence |
|---|---|
| Application code (`app/`, `pipeline/` scripts) | MIT |
| 3D model (`app/public/models/pelvis.glb`) and its data (`app/public/models/structures.json`) | **CC BY-SA 4.0** — the model contains adapted Z-Anatomy meshes (share-alike) |

## Sources used in the 3D model

### Human Reference Atlas — Visible Human Female 3D reference organs
- **Author:** NIH Common Fund Human BioMolecular Atlas Program (HuBMAP), Human Reference Atlas.
- **Source:** <https://humanatlas.io> (3D reference organs: pelvis, uterus, fallopian tubes, ovaries, urinary
  bladder, ureters, kidneys, large and small intestine, blood vasculature, intervertebral discs; Visible Human
  Female, v1.x).
- **Licence:** CC BY 4.0 — <https://creativecommons.org/licenses/by/4.0/>
- **Changes made:**
  - cropped to the pelvis;
  - spongy bone dropped (it duplicates the compact-bone surface);
  - organ sub-parts merged, or rebuilt as closed solids (uterus, bladder);
  - the uterus split into fundus, body and cervix;
  - vessels, nerves and organs closed at their cut ends;
  - decimated, then recentred and converted to glTF Y-up.
- Structures from this source carry `"source": "hra"` and `"fidelity": "atlas"` in `structures.json`.

### Z-Anatomy
- **Authors:** the Z-Anatomy project (Gauthier Kervyn; app by Lluís Vinent Juanico).
- **Source:** <https://www.z-anatomy.com>. The licence notes come with the download, in `data/raw/zanatomy/LICENSE.txt`.
- **Licence:** CC BY-SA 4.0 — <https://creativecommons.org/licenses/by-sa/4.0/>
- **Changes made:** the meshes come from a **male** body. They were warped onto the female HRA pelvis: the male hip
  bones, sacrum and coccyx were registered to the female ones (affine ICP followed by a thin-plate spline), and the same
  warp was applied to every part used. Then:
  - femoral heads re-seated in the acetabula and L5 set on the lumbosacral disc;
  - parts clipped to the pelvis;
  - the pelvic-floor opening widened around the modelled vagina, urethra and anal canal;
  - decimated.
- Structures from this source carry `"source": "zanatomy"` and `"fidelity": "fitted"`, plus the measured local fit error in mm.
- **Open question (not yet verified):** whether Z-Anatomy's licence also requires crediting BodyParts3D (DBCLS), on which
  Z-Anatomy is widely reported to be based. The licence file shipped with the download names only Z-Anatomy and
  CC BY-SA, and points to an online licence document that we did not check.

### Pelvis Explorer modelled structures
- **Author:** Pelvis Explorer project. **Licence:** CC BY-SA 4.0.
- **What they are:** simplified drawings of structures that have no open female source. They are placed from textbook
  relations to their atlas or fitted neighbours (named anchor points in `pipeline/config/anchors.yaml`). They cover:
  - vagina, urethra, anal canal, perineal body;
  - vulva: labia, vestibular bulbs, clitoris;
  - perineal muscles and perineal membrane;
  - uterine ligaments;
  - the iliac, internal pudendal, vaginal and ovarian vessels and the aortic bifurcation;
  - the sacral plexus.
- They are **not measured anatomy**. In `structures.json` they carry `"source": "project"` and `"fidelity": "modelled"`.

## Not clinically reviewed
No anatomist or clinician has reviewed this model. Shapes marked *fitted* or *modelled* are approximate.

## Build tools (not distributed in the model)
- Blender (GPL) runs the pipeline headless.
- `@gltf-transform/cli` (MIT) does meshopt compression and validation, using the Khronos glTF validator (Apache-2.0).
