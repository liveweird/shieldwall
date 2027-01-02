# Warrior model redesign

![Shieldwall warrior art direction, with spear infantry, axe infantry, an archer and a leader in each culture](reference/warrior-redesign.png)

Start each warrior role from the concept sheet above. Northgard and Age of Empires IV are references for how strongly to shape a character's silhouette and how much detail to keep at a tactical camera distance. Shieldwall's direction is grounded caricature. Hands, boots and brows can be pronounced, while clothing, materials and equipment stay plausible for an early medieval skirmish.

- **Spearmen** read as a long upright spear carried beside a round shield. The shield's boss, rim and heraldry face the tactical camera.
- **Axemen** wear swept-back hair, full or tied beards and a sloping mantle. They carry a short, broad bearded axe. Its negative space and shorter line distinguish it from the spear above a shared shield outline.
- **Archers** read as an open silhouette with a bowed stave and visible arrows above the shoulder. A close wool cap, short beard or bare chin and a diagonal leather strap leave the shoulders clear. The high quiver carries the cue from behind.
- **Leaders** wear a broad draped mantle with a contrasting edge and a prominent clasp. Their role is readable with either a spear or a sword.
- **Cultures and factions** had separate cues in the earlier art direction. Norse spear infantry wore a nasal helmet and shorter tunic. Frankish retainers wore open-faced iron helmets with a riveted brow band, six crown plates and tapering cheek guards. Their longer tunics had woven borders. The fitted roster keeps faction colors and shield emblems as the main visual distinction.

## Fitted roster

