# Combustible battlefield structures

`m3-structures-v1` adds timber obstacles to the battlefield fire model. Each structure references one grounded solid and one adjacent timber fuel patch. Authors control the integrity duration in seconds at full flame. The solid supplies the position and dimensions used by collision, cover and rendering.

## Heat and collapse

An active tick first advances weather and combustion. The linked patch's current flame strength consumes that fraction of one tick's structural integrity. Heavy rain or exhausted fuel stops damage, and a damaged solid retains its lost integrity. A structure at zero integrity stays destroyed. The existing patch can continue to burn afterward until the fire system extinguishes it.

The engine applies all collapses from a tick together. It builds the replacement collision world, visibility geometry and true navigation map before swapping them into the session. A shape sweep, an arrow impact and a sight ray in that tick all use the remaining solids. Fire spread uses the new shielding from its next update. The renderer can retain surface marks where the obstacle stood. This first structural model treats the opened ground as an ordinary walkable terrain surface.

## Observed conditions and orders

The map gives each faction the initial solid footprints. Warriors update the remembered structure condition by seeing a face. To confirm a collapse, one conscious observer must see separated near-ground samples within the former footprint through ordinary sight. Smoke can continue to hide the opening. The map, route preview and CPU assume the last known solid still stands until a faction confirms the open ground. The browser presents the same dated state.

Once the faction learns the new layout, it replans unfinished moves and formations from current warrior positions, including orders that were blocked for lack of a route. The engine keeps destinations, command IDs and membership revisions. A fixed per-tick budget spreads the cost across large rosters. If an occupied bottleneck widens, the existing moves can still conflict along their shared approach. The planner rebuilds the traffic claims and temporarily retains the former opening as an area for coordinating those moves. Subsequent traversals use the widened geometry.

The playable Timber Gate drill puts a combustible gate between two low stone walls. The dry and wet variants share the same terrain, obstacle layout, formations and CPU. Damp fuel and sustained rain preserve the gate in the wet run. In the dry run its destruction offers a shorter approach while the original long routes remain available.
