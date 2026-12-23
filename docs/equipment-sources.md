# Equipment sources and modelling limits

This page lists where the equipment names and descriptions come from, what is checked, what is a game assumption and what is open. The game is a puzzle model. No number below is a manufacturer specification.

## How the pages were used

The Temet product pages and the Ministry of the Interior publication were used for names and for a plain description of each device. I could not open the Temet pages while writing this version. The facts in the table are taken from the summary supplied with the assignment, which states that the pages were checked on 17 December 2026. I did not verify them independently.

## References

| Item | URL | Fact taken from it | Scope |
|---|---|---|---|
| Ventilation unit IVL-1 | https://www.temet.com/tuotteet/ilmanvaihtolaite-ivl-1 | Name and purpose of a shelter ventilation unit with hand drive | This model only |
| Overpressure valve YV-1 | https://www.temet.com/tuotteet/ylipaineventtiili-yv-1 | Name and purpose: relieves overpressure | This model only |
| Pressure valve ESV | https://www.temet.com/tuotteet/paineventiili-esv | Name and purpose of the pressure valve | This model only |
| Special filter ES-1 | https://www.temet.com/ratkaisut-ja-palvelut/es-1-erityissuodatin | Name and purpose of the special filter | This model only |
| Pressure and gas tight door SO-1 | https://www.temet.com/tuotteet/paine-ja-kaasutiivis-ovi-so-1 | Name and purpose of the door | This model only |
| Sisäministeriön julkaisu 2026:1, kohta 5.3 | https://julkaisut.valtioneuvosto.fi/items/4be6cbf4-a526-48b4-85e6-b0d8fb9bf1bf | Term used for the device group | Terminology, and the comparison below. The game is not an instruction |

## Game parameters

All values are in `src/engine`. The air model's sizes are listed in `SIMULATION.md`.

| Parameter | Value | Code |
|---|---|---|
| Hand crank output | 0.35 | `SPEED_FACTOR.crank` in `drive.ts` |
| Electric speeds low, mid, high | 0.4, 0.7, 1.0 | `SPEED_FACTOR` in `drive.ts` |
| Damper passage at 0, 22, 45, 67, 90 degrees | 0, 0.15, 0.5, 0.82, 1 | `DAMPER_FACTOR` in `drive.ts` |
| Air passage of one ineffective trap with a continuous open drain | 20 cm2 | `AREA.drain` in `atmosphere.ts` |

The damper curve is not proportional to the angle. Speeds and damper values are game indices without a unit. They are not Temet figures.

## Plumbing rules in the game

- A sink and a water closet each have a water port and a drain port.
- A floor drain has a drain port only.
- A dry toilet has no ports.
- The older "Käymälä (vanha malli)" is kept as it was so that saved layouts keep working.
- A trap is `intact`, `ineffective` or `unknown`. Air passes only when the trap is ineffective and a continuous open drain route reaches the sewer outlet.
- An open water valve alone never creates an air leak.

## Mode requirements in the bundled shelters

The mode rules are puzzle rules. Since v1.7 they follow SM 2026:1, section 5.3 where the game has the equipment. They are defined once in `src/data/modes.ts`. A rule is **required** (one position), **permitted** (any listed position), **temporary** (tolerated only while the mode is active) or absent (unconstrained).

### Comparison with SM 2026:1, section 5.3 (read 23 December 2026)

Source: SM_2026_1.pdf, pages 47 to 54, from the publication page listed above.

| Mode | Source | Game rule since v1.7 |
|---|---|---|
| Valmiustila 5.3.1 | Doors, hatches and overpressure valves may be kept open. The unit is run regularly in bypass. The pressure valve is closed while the unit is not in use. | Openings and PE2 free. IK1 running with VA1 open, or IK1 stopped with VA1 closed. Water, drain and generator unconstrained. |
| Ohituskäyttö 5.3.2 | Outer door and hatches closed. Electric or hand drive at full power. Pressure valve fully open, overpressure valves open. Water valve open when needed. Drain valve closed and opened when needed. Special filter not in use. | IK1 high or crank. VV1 free. VJ1 closed, and may be opened while the mode is active. |
| Sulkukäyttö 5.3.3 | Doors, hatches and valves closed, unit not in use. | The same. No pressure is demanded; retained pressure stays. |
| Suodatuskäyttö 5.3.4 | Doors closed. Electric or hand drive. Pressure valve sets the flow. Overpressure valves open. Aim at least 50 Pa. Water and drain closed. Special filter in use. | IK1 high or crank, PE2 half or open. Challenges ask for 50 Pa. |

Both differences recorded in v1.6.1 (drain valve in Ohituskäyttö, Valmiustila positions) are resolved.

### Game assumptions in these rules

- VA1 stands for the pressure valve, PE2 for the exhaust that an overpressure valve would control, PE1 for the bypass damper around the special filter.
- PE1 open and the filter idle in Valmiustila, because the unit is run in bypass.
- WV1 counts as an opening to the outside: closed in the three protected modes, free in Valmiustila.
- With the game's own fan curve the hand crank gives about 10 Pa in Suodatuskäyttö, so the 50 Pa challenges need electric or backup power. This says nothing about real hand drives.

## Open points

- Real opening pressures, closing times and filter capacity are not modelled.
- Real hand crank rates and real damper curves are not modelled.
- The wall damper (Seinäpelti) is a game device and has no manufacturer source.
- The English terms are proposed translations.
