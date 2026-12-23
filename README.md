# Suoja

*Väestönsuojasimulaattori · Civil Protection Shelter Simulator*

A Finnish-first browser game about bringing a shelter into a requested configuration, plus a graphical editor for drawing your own shelter and playing it with exactly the same engine.

The drawings and numbers are game material. They do not describe a real facility and give no operating instructions. A solved state only means the puzzle is solved.

Live site: https://petukkas.github.io/shelter-sim/

Stack: Vite, strict TypeScript, React and inline SVG. No backend, no login, no WebGL or physics, all assets local. Finnish is the default language, English is one click away.

## v1.2: connected equipment

Draw ducts (Kanava), water pipes (Vesiputki) and sewers (Viemäri) between equipment ports in the editor (Piirrä). The drawn network decides what the equipment does in play: cut a duct and the air stops, add a junction and the air branches, put a filter on the route and the supply is filtered. Walls and doors snap and rotate live; one line cabinet opens one line. Details: `CHANGELOG.md`, `docs/MIGRATION.md`, `docs/SIMULATION.md`. Screenshots: `npm run build && node e2e/shots12.mjs` (writes `e2e/out/v12`).

## v1.3

Wall devices work without ducts, blowers have electric speeds and a hand crank, dampers have steps, and sinks, water closets, dry toilets and floor drains have separate water, drain and air behaviour. Sources and modelling limits: `docs/equipment-sources.md`. Tests: `npm test` (unit), `npm run e2e` (browser, includes replay of every bundled challenge).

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

Header: **Suoja**, **Vapaa**, **Haaste**, **Suojat**, **Piirrä**, language. (Piirrä is the editor. Credits and the fiction disclaimer are in this README and in `docs/SIMULATION.md`.)

The loop: read the objective, consult the **linjakortti** in the control cabinet, find the equipment in the shelter, operate it, watch the instruments and the physical behaviour, diagnose, correct. The game never tells you which object is wrong.

* **Operating-mode area (top of the game)**: active mode, requested mode, transition state, **Aktivoi**, and the simulation controls (pause, blackout, flashlight). Requested mode, actual mode, physical configuration, measured conditions and historical completion are separate things. Choosing a requested mode moves nothing. **Aktivoi** gives only a generic result and coarse symptoms.
* **Vapaa (free play)** and **Haaste (challenge)** use the illustrated plan only. Click equipment to change it. Click the **linjakaappi** (control cabinet with the VSS emblem) to open the linjakortti.
* **Linjakortti**: a full-screen document with all lines at once (Linja A, B, C...). Left: a technical floor plan with symbols, IDs, line connections and a legend. Right: the configuration matrix (rows per line and object, columns Valmiustila, Ohituskäyttö, Sulkukäyttö, Suodatuskäyttö, a dash where the mode has no requirement). It shows requirements only: never live state, correctness or progress. Selecting a row highlights the symbol and the other way round. A column button highlights one mode column and never changes the requested mode. Close with the button or Escape. The card cannot operate equipment, and the simulation keeps running unless you paused it.
* **Instruments** (side area): analogue dials for temperature and differential pressure, with scale, needle, reading, unit and a trend marker. They follow the simulated shelter continuously, independent of Aktivoi. See `docs/SIMULATION.md`.
* **Sähkökatko (blackout)**: the mains fail and the shelter goes dark. Everything physical is hidden, including doors, valves, panels, labels and the cabinet. Only objects reached by light can be seen and operated: emergency lights, the generator-backed lights and your **flashlight** (**Taskulamppu**; key `F` to toggle, or the button). Move the beam with the pointer or finger. **Ohjaa nuolilla** (key `L`) lets you aim with the arrow keys or WASD, so keyboard and touch work too. Equipment appears gradually at the edge of light. **Vähemmän pimeää** shows only faint room outlines, never equipment or states. Every blackout challenge stays solvable.
* **Suojat**: three bundled shelters (kerrostalon kellarisuoja, koulun suoja, kallioon louhittu suoja) or your own. Each has its own local save, and a historical "completed" mark that is separate from the current configuration.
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

