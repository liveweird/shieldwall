# Weapon clearance

`l13-melee-clearance-v1` extends the existing terrain and perception skirmish. Strike timing, stamina cost, seeded aim, weapon reach and the ordinary shield and wound rules come from the existing weapon profiles.

The spear uses its existing reach-limited delivery line. A sword or axe also checks a pre-delivery path on the weapon side. That path starts with an extended segment and follows straight chords to the committed tip location. The sword starts 36 degrees to the side and uses two chords. The axe starts 60 degrees to the side and uses four shorter chords. These are provisional game parameters.

The first blocked path segment ends the attack with the ordinary **Obstructed** result at the first contact point along that segment. The path checks terrain, solid obstacles and friendly body geometry, including fallen warriors. A clear path reaches the usual terminal contact against enemy shields, bodies and blockers. The battle still makes the same faction-scoped event projection. Legacy rulesets continue to use their existing strike resolver.

The first drill compares matching side posts and an open control at a fixed target distance. A third layout removes only the axe station's post. Each side has twelve warriors with irregular supporting ranks. The opening isolates one attacker per weapon. Continuous blade volume, alternative handling, AI decisions about swing clearance, and the rest of the [combat candidates](combat-spec-review.md#candidate-register) remain open.
