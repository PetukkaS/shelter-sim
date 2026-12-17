# Changelog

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
