# L06 Messenger Succession checkpoint

Open [Messenger Succession](http://127.0.0.1:5173/?mode=command&arena=messenger-succession). While paused, use **Prepare assignment by courier** and **Issue move**. Then use **Prepare commander approach** and **Issue move**. Resume to send the courier across the gate while the commander approaches the guard post.

The fixed-tick drill loses the original commander at tick 313. The successor takes command immediately and the first packet arrives at tick 365. The courier returns to the successor. Use **Prepare reassignment by courier** to send a fresh packet once the return completes. The recorded second packet arrives at tick 1074.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-succession
```

The simulation verifies the loss in ordinary combat, preserves the first packet's issuer, and identifies the new return target separately. The focused cases also cover temporary rout, pending speech, a packet awaiting handoff, repeated losses, a vacant command post, and private successor associations. The browser case exercises both deliveries through the game worker. Logs are under `test-results/l06-succession-*`. [Commander succession rules](../design/messenger-gate.md#commander-succession)
