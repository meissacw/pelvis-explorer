"""Small tiling texture shared by every part (illustration look). Needs numpy + Pillow, no Blender.

python pipeline/tissue_texture.py   ->  app/src/assets/tissue.webp
Three grey panels side by side: mottling and grain | fibres running along V | surface vessel network.
The app packs them into the R, G and B channels of one texture.
Procedural: it suggests tissue, it is not measured anatomy.
"""
import heapq
import os
import numpy as np
from PIL import Image

N = 512
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app", "src", "assets", "tissue.webp")
Y, X = np.meshgrid(np.arange(N) / N, np.arange(N) / N, indexing="ij")


def noise(x, y, px, py, seed):
    """Value noise in 0..1 that repeats every tile (px, py cells per tile)."""
    g = np.random.default_rng(seed).random((py, px))
    x, y = (x % 1) * px, (y % 1) * py
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - i, y - j
    fx, fy = (t * t * t * (t * (t * 6 - 15) + 10) for t in (fx, fy))
    i0, i1, j0, j1 = i % px, (i + 1) % px, j % py, (j + 1) % py
    return (g[j0, i0] * (1 - fx) + g[j0, i1] * fx) * (1 - fy) + (g[j1, i0] * (1 - fx) + g[j1, i1] * fx) * fy


def fbm(x, y, px, py, octaves, seed, gain=0.55):
    s = t = 0
    a = 1.0
    for k in range(octaves):
        s = s + a * noise(x, y, px * 2 ** k, py * 2 ** k, seed + k)
        t += a
        a *= gain
    return s / t


def unit(a):
    lo, hi = np.percentile(a, [0.5, 99.5])
    return np.clip((a - lo) / (hi - lo), 0, 1)


def blur(a, s):
    f = np.fft.fftfreq(N)
    g = np.exp(-2 * (np.pi * s) ** 2 * (f[:, None] ** 2 + f[None] ** 2))
    return np.fft.ifft2(np.fft.fft2(a) * g).real


def vessels():
    """Shortest-path trees over a noisy cost on a torus, so branches merge and the tile repeats cleanly."""
    n = 256
    ys, xs = np.meshgrid(np.arange(n) / n, np.arange(n) / n, indexing="ij")
    cost = np.exp(9.0 * fbm(xs, ys, 9, 9, 4, 40)).tolist()
    rng = np.random.default_rng(7)
    best = [[1e18] * n for _ in range(n)]
    prev, hq = {}, []
    for r in ((20, 30), (150, 165), (100, 60), (215, 225)):
        best[r[0]][r[1]] = 0
        hq.append((0.0, r))
    nb = [(a, b, (a * a + b * b) ** 0.5) for a in (-1, 0, 1) for b in (-1, 0, 1) if a or b]
    while hq:
        d, (a, b) = heapq.heappop(hq)
        if d > best[a][b]:
            continue
        for i, j, w in nb:
            x, y = (a + i) % n, (b + j) % n
            e = d + w * (cost[a][b] + cost[x][y])
            if e < best[x][y]:
                best[x][y] = e
                prev[(x, y)] = (a, b)
                heapq.heappush(hq, (e, (x, y)))
    count, paths = {}, []
    for t in rng.integers(0, n, (150, 2)):
        p = [tuple(int(v) for v in t)]
        while p[-1] in prev:
            p.append(prev[p[-1]])
        for q in p:
            count[q] = count.get(q, 0) + 1
        paths.append(p)
    img, seen = np.zeros((N, N)), set()
    for p in sorted(paths, key=len, reverse=True):
        k = next((i for i, q in enumerate(p) if q in seen), len(p) - 1)
        p = p[:k + 7]  # run on into the parent branch so the smoothed ends still meet
        seen.update(p)
        if len(p) < 10:
            continue
        c = np.unwrap(np.array(p, float), period=n, axis=0)
        w = np.array([count[q] for q in p], float)
        for _ in range(14):
            c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
            w[1:-1] = (w[:-2] + 2 * w[1:-1] + w[2:]) / 4
        m = len(p) * 5
        u, v = np.linspace(0, 1, m), np.linspace(0, 1, len(p))
        cy, cx, ww = np.interp(u, v, c[:, 0]) * N / n, np.interp(u, v, c[:, 1]) * N / n, np.interp(u, v, w)
        rad = np.minimum(0.75 * ww ** 0.36, 3.4) * (0.35 + 0.65 * np.clip(u / 0.4, 0, 1))
        for y, x, r in zip(cy, cx, rad):
            i, j = np.meshgrid(np.arange(int(y) - 6, int(y) + 8), np.arange(int(x) - 6, int(x) + 8), indexing="ij")
            d = np.hypot(i - y, j - x)
            f = np.clip(1.3 - d / (r + 0.6), 0, 1) * min(1, 0.35 + 0.3 * r)
            np.maximum.at(img, (i % N, j % N), f)
    return img


wx = X + 0.03 * (fbm(X, Y, 4, 4, 2, 90) - 0.5)
grain = 0.65 * unit(fbm(X, Y, 5, 5, 5, 1)) + 0.35 * unit(fbm(X, Y, 48, 48, 3, 11))
bundle = 1 - np.abs(2 * fbm(wx, Y, 22, 2, 1, 20) - 1)
strand = 1 - np.abs(2 * fbm(wx, Y, 64, 3, 2, 30) - 1)
fibre = 0.55 * unit(bundle) + 0.45 * unit(strand)
sheet = np.concatenate([unit(grain), unit(fibre), vessels()], 1)  # grey panels: no colour bleed from lossy coding
os.makedirs(os.path.dirname(OUT), exist_ok=True)
Image.fromarray((sheet * 255 + 0.5).astype(np.uint8)).convert("RGB").save(OUT, quality=80, method=6)
print(f"{OUT}: {os.path.getsize(OUT) / 1024:.0f} KiB")
