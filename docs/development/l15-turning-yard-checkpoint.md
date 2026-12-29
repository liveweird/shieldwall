# L15 Turning Yard checkpoint

Open [Turning Yard](http://127.0.0.1:5173/?mode=command&arena=turning-yard) from Training grounds. Select a wall, open **Formation**, enter a bearing and choose **Reorient formation**. The clock starts paused. Watch the same warriors hold their relative places as the wall turns. The gapped wall keeps its missing file and one-warrior rear rank.

| Station | Command | Result |
| --- | --- | --- |
| Reed open wall | 90° | Arrived at tick 36 |
| Reed gapped wall | 180° | Arrived at tick 103 |
| Reed post wall | 90° | Blocked at tick 17, with the wall at 40.469° |

The session uses `l15-reorientation-v1`. Each command captures the living group's actual center and offsets at execution. The shortest turn is used, with clockwise rotation on an exact half turn. The ground cost and movement allowance of the slowest required step limit the common angular advance. The whole group advances together after clearance against terrain, static obstacles and other warriors. A turn that runs out of room holds its last safe pose. It can resume once a moving blocker clears. A replacement order starts from the actual pose. The formation stance and standing engagement setting carry through. Automatic attacks and shieldwall bracing resume on arrival as permitted by the standing setting and equipment. The qualified scope is infantry moving on the ground heightfield.

`--turning-yard` records all three orders through the headless CLI. The replay is byte-identical with SHA-256 `34a7b1176b2105ea9882b7948ef0659d3ad7c3c3bb97ead9117b9b8ab7030c77`. The archived `77cd84d` Form and Shieldwall drills also match both current execution and current replay byte-for-byte.

The simulation regression checks the position of each warrior during the quarter and half turns and at blockage, a reverse turn from the post, a steep edge, and recovery after a friendly blocker moves. The Chromium Worker test verifies a queued turn at tick zero, a mid-turn pause with unchanged roster positions, resumed arrival at 180°, and the post blockage. See [Shieldwall design](../design/shieldwall.md#reorientation) and the [formation protocol](../architecture/battle-protocol.md#explicit-formation-orders).
