import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  GroundPointMeters,
} from '../../contracts/src/index.js';
import type { TerrainModel } from './terrain.js';
import { footingSnowCoverFraction, footingWetnessFraction } from './environment.js';
import type { NarrowGate } from './traffic.js';
import { INFANTRY_TRAVERSAL_PROFILE, type TerrainTraversalProfile } from './terrainProfiles.js';
import {
  distance,
  expandForFormation,
  insetBounds,
  pointInside,
  segmentEntersBounds,
  STATIC_SAFETY_METERS,
  type MovementPlanningQueries,
  type Segment,
} from './spatial.js';

const COST_EPSILON = 1e-8;
const FOOTPRINT_CACHE_LIMIT = 12;
const EDGE_CACHE_LIMIT = 16_384;
const CONNECTOR_RADIUS_CELLS = 2;
const NEIGHBORS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
] as const;

interface FrontierEntry {
  readonly node: number;
  readonly cost: number;
  readonly estimate: number;
}

function earlier(a: FrontierEntry, b: FrontierEntry): boolean {
  return (
    a.estimate < b.estimate ||
    (a.estimate === b.estimate && (a.cost < b.cost || (a.cost === b.cost && a.node < b.node)))
  );
}

class Frontier {
  private readonly heap: FrontierEntry[] = [];

  push(entry: FrontierEntry): void {
    let index = this.heap.length;
    this.heap.push(entry);
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (!earlier(entry, this.heap[parent])) break;
      this.heap[index] = this.heap[parent];
      index = parent;
    }
    this.heap[index] = entry;
  }

  pop(): FrontierEntry | undefined {
    const first = this.heap[0];
    const last = this.heap.pop();
    if (!last || !this.heap.length) return first;
    let index = 0;
    while (index * 2 + 1 < this.heap.length) {
      let child = index * 2 + 1;
      if (child + 1 < this.heap.length && earlier(this.heap[child + 1], this.heap[child]))
        child += 1;
      if (!earlier(this.heap[child], last)) break;
      this.heap[index] = this.heap[child];
      index = child;
    }
    this.heap[index] = last;
    return first;
  }
}

export interface TerrainNavigationDiagnostics {
  readonly routeCalls: number;
  readonly expandedNodes: number;
  readonly cachedEdgeHits: number;
}

/** Deterministic known-map routes over a bounded lattice and continuous footprint edges. */
export class TerrainNavigation implements MovementPlanningQueries {
  private readonly latticeNodeCount: number;
  private readonly nodeCount: number;
  private readonly actorObstacles: readonly ArenaBoundsMeters[];
  private readonly edgeCaches = new Map<string, Map<number, number>>();
  private routeCalls = 0;
  private expandedNodes = 0;
  private cachedEdgeHits = 0;
  private groundWetnessFraction = 0;
  private snowCoverFraction = 0;

  constructor(
    private readonly model: TerrainModel,
    private readonly obstacles: readonly ArenaObstacle[],
    private readonly profile: TerrainTraversalProfile = INFANTRY_TRAVERSAL_PROFILE,
    private readonly gates: readonly NarrowGate[] = [],
  ) {
    this.latticeNodeCount = model.cellsX * model.cellsZ;
    this.nodeCount = this.latticeNodeCount + gates.length * 2;
    this.actorObstacles = obstacles.map(({ boundsMeters }) =>
      expandForFormation(
        boundsMeters,
        [{ x: 0, z: 0 }],
        profile.radiusMeters + STATIC_SAFETY_METERS,
      ),
    );
  }

  diagnostics(): TerrainNavigationDiagnostics {
    return {
      routeCalls: this.routeCalls,
      expandedNodes: this.expandedNodes,
      cachedEdgeHits: this.cachedEdgeHits,
    };
  }

  setGroundWetness(wetness: number): number {
    const next = footingWetnessFraction(wetness);
    if (next !== this.groundWetnessFraction) {
      this.groundWetnessFraction = next;
      this.edgeCaches.clear();
    }
    return next;
  }

  setSnowDepth(snowDepthMillimeters: number | undefined): number {
    const next = footingSnowCoverFraction(snowDepthMillimeters);
    if (next !== this.snowCoverFraction) {
      this.snowCoverFraction = next;
      this.edgeCaches.clear();
    }
    return next;
  }

