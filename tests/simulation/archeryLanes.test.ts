import { expect, it, vi } from 'vitest';
import type {
  ArenaObstacle,
  EnemyContact,
  FactionObservation,
  LivingEntity,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import {
  createBattleVisibilityGeometry,
  createVisualFrame,
  type VisualFrame,
} from '../../packages/simulation/src/perception.js';
import { RangedCombat } from '../../packages/simulation/src/ranged.js';
import {
  friendlyBlocksArrowLane,
  nominalArrowLane,
  preferredClearArrowTarget,
} from '../../packages/simulation/src/rangedLane.js';
import { RANGED_PROFILE } from '../../packages/simulation/src/rangedProfiles.js';
import {
  STRUCTURES_RULESET_ID,
  STRUCTURES_V3_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

const geometry = createBattleVisibilityGeometry([]);
const noContacts = new Map<string, readonly EnemyContact[]>();
const noMelee = new Set<string>();
const openLaneWorld = { obstaclesForFaction: () => [] };

function warrior(entityId: string, factionId: string, x: number, z: number): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians: factionId === 'reed' ? 0 : Math.PI,
    equipment: { weaponProfileId: 'norse-sword', shieldProfileId: 'norse-round-shield' },
    condition: { stamina: 1, morale: 0.9, wounds: [], bloodLossFraction: 0, incapacitated: false },
    moraleState: { status: 'steady', changedTick: 0, leaderInfluence: 0, support: 1 },
    meleeState: { phase: 'ready', phaseStartedTick: 0 },
  };
}

function archer(entityId: string, x: number): LivingEntity {
  const entity = warrior(entityId, 'reed', x, 0);
  entity.equipment!.ranged = {
    bowProfileId: 'norse-yew-bow',
    arrowProfileId: 'norse-iron-arrow',
    quiverProfileId: 'norse-quiver',
  };
  entity.ammunition = { arrowsRemaining: 3 };
  return entity;
}

function lowScreen(x: number): ArenaObstacle {
  return {
    obstacleId: 'low-screen',
    boundsMeters: { minX: x - 0.4, maxX: x + 0.4, minZ: 9.5, maxZ: 10.5 },
    heightMeters: 1.35,
  };
}

function enemyContact(
  entityId: string,
  x: number,
  z: number,
  observedTick: number,
  visibility: EnemyContact['visibility'] = 'visible',
): EnemyContact {
  return {
    entityId,
    observedTick,
    visibility,
    positionMeters: { x, y: 0, z },
    meleeState: { phase: 'ready', phaseStartedTick: 0 },
  };
}

function readyBows(combat: RangedCombat, entities: LivingEntity[], shootIds: ReadonlySet<string>) {
  const readyTick = 1 + RANGED_PROFILE.switchTicks;
  combat.initialize(entities);
  combat.prepareEquipment(1, entities, shootIds, noMelee);
  combat.prepareEquipment(readyTick, entities, shootIds, noMelee);
  return readyTick;
}

function aimEndTick(
  combat: RangedCombat,
  entities: LivingEntity[],
  shootIds: ReadonlySet<string>,
  shooter: LivingEntity,
  sightGeometry = geometry,
): number {
  const drawing = shooter.rangedState;
  if (drawing?.phase !== 'drawing') throw new Error('Expected the archer to start drawing.');
  const tick = drawing.phaseEndsTick;
  const sight = createVisualFrame(tick, entities, sightGeometry);
  expect(combat.resolveDueReleases(tick, entities, shootIds, noContacts, sight)).toEqual([]);
  const endTick = tick + RANGED_PROFILE.aimTicks;
  expect(shooter.rangedState).toMatchObject({ phase: 'aiming', phaseEndsTick: endTick });
  return endTick;
}

function observeGroup(
  archers: LivingEntity[],
  allies: LivingEntity[],
  sight: VisualFrame,
  obstacles: ArenaObstacle[] = [],
): FactionObservation {
  return {
    schemaVersion: 1,
    battleId: 'split-lane',
    scenarioId: 'split-lane',
    rulesetId: STRUCTURES_RULESET_ID,
    factionId: 'reed',
    tick: 1,
    tickHz: 30,
    arenaBoundsMeters: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    ownEntities: [...archers, ...allies],
    ownGroups: [
      {
        groupId: 'reed-bows',
        revision: 1,
        memberIds: archers.map(({ entityId }) => entityId),
        activeOrder: { kind: 'hold' },
      },
    ],
    enemyContacts: [...sight.contactsForFaction('reed')],
    projectiles: [],
    obstacles,
  };
}

