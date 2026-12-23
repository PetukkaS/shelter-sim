# Simulation notes (illustrative, not validated)

This model makes the game respond physically and consistently. It is **not** a validated model of any shelter, makes no performance claim and is not for design or training. The equations are standard textbook forms. Every size and rating below is a **game assumption**, not a manufacturer or official value.

## Structure

* `src/engine/atmosphere.ts`: the air model. One pressure per room and per connected run of duct, in Pa relative to the outside air (`run.air.p`).
* `src/engine/physics.ts`: the instrument values `run.env = {p, T}` on top of it. `p` is the pressure of the largest room in dial units (1 unit = 100 Pa), clamped to -0.3..1.25. `run.air` is not clamped.
* `src/engine/zones.ts`: rooms, passages between them and the marker.
* `src/engine/network.ts`: which duct parts are connected, powered and open.
* Time advances in fixed 50 ms steps inside `tick`. Results do not depend on how time is chunked.
* Mode rules never touch the air. Positions change, flows follow, pressure follows from the flows.

## Equations and units

| Quantity | Form | Units |
|---|---|---|
| Storage in a node | `(V / P0) dp/dt = sum of flows in` (isothermal) | V m3, P0 = 101325 Pa, flow m3/s |
| Opening | `Q = Cd sqrt(2/rho) A dp / (dp^2 + dp0^2)^(1/4)`, Cd 0.61, rho 1.2 kg/m3, dp0 0.1 Pa | A m2, dp Pa |
| Parts in series | `1/A^2 = 1/A1^2 + 1/A2^2 + ...` | m2 |
| Fan | `Q = max(0, s Qmax - (Qmax / Pmax) rise)` | s relative speed, rise Pa |

The opening law is linear below about dp0, so it is well behaved at zero flow. Integration is implicit Euler with a damped Newton solve. Each flow increases with its own pressure difference, so every step has one solution, and flows leave one node exactly as they enter the next.

## Rooms and connections

* Volume = floor area x height from the plan. Without a scale or height the defaults are 0.02 m per unit and 2.5 m. Layouts older than the duct network (`sim` role lists only) are one 250 m3 zone.
* Exchange runs through doors, openings, partly removed walls, transfer devices, wall dampers, overpressure valves, connected ducts, ineffective traps with an open drain route, and leakage. Intact walls pass nothing. Each object makes one connection.
* A closed door or hatch leaks a little. An open one passes its full area.
* `leakage` on the layout sets shell leakage in cm2 per m2 of exterior wall (default 0.01).
* A blower delivers only when it runs, has power or is cranked, and has both an intake side and an outlet side. A blower between two indoor terminals recirculates: it moves air and creates none. A stopped blower blocks its duct.

## Game assumptions

| Value | Size |
|---|---|
| Blower at full speed | 200 l/s free, 250 Pa at no flow; exhaust blower 0.6 of that |
| Passage areas | terminal 500 cm2, valve 400, filter 200, wall device 400, ineffective trap 20 |
| Closed leakage | PO 0.5 cm2, KO 0.2, hatches 0.3, ordinary door 200 |
| Volume of one duct run | 0.05 m3 |
| Counterflow test | +100 Pa for 12 s at outlets and wall devices open to the outside |

Relief devices open proportionally within 0.5 Pa above their threshold, act on the difference across their own wall and pass air one way. The counterflow test pushes air inwards, so an unprotected open path **raises** the room pressure until the test ends.

## Pressure retention

Stopping ventilation changes no pressure by itself. With exhaust, intake and doors closed, the pressure falls only through leakage: minutes in the bundled shelters, for ever with zero leakage and tight doors. Opening a passage equalises rooms towards the volume-weighted mean.

## Temperature

Illustrative only: a ground-coupled 12 degrees C plus equipment heat, pulled towards 3 degrees C outdoor air as air exchange grows, time constant 45 s. It does not affect pressure.

## Marker

A relative concentration 0..1 per room and duct run. It is carried by the calculated flows (upwind) and mixes through open passages at `g = 1 m/s x area` (invented). The step is implicit, so it stays within 0..1 and its inventory changes only by what crosses the exterior. Outside air holds none. The special filter does not remove marker. The air model never reads the marker.

## Carbon dioxide (v1.8)

`src/engine/co2.ts`. Every room and duct run holds a well-mixed volume fraction `x` (`run.co2`, m3 per m3; readings use ppm). One step `dt` solves, for all nodes together:

`M1 x1 - M0 x0 = dt (sum(Qin x_from) - x1 sum(Qout) + N G)`, with `M = V (1 + p / P0)`

`Q` are the flows the air model calculated for the same step: doors, openings, valves, ducts, fans and leakage. Air from outside brings the outdoor fraction. `N` is the number of people in the room, `G` the CO2 one person gives off. The step is implicit (upwind), so it is stable at any size, keeps every amount that passes between rooms, and leaves uniform air uniform while pressure changes.

