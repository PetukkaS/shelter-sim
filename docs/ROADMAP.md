# Suoja | Release plan v0.8–v1.0

> Supersedes the earlier "stop after v0.7" roadmap. v0.5 to v0.7 are complete (see CHANGELOG.md).

17 December 2026 · PetukkaS/shelter-sim · Claude Online

This supersedes the earlier instruction to stop at v0.7. Keep Suoja,
Finnish first, English available, desktop and touch, fixed overhead
illustrated SVG, hover exploration, keyboard equivalents and no avatars
or instructor tools. Preserve the existing React/TypeScript engine, Vite
and GitHub Pages path /shelter-sim/. Implement working slices in
sequence, each with a separate commit. No rewrite.

## Status (2026-12-23)

| Milestone | State |
| --- | --- |
| v0.7.1 Codex P0 fixes | done |
| v0.8 one complete technical shelter | done |
| v0.9 lines, editor, blackout | done |
| v1.0 | released from PR #1 |
| v1.1 gameplay realism: darkness, line card document, instruments, simulation | implemented, see CHANGELOG |
| v1.2 to v1.6 ducts, equipment, guided exercise, editor, air zones | released, see CHANGELOG |
| v1.7 room air simulation, map layers, readings, editor settings | released (2026-12-23) |
| v1.8 occupancy, CO2, simulation speed, history, connection readouts (includes 1.7.1 geometry corrections) | released (2026-12-23) |

Open items: semantic zoom (Codex visual note), editor panel files are large, real-device touch and performance testing, and the release decision itself. Not planned here: temperature and humidity, individuals, events such as fire or flooding, instructor tools.

## Release objective

A visitor opens a recognisable basement shelter, selects a line cabinet
in the scene, follows numbered objects between its drawing and matrix,
operates equipment, observes the response and completes a mode
transition. A second run can introduce a blackout. A player can draw a
custom shelter and play the same mechanics.

## Before editing

Inspect current main, instructions, migration notes, CI and pending
changes. Baseline observed on main is package 0.7.0. If the owner
supplies the latest review, reproduce open defects and record addressed,
already fixed or outstanding with evidence. The review and three new
PDFs were unavailable when this plan was written. Do not treat their
contents as known. Use any supplied sources as references with page
citations. Keep attachments outside public assets. Never imply tests
passed without running them.

## v0.8 | One complete technical shelter

1. Simplify the header. Keep Suoja, Vapaa, Haaste, Suojat, Piirrä and
language controls. Replace Vapaa peli with Vapaa across visible Finnish
navigation. Remove Kuvitteellinen esimerkki and Väestönsuojasimulaattori
and translated equivalents from the top row. Put a concise model-scope
note in Tietoja. Keep the existing repository name, URL and save keys.

2. Build the first bundled example as a compact apartment basement. One
main entrance, storage cages, modest service area, optional escape
hatch. Storage partitions are scenery. Remove desk lights, cupboards,
furniture and day/night puzzles from bundled objectives, defaults and
screenshots. Keep old imports working via legacy rendering. Preserve
intentional technical cabinets.

3. Extend the existing catalogue. Distinguish Paineovi and Kaasutiivis
ovi through labels, different silhouettes, stroke details and legend
symbols even at low zoom. Give an escape hatch its own symbol. Add
distinct supply-water and sewer valve identities. Reuse fan, filter,
damper, generator, panel and instrument artwork. Differentiate
controllable objects from read-only observations. Draw state changes
directly on the object. App symbols are not claimed to be official
drafting symbols.

4. Add a dedicated Linjakaappi map object. Clicking, tapping or pressing
Enter opens its assigned linjakortti. Preserve camera and selection when
closing. A compact Linjat index provides a keyboard and mobile fallback.
Open as a docked split panel on desktop and a resizable bottom sheet on
phones. Never let the panel hide the selected item without a way to
refocus it.

5. The card is a numbered schematic AND a component-by-mode matrix,
never an ordered checklist. Include title, line ID, target column,
current observations and unconstrained cells. Use stable printed tags in
the scene, drawing and matrix. Selecting a row, symbol or object focuses
the others. Provide a small locator inset to distinguish physical
location from schematic relationships. Hover is read-only. Switching
cards or reference columns must never apply states, change the target or
reset progress.

6. Reuse src/engine/terminology.ts. Show Valmiustila separately as
readiness, alongside the three operating phases Ohituskäyttö,
Sulkukäyttö and Suodatuskäyttö. Source SM 2026:1, §5.3, pp. 47–54. Keep
readiness, requested target, selected column, observed state and active
game state distinct. Use fictional layouts and clearly identified
illustrative game configurations. General terminology is not a universal
equipment table. Do not infer facility-specific procedures or certify
real protection.

7. Make Vapaa and Haaste work on the apartment layout. Offer targets,
allow arbitrary valid interaction order, check the whole shelter on
Aktivoi and give a short explanation of unmet game conditions by line.
Invalidate success when required conditions break. No arbitrary calm
meter, hidden lamp dependencies or automatic solution button.

Exit: a fresh visitor can find a cabinet, locate a numbered object,
change its state and complete a challenge without opening the editor.
Verify in all three views and both languages.

## v0.9 | Multiple lines, editor and blackout

### Lines and examples

