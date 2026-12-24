# Battlefield fire, smoke and local light

`m3-fire-v1` extends ambient weather with up to 64 scenario-authored fuel patches. The Ember Meadow drill shows an exposed line taking burns, withdrawing or breaking, and an opposing commander moving away from a known hot patch. A matched wet variant demonstrates how damp fuel and rainfall suppress ignition. The night variant demonstrates the effect of localized light on sight.

## Fuel and spread

Each patch has a grounded circular footprint, an authored ignition tick when needed, and bounded fuel and moisture fractions. Grass, brush and timber are fictional game material profiles. Grass loses fuel most quickly, brush occupies the middle range, and timber burns longer and supplies more heat and smoke. The engine sorts stable patch identifiers and precomputes nearby neighbors using separation and an unobstructed line through the static geometry. At each active 30 Hz tick, every patch reads the same prior state. Heat from a new flame contributes to other patches starting on the next tick.

Fuel is consumed while a patch burns. Wind biases the heat contributed to downwind neighbors. Rain and wet ground increase fuel moisture, and dry air and wind let it fall. Heat that does not sustain an ignition dissipates. High moisture can extinguish a flame with fuel remaining. A spent patch stays spent. Heat and smoke decay toward zero after a flame fades. Observation, camera changes, time-rate changes and pause leave state untouched until the next active tick. Battle resolution latches the last active fire state.

The coefficients are game calibration. Wind, available fuel and moisture affect fire behavior, with different fuel types responding at different rates. [NWCG wind context](https://www.nwcg.gov/publications/pms425-1/6-general-winds), [NWCG moisture context](https://www.nwcg.gov/publications/pms425-1/11-weather-and-fuel-moisture).

## Injury and response

The heat solver checks a warrior's swept travel and stationary position against the nearby hot patches, accounting for solid cover. The strongest exposure supplies the local danger direction. Sufficient exposure adds to one persistent battle-acquired torso burn through the shared damage commit, in the same tick as any melee and projectile injuries. Authored wounds retain their own histories. Heat can incapacitate a warrior, and the same group revision and casualty handling applies. Normal condition and stamina rules account for the wound. Rest cannot remove it.

A seen nearby fire or felt heat contributes to individual fear. Leadership and companions moderate the effect. A threatened warrior cannot gain safe recovery time, and crossing the existing morale threshold can send the warrior into the ordinary routing system. Escape continues to use checked terrain, pace and separation. AI-controlled groups avoid visible flames by replacing threatened movement with a checked withdrawal or holding where no safe route is available. Player orders can still lead into hidden danger, since validation does not reveal hidden fuel or ignition.

## Sight and presentation

Smoke occupies a bounded rising volume, displaced with the wind. Its optical depth accumulates along a sight ray. Each body sample must clear both static geometry and smoke on that same ray. The terrain cache stores clearance per body sample and rechecks dynamic smoke and light from the current immutable frame. Flame light can raise the recognition range around an illuminated subject in darkness. This effect still requires a clear light path and respects ambient fog, observer facing, terrain and cover. Smoke does not change the path or contact of a released arrow.

Flames may be seen through their own plume. Ordinary targeting and object sight remain subject to smoke along the ray. Smoke and flame have separate observation records, with stable faction-local aliases and current and first-observed ticks. A visible plume edge can be published independently of its hidden source. The UI and renderer create flame, smoke and light only from those permitted effects. The environment reading continues to describe ambient conditions. The [structures design](structures.md) describes the topology changes caused by structural fire damage.
