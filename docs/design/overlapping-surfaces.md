# Walkable structures and overlapping surfaces

Raised Deck is the first bounded L10 drill. A six-metre-square deck has a three-metre standing height above flat ground. A single twelve-step stair joins its south edge. Two independently ordered infantry can stand at X 0, Z 0 on separate surfaces.

## Contract and routes

`l10-overlap-v1` publishes the deck and stair geometry to both factions. Scenario assignments identify each warrior's initial support. Observations identify support for the viewing faction's warriors. Enemy contact positions remain the positions and timestamps admitted by the ordinary sight and memory policy. Ground has the reserved ID `ground`. A Move identifies its horizontal destination and a resting surface. The same point can therefore be a valid destination at two heights. A stair connection is a transit support rather than a destination.

The first layout permits one deck, one straight stair and singleton infantry groups. The session keeps their movement on an explicit support route. Support height comes from the current route segment. Ground orders use ground clearance around the stair solids and deck route segments stay inside the platform footprint. A stair has a single active user, with deterministic waiting. Halting on it retains physical occupancy. Resuming or reversing begins at the warrior's current location. Separation considers both vertical body intervals and swept horizontal distance.

The deck slab and stair treads drive the visible structure and the static sight geometry. Open space under the deck remains traversable. Direct sight through the slab is blocked and lateral sight around it remains possible. The prototype uses a continuous stair support profile above its collision treads.

The first drill supports Move and Hold. Multi-member formations, combat, CPU planning, arbitrary surface graphs, interior rooms and dynamic structural damage remain in L10. Projectile intersection with the slab can be verified independently of live archery.
