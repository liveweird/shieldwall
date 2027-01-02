# Directional perception and tactical intelligence

S17 introduces the `m3-perception-v1` ruleset and `line-of-sight` contact policy. Each conscious warrior has an eye position and a directional view. The camera, selection, zoom and rendering engine are observers of the faction's published information. Moving the camera cannot create new intelligence.

## Visual model

The initial human profile is a provisional gameplay calibration. Later terrain, illumination, precipitation, smoke and species profiles will supply additional visibility constraints through the same simulation boundary.

| Parameter | S17 value |
| --- | --- |
| Horizontal sight range | 80 m |
| Horizontal field of view | 180° centered on current facing |
| Eye height above authoritative position | 1.62 m |
| Standing target samples | 1.62 m head and 1.18 m torso |
| Fallen target sample | 0.24 m above authoritative position |

A contact passes the inclusive horizontal range and facing test and has at least one unobstructed ray from the observer's eye to a target sample. Incapacitated warriors contribute no sight. Conscious routers continue observing. An obstacle uses its actual three-dimensional cuboid bounds and height. A high rock or wall can hide a character entirely, while a low wall may reveal the head or torso. Tangential intersection before the endpoint blocks a ray. Visible obstacle surfaces can receive observed impacts.

Warriors and shields retain their physical combat interception geometry. In this slice, static cover determines visual obstruction. Human silhouettes and shields can be considered as additional visual occluders in later calibration.

The `VisibilityGeometry` interface accepts simulation-space endpoints and evaluates blocking. It is independent of route expansion and camera collision. S18 composes actual heightfield surfaces and ground-relative vegetation volumes into this input. Exact pose-based ray caching uses the current geometry identity and retains facing tests for each frame. Weather, light and changing smoke will extend the same model. See the [terrain design](terrain.md).

## Simulation phases and memory

The initial battle creates a sight frame at tick zero. An advancing tick executes orders, equipment and movement, then applies existing bleeding. It freezes an action frame for individual combat acquisition, release eligibility, local morale and witnessed combat events. Sight lost before a bow release cancels the preparation without consuming an arrow. A committed melee strike uses its committed aim geometry. Released arrows and physical interference remain authoritative independently of visibility.

After fresh damage, morale, equipment and acquisition have resolved, the session freezes a publication frame. Both action and publication sightings can update faction memory. A sighting lost between these phases retains the earlier observed snapshot and the actual tick of observation. Incapacitated participants cannot acquire new attacks. CPU planning uses the published faction observation on its usual cadence.

A faction receives the union of its friendly sightings, along with exact information for its own warriors and groups under the current command model. The personal sight frame is separate from this union. A scout can reveal a target to the player and CPU commander while a bowman behind a wall remains unable to aim at that target.

An enemy contact's `visible` state contains only observed pose, facing, equipment and visible activity. Condition, ammunition, private orders, target assignments and unseen movement remain beyond the observation boundary. When contact is lost, its last observed position and activity fields remain fixed with `visibility: last-seen` and the original `observedTick`. Memory remains available until scenario restart; the entity bound limits storage. Reacquisition updates the record at the new sighting tick.

Personal enemy visibility also gates threat-driven morale and escape choices. An ongoing escape can follow a previously selected route based on the last known threat, while a router who has no sighting uses a provisional direction based on its own facing. Allied casualty and panic shocks require individual sight of the affected companion. Personal injury has immediate consequences. Own command roster and leadership coordination remain available under the current command model.

## Observation of arrows and combat events

Projectile motion, physical impact and injuries run in the authoritative world. Faction projection captures events on the tick of their occurrence with the action frame's witnesses. Combat history can retain observed facts after the source goes out of sight. A later sighting cannot reveal a previously hidden event.

Melee feedback is retained when both actor identities are owned or currently visible and its reported contact point is visible. Ranged effects require a visible event position. Shooter and target identifiers are supplied only for entities owned or identified at the event tick. Unknown body-region information and shot allegiance are omitted. Mechanical termination outside the battlefield or arrow-lifetime expiry is private.

Sensed arrows carry faction-local aliases, position, velocity, current observation tick and first observation tick. A released tick is included only for witnessed releases. Active projectiles have stable aliases through temporarily hidden flight. Events receive separately scoped aliases. Hidden activity does not allocate observation identifiers, consume the visible event budget, or evict observed history. Each faction retains up to 64 melee and 128 ranged events and publishes up to 512 currently visible active arrows. Aliases are collected once the projectile is no longer live and no retained event refers to it.

The public skirmish result remains the explicit match-level outcome. Battle termination freezes the world and the last observed intelligence at its resolution tick.

## CPU, camera and user feedback

The CPU uses visible faction contacts for tactical decisions and estimates sight of its own warriors from known positions, orientation and obstacles. Last-seen intelligence can order a reconnaissance move to a recent remembered location. A scout group can search terrain with ordinary movement orders when contact is absent. Reserve, condition, withdrawal and rally decisions continue using the same utility system.

The tactical renderer creates enemy figures only for current visible contacts. Losing visibility disposes the complete figure and its equipment, animation, shadow and picking membership. A dated, non-pickable last-seen marker remains at the remembered position. Flanking, camera height, panning, rotating, close inspection and pause affect the player's perspective only. The contact list distinguishes live and last-seen entries with the observed tick. The map geometry is currently known to both commanders.

Opt-in tactical sound plays published melee impacts and ranged releases and impacts using their event-time positions. Camera influence is limited to stereo placement and attenuation. The minimap will use the same faction projection and event-time knowledge. A future acoustic contact collection can carry an opaque contact identifier, observation tick, estimated position or bearing, confidence and uncertainty. Acoustic hints can exist without a known entity ID and without exact visual pose or equipment.

## Estimated sight overlay

The first L05 overlay estimates where a selected warrior or group could see a standing person. It samples a ground grid using the same human eye, facing and target-height rules as personal sight. Group mode combines each conscious roster member's sight in their own facing, including members routing away from the group.

The estimate uses known terrain and obstructions, ambient light and observed smoke, flame and visible vehicles. An unconfirmed breach or hidden plume can change true sight before it changes the faction's information. Enemy contacts are independent of the estimate. The overlay displays the observation tick used for each completed result and can run while battle time is paused. It defaults to Off and uses the existing faction observation without sending commands or creating a new Worker message.

The grid is anchored to world coordinates. It starts at two-metre spacing and coarsens when needed to stay at or below 1,024 samples. The renderer publishes a completed snapshot and refreshes it during battle play. [Verification and scale results](../development/l05-estimated-sight-checkpoint.md)

## Terrain and acoustics

For L05, evaluate sound using the simulated source and receiver, receiver orientation, distance, weather and masking. Ridges, individual trees, buildings and fences can affect sound differently from sight. Use matched open and obstructed paths for the same source class to calibrate attenuation. Where detection survives an occlusion, publish the estimated bearing or contact uncertainty through the faction observation. The camera, playback mix and overlays consume that observation. [Tactical ground and cover](terrain.md#tactical-ground-and-cover).

The opt-in Listening Yard clash trial uses resolved shield blocks, deflections and weapon parries as acoustic sources. Nearby uninvolved warriors can hear them using the same distance, facing, weather and obstruction inputs as footsteps, with three-dimensional range to the contact and a separate report cooldown. The faction gets a class, a coarse bearing and a listener snapshot. Hidden combat supplies neither a new visual contact nor a source position for playback. [Listening Yard melee clashes](../development/l05-heard-clashes-checkpoint.md).
