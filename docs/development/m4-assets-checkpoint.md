# M4 — Norse kit and arena checkpoint

The first kit depicts Norse-inspired skirmishers around 900–950 CE. A long spear and shield, short axe and shield, curved bow and quiver, and a leader’s shoulder cloak distinguish the roles. Reed uses blue-green cloth and Hill uses warm red. A gold marker identifies friendly leaders at overview zoom. The cloak follows the same friendly leadership information. See the [archaeological references and art direction](../design/historical-asset-kit.md) and the [asset loader contract](../../public/assets/README.md).

| Arena | Field art | Reference capture |
| --- | --- | --- |
| Open Meadow | Warm grass, sparse tufts, low scrub and muddy approaches | [Overview](reference/m4-assets/meadow-arena-art.png) |
| Reedwater Ford | Cool water, reeds, gravel and dark woodland | [Overview](reference/m4-assets/ford-arena-art.png) |
| Timber Gate | Packed earth, worn tracks, stone flanks and a plank gate | [Overview in heavy rain](reference/m4-assets/timber-arena-art.png) |

Close inspection references show a [spear leader](reference/m4-assets/norse-leader.png), [axemen](reference/m4-assets/norse-axeman.png) and [bowmen with drawn equipment](reference/m4-assets/norse-bowman.png). The captures use live browser scenarios and the regular tactical camera. The two faction model sets share a skeleton, equipment nodes and animation clips. Each close model has 3,802 triangles and is about 271 kB. Each reduced-detail model has 1,238 triangles and is about 134 kB. Tactical use of the reduced-detail models is scheduled for S22.

The asset validator checks the embedded glTFs and their gear dimensions against the same measurements used by the simulation. The kit includes a 2.20 m spear, a 0.96 m sword, a 0.75 m axe with a 0.127 m head, a 1.915 m bow measured along the stave, 0.78 m arrow shafts and a 0.90 m round shield. The terrain renderer builds two triangles per cell from authoritative heightfield corners and clips water surfaces to the bed. The canonical arenas add two, five and three decoration meshes respectively. Decorative reeds, ground marks and stone chips have no collision or picking effect. Timber and stone obstacles retain their authored, matching collision footprints.

## Verify

```sh
docker compose run --build --rm assets pnpm assets:generate
docker compose run --build --rm tools pnpm verify
docker compose run --build --rm browser pnpm test:browser tests/browser/arenaArt.spec.ts tests/browser/warriorArt.spec.ts
```

All four generated GLBs reproduced byte-for-byte and passed validation with zero errors and warnings. Both dedicated browser cases passed with the real Worker and fixed WebGL software rendering. They cover all three arena treatments, visible water geometry, role equipment, the friendly leader cloak, observed bow switching and camera inspection. All 28 recorded simulations still export exactly after replay. Container verification passed 427 engine and contract tests.

The full container browser sweep passed 36 cases. The final axe-head, stave and quiver refinements also passed both dedicated browser checks after independent re-review.
