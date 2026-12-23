# Migration notes

## v1.7 to v1.8 (schema 10, saves v4)

* New optional fields: `Room.occupants` (whole number, 0 to 5000) and `Layout.capacity` (whole number from 1), `Layout.co2` (`outdoor` and `initial` in ppm, `perPerson` in l/s). Schema 9 files load unchanged with nobody inside and come out as `schema: 10`; `version` above 10 is rejected. The fields are outside the rules fingerprint, so progress is kept.
* Saves move to v4, which stores the people and CO2 of every room. A v3 save keeps its positions, pressures and progress and takes the occupancy and initial CO2 of the layout. If the occupancy or CO2 settings of a layout are edited, its stored run takes the new numbers and starts from the initial CO2.
* Bundled shelters now start with illustrative occupancy. A v1.7 save of one of them keeps positions, pressures, time, move count and progress, and gets the example people. CO2 starts to rise as soon as the game runs. **Tyhjennä** in the people panel removes them. Challenges use the same fixed numbers, and their rules are unchanged.
* Shelters made by users have no occupancy until it is set in the editor or in free play. Their saved copy is not rewritten. A shelter saved before v1.8 with a wall across a room plays as one volume until it is opened in the editor and saved again (Suojat menu, copy to edit).
* An editor draft with such a wall is divided when the editor opens. The editor says so, **Kumoa** restores the original, a download link offers it as a file and a copy is kept in browser storage under `shelter-sim:v1:draft-before-divide`. The stored draft is not overwritten until something is edited.
* v1.7.1 divides a room that free walls or an inner room separate into closed parts. This happens when the layout is opened or changed in the editor, never on import or in play.

## v1.5 to v1.6 (still schema 8)

* New control kinds `transfer` and `transferdamper`. A file that uses them is read by v1.6 only; older versions reject the unknown kind. No schema number change: the fields of schema 8 are unchanged.
* Transfer devices are excluded from the rules fingerprint and from the shelter-level pressure model. The bundled school gained TD1 and the hall gained TS1 and TD2; saves of those shelters are kept.
* The marker lives in the run in memory only and is stripped when a save is written.

## Schema 7 to 8 (v1.5)

* New optional fields: `Layout.scale` (metres per world unit, above 0), `Layout.height`, `Layout.spaces` (`{id, name, cells[]}`), `Room.height`, `Opening.h`, `Opening.sill`, `Control.mountH`. Schema 7 files load unchanged and come out as `schema: 8`; `version` above 8 is rejected.
* A layout without `scale` is uncalibrated: no metric values are shown. Bundled maps gained `scale: 0.02` and `height: 2.5` (hall 4). Their rules fingerprint is unchanged, so saves are kept.
* A space is valid only while its cells stay joined by removed walls; otherwise validation warns and the editor drops or reduces it.

## Schema 6 to 7 (v1.4)

* New optional `closable: true` on `relief` and `reliefclosure` controls. A closable control has exactly the states `auto` (Automaattinen) and `closed` (Suljettu). Validation rejects `closable` on other kinds. Schema 6 files load unchanged and come out as `schema: 7`; files with `version` above 7 are rejected.
* Closed means no passage and no relief, so a closable valve that is closed removes itself from the pressure sinks. A fixed relief valve beside it is not affected.
* Saves: unchanged. New browser keys `names` (Nimet preference) and `guide:progress` / `guide:invite` (guide state). The guide never writes a layout save.

## v1.1 to v1.2 (schema 5)

Files with `schema` 1 to 5 import; the app writes schema 5. Nothing is converted silently.

| Addition | Detail |
| --- | --- |
| `net` | `{edges, junctions}`. Its presence switches the layout to graph mode: the drawn network decides reachability and the `sim` role lists (`fans`, `extract`, `supply`, `exhaust`) are ignored. `sim.entrances`, `sim.seals`, `sim.electrical` and `power` still apply |
| edge | `{id, medium: air\|water\|sewer, a, b, bends}`; ends are `{c, p}` (object port), `{j}` (junction) or `{x, y}` (dangling, no effect) |
| control `anchor` | `{ref, edge, at, side}` for wall-mounted objects; kept in step with wall changes |
| `params`, `reverseAt` | optional device parameters and the synthetic event time |
| walls | `cuts` for removed shared walls; openings owned by their door (`op-<id>`) |
| groups | optional; objects may have none |

