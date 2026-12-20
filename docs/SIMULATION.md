# Simulation notes (illustrative, not validated)

This model exists to make the game respond physically and consistently. It is **not** a validated physical model, makes no performance claim, and does not reproduce any official procedure. All constants below are invented game values. Mode names are used as names only (see README).

## Structure

* `src/engine/physics.ts`: pure functions, no React, no clock. State is `env = {p, T}` on the run.
* Time advances in fixed 50 ms steps inside `tick`. The same inputs give the same results, independent of how time is chunked (unit-tested).
* Separate concerns: positions (object states), power (mains, outage, generator, selector), ventilation (fans, supply path, relief), enclosure (door pairs, hatch, water and drain valves, shell), environment (`p`, `T`), readings (dials) and mode evaluation (`activate`, internal). Instruments never read mode requirements.

## Model

* `p`: relative differential pressure, 0 = equalised, clamped to -0.3..1.25 (the dial shows -30..125, arbitrary relative units). It approaches an equilibrium exponentially with time constant 5 s.
* Equilibrium: `p_eq = clamp((Q_supply - Q_extract) / G * 0.25)`, with supply flow from running powered fans through the series path of dampers, valves and filter, and `G` the sum of leakage conductances: a small shell leak, relief paths (exhaust dampers), hatch, water and drain valves when open, and each entrance (a PO and a KO in series: the series conductance is dominated by the tighter door, so one open door of a pair changes little by design while both open changes a lot).
* Power: fans need power. `mains` selector needs no outage, `backup` needs the generator running, `off` gives none. Layouts without a selector use mains or generator.
* `T`: temperature in degrees C. Equilibrium = ground-coupled base (12) + a little equipment heat (generator running, fan flow) minus a pull towards outdoor air (3) that grows with air exchange. It relaxes with time constant 45 s (thermal inertia). All values are invented.
* Recovery after a fault follows the same exponentials.

## What is verified and what is not

Verified by automated tests: determinism, chunk independence, rise and decay, power loss, save and restore of `env`, door-pair independence, matrix and instrument separation. **Not verified:** any correspondence to real shelters, fans, filters or leakage. Do not use for design or training.

## Conditions

Challenges may use `{t:'env', k, op, v}`. The bundled shelters require, for example, enough relative overpressure for filtered operation. The thresholds were set from the model's own equilibria so that the intended configuration passes and the sealed or faulty ones do not.

## v1.6: air zones and the marker

Graph: zones are connected components of cells over fully removed walls; links are open doors, transfer devices, wall vents, free openings and partly removed walls; `out` is the exterior (concentration 0). Volumes come from the calibrated plan (area x height); without calibration the marker is disabled and only connections are shown.

Marker: relative concentration `c` per zone, 0..1. A pulse sets the chosen zone to 1. Each link exchanges `F = g (ci - cj)` (m3/s of marker), `g = MIX_VEL x width x height x passage`, `MIX_VEL = 1 m/s` (an invented game value). A one-way device uses `g max(0, c_from)`. Explicit Euler with substeps so that `dt sum(g)/V <= 0.4`. Invariants (tested): `0 <= c <= 1`; total `sum(c V)` is constant without exterior links and falls by exactly the exterior flux with them; sealed rooms stay at 0; equal level `M / sum(V)` at equilibrium; deterministic replay.

Default opening heights: 2.0 m, transfer devices and wall vents 0.3 m, or the opening's `h`. Door and device states: open passes fully, closed passes nothing (no leakage is modelled for the marker).

Limits: no pressure-driven or buoyant flow between rooms, no leakage through closed doors, no ducted exchange, relief valves do not carry marker. The shelter-level pressure and temperature model does not read the marker or the transfer devices.

## v1.5: dimensions

Scale, heights, areas and volumes are plan metadata. The bundled values (0.02 m per unit, 2.5 m, hall 4 m) are game dimensions chosen to give plausible room sizes, not surveyed data. The shelter-level pressure and temperature model does not read them in this release.

## v1.4: manual closure

A closable relief valve has a manual setting (auto or closed), an automatic position (what the threshold and delay would do) and an effective passage (zero when closed). Closed removes the valve from the shelter-level relief sinks and its residual leakage. The numbers are game values.

## v1.2: network model

In graph mode (`net` present) the pressure model's supply and extract flow come from `analyse` in `src/engine/network.ts`: a bounded traversal from sources (intake, drivers) through open equipment and junctions to sinks (terminals, outlets). Parallel branches split flow, a closed or unpowered object blocks, a filter in state `inline` filters (0.85) and `idle` blocks, dampers pass 0, 0.5 or 1. Drivers are direction-agnostic. Values are illustrative game responses, not engineering calculations.