Both cultures now use the same Green and Red sculpts for a given faction and role, including their original clothing and headgear. Frankish Estate adapts the weapons and shields to the [Frankish measurements](frankish-estate.md#replacement-warrior-models). The Hill cart and carriage driver wears a red version of the seated driver's mantle. A warrior who drops his weapon keeps his body. An archer retains his face and quiver through every weapon change.

## Earlier procedural roster

The first playable pass rebuilt the faces, headwear, tunics, legs, sleeves and boots as shaped mesh surfaces. Cheeks and noses are part of the face geometry, and the arms and legs use blended weights around the elbows and knees. The higher-detail meshes add more contours for cloth folds and facial features. Equipment silhouettes follow the concept with a broader bearded axe, a more curved bow and a raised quiver.

The eight retired warrior GLBs came from the [editable procedural source](../../tools/assets/generate-warriors.mjs). Both detail levels use the same measured equipment, shared skin and clip set. At inspection distance, the generator adds leg wraps, weave, pouches, shield grain, rivets and cloak fittings.

### Earlier roster inspection

The Norse spearman’s proportions now carry through to spear, axe, sword and bow users in both cultures and factions. Within each kit, role changes swap weapons, shields, quivers and the bordered leader cloak on the same body. The [appearance system](../../src/battlefield/warriorAppearance.ts) gives each warrior a stable combination of jaw shape, nose, brow, hair shade and length, moustache and beard. Numbered units in one formation cycle through twelve profiles. Haircuts, facial hair and headgear also depend on the role. The archery kit stays with its wearer when he draws his sword. High detail uses the sculpted anatomy and baked shading. The [formation model](../../tools/assets/warrior-distance.mjs) follows the same outline with fewer surfaces.

[Shieldwall drill](reference/warrior-redesign/roster-shieldwall.png) · [Hill shield line](reference/warrior-redesign/roster-hill.png) · [Norse leader](reference/warrior-redesign/roster-norse-leader.png) · [Axemen](reference/warrior-redesign/roster-norse-axeman.png) · [Archers](reference/warrior-redesign/roster-norse-bowman.png) · [Frankish leader](reference/warrior-redesign/roster-frankish-retinue-leader.png) · [Frankish portrait](reference/warrior-redesign/roster-frankish-face.png) · [Frankish Estate](reference/warrior-redesign/roster-frankish-estate-overlook.png)

[Axeman portrait](reference/warrior-redesign/axe-face.png) · [Archer portrait](reference/warrior-redesign/archer-face.png) · [Archer line](reference/warrior-redesign/archer-line.png) · [Norse leader portrait](reference/warrior-redesign/leader-face.png)

Select a friendly warrior and choose **Warrior angle** for a close view in the running game. Try [Frankish Estate](http://127.0.0.1:5173/?mode=command&arena=frankish-estate&renderer=webgl) for the segmented helmet, different beard cuts and longer tunic. Compare the [previous wool cap](reference/warrior-redesign/frankish-cloth-cap.png) with the [iron helmet in the same scene](reference/warrior-redesign/roster-frankish-retinue-leader.png). These captures document the earlier shared body.

Commit `980a852` contains the complete S22b redesign, including the Norse and Frankish high- and low-detail models and the bow carry, draw and release. The remaining acceptance check is the owner's visual inspection of both rosters at formation distance and close range.

L21 rebuilt the four generated Frankish assets for Reed and Hill at both detail levels. The pass reprofiled headwear, added woven tunic panels and repainted the shields on the shared Frankish body and rig. The later fitted Norse sculpts are a separate set of assets. In Frankish Estate, inspect `reed-wall-1` for the spear infantry and the retinue leader `reed-wall-3`. In Frankish Estate Archers, inspect `reed-reserve-1` for the archer's cap and kit.

### Archer stance

Compare the third figure in each row of the concept with the [old pose](reference/warrior-redesign/archer-old-carry.png), [current carry](reference/warrior-redesign/archer-carry.png), [bow side](reference/warrior-redesign/archer-carry-left.png), [drawing side](reference/warrior-redesign/archer-carry-side.png), [full draw](reference/warrior-redesign/archer-aiming-side.png) and [release](reference/warrior-redesign/archer-recovery.png). The game keeps the bow in the left hand. The free hand hangs by the hip and swings during a march. The lower tip angles forward to clear the boots.

The [formation capture](reference/warrior-redesign/archer-line.png) uses the seeded Open Meadow roster test. For the individual views, the same setup uses one Reed bowman. Full verification passed with 941 tests and a production build. Seven browser checks covered the roster, archery and spearman preview. See `test-results/astra-spearman/verify-bow-final.log`, `browser-bow3.log` and `browser-bow-solo.log`.

The [animation source](../../tools/assets/bow-pose.mjs) sets hand positions and elbow directions, then solves the arm rotations when generating the assets. The upper body turns over planted feet, the string comes to the cheek and the drawing hand follows through before the bow lowers. The detailed model shows the arrow on the string during the draw. Only the battle simulation creates a flying projectile. The [rig tests](../../tests/battlefield/warriorRig.test.ts) check both detail levels, including the transition out of a shot interrupted by a hit.

When a fitted Red or Green archer draws his sword, the handle should sit inside the curled right hand, with the guard beyond the fingers and the blade clear of the forearm. Inspect the weapon side in the ready stance and during a swing at both detail levels. After a switch back to the bow, check that the hand returns to the draw and release poses.

The [fitted archer rig](../../tools/assets/bow-rig.mjs) places the hilt using landmarks on each sculpt's right hand. The sword arm uses a fitted swing for regular and guarded melee, with wrist rotation bringing the blade forward at contact. Both detail levels use the same grip and swing. The rig tests check hand contact throughout the melee poses, shield clearance at rest and in guard, and the blade's position at impact.

## Distance variants

Each fitted warrior has a reduced version derived from the same model for formation views. It retains the silhouette, faction colors, equipment, skeleton, animation and appearance profile. The camera loads the fitted inspection asset on demand and keeps the reduced version visible while it loads. A fitted formation warrior from the same faction covers missing assets, with gear attached to the appropriate hand joints. The battlefield still limits how many figures receive inspection detail at once.

Use **Overlook** and **Close inspection** on the same warrior to check the silhouette and colors in both directions. Equipment changes still follow the observed loadout, including an archer drawing a sword or a spearman losing his spear.

## Red Sword

In the [12v12 spectator match](http://127.0.0.1:5173/?mode=command&arena=skirmish&spectate=1&renderer=webgl), set **View faction** to **Hill**, select `hill-reserve` and inspect `hill-reserve-1`. Switch from **Overlook** to **Close inspection**. Try **Face** and **Left side** under **Warrior angle**. The reserve leader, `hill-reserve-3`, uses the same model with a different beard and a raised gold clasp.

Compare the bottom-right figure on the [concept sheet](reference/warrior-redesign.png) with the [supplied sculpt](reference/warrior-redesign/red-sword-source.png). The [adapter](../../public/assets/README.md#red-sword) keeps the low cap, wine-red mantle, ivory edging and wrapped boots. It reshapes the folded brow, restores the eyes and colors the clasp and raised shield cross. The beard and hair share a warm base shade. Hill archers carrying a quiver retain their own equipment when they draw a sword.

The [pose study](reference/warrior-redesign/red-sword-poses.png) shows the carry, guard, block, march and both swings. The source joined the pommel to the cloak. The adapter separates the grip, sleeve and mantle, closes the cut surfaces and blends the surrounding fabric into the shoulder and elbow motion. The sword measures 0.96 m and the shield spans 0.90 m. The fitted assets contain 43,370 triangles for inspection and 2,598 for formation views, including the optional leader clasp.

[Previous model](reference/warrior-redesign/red-sword-before-three-quarter.png) · [Previous face](reference/warrior-redesign/red-sword-before-face.png) · [Previous formation](reference/warrior-redesign/red-sword-before-formation.png)

[In formation](reference/warrior-redesign/red-sword-three-quarter.png) · [Front](reference/warrior-redesign/red-sword-front.png) · [Face](reference/warrior-redesign/red-sword-face.png) · [Shield](reference/warrior-redesign/red-sword-shield.png) · [Back](reference/warrior-redesign/red-sword-back.png) · [Overlook](reference/warrior-redesign/red-sword-formation.png)

The neighbouring axeman’s shield obscures the sword hand in close formation. These additional WebGL captures use 3.5 m reserve spacing in a temporary copy of the scenario. The shipped spacing stays at 1 m. A small break in the ivory trim remains near the sword elbow, most visible from the side during a swing.

[Three-quarter study](reference/warrior-redesign/red-sword-study.png) · [Front study](reference/warrior-redesign/red-sword-study-front.png) · [Grip](reference/warrior-redesign/red-sword-grip.png) · [Side](reference/warrior-redesign/red-sword-side.png) · [Leader](reference/warrior-redesign/red-sword-leader.png) · [Leader portrait](reference/warrior-redesign/red-sword-leader-face.png)

Both detail levels passed glTF validation without errors or warnings. The production build and 86 battlefield tests passed, including both grip seams, shield rigidity during a block, cloth stretch during swings and the formation colors. The [browser test](../../tests/browser/redSword.spec.ts) checks switching from formation to inspection and back. Green Sword regenerated byte for byte with the shared rig. Local evidence is under `test-results/red-sword/` in `fit8.log`, `lod8.log`, `gltf8.log`, `verify9.log`, `browser9.log`, `study9.log` and `compat-sword.log`.

## Red Bow

Open the [mixed skirmish in spectator mode](http://127.0.0.1:5173/?mode=command&arena=ranged-skirmish&spectate=1&renderer=webgl). Choose **Hill** under **View faction**, select `hill-reserve` and inspect `hill-reserve-4`. Start at **1×**. The reserve starts with swords and switches to bows on orders from the CPU. Pause the first volley and use **Close inspection** and **Warrior angle**. Without `spectate=1`, the player still commands Reed.

Compare the third figure in the lower row of the [concept sheet](reference/warrior-redesign.png) with the [supplied sculpt](reference/warrior-redesign/red-bow-source.png). The olive wool, ivory trim, rust-red trousers, belt pouch and high quiver are all from the sculpt. The [adapter](../../public/assets/README.md#red-bow) paints eyes into the blank sockets, keeps the dark brows and clean-shaven jaw, and masks the hair for individual tints. The same fitted body and quiver remain visible when the archer switches to his sword and Hill’s stepped-cross shield. The sheathed sword and stowed shield appear when he holds the bow.

The [pose study](reference/warrior-redesign/red-bow-poses.png) shows the one-handed carry, march, nocking, draw and release. The sculpt’s short bow had a broken string that ran into the tunic. The fitted stave spans 1.915 m. The string stays anchored at the tips as its centre follows the drawing hand to the cheek. The quiver moves with the chest and the sleeve folds follow the elbows. The inspection and formation versions use 53,035 and 3,853 triangles, including held and stowed equipment and the leader clasp.

[Previous carry](reference/warrior-redesign/red-bow-before-carry.png) · [Previous face](reference/warrior-redesign/red-bow-before-face.png) · [Previous formation](reference/warrior-redesign/red-bow-before-formation.png)

[Carry](reference/warrior-redesign/red-bow-carry.png) · [Front](reference/warrior-redesign/red-bow-front.png) · [Face](reference/warrior-redesign/red-bow-face.png) · [Back](reference/warrior-redesign/red-bow-back.png) · [Draw](reference/warrior-redesign/red-bow-draw.png) · [Aim](reference/warrior-redesign/red-bow-aim.png) · [Formation](reference/warrior-redesign/red-bow-formation.png)

Both assets passed glTF validation without errors or warnings. The production build and 82 battlefield tests passed, including grip, string, sleeve deformation and appearance checks. The [browser test](../../tests/browser/redBow.spec.ts) confirmed the switch from sword to bow, a shot consuming one arrow and both zoom transitions. Green Bow regenerated byte for byte from the shared rig. Local evidence is under `test-results/red-bow/` in `gltf6.log`, `verify6.log`, `browser6.log` and `compat-bow.log`.

## Red Axe

Open the [12v12 spectator view](http://127.0.0.1:5173/?mode=command&arena=skirmish&spectate=1&renderer=webgl) and choose Hill under **View faction**. Select `hill-reserve`, inspect `hill-reserve-4` and choose **Close inspection** for an unobstructed look at the axe. Select `hill-reserve-2` to compare the middle of the line with the previous [inspection](reference/warrior-redesign/red-axe-before-high.png) and [formation](reference/warrior-redesign/red-axe-before-low.png) views.

The [source sculpt](reference/warrior-redesign/red-axe-source.png) preserves the bare head, heavy brow, thick beard, asymmetrical red mantle and broad blade of the [concept sheet](reference/warrior-redesign.png). Both eye sockets were blank and the back of the mantle carried a patch of misplaced leg-wrap texture. The [importer](../../public/assets/README.md#red-axe) paints the eyes under the brow, repairs the wool and maps hair and beard together for the twelve appearance profiles. The concept shows a free offhand. The game equips these axemen with shields, so the offhand carries a 0.90 m round shield with the same stepped cross as Red Pike.

The [pose study](reference/warrior-redesign/red-axe-poses.png) shows idle, guard, block and march above the windup and contact of regular and guarded axe swings. The 0.75 m axe follows the closed fist. Blended weights around the sleeves and hem keep the cloak from stretching toward the blade. The inspection asset has 48,220 triangles including the leader clasp. The formation asset has 3,123.

[Grip](reference/warrior-redesign/red-axe-grip.png) · [Weapon side](reference/warrior-redesign/red-axe-side.png) · [Face](reference/warrior-redesign/red-axe-face.png) · [Front](reference/warrior-redesign/red-axe-front.png) · [Three-quarter view](reference/warrior-redesign/red-axe-three-quarter.png) · [Formation](reference/warrior-redesign/red-axe-formation.png)

Both assets passed glTF validation without errors or warnings. The production build and 78 battlefield tests passed, including checks for a rigid axe grip and stretched edges during block, windup and contact. With longer software rendering timeouts, the Red Axe browser check passed. The Red Pike switch to a Hill axeman and the 200-warrior camera cycle each passed on a separate retry. The regenerated Green Axe, Green Bow and Red Pike models matched their previous files byte for byte. Local logs are under `test-results/red-axe/` in `gltf7.log`, `verify7.log`, `browser8.log`, `pike-final.log`, `dense-final.log` and `compat-*.log`.

## Red Pike

In the [12v12 spectator view](http://127.0.0.1:5173/?mode=command&arena=skirmish&spectate=1&renderer=webgl), set **View faction** to Hill, select `hill-wall` and inspect `hill-wall-8`. Choose **Close inspection** and the front angle to see the spear hand at the end of the line. Compare `hill-wall-1` at both zoom levels with the previous [inspection](reference/warrior-redesign/red-pike-before-high.png) and [formation](reference/warrior-redesign/red-pike-before-low.png) views.

The [supplied sculpt](reference/warrior-redesign/red-pike-source.png) matches the lower-left figure on the [concept sheet](reference/warrior-redesign.png) closely, down to the riveted helmet, ivory edging on the red mantle, leg wraps and stepped cross around the shield boss. The eyes were pale and blank. The [importer](../../public/assets/README.md#red-pike) restores the gaze, evens the beard and reduces discoloration on the cloak. The twelve appearance profiles tint the hair and beard together using the sculpt's chestnut base.

The 2.20 m spear and 0.90 m shield move with the hands. The [pose study](reference/warrior-redesign/red-pike-poses.png) shows idle, guard, block and march above the windup and contact of regular and guarded thrusts. The shield rim moves independently of the sleeve. The cloak remains joined to the tunic and legs, so it follows their movement. The inspection model has 43,598 triangles including the leader clasp and the formation model has 2,552.

[Front](reference/warrior-redesign/red-pike-front.png) · [Face](reference/warrior-redesign/red-pike-face.png) · [Three-quarter view](reference/warrior-redesign/red-pike-three-quarter.png) · [Formation](reference/warrior-redesign/red-pike-formation.png)

Both assets passed glTF validation without errors or warnings. The production build, 74 battlefield tests and the Red Pike browser check passed. The 200-warrior browser check also passed with a fixed source snapshot and longer software WebGL timeouts. It verified the 24-warrior inspection limit and both shadow modes. Local logs are under `test-results/red-pike/` in `gltf.log`, `verify3.log`, `browser4.log` and `dense4.log`.

## Green Sword

For a clear view of the sword hand, open [Messenger Gate](http://127.0.0.1:5173/?mode=command&arena=messenger-gate&renderer=webgl) and choose **Close inspection** on `reed-gate-messenger` in `reed-gate-runner`. To see a leader with the gilt clasp, inspect `reed-reserve-3` in `reed-reserve` in the [12v12 skirmish](http://127.0.0.1:5173/?mode=command&arena=skirmish&renderer=webgl). Switch to **Overlook** to check the reduced model.

The [original sculpt](reference/warrior-redesign/green-sword-source.png) had black and white patches on the helmet and hair, with misplaced fabric, skin and metal across the sword arm, cloak, blade and leg. The [importer](../../public/assets/README.md#green-sword) uses the top-right warrior in the [concept sheet](reference/warrior-redesign.png) as a guide. It retains usable facial detail and the shield emblem, reconstructs the iron nasal helmet, braids, teal wool, woven ochre trim, linen, leather and steel, and bakes new surface maps across the UV seams. The game applies the same twelve appearance profiles as the other Reed warriors.

The inspection model has 43,596 triangles including the leader clasp. The formation version has 2,586. The 0.96 m sword and 0.90 m round shield move with the hands. The [rig study](reference/warrior-redesign/green-sword-poses.png) shows idle, guard, block and march above two stages of each attack. The sculpt joins the cape to the arm and calves. Blended weights soften the pull on the wool, though the cloth under the sword arm still stretches during the swing.

[Three-quarter view](reference/warrior-redesign/green-sword-three-quarter.png) · [Front](reference/warrior-redesign/green-sword-front.png) · [Face](reference/warrior-redesign/green-sword-face.png) · [Grip](reference/warrior-redesign/green-sword-grip.png) · [Shield](reference/warrior-redesign/green-sword-shield.png) · [Leader](reference/warrior-redesign/green-sword-leader.png) · [Formation](reference/warrior-redesign/green-sword-formation.png)

Reed Norse infantry use this model when carrying a sword and shield on foot. A spearman drawing his spare can switch to Green Sword. Dropping it restores the modular kit, which also handles archers with a quiver in melee.

All 30 focused headless tests and the production build passed. The [browser checks](../../tests/browser/warriorArt.spec.ts) passed both the leader zoom cycle and the spear-to-sword transition through disarmament. A separate Messenger Gate run captured five inspection angles. Local logs are `test-results/green-sword/verified5.log`, `test-results/green-sword/browser5.log` and `test-results/green-sword/solo5.log`.

## Green Bow

In the [Archery drill](http://127.0.0.1:5173/?mode=command&arena=ranged&renderer=webgl), select `reed-archers` and inspect `reed-archer-1`. The archer starts with his sword. Order **Shoot visible targets**, run at **1×** until he draws his bow, then choose **Pause** and **Close inspection**. Use **Right side** to see how the drawing hand comes to the cheek.

The [supplied archer](../../public/assets/README.md#green-bow) keeps his embroidered cap, crossed leather straps, wrapped bow grip and high quiver. The cap takes Reed green while the original ochre band stays visible. The twelve appearance profiles vary the hair and lower face within the same sculpt. A gilt clasp marks the leader. The quiver and shield move with the chest, while the sheathed sword hangs from the belt.

The adapter fits the 699,718-triangle static sculpt to the game rig. The inspection and formation versions use 53,272 and 3,880 triangles, including held and stowed equipment and the leader clasp. The bow stays in the forward hand. A new string runs from the stave tips to the moving nock. The game places the arrow on that nock during the draw and the simulation controls its flight. Reed Norse archers keep this body and quiver as they switch between the bow and their standard sword and shield.

[Three-quarter view](reference/warrior-redesign/green-bow-three-quarter.png) · [Front](reference/warrior-redesign/green-bow-front.png) · [Face](reference/warrior-redesign/green-bow-face.png) · [Back](reference/warrior-redesign/green-bow-back.png) · [Grip](reference/warrior-redesign/green-bow-grip.png) · [Full draw](reference/warrior-redesign/green-bow-aiming.png) · [Side view](reference/warrior-redesign/green-bow-aiming-side.png)

The [rig study](reference/warrior-redesign/green-bow-poses.png) shows three views of the carry and a rear view of the march above the nocking, aiming and release poses. It samples the rig under neutral light without the separate in-game arrow.

The [asset and rig checks](../../tests/battlefield/greenPike.test.ts) cover both string attachments, the grip seam, quiver, stowed equipment and draw. The [browser test](../../tests/browser/warriorArt.spec.ts) follows one archer through loading, aiming, release, zoom changes and the return to his sword. All 23 focused headless tests, the Green Bow browser test and the production build passed. Local logs are `test-results/green-bow/verified.log` and `test-results/green-bow/browser8.log`.

## Green Axe

Open [Cliff Hamlet](http://127.0.0.1:5173/?mode=command&arena=cliff-hamlet&renderer=webgl), select a Reed reserve axeman and choose **Close inspection**. The [supplied sculpt](../../public/assets/README.md#green-axe) gives the axeman a fur mantle, swept hair, a bound beard and a wide stance. The twelve profiles vary the hair tint, jaw and beard within that silhouette. The leader wears a gilt clasp.

The 699,722-triangle source has one static mesh. The adapter levels the boots, paints the eyes, restores the fabric below the axe blade and shifts the navy cloak toward Reed teal. It keeps 42,000 textured triangles and adds the roster’s 0.9 m round shield and the clasp for 48,492 triangles in the 5.78 MB inspection file. The 0.75 m axe stays rigid through the palm. The elbow bends to bring the shield up and the weapon arm winds up before the cut. Reed Norse axe-and-shield troops use the fitted sculpt and return to the modular kit when the loadout changes. The simulation owns combat timing, reach and damage.

[Three-quarter view](reference/warrior-redesign/green-axe-three-quarter.png) · [Front](reference/warrior-redesign/green-axe-front.png) · [Face](reference/warrior-redesign/green-axe-face.png) · [Back](reference/warrior-redesign/green-axe-back.png) · [Grip](reference/warrior-redesign/green-axe-grip.png)

The [rig study](reference/warrior-redesign/green-axe-poses.png) shows the imported mesh sampled with the game’s animation player under neutral lighting. The top row shows idle, guard, block and march. The lower row pairs windup and contact for the regular and guarded axe swings.

## Green Pike

The green-cloaked Reed Norse spearman uses the [owner-supplied sculpt](../../public/assets/README.md#green-pike). In a [normal skirmish](http://127.0.0.1:5173/?mode=command&arena=skirmish&renderer=webgl), select a Reed wall spearman and choose **Close inspection**. The folded mantle, iron helmet, wrapped calves, worn reed shield and belted tunic come from the supplied model. The same twelve appearance profiles vary jaw width, beard length and hair color. The continuous beard can be shortened but cannot disappear completely. The leader wears a gilt clasp.

The adapter reduces the 699,912-triangle static sculpt to 42,000 textured triangles before adding the clasp. The inspection file weighs 5.46 MB. It binds the shaft and shield to the hands and keeps their cut edges together through the guard, march, strike and fall. Losing the spear or shield restores the standard modular kit. Combat reach, collision and timing still come from the simulation.

The earlier [leader and squad capture](reference/warrior-redesign/green-pike-leader.png) shows blond patches in the gray and russet beards. The revised tint mask follows the upper beard and moustache in the sculpt's head coordinates. It leaves the visible cheek, lips and collar cord at their original color. Both detail levels reference the same mask, with the formation mesh retaining the mask through simplification. In the 12v12 skirmish, native Chrome on an Apple M5 Max captured matched gray, russet and blond warriors at both detail levels. The inspection GLB changes only the tint indices, and the formation GLB retains the same rig, animation data and detached equipment geometry. [S22b](../../tasks/todo.md#s22b-warrior-model-redesign)

[Close inspection](reference/warrior-redesign/green-pike-close.png) · [Front](reference/warrior-redesign/green-pike-front.png) · [Face](reference/warrior-redesign/green-pike-face.png) · [Grip](reference/warrior-redesign/green-pike-grip.png) · [Spear side](reference/warrior-redesign/green-pike-spear.png) · [Shield side](reference/warrior-redesign/green-pike-shield.png) · [Back](reference/warrior-redesign/green-pike-back.png) · [Leader and squad](reference/warrior-redesign/green-pike-leader.png) · [Reed line](reference/warrior-redesign/green-pike-line.png) · [March](reference/warrior-redesign/green-pike-march.png) · [Previous model](reference/warrior-redesign/skirmish-close.png)

## Norse spearman study

Open the [12v12 inspection view](http://127.0.0.1:5173/?mode=command&arena=skirmish&warriorArt=spearman&renderer=webgl) or the [Shieldwall Drill](http://127.0.0.1:5173/?mode=command&arena=shieldwall&warriorArt=spearman&renderer=webgl) on the local dev server. The camera starts on Reed wall warrior 1. **Warrior angle** offers a face close-up, front, spear side, shield side, back and grip views. Drag to orbit. Close inspection returns to the starting angle. This view uses the same fitted roster as a normal battle. The earlier procedural study and its captures follow.

Valheim is the primary reference for lean proportions and an agile guard. Compare the [character creation silhouette](https://aggronaut.com/2021/02/09/valheim-early-impressions/) with the [armed stance](https://files.vgtimes.com/download/posts/2021-02/thumbs/1613811271_valheim_beginner_tips_tricks_cover.0.webp). The spearman keeps Shieldwall's own iron helmet with a nasal guard, ochre reeds, short teal mantle and linen layers. Narrow lids, a low uneven brow, pronounced cheekbones and a compressed mouth give the face a stern expression. The forearm ridges, opposing thumb, curved fingers and flared tunic are modeled surfaces. The generator bakes contact shading into the body vertices. Hip, knee and ankle rotations plant the guard and release into the shared march. The full roster shares these stance changes and the asymmetric fall. Both hands wrap around vertical grips, with separate mounts behind the shield.

[Face](reference/warrior-redesign/skirmish-face.png) · [Three-quarter](reference/warrior-redesign/skirmish-close.png) · [Front](reference/warrior-redesign/skirmish-front.png) · [Spear side](reference/warrior-redesign/skirmish-spear.png) · [Shield side](reference/warrior-redesign/skirmish-shield.png) · [Back](reference/warrior-redesign/skirmish-back.png) · [Grip](reference/warrior-redesign/skirmish-grip.png) · [Formation](reference/warrior-redesign/skirmish-formation.png) · [March](reference/warrior-redesign/skirmish-march.png)

The [spearman checks](../../tests/browser/spearmanArtPreview.spec.ts) exercise preview routing, selection, angles, movement and the standard drill. The [role captures](../../tests/browser/warriorArt.spec.ts) and [estate inspection](../../tests/browser/frankishEstate.spec.ts) use the regular roster. The Hill capture uses the [spectator skirmish](http://127.0.0.1:5173/?mode=command&arena=skirmish&spectate=1&renderer=webgl) with Hill selected under **View faction**. Verification logs and captures are under `test-results/astra-spearman/`.

The nine procedural files passed asset validation with zero errors and warnings. Including all interchangeable gear, each detailed file contains 53,926–55,854 triangles and each formation file contains 3,376–3,520. The battle selects a subset of that gear. Native GPU performance for the new meshes still needs measurement.

The [appearance tests](../../tests/battlefield/warriorAppearance.test.ts) load both cultures at both detail levels and compare the fitted bodies with the original geometry. The initial appearance pass completed 940 tests and a production build. Seven browser cases passed using the real renderer and battle worker, including a local spectator check of the Hill line. See `variety-validate.log`, `verify-appearance.log` and `variety-browser.log`.

## Earlier first-pass comparison

The Norse captures use the same seeded custom Open Meadow match. The Frankish captures use the opening of Frankish Estate.

| View | Previous kit | Redesigned kit |
| --- | --- | --- |
| Norse formation overview | [Before](reference/warrior-redesign/norse-formation-before.png) | [After](reference/warrior-redesign/norse-formation-after.png) |
| Norse spear leader | [Before](reference/warrior-redesign/norse-leader-before.png) | [After](reference/warrior-redesign/norse-leader-after.png) |
| Norse axemen | [Before](reference/warrior-redesign/norse-axeman-before.png) | [After](reference/warrior-redesign/norse-axeman-after.png) |
| Norse archers | [Before](reference/warrior-redesign/norse-bowman-before.png) | [After](reference/warrior-redesign/norse-bowman-after.png) |
| Frankish sword leader | [Before](reference/warrior-redesign/frankish-leader-before.png) | [After](reference/warrior-redesign/frankish-leader-after.png) |

Asset validation reported zero errors and warnings across eight GLBs, including the shared rig, measured gear spans, and the low-detail Body palette. Five focused browser cases passed, covering close inspection, cloak visibility during a leadership change, arena rendering, and the Frankish asset load. Logs are saved in `test-results/warrior-redesign/`.

## Concept provenance

The concept sheet is an original Shieldwall visual reference made with the built-in ImageGen tool. The [asset records](../../public/assets/README.md) identify each supplied sculpt and the fitting work.

<details>
<summary>ImageGen prompt</summary>

Use case: stylized-concept. Design a premium original 3D game character art-direction sheet for Shieldwall, an early-medieval Norse and Carolingian tactical skirmish game. Landscape canvas, pale warm grey studio backdrop, two rows of four equally sized, clearly separated full-body in-engine-looking stylized 3D characters with their entire weapons visible and no large decorative scenery. Top row Reed Norse, deep cool petrol-teal and ochre over warm grey homespun, iron brow helmet, ochre woven trim, Reed split-stem shield emblem. Bottom row Hill Frankish, warm oxblood, muted green and bone, cloth cap or spangenhelm, longer straight tunic and Hill stepped-cross shield emblem. Roles in the same order within each row: spear infantry with forward round shield and long upright spear; axe fighter with one-handed bearded axe, broad forearms and asymmetrical shoulder layering; light archer with unencumbered shoulders, cap, recognizably curved self bow and a visible back quiver; leader with short angular draped cloak, visible shoulder clasp, sword and round shield. Show each from a slightly elevated three-quarter front view, with relaxed ready stance. Direction: hand-crafted sculptural forms, grounded caricature with slightly amplified head, hands, shoulders and equipment silhouettes, believable human anatomy, braced legs and planted boots. Use fitted tunics with draped folds, layered fabric panels, boot wraps, bold belts, artistically simplified faces with brows and angular noses, subtle hand-painted form shading, matte cloth, warm leather and restrained hammered iron. Strong large-scale shape and color blocks that survive a tactical camera, selected construction details a player sees on zoom, broad soft lighting. Realistic early-medieval materials, ordinary working warriors, no oversized fantasy armor, no horned helmets or glowing elements. Original silhouettes and heraldry. No text, no logos, no watermark. Prioritize a high quality game-ready stylized 3D maquette look.

</details>