it('allows group Shoot when the first archer is screened and only the other archer releases', () => {
  const screened = archer('archer-a-screened', 4);
  const clear = archer('archer-b-clear', -4);
  const screen = warrior('reed-screen', 'reed', 2, 10);
  const preferred = warrior('hill-preferred', 'hill', 0, 20);
  const alternate = warrior('hill-alternate', 'hill', 8, 24);
  const entities = [clear, screened, screen, preferred, alternate];
  const sight = createVisualFrame(1, entities, geometry);
  expect(sight.canSeeEntity(screened.entityId, preferred.entityId)).toBe(true);
  expect(sight.canSeeEntity(screened.entityId, alternate.entityId)).toBe(true);
  const observation = observeGroup([clear, screened], [screen], sight);
  const before = decideAi(observation, createAiCommanderState(), []);
  expect(before.decisions[0].candidates.find(({ action }) => action === 'shoot')?.feasible).toBe(
    false,
  );

  observation.rulesetId = STRUCTURES_V3_RULESET_ID;
  const after = decideAi(observation, createAiCommanderState(), []);
  expect(after.commands).toHaveLength(1);
  expect(after.commands[0]).toMatchObject({ groupId: 'reed-bows', order: { kind: 'shoot' } });
  const secondScreen = warrior('reed-second-screen', 'reed', -2, 10);
  const allScreened = decideAi(
    { ...observation, ownEntities: [...observation.ownEntities, secondScreen] },
    createAiCommanderState(),
    [],
  );
  expect(allScreened.commands.some(({ order }) => order.kind === 'shoot')).toBe(false);

  const combat = new RangedCombat(724_631, openLaneWorld);
  const shootIds = new Set(observation.ownGroups[0].memberIds);
  const tick = readyBows(combat, entities, shootIds);
  const drawSight = createVisualFrame(tick, entities, geometry);
  combat.acquireAttacks(tick, entities, shootIds, noContacts, drawSight);
  expect(screened.rangedState?.phase).toBe('ready');
  expect(screened.condition?.stamina).toBe(1);
  const releaseTick = aimEndTick(combat, entities, shootIds, clear);
  const launches = combat.resolveDueReleases(
    releaseTick,
    entities,
    shootIds,
    noContacts,
    createVisualFrame(releaseTick, entities, geometry),
  );
  expect(launches.map(({ shooterId }) => shooterId)).toEqual([clear.entityId]);
  expect(clear.ammunition?.arrowsRemaining).toBe(2);
  expect(screened.ammunition?.arrowsRemaining).toBe(3);
});

it('screens a visible target behind a low known obstacle for both the AI and individual draw', () => {
  const screened = archer('archer-a-screened', 4);
  const clear = archer('archer-b-clear', -4);
  const target = warrior('hill-target', 'hill', 0, 20);
  const entities = [clear, screened, target];
  const obstacle = lowScreen(2);
  const knownWorld = { obstaclesForFaction: () => [obstacle] };
  const sightGeometry = createBattleVisibilityGeometry([obstacle]);
  const sight = createVisualFrame(1, entities, sightGeometry);
  expect(sight.canSeeEntity(screened.entityId, target.entityId)).toBe(true);
  const observation = observeGroup([clear, screened], [], sight, [obstacle]);
  const legacy = decideAi(observation, createAiCommanderState(), []);
  expect(legacy.commands.some(({ order }) => order.kind === 'shoot')).toBe(false);
  observation.rulesetId = STRUCTURES_V3_RULESET_ID;
  const individual = decideAi(observation, createAiCommanderState(), []);
  expect(individual.commands[0]).toMatchObject({ groupId: 'reed-bows', order: { kind: 'shoot' } });

  const combat = new RangedCombat(724_631, knownWorld);
  const shootIds = new Set(observation.ownGroups[0].memberIds);
  const tick = readyBows(combat, entities, shootIds);
  const drawSight = createVisualFrame(tick, entities, sightGeometry);
  combat.acquireAttacks(tick, entities, shootIds, noContacts, drawSight);
  expect(screened.rangedState?.phase).toBe('ready');
  expect(screened.condition?.stamina).toBe(1);
  const releaseTick = aimEndTick(combat, entities, shootIds, clear, sightGeometry);
  const releases = combat.resolveDueReleases(
    releaseTick,
    entities,
    shootIds,
    noContacts,
    createVisualFrame(releaseTick, entities, sightGeometry),
  );
  expect(releases.map(({ shooterId }) => shooterId)).toEqual([clear.entityId]);
  expect(screened.ammunition?.arrowsRemaining).toBe(3);
});

