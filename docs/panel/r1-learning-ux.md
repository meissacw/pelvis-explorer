# R1 — Learning-UX proposal (non-expert explorer)

## 1. User and the first 60 seconds
**User:** nursing, midwifery, physio and biology students; school learners 15+; curious adults and patients.
They know "uterus" and "bladder", not "ischial spine". They use a phone more than a laptop, often
for 2–10 minutes at a time. What they want to know: *what is this, where is it, what is it next to, what does it do.*

**On open (0–5 s):** the model is already on screen, turning slowly (one turn, then it stops), in front view,
with all systems visible and colour-coded. A small legend chip row sits along the bottom: ● Bones ● Muscles
● Reproductive ● Urinary ● Bowel ● Blood vessels ● Nerves. Loading shows a pelvis outline and a % bar
(never a blank screen).
**Onboarding (5–40 s, skippable, shown once):** three coach marks over the live model, not a modal slideshow:
1. "Drag to turn · pinch or scroll to zoom" (animated hand icon)
2. "Tap any part to see its name"
3. "Want a guided start? → Tours". Buttons are "Got it" and "Skip"; a "?" button replays them.
**The one obvious thing to do:** tap a part. The first tap anywhere gives a name label and an info card, so the
user is rewarded at once. A pulsing hint dot on the uterus appears after 8 s of no input.

## 2. Layout
### Desktop (≥ 900 px)
```
┌───────────────────────────────────────────────────────────────────────┐
│ ☰ Pelvis Explorer      [🔍 Search a part…        ]   Tours  Quiz  ? ⚙ │
├──────────────┬───────────────────────────────────────┬────────────────┤
│ STRUCTURES   │                                       │ INFO CARD      │
│ ▾● Bones   👁│                                       │ Uterus  (womb) │
│   ▸ Hip bone │            3D VIEW                    │ ● Reproductive │
│   ▸ Sacrum   │                                       │ What it does…  │
│ ▾● Reproduct.│                                       │ Where it is…   │
│   ◉ Uterus 👁◎│                                     │ Next to: ⟶     │
│   ○ Ovary L  │   [Front][Side][Top][Below]  ⟲ Reset │ [Isolate][Hide]│
│ ▸● Urinary   │                                       │ ⚠ Simplified   │
│ ▸● Bowel …   │  Depth ━━━━●━━  Cut ━●━━━━  Labels ☑ │                │
└──────────────┴───────────────────────────────────────┴────────────────┘
```
The left panel (280 px) and the right card (320 px) can be collapsed. The 3D view is never less than 60 % of the width.

### Phone (portrait)
```
┌─────────────────────────┐
│ 🔍 Search a part…    ⋮  │  ⋮ = Tours, Quiz, Settings, Credits
│                         │
│        3D VIEW          │
│      (full bleed)       │
│                         │
│ [Front▾] ⟲  ◐x-ray  ✂cut │  floating toolbar, 48 px targets
├─────────────────────────┤
│ ▔▔ Uterus (womb)        │  bottom sheet: peek 72 px
│ ● Reproductive  Isolate │  → half: info card
│ What it does: …         │  → full: Structures tree
│ [Parts list]            │
└─────────────────────────┘
```
On a phone there are no side panels. A single 3-stop bottom sheet (peek, half, full) holds both the info card and
the structure tree, with tabs "Info | Parts". The model stays visible above the half-height sheet. Landscape uses
the desktop layout with the panels collapsed by default.

**Structure tree:** System → group → structure. This is a maximum of 3 levels. The HRA sub-parts (fundus, cervix, isthmus…)
go under their organ and are collapsed. Each row has a colour dot, a name, 👁 show/hide and ◎ solo. A tri-state eye
on the system row hides the whole system. **Search** is fuzzy, matches the plain name, the medical name and synonyms
("womb", "egg tube"), selects and focuses the result, and expands the tree to it.

