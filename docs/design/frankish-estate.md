# Frankish Estate

Two fictional Frankish retinues meet around a small farmstead in the Rhine region around 800–850. The arena draws on the building types and materials represented at the Lauresham experimental reconstruction of a Carolingian estate around 800. The estate layout and encounter are original. [Hesse heritage authority](https://www.schloesser-hessen.de/en/kloster-lorsch/lauresham)

A retinue has two six-person groups. Each group has a leader carrying a sword and five warriors with spears and round shields. The allocations, two routes, and shared infantry command behavior serve the exercise. Einhard's account of Charlemagne's dress supports tunics, leg coverings and cloaks as clothing references for the art. The garments and shield designs are interpretive and help distinguish the sides. Reed retains the Green Pike nasal guard, while Hill retains the open-faced Red Pike helmet. These visual differences add no simulation armor. [Einhard, chapter 23](https://sourcebooks.fordham.edu/basis/einhard.asp)

| Profile | Measured or proposed dimensions | Mass |
| --- | --- | ---: |
| `frankish-spear-v1` | 2.15 m overall, 0.285 m head, 1.6 m simulated reach | 1.2 kg |
| `frankish-sword-v1` | 0.933 m overall, 0.806 m blade, 0.806 m simulated reach | 1.0489 kg |
| `frankish-round-shield-v1` | 0.84 m diameter, 0.008 m board | 2.9 kg |

The sword's overall length, blade length and mass follow the Metropolitan Museum's eighth-century Carolingian example. Spear and shield numbers and simulated reach are provisional. [Met object 28.74.7](https://www.metmuseum.org/art/collection/search/34806) · [Royal Military Museum Brussels](https://brusselsmuseum.be/en/carolingian-sword)

The playable plans are an open approach and a sheltered route along the outbuildings. Human movement, sight and the CPU use existing authoritative rules. The arena's collision bounds and sight blockers define the building placement and visible roof envelope. Review a complete seeded skirmish against the common CPU and verify observation limits under the distinct equipment and buildings.

## Frankish Estate Archers

The second 12v12 match uses the same estate. Each retinue has an eight-person shieldwall and a four-person bow group with three archers and a sword-armed leader. Each archer carries a spear, round shield, bow and twelve arrows. Chapter 9 of the Aachen capitulary, commonly dated to 802–803, specifies that equipment and a spare bowstring. The spare string has no in-game action. Simon Coupland identifies textual evidence for yew and discusses uncertainty about Carolingian bow forms. The archer allocation, the bow's geometry, mass and draw parameters, and the use of the shared iron-point arrow and flight calibration are provisional. [Aachen capitulary, chapter 9](https://www.dmgh.de/mgh_capit_1/index.htm#page/171/mode/1up) · [Edition and dating](https://capitularia.uni-koeln.de/en/capit/pre814/bk-nr-077/) · [Coupland, *Carolingian Arms and Armor in the Ninth Century*](https://deremilitari.org/2014/02/carolingian-arms-and-armor-in-the-ninth-century/)

**Hill CPU doctrine** restarts the match with the same roster, terrain, and seed. **Bow support** can pause the spear line for up to two seconds when a nearby group on a Shoot order has a visible target and a clear lane. The line resumes ordinary decisions when the window expires, the shot disappears, or enemies close in. **Shared CPU** uses the established group priorities. The way the spear line gives time for a volley is an interpretation for this drill. Both versions use the same command, sight, ammunition, and friendly-lane rules.

Further cultures, armor, mounted roles, working animals, and doctrine comparisons remain in [L04](../../tasks/todo.md#later-milestones).

## Replacement warrior models

[L24](../../tasks/todo.md#l24-retire-the-shared-frankish-warrior-models) reuses the fitted Green and Red infantry in both estate scenarios. Reed and Hill each use Pike for spearmen, Sword for sword-armed leaders and Bow for archers. Headgear, clothing and shield emblems follow those existing faction sculpts. The L21 procedural uniforms are archived.

The [equipment adapter](../../src/battlefield/fittedWarriorGear.ts) fits Frankish gear to the shared rig. The archer retains his quiver when he readies a spear and shield. He carries the spear diagonally behind the shield when he draws his bow. The equipment identifiers, combat rules and CPU doctrines are unchanged.

Inspect `reed-wall-1` and `reed-wall-3` in Frankish Estate. In Frankish Estate Archers, select `reed-reserve-1`, issue **Shoot visible targets**, then **Engage nearby**. Compare both camera distances and both Hill doctrines. The [browser checks](../../tests/browser/frankishEstate.spec.ts) also inspect the enabled equipment meshes.

### Replacement verification

The production WebGL build showed 20 visible warriors in the estate opening and 24 in the archer opening. Both inspection and overview worked with Bow support and Shared CPU. The spearman keeps the original join at the palm while the exposed shaft and head fit the Frankish profile. Tests check the join, 2.15 m length and 1.6 m reach on both factions at both distances. All 85 focused asset, equipment and replay tests passed.

The production archive contained 50 GLBs including all 15 fitted warrior pairs and no retired warrior files. The skinned crowd showed 200 formation models at 100 m and 20 inspection plus 180 formation models in a 9.5 m close sample. The six-phase WebGL run at 3024 × 1234 recorded 5.1, 0.7 and 2.5 FPS for the 200-figure overview, close view and sweep under heavy concurrent load. An initial 1920 × 1080 run failed the camera range check.

After concurrent work subsided, Chrome ran the extracted [Fitted Warrior Roster archive](https://github.com/liveweird/shieldwall/releases/tag/fitted-warrior-roster) from `695e37c` at 1920 × 1080 on the reference Mac. WebGL 2 retained all 200 warriors during the 100 m overview, 9.5 m close view and full camera sweep. The sweep reached 28 high-detail figures. The isolated browser check also passed both screenshot comparisons.

| 200 warriors at 1× | Average FPS | Frame p95 | Frame p99 |
| --- | ---: | ---: | ---: |
| Overview | 115.3 | 10.8 ms | 14.6 ms |
| Close | 102.6 | 11.8 ms | 12.4 ms |
| Sweep | 105.5 | 11.7 ms | 19.5 ms |

The skinned crowd cleared the 60 FPS target in each phase. Full battles also include simulation and terrain costs. The [release evidence](https://github.com/liveweird/shieldwall/releases/download/fitted-warrior-roster/shieldwall-fitted-warrior-roster-evidence.tar.gz) includes all six samples, the 24-warrior controls, the browser checks and the model captures.