  sweepIsClear(sweep: Segment): boolean {
    return (
      this.sweepClearsObstacles(sweep) &&
      this.model.inspectSweep(
        sweep,
        this.profile,
        this.groundWetnessFraction,
        this.snowCoverFraction,
      ).traversable
    );
  }

  sweepClearsObstacles(sweep: Segment): boolean {
    return this.actorObstacles.every((bounds) => !segmentEntersBounds(sweep, bounds));
  }

  route(
    start: GroundPointMeters,
    destination: GroundPointMeters,
    offsets: readonly GroundPointMeters[],
  ): GroundPointMeters[] | undefined {
    this.routeCalls += 1;
    if (!offsets.length) return undefined;
    const allowed = insetBounds(this.model.bounds, offsets, this.profile.radiusMeters);
    if (!pointInside(allowed, start) || !pointInside(allowed, destination)) return undefined;
    const forbidden = this.obstacles.map(({ boundsMeters }) =>
      expandForFormation(boundsMeters, offsets, this.profile.radiusMeters + STATIC_SAFETY_METERS),
    );
    if (forbidden.some((bounds) => pointInside(bounds, destination))) return undefined;

    const cost = (
      from: GroundPointMeters,
      to: GroundPointMeters,
      currentCost?: number,
      incumbentCost?: number,
    ): number | undefined => {
      if (
        !pointInside(allowed, to) ||
        forbidden.some((bounds) => segmentEntersBounds({ from, to }, bounds))
      ) {
        return Number.POSITIVE_INFINITY;
      }
      let slowest = 0;
      for (let index = 0; index < offsets.length; index += 1) {
        const offset = offsets[index];
        const sweepCost = this.model.inspectSweepTravelCost(
          {
            from: { x: from.x + offset.x, z: from.z + offset.z },
            to: { x: to.x + offset.x, z: to.z + offset.z },
          },
          this.profile,
          this.groundWetnessFraction,
          this.snowCoverFraction,
        );
        if (sweepCost === undefined) return Number.POSITIVE_INFINITY;
        slowest = Math.max(slowest, sweepCost);
        if (
          index + 1 < offsets.length &&
          currentCost !== undefined &&
          incumbentCost !== undefined &&
          currentCost + slowest + COST_EPSILON >= incumbentCost
        ) {
          // A remaining suffix makes this non-exact; edgeCost never caches undefined.
          return undefined;
        }
      }
      return slowest;
    };
    const destinationCost = cost(destination, destination)!;
    if (!Number.isFinite(destinationCost)) return undefined;
    const startCost = cost(start, start)!;
    if (!Number.isFinite(startCost)) return undefined;
    const directCost = cost(start, destination)!;
    if (directCost <= distance(start, destination) + COST_EPSILON) {
      return distance(start, destination) <= COST_EPSILON ? [] : [{ ...destination }];
    }

    const routeCost = (route: readonly GroundPointMeters[]) =>
      route.reduce(
        (total, point, index) => total + cost(index ? route[index - 1] : start, point)!,
        0,
      );
    let preferredSpine: GroundPointMeters[] | undefined;
    let preferredCost = Number.POSITIVE_INFINITY;
    let preferredKey = '';
    for (const { passage } of this.gates) {
      if (!passage) continue;
      const axis = passage.lengthwise;
      const [low, high] = passage.mouthMeters;
      const forward = start[axis] <= low[axis] && destination[axis] >= high[axis];
      const reverse = destination[axis] <= low[axis] && start[axis] >= high[axis];
      if (!forward && !reverse) continue;
      const spine = forward ? passage.pathMeters : [...passage.pathMeters].reverse();
      const candidate = [...spine, destination];
      const candidateCost = routeCost(candidate);
      if (
        Number.isFinite(candidateCost) &&
        (candidateCost < preferredCost - COST_EPSILON ||
          (Math.abs(candidateCost - preferredCost) <= COST_EPSILON && passage.key < preferredKey))
      ) {
        preferredCost = candidateCost;
        preferredKey = passage.key;
        preferredSpine = candidate.filter(
          (point, index) => distance(index ? candidate[index - 1] : start, point) > COST_EPSILON,
        );
      }
    }

    const startNode = this.nodeCount;
    const destinationNode = startNode + 1;
    const sourceConnectors = this.connectors(start);
    const destinationConnectors = new Set(this.connectors(destination));
    const gateMouths = this.gateMouths(offsets);
    const point = (node: number): GroundPointMeters =>
      node === startNode
        ? start
        : node === destinationNode
          ? destination
          : node < this.latticeNodeCount
            ? this.center(node)
            : gateMouths[node - this.latticeNodeCount]!;
    const gateConnections = new Map<number, number[]>();
    for (let index = 0; index < gateMouths.length; index += 1) {
      const mouth = gateMouths[index];
      if (!mouth) continue;
      const portalNode = this.latticeNodeCount + index;
      for (const latticeNode of this.connectors(mouth)) {
        const portals = gateConnections.get(latticeNode) ?? [];
        portals.push(portalNode);
        gateConnections.set(latticeNode, portals);
      }
    }
    const cache = this.cacheFor(offsets);
    const edgeCost = (
      from: number,
      to: number,
      currentCost?: number,
      incumbentCost?: number,
    ): number | undefined => {
      if (from >= this.latticeNodeCount || to >= this.latticeNodeCount)
        return cost(point(from), point(to), currentCost, incumbentCost);
      const key = from * this.latticeNodeCount + to;
      const cached = cache.get(key);
      if (cached !== undefined) {
        this.cachedEdgeHits += 1;
        return cached;
      }
      const computed = cost(point(from), point(to), currentCost, incumbentCost);
      if (computed !== undefined && cache.size < EDGE_CACHE_LIMIT) cache.set(key, computed);
      return computed;
    };
    const costs = new Float64Array(this.nodeCount + 2).fill(Number.POSITIVE_INFINITY);
    const predecessors = new Int32Array(this.nodeCount + 2).fill(-1);
    const expanded = new Uint8Array(this.nodeCount + 2);
    const frontier = new Frontier();
    costs[startNode] = 0;
    frontier.push({ node: startNode, cost: 0, estimate: distance(start, destination) });
    if (Number.isFinite(directCost)) {
      costs[destinationNode] = directCost;
      predecessors[destinationNode] = startNode;
      frontier.push({ node: destinationNode, cost: directCost, estimate: directCost });
    }

    for (let entry = frontier.pop(); entry; entry = frontier.pop()) {
      const { node, cost: currentCost } = entry;
      if (expanded[node] || currentCost > costs[node] + COST_EPSILON) continue;
      if (node === destinationNode) break;
      expanded[node] = 1;
      this.expandedNodes += 1;
      const neighbors =
        node === startNode
          ? sourceConnectors
          : node < this.latticeNodeCount
            ? [...this.adjacent(node), ...(gateConnections.get(node) ?? [])]
            : this.portalAdjacent(node, gateMouths);
      if (destinationConnectors.has(node)) neighbors.push(destinationNode);
      // Even a zero-cost edge cannot improve a neighbor already at this bound.
      const minimumCandidate = currentCost + COST_EPSILON;
      for (const next of neighbors) {
        if (expanded[next] || minimumCandidate >= costs[next]) continue;
        const computed = edgeCost(node, next, currentCost, costs[next]);
        if (computed === undefined) continue;
        const candidate = currentCost + computed;
        if (candidate + COST_EPSILON >= costs[next]) continue;
        costs[next] = candidate;
        predecessors[next] = node;
        frontier.push({
          node: next,
          cost: candidate,
          estimate: candidate + distance(point(next), destination),
        });
      }
    }
    if (!Number.isFinite(costs[destinationNode])) return preferredSpine;
    const route = [destinationNode];
    for (let node = predecessors[destinationNode]; node !== startNode; node = predecessors[node]) {
      route.push(node);
    }
    route.push(startNode);
    route.reverse();

    const smoothed: GroundPointMeters[] = [];
    for (let index = 0; index < route.length - 1;) {
      let next = Math.min(route.length - 1, index + 12);
      while (next > index + 1) {
        const replacement = edgeCost(route[index], route[next])!;
        if (replacement <= costs[route[next]] - costs[route[index]] + COST_EPSILON) break;
        next -= 1;
      }
      const waypoint = point(route[next]);
      if (distance(point(route[index]), waypoint) > COST_EPSILON) smoothed.push({ ...waypoint });
      index = next;
    }
    return preferredSpine && preferredCost <= routeCost(smoothed) + COST_EPSILON
      ? preferredSpine
      : smoothed;
  }

