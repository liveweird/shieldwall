# Shieldwall environment kit

**[Browse all 78 individual concept PNGs](pieces/README.md)** · [Three separate layout plans](layouts/README.md)

Use the individual files for model references. Each preserves the original pixels and studio background. The 17 sheets below show related designs together.

The aim is to build small hamlets, villages and strongholds from the same stock of parts. The sheets establish shape and materials. The plans below propose how the pieces connect. Dimensions are provisional until checked against warriors, vehicles and actual 3D meshes. No battle layout or simulation rules change with these studies.

![Three sample plans at a common scale](plans.svg)

[Full-size plan](plans.png) · [Generation prompts and source art](prompts.md) · [Arena design](../../terrain.md#arena-worldbuilding)

## Building a settlement

Use the [settlement sheet](settlement.png) for the thatched hut, timber-framed house, raised storehouse and square well. The [barrier sheet](barriers.png) distinguishes a rail fence, a solid barricade, a low field wall and a tall palisade at a glance. The [fortification sheet](fortifications.png) shows how the parts look together. Build each fort from separate pieces so its footprint, entrances and defenses can change between sites.

The grid pitch is **2 m**. The plans reserve construction space, including footings and trim. A narrow fence can occupy a 2 m strip without blocking the entire strip. The pale green lane is 4 m wide within the yard. Gate jambs reduce the clear width at the threshold. Width checks for specific traffic still belong to the scenario.

| Study | Corner pieces | North and south runs between corners | East and west runs | Paired joins |
| --- | --- | --- | --- | ---: |
| Hamlet, 24 × 20 m | Four 2 m field wall corners | Five full bays each, with a central south gate | Four full bays each | 22 |
| Village, 36 × 28 m | Four 2 m palisade corners | Eight full bays north. South has three full bays and a half bay on each side of the gate | Six full bays each | 33 |
| Stronghold, 36 × 28 m | Two round and two square 4 m towers | Three bays either side of the north bastion. South has two bays each side of a tower–gate–tower entrance | Five full bays each | 28 |

The 2D study matched every perimeter endpoint to one opposing endpoint, checked rectangular reservations for overlap and kept the central lane clear. The bastion projects outside the perimeter. These checks cover the drawings. Validate actual geometry, door travel, sight and routes as models arrive.

## Joining the modules

- Use metres with Y up. For a straight piece, put the origin on the ground halfway along the wall, local X along its length and +Z towards the exterior. Place joining points at (±2, 0, 0) for a 4 m bay and (±1, 0, 0) for a 2 m bay. Rotate in quarter turns. Align the two endpoints, opposing outward normals and common up axis without scaling.
- Match the cross-section within each family, including base, wall thickness, rails, coping and walk height. Use a transition piece when changing family or elevation. Concentrate chipped edges and irregular timbers away from the seam. One piece owns each shared post or cap. Avoid double faces and projecting hardware.
- A corner owns its turn. A 2 × 2 m corner joins at the centers of adjacent sides. A 4 × 4 m tower joins at face centers 2 m from its origin. Give round towers short flat stone shoulders spanning the full wall profile. A tangent point on the curved surface leaves visible gaps. Close unused tower openings with matching infill.
- Give the bastion the same two side joins as a straight 4 m bay. Reserve its outward projection separately. Fit a buttress to the middle of a wall face with its own ground clearance. Adding one must leave both ends of the wall fixed.
- Keep an intact wall and its damaged replacement on the same origin with identical ends and support heights at the joins. The breach belongs between them. Match the opening and rubble to observed damage and passability. A visual swap alone cannot open a route.

## Component references

Read each sheet from left to right, top row first. The images are individually framed, so use the grid to size the models. The number of logs or stones drawn in a bay is illustrative.

| Sheet | Separate reusable pieces |
| --- | --- |
| [Field wall](stone-wall-segments.png) | Full and half runs, right-angle corner, T junction, capped end, farm gate |
| [Palisade](palisade-segments.png) | Full and half runs, corner, reinforced end, double gate, braced run. The last sketch reads nearly straight. Use the right-angle corner for the plans. |
| [Timber defenses](timber-defenses.png) | Standard and breached stockade, detached brace, projecting bastion |
| [Timber fort](fort-segments.png) | Gatehouse, watchtower, stairs, straight and corner wall walks, barracks |
| [Curtain wall](curtain-wall.png) | Standard and breached stone bays, assembled gate, buttress |
| [Fortress towers](fortress-towers.png) | Round tower, square tower, bastion, wall-walk corner |
| [Gatehouse](gatehouse.png) | Arch, paired doors, portcullis, drawbridge, left and right flanking towers |
| [Inner keep](keep.png) | Bonded corner, shuttered panel, great hall shell, removable roof |
| [Courtyard](courtyard.png) | Stone stairs, timber scaffold and rampart, low parapet, lean-to, well, cistern |

**Gatehouse.** Start with a 4 m frame bay. The two optional 4 m flanking towers replace the two adjacent bays, making a 12 m assembly. Give each door its own hinge pivot at the jamb. Keep the portcullis on a vertical track behind the arch with headroom above the opening. The bridge turns about the outside sill. Reserve separate swept spaces for the doors, grille and deck. Check the raised and lowered bridge against the towers and verify both bridge landings before admitting traffic.

**Keep and courtyard.** Join corner blocks and repeatable panels along their foundation and top plate. Seat the roof on the same rectangular rim as the hall shell. Extend long halls with matching wall and roof bays, keeping gable ends separate. Match the stair landing, scaffold deck, tower entrance and wall walk to one elevation per connected run. Leave access at the joints. Reserve a flat backing face for a lean-to and approach space at the well or cistern.

## Nature and geometry cost

Use the **[broad tree canopies](tree-canopies.png)** and **[dense shrub masses](shrub-masses.png)** to build the meshes. The finer [tree](trees.png) and [understory](understory.png) drawings guide bark, color and leaf patterns. The oak spreads wide, the birch leans, the spruce has a deep skirt and the pine has a wind-shaped crown. For the understory, vary the heights of hawthorn, hazel, creeping juniper and bracken. The [rock studies](rocks.png) cover a split boulder, jagged outcrop, layered ledge and waterworn cluster.

Start with a few broad, overlapping, low-sided foliage volumes. Paint leaf sprays, needles, small twigs, berries and inner shadows onto the surfaces. Retain the canopy footprint when simplifying distant meshes. Keep shrubs full down to ground level. Share meshes and materials across repeated placements and vary rotation and scale within the authored footprint.

Before choosing vertex budgets, compare a full grove and a hedge at inspection and formation distance. Measure exported vertex counts after UV and normal splits, triangles, draw calls and frame time. Compare overhead silhouettes for holes and lost area at the detail switch. Preserve openings for routes and distinguish solid trunks and rocks from foliage that only screens the view. Decorative bulk must follow the [terrain rules](../../terrain.md#arena-worldbuilding).

## First model check

Start with two identical straight runs and a corner. Inspect the joint from above, from behind and at ground level. Replace one full bay with two half bays, then with the gate or breached bay. Try both tower shapes at the same corner. Check for cracks, overlapping caps, doubled posts, flickering faces and steps in the walk. Repeat on a slope with an explicit grade change. Use isolated front, back and three-quarter views of each approved piece for reconstruction.