it('chooses the same farther clear target after an unseen removal of nearby cover', () => {
  const shooter = archer('archer', 0);
  const near = warrior('hill-near', 'hill', 0, 12);
  const far = warrior('hill-far', 'hill', 8, 20);
  const entities = [shooter, near, far];
  const knownObstacle: ArenaObstacle = {
    obstacleId: 'stale-cover',
    boundsMeters: { minX: -0.5, maxX: 0.5, minZ: 5.5, maxZ: 6.5 },
    heightMeters: 2.5,
  };
  const physicalSight = createVisualFrame(1, entities, geometry);
  const knownSight = createVisualFrame(
    1,
    entities,
    createBattleVisibilityGeometry([knownObstacle]),
  );
  expect(physicalSight.canSeeEntity(shooter.entityId, near.entityId)).toBe(true);
  expect(knownSight.canSeeEntity(shooter.entityId, near.entityId)).toBe(false);
  expect(knownSight.canSeeEntity(shooter.entityId, far.entityId)).toBe(true);
  const observation = observeGroup([shooter], [], physicalSight, [knownObstacle]);
  observation.rulesetId = STRUCTURES_V3_RULESET_ID;
  const decision = decideAi(observation, createAiCommanderState(), []);
  expect(decision.commands[0]).toMatchObject({ order: { kind: 'shoot' } });
  expect(decision.state.groups[0].targetId).toBe(far.entityId);

  const combat = new RangedCombat(724_631, { obstaclesForFaction: () => [knownObstacle] });
  const shootIds = new Set([shooter.entityId]);
  const tick = readyBows(combat, entities, shootIds);
  const drawSight = createVisualFrame(tick, entities, geometry);
  combat.acquireAttacks(tick, entities, shootIds, noContacts, drawSight);
  expect(shooter.rangedState?.phase).toBe('drawing');
  expect(shooter.facingRadians).toBeGreaterThan(0);
  const releaseTick = aimEndTick(combat, entities, shootIds, shooter);
  expect(shooter.facingRadians).toBeCloseTo(Math.atan2(8, 20), 10);
  const releaseSight = createVisualFrame(releaseTick, entities, geometry);
  expect(
    combat.resolveDueReleases(releaseTick, entities, shootIds, noContacts, releaseSight),
  ).toHaveLength(1);
});

it.each(['ally', 'known obstacle'] as const)(
  'cancels a v3 release screened by a %s without spending ammo or release stamina',
  (blocker) => {
    const obstacles = blocker === 'known obstacle' ? [lowScreen(0)] : [];
    const sightGeometry = createBattleVisibilityGeometry(obstacles);
    const knownWorld = {
      obstaclesForFaction: (factionId: string) => (factionId === 'reed' ? obstacles : []),
    };
    for (const screenLanes of [false, true]) {
      const shooter = archer('archer', blocker === 'ally' ? 0 : 4);
      const screen = warrior('reed-screen', 'reed', 3, 10);
      const target = warrior('hill-target', 'hill', 0, 20);
      const entities = [shooter, screen, target];
      const shootIds = new Set([shooter.entityId]);
      const combat = new RangedCombat(724_631, screenLanes ? knownWorld : undefined);
      const tick = readyBows(combat, entities, shootIds);
      const drawSight = createVisualFrame(tick, entities, sightGeometry);
      combat.acquireAttacks(tick, entities, shootIds, noContacts, drawSight);
      const releaseTick = aimEndTick(combat, entities, shootIds, shooter, sightGeometry);
      const staminaBeforeRelease = shooter.condition!.stamina;
      if (blocker === 'ally') screen.positionMeters.x = 0;
      else shooter.positionMeters.x = 0;
      const sight = createVisualFrame(releaseTick, entities, sightGeometry);
      expect(sight.canSeeEntity(shooter.entityId, target.entityId)).toBe(true);
      const launches = combat.resolveDueReleases(
        releaseTick,
        entities,
        shootIds,
        noContacts,
        sight,
      );

      expect(shooter.rangedState).toEqual({
        phase: 'recovery',
        phaseStartedTick: releaseTick,
        phaseEndsTick: releaseTick + RANGED_PROFILE.recoveryTicks,
      });
      if (screenLanes) {
        expect(launches).toEqual([]);
        expect(shooter.ammunition?.arrowsRemaining).toBe(3);
        expect(shooter.condition?.stamina).toBe(staminaBeforeRelease);
      } else {
        expect(launches).toHaveLength(1);
        expect(shooter.ammunition?.arrowsRemaining).toBe(2);
      }
    }
  },
);

