# L06 CPU Messenger checkpoint

Open [CPU Messenger](http://127.0.0.1:5173/?mode=command&arena=messenger-cpu) and start the clock. Switch **Order conditions** to compare clear weather, heavy rain and a timber screen. The Reed view shows the order channel and the runner's return. Switch to Hill to inspect its separate view.

| Matched opening | First command submitted | Channel | Receipt |
| --- | ---: | --- | ---: |
| Clear | 1 | Voice | 31 |
| Heavy rain | 1 | Courier | 178 |
| Screened receiver | 1 | Courier | 297 |

These are battle ticks for the same force and seed. The rain drill's runner returns and completes a fresh assignment at tick 540. A separate succession test removes the first commander while the runner is outbound. The first packet arrives under the original issuer, the runner returns to the successor, and the CPU sends a new order under the successor.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-cpu clear
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-cpu rain
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-cpu screen
```

The three CPU traces replay byte for byte. A matched hidden-contact test changes an unseen opponent's position and gets the same dispatch and AI decision. Browser tests exercise the normal Worker and verify the first receipt in each condition. Logs are under `test-results/l06-cpu-*`. [CPU delegation rules](../design/messenger-gate.md#cpu-delegation)