## 3. Interaction model
| Action | Mouse | Touch | Keyboard |
|---|---|---|---|
| Rotate | left-drag | 1-finger drag | arrow keys |
| Zoom | wheel | pinch | + / − |
| Pan | right-drag / shift-drag | 2-finger drag | shift+arrows |
| Select & name | click | tap | Tab through list, Enter |
| Focus (fly to) | double-click | double-tap | F |
| Isolate (solo) | card button / ◎ | card button | I |
| Hide | card button / 👁 | long-press → menu | H |
| Clear selection | click empty space | tap empty space | Esc |
| Reset view | ⟲ | ⟲ | R / Home |
| Undo / redo | Ctrl+Z / Ctrl+Y | ↶ button appears for 6 s after hide/isolate | Ctrl+Z |

- **Orbit target**: the camera always orbits the selected structure, or the pelvis centre if nothing is selected. The
  camera is clamped so it cannot go inside the bone or get lost. Reset is always one tap away.
- **X-ray / fade others** (◐): when something is selected, everything else drops to about 15 % opacity in neutral grey, and
  the selected part keeps its colour. It is on by default for Isolate-lite. This is the key feature for "where is it inside".
- **Depth ("peel away") slider**, 5 stops that a novice can follow: *Everything → no skin/fat (v1 has none)
  → no muscles → no organs (bones + vessels) → bones only*. It is a named stepper, not a continuous slider, so each
  position has a label.
- **Cut slider** ✂: one clipping plane with axis chips "Front-back | Side-side | Top-down". The cut face is
  capped or tinted so the user can see that it is a cut.
- **Preset views:** Front, Side (from left), Top, From below (lithotomy/perineal view, labelled "From below").
  The camera animates in 400 ms, or snaps when reduced motion is on.
- **Undo** stack covers visibility, isolate, cut and depth (all 20 steps). Camera moves are not in the undo stack.
- Hover on desktop gives a tooltip with the name after 150 ms. Touch has no hover, so the first tap names the part.

## 4. Colour system
One hue family per system. Sub-parts are lighter or darker shades of the same hue. The base colours come from the
Okabe-Ito colour-blind-safe set, adjusted for lighting:

| System | Base | Shades for parts |
|---|---|---|
| Bones | ivory `#E9E3D3` | compact vs spongy bone: no difference in colour |
| Muscles / pelvic floor | orange `#E69F00` | 3 lightness steps |
| Reproductive | reddish purple `#CC79A7` | uterus mid, ovaries lighter, tubes darker |
| Urinary | yellow `#F0E442` → amber | bladder, ureters, urethra |
| Bowel | bluish green `#009E73` | rectum darker, sigmoid lighter |
| Arteries / veins | vermillion `#D55E00` / blue `#0072B2` | — |
| Nerves | sky blue `#56B4E9`, rendered thin and glossy | — |

- Nerves are not the textbook yellow, because yellow is already used for urinary. The legend explains this. The
  settings offer a "Textbook colours" palette (red muscle, yellow nerves) as an alternative.
- **Colour is never the only cue:** names appear on tap, the legend has text, and the quiz never asks "find the purple thing".
- **Selection:** a 2 px white outline (black in light mode), a gentle emissive lift and x-ray on the others. Selection does
  **not** recolour the part. **Hover:** a 1 px outline only. Every pair of hues is checked in deuteranopia and
  protanopia simulation before release.
- **Themes:** dark is the default (charcoal `#1C1D22`, so the colours stand out and the screen glows less). Light uses warm
  grey `#F2F1EE`. The theme follows the system setting and can be toggled. UI text contrast is at least 4.5:1.

## 5. Content
Text is written at a reading age of about 12–14 (Flesch ≥ 60). The common name comes first and the medical name
second. There are no Latin-only labels.
```json
{
  "id": "uterus",
  "system": "reproductive",
  "parent": null,
  "name": "Womb",
  "medicalName": "Uterus",
  "synonyms": ["womb"],
  "pronunciation": "YOO-ter-us",
  "summary": "A hollow, muscular organ where a baby can grow during pregnancy.",
  "where": "In the middle of the pelvis, behind the bladder and in front of the rectum.",
  "neighbours": ["bladder", "rectum", "fallopian_tube_l", "fallopian_tube_r"],
  "funFact": "About the size of a pear when not pregnant.",
  "accuracy": "source",          // "source" | "simplified" | "approximate" | "illustrative"
  "accuracyNote": "",
  "source": "HRA Visible Human Female, CC BY 4.0",
  "level": "core"                // "core" shown by default, "detail" behind "More parts"
}
```
- **Honesty badge** on the info card: ⚠ *Simplified shape*, or ⚠ *Approximate: adapted from a male model and fitted
  by hand*, with a "Why?" link to a one-paragraph explainer. Parts that are drawn but not
  measured (vagina, uterine ligaments, if they are added) are shown with a faint dotted outline in the tree.
