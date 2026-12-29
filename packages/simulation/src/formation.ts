import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  FormationSpec,
  GroundPointMeters,
} from '../../contracts/src/index.js';
import { TICK_HZ } from '../../contracts/src/index.js';
import { formationRankWidths } from './formationRanks.js';
import { GROUP_SPEED_METERS_PER_SECOND } from './movement.js';
import {
  CHARACTER_RADIUS_METERS,
  distance,
  segmentsWithinDistance,
  staticSweepIsClear,
  type MovementPlanningQueries,
} from './spatial.js';

const MAXIMUM_STEP_METERS = GROUP_SPEED_METERS_PER_SECOND / TICK_HZ;
const MINIMUM_MEMBER_DISTANCE = CHARACTER_RADIUS_METERS * 2;
const EXPANDED_MEMBER_DISTANCE = 1;
const MAXIMUM_EXPANSION_SCALE = 1.5625;

interface FormationMember {
  readonly entityId: string;
  readonly position: GroundPointMeters;
}

interface FormationStage {
  readonly from: readonly GroundPointMeters[];
  readonly to: readonly GroundPointMeters[];
  readonly ticks: number;
}

/** Mutable progression state for one prevalidated formation change. */
export interface FormationPlan {
  readonly offsets: GroundPointMeters[];
  readonly stages: readonly FormationStage[];
  stageIndex: number;
  acceptedTicks: number;
}

function finitePoint(point: GroundPointMeters): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function clean(value: number): number {
  return Math.abs(value) < 1e-12 ? 0 : value;
}

function stageIsClear(
  from: readonly GroundPointMeters[],
  to: readonly GroundPointMeters[],
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  planning?: MovementPlanningQueries,
): boolean {
  for (let index = 0; index < from.length; index += 1) {
    if (
      !staticSweepIsClear({ from: from[index], to: from[index] }, arena, obstacles, planning) ||
      !staticSweepIsClear({ from: from[index], to: to[index] }, arena, obstacles, planning)
    )
      return false;
    for (let other = index + 1; other < from.length; other += 1) {
      if (
        segmentsWithinDistance(
          { from: from[index], to: to[index] },
          { from: from[other], to: to[other] },
          MINIMUM_MEMBER_DISTANCE,
        )
      )
        return false;
    }
  }
  return true;
}

function staticStageIsClear(
  from: readonly GroundPointMeters[],
  to: readonly GroundPointMeters[],
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  planning?: MovementPlanningQueries,
): boolean {
  return from.every(
    (point, index) =>
      staticSweepIsClear({ from: point, to: point }, arena, obstacles, planning) &&
      staticSweepIsClear({ from: point, to: to[index] }, arena, obstacles, planning),
  );
}

function createStage(
  from: readonly GroundPointMeters[],
  to: readonly GroundPointMeters[],
): FormationStage | undefined {
  let maximumDistance = 0;
  for (let index = 0; index < from.length; index += 1)
    maximumDistance = Math.max(maximumDistance, distance(from[index], to[index]));
  if (maximumDistance === 0) return undefined;
  return {
    from: from.map((point) => ({ ...point })),
    to: to.map((point) => ({ ...point })),
    ticks: Math.ceil(maximumDistance / MAXIMUM_STEP_METERS),
  };
}

function actualCentroid(points: readonly GroundPointMeters[]): GroundPointMeters {
  let x = 0;
  let z = 0;
  for (const point of points) {
    x += point.x;
    z += point.z;
  }
  return { x: x / points.length, z: z / points.length };
}

function minimumPairDistance(points: readonly GroundPointMeters[]): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (let left = 0; left < points.length; left += 1)
    for (let right = left + 1; right < points.length; right += 1)
      minimum = Math.min(minimum, distance(points[left], points[right]));
  return minimum;
}

function expandedPositions(points: readonly GroundPointMeters[]): GroundPointMeters[] | undefined {
  const minimumDistance = minimumPairDistance(points);
  if (!Number.isFinite(minimumDistance) || minimumDistance < MINIMUM_MEMBER_DISTANCE - 1e-9)
    return undefined;
  const scale = Math.min(
    MAXIMUM_EXPANSION_SCALE,
    Math.max(1, EXPANDED_MEMBER_DISTANCE / minimumDistance),
  );
  if (scale <= 1) return undefined;
  const centroid = actualCentroid(points);
  return points.map((point) => ({
    x: centroid.x + (point.x - centroid.x) * scale,
    z: centroid.z + (point.z - centroid.z) * scale,
  }));
}

