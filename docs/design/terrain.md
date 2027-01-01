# Battlefield terrain and ford traversal

S18 introduces `m3-terrain-v1`. It inherits archery, melee, leadership, morale, skirmish objectives and directional perception. The earlier arena rulesets keep their flat movement and replay identity.

## Authored geometry

A terrain scenario supplies a rectangular height lattice covering its arena. The document stores vertex elevations and material cells in row-major order with X as the fastest index. The lattice supports up to 64 by 64 cells with spacing of at least 0.5 m per axis. Each cell has one surface and can declare a local water elevation and a vegetation class. The fixed diagonal joins the minimum-X/minimum-Z and maximum-X/maximum-Z vertices. The same two planar triangles determine physics, navigation and visible ground.

A warrior's X/Z position is the horizontal ground coordinate and Y is the height of the ground or riverbed. Terrain-aware spawns must match the sampled elevation and fit their traversal footprint. Known obstacles can specify a base elevation. An obstacle base is at or below ground across its footprint and its top extends above that footprint. Projectile, melee, sight, lifted capsule sweeps and the renderer share each obstacle's dimensions and placement.

Water is the portion of a cell's declared horizontal surface above its bed. Local depth is surface elevation minus bed elevation, clamped to zero. The visible shoreline is clipped against the same bed triangles. The ford is a raised stretch of riverbed beneath the continuous water surface. The terrain solver treats water entry by arrows as a terrain impact. Infantry locomotion follows the bed, with depth-dependent speed and effort.

## Infantry traversal

The active infantry profile uses a 0.32 m footprint radius, a 0.65 rise/run gradient limit and a 0.65 m wading depth limit. A conservative square footprint sweeps continuously over the terrain triangle facets. Narrow deep sections and steep faces can block a route even when both endpoint centers are admissible. Equality at the limit is traversable within the documented numerical tolerance. The game uses one on-foot profile in this slice. Later animals can supply different limits and vehicle or boat locomotion will use its own support geometry.

| Surface | Flat dry speed factor | Effort factor |
| --- | --- | --- |
| Grass | 1.00 | 1.00 |
| Earth | 0.96 | 1.03 |
| Mud | 0.72 | 1.40 |
| Stone | 0.94 | 1.08 |

Scrub scales speed by 0.82 and effort by 1.20. Woodland uses 0.72 and 1.35. Water reduces speed by 0.65 per metre of depth and increases effort by 0.90 per metre of depth. Uphill and downhill coefficients affect speed and effort separately. The slope component uses the signed gradient along travel while the hard gradient limit applies to the actual facets under the footprint. The simulation computes the piecewise three-dimensional ground distance and the terrain-adjusted distance equivalent for stamina. Equipment, carried mass, condition and fatigue continue to affect movement through the existing readiness and stamina model.

