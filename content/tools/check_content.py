"""Content check for Track C.

Usage:  python content/tools/check_content.py [--arch docs/ARCHITECTURE.md]
Checks:
  1. every id in ARCHITECTURE.md section 4 AND in app/public/models/structures.json (if present; the
     real pipeline output, which wins on contract changes such as split tube regions) has an entry in
     content/en.json; ids in en.json must exist in structures.json (or in section 4 if it is absent)
  2. en.json / tours.en.json / quiz.en.json follow the shapes in ARCHITECTURE.md section 3.2-3.3
  3. every structure has >= 1 reference; reviewStatus in {draft, checked}
  4. tour and quiz ids refer to known ids
  5. readability: Flesch reading ease of all whatItDoes/whereItIs/captions >= 60 (per-entry < 40 is a warning)
Exit code 0 = pass, 1 = fail.  No dependencies beyond the Python standard library.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / "content"
errors, warnings = [], []

def err(m): errors.append(m)
def warn(m): warnings.append(m)

# ---------- 1. ids from ARCHITECTURE.md section 4 ----------
def ids_from_arch(path):
    text = path.read_text(encoding="utf-8")
    sec = re.search(r"^## 4\..*?$(.*?)^## 5\.", text, re.S | re.M)
    if not sec:
        raise SystemExit("ARCHITECTURE.md: section 4 not found")
    ids, groups = set(), set()
    for line in sec.group(1).splitlines():
        if not line.startswith("| ") or line.startswith("| System") or line.startswith("|---"):
            continue
        cell = line.split("|")[2]
        cell = re.sub(r"\([^)]*\)", "", cell)              # drop (A), (F), notes
        cell = cell.replace("{l,r}", "{LR}")                 # protect the side marker from the comma split
        for chunk in re.split(r"[,;=]", cell):
            chunk = chunk.strip()
            if not chunk:
                continue
            m = re.match(r"(\*?)([a-z][a-z0-9]*(?:_[a-z0-9]+)*(?:_\{LR\})?)\*?", chunk)
            if not m:
                continue
            tok, is_group = m.group(2), m.group(1) == "*"
            expanded = [tok.replace("_{LR}", "_l"), tok.replace("_{LR}", "_r")] if "{LR}" in tok else [tok]
            ids.update(expanded)
            if is_group:
                groups.update(expanded)
    return ids, groups

arch = ROOT / "docs" / "ARCHITECTURE.md"
if "--arch" in sys.argv:
    arch = Path(sys.argv[sys.argv.index("--arch") + 1])
arch_ids, arch_groups = ids_from_arch(arch)

SJ = ROOT / "app" / "public" / "models" / "structures.json"
sj_ids, sj_groups = None, set()
if SJ.exists():
    sj = json.loads(SJ.read_text(encoding="utf-8"))
    sj_ids = {x["id"] for x in sj["structures"]}
    sj_groups = {x["id"] for x in sj["structures"] if x.get("kind") == "group"}
    for i in sorted(arch_ids - sj_ids):
        warn(f"id '{i}' is in ARCHITECTURE.md section 4 but not in structures.json")
known_ids = arch_ids | (sj_ids or set())
required_ids = known_ids
allowed_ids = sj_ids if sj_ids is not None else arch_ids

def load(name):
    try:
        return json.loads((CONTENT / name).read_text(encoding="utf-8"))
    except Exception as e:
        err(f"{name}: cannot parse ({e})")
        return None

en, tours, quiz = load("en.json"), load("tours.en.json"), load("quiz.en.json")

def is_str(v): return isinstance(v, str) and v.strip() != ""

# ---------- 2/3. en.json ----------
REQ = {"title", "everydayName", "synonyms", "whatItDoes", "whereItIs", "references", "reviewStatus"}
OPT = {"pronunciation", "funFact"}
SYSTEMS = {"bones", "ligaments", "muscles", "reproductive", "urinary", "digestive", "arteries", "veins", "nerves"}
if en:
    for k in ("lang", "ui", "systems", "structures", "anchors"):
        if k not in en: err(f"en.json: missing top-level '{k}'")
    if set(en) - {"lang", "ui", "systems", "structures", "anchors", "insides"}:
        err(f"en.json: unknown top-level keys {set(en) - {'lang','ui','systems','structures','anchors','insides'}}")
    for k, v in en.get("ui", {}).items():
        if not is_str(v): err(f"ui.{k}: must be a non-empty string")
    for k in ("badge.fitted", "badge.modelled", "about.hollow", "about.notReviewed"):
        if k not in en.get("ui", {}): err(f"ui: required key '{k}' missing")
    if set(en.get("systems", {})) != SYSTEMS:
        err(f"systems: expected {sorted(SYSTEMS)}, got {sorted(en.get('systems', {}))}")
    for k, v in en.get("systems", {}).items():
        if not is_str(v.get("name")): err(f"systems.{k}.name missing")
    S = en.get("structures", {})
    missing, extra = required_ids - set(S), set(S) - allowed_ids
    for i in sorted(missing): err(f"en.json: no entry for id '{i}'")
    for i in sorted(extra): err(f"en.json: id '{i}' is not in {'structures.json' if sj_ids is not None else 'ARCHITECTURE.md section 4'}")
    for i, e in S.items():
        keys = set(e)
        if REQ - keys: err(f"{i}: missing {sorted(REQ - keys)}")
        if keys - REQ - OPT: err(f"{i}: unknown fields {sorted(keys - REQ - OPT)}")
        for f in ("title", "everydayName", "whatItDoes", "whereItIs"):
            if f in e and not is_str(e[f]): err(f"{i}.{f}: must be a non-empty string")
        for f in OPT:
            if f in e and not is_str(e[f]): err(f"{i}.{f}: must be a non-empty string")
        if not isinstance(e.get("synonyms"), list) or not all(is_str(s) for s in e.get("synonyms", [])):
            err(f"{i}.synonyms: must be a list of strings")
        refs = e.get("references")
        if not isinstance(refs, list) or not refs:
            err(f"{i}.references: need at least one")
        else:
            for r in refs:
                if not (isinstance(r, dict) and is_str(r.get("title")) and set(r) <= {"title", "url"}):
                    err(f"{i}.references: each needs a title (and optional url)")
                elif "url" in r and not str(r["url"]).startswith("https://"):
                    err(f"{i}.references: url must be https")
        if e.get("reviewStatus") not in ("draft", "checked"):
            err(f"{i}.reviewStatus: must be draft or checked")
        if "{side}" in json.dumps(e) or "{Side}" in json.dumps(e):
            err(f"{i}: unfilled {{side}} placeholder")
    for k, v in en.get("anchors", {}).items():
        base, _, name = k.partition("#")
        if base not in known_ids or not name: err(f"anchors.{k}: bad key")
        if not (is_str(v.get("title")) and is_str(v.get("everydayName"))) or set(v) - {"title", "everydayName"}:
            err(f"anchors.{k}: needs exactly title and everydayName")
    if sj_ids is not None:   # every named (non-default) label anchor in structures.json needs a text entry
        for x in sj["structures"]:
            for a in x.get("labelAnchors", []):
                if a.get("name") != "default" and f"{x['id']}#{a['name']}" not in en.get("anchors", {}):
                    err(f"anchors: missing {x['id']}#{a['name']}")

# ---------- 4. tours ----------
STATE = {"select", "fade", "peel", "hideBones", "clip", "camera", "show", "hide"}
CAMS = {"front", "side", "top", "below"}
PLANES = {"sagittal", "coronal", "axial", "axialUp"}
if tours is not None:
    if not isinstance(tours, list): err("tours.en.json: must be an array")
    else:
        if len(tours) != 6: err(f"tours: expected 6, got {len(tours)}")
        seen = set()
        for t in tours:
            tid = t.get("id")
            if set(t) != {"id", "title", "steps"}: err(f"tour {tid}: keys must be id,title,steps")
            if tid in seen: err(f"tour {tid}: duplicate id")
            seen.add(tid)
            if not t.get("steps"): err(f"tour {tid}: no steps")
            for n, s in enumerate(t.get("steps", []), 1):
                where = f"tour {tid} step {n}"
                if set(s) != {"caption", "state"} or not is_str(s.get("caption")): err(f"{where}: needs caption and state")
                st = s.get("state", {})
                if set(st) != STATE: err(f"{where}: state keys must be {sorted(STATE)}")
                if st.get("select") is not None and st["select"] not in known_ids: err(f"{where}: unknown select '{st['select']}'")
                if not isinstance(st.get("fade"), bool) or not isinstance(st.get("hideBones"), bool): err(f"{where}: fade/hideBones must be boolean")
                if st.get("peel") not in (0, 1, 2, 3): err(f"{where}: peel must be 0-3")
                if st.get("camera") not in CAMS: err(f"{where}: camera must be one of {sorted(CAMS)}")
                c = st.get("clip")
                if c is not None and not (isinstance(c, dict) and c.get("plane") in PLANES and isinstance(c.get("offset"), (int, float)) and set(c) == {"plane", "offset"}):
                    err(f"{where}: clip must be null or {{plane, offset}}")
                for f in ("show", "hide"):
                    for i in st.get(f, []):
                        if i not in known_ids: err(f"{where}: unknown id in {f}: '{i}'")

# ---------- quiz ----------
if quiz is not None:
    if set(quiz) != {"roundSize", "modes", "eligible", "nameIt", "include", "exclude"}: err("quiz: wrong top-level keys")
    if not (isinstance(quiz.get("roundSize"), int) and quiz["roundSize"] > 0): err("quiz.roundSize: positive integer")
    if set(quiz.get("modes", [])) - {"findIt", "nameIt"} or not quiz.get("modes"): err("quiz.modes: findIt/nameIt")
    el = quiz.get("eligible", {})
    if set(el.get("fidelity", [])) - {"atlas", "fitted", "modelled"}: err("quiz.eligible.fidelity: bad value")
    if set(el.get("level", [])) - {"core", "detail"}: err("quiz.eligible.level: bad value")
    for f in ("include", "exclude"):
        for i in quiz.get(f, []):
            if i not in known_ids: err(f"quiz.{f}: unknown id '{i}'")

# ---------- 5. readability (Flesch reading ease) ----------
def syllables(word):
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w: return 0
    if len(w) <= 3: return 1
    w = re.sub(r"(?:[^laeiouy]es|ed|[^laeiouy]e)$", "", w)
    w = re.sub(r"^y", "", w)
    return max(1, len(re.findall(r"[aeiouy]{1,2}", w)))

def flesch(text):
    sents = max(1, len(re.findall(r"[.!?]+", text)))
    words = re.findall(r"[A-Za-z][A-Za-z'-]*", text)
    if not words: return 100.0
    syl = sum(syllables(w) for w in words)
    return 206.835 - 1.015 * len(words) / sents - 84.6 * syl / len(words)

corpus = []
if en:
    for i, e in en.get("structures", {}).items():
        t = f"{e.get('whatItDoes','')} {e.get('whereItIs','')}"
        corpus.append(t)
        if flesch(t) < 40: warn(f"readability: {i} scores {flesch(t):.0f} (< 40)")
if isinstance(tours, list):
    corpus += [s.get("caption", "") for t in tours for s in t.get("steps", [])]
overall = flesch(" ".join(corpus)) if corpus else 0
if overall < 60: err(f"readability: overall Flesch {overall:.1f} < 60")

# ---------- report ----------
n_struct = len(en.get("structures", {})) if en else 0
n_groups = len((arch_groups | sj_groups) & set(en.get("structures", {}))) if en else 0
print(f"ARCHITECTURE.md section 4: {len(arch_ids)} ids ({len(arch_groups)} groups)")
print(f"structures.json: {len(sj_ids) if sj_ids is not None else 'absent'} ids ({len(sj_groups)} groups)")
print(f"en.json: {n_struct} structure entries ({n_groups} groups), {len(en.get('anchors', {})) if en else 0} anchors, {len(en.get('ui', {})) if en else 0} ui strings")
print(f"tours: {len(tours) if isinstance(tours, list) else 0}, steps: {sum(len(t.get('steps', [])) for t in tours) if isinstance(tours, list) else 0}")
print(f"readability: overall Flesch {overall:.1f} (need >= 60)")
for w in warnings: print("WARN ", w)
for e in errors: print("ERROR", e)
print("RESULT:", "FAIL" if errors else "PASS")
sys.exit(1 if errors else 0)