function buildPlan(
  members: readonly FormationMember[],
  destinationCentroid: GroundPointMeters,
  offsets: readonly GroundPointMeters[],
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  planning?: MovementPlanningQueries,
): FormationPlan | undefined {
  if (
    members.length === 0 ||
    offsets.length !== members.length ||
    !finitePoint(destinationCentroid) ||
    members.some((member) => !finitePoint(member.position)) ||
    offsets.some((offset) => !finitePoint(offset))
  )
    return undefined;

  const starts = members.map((member) => ({ ...member.position }));
  const targets = offsets.map((offset) => ({
    x: destinationCentroid.x + offset.x,
    z: destinationCentroid.z + offset.z,
  }));
  if (!staticStageIsClear(starts, targets, arena, obstacles, planning)) return undefined;

  let stages: FormationStage[];
  if (stageIsClear(starts, targets, arena, obstacles, planning)) {
    const direct = createStage(starts, targets);
    stages = direct === undefined ? [] : [direct];
  } else {
    const expanded = expandedPositions(starts);
    if (
      expanded === undefined ||
      !stageIsClear(starts, expanded, arena, obstacles, planning) ||
      !stageIsClear(expanded, targets, arena, obstacles, planning)
    )
      return undefined;
    const expansionStage = createStage(starts, expanded);
    const targetStage = createStage(expanded, targets);
    stages = [expansionStage, targetStage].filter(
      (stage): stage is FormationStage => stage !== undefined,
    );
  }

  return {
    offsets: offsets.map((offset) => ({ ...offset })),
    stages,
    stageIndex: 0,
    acceptedTicks: 0,
  };
}

export function usesExplicitFormationRanks(spec: FormationSpec): boolean {
  return spec.rankCount !== undefined || spec.shape !== undefined;
}

export function validFormationRanks(spec: FormationSpec, memberCount: number): boolean {
  if (!usesExplicitFormationRanks(spec)) return true;
  const ranks = spec.rankCount;
  if (ranks === undefined || !Number.isInteger(ranks) || ranks < 1 || ranks > memberCount)
    return false;
  if (
    spec.shape === 'wedge' &&
    (ranks < 2 || ranks === memberCount || spec.stance === 'shieldwall')
  )
    return false;
  return spec.filesPerRank === Math.max(...formationRankWidths(memberCount, ranks, spec.shape));
}

/** Recompute rank widths when planning with fewer active members or retaining survivors. */
export function formationForRoster(spec: FormationSpec, memberCount: number): FormationSpec {
  const { rankCount, shape, ...base } = spec;
  if (rankCount === undefined)
    return { ...base, filesPerRank: Math.min(base.filesPerRank, memberCount) };
  if (shape === 'wedge' && memberCount < 3)
    return { ...base, filesPerRank: memberCount, rankCount: 1 };
  const ranks = Math.min(rankCount, shape === 'wedge' ? memberCount - 1 : memberCount);
  return {
    ...base,
    filesPerRank: Math.max(...formationRankWidths(memberCount, ranks, shape)),
    rankCount: ranks,
    ...(shape ? { shape } : {}),
  };
}

function formationSlots(memberCount: number, spec: FormationSpec): GroundPointMeters[] | undefined {
  if (
    !Number.isInteger(spec.filesPerRank) ||
    spec.filesPerRank <= 0 ||
    !Number.isFinite(spec.facingRadians) ||
    !validFormationRanks(spec, memberCount)
  )
    return undefined;
  const files = Math.min(memberCount, spec.filesPerRank);
  const isShieldwall = spec.stance === 'shieldwall';
  const lateralPitchMeters = isShieldwall ? 0.75 : 1;
  const rankPitchMeters = 1;
  const lateral = { x: Math.cos(spec.facingRadians), z: -Math.sin(spec.facingRadians) };
  const forward = { x: Math.sin(spec.facingRadians), z: Math.cos(spec.facingRadians) };
  const slots: GroundPointMeters[] = [];
  const widths =
    spec.rankCount === undefined
      ? Array.from({ length: Math.ceil(memberCount / files) }, (_, rank) =>
          Math.min(files, memberCount - rank * files),
        )
      : formationRankWidths(memberCount, spec.rankCount, spec.shape);
  for (const [rank, count] of widths.entries()) {
    for (let file = 0; file < count; file += 1) {
      const lateralMeters = (file - (count - 1) / 2) * lateralPitchMeters;
      slots.push({
        x: lateral.x * lateralMeters - forward.x * rank * rankPitchMeters,
        z: lateral.z * lateralMeters - forward.z * rank * rankPitchMeters,
      });
    }
  }
  const centroid = actualCentroid(slots);
  return slots.map((slot) => ({
    x: clean(slot.x - centroid.x),
    z: clean(slot.z - centroid.z),
  }));
}

