# Migration notes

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