Layouts without `net` keep the old role-list semantics exactly, so saved v1.1 layouts and progress behave as before. The editor offers no automatic conversion; `enableNetwork` in `netOps.ts` starts an empty network for a legacy layout (explicit, never silent). Bundled shelters were rebuilt, so their rules differ and the fingerprint check drops old progress for them. Legacy fixtures are kept in `src/data/legacy` for tests.

Approximations: series drivers each count; flow values are illustrative, not calculated; flow direction is unknown unless defined by the object; the reverse-flow event is synthetic.

## v1.0 to v1.1 (schema 4)

Schema 4 is additive. Files with `schema` 1 to 4 and envelope `version` 1 to 4 import; the app writes schema 4, version 4. Nothing is dropped silently: unknown fields are still discarded by the whitelisting parser, as before.

| Addition | Detail |
| --- | --- |
| `sim` | optional `{fans, extract, supply, exhaust, entrances (series door groups), seals, electrical}`: which objects take part in the illustrative pressure and temperature model. Layouts without `sim` show no instruments |
| line `links` | optional list of `[from, to]` object pairs drawn on the technical plan |
| predicate `env` | `{t:'env', k:'p'\|'T', op, v}`: measured pressure or temperature, for challenge conditions |
| run `env` | `{p, T}` simulated state, saved with the run and sanitised on load (falls back to the equilibrium of the stored configuration) |
| save `done` | list of challenge ids completed at some time; display only |

Bundled shelters keep their ids. Their lines are now lettered (A, B, C...) with tags A1, A2..., each object appears on one line, and the apartment's entrance has a PO and a KO. Saves made against v1.0 differ in rules, so the fingerprint check drops them and the shelter starts fresh. Custom layouts import unchanged (with their old `L1` style ids and tags). The editor can rename lines; there is no automatic renumbering. Renaming or deleting an object now also updates line links and `sim` roles.


## v0.7 to v1.0 (schema 3)

Schema 3 is additive. Files with `schema` 1, 2 or 3 and envelope `version` 1 to 3 import; the app always writes schema 3, version 3. Format id `suojasim-layout`, the repository name, URL and save keys (`shelter-sim:v1:`) are unchanged.

| Addition | Detail |
| --- | --- |
| control kinds | `pdoor` (Paineovi), `gdoor` (Kaasutiivis ovi), `pesc` (escape hatch), `wvalve`, `svalve`, `linjakaappi` (inert cabinet, single state, opens its card) |
| `lines` | optional list of `{id, name, cabinet, members:[{c, tag}], pos?}`. Schematic edges follow member order; matrix cells are derived from the modes' `requires`. Tags are unique per line and an object has the same tag on every line it belongs to |
| `lights` | optional `{id, x, y, r, backup?}` emergency lights |
| `power` | optional `{generator}`: the control whose state `run` gives partial backup power |
| challenge `blackoutAt` | optional seconds after start at which the mains fail once |
| run `outage` | optional flag, restored on load |

Layouts without `lines` keep working: the legacy whole-shelter line card is shown. Old layouts are never rewritten on load.

Bundled shelters: `kerrostalo`, `koulu` and `halli` keep their IDs but were rebuilt around lines, the four ministry mode names, door types and blackout. Saves made against the old versions have different object IDs or rules, so the fingerprint check drops them and the shelter starts fresh. The pre-1.0 school and hall survive as test fixtures only (`src/data/legacy/`).

The mode name "Yö" and the lamp and furniture puzzles are gone from the bundled content. Custom layouts that use them still play.

## Layout files (`suojasim-layout`)

