"""Minimal YAML-subset reader for the pipeline config (no third-party dependency).

Supported (and nothing more):
  * comments (# ... to end of line, outside quotes), blank lines
  * top-level `key:` followed by a block list of `- key: value` mappings
  * top-level `key: scalar`
  * mapping items continue on lines indented deeper than the `-`
  * scalars: int, float, true/false/null, 'quoted' / "quoted" strings, bare strings
  * inline lists `[a, b, [1, 2]]` and inline maps `{a: 1, b: [2, 3]}` (nesting allowed)
"""
import re

_num = re.compile(r"^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$")


def _strip_comment(line):
    out, q = [], None
    for ch in line:
        if q:
            out.append(ch)
            if ch == q:
                q = None
        elif ch in "'\"":
            q = ch
            out.append(ch)
        elif ch == "#":
            break
        else:
            out.append(ch)
    return "".join(out).rstrip()


def _split_top(s, sep=","):
    parts, depth, q, cur = [], 0, None, []
    for ch in s:
        if q:
            cur.append(ch)
            if ch == q:
                q = None
            continue
        if ch in "'\"":
            q = ch
        elif ch in "[{":
            depth += 1
        elif ch in "]}":
            depth -= 1
        if ch == sep and depth == 0:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    if "".join(cur).strip():
        parts.append("".join(cur))
    return [p.strip() for p in parts]


def scalar(s):
    s = s.strip()
    if s == "":
        return None
    if s[0] == "[" and s[-1] == "]":
        return [scalar(p) for p in _split_top(s[1:-1])]
    if s[0] == "{" and s[-1] == "}":
        d = {}
        for p in _split_top(s[1:-1]):
            k, v = p.split(":", 1)
            d[k.strip()] = scalar(v)
        return d
    if s[0] in "'\"" and s[-1] == s[0]:
        return s[1:-1]
    low = s.lower()
    if low in ("true", "yes"):
        return True
    if low in ("false", "no"):
        return False
    if low in ("null", "~", "none"):
        return None
    if _num.match(s):
        return float(s) if any(c in s for c in ".eE") else int(s)
    return s


def _kv(text):
    k, v = text.split(":", 1)
    return k.strip(), scalar(v)


def load(path):
    with open(path, encoding="utf-8") as f:
        lines = [_strip_comment(l) for l in f.read().splitlines()]
    root, key, item, item_indent = {}, None, None, None
    for ln, raw in enumerate(lines, 1):
        if not raw.strip():
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        text = raw.strip()
        try:
            if indent == 0 and not text.startswith("- "):
                k, v = _kv(text)
                key, item = k, None
                root[k] = [] if v is None else v
            elif text.startswith("- "):
                item = {}
                item_indent = indent
                root[key].append(item)
                rest = text[2:].strip()
                if rest:
                    k, v = _kv(rest)
                    item[k] = v
            elif item is not None and indent > item_indent:
                k, v = _kv(text)
                item[k] = v
            else:
                raise ValueError("unexpected indentation")
        except Exception as e:  # pragma: no cover - config error path
            raise ValueError(f"{path}:{ln}: cannot parse {raw!r}: {e}") from None
    return root
