# Changelog

## 1.8.0 (2026-12-23) Occupancy, CO2 and simulation speed (schema 10)

Includes the geometry corrections of 1.7.1, which was not released separately.

### Simulation
* People per room: initial numbers in the layout, changes and moves in free play, optional capacity, floor area and air volume per person.
* CO2 per room and duct from a mass balance on the calculated airflow. Outdoor level, initial level and output per person can be set. Filters and recirculation remove none.
* Pause, 1x, 5x, 30x and 60x with identical results for the same simulated time and a bounded amount of work per frame. Challenges and the guide stay at 1x.
* Bounded history of CO2, pressure, airflow and people, saved with the run.
* Saves move to v4 and layouts to schema 10. Older ones load. See `docs/MIGRATION.md`.
* The bundled shelters carry illustrative, editable occupancy.

### Interface
* Speed buttons and simulated time. The reached speed is shown when the device cannot keep up.
* Shelter summary (people against capacity, mean and highest CO2), a people panel and people controls on the room card.
* Map layers **Tilajako**, **Henkilötiheys** and **CO₂**. Selecting a wall device in Tilajako shows both spaces it joins.
* History panel with charts for CO2, pressure, airflow and people, for the shelter or one space.
* Editor: initial occupants, capacity, CO2 settings, a volume overlay, and the connection of a wall device while placing and selecting it, with advice for invalid placements.
* Fixed: a device mounted on a wall between two rooms could not be picked in the editor, the wall was selected instead.
* Fixed: opening the editor rewrote the stored draft without any edit.
* Fixed: the phase badge of a pressure-driven device could lag behind the pressure.

## 1.7.1 (2026-12-23) Geometry corrections

* Fixed: a device on an inside wall reported "seinän molemmin puolin on sama tila" although the wall separated two spaces. A free wall drawn across a room, or walls that close off part of it, now divide the room into separate air volumes. A room drawn inside another one, and rooms that overlap slightly, are told apart as well. At a wall joint two different rooms are reported as ambiguous instead of as an outside connection.
* The warning stays where it is true: a wall that ends inside the room, and the inside of a merged room.
* Devices keep their place and connection when their wall becomes a room edge. Corrected sides turn with the device and are dropped when it moves to another wall.
* Floor area, volume and shell leakage of nested rooms count each square metre and each wall once.
* Removed an outdated warning that inside wall devices have no effect. `deviceVolumes` in `src/engine/zones.ts` names the volume on each side of a wall device.
* The airflow legend says that arrows show calculated flow in the simulation.

## 1.7.0 (2026-12-23) Room air simulation and its views (schema 9)

### Simulation

* Every room has its own pressure, volume and airflow. Air moves through doors, openings, wall devices, ducts, drains and leakage, and is conserved between rooms. Stopping ventilation retains the pressure.
* The marker follows the calculated airflow.
* Bundled modes follow SM 2026:1, 5.3: VJ1 closed in Ohituskäyttö, several valid configurations in Valmiustila, hand drive accepted where the source accepts it, 50 Pa aim in Suodatuskäyttö. Modes can permit several positions.
* Saves move to v3, layouts to schema 9. See `docs/MIGRATION.md`.

### Interface
* Map layers **Pohjakuva**, **Ilmavirtaus**, **Paine-ero** and **Merkkiaine** replace the Ilman liike switch. Arrows show calculated flows, room shading and labels show pressure in Pa. Layouts without room readings show an explanation or one shelter-level value.
* Selecting a room shows area, ceiling height, volume, pressure and incoming and outgoing flow. The equipment panel separates selected setting, actual position, automatic behaviour, airflow and the reason it is not running.
* A requested mode shows equipment configuration, atmosphere and unmet requirements, for example "Paine-ero 32 / 50 Pa". The generic failure message is gone.
* The pressure dial reads Pa. Line cards mark required, permitted and temporary positions.
* Editor: leakage, permitted and temporary positions, coupled alternatives and measured challenge conditions.
* Fixed: whole numbers lost their trailing zero in plan measurements (50 printed as 5).
* Tests: unit tests for requirement texts, number formatting and flow ports, browser checks for the layers, readings, doors, pressure retention, valve isolation, editor settings and the three shelters.

