# Pelvis Explorer — model build report

Built 2026-12-19 01:22 by `python pipeline/build.py`.

## Result

- **OK** — 154 meshes, 10 groups
- Triangles: **172,696** (target ≤ 200,000, cap 250,000)
- `pelvis.glb` (meshopt + quantised): **1,017,972 bytes = 1.02 MB** (target ≤ 1.5 MB, cap 2 MB)
- glTF validator (Khronos, via gltf-transform): 0 errors (uncompressed export fully validated; the meshopt file is checked for structure only, the validator cannot decode meshopt) — `build/validate.log`
- Recentred by (HRA metres) [-0.00864, 0.09106, 0.05884] so the origin is the centre of the bony pelvis; Y-up.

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
| l | 0.03 | 7.6 | True |
| r | 0.08 | 20.3 | True |

## Surfaces that nearly coincide (possible z-fighting when both are opaque)

| a | b | fraction of a within 0.25 mm of b |
|---|---|---|
| sacrospinous_lig_l | sacrotuberous_lig_l | 0.106 |
| pubococcygeus_l | puborectalis_l | 0.19 |
| pubococcygeus_r | puborectalis_r | 0.212 |
| puborectalis_l | iliococcygeus_l | 0.116 |
| puborectalis_r | iliococcygeus_r | 0.111 |
| iliococcygeus_l | tendinous_arch_levator_l | 0.11 |
| iliococcygeus_r | tendinous_arch_levator_r | 0.123 |
| tendinous_arch_levator_l | obturator_internus_l | 0.119 |
| tendinous_arch_levator_r | obturator_internus_r | 0.109 |
| fallopian_tube_l_isthmus | round_lig_l | 0.139 |
| fallopian_tube_l_isthmus | ovarian_lig_l | 0.171 |
| fallopian_tube_r_isthmus | round_lig_r | 0.111 |
| fallopian_tube_r_isthmus | ovarian_lig_r | 0.238 |
| uterine_artery_l | uterine_vein_l | 0.126 |

## Structures

