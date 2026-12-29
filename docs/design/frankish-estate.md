# Frankish Estate

Two fictional Frankish retinues meet around a small farmstead in the Rhine region around 800–850. The arena draws on the building types and materials represented at the Lauresham experimental reconstruction of a Carolingian estate around 800. The estate layout and encounter are original. [Hesse heritage authority](https://www.schloesser-hessen.de/en/kloster-lorsch/lauresham)

A retinue has two six-person groups. Each group has a leader carrying a sword and five warriors with spears and round shields. The allocations, two routes, and shared infantry command behavior serve the exercise. Einhard's account of Charlemagne's dress supports tunics, leg coverings and cloaks as clothing references for the art. The garments and shield designs are interpretive and help distinguish the sides. Both retinues wear open-faced iron helmets with raised bands and cheek guards. This silhouette is an art choice and adds no simulation armor. [Einhard, chapter 23](https://sourcebooks.fordham.edu/basis/einhard.asp)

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