These are provisional game coefficients. Modern pedestrian and shallow-water studies support asymmetric slope costs, slower movement with difficult footing and greater exertion while wading. They do not measure early medieval warriors carrying this equipment. [Campbell et al., trail travel rates](https://research.fs.usda.gov/treesearch/download/58950.pdf), [Wood et al., slope and off-trail hiking](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0295848), [Ivaniski-Mello et al., shallow-water walking review](https://pubmed.ncbi.nlm.nih.gov/34979836/).

## Planning and execution

Terrain scenarios use a bounded, deterministic eight-neighbour grid search with continuous start and destination connectors. A formation route prices each edge by the slowest translated member footprint. The cost reflects traversal time at a shared baseline pace, so a longer dry route can beat a short mud crossing. Smoothing preserves eligibility and cost. The plan uses physical obstacle bounds, the actual member offsets and public terrain. The route preview estimates these same costs from the observation. Dynamic crowd placement is resolved by the simulation after order execution.

Rigid movement, passage, reformation, guarded withdrawal, yielding and panic share the same traversal and elevation rules. An executed sweep is checked against terrain, lifted Rapier capsules and dynamic warrior separation. The step limiter takes the existing condition allowance and applies terrain travel cost once. Rigid translation and formation reformation select a common admissible movement fraction. Stamina drain uses terrain effort for the accepted sweep. A move whose destination footprint cannot occupy the terrain reports `impassable-terrain`. A disconnected or obstructed route can report `blocked / no-route` through the usual movement lifecycle.

Authored solid obstacles still define recognized traffic gates. Water and terrain do not manufacture fake walls in the simulation. The initial route lattice and existing crowd recovery cover the documented cases, while dense assemblies and opposing ford traffic are qualified during S18a.

## Mounted ford

The `l01-mounted-ford-v1` drill uses a single bed lattice for a western foot ford, a central mounted shelf and a deep eastern channel. At the channel center their depths are 0.33 m, 0.76 m and 1.24 m. The dry north-bank destination can be reached from the south straight across the shelf on a suitable horse or via the western ford on foot.

The mounted planner, route preview and committed horse sweeps use the horse's footprint and gradient limit. A healthy horse under a light rider has a provisional 0.90 m wading limit. Heavier loads and injuries lower that limit. If the limit drops midstream, the horse can retreat to the last position that fits the reduced limit with room to stop, then replan. Bed material, depth and slope still affect speed and effort through the existing terrain cost model. Earlier arena rulesets keep their original capabilities for replay compatibility.

For this drill, split mixed foot and mounted groups before issuing a move. The preview identifies the split requirement and a submitted mixed move blocks the group as a whole. Voluntary dismount requires infantry footing. A forced fall in deeper water incapacitates the rider if there is a clear adjacent landing path.

The matched headless runs sent the same rider to X 0, Z −10. Both reached the north bank by tick 1,200. The foot route detoured west and stayed within the 0.65 m foot limit. The mounted route crossed the 0.76 m shelf. Tick-stamped commands gave identical results at 1×, 2× and 4×. Both new traces and five archived mounted or combined traces replayed byte for byte. The desktop Chrome drill reached the bank at X 0.00, Z −10.00. [Play the drill](http://127.0.0.1:5173/?mode=command&arena=mounted-ford).

### Current and submerged footing

`l01-mounted-ford-v2` adds static horizontal current to the known terrain. Each water-bearing cell can supply X and Z velocity components from −3 to 3 m/s. Omitted current means still water. The still, Moderate and Strong presets share the same bed, units, seed and destination. The current runs east across the central shelf at 0.25 or 0.85 m/s. The western ford stays in still water. Choose the current preset before mounting and previewing the route. [Moderate-current drill](http://127.0.0.1:5173/?mode=command&arena=mounted-ford&current=moderate) · [Strong-current drill](http://127.0.0.1:5173/?mode=command&arena=mounted-ford&current=strong)

The full swept footprint must satisfy the grade and wading limits, even when standing still. For eligibility, multiply actual submerged depth by `1 + current speed × bed coefficient` and compare the result to the locomotion profile's wading limit. The coefficients in seconds per metre are 0.35 for stone, 0.50 for grass, 0.55 for earth and 0.65 for mud. At the middle of the stone shelf, the healthy mounted pair's 0.90 m limit admits the 0.76 m shelf in a moderate current and excludes it in a strong current. The figures are provisional gameplay calibration.

On legal sweeps, wet sections add resistance in proportion to average submerged depth, the fraction underwater and the bed coefficient. A quarter of the resistance term comes from current speed in any direction, with the other term coming from 0.75 times the upstream component along travel. Resistance increases effort and reduces movement speed. Downstream movement stays within the still-water speed allowance. The shared terrain sweep drives route cost, preview, infantry movement and each horse's committed steps. An already-mounted CPU group plans from its known terrain and its own horse contacts. The same eligibility rule identifies a safe retreat point for a horse whose load or injury state changes while crossing. Vessel movement is tracked in L02.

## Combat, sight and presentation

Hands, body regions, shields and fallen warriors use world elevations. The terrain can obstruct a committed melee strike. Swept arrows intersect the heightfield or water before continuing to body or obstacle candidates. Directional vision casts from actual eye elevations. A ridge can break the ray into open ground. Scrub and woodland accumulate ground-relative optical depth below their modeled vegetation height. Vegetation remains traversable with a footing penalty. Flooded vegetation shares the bed elevation and contributes the same foliage, footing and optical cover as the authored vegetation class.

The observation publishes the known terrain map and faction contacts. The CPU resolves terrain routes, sight and plausible firing lanes from that same map. Browser geometry follows the authoritative lattice, including the raised bed and clipped wet faces. Route lines and markers follow terrain or sit above water for readability. Selection and close camera focus use the warrior elevation. Near camera views fade vegetation independently of simulation sight. Enemy figures, effects and shadows still come from the faction observation.

## Tactical ground and cover

Author arenas with crests, slopes and lower ground alongside open areas. Place isolated trees, buildings, fences and barricades where they create meaningful approaches, defended positions or alternate routes. Give each feature explicit geometry for the systems that use it. A tree can have a solid trunk and foliage that obscures sight. A fence can block part of a projectile path while leaving an opening above it. A building can break sight and movement around a corner. An impassable barricade can stop a running horse in the mounted-combat slice. [Mounted combat backlog](../../tasks/todo.md).

Evaluate the advantage of higher ground through actual eye and weapon elevations, lines of approach, footing and fatigue. Calibrate matched uphill and downhill attacks against those variables. An archer can use a fence or wall for protection when it intercepts incoming shots and the archer still has personal sight and a viable outgoing trajectory. Which body zones are protected depends on the obstacle height, openings and shot angle. Formations must also fit and move around those features at the current members' pace. [Formation under pressure](shieldwall.md#formation-under-pressure).

The acoustic slice will evaluate sound along paths shaped by terrain and obstacles. A crest, building or fence can attenuate a sound even when a warrior might still hear it. S23 covers the infantry movement, sight and combat interactions. L05 adds acoustic verification, and S25 covers mounted obstruction. The AI and player use the same physical rules and faction observations. [Perception design](perception.md#terrain-and-acoustics).

## Vertical battlefields

The current heightfield gives each ground position one walkable elevation. Cliff Hamlet uses it for a valley settlement below a tower courtyard. The steep face blocks movement and sight. The central 3 m path rises 8 m over an 18 m horizontal run, leaving a level apron below it and room to reform at the top. Its grade and width determine footing, formation and fatigue. Warriors at the crest and foot use their actual elevations for vision, weapons and cover.

Enterable tower floors, stairs and walkways above traversable ground need explicitly connected walkable surfaces in L10. Identify the surface in navigation, movement destinations, camera picking and replays. Resolve floors, walls and openings from shared 3D geometry for sight, projectiles and passage. The first fixture should let a player order one group to walk under a platform and another to climb onto it. [Implementation backlog](../../tasks/todo.md).

Raised Bridge adds an opt-in terrain-aware deck with two ramps. A ground order to the far bank uses the ford. A move onto the bridge picks a viable ramp and a subsequent ground order leaves the deck on the preferred bank. The terrain remains authoritative for water and footing under and beside the deck. The first ruleset uses singleton groups and one ramp per order. [Raised Bridge checkpoint](../development/l20-raised-bridge-checkpoint.md).

Bridge traversal uses ordinary Move. The battlefield picker identifies the connected deck as a Move target, and a deck waypoint can select the bridge route to the far bank. Verify the whole crossing using ordinary battlefield controls. [Command design](../../tasks/plan.md#commands-and-behavior-modes).

## Rugged terrain skirmishes

Wooded Gorge uses hills and high banks to divide a dry valley floor from a longer ridge approach. Steep cliff and ravine sides constrain entry, and the floor opens into a bay where a line can reform. Reed can defend the screened floor in file or use the east ridge in formation where Hill's sentries can see it. The arena layout and balance are provisional. [Wooded Gorge checkpoint](../development/l14-wooded-gorge-checkpoint.md)

The heightfield supports those ground forms wherever each horizontal position has one elevation. It can make steep, impassable faces. A true vertical wall or a rock overhang requires additional geometry, and caves or navigable ground above navigable ground require explicit connected supports. The [Raised Deck drill](../development/l10-raised-deck-checkpoint.md) qualifies stairs and an overlapping platform for individual warriors. Group combat on overlapping supports remains part of L10.

Use woodland cells for traversable foliage, concealment and slower movement. Author solid trunk obstacles where trees constrain passage or intercept shots. The camera must make cliff edges, viable slopes, occupied forest gaps and routes legible at both scales. Compare seeded route and defense trials with the same forces. Measure formation compression and reformation, observed contacts, shot paths, simulation tick cost and frame pacing with dense vegetation before increasing map size or detail.

## Arena worldbuilding

Use the [environment concept sheets and assembly plans](reference/environment/README.md) to design reusable hamlets, villages and strongholds. Fit wall runs, towers, gate frames and damaged sections to matching joins. Keep doors, portcullises, drawbridges, roofs and courtyard fittings separate so the same parts can serve different layouts. The proposed grid is an art study. Existing scenarios retain their measured geometry.

Build broad tree crowns and dense bushes with a few overlapping volumes and painted detail. Check canopy coverage from above alongside vertex counts and frame cost. Use distinctive boulders, outcrops and ledges where the ground shape supports them. Match visual obstruction to authored cover and sight rules.

Start each arena with a recognizable place and a reason for its layout. Paths connect doors, gates, wells, crossings and working yards. Put service buildings, fences and clutter where people would use them. Ground cover changes with slope, wear and moisture. Group trees of different shapes, heights and shades around woodland edges, shelter and drainage, with shorter grass on traveled ground and tall grass or scrub along verges.

The first art pass uses the existing Cliff Hamlet battle. Its valley settlement and tower courtyard provide close and formation views around an existing playable ascent. Keep its known movement, footing, sight and obstacle geometry while dressing the buildings, tracks and landscape. Use new authored layouts when introducing wells, fences, gates, moats, palisades or trees that materially change cover or movement.

Hamlet Yard uses a separate scenario layout for a working enclosure on the valley floor. Its covered well and solid fence panels share the bounds used for collision, sight and projectile cover. The wide approach can keep ranks formed. The 2.8 m gate compresses the same group before it reforms inside. [Hamlet Yard checkpoint](../development/hamlet-yard-and-arrow-effectiveness.md#hamlet-yard).

Crossroads Inn pairs the exposed main road with a screened stable yard. Two real openings in the yard’s measured fieldstone walls connect the route to a shared junction. Causeway and Ford gives a pair of warriors a dry timber route or a shallow ford through the same river. The foot crossing exposes them to the channel and water depth. [Crossroads Inn checkpoint](../development/l20-crossroads-inn-checkpoint.md) · [Causeway and Ford checkpoint](../development/l20-causeway-and-ford-checkpoint.md).

Knight’s Tower gives the Watchtower companies’ connected deck a fortified courtyard with a gateway, storehouse and covered well. The same incoming company crosses the measured gate, enters the room, climbs to the 3 m fighting deck and returns to the courtyard. Fieldstone wall geometry follows the authoritative cover and the route preview skirts the solid stair. [Knight’s Tower checkpoint](../development/l20-knights-tower-checkpoint.md).

Marsh Basin separates the raised dry ridge from the wading path with deep pools and a central stand of scrub. The ridge adds a bend but leaves the group screened and on firm ground. The shallower channel trades the shorter route for reduced pace and open sight. The two paths meet at the same north-bank assembly. [Marsh Basin checkpoint](../development/l20-marsh-basin-checkpoint.md).

Abandoned Village leaves standing fragments and low rubble around a roofless house and a walled yard. Taller fragments block standing sight. The two actual breaks in the yard form a sheltered detour around the lane. Both openings route to the same village green. [Abandoned Village checkpoint](../development/l20-abandoned-village-checkpoint.md).

The roster covers a knight’s tower, tiny hamlet, crossroads inn, bridge and shallow river pass, marsh, abandoned village, old cemetery, inhabited village, and riverbank port. Use chapel grounds, utility buildings, forts or fortifications where they fit the place. Qualify specific terrain features in the arenas where they matter to play. [Arena backlog](../../tasks/todo.md#l20-arena-worldbuilding)

Raise the detail standard at both camera scales. Ground materials should show transitions among foot traffic, wet areas and vegetation. Weathered materials, differentiated building and tree silhouettes, and site-specific props should make places recognizable at formation distance and hold up to close inspection. Buildings, warriors and plants ground themselves through readable shadows that follow lighting and faction visibility.

Use the [fire state](fire.md) to light nearby ground, buildings and warriors as visible fires grow or die. Include burning objects and vegetation alongside buildings. Compare daylight, dusk and night, and check several simultaneous light sources alongside their smoke and shadows.

### Cliff Hamlet hillside variant

Place the tower on a hill above the settlement. Give attackers at least two viable approaches with different exposure, footing or room to form up. Test a path that follows the contours or turns back along the slope. Choose its exact alignment and the second route after checking grade, width, sight and cover in play. Preserve the existing Cliff Hamlet layout and replay as a separate fixture.

Cliff Hamlet Hillside compares a broad west switchback with a shorter east climb screened by woodland. Both bring Reed’s six-file rank to the same hilltop courtyard. The measured dry drill covers directional grade, travel and faction sight. [Hillside checkpoint](../development/l20a-cliff-hamlet-hillside-checkpoint.md)

Defer the environment art upgrade to L20l. Evaluate the revised terrain materials, settlement detail and vegetation at both camera distances. Keep the two paths and the woodland’s sight screening consistent with the qualified layout. [Environment art backlog](../../tasks/todo.md#l20-arena-worldbuilding)
