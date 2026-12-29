# L06 Messenger Return checkpoint

Open [Messenger Return](http://127.0.0.1:5173/?mode=command&arena=messenger-lifecycle). Prepare an assignment and issue the move by courier. Let the runner deliver or recall the runner while the packet is outbound. After the return, prepare a reassignment and issue the new move. The previous packet keeps its original outcome.

| Fixed-tick drill | First packet | Local voice order during return | Fresh packet | Last return complete |
| --- | --- | --- | --- | --- |
| Return | Delivered at 289 | Executed at 340 | Delivered at 908 | 1229 |
| Recall | Cancelled at 121 | Executed at 170 | Delivered at 880 | 1167 |

Both drills dispatch the initial packet at tick 0 and the fresh assignment at tick 600. The recall drill submits recall at tick 120. An accepted recall leaves the recipient's previous order installed. The return is a separate runner activity, including when a delivered order has already taken effect.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-lifecycle return
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-lifecycle recall
```

Both lifecycle traces replay byte for byte. The original Messenger Gate and Messenger Pursuit traces also match their pre-change records exactly. All 27 focused simulation and schema tests passed, including recall before receipt with the commander move submitted in either order. The browser case uses a real Worker and checks that the runner's route clears after return. See `test-results/l06-recall-order-targeted.log` and `test-results/l06-lifecycle-final-browser.log`. [Return and recall rules](../design/messenger-gate.md#return-and-recall)
