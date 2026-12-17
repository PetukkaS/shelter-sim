# Suoja

*Väestönsuojasimulaattori · Civil Protection Shelter Simulator*

A Finnish-first browser game about bringing a **fictional** shelter into a requested configuration, plus a graphical editor for drawing your own shelter and playing it with exactly the same engine.

All content is invented game material. Nothing here depicts a real facility or protective system, gives operating instructions, or claims real-world readiness. A game state of "Yö" only means the puzzle is solved.

Live site: https://petukkas.github.io/shelter-sim/

Stack: Vite, strict TypeScript, React and inline SVG. No backend, no login, no WebGL or physics, all assets local. Finnish is the default language, English is one click away.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173/shelter-sim/
```

```bash
npm run typecheck    # strict TypeScript
npm test             # unit tests (engine, layouts, validation, import/export)
npm run build        # typecheck + production build into dist/
npm run preview      # serve dist/ at http://localhost:4173/shelter-sim/
```

Browser checks use the project-local Playwright. Install Chromium once, build, then run (the runner starts its own `vite preview` of `dist/`):

```bash
npm run e2e:install   # once: downloads Chromium for the project-local Playwright
npm run build
npm run e2e           # browser checks against the production build
BASE=http://127.0.0.1:5173/shelter-sim/ npm run shots   # screenshots into e2e/out/ (dev or preview server running)
```

Set `CHROMIUM_PATH` to use an existing Chromium binary instead of the downloaded one. `BASE` points the checks at another server. CI runs typecheck, unit tests, build and the browser checks before anything is deployed.

Append `?manualClock` to the URL to stop the real-time clock and drive simulated time with `window.__suojasim.advance(ms)` (used by the browser checks).

## How to play

* **Vapaa peli (free play)**: click objects to change them. Binary objects toggle, selectors open a small list of labelled states. Pick any column of the line card to compare; the card shows which modes your current setup matches.
* **Haaste (challenge)**: you get a starting setup and a requested mode, for example "Vaihda tilaan Yö". Choose the *requested mode* chip, set the objects in any order you like and press **Aktivoi**. Choosing a target never moves any object for you. If activation fails, the panel explains why in plain Finnish, with details on request.
* **Linjakortti (line card)**: a matrix of elements (rows) against game modes (columns) with a locator map built from the same geometry as the drawing. A cell shows the required state or a dash for "not constrained". The current state of each element is shown separately under its name. Hovering or focusing a row, a map dot or an object highlights it in all three places.
* **Suojat**: switch between the three bundled shelters or your own saved ones. Every shelter keeps its own local save.
* **Piirrä (draw)**: see below.

### Controls

| Action | Mouse | Touch | Keyboard |
| --- | --- | --- | --- |
| Zoom | wheel (at cursor), +/− buttons | pinch | `+` `-` |
| Pan | move the pointer to a canvas edge when zoomed and wait a moment; optional drag | drag | arrows, `W A S D` |
| Fit / home | ⌂ button | ⌂ button | `0` or `Home` |
| Operate object | click | tap | `Tab` to focus, `Enter` / `Space` |

Hovering never changes game state. Edge panning stops when the pointer leaves the canvas, touches the UI or a menu opens. With *prefers-reduced-motion* animations and pan easing are disabled.

### Rule examples

* A mode column lists required states per element. An element without a requirement is *unconstrained* and may be in any state.
* Success is evaluated against the live game state when you press Aktivoi: the target mode's column, optional cross-group conditions (for example "at least two of these lamps on"), any **milestones** (latched once satisfied during this challenge, for example "selector has visited Tauko"), and an optional **meter** that rises while the final conditions hold and falls when they break.
* Example, apartment challenge "Yö": both desk lamps off, divider extended, sign Yö, selector Lepo, reading light unconstrained. The calm meter rises to 100 over five simulated seconds while that holds and must reach 80. The selector must have visited Tauko at least once after the challenge started. Several orders work.
* If you change something after activation so that the configuration no longer holds, the active indicator goes out immediately.
* **Yritä uudelleen** restarts with identical conditions and clears latched milestones. **Sekoita** shuffles the challenge order (seeded) among challenges that do not start solved.

## Drawing your own shelter

Open **Piirrä**. Start blank, or duplicate any bundled example from **Uusi** (the originals are never modified).

1. **Huone**: drag rectangles. Edges snap to the grid and to neighbouring rooms. Select to move or resize with the handles. Moving a room carries the objects inside it.
2. **Seinä / Aukko**: draw extra wall segments, click a wall to cut an opening. Doors snap to openings.
3. Pick props from the palette and click to place them. Rotate by 90 degrees, duplicate, delete, rename, edit the stable ID.
4. **Ryhmät** names groups and assigns objects. **Tilat** edits the matrix with dropdowns. **Haasteet** edits start states, target, an optional milestone, an optional meter and an optional cross-group requirement.
5. **Tarkistus** lists errors and warnings (missing references, invalid states, contradictory or impossible conditions, already-solved starts). Problem objects also carry a red marker on the canvas.
6. **Pelaa** opens a playable copy with the same free-play and challenge controls. Returning to editing never changes the draft and keeps undo history.
7. Drafts autosave locally. **Tallenna nimellä** stores a named shelter under *Omat suojat*. **Vie** downloads versioned JSON, **Tuo** loads it. Invalid files are rejected with a message and your work stays untouched; imports go through a whitelisting parser that accepts data only.

## Data model

One JSON-serialisable `Layout` (src/engine/types.ts) holds rooms, walls, openings, decor, groups, controls, modes and challenges with stable IDs. The plain TypeScript engine (src/engine/engine.ts) has no dependency on React, rendering, storage or the clock: all functions take a layout and a run and return a new run, and time is injected through `tick(layout, run, dtMs)` with a fixed 50 ms step. Challenge conditions use a tiny typed predicate vocabulary (`is`, `mode`, `and`, `or`, `not`, `visited`, `milestone`, `meter`, `count`, `same`); there is no `eval` and no scripting.

Known winning sequences for every bundled challenge live in `src/data/proofs.ts`. They are used by the unit tests only and are never shown to players.

## Deploying to GitHub Pages

The Vite production base is `/shelter-sim/` (vite.config.ts), assets are relative to it and there are no server routes or absolute-root links.

* `.github/workflows/pages.yml` runs typecheck, unit tests and the build on every push to `main`, then deploys `dist/` with the official Pages actions.
* One-time setup: repository **Settings, Pages, Source: GitHub Actions**.
* Check a production build locally with `npm run build && npm run preview` and open `http://localhost:4173/shelter-sim/`.

`reference/` and `private/` are ignored by git on purpose.

## Screenshots

Rendered with Playwright from the production UI (`npm run shots`), in `docs/screenshots/`: apartment at 1440×900 and 1280×720, zoomed with linked hover, school, underground hall, a rejected activation, a solved challenge, the editor, a draft playtest, English UI, tablet and phone.
