# L20 Split Rock Shelter materials

The four flat abutment and scree boxes now render as layered limestone. The [stepped ledge concept](../design/reference/environment/pieces/rock-limestone-stepped-ledge.png) informed the crooked beds, dark seams and faceted caps. The low scree has fewer beds and deeper color than the high abutments. The rectangular silhouettes retain the authored collision envelopes.

The observed obstacle bounds determine the visible meshes, the exact pick and camera colliders, and the original six-metre passage. Recesses stay within each solid, and the ledge meets the scree on flush faces. Only the four visible rock meshes cast shadows. They total 5,876 vertices and 2,868 triangles. The four hidden box colliders have 12 triangles each.

## Verification

- Ten focused tests passed. The geometry cases sampled 576 side rays, checked both caps and all solid bounds, and verified the paired seams and clear passage. Both existing approaches replayed exactly, including their sight and projectile controls.
- The existing browser drill walked under the shelter, picked the upper shelf and climbed its ramp in the real Worker. It passed in 28.5 seconds.
- Matched production captures covered the Overlook and close floor views in the control and layered geometry builds. The ground route ended at X 0, Z 0.6 on both. Both versions loaded without page or HTTP errors during capture.

Local logs, before-and-after captures and measured mesh counts are in `test-results/overnight-2027-01-01/rock-art/`. The concept's stepped outline would require a separately qualified physical shape. The current pass preserves all four original solids.