it('uses the same pre-turn ally pose at draw regardless of the ordering of shooter IDs', () => {
  for (const turnerFirst of [true, false]) {
    const shooter = archer(turnerFirst ? 'archer-b' : 'archer-a', 0);
    const turner = archer(turnerFirst ? 'archer-a' : 'archer-b', 0.44);
    turner.positionMeters.z = 8;
    turner.facingRadians = (7 * Math.PI) / 4;
    const target = warrior('hill-target', 'hill', 0, 20);
    const entities = [shooter, turner, target];
    const shootIds = new Set([shooter.entityId, turner.entityId]);
    const combat = new RangedCombat(724_631, openLaneWorld);
    const tick = readyBows(combat, entities, shootIds);
    const nominal = nominalArrowLane(shooter.positionMeters, target.positionMeters);
    expect(friendlyBlocksArrowLane(nominal, shooter, [turner])).toBe(false);
    const sight = createVisualFrame(tick, entities, geometry);
    combat.acquireAttacks(tick, entities, shootIds, noContacts, sight);

    expect(turner.rangedState?.phase).toBe('drawing');
    expect(friendlyBlocksArrowLane(nominal, shooter, [turner])).toBe(true);
    expect(shooter.rangedState?.phase).toBe('drawing');
    expect(shooter.ammunition?.arrowsRemaining).toBe(3);
  }
});

it('uses the same pre-turn ally pose at release regardless of the ordering of shooter IDs', () => {
  for (const turnerFirst of [true, false]) {
    const shooter = archer(turnerFirst ? 'archer-b' : 'archer-a', 0);
    const turner = archer(turnerFirst ? 'archer-a' : 'archer-b', 3);
    turner.positionMeters.z = 8;
    const target = warrior('hill-target', 'hill', 0, 20);
    const entities = [shooter, turner, target];
    const shootIds = new Set([shooter.entityId, turner.entityId]);
    const combat = new RangedCombat(724_631, openLaneWorld);
    const tick = readyBows(combat, entities, shootIds);
    const drawSight = createVisualFrame(tick, entities, geometry);
    combat.acquireAttacks(tick, entities, shootIds, noContacts, drawSight);
    const releaseTick = aimEndTick(combat, entities, shootIds, shooter);
    expect(turner.rangedState).toMatchObject({ phase: 'aiming', phaseEndsTick: releaseTick });

    turner.positionMeters.x = 0.44;
    turner.facingRadians = (7 * Math.PI) / 4;
    shooter.facingRadians = Math.PI / 18;
    const nominal = nominalArrowLane(shooter.positionMeters, target.positionMeters);
    expect(friendlyBlocksArrowLane(nominal, shooter, [turner])).toBe(false);
    const sight = createVisualFrame(releaseTick, entities, geometry);
    const launches = combat.resolveDueReleases(releaseTick, entities, shootIds, noContacts, sight);

    expect(friendlyBlocksArrowLane(nominal, shooter, [turner])).toBe(true);
    expect(launches.map(({ shooterId }) => shooterId)).toEqual([shooter.entityId]);
    expect(launches[0].positionMeters.x).toBeCloseTo(0, 10);
    expect(shooter.ammunition?.arrowsRemaining).toBe(2);
  }
});

it('prefers the newest observed eligible target before distance', () => {
  const archerPosition = { x: 0, y: 0, z: 0 };
  const nearerOlder = enemyContact('nearer-older', 0, 10, 40);
  const fartherNewer = enemyContact('farther-newer', 0, 30, 41);

  const selected = preferredClearArrowTarget(
    archerPosition,
    [nearerOlder, fartherNewer],
    () => true,
    [],
  );

  expect(selected?.entityId).toBe(fartherNewer.entityId);
});