## 1.6.1 (2026-12-23) Guided exercise, opening placement, mode check

* Opastus is now one continuous exercise on the apartment shelter: Valmiustila, Sulkukäyttö and back. It starts with "Avaa linjakaappi LK1.", takes the equipment from the mode requirements, accepts correct actions in any order, skips what is already right and gives less help on the way back. "Näytä seuraava laite" is optional. The exercise has no inspections, forced view changes, blackouts or test events. It runs on a private copy and is not resumed after a reload.
* **Aukko**: translucent preview that snaps to the nearest wall (same screen distance at every zoom), automatic direction, one-click placement, Escape cancels, move by dragging, resize from either end or by number, delete, undo and redo. Collisions with doors, other openings and wall equipment are refused. Free openings follow their room edges. **Poista väliseinä** is now **Poista seinä**.
* Testitapahtuma is now **Vastavirtaustesti** in the free-play **Tilanteet** menu, with countdown, affected equipment and recovery. It can be started again after recovery. The menu is hidden where no equipment reacts.
* Apartment modes now require WV1 closed (game assumption, see `docs/equipment-sources.md`). Saves and challenge progress from 1.6.0 are kept.
* Fixed: the equipment information panel closed as soon as the mouse left the object, so its Pin button could not be reached.
* Tests: opening snapping, mode rules, save compatibility and event timeline unit tests, and browser checks for the guided round trip and opening placement on desktop and phone width.

## 1.6.0 (2026-12-20) Separate air zones and visible exchange between rooms

* Air zones: a zone is a set of cells joined by fully removed walls (a merged room is one zone). Zones are linked through open doors, open transfer devices, wall vents, free openings and partly removed walls, plus an explicit exterior node. Intact walls and closed doors are impermeable.
* New equipment: **Siirtoilmasäleikkö** (`transfer`, fixed, always open) and **Siirtoilmapelti** (`transferdamper`, closed or open). They snap to a wall, show both room names in the inspector, and are bidirectional unless a direction is set (then the layer draws one arrow only in the allowed direction). They never enter the shelter pressure and temperature model and are excluded from the rules fingerprint, so old saves keep their progress.
* **Ilman liike** layer with a legend. It draws connection marks (connectivity), marker tint and numbers per room (mixing) and arrows for the calculated marker transfer. It does not draw pressure-driven airflow, because the game does not compute any.
* **Merkkiaine** (virtual marker): pulse in a chosen room, pause, reset, and a deterministic closed versus open comparison for any controllable device. Well-mixed rooms, conservative exchange `g (ci - cj)` with `g = 1 m/s x opening area`, substepped and bounded to 0..1. The tint scale is fixed and the number is shown in every room. It needs a calibrated plan and is session-only (never saved).
* Examples: the school has a controllable transfer damper between Pukuhuone A and B; the rock hall has two transfer devices between its power, ventilation and facilities rooms (several zones).
* Tests: 20 zone tests (sealed A/B, alternate path, exterior boundary, conservation, nonnegativity, unequal volumes, one-way, deterministic replay, separation from the pressure model) and three browser checks. Screenshots: `docs/screenshots/v1.6/`.

## 1.5.0 (2026-12-20) Spatial editor and physical dimensions (schema 8)

