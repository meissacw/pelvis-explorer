# Pelvis Explorer — model build report

Built 2026-12-22 15:22 by `python pipeline/build.py`.

## Result

- **OK** — 154 meshes, 10 groups
- Triangles: **213,363** (target ≤ 200,000, cap 250,000)
- `pelvis.glb` (meshopt + quantised): **1,892,056 bytes = 1.89 MB** (target ≤ 1.5 MB, cap 2 MB)
- glTF validator (Khronos, via gltf-transform): 0 errors (uncompressed export fully validated; the meshopt file is checked for structure only, the validator cannot decode meshopt) — `build/validate.log`
- Recentred by (HRA metres) [-0.00864, 0.09106, 0.05884] so the origin is the centre of the bony pelvis; Y-up.

- ⚠ triangles 213363 above target 200000
- ⚠ GLB 1892056 B above target 1500000 B
- ⚠ fit error above 5.0 mm: {'tendinous_arch_levator_l': 5.65}

## Bone-to-bone fit (Z-Anatomy male → HRA female)

Affine ICP alone: mean 3.7 mm. After thin-plate spline (236 control points):

| Z-Anatomy bone | mean mm | p95 mm |
|---|---|---|
| Hip bone.l | 2.8 | 11.79 |
| Hip bone.r | 2.52 | 10.42 |
| Sacrum | 1.85 | 5.24 |
| Coccyx | 2.49 | 6.98 |

Rigid corrections after the warp: femur_l {'head_r_mm': 26.0, 'acetabulum_r_mm': 26.5, 'shift_mm': [-1.5, 0.5, 2.4]}; femur_r {'head_r_mm': 26.8, 'acetabulum_r_mm': 26.9, 'shift_mm': [1.3, 0.7, 2.6]}; vertebra_l5 {'shift_mm': [-3.1, 25.0, 7.9]}

## R4 — fallopian tube regions

Decision: **separate**

| tube | closed per region | overlap (fraction of vertices inside another region) | separate OK |
|---|---|---|---|
| fallopian_tube_l | {'isthmus': True, 'ampulla': True, 'infundibulum': True, 'fimbriae': True} | {'fimbriae inside infundibulum': 0.003} | True |
| fallopian_tube_r | {'isthmus': True, 'ampulla': True, 'infundibulum': True, 'fimbriae': True} | {'fimbriae inside infundibulum': 0.005} | True |

## Uterine artery passes in front of the ureter (numeric check)

| side | projected gap mm | front-to-back gap mm | artery anterior |
|---|---|---|---|
| l | 0.04 | 10.7 | True |
| r | 0.11 | 21.5 | True |

## Surfaces that nearly coincide (possible z-fighting when both are opaque)

| a | b | fraction of a within 0.25 mm of b |
|---|---|---|
| sacrospinous_lig_l | sacrotuberous_lig_l | 0.106 |
| pubococcygeus_l | puborectalis_l | 0.185 |
| pubococcygeus_r | puborectalis_r | 0.177 |
| puborectalis_l | iliococcygeus_l | 0.114 |
| puborectalis_r | iliococcygeus_r | 0.11 |
| iliococcygeus_r | tendinous_arch_levator_r | 0.104 |
| tendinous_arch_levator_l | obturator_internus_l | 0.139 |
| tendinous_arch_levator_r | obturator_internus_r | 0.163 |
| external_anal_sphincter | rectum | 0.141 |
| uterus_fundus | uterus_body | 0.346 |
| uterus_body | uterus_cervix | 0.138 |
| uterus_cervix | vagina | 0.23 |
| fallopian_tube_l_isthmus | round_lig_l | 0.556 |
| fallopian_tube_l_isthmus | ovarian_lig_l | 0.587 |
| fallopian_tube_r_isthmus | round_lig_r | 0.504 |
| fallopian_tube_r_isthmus | ovarian_lig_r | 0.647 |
| ovary_l | suspensory_lig_ovary_l | 0.117 |
| ovary_r | suspensory_lig_ovary_r | 0.145 |
| bladder | bladder_trigone | 0.312 |
| rectum | anal_canal | 0.23 |
| uterine_artery_l | uterine_vein_l | 0.133 |
| round_lig_l | ovarian_lig_l | 0.349 |
| round_lig_r | ovarian_lig_r | 0.206 |
| suspensory_lig_ovary_l | ovarian_artery_l | 0.127 |
| suspensory_lig_ovary_r | ovarian_artery_r | 0.391 |
| suspensory_lig_ovary_r | external_iliac_vein_r | 0.127 |
| perineal_membrane | vagina | 0.262 |
| perineal_membrane | urethra | 0.333 |

