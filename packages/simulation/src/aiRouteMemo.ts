import type { GroundPointMeters } from '../../contracts/src/index.js';
import type { MovementPlanningQueries } from './spatial.js';

export const AI_DECISION_INTERVAL_TICKS = 10;

type StoredRoute = GroundPointMeters[] | undefined;

interface Snapshot {
  readonly navigation: MovementPlanningQueries;
  readonly routes: Map<string, StoredRoute>;
  readonly tick: number;
  readonly wetness: number;
}

function numberKey(value: number): string {
  return Object.is(value, -0) ? '-0' : String(value);
}

function pointKey(point: GroundPointMeters): string {
  return `${numberKey(point.x)},${numberKey(point.z)}`;
}

function routeKey(
  start: GroundPointMeters,
  destination: GroundPointMeters,
  offsets: readonly GroundPointMeters[],
): string {
  return `${pointKey(start)}|${pointKey(destination)}|${offsets.map(pointKey).join(';')}`;
}

function copyRoute(route: StoredRoute): StoredRoute {
  return route?.map((point) => ({ ...point }));
}

/** One faction controller's previous-decision route snapshot. */
export class AiRouteMemo {
  private completed?: Snapshot;
  private pending?: Snapshot;

  beginDecision(
    navigation: MovementPlanningQueries,
    wetness: number,
    tick: number,
  ): MovementPlanningQueries {
    const previous =
      this.completed?.navigation === navigation &&
      Object.is(this.completed.wetness, wetness) &&
      tick - this.completed.tick === AI_DECISION_INTERVAL_TICKS
        ? this.completed.routes
        : undefined;
    const pending: Snapshot = { navigation, routes: new Map(), tick, wetness };
    this.pending = pending;
    return {
      sweepIsClear: (sweep) => navigation.sweepIsClear(sweep),
      route: (start, destination, offsets) => {
        const key = routeKey(start, destination, offsets);
        if (previous?.has(key)) {
          const hit = previous.get(key);
          pending.routes.set(key, hit);
          return copyRoute(hit);
        }
        const route = navigation.route(start, destination, offsets);
        pending.routes.set(key, copyRoute(route));
        return route;
      },
    };
  }

  completeDecision(hasDecision: boolean): void {
    this.completed = hasDecision ? this.pending : undefined;
    this.pending = undefined;
  }

  clear(): void {
    this.completed = undefined;
    this.pending = undefined;
  }
}
