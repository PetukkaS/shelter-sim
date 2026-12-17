# Suoja | Release roadmap v0.6–v1.0

17 December 2026 · [PetukkaS/shelter-sim](https://github.com/PetukkaS/shelter-sim) · [GitHub Pages](https://petukkas.github.io/shelter-sim/)

## Claude Online assignment

Implement v0.6 and v0.7 in this session. Start with the actual checkout and the attached review. The reviewed baseline is 739e504, package version 0.5.0. Compare with current main and skip fixes already verified. Read repository instructions and preserve unrelated work. If the attachments are outside the checkout, read them directly. Do not assume a Windows path. If repository write access is unavailable, provide a patch against the supplied source and state the limitation. Do not invent test or deployment results.

Work in one branch with a separate working commit for each milestone. Keep this roadmap in docs/ROADMAP.md, merging any existing roadmap carefully. Keep the review and source PDF as working references outside the public bundle. Do not commit the PDF, private material or screenshots of private data. Do not change visibility, licence, remote or Pages settings. Run checks before proposing a PR. Push, merge, deploy or publish releases only when explicitly authorised. Stop after v0.7 with evidence and outstanding issues. Later milestones describe direction, not work for this session.

## Product decisions

- Public name **Suoja**. Finnish subtitle Väestönsuojasimulaattori. English subtitle Civil Protection Shelter Simulator. Keep repository, URL, storage keys and compatible file formats stable.
- Finnish-first serious game with English toggle. Open on a playable shelter. Preserve Vapaa peli, Haaste, Suojat and Piirrä. No instructor tools, training curriculum, compulsory tutorial, avatars, accounts or backend.
- Fixed overhead technical illustration. Free hover exploration and edge pan, cursor-centred zoom and Fit. No camera rotation or walking. Hover and focus inspect. Deliberate click, tap or keypress changes an object. Touch users must also be able to inspect without toggling.
- A linjakortti contains a component-by-mode reference matrix and a location map. Rows are objects, columns are configurations. It never imposes an action order. Keep the selected reference, requested target, observed object state and active game mode independent. Changing a reference cannot change simulated state.
- Preserve React, TypeScript, Vite, inline SVG, the independent engine and local JSON workflow. Use one layout definition for play, editing, symbols and the locator. Avoid a rewrite.
- The release should let a visitor recognise shelter equipment, change a configuration and see a meaningful response. Lamp puzzles were scaffolding. Keep legacy artwork and save compatibility without making lamps the main objective.

## v0.6 | Trustworthy saves, controls and branding

Use review-v0.5.md for reproduction cases. First reproduce the problems on the current checkout. Add failing tests where practical, then fix them.

1. Save the latest changed run on a bounded cadence even while the clock advances. Flush pending changes on layout switch, navigation, pagehide and when hidden. Preserve the correct layout ID. Never write playtest state into the user's real run. Show storage errors rather than claiming success.
2. Share field limits between editing, Save As, import, persistence and export. Verify round trips before replacing valid data. Preserve recoverable invalid data and offer a clear error or export path. Check 80/81-character names.
3. Reconcile saves against a version or fingerprint of gameplay definitions. Preserve compatible cosmetic edits. Clear or recompute incompatible victories, active modes, milestones, challenge order, references and meters. Test loading v0.5 fixtures.
4. Enforce free play for layouts with no challenges at every entry point. Correct stale selections on restore and shelter changes.
5. Reproduce the edge-pan failure. Stop motion on exit, blur, canvas leave or overlay entry. Avoid React updates on ticks with no visible change. Keep deterministic timing and manual-clock tests.
6. Replace optimistic solver success on search exhaustion with an explicit unknown result. Distinguish invalid from unverified in both languages.
7. Make Playwright project-local and install Chromium in CI. Gate Pages on typecheck, unit tests, production build and browser smoke checks. Keep deployment restricted to trusted main pushes or authorised manual runs.
8. Replace user-facing Suojasim in both languages, title, metadata, README and package description. Preserve internal compatibility identifiers where needed. Update package version and matching lock metadata.

**Exit check** — With real time running, change an object, reload after 1.3 seconds and recover the move and challenge. Repeat after changing shelters. Verify editor round trips, rejected invalid saves, old save migration, free-only controls and stopped panning. Run the entire browser suite twice. Commit v0.6 separately.

## v0.7 | A recognisable, playable shelter

Build the small apartment shelter first. Finish one visually convincing playable scene before extending its assets across the editor. Retain the other two maps and their playable challenges while they await conversion.

### Artwork and interactions

- Keep the warm technical-manual style. Ivory paper, charcoal contours, section hatching, muted teal, restrained amber selection. Use multiple line weights, fine fittings, readable tags, subtle contact shadows and distinct silhouettes. Avoid generic boxes, glowing outlines and dashboards. Keep the map dominant.
- Create reusable original SVG equipment families for protective doors, hatches, ventilation units, filters, valves, dampers, gauges, electrical cabinets, auxiliary power, water and sanitation. Distinguish interactable objects, read-only instruments and decoration. Do not make a gauge a toggle.
- Give each object a stable ID, translated name, illustration, symbol, supported states and optional observation. Show moving leaves, handles, selectors or other visual changes that remain legible without colour. At small scales simplify labels without losing hit targets.
- Ship one complete equipment-based mini-challenge using fictional component IDs and clearly named example configurations. Use at least three equipment families and an observable response. Allow several valid interaction orders. Replace the first lamp puzzle as the landing experience. Keep this playable before v0.8. Do not relabel an unrelated puzzle as an official operating mode.

### Three views, one state

| View | Presentation |
|---|---|
| Kuva | Detailed equipment illustration with labels on demand |
| Tunnukset | Default illustration plus compact drawing symbols and identifiers |
| Piirustus | High-contrast technical plan, line symbols, legend and simplified furnishings |

Use a consistent app-specific symbol legend. Label formal standards only with a verified source and usage rights. Switching views preserves camera, selection, progress and current states. Link every selected object to its matrix row and locator marker in both directions. Avoid overlap at narrow widths. Support keyboard focus, touch and reduced motion.

Expose the catalogue in the editor with thumbnails, placement, snapping, rotation, state variants, duplication with fresh IDs, deletion with reference checks and undo/redo. Verify JSON round trips. Prepare the mode model below without inventing operational data.

**Exit check** — Complete the new challenge in two orders, switch views mid-game, reload and continue. Place a new object, playtest a copy and reopen the saved layout. Inspect desktop and 390 px screenshots, improve clipping and contrast, and include before/after images. Commit v0.7 separately.

## v0.8 | Ministry terminology and game simulation

Source: [Ministry of the Interior, Väestönsuojan käyttöönotto ja käyttö, SM 2026:1](https://julkaisut.valtioneuvosto.fi/items/4be6cbf4-a526-48b4-85e6-b0d8fb9bf1bf), section 5.3, printed pp. 47–54. Use the attached SM_2026_1.pdf. English labels below are proposed translations.

| Finnish | English | Classification | Section |
|---|---|---|---|
| Valmiustila | Readiness state | Readiness | 5.3.1, p. 48 |
| Ohituskäyttö | Bypass operation | Operating phase | 5.3.2, p. 49 |
| Sulkukäyttö | Closed operation | Operating phase | 5.3.3, p. 51 |
| Suodatuskäyttö | Filtered operation | Operating phase | 5.3.4, p. 53 |

Replace day/night gameplay on the flagship map. Differentiate the three operating phases from readiness. Pressure is a measurement. The general guide does not establish a universal equipment matrix. Keep site-specific assumptions separate from sourced terminology. Record source, page, units and status for each model input. Never present unverified game values as facility instructions or proof of protection.

- In free play, inspect and manipulate objects and follow the response. In challenge mode request a transition, allow any valid path and use Aktivoi to evaluate it. Highlight remaining discrepancies on request. Invalidate an active state if its conditions cease to hold.
- Separate current constraints, optional historical milestones and measured conditions. Use milestones only when meaningful. Eliminate arbitrary calm meters from new scenarios. Show a short result and retry without a grading dashboard.
- Introduce deterministic time, pause, speed controls and trend history. Begin with a testable environmental quantity, such as temperature or CO₂. Test units, limiting cases, timestep sensitivity and reproducibility. Add humidity, airflow, differential pressure and power status only when their semantics and limitations are documented. Mark illustrative responses clearly. Do not imply numerical precision where a qualitative indication is all the model supports.

**Exit check** — Every shipped transition has at least one reproducible solution and a near-miss test. Reference browsing cannot activate a mode. The same initial state and inputs reproduce the same results. Source review and unresolved assumptions are visible.

## v0.9 | Three environments and a complete creator loop

Convert the remaining examples using shared assets and engine. Proposed fictional names are As Oy Koivurinne, Kuusimäen koulu and Kalliohalli. Differentiate a compact basement, a school and an underground sports hall through scale, room shapes, materials and gameplay. Do not extrapolate one equipment configuration across all buildings. Provide gallery thumbnails and independent saves.

Finish draw → configure → play → revise → export → import. Add room templates, layers, copy/paste, automatic identifiers, editable matrix, locator generation, conflict diagnostics, local JSON and printable SVG. Keep playtest changes isolated. Test a new two-room shelter from scratch, including undo, save, reload and successful challenge completion. Verify all examples after migrating old data.

## v1.0 | Release gate

- All critical and major review issues resolved with regression coverage. No known data-loss defects. All examples and authored-layout flows pass.
- Finnish and English UI complete. Inspect phone, tablet and desktop in all views. Check hover, keyboard, touch and readable instrument labels. Have a first-time visitor attempt the opening challenge without coaching.
- Review technical terminology and model claims with a competent practitioner before describing them as verified. Keep fictional examples and limitations visible.
- Run a clean install, typecheck, tests, build, browser checks and production preview under /shelter-sim/. Verify the deployed commit and asset loading after authorised deployment.
- Prepare README with screenshots, play link, editor example, architecture, model limitations, credits and migration notes. Prepare changelog, version and release notes. Tag and publish v1.0.0 only after owner authorisation.

## Handoff after each session

Give the exact commit IDs, changed functionality, checks run and failures, screenshots, local run instructions, unresolved assumptions and next actionable milestone. If blocked, identify the exact dependency and continue independent work. Never count unrun checks as passing.