| id | kind | system | layer | fidelity | tris | closed | fitError mm | repair | neighbours |
|---|---|---|---|---|---|---|---|---|---|
| hip_bone_l | group | bones | 5 | atlas | 10000 | None |  |  | 28 |
| hip_bone_r | group | bones | 5 | atlas | 10000 | None |  |  | 31 |
| ilium_l | mesh | bones | 5 | atlas | 5000 | True |  |  | 12 |
| ilium_r | mesh | bones | 5 | atlas | 5000 | True |  |  | 12 |
| ischium_l | mesh | bones | 5 | atlas | 2500 | True |  |  | 11 |
| ischium_r | mesh | bones | 5 | atlas | 2500 | True |  |  | 12 |
| pubis_l | mesh | bones | 5 | atlas | 2500 | True |  |  | 21 |
| pubis_r | mesh | bones | 5 | atlas | 2500 | True |  |  | 24 |
| sacrum | mesh | bones | 5 | atlas | 8000 | True |  |  | 26 |
| coccyx | mesh | bones | 5 | atlas | 900 | True |  |  | 7 |
| disc_l5_s1 | mesh | bones | 5 | atlas | 1200 | True |  |  | 4 |
| vertebra_l5 | mesh | bones | 5 | fitted | 2500 | True | 2.15 |  | 2 |
| femur_l | mesh | bones | 5 | fitted | 1852 | True | 1.67 |  | 6 |
| femur_r | mesh | bones | 5 | fitted | 1844 | True | 1.87 |  | 7 |
| sacrospinous_lig_l | mesh | ligaments | 2 | fitted | 280 | True | 3.2 |  | 6 |
| sacrospinous_lig_r | mesh | ligaments | 2 | fitted | 280 | True | 3.99 |  | 7 |
| sacrotuberous_lig_l | mesh | ligaments | 2 | fitted | 600 | True | 3.53 |  | 5 |
| sacrotuberous_lig_r | mesh | ligaments | 2 | fitted | 600 | True | 4.03 |  | 6 |
| inguinal_lig_l | mesh | ligaments | 2 | fitted | 500 | True | 1.51 |  | 5 |
| inguinal_lig_r | mesh | ligaments | 2 | fitted | 500 | True | 1.32 |  | 5 |
| ant_sacroiliac_lig_l | mesh | ligaments | 2 | fitted | 400 | True | 1.68 |  | 9 |
| ant_sacroiliac_lig_r | mesh | ligaments | 2 | fitted | 400 | True | 1.81 |  | 8 |
| post_sacroiliac_lig_l | mesh | ligaments | 2 | fitted | 2074 | True | 1.89 | remesh | 2 |
| post_sacroiliac_lig_r | mesh | ligaments | 2 | fitted | 2028 | True | 2.11 | remesh | 2 |
| iliolumbar_lig_l | mesh | ligaments | 2 | fitted | 112 | True | 1.76 |  | 2 |
| iliolumbar_lig_r | mesh | ligaments | 2 | fitted | 112 | True | 2.0 |  | 2 |
| obturator_membrane_l | mesh | ligaments | 2 | fitted | 500 | True | 2.38 |  | 6 |
| obturator_membrane_r | mesh | ligaments | 2 | fitted | 500 | True | 1.59 |  | 5 |
| pubic_ligaments | mesh | ligaments | 2 | fitted | 192 | True | 0.99 |  | 3 |
| interpubic_disc | mesh | ligaments | 2 | fitted | 300 | True | 1.04 |  | 3 |
| levator_ani_l | group | muscles | 2 | fitted | 4200 | None |  |  | 18 |
| levator_ani_r | group | muscles | 2 | fitted | 4200 | None |  |  | 18 |
| pubococcygeus_l | mesh | muscles | 2 | fitted | 1500 | True | 2.35 |  | 12 |
| pubococcygeus_r | mesh | muscles | 2 | fitted | 1500 | True | 2.43 |  | 10 |
| puborectalis_l | mesh | muscles | 2 | fitted | 1200 | True | 2.1 |  | 16 |
| puborectalis_r | mesh | muscles | 2 | fitted | 1200 | True | 1.8 |  | 14 |
| iliococcygeus_l | mesh | muscles | 2 | fitted | 1500 | True | 3.89 |  | 12 |
| iliococcygeus_r | mesh | muscles | 2 | fitted | 1500 | True | 3.54 |  | 14 |
| coccygeus_l | mesh | muscles | 2 | fitted | 800 | True | 3.01 |  | 7 |
| coccygeus_r | mesh | muscles | 2 | fitted | 800 | True | 3.31 |  | 6 |
| tendinous_arch_levator_l | mesh | muscles | 2 | fitted | 400 | True | 5.65 |  | 5 |
| tendinous_arch_levator_r | mesh | muscles | 2 | fitted | 400 | True | 4.9 |  | 8 |
| obturator_internus_l | mesh | muscles | 2 | fitted | 2500 | True | 4.19 |  | 12 |
| obturator_internus_r | mesh | muscles | 2 | fitted | 2500 | True | 3.23 |  | 18 |
| piriformis_l | mesh | muscles | 2 | fitted | 1500 | True | 2.86 | remesh | 8 |
| piriformis_r | mesh | muscles | 2 | fitted | 1500 | True | 2.85 | remesh | 9 |
| iliacus_l | mesh | muscles | 2 | fitted | 2500 | True | 1.53 |  | 9 |
| iliacus_r | mesh | muscles | 2 | fitted | 2500 | True | 1.31 |  | 8 |
| psoas_major_l | mesh | muscles | 2 | fitted | 2500 | True | 1.57 |  | 21 |
| psoas_major_r | mesh | muscles | 2 | fitted | 2500 | True | 1.75 |  | 25 |
| external_anal_sphincter | mesh | muscles | 2 | fitted | 404 | True | 2.5 |  | 7 |
| uterus | group | reproductive | 3 | atlas | 12000 | None |  |  | 18 |
| uterus_fundus | mesh | reproductive | 3 | atlas | 3000 | True |  |  | 8 |
| uterus_body | mesh | reproductive | 3 | atlas | 6000 | True |  |  | 15 |
| uterus_cervix | mesh | reproductive | 3 | atlas | 3000 | True |  |  | 6 |
| fallopian_tube_l | group | reproductive | 3 | atlas | 3316 | None |  |  | 7 |
| fallopian_tube_r | group | reproductive | 3 | atlas | 3272 | None |  |  | 11 |
| fallopian_tube_l_isthmus | mesh | reproductive | 3 | atlas | 500 | True |  | remesh | 5 |
| fallopian_tube_r_isthmus | mesh | reproductive | 3 | atlas | 500 | True |  | remesh | 5 |
| fallopian_tube_l_ampulla | mesh | reproductive | 3 | atlas | 1400 | True |  | remesh | 5 |
| fallopian_tube_r_ampulla | mesh | reproductive | 3 | atlas | 1400 | True |  | remesh | 9 |
| fallopian_tube_l_infundibulum | mesh | reproductive | 3 | atlas | 500 | True |  | remesh | 2 |
| fallopian_tube_r_infundibulum | mesh | reproductive | 3 | atlas | 500 | True |  | remesh | 7 |
| fallopian_tube_l_fimbriae | mesh | reproductive | 3 | atlas | 916 | True |  | remesh | 3 |
| fallopian_tube_r_fimbriae | mesh | reproductive | 3 | atlas | 872 | True |  | remesh | 4 |
| ovary_l | mesh | reproductive | 3 | atlas | 424 | True |  |  | 5 |
| ovary_r | mesh | reproductive | 3 | atlas | 410 | True |  |  | 7 |
| bladder | mesh | urinary | 3 | atlas | 5000 | True |  | voxelfill | 9 |
| bladder_trigone | mesh | urinary | 3 | atlas | 600 | True |  | solidify+remesh | 3 |
| ureter_l | mesh | urinary | 3 | atlas | 2500 | True |  |  | 13 |
| ureter_r | mesh | urinary | 3 | atlas | 2500 | True |  |  | 11 |
| context | group | urinary | 3 | atlas | 3000 | None |  |  | 9 |
| kidney_l | mesh | urinary | 3 | atlas | 1500 | True |  |  | 5 |
| kidney_r | mesh | urinary | 3 | atlas | 1500 | True |  |  | 4 |
| rectum | mesh | digestive | 3 | atlas | 1922 | True |  | fill | 9 |
| sigmoid_colon | mesh | digestive | 3 | atlas | 2946 | True |  | fill | 4 |
| small_intestine | mesh | digestive | 3 | atlas | 8000 | True |  | fill | 11 |
| aorta_terminal | mesh | arteries | 4 | atlas | 1200 | True |  | fill | 6 |
| uterine_artery_l | mesh | arteries | 4 | atlas | 1200 | True |  | fill | 5 |
| uterine_artery_r | mesh | arteries | 4 | atlas | 1200 | True |  | fill | 5 |
| ivc_terminal | mesh | veins | 4 | atlas | 1200 | True |  | solidify+remesh | 7 |
| common_iliac_vein_l | mesh | veins | 4 | atlas | 1000 | True |  | solidify+remesh | 12 |
| common_iliac_vein_r | mesh | veins | 4 | atlas | 998 | True |  | fill | 8 |
| internal_iliac_vein_l | mesh | veins | 4 | atlas | 600 | True |  | solidify+remesh | 8 |
| internal_iliac_vein_r | mesh | veins | 4 | atlas | 600 | True |  | fill | 7 |
| uterine_vein_l | mesh | veins | 4 | atlas | 1500 | True |  | solidify+remesh | 7 |
| uterine_vein_r | mesh | veins | 4 | atlas | 1500 | True |  | fill | 7 |
| internal_pudendal_vein_l | mesh | veins | 4 | atlas | 798 | True |  | fill | 5 |
| internal_pudendal_vein_r | mesh | veins | 4 | atlas | 800 | True |  | fill | 7 |
| superior_rectal_vessels | mesh | veins | 4 | atlas | 1500 | True |  | fill | 4 |
| middle_rectal_vessels_l | mesh | veins | 4 | atlas | 600 | True |  | fill | 5 |
| middle_rectal_vessels_r | mesh | veins | 4 | atlas | 600 | True |  | fill | 3 |
| inferior_rectal_vessels_l | mesh | veins | 4 | atlas | 600 | True |  | fill | 6 |
| inferior_rectal_vessels_r | mesh | veins | 4 | atlas | 600 | True |  | fill | 8 |
| median_sacral_vein | mesh | veins | 4 | atlas | 800 | True |  | solidify+remesh | 5 |
| sigmoid_vessels | mesh | veins | 4 | atlas | 2000 | True |  | fill | 4 |
| femoral_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 0.99 | fill | 6 |
| femoral_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 0.52 | fill | 6 |
| obturator_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 1.57 | fill | 11 |
| obturator_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 1.67 | fill | 8 |
| genitofemoral_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 0.77 | fill | 4 |
| genitofemoral_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 1.21 | fill | 6 |
| pudendal_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 1.84 | fill | 10 |
| pudendal_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 2.08 | fill | 11 |
| sciatic_nerve_l | mesh | nerves | 4 | fitted | 1000 | True | 2.73 | fill | 6 |
| sciatic_nerve_r | mesh | nerves | 4 | fitted | 1000 | True | 2.35 | fill | 11 |
| superior_gluteal_nerve_l | mesh | nerves | 4 | fitted | 600 | True | 1.61 | fill | 6 |
| superior_gluteal_nerve_r | mesh | nerves | 4 | fitted | 600 | True | 1.61 | fill | 5 |
| iliohypogastric_nerve_l | mesh | nerves | 4 | fitted | 600 | True | 0.89 | fill | 1 |
| iliohypogastric_nerve_r | mesh | nerves | 4 | fitted | 600 | True | 0.47 | fill | 0 |
| broad_lig_l | mesh | ligaments | 2 | modelled | 408 | True |  |  | 7 |
| broad_lig_r | mesh | ligaments | 2 | modelled | 408 | True |  |  | 8 |
| round_lig_l | mesh | ligaments | 2 | modelled | 500 | True |  |  | 8 |
| round_lig_r | mesh | ligaments | 2 | modelled | 500 | True |  |  | 7 |
| ovarian_lig_l | mesh | ligaments | 2 | modelled | 200 | True |  |  | 6 |
| ovarian_lig_r | mesh | ligaments | 2 | modelled | 200 | True |  |  | 7 |
| suspensory_lig_ovary_l | mesh | ligaments | 2 | modelled | 216 | True |  |  | 8 |
| suspensory_lig_ovary_r | mesh | ligaments | 2 | modelled | 216 | True |  |  | 8 |
| uterosacral_lig_l | mesh | ligaments | 2 | modelled | 400 | True |  |  | 4 |
| uterosacral_lig_r | mesh | ligaments | 2 | modelled | 400 | True |  |  | 7 |
| cardinal_lig_l | mesh | ligaments | 2 | modelled | 400 | True |  |  | 4 |
| cardinal_lig_r | mesh | ligaments | 2 | modelled | 400 | True |  |  | 6 |
| perineal_membrane | mesh | muscles | 1 | modelled | 36 | True |  |  | 17 |
| superficial_transverse_perineal_l | mesh | muscles | 1 | modelled | 300 | True |  |  | 7 |
| superficial_transverse_perineal_r | mesh | muscles | 1 | modelled | 300 | True |  |  | 7 |
| bulbospongiosus_l | mesh | muscles | 1 | modelled | 500 | True |  |  | 9 |
| bulbospongiosus_r | mesh | muscles | 1 | modelled | 500 | True |  |  | 9 |
| ischiocavernosus_l | mesh | muscles | 1 | modelled | 400 | True |  |  | 3 |
| ischiocavernosus_r | mesh | muscles | 1 | modelled | 400 | True |  |  | 5 |
| vagina | mesh | reproductive | 3 | modelled | 600 | True |  |  | 12 |
| vulva | group | reproductive | 1 | modelled | 4388 | None |  |  | 19 |
| labium_majus_l | mesh | reproductive | 1 | modelled | 600 | True |  |  | 2 |
| labium_majus_r | mesh | reproductive | 1 | modelled | 600 | True |  |  | 2 |
| labium_minus_l | mesh | reproductive | 1 | modelled | 500 | True |  |  | 4 |
| labium_minus_r | mesh | reproductive | 1 | modelled | 500 | True |  |  | 4 |
| vestibular_bulb_l | mesh | reproductive | 1 | modelled | 400 | True |  |  | 4 |
| vestibular_bulb_r | mesh | reproductive | 1 | modelled | 400 | True |  |  | 4 |
| clitoris | group | reproductive | 1 | modelled | 1388 | None |  |  | 20 |
| clitoris_glans | mesh | reproductive | 1 | modelled | 288 | True |  |  | 5 |
| clitoris_body | mesh | reproductive | 1 | modelled | 300 | True |  |  | 5 |
| clitoris_crus_l | mesh | reproductive | 1 | modelled | 400 | True |  |  | 12 |
| clitoris_crus_r | mesh | reproductive | 1 | modelled | 400 | True |  |  | 13 |
| perineal_body | mesh | reproductive | 1 | modelled | 288 | True |  |  | 4 |
| urethra | mesh | urinary | 3 | modelled | 408 | True |  |  | 7 |
| anal_canal | mesh | digestive | 3 | modelled | 408 | True |  |  | 4 |
| aortic_bifurcation | mesh | arteries | 4 | modelled | 216 | True |  |  | 5 |
| common_iliac_artery_l | mesh | arteries | 4 | modelled | 400 | True |  |  | 7 |
| common_iliac_artery_r | mesh | arteries | 4 | modelled | 400 | True |  |  | 10 |
| internal_iliac_artery_l | mesh | arteries | 4 | modelled | 400 | True |  |  | 13 |
| internal_iliac_artery_r | mesh | arteries | 4 | modelled | 400 | True |  |  | 11 |
| external_iliac_artery_l | mesh | arteries | 4 | modelled | 400 | True |  |  | 9 |
| external_iliac_artery_r | mesh | arteries | 4 | modelled | 400 | True |  |  | 7 |
| internal_pudendal_artery_l | mesh | arteries | 4 | modelled | 398 | True |  |  | 10 |
| internal_pudendal_artery_r | mesh | arteries | 4 | modelled | 398 | True |  |  | 11 |
| vaginal_artery_l | mesh | arteries | 4 | modelled | 250 | True |  |  | 5 |
| vaginal_artery_r | mesh | arteries | 4 | modelled | 250 | True |  |  | 5 |
| ovarian_artery_l | mesh | arteries | 4 | modelled | 398 | True |  |  | 9 |
| ovarian_artery_r | mesh | arteries | 4 | modelled | 398 | True |  |  | 10 |
| external_iliac_vein_l | mesh | veins | 4 | modelled | 400 | True |  |  | 12 |
| external_iliac_vein_r | mesh | veins | 4 | modelled | 400 | True |  |  | 13 |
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

10_import 291, 20_fit_zanatomy 12, 30_model_gaps 4, 40_clean_decimate 28, 50_export 11, 60_render 7, meshopt 3

## Known limits

- `taId` is null for every structure: no offline TA2 source was available to the pipeline; titles are TA2 terms in content/en.json (Track C).
- Modelled (`fidelity: modelled`) structures are simplified drawings placed from textbook relations to their HRA / fitted neighbours (pipeline/config/anchors.yaml); they are not measured anatomy.
- Hollow organs are solid (no lumen).
- Left ovarian vein ends where it would join the left renal vein; the renal vein is not part of the model.
- Not clinically reviewed.