it('skips empty contact slots during target selection', () => {
  const target = enemyContact('target-after-hole', 0, 10, 40);
  const contacts = new Array<EnemyContact>(2);
  contacts[1] = target;

  expect(preferredClearArrowTarget({ x: 0, y: 0, z: 0 }, contacts, () => true, [])).toBe(target);
});

it.each([
  ['minimum', RANGED_PROFILE.minimumAimRangeMeters, RANGED_PROFILE.minimumAimRangeMeters - 0.001],
  ['maximum', RANGED_PROFILE.maximumAimRangeMeters, RANGED_PROFILE.maximumAimRangeMeters + 0.001],
] as const)(
  'filters non-visible contacts and includes the exact %s aim range',
  (_boundary, boundaryDistance, outsideDistance) => {
    const archerPosition = { x: 0, y: 0, z: 0 };
    const lastSeen = enemyContact('last-seen', 0, boundaryDistance, 100, 'last-seen');
    const outsideRange = enemyContact('outside-range', 0, outsideDistance, 99);
    const onBoundary = enemyContact('on-boundary', 0, boundaryDistance, 1);
    const sightChecks: string[] = [];

    const selected = preferredClearArrowTarget(
      archerPosition,
      [lastSeen, outsideRange, onBoundary],
      (target) => {
        sightChecks.push(target.entityId);
        return true;
      },
      [],
    );

    expect(selected?.entityId).toBe(onBoundary.entityId);
    expect(sightChecks).toEqual([onBoundary.entityId]);
  },
);

it('uses deterministic ID order within the distance epsilon and distance order beyond it', () => {
  const archerPosition = { x: 0, y: 0, z: 0 };
  const baseDistance = 32;
  const atEpsilonDistance = baseDistance + 1e-9;
  const beyondEpsilonDistance = baseDistance + 1.00001e-9;
  const representedBoundaryDelta = atEpsilonDistance - baseDistance;
  const representedBeyondDelta = beyondEpsilonDistance - baseDistance;

  expect(representedBoundaryDelta).toBeGreaterThan(0);
  expect(representedBoundaryDelta).toBeLessThanOrEqual(1e-9);
  expect(representedBeyondDelta).toBeGreaterThan(1e-9);

  const identifierTie = preferredClearArrowTarget(
    archerPosition,
    [
      enemyContact('z-nearer', 0, baseDistance, 1),
      enemyContact('a-farther', 0, atEpsilonDistance, 1),
    ],
    () => true,
    [],
  );
  const distanceWinner = preferredClearArrowTarget(
    archerPosition,
    [
      enemyContact('z-nearer', 0, baseDistance, 1),
      enemyContact('a-farther', 0, beyondEpsilonDistance, 1),
    ],
    () => true,
    [],
  );

  expect(identifierTie?.entityId).toBe('a-farther');
  expect(distanceWinner?.entityId).toBe('z-nearer');
});

it('checks personal sight before static lanes and advances to the next known-clear target', () => {
  const archerPosition = { x: 0, y: 0, z: 0 };
  const unseen = enemyContact('unseen-newest', -10, 20, 3);
  const blocked = enemyContact('seen-blocked', 0, 20, 2);
  const clear = enemyContact('seen-clear', 10, 20, 1);
  const checks: string[] = [];
  const terrain = new TerrainModel(
    { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    { cellsX: 1, cellsZ: 1, heightsMeters: [0, 0, 0, 0], cells: [{ surface: 'earth' }] },
  );
  vi.spyOn(terrain, 'firstGroundContact').mockImplementation((lane) => {
    checks.push(`ground:${lane.to.x}`);
    return lane.to.x === blocked.positionMeters.x
      ? { distanceFraction: 0.5, position: lane.to }
      : undefined;
  });
  vi.spyOn(terrain, 'firstWaterContact').mockImplementation((lane) => {
    checks.push(`water:${lane.to.x}`);
    return undefined;
  });

  const selected = preferredClearArrowTarget(
    archerPosition,
    [clear, blocked, unseen],
    (target) => {
      checks.push(`sight:${target.entityId}`);
      return target.entityId !== unseen.entityId;
    },
    [],
    terrain,
  );

  expect(selected?.entityId).toBe(clear.entityId);
  expect(checks).toEqual([
    `sight:${unseen.entityId}`,
    `sight:${blocked.entityId}`,
    `ground:${blocked.positionMeters.x}`,
    `sight:${clear.entityId}`,
    `ground:${clear.positionMeters.x}`,
    `water:${clear.positionMeters.x}`,
  ]);
});
