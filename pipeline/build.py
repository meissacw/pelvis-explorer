#!/usr/bin/env python3
"""Pelvis Explorer model build — one command:

    python pipeline/build.py                 # full build
    python pipeline/build.py --from 40       # rerun from a stage (10 20 30 40 45 50 60)
    python pipeline/build.py --no-render     # skip preview renders

Steps: Blender stages (headless) -> gltf-transform meshopt (+quantise) -> glTF validator -> contract and budget
checks -> app/public/models/{pelvis.glb, structures.json} -> pipeline/out/report.md (+ out/renders/*.png).
Requirements: Blender 5.x (BLENDER env var or the default install path), Node 18+ with `npm install` run in
pipeline/ (installs @gltf-transform/cli). Raw data in data/raw/ is read-only and never modified."""
import argparse
import json
import os
import shutil
import struct
import subprocess
import sys
import time

PIPE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(PIPE)
BUILD = os.path.join(PIPE, "build")
OUT = os.path.join(PIPE, "out")
APP_MODELS = os.path.join(PROJECT, "app", "public", "models")
STAGES = ["10_import", "20_fit_zanatomy", "30_model_gaps", "40_clean_decimate", "45_insides", "50_export", "60_render"]
BUDGET = {"tris_target": 200_000, "tris_cap": 250_000, "bytes_target": 1_500_000, "bytes_cap": 2_000_000}
FIT_FLAG_MM = 5.0
SYSTEMS = ["bones", "ligaments", "muscles", "reproductive", "urinary", "digestive", "arteries", "veins", "nerves"]
ATTRIBUTIONS = {
    "hra": {"title": "Human Reference Atlas — 3D reference organs, Visible Human Female (v1.x)",
            "author": "NIH Common Fund HuBMAP / Human Reference Atlas", "license": "CC-BY-4.0",
            "url": "https://humanatlas.io",
            "changes": "cropped to the pelvis, sub-parts merged or rebuilt as closed solids, decimated, recentred"},
    "zanatomy": {"title": "Z-Anatomy 3D models (male)", "author": "Z-Anatomy project (Gauthier Kervyn, Lluís Vinent Juanico)",
                 "license": "CC-BY-SA-4.0", "url": "https://www.z-anatomy.com",
                 "changes": "warped from a male onto the female HRA pelvis (affine + thin-plate spline), clipped, "
                            "pelvic-floor hiatus opened around modelled organs, decimated"},
    "project": {"title": "Pelvis Explorer modelled structures", "author": "Pelvis Explorer project",
                "license": "CC-BY-SA-4.0", "url": None,
                "changes": "simplified drawings placed from textbook relations; not measured anatomy; not clinically reviewed"},
}


def blender_exe():
    cand = [os.environ.get("BLENDER"), r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe",
            shutil.which("blender")]
    for c in cand:
        if c and os.path.exists(c):
            return c
    sys.exit("Blender not found: set the BLENDER environment variable to blender(.exe)")


def run(cmd, log, cwd=PIPE):
    t = time.time()
    with open(log, "w", encoding="utf-8") as f:
        r = subprocess.run(cmd, cwd=cwd, stdout=f, stderr=subprocess.STDOUT, shell=(os.name == "nt" and cmd[0] == "npx"))
    if r.returncode != 0:
        print(open(log, encoding="utf-8", errors="replace").read()[-3000:])
        sys.exit(f"FAILED: {' '.join(cmd[:4])} … (log: {log})")
    return time.time() - t