/** Deterministic cubic minimum-cost assignment from member rows to slot columns. */
function minimumCostAssignment(costs: readonly (readonly number[])[]): number[] {
  const size = costs.length;
  const rowPotential = Array<number>(size + 1).fill(0);
  const columnPotential = Array<number>(size + 1).fill(0);
  const matchedRow = Array<number>(size + 1).fill(0);
  const previousColumn = Array<number>(size + 1).fill(0);

  for (let row = 1; row <= size; row += 1) {
    matchedRow[0] = row;
    const minimum = Array<number>(size + 1).fill(Number.POSITIVE_INFINITY);
    const used = Array<boolean>(size + 1).fill(false);
    let column = 0;
    do {
      used[column] = true;
      const currentRow = matchedRow[column];
      let delta = Number.POSITIVE_INFINITY;
      let nextColumn = 0;
      for (let candidate = 1; candidate <= size; candidate += 1) {
        if (used[candidate]) continue;
        const reduced =
          costs[currentRow - 1][candidate - 1] -
          rowPotential[currentRow] -
          columnPotential[candidate];
        if (reduced < minimum[candidate]) {
          minimum[candidate] = reduced;
          previousColumn[candidate] = column;
        }
        if (minimum[candidate] < delta) {
          delta = minimum[candidate];
          nextColumn = candidate;
        }
      }
      for (let candidate = 0; candidate <= size; candidate += 1) {
        if (used[candidate]) {
          rowPotential[matchedRow[candidate]] += delta;
          columnPotential[candidate] -= delta;
        } else {
          minimum[candidate] -= delta;
        }
      }
      column = nextColumn;
    } while (matchedRow[column] !== 0);
    do {
      const prior = previousColumn[column];
      matchedRow[column] = matchedRow[prior];
      column = prior;
    } while (column !== 0);
  }

  const assignment = Array<number>(size);
  for (let column = 1; column <= size; column += 1) assignment[matchedRow[column] - 1] = column - 1;
  return assignment;
}

export function createFormationPlan(
  members: readonly FormationMember[],
  centroid: GroundPointMeters,
  spec: FormationSpec,
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  planning?: MovementPlanningQueries,
): FormationPlan | undefined {
  if (members.length === 0 || !finitePoint(centroid)) return undefined;
  const slots = formationSlots(members.length, spec);
  if (slots === undefined) return undefined;
  const targets = slots.map((offset) => ({ x: centroid.x + offset.x, z: centroid.z + offset.z }));
  const memberIndices = members
    .map((_, index) => index)
    .sort(
      (left, right) =>
        (members[left].entityId < members[right].entityId
          ? -1
          : members[left].entityId > members[right].entityId
            ? 1
            : 0) || left - right,
    );
  const costs = memberIndices.map((memberIndex) =>
    targets.map((target) => {
      const member = members[memberIndex];
      const dx = member.position.x - target.x;
      const dz = member.position.z - target.z;
      return dx * dx + dz * dz;
    }),
  );
  if (costs.some((row) => row.some((cost) => !Number.isFinite(cost)))) return undefined;
  const sortedAssignment = minimumCostAssignment(costs);
  const assignedOffsets = Array<GroundPointMeters>(members.length);
  for (let sortedIndex = 0; sortedIndex < memberIndices.length; sortedIndex += 1)
    assignedOffsets[memberIndices[sortedIndex]] = slots[sortedAssignment[sortedIndex]];
  return buildPlan(members, centroid, assignedOffsets, arena, obstacles, planning);
}

/** Plan toward already-assigned offsets without reassigning members to slots. */
export function createFormationPlanFromOffsets(
  members: readonly FormationMember[],
  destinationCentroid: GroundPointMeters,
  offsets: readonly GroundPointMeters[],
  arena: ArenaBoundsMeters,
  obstacles: readonly ArenaObstacle[],
  planning?: MovementPlanningQueries,
): FormationPlan | undefined {
  return buildPlan(members, destinationCentroid, offsets, arena, obstacles, planning);
}

/** Limit common interpolation progress by each member's remaining travel allowance. */
export function formationTempo(plan: FormationPlan, stepLimitsMeters: readonly number[]): number {
  const stage = plan.stages[plan.stageIndex];
  if (!stage) return 1;
  let tempo = 1;
  for (let index = 0; index < stage.from.length; index += 1) {
    const pathLength = distance(stage.from[index], stage.to[index]);
    if (pathLength > 0)
      tempo = Math.min(tempo, (stepLimitsMeters[index] * stage.ticks) / pathLength);
  }
  return tempo;
}

/** Return the next synchronized candidate positions without advancing plan state. */
export function nextFormationStep(
  plan: FormationPlan,
  tickFraction = 1,
): readonly GroundPointMeters[] | undefined {
  const stage = plan.stages[plan.stageIndex];
  if (stage === undefined) return undefined;
  const nextTick = plan.acceptedTicks + tickFraction;
  if (nextTick >= stage.ticks) return stage.to.map((point) => ({ ...point }));
  const progress = nextTick / stage.ticks;
  return stage.from.map((point, index) => ({
    x: point.x + (stage.to[index].x - point.x) * progress,
    z: point.z + (stage.to[index].z - point.z) * progress,
  }));
}

/** Commit one previously returned candidate and report whether the plan is complete. */
export function acceptFormationStep(plan: FormationPlan, tickFraction = 1): boolean {
  const stage = plan.stages[plan.stageIndex];
  if (stage === undefined) return true;
  plan.acceptedTicks += tickFraction;
  if (plan.acceptedTicks >= stage.ticks) {
    plan.stageIndex += 1;
    plan.acceptedTicks = 0;
  }
  return plan.stageIndex >= plan.stages.length;
}
