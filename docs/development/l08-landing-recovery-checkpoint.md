# L08 Occupied Landing Recovery and Changing Footing

The `l08-terrain-gates-v7` convoy uses the same opposing reservations and adds bounded, individual recovery after an infantry line reaches the far bank. A stalled file member can approach its assigned slot directly or through a checked retreat and detour. The planner checks terrain, obstacles and the current faction-known bodies, including its own settled group members. Accepted steps still pass the authoritative swept movement checks. The already settled formation slots stay assigned.

The four-line comparison puts the reserve behind an already settled formation on the north bank. Under V5, all four groups cross the ford and the reserve stalls reforming. Under V7, the reserve fills its original slots at X 6.575 and 7.425, Z 17.5. The test checks movement bounds, terrain sweeps, body separation and exact replay through the entire approach and exit. It retains the opposed convoy cap and the matching unaffected replay behavior. Running the same V7 scenario with only the previous passage solver restored reproduced the stall. See `test-results/l08-v7-landing-before.log`.

The daytime and rain-front trials keep the same terrain and stamped orders. The rain front crosses multiple quantized footing states while a passage is actively claimed. Both trials keep the same entry order and finish, with later arrival in rain. This qualifies changing movement pace and route cost. Rain and wetness do not change the terrain model's hard slope and depth limits.

A separate physical shifted bed uses the same horse with the same rider load for both capability checks. A healthy horse can route through the 0.82 m water. A serious-injury profile cannot cross its restricted depth. Restoring the healthy profile recovers the exact original path. This tests hard capability change and restoration without changing the map. Mounted reservation admission and live changes to gate passability remain separate work.

The regression cases run in `tests/simulation/shiftingConvoy.test.ts` and `tests/simulation/shiftingTerrainPassages.test.ts`. See `test-results/l08-v7-final.log` and `test-results/l08-v7-archived.log`.
