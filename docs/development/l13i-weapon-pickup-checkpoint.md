# L13i Weapon Recovery checkpoint

Weapon Recovery uses `l13-weapon-pickup-v1`. At `/?mode=command&arena=weapon-pickup`, inspect the Reed defender and choose **Drop weapon**. Advance the battle, select the Reed reserve group, and inspect its warrior. **Pick up** starts the action for the visible spear. The equipment panel displays the spear after the action completes, and the same object leaves the ground list.

An eligible warrior needs a free hand in melee mode, sufficient grip for the recovered weapon, an observed item within 1.15 m, and an unobstructed reach from the hand to the item. The action takes 17 ticks at 30 Hz. The simulation checks solid obstacles and intervening bodies, movement, injury, and group membership throughout. The item stays on the ground until a successful completion. It retains its identifier, condition, and weapon profile through the transfer and a subsequent release. The receiving warrior regains the weapon's carried mass. Timed attempts appear only in the acting faction's observation.

| Fixed drill | Result |
| --- | --- |
| Friendly | The reserve starts at tick 2 and recovers the defender's spear at tick 19. |
| Enemy | The defender recovers the opposing warrior's axe at tick 19. |
| Contested | Both attempts start at tick 2. At tick 19 the first completes and the second is cancelled with `weapon-unavailable`. |
| Blocked | A short obstacle leaves the weapon visible and blocks the hand. The request is rejected at tick 1. |
| Interrupted | A move during the action cancels it and leaves the weapon at its release position. |

The fixture covers grounded infantry on a single level. The match tests also verify a second release with the original identifier and condition, terminal outcome semantics, exact replay, and the independent Chromium Worker drop and recovery flows.

Run the fixed drill with `docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --weapon-pickup friendly` and substitute `enemy`, `contested`, or `blocked` for the other layouts. See the [weapon loss checkpoint](l13h-weapon-loss-checkpoint.md) for impaired grip, release clearance, and the carried spare.
