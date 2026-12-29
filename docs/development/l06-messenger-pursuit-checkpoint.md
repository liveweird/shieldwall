# L06 Messenger Pursuit checkpoint

Open [Messenger Pursuit](http://127.0.0.1:5173/?mode=command&arena=messenger-pursuit). Choose **Prepare march by voice**, issue the move, and advance time until the line starts marching. Choose **Prepare redirect by courier** and issue the second move. The line keeps its first destination as the runner pursues the same receiver. Its new order starts after receipt.

The fixed-tick drill sends the first order at tick 0 and the redirect at tick 45. The voice order installs at tick 30. The runner receives the packet at tick 46 and delivers it at tick 90 while the line is moving. The matched fixed-rendezvous policy expires at tick 945. The pursuit route also recovers when a previously unreachable receiver moves less than one metre into reachable ground.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-pursuit
```

The pursuit trace and the original Messenger Gate clear trace replay byte for byte. Container verification passed 944 tests and the production build. All six focused browser cases passed across Messenger Pursuit, Messenger Gate and Voice Yard. The pursuit case exercises voice, courier pursuit and the redirect through the real Worker. Logs and traces are under `test-results/l06-pursuit-*` in the local checkout.

The pursuit drill ends the runner's movement at receipt. Automatic return and subsequent assignments are the next L06 slice. [Courier design](../design/messenger-gate.md#moving-recipients)