* Rooms stay rectangular cells. Neighbouring cells share a derived wall. **Poista väliseinä** removes it (both rooms stay). **Yhdistä huoneet** also groups the cells into one logical room (`spaces`) with a combined name, area and volume; **Erota huoneet** restores the wall. Undo restores either step.
* Drawing a room next to another shows a live "Shared wall" preview with its length and flags overlaps. The new **Väliseinä** tool splits a room with a partition that runs right across it (click or drag, R switches direction), with a preview; wall-mounted objects, side corrections and removed walls follow the part they belong to.
* Dragging the middle handle of a shared wall resizes every cell on both sides in one undo step. A conflict preview names wall-mounted objects that would lose their wall; the existing detach dialog decides.
* Dimensions: `scale` (m per unit), default and per-room `height`, opening `h` and `sill`, installation height `mountH`. Finnish decimal comma input, m² and m³ labels, a **Mitat** toggle, a scale bar only for calibrated plans, and a **Kalibroi** tool (two points and a real length). Bundled maps carry documented game dimensions: 0.02 m per unit, 2.5 m high (hall 4 m).
* Dimensions are informational in this release. The pressure and temperature model does not read them.
* Tests: plan engine (acceptance fixture of two 4 x 3 m rooms, L-shape, T-junction, unequal heights, obstructed deletion, door relocation, JSON round trip) and four browser checks. Screenshots: `docs/screenshots/v1.5/`.

## 1.4.0 (2026-12-19) Guided mode and equipment clarity (schema 7)

* Opastus: an optional eight-stage guided mode (explore, equipment, line cabinet, line card, operating states, instruments, blackout, try it yourself). It runs on a private copy of the apartment shelter with the real object IDs, never touches your saves, and is replayable (Tietoja, "Nollaa opastus"). The scenario is declarative data in `src/engine/guide.ts` (stable step and target IDs, typed predicates, hints, checkpoints); there is no eval and no click-coordinate script. A first-visit invitation offers "Aloita opastus" or "Ohita"; the choice is remembered.
* Nimet selector: Ei nimiä, Tunnukset, Lyhyet nimet, Täydet nimet. Labels are placed without overlaps and with leader lines. The guide shows full names and the previous preference returns when it ends.
* Dictionary: FI/EN short and full names and a one-line description per equipment kind (`src/engine/names.ts`). Clearer kind names: Huoneovi, Huoltoluukku, Pieni puhallin, Seinäpelti (ilma-aukko), Mittari (analoginen).
* Manual closure for relief valves (`closable` on `relief` and `reliefclosure`, states `auto` and `closed`, presets "closable"). The inspector keeps the manual setting, the automatic position and the effective passage apart. Fixed variants are unchanged. Layout schema is 7; schema 6 files load unchanged.
* New storage keys: `names`, `guide:progress`, `guide:invite`.

## 1.3.0 (2026-12-17) Equipment and flow corrections (schema 6)

* Wall-mounted devices (ylipaineventtiili, takaiskuventtiili, ylipaine- ja sulkupelti, new Seinäpelti) work without any duct: they act on the wall they sit in, between the two spaces it separates. Ducted use stays available (`conn: 'duct'`).
* Blower drive: one blower, one state at a time. Electric speeds (1, 2 or 3 steps), hand crank (`manual`, `crank`) that needs no power. Power loss never starts cranking, and a restored session never resumes cranking. Buttons read "Aloita veivaus" / "Lopeta veivaus".
* Graduated damper (3 or 5 steps) with visible blade angle and a non-linear game curve.
* Equipment dictionary (FI/EN) behind a hover detail panel on every control; the air shut-off is now "Sulkupelti".
* Sink, water closet, dry toilet and floor drain. Water, drainage and air are separate: air leakage exists only for an explicitly ineffective trap with a continuous drain route to the sewer boundary. The old "water or sewer pipe leaks air" rule is removed. The old `toilet` kind stays as "Käymälä (vanha malli)"; its type is not guessed.
* The three bundled shelters are rebuilt from a coordinate table: As Oy Koivurinne (`kerrostalo`), Kuusimäen koulu (`koulu`) and Kalliohalli (`halli`). Each door owns one wall opening cut from the symbol width. A test checks the rendered wall intervals against the door table and the room graph (every room reachable, entrance alcoves isolated when the KO door is shut). Layout IDs are unchanged. Saves made on the old drawings are dropped for the bundled layouts and reported; saves of your own layouts are untouched.
* Equipment information is an HTML panel with a pin button, a visible info button for touch, Escape to close, and it respects blackout visibility.
* While a blower is cranked a bar under the mode controls shows "Veivaus käynnissä · ID" with "Lopeta veivaus".
* Interface text: the sample-data disclaimers, the "Ei mittakaavassa" note, the standards footnote and the "Vain lukema" labels are gone in FI and EN. The Tietoja button links to `docs/equipment-sources.md`.
* Solver: `satisfiable` reduces the search domain per control and gives the same verdict as full enumeration on the bundled modes (tested). Budget unchanged.
* Tests: 278 unit tests, 30 browser checks. Every bundled challenge (13) is replayed through ordinary actions and time, a near miss is rejected, and one challenge per shelter is played on screen. Screenshots: `docs/screenshots/v1.3/`.
* Editor: ordinary doors, the water container and toilets no longer raise the "on no line" warning. Drive panel fields are stacked.