The format id stays `suojasim-layout` so existing files keep importing. Downloads are named `*.suoja.json`.

| | v1 (v0.5, v0.6) | v2 (v0.7) |
| --- | --- | --- |
| `version` in the envelope | 1 | 2 |
| `layout.schema` | 1 | 2 |
| control kinds | 14 original kinds | adds `pdoor phatch fanunit filter valve damper gauge panel elcab generator watertank toilet` |
| decor kinds | original set | adds `duct pipe cabletray fuelcan` |
| control fields | | adds optional `flip`, `note`, and for `gauge`/`panel` an `observe` block |
| mode fields | | adds optional `term` (one of the four section 5.3 names) |

Importing a v1 file needs no action: every field it uses is still valid, and the layout comes out as `schema: 2`. Files with `version` above 2 are rejected. Unknown fields are dropped by the whitelisting parser, as before.

## Saves

Run saves are stored per layout under `shelter-sim:v1:save:<layoutId>`. The key namespace did not change.

* v0.5 saves have no `v` field. They load, object states that still exist are kept, and the victory flag, active mode, milestones and meter are cleared.
* v0.6 and later saves carry `v: 2` and fingerprints. A save is kept in full only when the layout's gameplay rules (object IDs, start states, observation rules, mode requirements) still match. Cosmetic edits (names, positions, artwork, rooms) never invalidate progress.
* v0.7 includes observation rules in the fingerprint, so editing a rule restarts only the affected challenge. Instrument states are always re-derived on load, never trusted from the file.
* The drawing view is stored separately as `shelter-sim:v1:view`, so switching views cannot touch progress.

## The bundled apartment

`kerrostalo` kept its ID but was rebuilt in v0.7 around the new equipment. Saves made against the old lamp-and-divider version have different object IDs, so their states are dropped on load and the apartment starts fresh. The school and the hall are unchanged.

## Schema 5 to 6 (v1.3)

* Wall-device kinds (relief, backflow, reliefclosure) gain `conn`. Migration sets `'duct'` when a duct touches them or they have no wall anchor, else `'wall'`. Nothing is rewired.
* New optional fields: `sides`, `flow`, `drive`, `steps`, `trap`. All are optional; old layouts load unchanged.
* New kinds: `wallvent`, `sink`, `wc`, `drytoilet`, `floordrain`. The legacy `toilet` is kept and labelled as legacy; it is not converted because dry toilet and water closet cannot be told apart.
* Behaviour change: water and sewer connections no longer add illustrative air leakage by themselves. Saves whose rules fingerprint changes are reported as having dropped progress.
* Bundled shelters were redrawn in v1.3 (same IDs). Their rules fingerprint changed, so a stored run on the old drawing is dropped and reported in the load result. Your own layouts and their saves are not touched.

## Schema 8 to 9 (v1.7)

* New optional fields: `leakage` on the layout; `permits`, `temporary` and `condition` on a mode. Older files import unchanged and keep their meaning: a mode with only `requires` still demands exactly those positions. Files with `version` above 9 are rejected.
* A mode condition may only test positions. Measured conditions belong to challenges.
* The rules fingerprint includes the new fields only when present, so user-made shelters keep their fingerprint.
* Behaviour change: pressure now comes from room volumes, openings and equipment. A challenge you made with a pressure threshold was tuned to the old model and may need a new value. Stopped ventilation retains pressure, and the counterflow test raises pressure where it used to lower it.

## Saves v2 to v3 (v1.7)

* A run stores the pressure of every room (`air`). A v2 value came from another model, so the air restarts from the steady state of the saved positions.
* Where the rules are unchanged, positions, active mode, history and completed challenges are kept. A running challenge whose goal reads the instruments restarts.
* The bundled modes changed, so runs saved in the bundled shelters by v1.6.1 are checked against new rules. Free play keeps equipment positions and the requested mode but drops the active mode. A running challenge restarts from its starting positions. Completed challenges stay marked.
* Saves written by v1.7.0 cannot be resumed by an older release.