  private cacheFor(offsets: readonly GroundPointMeters[]): Map<number, number> {
    const key = JSON.stringify(offsets);
    const cached = this.edgeCaches.get(key);
    if (cached) {
      this.edgeCaches.delete(key);
      this.edgeCaches.set(key, cached);
      return cached;
    }
    if (this.edgeCaches.size >= FOOTPRINT_CACHE_LIMIT) {
      this.edgeCaches.delete(this.edgeCaches.keys().next().value!);
    }
    const next = new Map<number, number>();
    this.edgeCaches.set(key, next);
    return next;
  }

  private center(node: number): GroundPointMeters {
    return {
      x: this.model.bounds.minX + ((node % this.model.cellsX) + 0.5) * this.model.spacingX,
      z:
        this.model.bounds.minZ + (Math.floor(node / this.model.cellsX) + 0.5) * this.model.spacingZ,
    };
  }

  private gateMouths(
    offsets: readonly GroundPointMeters[],
  ): readonly (GroundPointMeters | undefined)[] {
    const margin = this.profile.radiusMeters + STATIC_SAFETY_METERS;
    return this.gates.flatMap((gate) => {
      if (gate.passage) return [undefined, undefined];
      const minLateral =
        gate.lateralMin - Math.min(...offsets.map((offset) => offset[gate.lateral])) + margin;
      const maxLateral =
        gate.lateralMax - Math.max(...offsets.map((offset) => offset[gate.lateral])) - margin;
      if (minLateral > maxLateral + COST_EPSILON) return [undefined, undefined];
      const lateral = (minLateral + maxLateral) / 2;
      const low =
        gate.lengthwiseMin - Math.max(...offsets.map((offset) => offset[gate.lengthwise])) - margin;
      const high =
        gate.lengthwiseMax - Math.min(...offsets.map((offset) => offset[gate.lengthwise])) + margin;
      return [
        { x: gate.lateral === 'x' ? lateral : low, z: gate.lateral === 'z' ? lateral : low },
        { x: gate.lateral === 'x' ? lateral : high, z: gate.lateral === 'z' ? lateral : high },
      ];
    });
  }

