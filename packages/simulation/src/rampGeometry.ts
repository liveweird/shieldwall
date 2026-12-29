import type { ArenaObstacle, GroundPointMeters } from '../../contracts/src/index.js';

export interface RampSolid extends ArenaObstacle {
  readonly ramp: {
    readonly axis: 'x' | 'z';
    readonly lowerCoordinate: number;
    readonly upperCoordinate: number;
  };
}

export function isRampSolid(obstacle: ArenaObstacle): obstacle is RampSolid {
  return 'ramp' in obstacle;
}

/** Height on the ramp plane. The obstacle bounds delimit the finite prism. */
export function rampTopElevation(ramp: RampSolid, point: GroundPointMeters): number {
  const { axis, lowerCoordinate, upperCoordinate } = ramp.ramp;
  return (
    (ramp.baseElevationMeters ?? 0) +
    (ramp.heightMeters * (point[axis] - lowerCoordinate)) / (upperCoordinate - lowerCoordinate)
  );
}