* A mode column lists required states per object. An object without a requirement is *unconstrained* and may be in any state. One object has one state, so an object shared by several lines must satisfy every line at once.
* Success is evaluated internally against the live game state when you press Aktivoi: the target mode's requirements, optional cross-group conditions, milestones and, in the bundled shelters, measured conditions such as differential pressure. The result shown is generic.
* If you change something after activation so that the configuration no longer holds, the active indicator goes out immediately.
* **Yritä uudelleen** restarts with identical conditions. **Sekoita** shuffles the challenge order (seeded) among challenges that do not start solved.

## Doors and equipment

Distinct door types: paineovi (PO), kaasutiivis ovi (KO) and pelastautumisluukku (PL), each with its own illustration, symbol, ID, states and matrix row. Entrances use a PO and a KO in series with a vestibule where plausible (the physical response of the pair is independent per door). Other equipment families: ventilation unit, filter unit, shut-off valve and damper, electrical cabinet, auxiliary generator, water and drain valves, plus read-only instruments (gauge, indicator panel). The full set is on the **Laitekatalogi** (`?catalogue`, and **Katalogi** in the editor). The editor and the catalogue still use the illustrated, symbol and drawing renderers; the game uses the illustrated view only.

The bundled shelters use the four operating-mode names of the Ministry of the Interior publication 2026:1 (section 5.3, pp. 47 to 54) as names only. The label never defines what any equipment should do, and no official procedure is reproduced or invented. English forms are proposed translations. The source publication is not part of this repository.

## Drawing your own shelter

Open **Piirrä**. Start blank, or duplicate any bundled example from **Uusi** (the originals are never modified).

1. **Huone**: drag rectangles. Edges snap to the grid and to neighbouring rooms. Select to move or resize with the handles. Moving a room carries the objects inside it.
2. **Seinä / Aukko**: draw extra wall segments, click a wall to cut an opening. Doors snap to openings.
3. Pick props from the palette (grouped by family, with thumbnails) or from the **Katalogi**, and click to place them. Rotate by 90 degrees, mirror with **Peilaa**, duplicate, rename, edit the stable ID. The properties panel previews the symbol in both styles. Deleting an object that modes, challenges or instrument rules refer to lists those references and asks for confirmation. A placed gauge or panel gets an **observation rule editor**.
4. **Ryhmät** names groups and assigns objects. **Tilat** edits the matrix with dropdowns and an optional terminology label per mode. **Haasteet** edits start states, target, an optional milestone, an optional meter and an optional cross-group requirement.
5. **Tarkistus** lists errors and warnings (missing references, invalid states, contradictory or impossible conditions, already-solved starts). Problem objects also carry a red marker on the canvas.
6. **Pelaa** opens a playable copy with the same free-play and challenge controls. Returning to editing never changes the draft and keeps undo history.
7. Drafts autosave locally. **Tallenna nimellä** stores a named shelter under *Omat suojat*. **Vie** downloads versioned JSON, **Tuo** loads it. Invalid files are rejected with a message and your work stays untouched; imports go through a whitelisting parser that accepts data only.

## Data model

One JSON-serialisable `Layout` (src/engine/types.ts) holds rooms, walls, openings, decor, groups, controls, modes and challenges with stable IDs. The plain TypeScript engine (src/engine/engine.ts) has no dependency on React, rendering, storage or the clock: all functions take a layout and a run and return a new run, and time is injected through `tick(layout, run, dtMs)` with a fixed 50 ms step. Layouts are `schema: 10` (files `version: 10`; older versions still import, see `docs/MIGRATION.md`). Optional `lines` (each with a cabinet, ordered members and per-line tags), `lights` and `power` describe the technical gameplay; a challenge may set `blackoutAt`. Read-only instruments derive their state from `observe` rules. `src/engine/terminology.ts` holds the four section 5.3 names with their page references, `src/engine/physics.ts` holds the deterministic, illustrative pressure and temperature model (`sim` block of the layout) and `src/engine/lighting.ts` the visibility rules. Neither is a validated physical model. Challenge conditions use a tiny typed predicate vocabulary (`is`, `mode`, `and`, `or`, `not`, `visited`, `milestone`, `meter`, `count`, `same`, `env`); there is no `eval` and no scripting.

Known winning sequences for every bundled challenge live in `src/data/proofs.ts`. They are used by the unit tests only and are never shown to players.

## Deploying to GitHub Pages

The Vite production base is `/shelter-sim/` (vite.config.ts), assets are relative to it and there are no server routes or absolute-root links.