Extend the schema with line ID, bilingual name, cabinet reference,
ordered display tags, member IDs and schematic positions. Keep schematic
edges separate from real geometry. Existing groups can seed lines but
membership must allow shared objects. Keep a single state per object and
derive matrix cells from canonical mode rules. Never copy mutable state
per card. Validate duplicate tags, dangling references and contradictory
requirements. Handle rename, copy, deletion and undo safely. Keep old
v1/v2 files importable and preserve compatible saves. Do not silently
overwrite invalid layouts.

- Apartment: one simple technical line and an optional second card.

- School: two or three lines in separate areas, at least one shared
reference.

- Rock shelter: three to five cabinets. Suggested fictional content
groups are entrance areas, ventilation equipment, backup electricity and
water services. Use distinct spaces and legible numbers. Fit the full
plan initially. Avoid duplicating one room at larger scale.

All three examples must have equipment-based free play, the four named
columns and at least three tested transition challenges. Switching lines
should expose persistent progress across the whole shelter. Include at
least one multi-line challenge. Provide a known winning path and a
near-miss test per scenario. Do not force the player to follow that
path.

Editor: place and assign cabinets, add/remove line members, reorder
rows, edit tags and schematic positions, regenerate a sensible default
drawing, configure game states and lighting groups, test a copy, return
without losing undo, export, reimport and replay. Keep a legacy
free-only layout playable without cabinets.

### Sähkökatko

Power is a separate game condition, independent of shelter modes.
Support normal, outage and partial backup. Allow manual outage in Vapaa
and one deterministic timed interruption in Haaste. Place a brief
visible event notice and pause control. Generator availability changes
the designated subset of lights only. No generator startup procedure. No
switch should instantly solve a shelter mode.

Implement one SVG darkness layer above scenery but below controls and
cards. Mask with a soft radial cursor beam, small emergency-light pools
and an authored backup-light subset. Use scene coordinates and inverse
camera transform; keep beam radius readable across zoom. Set
pointer-events none. Update the beam via requestAnimationFrame and refs
rather than rerendering the scene. Freeze at the last valid point over
UI. On touch, drag to aim without toggling, tap deliberately to
interact. Keyboard focus illuminates the selected object. Include
reduced darkness and no flashing. Keep cards readable throughout.
Persist power and elapsed scenario time, not pointer motion.

Exit: trace a shared object from either cabinet, reload halfway through
an outage, restore partial lighting and complete the objective. Confirm
no map clicks leak through panels and the editor round-trips the custom
scenario.

## v1.0 | Release candidate and verification

- Retest storage during real-clock challenges, schema migration,
free-only imports, editor validation, panning and CI portability.
Resolve confirmed release blockers before tagging. Avoid unrelated
refactors.

- Run npm ci, npm run e2e:install, npm run typecheck, npm test, npm run
build and npm run e2e with required servers per README. Verify
production preview at /shelter-sim/. Extend screenshot scripts for all
examples, cards, door symbols and normal/outage/backup. Inspect desktop
and 390 px phone images. Verify keyboard and touch, FI/EN, three visual
layers and no clipped targets.

- Confirm all bundled layouts have technical objectives. Check for stale
Suojasim, Yö, Päivä, lamp puzzle and subtitle copy in active content and
README. Retain legacy fixtures where intentional.

- Update docs/ROADMAP.md, migration notes, README, example gallery,
dated changelog and release notes. Document supported game abstractions,
limitations and save recovery. Keep repository visibility and licence
unchanged.

- Report actual checks, screenshots, outstanding defects, commit IDs and
deployment status. Prepare v1.0.0 only after acceptance checks pass.
Never claim a live release based solely on a successful build.

## After 1.0 | Optional visual experiments

Use timestamped local scenario events or an imported replay file to
trigger a stylised external pulse. Render a transient ripple, brief door
outline and incident timeline marker with reduced-motion fallback. Keep
it illustrative, with no pressure, structural damage or propagation
forecasts. For a separate airflow experiment use a transparent tracer
overlay driven by an explicitly modelled signed flow. Show unknown when
direction is unavailable. An open vent and absent positive pressure
alone do not establish inward flow. Keep both experiments outside v1.0
and avoid unauthenticated remote control endpoints.


## After 1.1 | Next priorities

1. Real-device touch testing of the flashlight and the line card, and a flashlight performance budget measurement on low-end phones.
2. Editor: a dedicated simulation-roles panel (fans, supply path, entrances, seals), the `env` condition in the challenge editor, and a "renumber lines to letters" action for older custom layouts. Today these are edited through JSON import.
3. Review of the illustrative model constants with a domain expert before any claim of realism; keep the model labelled illustrative until then.
4. Semantic zoom, smaller editor panel files.

## Status after v1.6 (2026-12-20)

Delivered: v1.4 Opastus, Nimet and manual closure; v1.5 spatial editor and dimensions; v1.6 air zones, transfer devices and the marker. Deferred, not started: side elevations, sprinkler and district heating, humidity, occupancy, CO2, waste, incidents, instructor administration.

Next candidates: real-device touch testing of partition and wall dragging; a pressure-driven inter-room flow model only after review by a domain expert; using room volumes in the shelter-level model; a denser phone layout for the Air movement panel.
