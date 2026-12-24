/** S16 provisional deterministic self-bow calibration, in metres, seconds and fixed ticks. */
export const RANGED_PROFILE = Object.freeze({
  launchSpeedMetersPerSecond: 45,
  minimumAimRangeMeters: 2,
  maximumAimRangeMeters: 80,
  drawTicks: 45,
  aimTicks: 15,
  recoveryTicks: 30,
  switchTicks: 30,
  drawStaminaCost: 0.035,
  releaseStaminaCost: 0.01,
  baseDispersionRadians: 0.02,
  gravityMetersPerSecondSquared: 9.81,
  arrowLifetimeTicks: 360,
  flightSubsteps: 4,
});
