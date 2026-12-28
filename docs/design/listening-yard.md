# Listening Yard

A single scout starts north of a known storehouse. A three-person patrol walks east along the far wall. In the quiet layout the scout can hear footsteps while the wall hides the patrol. The rain layout uses the same roster, route and seed, with rain masking the steps at the starting position. A closer listener can detect them from cover.

## Footstep reports

The engine accumulates accepted horizontal movement for each conscious infantry warrior in `l05-footsteps-v1`. A footstep burst uses the same movement that changed the world pose. A stopped or blocked warrior accumulates no distance. A fixed-tick hearing calculation uses the source and listener poses, distance, covered path and weather. The coefficients are provisional gameplay parameters.

A burst starts after one metre of accumulated displacement. The base range is 18 m. Side and rear alignment scale that range by 0.92 and 0.84, and an intersecting screen or ridge scales it by 0.72. Rain and wind lower the range further. Nearby moving allies and opposing warriors can both generate anonymous reports. The listener's own steps are excluded. Each listener and source pair is limited to one report per 30 ticks, and each faction retains at most 16 reports for up to 150 ticks.

Each faction receives short-lived reports with an eight-sector compass bearing and the friendly listener's position when the sound was heard. Reports expire in battle time and remain fixed before expiry. The bearing indicator stays close to the listener. It depicts direction only. New sightings use the normal visual contact system, so hearing never resolves a unit identity or target.

The visible report list and markers use `FactionObservation.heardSounds`. The sound mixer still consumes its existing events. Camera position and playback settings have no effect on acoustic detection.

## Drill controls

Start the clock in **Quiet** and let the patrol pass behind the storehouse. Try **Rain** at the same position, or move `reed-listener` to X 0, Z 2 before the patrol passes. The west end of the storehouse is open for a scouting move. The native footstep report control hides or shows the bearing markers while the simulation keeps running.

## Reference-footstep estimate

Listening Yard offers **Sight** and **Reference footsteps** as two modalities of the same optional coverage overlay. Choose **Warrior** for the selected owned infantry warrior or **Group** to combine the coverage of conscious infantry members. One overlay can be active at a time. Violet outlines indicate grid points where the selected listeners could hear a reference footstep. The amber directional reports continue to reflect actual simulation detections and have their own visibility control.

The estimate snapshots current owned poses, arena, observed obstacles, public terrain and weather. It samples a hypothetical step at ground points using the same profile as the simulation. Two-metre world spacing coarsens only when needed to limit the grid to 1,024 points. It works while the clock is paused and labels the observation tick used.

Later L05 work includes other sound classes, richer propagation and masking, and CPU investigation.