- `neighbours` are links: tapping one selects that part. This is how users learn where things are in relation to each other.
- Content is drafted by us and every entry gets a review status (`draft`, `checked`). If no clinician is available,
  the credits say "not clinically reviewed".

## 6. Learning features in v1
**Tours** are 5–8 steps each. Each step sets the camera, visibility, highlight and a caption. There are Next and Back
buttons and no autoplay.
1. **Meet the pelvis:** the bony bowl, the hip bones and the sacrum.
2. **Journey of an egg:** ovary → fimbriae → tube → uterus → cervix.
3. **The pelvic floor:** the muscle hammock and what it holds up.
4. **Where urine goes:** kidney → ureter → bladder → urethra.
5. **Neighbours in a small space:** the order bladder, uterus, rectum from front to back, shown with the cut slider.

**Quiz "Find it":** the app shows a name, the user taps on the model and gets green or red feedback, and after 2 misses
the part pulses. There are 10 questions per round with a score at the end. A second mode, "Name it", highlights a part
and gives 3 choices. Progress is kept only in localStorage. There are no accounts.

**Labels on/off:** leader-line labels for the visible structures at the "core" level, with a maximum of about 12 on screen.
Labels on the far side of the model hide.

**Out of scope for v1:** accounts, saved notes, physiology animations (cycle, pregnancy), multiple languages
(the strings are externalised so they can be added later), AR/VR, teacher dashboards, measuring tools.

## 7. Accessibility and sensitivity
- **Keyboard:** everything can be reached from the keyboard. Focus is visible and there is a skip link to the "Parts list".
  When a part is selected from the list, the camera focuses on it.
- **Screen readers:** the Parts list is a real ARIA tree and is the full alternative to the 3D view. The info card
  is announced through a live region ("Uterus selected, reproductive system"). The canvas has
  `role="img"` with a description that updates as the view changes.
- **Motion:** with `prefers-reduced-motion` the opening turn is off, camera moves snap and the pulse hints are off.
- **Text:** in rem units, with a 3-step size setting. Touch targets are at least 44 px and nothing is hover-only.
- **Sensitivity:** the tone is clinical and neutral, like a textbook. The model shows internal anatomy with no
  body surface, so no skin or external genitalia are shown in v1. Sex and reproduction are described in terms of function only.
  Pregnancy is mentioned factually. Inclusive wording is used ("people with a uterus" in the general text; the model
  itself is labelled female). Nothing on load is suggestive. A first-run line reads "Educational anatomy model".

## 8. Open questions and expected disagreements
1. **Data:** will the "depth" stops work with the layers we actually have (no skin/fat)? I can live with 4 stops.
2. **Data:** HRA sub-parts (11 for the uterus) are too fine for novices. I want them grouped under one "Uterus" object and
   selectable as a whole, with sub-parts only under "More parts". Does the pipeline keep a parent-child hierarchy?
3. **Web:** an outline plus x-ray transparency on mobile GPUs may cost too much. A fallback is emissive selection
   with opaque grey for the others.
4. **Web:** a capped cross-section on clipping is hard to do. If it cannot be done, accept a tinted back-face.
5. **Data:** should male-derived muscles and nerves fitted to the female pelvis be in v1 at all? I say yes, with the
   ⚠ Approximate badge, because the pelvic floor is the most-asked-about topic.
6. **Everyone:** whether to include the vagina and external structures as illustrative shapes, given the sensitivity
   and that there is no source data. I propose including the vagina only (marked illustrative) and leaving the vulva out of v1.
7. Is the default palette Okabe-Ito, or "textbook" colours? I recommend Okabe-Ito by default.
