import { beforeAll, expect, it, vi } from 'vitest';
import {
  type Command,
  type EnemyContact,
  type FactionObservation,
  type GroundPointMeters,
  type LivingEntity,
  type Scenario,
  type Terrain,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  WEATHER_RULESET_ID,
  WEATHER_V2_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { createWeatherDefinition } from '../../packages/simulation/src/weatherScenario.js';

const battleId = 'destination-preflight';
const currentOffsets = [
  { x: -1, z: 0 },
  { x: 1, z: 0 },
];
const deepSlots = [
  { x: 0, z: -13 },
  { x: 0, z: 13 },
];
const shallowSlots = [
  { x: 0, z: -2 },
  { x: 0, z: 2 },
];

function warrior(entityId: string, factionId: string, x: number, z: number): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians: factionId === 'reed' ? 0 : Math.PI,
    equipment: { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
    condition: { stamina: 1, morale: 0.9, wounds: [], bloodLossFraction: 0, incapacitated: false },
    leadershipExpertise: 0,
  };
}

function fixture(rulesetId: string): Scenario {
  return {
    schemaVersion: 1,
    scenarioId: 'destination-preflight-fixture',
    rulesetId,
    seed: 724_613,
    tickHz: 30,
    arenaBoundsMeters: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
    factionIds: ['reed', 'hill'],
    entities: [
      warrior('reed-1', 'reed', -1, 0),
      warrior('reed-2', 'reed', 1, 0),
      warrior('hill-1', 'hill', 0, 10),
    ],
    groups: [
      { groupId: 'reed-line', factionId: 'reed', memberIds: ['reed-1', 'reed-2'] },
      { groupId: 'hill-line', factionId: 'hill', memberIds: ['hill-1'] },
    ],
    contactPolicy: 'line-of-sight',
    terrain: { cellsX: 1, cellsZ: 1, heightsMeters: [0, 0, 0, 0], cells: [{ surface: 'grass' }] },
    environment: createWeatherDefinition('daylight'),
    skirmish: {
      aiFactionIds: ['hill'],
      timeLimitTicks: 30,
      breakGraceTicks: 15,
      breakSteadyFraction: 0.25,
    },
  };
}

function decisionFixture(visibility?: EnemyContact['visibility'], terrain?: Terrain) {
  const scenario = fixture(WEATHER_RULESET_ID);
  const knownGround = terrain ?? scenario.terrain!;
  const observation: FactionObservation = {
    schemaVersion: 1,
    battleId,
    scenarioId: scenario.scenarioId,
    rulesetId: scenario.rulesetId,
    factionId: 'reed',
    tick: 1,
    tickHz: 30,
    arenaBoundsMeters: scenario.arenaBoundsMeters,
    terrain: knownGround,
    ownEntities: scenario.entities.slice(0, 2),
    ownGroups: [
      {
        groupId: 'reed-line',
        revision: 1,
        memberIds: ['reed-1', 'reed-2'],
        activeOrder: { kind: 'hold' },
        formation: { filesPerRank: 2, facingRadians: 0 },
        moveDestinationOffsetsMeters: deepSlots,
      },
    ],
    enemyContacts: visibility
      ? [
          {
            entityId: 'hill-1',
            observedTick: 0,
            positionMeters: { x: 0, y: 0, z: 10 },
            visibility,
          },
        ]
      : [],
  };
  const route = vi.fn((_start: GroundPointMeters, destination: GroundPointMeters) => [destination]);
  const knownTerrain = {
    model: new TerrainModel(scenario.arenaBoundsMeters, knownGround),
    navigation: { sweepIsClear: vi.fn(() => true), route },
  };
  return { observation, route, knownTerrain };
}

function move(commandId: string, x: number, groupRevision = 1): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId: 'reed-line',
    groupRevision,
    order: { kind: 'move', destinationMeters: { x, z: 0 } },
  };
}

beforeAll(async () => initializeRapier());

it('skips routing a blocked v2 advance and uses current offsets when the desired slots fit', () => {
  const { observation, route, knownTerrain } = decisionFixture('visible', {
    cellsX: 4,
    cellsZ: 4,
    heightsMeters: Array(25).fill(0),
    cells: Array.from({ length: 16 }, (_, index) =>
      index === 11 ? { surface: 'mud', waterSurfaceMeters: 1 } : { surface: 'grass' },
    ),
  });
  // The eastern desired slot hits deep water while both current slots would stay dry.
  observation.ownGroups[0].moveDestinationOffsetsMeters = [
    { x: -13, z: 0 },
    { x: 13, z: 0 },
  ];
  const legacy = decideAi(observation, createAiCommanderState(), [], knownTerrain);
  expect(legacy.commands[0]?.order.kind).toBe('move');
  expect(route).toHaveBeenCalledTimes(1);
  expect(route).toHaveBeenCalledWith({ x: 0, z: 0 }, expect.any(Object), currentOffsets);

  route.mockClear();
  observation.rulesetId = WEATHER_V2_RULESET_ID;
  const blocked = decideAi(observation, createAiCommanderState(), [], knownTerrain);
  expect(route).not.toHaveBeenCalled();
  expect(blocked.decisions[0].candidates.find(({ action }) => action === 'advance')?.feasible).toBe(
    false,
  );
  expect(blocked.commands.some(({ order }) => order.kind === 'move')).toBe(false);

  observation.ownGroups[0].moveDestinationOffsetsMeters = shallowSlots;
  const clear = decideAi(observation, createAiCommanderState(), [], knownTerrain);
  expect(route).toHaveBeenCalledTimes(1);
  expect(route).toHaveBeenCalledWith({ x: 0, z: 0 }, expect.any(Object), currentOffsets);
  expect(clear.commands).toEqual(legacy.commands);
});