## 1.2.0 (2026-12-17)

* Connection-based editor and simulation (schema 5). Drawn ducts, water pipes and sewers decide what each object does: reachability, flow, filtering and pressure come from the network, not from role lists. Ports, junctions (T-branches), crossings that never connect, medium checks.
* Drawing tools: drag from a port or click with waypoints, live orthogonal preview, snapping, Esc/Backspace/Enter, edge handles, branching from an existing run, inline insertion; touch bar. Views Kuva, Tunnukset, Piirustus, also in play.
* Run status per object (power, switch, effective operation, short reason), no-effect notice, relief/closure devices with game properties and a synthetic test event. No real-world ratings.
* Walls: live door/hatch ghost with snapping, R rotates, Shift+R reverses, M mirrors, owned openings, "Poista väliseinä" removes shared walls in one undoable action, orphan dialog.
* Independent objects (no mandatory groups, "Ei ryhmää"); one cabinet opens one line, suggestions and conflict handling, cabinet-scoped line card with an index of all lines.
* Inert decorations removed from the palette and bundled shelters; the three shelters are rebuilt as connected networks (basement simple, school branching, rock shelter with four cabinets and a shared electrical cabinet). Older layouts keep legacy semantics; see `docs/MIGRATION.md`.
* 224 unit tests, 18 browser checks.

## 1.1.0 (2026-12-17)

* Darkness hides all physical equipment, labels and indicators; only objects lit by normal, emergency, generator or flashlight light can be seen, hovered, focused and operated. Flashlight for pointer, keyboard (F, L, arrows) and touch.
* Removed live correctness cues: Täyttyy/Ei täyty, completion percentages, per-object failure lists, live matrix state, the meter bar and the locator. Activation reports generic outcomes.
* Operating-mode controls moved to the top of the game area. Kuva is the only game view. Tietoja removed.
* VSS control cabinet; full-screen linjakortti with a technical plan and a reference matrix for all lines (lettered A, B, C...).
* Separate PO and KO entrance doors in series, with independent responses.
* Analogue pressure and temperature dials driven by a deterministic illustrative model (`docs/SIMULATION.md`). Schema 4 (`docs/MIGRATION.md`).
* Fix: renaming or deleting an object now updates line links and simulation roles.
* 168 unit tests, 15 browser checks.

## 1.0.0 (2026-12-17)

* Browser checks rewritten (28 checks), screenshot set `docs/screenshots/v1.0`, README, migration notes and roadmap updated.

## 0.9 (2026-12-17)

* Multiple lines per shelter with shared objects; three rebuilt bundled shelters (basement, school, rock hall).
* Blackout: darkness layer, cursor flashlight, emergency and backup lights, generator-based partial power, Haaste timed outage, reduced-darkness preference.
* Editor: Linjat tab (lines, members, tags, cabinet, lights, generator), blackout seconds on challenges, rename and delete keep references consistent.

## 0.8 (2026-12-17)

* Simplified header and navigation, Tietoja dialog.
* Clickable linjakaappi objects with numbered schematics and configuration matrices.
* Distinct door types, water and drain valves, escape hatch with illustrations and line symbols.
* Ministry operating-mode names (SM 2026:1 section 5.3).

## 0.7.1

* Review fixes: draft recovery, v0.5 named shelters, touch targets, duplicate seeding, name limits, win state, import round trip.

## 0.7 and earlier

See git history.