| Parameter | Default | Layout field | Source |
|---|---|---|---|
| CO2 from one person | 0.0052 l/s | `co2.perPerson` (l/s) | Published adult reference value [1]: sedentary adult at 1.2 met, 0.31 l/min, also associated with ASHRAE 62.1 and ASTM D6245 [2] |
| Outdoor air | 425 ppm | `co2.outdoor` | Illustrative default. NOAA reports a 2025 global mean of 425.62 ppm [3] |
| Indoor air at the start | outdoor level | `co2.initial` | assumption |

Assumptions:

* Rooms are perfectly mixed. CO2 has no weight or temperature effect.
* All people are equal, sedentary adults. The real generation rate varies with age, sex, body mass and activity: children at rest give off less, and physical work can multiply the figure several times. About 0.003 to 0.006 l/s is usual for quiet people [1][4]. Set `co2.perPerson` for another group.
* Breathing takes about as much oxygen as it gives off CO2, so it does not change the air volume or pressure. Oxygen is not modelled.
* **Open doors and passages are simplified.** An open two-way passage also exchanges equal amounts both ways, `max(0, 1 m/s x area - |Q|)`, the same invented rate as the marker. Real exchange through a doorway depends on temperature difference, traffic, door size and turbulence, none of which is modelled. One-way devices, ducts and closed doors carry only their net flow, with no diffusion.
* Particulate filters and recirculation pass CO2 on unchanged. There is no CO2 absorber. Modes and activation never touch it. The marker is separate.
* No limit, health threshold or safe stay is stated or implied. A result such as 6000 ppm is a model value only.

A layout without a drawn network is one shared volume. A layout without any air simulation has no CO2.

Sources (the reference values above were checked against the original publications by the project owner): [1] [NIST-hosted paper on CO2 generation rates](https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=920870). [2] [ASHRAE 62.1-2016 addendum d](https://www.ashrae.org/File%20Library/Technical%20Resources/Standards%20and%20Guidelines/Standards%20Addenda/62.1-2016/62_1_2016_d_20180302.pdf). [3] [NOAA Annual Greenhouse Gas Index](https://gml.noaa.gov/aggi/aggi.html). [4] Persily and de Jonge 2017, Indoor Air, [doi:10.1111/ina.12383](https://doi.org/10.1111/ina.12383).

## Simulation speed (v1.8)

Pause, 1x, 5x, 30x and 60x (`src/engine/clock.ts`). Speed sets how many 50 ms steps run per real second and never changes the step, so equal simulated time gives bit-identical results at every speed. Each screen update computes for at most about 16 ms per 50 ms; what does not fit is dropped, and the simulation then runs slower than chosen. Challenges and the guide run at pause or 1x, because their meters and power cuts are meant to be met in real time. The clock stands still while nothing changes.

## Environmental history (v1.8)

`run.history` holds CO2 (ppm), pressure (Pa), incoming air (l/s) and people per room, and the outdoor air entering the shelter. Samples start at 1 s intervals of simulated time. When the record is full (240 samples, down to 60 in shelters with many rooms), every other sample is dropped and the interval doubles, so it always covers the whole run. It is saved with the run and restarts with it. `historySeries` returns one chart line.

## Occupancy (v1.8)

A whole number of people per air volume (`run.occupants`), from `Room.occupants` at the start. It affects CO2 only: no heat, moisture or movement. `Layout.capacity` is shown and compared, never enforced.

The bundled shelters carry illustrative free-play numbers: apartment 24 of 48, school 40 of 80, rock shelter 160 of 250. The "capacity" figures are fictional and are not rated capacities.

## Reading the views (v1.8)

Density shading uses a fixed scale from 0 to 2 persons/m2 and CO2 shading a fixed scale from the outdoor level to 5000 ppm. Both saturate above the top. The scales are for comparison and mark no limit.

## Limits

No buoyancy, wind, temperature-driven flow, momentum or CFD. Rooms are perfectly mixed. Filters do not clog.

## What is tested

`src/engine/atmosphere.test.ts`: isolation, equalisation, conservation, unequal volumes, retention, leakage, manual closure, disconnected parts, power loss, cranking, recirculation, marker transport, long random runs and replay. Agreement with any real shelter is **not** tested.

## Conditions

Challenges may use `{t:'env', k, op, v}` in dial units. Filtered operation in the bundled shelters needs at least 0.5 (50 Pa), the aim stated in SM 2026:1, 5.3.4.

## v1.5: dimensions

Scale, heights, areas and volumes are plan metadata. The bundled values (0.02 m per unit, 2.5 m, hall 4 m) are game dimensions chosen to give plausible room sizes, not surveyed data. Since v1.7 the air model uses them.

## v1.4: manual closure

A closable relief valve has a manual setting (auto or closed), an automatic position (what the threshold and delay would do) and an effective passage (zero when closed). Closed removes the passage and its residual leakage. The numbers are game values.

## v1.2: network model

In graph mode (`net` present) `analyse` in `src/engine/network.ts` traverses the ducts from sources through open equipment and junctions to sinks. It decides what is connected and why a blower does not run. Since v1.7 the flows themselves come from the air model.
