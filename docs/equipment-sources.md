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

All values are in `src/engine`. I compared them with the code on 17 December 2026.

| Parameter | Value | Code |
|---|---|---|
| Hand crank output | 0.35 | `SPEED_FACTOR.crank` in `drive.ts` |
| Electric speeds low, mid, high | 0.4, 0.7, 1.0 | `SPEED_FACTOR` in `drive.ts` |
| Damper passage at 0, 22, 45, 67, 90 degrees | 0, 0.15, 0.5, 0.82, 1 | `DAMPER_FACTOR` in `drive.ts` |
| Air leak through one ineffective trap with a continuous open drain | 0.06 | `DRAIN_AIR_G` in `airpaths.ts` |

The damper curve is not proportional to the angle. These are game indices and have no physical unit. They are not Temet figures.

## Plumbing rules in the game

- A sink and a water closet each have a water port and a drain port.
- A floor drain has a drain port only.
- A dry toilet has no ports.
- The older "Käymälä (vanha malli)" is kept as it was so that saved layouts keep working.
- A trap is `intact`, `ineffective` or `unknown`. Air passes only when the trap is ineffective and a continuous open drain route reaches the sewer outlet.
- An open water valve alone never creates an air leak.

## Mode requirements in the bundled shelters

The required positions in every mode are puzzle rules. In the apartment shelter all four modes require the wall damper WV1 to be closed (since 1.6.1): it is the only opening to outside air that the other mode requirements did not account for. This is a game assumption and is not taken from SM 2026:1.

### Comparison with SM 2026:1, section 5.3 (read 23 December 2026)

Source: SM_2026_1.pdf, pages 47 to 54, from the publication page listed above. The mode rules stay game rules; this list records where they agree and differ.

- Sulkukäyttö (5.3.3): doors, hatches and valves closed, ventilation stopped, water and drain shut-off valves closed. All three bundled shelters agree. The text also closes overpressure valves; no bundled shelter has one. It describes no air intake or exhaust, so the game asks for no pressurisation in this mode.
- Suodatuskäyttö (5.3.4, table 2): ventilation running, special filter in use, water and drain valves closed. The bundled rules agree.
- Ohituskäyttö (5.3.2, table 1): the drain shut-off valve is kept closed and opened when needed. **The bundled rules differ: they require VJ1 open.**
- Valmiustila (5.3.1): doors, hatches and overpressure valves may be kept open where possible, and the pressure valve is kept closed while the ventilation unit is not in use. **The bundled rules differ: they require doors closed and run the fan on low with VA1 open.**

The two differences are open. Changing them would change the puzzles and the rules fingerprint.

## Open points

- Real opening pressures, closing times and filter capacity are not modelled.
- Real hand crank rates and real damper curves are not modelled.
- The wall damper (Seinäpelti) is a game device and has no manufacturer source.
- The English terms are proposed translations.
