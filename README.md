# Pelvis Explorer

A free learning tool for students: explore the anatomy of the female pelvis in 3D. Tap any part to see its name, what it does and where it is. It runs in a browser on an average laptop or phone.

## Use it (no install)

| You have… | Do this |
|---|---|
| A link to the hosted app | Open it. To install it, use your browser's **Install app** or **Add to Home Screen**. After the first visit it works offline. |
| The file `pelvis-explorer.html` | Double-click it. It opens in your browser with no server, install or internet needed. You can copy it to a USB stick, an LMS or an email. |

**Controls**

| Action | Mouse | Touch |
|---|---|---|
| Turn the model | Drag | One-finger drag |
| Zoom | Scroll wheel | Pinch |
| Move sideways | Right-drag | Two-finger drag |
| Name a part | Click it | Tap it |
| See its sub-parts | Click it again | Tap it again |
| Fly to a part | Double-click | Double-tap |
| Clear the selection | Click empty space | Tap empty space |

The **?** button lists every control.

## Build it yourself

You need Node 22. To rebuild the 3D model you also need Python 3.13 and Blender 5.3.

```bash
npm run setup          # install app dependencies + Playwright browsers (once)
npm run build:model    # Track A pipeline → app/public/models/pelvis.glb + structures.json
npm run dev            # dev server at http://localhost:5173 (uses app/dev-mock until the real model exists)
npm run build          # hosted PWA → app/dist/            (deploy the folder to any static host)
npm run build:single   # one file   → app/dist-single/pelvis-explorer.html
npm run check:contract # schemas, ids (model ↔ GLB ↔ content ↔ tours/quiz) and size budgets
npm test               # unit tests (Vitest)
npm run test:e2e       # Playwright: desktop, Pixel 7, iPhone 14, file:// single file, offline PWA, axe
```

Run `npm --prefix app run mock` to regenerate the placeholder model in `app/dev-mock/`. Set `VITE_MOCK=1` to force the mock even when the real model exists.

## Repository layout

The full design is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

- `data/raw/` — the source datasets. They are read-only.
- `pipeline/` — scripted Blender pipeline, Track A.
- `app/` — the Three.js + Preact web app, Track B. The engine is in `src/engine/`, the UI in `src/ui/` and the state in `src/state/`.
- `content/` — text, tours and quiz, Track C.
- `schemas/` — the JSON Schemas that form the contract between the three tracks.

## Licences

- **App code:** MIT.
- **3D model:** CC BY-SA 4.0. It includes adapted Z-Anatomy meshes (CC BY-SA 4.0) and NIH Human Reference Atlas / Visible Human Female data (CC BY 4.0).

[`ATTRIBUTION.md`](ATTRIBUTION.md) and the in-app **About & credits** screen give the full credits. This model and its text have not been clinically reviewed, so use it for learning only.