def glb_json(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, ver, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a GLB"
    clen, ctype = struct.unpack_from("<II", data, 12)
    return json.loads(data[20:20 + clen])


def glb_tris(gj):
    tris = 0
    for m in gj["meshes"]:
        for p in m["primitives"]:
            tris += gj["accessors"][p["indices"]]["count"] // 3
    return tris


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="start", default="10")
    ap.add_argument("--no-render", action="store_true")
    a = ap.parse_args()
    os.makedirs(BUILD, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    blender = blender_exe()
    timings = {}
    for st in STAGES:
        if st[:2] < a.start or (a.no_render and st.startswith("60")):
            continue
        print(f"[build] stage {st} …", flush=True)
        timings[st] = run([blender, "-b", "--factory-startup", "--python", os.path.join(PIPE, "stages", st + ".py")],
                          os.path.join(BUILD, st + ".log"))

    raw, final = os.path.join(BUILD, "pelvis_raw.glb"), os.path.join(BUILD, "pelvis.glb")
    print("[build] meshopt compression …", flush=True)
    timings["meshopt"] = run(["npx", "gltf-transform", "meshopt", raw, final, "--level", "high"],
                             os.path.join(BUILD, "meshopt.log"))
    # the validator cannot decode EXT_meshopt_compression, so the geometry is validated on the uncompressed export
    # and the compressed file is validated for structure
    vlog = ""
    v_errors = []
    for tag, path in (("raw", raw), ("final", final)):
        log = os.path.join(BUILD, f"validate_{tag}.log")
        run(["npx", "gltf-transform", "validate", path, "--format", "csv", "--limit", "10000"], log)
        txt = open(log, encoding="utf-8", errors="replace").read()
        vlog += f"--- {tag}\n{txt}"
        for row in txt.splitlines()[1:]:
            parts = row.split(",")
            if len(parts) >= 4 and parts[-2].strip() == "0":
                v_errors.append(f"{tag}: {row}")
    with open(os.path.join(BUILD, "validate.log"), "w", encoding="utf-8") as f:
        f.write(vlog)

    # ---------------------------------------------------------------- contract + budgets
    partial = json.load(open(os.path.join(BUILD, "structures.partial.json"), encoding="utf-8"))
    exp = json.load(open(os.path.join(BUILD, "export.json"), encoding="utf-8"))
    clean = json.load(open(os.path.join(BUILD, "clean.json"), encoding="utf-8"))
    fit = json.load(open(os.path.join(BUILD, "fit.json"), encoding="utf-8"))
    gj = glb_json(final)
    node_ids = [n.get("name") for n in gj["nodes"] if "mesh" in n]
    extras_ok = all((n.get("extras") or {}).get("id") == n.get("name") for n in gj["nodes"] if "mesh" in n)
    mesh_ids = [s["id"] for s in partial if s["kind"] == "mesh"]
    size = os.path.getsize(final)
    tris = glb_tris(gj)
    problems, warnings = [], []
    dup = {i for i in node_ids if node_ids.count(i) > 1}
    if dup:
        problems.append(f"duplicate GLB nodes: {sorted(dup)}")
    missing = sorted(set(mesh_ids) - set(node_ids))
    extra = sorted(set(node_ids) - set(mesh_ids))
    if missing or extra:
        problems.append(f"id mismatch: missing in GLB {missing}, not in config {extra}")
    if not extras_ok:
        problems.append("node extras.id differs from node name")
    open_ = [s["id"] for s in partial if s["kind"] == "mesh" and not s["closed"] and not s.get("sheet")]
    if open_:
        problems.append(f"open (non-manifold) meshes outside the sheet whitelist: {open_}")
    if v_errors:
        problems.append(f"glTF validator errors: {len(v_errors)} (see build/validate.log)")
    if tris > BUDGET["tris_cap"]:
        problems.append(f"triangles {tris} > cap {BUDGET['tris_cap']}")
    elif tris > BUDGET["tris_target"]:
        warnings.append(f"triangles {tris} above target {BUDGET['tris_target']}")
    if size > BUDGET["bytes_cap"]:
        problems.append(f"GLB {size} B > cap {BUDGET['bytes_cap']} B")
    elif size > BUDGET["bytes_target"]:
        warnings.append(f"GLB {size} B above target {BUDGET['bytes_target']} B")
    flagged = {k: v for k, v in fit["fitError_mm"].items() if v > FIT_FLAG_MM}
    if flagged:
        warnings.append(f"fit error above {FIT_FLAG_MM} mm: {flagged}")
    cross = exp["artery_over_ureter"]
    if not all(c["artery_anterior"] for c in cross.values()):
        problems.append(f"uterine artery not anterior to ureter: {cross}")
    for s in partial:
        s.pop("members", None)

    structures = {"schema": 1, "version": "1.0.0", "units": "m", "up": "+Y",
                  "model": {"file": "pelvis.glb", "bytes": size, "tris": tris},
                  "systems": SYSTEMS, "structures": partial, "attributions": ATTRIBUTIONS}
    sj = os.path.join(BUILD, "structures.json")
    with open(sj, "w", encoding="utf-8") as f:
        json.dump(structures, f, indent=1, ensure_ascii=False)
    write_report(structures, exp, clean, fit, timings, problems, warnings, size, tris, vlog)
    if problems:
        print("\n".join(["[build] FAILED:"] + problems))
        sys.exit(1)
    os.makedirs(APP_MODELS, exist_ok=True)
    shutil.copyfile(final, os.path.join(APP_MODELS, "pelvis.glb"))
    shutil.copyfile(sj, os.path.join(APP_MODELS, "structures.json"))
    print(f"[build] OK  {len(mesh_ids)} meshes, {tris} triangles, {size / 1e6:.3f} MB -> {APP_MODELS}")
    for w in warnings:
        print("[build] warning:", w)


def write_report(st, exp, clean, fit, timings, problems, warnings, size, tris, vlog):
    S = st["structures"]
    L = ["# Pelvis Explorer — model build report", "",
         f"Built {time.strftime('%Y-%m-%d %H:%M')} by `python pipeline/build.py`.", "",
         "## Result", "",
         f"- **{'FAILED' if problems else 'OK'}** — {sum(1 for s in S if s['kind'] == 'mesh')} meshes, "
         f"{sum(1 for s in S if s['kind'] == 'group')} groups",
         f"- Triangles: **{tris:,}** (target ≤ {BUDGET['tris_target']:,}, cap {BUDGET['tris_cap']:,})",
         f"- `pelvis.glb` (meshopt + quantised): **{size:,} bytes = {size / 1e6:.2f} MB** "
         f"(target ≤ 1.5 MB, cap 2 MB)",
         f"- glTF validator (Khronos, via gltf-transform): {'0 errors' if not problems or not any('validator' in p for p in problems) else 'ERRORS'} "
         f"(uncompressed export fully validated; the meshopt file is checked for structure only, the validator cannot decode meshopt) — `build/validate.log`",
         f"- Recentred by (HRA metres) {exp['recentre_hra_m']} so the origin is the centre of the bony pelvis; Y-up.", ""]
    for p in problems:
        L.append(f"- ❌ {p}")
    for w in warnings:
        L.append(f"- ⚠ {w}")
    L += ["", "## Bone-to-bone fit (Z-Anatomy male → HRA female)", "",
          f"Affine ICP alone: mean {fit['affine_mean_mm']} mm. After thin-plate spline ({fit['tps_controls']} control points):", "",
          "| Z-Anatomy bone | mean mm | p95 mm |", "|---|---|---|"]
    for k, v in fit["bones"].items():
        L.append(f"| {k.split(':', 1)[1]} | {v['mean_mm']} | {v['p95_mm']} |")
    L += ["", "Rigid corrections after the warp: " + "; ".join(f"{k} {v}" for k, v in fit.get("rigid", {}).items()), "",
          "## R4 — fallopian tube regions", "", f"Decision: **{clean['r4_decision']}**", "",
          "| tube | closed per region | overlap (fraction of vertices inside another region) | separate OK |",
          "|---|---|---|---|"]
    for k, v in clean["r4_tubes"].items():
        L.append(f"| {k} | {v['closed']} | {v['overlap_fraction'] or 'none'} | {v['separate_meshes_ok']} |")
    L += ["", "## Uterine artery passes in front of the ureter (numeric check)", "",
          "| side | projected gap mm | front-to-back gap mm | artery anterior |", "|---|---|---|---|"]
    for k, v in exp["artery_over_ureter"].items():
        L.append(f"| {k} | {v['projected_gap_mm']} | {v['front_to_back_gap_mm']} | {v['artery_anterior']} |")
    L += ["", "## Surfaces that nearly coincide (possible z-fighting when both are opaque)", ""]
    if exp["coplanar_risk"]:
        L += ["| a | b | fraction of a within 0.25 mm of b |", "|---|---|---|"]
        L += [f"| {c['a']} | {c['b']} | {c['fraction_within_0.25mm']} |" for c in exp["coplanar_risk"]]
    else:
        L.append("none")
    L += ["", "## Structures", "",
          "| id | kind | system | layer | fidelity | tris | closed | fitError mm | repair | neighbours |",
          "|---|---|---|---|---|---|---|---|---|---|"]
    for s in S:
        rep = clean["structures"].get(s["id"], {}).get("repair") if s["kind"] == "mesh" else ""
        L.append(f"| {s['id']} | {s['kind']} | {s['system']} | {s['layer']} | {s['fidelity']} | {s['tris']} | "
                 f"{s['closed']} | {s['fitError'] if s['fitError'] is not None else ''} | {rep or ''} | {len(s['neighbours'])} |")
    L += ["", "## Preview renders", ""]
    rdir = os.path.join(OUT, "renders")
    if os.path.isdir(rdir):
        for f in sorted(os.listdir(rdir)):
            L.append(f"![{f}](renders/{f})")
    L += ["", "## Stage timings (s)", "", ", ".join(f"{k} {v:.0f}" for k, v in timings.items()), "",
          "## Known limits", "",
          "- `taId` is null for every structure: no offline TA2 source was available to the pipeline; titles are "
          "TA2 terms in content/en.json (Track C).",
          "- Modelled (`fidelity: modelled`) structures are simplified drawings placed from textbook relations to their "
          "HRA / fitted neighbours (pipeline/config/anchors.yaml); they are not measured anatomy.",
          "- Insides (cavities, linings, spongy bone, follicles, kidney layers; stage 45) are drawn from textbook proportions, "
          "not measured. The outer shapes come from the sources.",
          "- Left ovarian vein ends where it would join the left renal vein; the renal vein is not part of the model.",
          "- Not clinically reviewed."]
    with open(os.path.join(OUT, "report.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