it.each(['last-seen', undefined] as const)(
  'filters fresh v2 reconnaissance destinations with contact visibility %s',
  (visibility) => {
    const { observation, route, knownTerrain } = decisionFixture(visibility);
    observation.rulesetId = WEATHER_V2_RULESET_ID;
    const result = decideAi(observation, createAiCommanderState(), [], knownTerrain);
    const destinationMeters = { x: 12, z: 0 };
    expect(route).toHaveBeenCalledTimes(1);
    expect(route).toHaveBeenCalledWith({ x: 0, z: 0 }, destinationMeters, currentOffsets);
    expect(result.commands[0]?.order).toEqual({ kind: 'move', destinationMeters });
    expect(result.state.groups[0].investigatedSight).toBeUndefined();
  },
);

it('retains reconnaissance already in progress after its desired footprint changes', () => {
  const { observation, route, knownTerrain } = decisionFixture();
  observation.rulesetId = WEATHER_V2_RULESET_ID;
  const group = observation.ownGroups[0];
  group.moveDestinationOffsetsMeters = shallowSlots;
  const started = decideAi(observation, createAiCommanderState(), [], knownTerrain);
  const order = started.commands[0]?.order;
  expect(order).toEqual({ kind: 'move', destinationMeters: { x: 0, z: 12 } });
  if (order?.kind !== 'move') throw new Error('Expected the initial reconnaissance move.');
  group.activeOrder = order;
  group.movement = { status: 'moving', changedTick: 2 };
  group.moveDestinationOffsetsMeters = deepSlots;
  observation.tick = 11;

  route.mockClear();
  const retained = decideAi(observation, started.state, [], knownTerrain);
  expect(route).not.toHaveBeenCalled();
  expect(retained.decisions[0]).toMatchObject({
    action: 'advance',
    reason: 'committed movement remains in progress',
  });
  expect(retained.commands).toEqual([]);
});

it('projects only detached own slots in v2 and preserves move ingress precedence', () => {
  for (const rulesetId of [WEATHER_RULESET_ID, WEATHER_V2_RULESET_ID]) {
    const scenario = fixture(rulesetId);
    const routed = warrior('hill-2', 'hill', 4, 10);
    routed.condition!.morale = 0;
    scenario.entities.push(routed);
    scenario.groups.push({
      groupId: 'hill-routed',
      factionId: 'hill',
      memberIds: [routed.entityId],
    });
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const reed = session.observe('reed');
      const hill = session.observe('hill');
      expect(reed.ownGroups.map(({ groupId }) => groupId)).toEqual(['reed-line']);
      expect(hill.ownGroups.map(({ groupId }) => groupId)).toEqual(['hill-line', 'hill-routed']);
      const offsets = reed.ownGroups[0].moveDestinationOffsetsMeters;
      if (rulesetId === WEATHER_V2_RULESET_ID) {
        expect(offsets).toEqual(currentOffsets);
        expect(hill.ownGroups[1]).toMatchObject({
          movementMemberIds: [],
          moveDestinationOffsetsMeters: [],
        });
        expect(reed.enemyContacts.length).toBeGreaterThan(0);
        expect(
          reed.enemyContacts.every(
            (contact) => !Object.hasOwn(contact, 'moveDestinationOffsetsMeters'),
          ),
        ).toBe(true);
        offsets![1].x = 0;
        offsets!.pop();
        expect(session.observe('reed').ownGroups[0].moveDestinationOffsetsMeters).toEqual(
          currentOffsets,
        );
      } else {
        expect(reed.ownGroups[0]).not.toHaveProperty('moveDestinationOffsetsMeters');
        expect(
          hill.ownGroups.every((group) => !Object.hasOwn(group, 'moveDestinationOffsetsMeters')),
        ).toBe(true);
      }
      expect(session.submit('reed', move('stale', 21, 2))).toMatchObject({
        status: 'rejected',
        reason: 'stale-group',
      });
      expect(session.submit('reed', move('outside', 20 + 1e-10))).toMatchObject({
        status: 'rejected',
        reason: 'outside-arena',
      });
      expect(session.submit('reed', move('blocked-slot', 19.5))).toMatchObject({
        status: 'rejected',
        reason: 'impassable-terrain',
      });
      expect(session.submit('reed', move('clear', 10)).status).toBe('accepted');
    } finally {
      session.dispose();
    }
  }
});

it('exports and exactly replays a seeded v2 battle with ordinary and CPU orders', () => {
  const session = new BattleSession(
    battleId,
    fixture(WEATHER_V2_RULESET_ID),
    createRapierSpatialQueries,
  );
  try {
    expect(session.submit('reed', move('march', 10)).status).toBe('accepted');
    session.advanceTicks(30, true);
    expect(session.battleFinished).toBe(true);
    const trace = session.exportTrace();
    expect(trace).toMatchObject({
      rulesetId: 'm3-weather-v2',
      build: 'm3-weather-v2',
      seed: 724_613,
    });
    expect(trace.commands.some(({ origin }) => origin === 'ai')).toBe(true);
    replayTrace(JSON.parse(JSON.stringify(trace)), createRapierSpatialQueries).dispose();
  } finally {
    session.dispose();
  }
});
