# L06 Messenger Regroup checkpoint

Open [Messenger Regroup](http://127.0.0.1:5173/?mode=command&arena=messenger-regroup). Select the line, choose **Courier**, and open **Manage groups**. Select the merge source and issue the merge. At the first receipt, both groups still keep their own roster and orders. At the second receipt, the selected group absorbs the source and holds.

The fixed-tick courier drill acknowledges the target group at tick 37 and merges at tick 153. The group memberships match their initial values immediately before the final receipt. The voice split drill applies its split at tick 30. A screened merge source blocks a voice merge, and a source receiver lost after the first courier stop cancels the merge without changing membership.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-regroup merge
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --messenger-regroup split
```

Both new traces replay byte for byte. The original Gate, Pursuit, Return and Recall traces match their pre-change records. All 35 focused simulation and schema tests passed, including a follow-up order after a retained group loses its leader to a detachment. The browser case confirms the old memberships at the first receipt and the merged group at the second. Logs are under `test-results/l06-regroup-*`. [Regroup delivery rules](../design/messenger-gate.md#regroup-delivery)