## Structures

| id | kind | system | layer | fidelity | tris | closed | fitError mm | repair | neighbours |
|---|---|---|---|---|---|---|---|---|---|
| hip_bone_l | group | bones | 5 | atlas | 10000 | None |  |  | 30 |
| hip_bone_r | group | bones | 5 | atlas | 10000 | None |  |  | 32 |
| ilium_l | mesh | bones | 5 | atlas | 5000 | True |  |  | 12 |
| ilium_r | mesh | bones | 5 | atlas | 5000 | True |  |  | 13 |
| ischium_l | mesh | bones | 5 | atlas | 2500 | True |  |  | 11 |
| ischium_r | mesh | bones | 5 | atlas | 2500 | True |  |  | 13 |
| pubis_l | mesh | bones | 5 | atlas | 2500 | True |  |  | 23 |
| pubis_r | mesh | bones | 5 | atlas | 2500 | True |  |  | 25 |
| sacrum | mesh | bones | 5 | atlas | 10600 | True |  |  | 26 |
| coccyx | mesh | bones | 5 | atlas | 1160 | True |  |  | 7 |
| disc_l5_s1 | mesh | bones | 5 | atlas | 1500 | True |  |  | 4 |
| vertebra_l5 | mesh | bones | 5 | fitted | 3400 | True | 2.15 |  | 2 |
| femur_l | mesh | bones | 5 | fitted | 2552 | True | 1.67 |  | 6 |
| femur_r | mesh | bones | 5 | fitted | 2544 | True | 1.87 |  | 6 |
| sacrospinous_lig_l | mesh | ligaments | 2 | fitted | 280 | True | 3.2 |  | 6 |
| sacrospinous_lig_r | mesh | ligaments | 2 | fitted | 280 | True | 3.99 |  | 7 |
| sacrotuberous_lig_l | mesh | ligaments | 2 | fitted | 600 | True | 3.53 |  | 5 |
| sacrotuberous_lig_r | mesh | ligaments | 2 | fitted | 600 | True | 4.03 |  | 6 |
| inguinal_lig_l | mesh | ligaments | 2 | fitted | 500 | True | 1.51 |  | 5 |
| inguinal_lig_r | mesh | ligaments | 2 | fitted | 500 | True | 1.32 |  | 5 |
| ant_sacroiliac_lig_l | mesh | ligaments | 2 | fitted | 400 | True | 1.68 |  | 9 |
| ant_sacroiliac_lig_r | mesh | ligaments | 2 | fitted | 400 | True | 1.81 |  | 8 |
| post_sacroiliac_lig_l | mesh | ligaments | 2 | fitted | 3308 | True | 1.89 | remesh | 2 |
| post_sacroiliac_lig_r | mesh | ligaments | 2 | fitted | 3500 | True | 2.11 | remesh | 2 |
| iliolumbar_lig_l | mesh | ligaments | 2 | fitted | 112 | True | 1.76 |  | 2 |
| iliolumbar_lig_r | mesh | ligaments | 2 | fitted | 112 | True | 2.0 |  | 2 |
| obturator_membrane_l | mesh | ligaments | 2 | fitted | 586 | True | 2.38 |  | 7 |
| obturator_membrane_r | mesh | ligaments | 2 | fitted | 538 | True | 1.59 |  | 5 |
| pubic_ligaments | mesh | ligaments | 2 | fitted | 192 | True | 0.99 |  | 4 |
| interpubic_disc | mesh | ligaments | 2 | fitted | 300 | True | 1.04 |  | 3 |
| levator_ani_l | group | muscles | 2 | fitted | 4200 | None |  |  | 17 |
| levator_ani_r | group | muscles | 2 | fitted | 4200 | None |  |  | 19 |
| pubococcygeus_l | mesh | muscles | 2 | fitted | 1500 | True | 2.35 |  | 13 |
| pubococcygeus_r | mesh | muscles | 2 | fitted | 1500 | True | 2.43 |  | 11 |
| puborectalis_l | mesh | muscles | 2 | fitted | 1200 | True | 2.1 |  | 15 |
| puborectalis_r | mesh | muscles | 2 | fitted | 1200 | True | 1.8 |  | 14 |
| iliococcygeus_l | mesh | muscles | 2 | fitted | 1500 | True | 3.89 |  | 12 |
| iliococcygeus_r | mesh | muscles | 2 | fitted | 1500 | True | 3.54 |  | 14 |
| coccygeus_l | mesh | muscles | 2 | fitted | 800 | True | 3.01 |  | 7 |
| coccygeus_r | mesh | muscles | 2 | fitted | 800 | True | 3.31 |  | 6 |
| tendinous_arch_levator_l | mesh | muscles | 2 | fitted | 400 | True | 5.65 |  | 6 |
| tendinous_arch_levator_r | mesh | muscles | 2 | fitted | 400 | True | 4.9 |  | 8 |
| obturator_internus_l | mesh | muscles | 2 | fitted | 2500 | True | 4.19 |  | 11 |
| obturator_internus_r | mesh | muscles | 2 | fitted | 2500 | True | 3.23 |  | 16 |
| piriformis_l | mesh | muscles | 2 | fitted | 1500 | True | 2.86 | remesh | 8 |
| piriformis_r | mesh | muscles | 2 | fitted | 1500 | True | 2.85 | remesh | 10 |
| iliacus_l | mesh | muscles | 2 | fitted | 3842 | True | 1.53 |  | 9 |
| iliacus_r | mesh | muscles | 2 | fitted | 2500 | True | 1.31 |  | 8 |
| psoas_major_l | mesh | muscles | 2 | fitted | 2500 | True | 1.57 |  | 21 |
| psoas_major_r | mesh | muscles | 2 | fitted | 2500 | True | 1.75 |  | 25 |
| external_anal_sphincter | mesh | muscles | 2 | fitted | 404 | True | 2.5 |  | 7 |
| uterus | group | reproductive | 3 | atlas | 13194 | None |  |  | 18 |
| uterus_fundus | mesh | reproductive | 3 | atlas | 3002 | True |  |  | 8 |
| uterus_body | mesh | reproductive | 3 | atlas | 6468 | True |  |  | 15 |
| uterus_cervix | mesh | reproductive | 3 | atlas | 3724 | True |  |  | 6 |
| fallopian_tube_l | group | reproductive | 3 | atlas | 3976 | None |  |  | 7 |
| fallopian_tube_r | group | reproductive | 3 | atlas | 3930 | None |  |  | 11 |
| fallopian_tube_l_isthmus | mesh | reproductive | 3 | atlas | 660 | True |  | remesh | 5 |
| fallopian_tube_r_isthmus | mesh | reproductive | 3 | atlas | 660 | True |  | remesh | 5 |
| fallopian_tube_l_ampulla | mesh | reproductive | 3 | atlas | 1900 | True |  | remesh | 5 |
| fallopian_tube_r_ampulla | mesh | reproductive | 3 | atlas | 1898 | True |  | remesh | 9 |
| fallopian_tube_l_infundibulum | mesh | reproductive | 3 | atlas | 500 | True |  | remesh | 2 |
| fallopian_tube_r_infundibulum | mesh | reproductive | 3 | atlas | 500 | True |  | remesh | 7 |
| fallopian_tube_l_fimbriae | mesh | reproductive | 3 | atlas | 916 | True |  | remesh | 3 |
| fallopian_tube_r_fimbriae | mesh | reproductive | 3 | atlas | 872 | True |  | remesh | 5 |
| ovary_l | mesh | reproductive | 3 | atlas | 2244 | True |  |  | 5 |
| ovary_r | mesh | reproductive | 3 | atlas | 2229 | True |  |  | 7 |
| bladder | mesh | urinary | 3 | atlas | 6574 | True |  | voxelfill | 9 |
| bladder_trigone | mesh | urinary | 3 | atlas | 900 | True |  | solidify+remesh | 5 |
| ureter_l | mesh | urinary | 3 | atlas | 3500 | True |  |  | 13 |
| ureter_r | mesh | urinary | 3 | atlas | 3500 | True |  |  | 12 |
| context | group | urinary | 3 | atlas | 9199 | None |  |  | 8 |
| kidney_l | mesh | urinary | 3 | atlas | 4599 | True |  |  | 4 |
| kidney_r | mesh | urinary | 3 | atlas | 4600 | True |  |  | 4 |
| rectum | mesh | digestive | 3 | atlas | 3608 | True |  | fill | 9 |
| sigmoid_colon | mesh | digestive | 3 | atlas | 4590 | True |  | fill | 3 |
| small_intestine | mesh | digestive | 3 | atlas | 8000 | True |  | fill | 13 |
| aorta_terminal | mesh | arteries | 4 | atlas | 1460 | True |  | fill | 6 |
| uterine_artery_l | mesh | arteries | 4 | atlas | 1128 | True |  | fill | 5 |
| uterine_artery_r | mesh | arteries | 4 | atlas | 1146 | True |  | fill | 4 |
| ivc_terminal | mesh | veins | 4 | atlas | 1460 | True |  | solidify+remesh | 7 |
| common_iliac_vein_l | mesh | veins | 4 | atlas | 1000 | True |  | solidify+remesh | 12 |
| common_iliac_vein_r | mesh | veins | 4 | atlas | 1198 | True |  | fill | 8 |
| internal_iliac_vein_l | mesh | veins | 4 | atlas | 600 | True |  | solidify+remesh | 8 |
| internal_iliac_vein_r | mesh | veins | 4 | atlas | 800 | True |  | fill | 7 |
| uterine_vein_l | mesh | veins | 4 | atlas | 1484 | True |  | solidify+remesh | 7 |
| uterine_vein_r | mesh | veins | 4 | atlas | 1438 | True |  | fill | 7 |
| internal_pudendal_vein_l | mesh | veins | 4 | atlas | 798 | True |  | fill | 5 |
| internal_pudendal_vein_r | mesh | veins | 4 | atlas | 800 | True |  | fill | 7 |
| superior_rectal_vessels | mesh | veins | 4 | atlas | 1500 | True |  | fill | 5 |
| middle_rectal_vessels_l | mesh | veins | 4 | atlas | 600 | True |  | fill | 5 |
| middle_rectal_vessels_r | mesh | veins | 4 | atlas | 600 | True |  | fill | 3 |
| inferior_rectal_vessels_l | mesh | veins | 4 | atlas | 600 | True |  | fill | 6 |
| inferior_rectal_vessels_r | mesh | veins | 4 | atlas | 600 | True |  | fill | 8 |
| median_sacral_vein | mesh | veins | 4 | atlas | 800 | True |  | solidify+remesh | 5 |
| sigmoid_vessels | mesh | veins | 4 | atlas | 2000 | True |  | fill | 4 |
| femoral_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 0.99 | fill | 6 |
| femoral_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 0.52 | fill | 6 |
| obturator_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 1.57 | fill | 10 |
| obturator_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 1.67 | fill | 8 |
| genitofemoral_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 0.77 | fill | 4 |
| genitofemoral_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 1.21 | fill | 5 |
| pudendal_nerve_l | mesh | nerves | 4 | fitted | 976 | True | 1.84 | fill | 10 |
| pudendal_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 2.08 | fill | 10 |
| sciatic_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 2.73 | fill | 5 |
| sciatic_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 2.35 | fill | 11 |
| superior_gluteal_nerve_l | mesh | nerves | 4 | fitted | 738 | True | 1.61 | fill | 6 |
| superior_gluteal_nerve_r | mesh | nerves | 4 | fitted | 600 | True | 1.61 | fill | 5 |
| iliohypogastric_nerve_l | mesh | nerves | 4 | fitted | 594 | True | 0.89 | fill | 1 |
| iliohypogastric_nerve_r | mesh | nerves | 4 | fitted | 600 | True | 0.47 | fill | 0 |
| broad_lig_l | mesh | ligaments | 2 | modelled | 652 | True |  |  | 6 |
| broad_lig_r | mesh | ligaments | 2 | modelled | 656 | True |  |  | 8 |
| round_lig_l | mesh | ligaments | 2 | modelled | 1072 | True |  |  | 8 |
| round_lig_r | mesh | ligaments | 2 | modelled | 500 | True |  |  | 7 |
| ovarian_lig_l | mesh | ligaments | 2 | modelled | 200 | True |  |  | 6 |
| ovarian_lig_r | mesh | ligaments | 2 | modelled | 200 | True |  |  | 7 |
| suspensory_lig_ovary_l | mesh | ligaments | 2 | modelled | 216 | True |  |  | 8 |
| suspensory_lig_ovary_r | mesh | ligaments | 2 | modelled | 216 | True |  |  | 8 |
| uterosacral_lig_l | mesh | ligaments | 2 | modelled | 400 | True |  |  | 3 |
| uterosacral_lig_r | mesh | ligaments | 2 | modelled | 400 | True |  |  | 7 |
| cardinal_lig_l | mesh | ligaments | 2 | modelled | 400 | True |  |  | 3 |
| cardinal_lig_r | mesh | ligaments | 2 | modelled | 400 | True |  |  | 6 |
| perineal_membrane | mesh | muscles | 1 | modelled | 568 | True |  |  | 16 |
| superficial_transverse_perineal_l | mesh | muscles | 1 | modelled | 300 | True |  |  | 7 |
| superficial_transverse_perineal_r | mesh | muscles | 1 | modelled | 300 | True |  |  | 7 |
| bulbospongiosus_l | mesh | muscles | 1 | modelled | 500 | True |  |  | 9 |
| bulbospongiosus_r | mesh | muscles | 1 | modelled | 500 | True |  |  | 9 |
| ischiocavernosus_l | mesh | muscles | 1 | modelled | 400 | True |  |  | 3 |
| ischiocavernosus_r | mesh | muscles | 1 | modelled | 400 | True |  |  | 5 |
| vagina | mesh | reproductive | 3 | modelled | 5560 | True |  |  | 12 |
| vulva | group | reproductive | 1 | modelled | 4388 | None |  |  | 17 |
| labium_majus_l | mesh | reproductive | 1 | modelled | 600 | True |  |  | 2 |
| labium_majus_r | mesh | reproductive | 1 | modelled | 600 | True |  |  | 2 |
| labium_minus_l | mesh | reproductive | 1 | modelled | 500 | True |  |  | 4 |
| labium_minus_r | mesh | reproductive | 1 | modelled | 500 | True |  |  | 4 |
| vestibular_bulb_l | mesh | reproductive | 1 | modelled | 400 | True |  |  | 4 |
| vestibular_bulb_r | mesh | reproductive | 1 | modelled | 400 | True |  |  | 4 |
| clitoris | group | reproductive | 1 | modelled | 1388 | None |  |  | 18 |
| clitoris_glans | mesh | reproductive | 1 | modelled | 288 | True |  |  | 5 |
| clitoris_body | mesh | reproductive | 1 | modelled | 300 | True |  |  | 5 |
| clitoris_crus_l | mesh | reproductive | 1 | modelled | 400 | True |  |  | 12 |
| clitoris_crus_r | mesh | reproductive | 1 | modelled | 400 | True |  |  | 11 |
| perineal_body | mesh | reproductive | 1 | modelled | 288 | True |  |  | 4 |
| urethra | mesh | urinary | 3 | modelled | 880 | True |  |  | 7 |
| anal_canal | mesh | digestive | 3 | modelled | 2190 | True |  |  | 3 |
| aortic_bifurcation | mesh | arteries | 4 | modelled | 476 | True |  |  | 6 |
| common_iliac_artery_l | mesh | arteries | 4 | modelled | 600 | True |  |  | 7 |
| common_iliac_artery_r | mesh | arteries | 4 | modelled | 600 | True |  |  | 11 |
| internal_iliac_artery_l | mesh | arteries | 4 | modelled | 600 | True |  |  | 13 |
| internal_iliac_artery_r | mesh | arteries | 4 | modelled | 598 | True |  |  | 10 |
| external_iliac_artery_l | mesh | arteries | 4 | modelled | 600 | True |  |  | 9 |
| external_iliac_artery_r | mesh | arteries | 4 | modelled | 600 | True |  |  | 7 |
| internal_pudendal_artery_l | mesh | arteries | 4 | modelled | 398 | True |  |  | 10 |
| internal_pudendal_artery_r | mesh | arteries | 4 | modelled | 398 | True |  |  | 11 |
| vaginal_artery_l | mesh | arteries | 4 | modelled | 250 | True |  |  | 5 |
| vaginal_artery_r | mesh | arteries | 4 | modelled | 250 | True |  |  | 5 |
| ovarian_artery_l | mesh | arteries | 4 | modelled | 398 | True |  |  | 9 |
| ovarian_artery_r | mesh | arteries | 4 | modelled | 398 | True |  |  | 10 |
| external_iliac_vein_l | mesh | veins | 4 | modelled | 600 | True |  |  | 12 |
| external_iliac_vein_r | mesh | veins | 4 | modelled | 600 | True |  |  | 13 |
| ovarian_vein_l | mesh | veins | 4 | modelled | 398 | True |  |  | 7 |
| ovarian_vein_r | mesh | veins | 4 | modelled | 398 | True |  |  | 9 |
| sacral_plexus_l | mesh | nerves | 4 | modelled | 576 | True |  |  | 9 |
| sacral_plexus_r | mesh | nerves | 4 | modelled | 576 | True |  |  | 6 |