  private portalAdjacent(
    node: number,
    mouths: readonly (GroundPointMeters | undefined)[],
  ): number[] {
    const index = node - this.latticeNodeCount;
    const mouth = mouths[index];
    if (!mouth) return [];
    const opposite = index % 2 === 0 ? node + 1 : node - 1;
    return [opposite, ...this.connectors(mouth)];
  }

  private connectors(point: GroundPointMeters): number[] {
    const column = Math.floor((point.x - this.model.bounds.minX) / this.model.spacingX);
    const row = Math.floor((point.z - this.model.bounds.minZ) / this.model.spacingZ);
    const result: number[] = [];
    for (
      let z = Math.max(0, row - CONNECTOR_RADIUS_CELLS);
      z <= Math.min(this.model.cellsZ - 1, row + CONNECTOR_RADIUS_CELLS);
      z += 1
    ) {
      for (
        let x = Math.max(0, column - CONNECTOR_RADIUS_CELLS);
        x <= Math.min(this.model.cellsX - 1, column + CONNECTOR_RADIUS_CELLS);
        x += 1
      ) {
        result.push(z * this.model.cellsX + x);
      }
    }
    return result;
  }

  private adjacent(node: number): number[] {
    const column = node % this.model.cellsX;
    const row = Math.floor(node / this.model.cellsX);
    const result: number[] = [];
    for (const [dx, dz] of NEIGHBORS) {
      const x = column + dx;
      const z = row + dz;
      if (x >= 0 && x < this.model.cellsX && z >= 0 && z < this.model.cellsZ) {
        result.push(z * this.model.cellsX + x);
      }
    }
    return result;
  }
}