* `.github/workflows/pages.yml` runs typecheck, unit tests and the build on every push to `main`, then deploys `dist/` with the official Pages actions.
* One-time setup: repository **Settings, Pages, Source: GitHub Actions**.
* Check a production build locally with `npm run build && npm run preview` and open `http://localhost:4173/shelter-sim/`.

## v1.4

Opastus is an optional guided exercise (Valmiustila, Sulkukäyttö and back) on a copy of the apartment shelter (header tab "Opastus", also offered once on first visit). The Nimet selector controls how much of each object's name is drawn. Relief valves can be made manually closable in the editor. `npm run shots:v14` writes screenshots to `e2e/out/v14`; the committed set is `docs/screenshots/v1.4/`.

## v1.5

The editor draws adjacent rooms with a shared-wall preview, splits rooms with a partition, merges and splits logical rooms, and drags shared walls. Plans can be calibrated (Kalibroi) to show m² and m³ (Mitat). `npm run shots:v15` writes screenshots to `e2e/out/v15`; committed set `docs/screenshots/v1.5/`.

## v1.6

Rooms are separate air zones unless a wall is removed or a door, transfer grille or transfer damper joins them. The map layer (**Merkkiaine** since v1.7) shows connections and a harmless virtual marker that spreads between rooms, so closed and open passages can be compared. The marker shows mixing, not real ventilation. `npm run shots:v16` writes screenshots to `e2e/out/v16`; committed set `docs/screenshots/v1.6/`.

## v1.7

Every room has its own pressure and airflow. The map layer selector shows Pohjakuva, Ilmavirtaus (flow arrows), Paine-ero (Pa per room) and Merkkiaine (a harmless virtual marker). Selecting a room or a device shows its readings, and a requested mode lists what is still unmet. The editor sets leakage, permitted and temporary positions and measured challenge conditions. Figures are illustrative game values. Screenshots: `docs/screenshots/v1.7/`.

Saves from 1.6.1: completed challenges stay marked, but the active mode and a running challenge in the bundled shelters restart because the mode rules changed. See `docs/MIGRATION.md`.

## v1.8

Rooms hold people, whose CO2 follows the calculated airflow. Free play lets you set and move people, follow the shelter summary and history charts, and run the simulation at 1x, 5x, 30x or 60x. The map layers add air volumes (Tilajako), occupant density and CO2. The editor shows what every wall device connects. All figures are illustrative and state no health or shelter limits (`docs/SIMULATION.md`).

| CO2 layer | Airflow | History |
|---|---|---|
| ![CO2](docs/screenshots/v18-co2.png) | ![Airflow](docs/screenshots/v18-airflow.png) | ![History](docs/screenshots/v18-history.png) |

| People | Editor: air volumes | Editor: valve connection |
|---|---|---|
| ![People](docs/screenshots/v18-occupancy.png) | ![Volumes](docs/screenshots/v18-editor-volumes.png) | ![Valve](docs/screenshots/v18-editor-valve.png) |

<img src="docs/screenshots/v18-mobile.png" alt="Phone view" width="260"> <img src="docs/screenshots/v18-mobile-people.png" alt="People panel on a phone" width="260">

Screenshots: `npm run build && node e2e/shots18.mjs`.

`reference/` and `private/` are ignored by git on purpose.

## Screenshots

`docs/screenshots/v1.3/` (`npm run build && npm run shots:v13`): the three shelters in all three views, Finnish and English, desktop and 390 px, blackout, flashlight, partial generator lighting, the crank bar, an open information panel, a line card per shelter and the editor panels.

`docs/screenshots/v1.1/` (`npm run shots:v11` after `npm run build`): the three shelters in normal light and blackout, flashlight reveal, partial generator lighting, the VSS cabinet, a line card per shelter, paired PO/KO doors, a failed configuration with abnormal instruments, a successful configuration, phone and English. Older sets: `docs/screenshots/v1.0`, `v0.7` and v0.5.

## Limitations

Symbols and equipment are original drawings and are not checked against any drawing standard. The pressure and temperature behaviour is a deterministic game model with invented constants, not a validated physical model (see `docs/SIMULATION.md`). The English terminology is a proposed translation. No real procedures, facility configurations or performance values are modelled. Layout choice is not remembered across reloads (progress per shelter is). Instructor features, accounts, backend services and external-event visualisations are not part of this version.