## Preview renders

![01_front.png](renders/01_front.png)
![02_side_left.png](renders/02_side_left.png)
![03_below.png](renders/03_below.png)
![04_top.png](renders/04_top.png)
![05_oblique.png](renders/05_oblique.png)
![06_back.png](renders/06_back.png)
![07_pelvic_floor_inlet.png](renders/07_pelvic_floor_inlet.png)
![08_pelvic_floor_side.png](renders/08_pelvic_floor_side.png)
![09_artery_over_ureter_left.png](renders/09_artery_over_ureter_left.png)
![10_artery_over_ureter_right.png](renders/10_artery_over_ureter_right.png)
![11_perineum_below.png](renders/11_perineum_below.png)
![12_organs_vessels.png](renders/12_organs_vessels.png)
![13_nerves_vessels_bones.png](renders/13_nerves_vessels_bones.png)
![14_context_all.png](renders/14_context_all.png)

## Stage timings (s)

45_insides 74, 50_export 23, meshopt 3

## Known limits

- `taId` is null for every structure: no offline TA2 source was available to the pipeline; titles are TA2 terms in content/en.json (Track C).
- Modelled (`fidelity: modelled`) structures are simplified drawings placed from textbook relations to their HRA / fitted neighbours (pipeline/config/anchors.yaml); they are not measured anatomy.
- Insides (cavities, linings, spongy bone, follicles, kidney layers; stage 45) are drawn from textbook proportions, not measured. The outer shapes come from the sources.
- Left ovarian vein ends where it would join the left renal vein; the renal vein is not part of the model.
- Not clinically reviewed.
