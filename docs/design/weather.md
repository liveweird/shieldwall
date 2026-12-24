# Ambient weather and night

`m3-weather-v1` extends coordinated terrain traffic with public, tick-stamped ambient conditions. Weather controls visibility, archery dispersion, footing and exertion. Both factions experience the same conditions. The open meadow keeps the same terrain and roster across daylight, a moving rain front and moonlight. Reedwater Ford uses the same weather system in a normal CPU skirmish.

## Timeline and units

Environment definitions begin at battle tick zero and contain up to 24 strictly ordered keyframes within the skirmish time limit. Every keyframe has illuminance in lux, meteorological optical range in metres, rainfall in millimetres per hour, relative humidity as a unit fraction, and horizontal wind components in metres per second. Wind points in the direction the air moves. Forcing interpolates linearly between keyframes and holds the last keyframe. The shared reading advances once before commands on each active battle tick. All movement, attacks, perception and presentation use that tick's reading. Pausing and battle resolution freeze the weather state.

Exposed ground starts at the authored wetness fraction. Rain increases wetness at the hourly rain rate converted to millimetres per second, divided by a provisional 1.5 mm wetting depth and scaled by the remaining capacity. Drying at a baseline 0.0014 per second scales with existing wetness, ambient dryness and wind speed. The integrated fraction stays between zero and one. The footing model uses an effective wetness rounded to 0.02 steps, shared by the authoritative solver, route costs and preview. This keeps incremental rain changes from invalidating search caches every tick. Shorelines and water depth remain authored terrain geometry.

## Movement and sight

Wet grass, earth, mud and stone reduce the dry-land speed factor by up to 18%, 22%, 28% and 13%, respectively. They increase effort by up to 17%, 22%, 35% and 14%. Wading uses the existing depth-based modifiers. The terrain solver accounts for the exposed and submerged portions of each sweep. Rain and drying change traversal as the battle advances. Active routes keep their waypoints until ordinary replanning. New routes and replans use the current terrain cost.

Ambient sight takes the lower of two bounds. The light bound scales the clear 80 m sight limit by the capped logarithm `log10(1 + 400 × lux) / 5`. The haze bound uses 67% of the authored meteorological optical range as a provisional warrior-recognition estimate. Directional facing, eye height, terrain, vegetation and solid cover still determine each sightline. Fog and darkness narrow the personal checks used by target acquisition, witnessed events and projectile visibility. Last-seen positions and timestamps freeze until reacquired. The renderer draws atmosphere and light from the public weather reading and draws enemies from permitted faction observations.

At arrow release, rain up to 35 mm/h adds up to 35% dispersion. Reduced light and haze can add up to 55% and 25%, respectively. The same seed, shooter and release sequence produce the same variation direction. The environment scales its angle while gravity, projectile speed and impact geometry retain their existing rules. After release, arrow visibility follows faction observations.

The coefficients are provisional game calibration. Meteorological optical range describes attenuation for a defined contrast target. Human recognition varies with adaptation and target size, and moonlight varies considerably with phase and conditions. [NOAA visibility observations](https://tidesandcurrents.noaa.gov/publications/VisibilityUserGuide.pdf), [National Park Service night vision](https://home.nps.gov/subjects/nightskies/how-light-works.htm), [Astronomy & Geophysics moonlight measurements](https://academic.oup.com/astrogeo/article/58/1/1.31/2938119).

Snow, local smoke and firelight remain separate mechanics. Ambient forcing supplies the humidity and wind inputs for the fire hazard slice. Local hazards use their own faction-scoped projection.
