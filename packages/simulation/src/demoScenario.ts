import {
  TICK_HZ,
  type CharacterCondition,
  type EquipmentLoadout,
  type LivingEntity,
  type Scenario,
} from '../../contracts/src/index.js';
import {
  ENGAGEMENT_MODE_SKIRMISH_RULESET_ID,
  FLAT_ENGAGEMENT_MODE_SKIRMISH_RULESET_ID,
  TARGETED_CHARGE_SKIRMISH_RULESET_ID,
} from './rulesets.js';

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
  };
}

/** A fresh, browser-friendly 12v12 command sandbox scenario. */
export function createDemoScenario(): Scenario {
  const reedLine = Array.from({ length: 8 }, (_, index) => `reed-${index + 1}`);
  const reedReserve = Array.from({ length: 4 }, (_, index) => `reed-${index + 9}`);
  const hillLine = Array.from({ length: 12 }, (_, index) => `hill-${index + 1}`);

  return {
    schemaVersion: 1,
    scenarioId: 'demo-12v12',
    rulesetId: 'm1-command-v1',
    seed: 12_012,
    tickHz: TICK_HZ,
    arenaBoundsMeters: { minX: -40, maxX: 40, minZ: -30, maxZ: 30 },
    factionIds: ['reed', 'hill'],
    entities: [
      ...reedLine.map((entityId, index) => warrior(entityId, 'reed', -14 + index * 2, 8, 0)),
      ...reedReserve.map((entityId, index) => warrior(entityId, 'reed', -8 + index * 2, 14, 0)),
      ...hillLine.map((entityId, index) =>
        warrior(entityId, 'hill', -22 + index * 4, -10, Math.PI),
      ),
    ],
    groups: [
      { groupId: 'reed-line', factionId: 'reed', memberIds: reedLine },
      { groupId: 'reed-reserve', factionId: 'reed', memberIds: reedReserve },
      { groupId: 'hill-line', factionId: 'hill', memberIds: hillLine },
    ],
    contactPolicy: 'all-visible-sandbox',
  };
}

/** A fresh 12v12 flat-arena movement sandbox with a routable low wall. */
export function createTacticalScenario(): Scenario {
  const scenario = createDemoScenario();
  return {
    ...scenario,
    scenarioId: 'tactical-12v12',
    rulesetId: 'm1-flat-movement-v1',
    entities: scenario.entities.map((entity) => ({
      ...entity,
      positionMeters: { ...entity.positionMeters },
      facingRadians: entity.factionId === 'reed' ? Math.PI : 0,
    })),
    groups: scenario.groups.map((group) => ({ ...group, memberIds: [...group.memberIds] })),
    obstacles: [
      {
        obstacleId: 'low-stone-wall',
        boundsMeters: { minX: -5, maxX: 5, minZ: -3, maxZ: -1 },
        heightMeters: 1.1,
      },
    ],
  };
}

const CONDITION_LOADOUTS: readonly EquipmentLoadout[] = [
  { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
  { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' },
  { weaponProfileId: 'norse-sword', shieldProfileId: 'norse-round-shield' },
  { weaponProfileId: 'norse-axe', shieldProfileId: 'norse-round-shield' },
];

function conditionFor(entity: LivingEntity, factionIndex: number): CharacterCondition {
  if (entity.factionId !== 'reed' || factionIndex < 8) return { stamina: 1, wounds: [] };
  const reserveStamina = [0.58, 0.72, 0.46, 0.64];
  if (factionIndex === 8) {
    return {
      stamina: reserveStamina[0],
      wounds: [
        {
          woundId: 'reed-9-left-leg-cut',
          region: 'left-leg',
          kind: 'cut',
          severity: 0.55,
        },
      ],
    };
  }
  if (factionIndex === 9) {
    return {
      stamina: reserveStamina[1],
      wounds: [
        {
          woundId: 'reed-10-right-arm-blunt',
          region: 'right-arm',
          kind: 'blunt',
          severity: 0.35,
        },
      ],
    };
  }
  return { stamina: reserveStamina[factionIndex - 8], wounds: [] };
}

/** A fresh 12v12 drill for equipment load, fatigue, rest and persistent wounds. */
export function createConditionScenario(): Scenario {
  const scenario = createTacticalScenario();
  const factionIndexes = new Map<string, number>();
  return {
    ...scenario,
    scenarioId: 'condition-drill-12v12',
    rulesetId: 'm2-condition-v1',
    seed: 12_211,
    entities: scenario.entities.map((entity) => {
      const factionIndex = factionIndexes.get(entity.factionId) ?? 0;
      factionIndexes.set(entity.factionId, factionIndex + 1);
      return {
        ...entity,
        equipment: { ...CONDITION_LOADOUTS[factionIndex % CONDITION_LOADOUTS.length] },
        condition: conditionFor(entity, factionIndex),
      };
    }),
    groups: scenario.groups.map((group) => ({ ...group, memberIds: [...group.memberIds] })),
  };
}

/** A close-range duel with an authored opponent engagement order. */
export function createMeleeScenario(): Scenario {
  return {
    schemaVersion: 1,
    scenarioId: 'melee-duel',
    rulesetId: 'm2-melee-v1',
    seed: 12_339,
    tickHz: TICK_HZ,
    arenaBoundsMeters: { minX: -12, maxX: 12, minZ: -12, maxZ: 12 },
    factionIds: ['reed', 'hill'],
    entities: [
      {
        ...warrior('reed-duelist-1', 'reed', 0, 0.55, Math.PI),
        equipment: { ...CONDITION_LOADOUTS[0] },
        condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
      },
      {
        ...warrior('hill-duelist-1', 'hill', 0, -0.55, 0),
        equipment: { ...CONDITION_LOADOUTS[2] },
        condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
      },
    ],
    groups: [
      { groupId: 'reed-duelist', factionId: 'reed', memberIds: ['reed-duelist-1'] },
      {
        groupId: 'hill-duelist',
        factionId: 'hill',
        memberIds: ['hill-duelist-1'],
        initialOrder: { kind: 'engage' },
      },
    ],
    contactPolicy: 'all-visible-sandbox',
  };
}

/** Close opposing lines with separate reserves for formation and flank experiments. */
export function createShieldwallScenario(): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  for (const factionId of ['reed', 'hill']) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? Math.PI : 0;
    const lineIds = Array.from({ length: 8 }, (_, index) => `${factionId}-wall-${index + 1}`);
    const reserveIds = Array.from({ length: 4 }, (_, index) => `${factionId}-reserve-${index + 1}`);
    for (const [index, entityId] of lineIds.entries()) {
      entities.push({
        ...warrior(entityId, factionId, (index - 3.5) * 0.75, reed ? 0.65 : -0.65, facingRadians),
        equipment: { ...CONDITION_LOADOUTS[0] },
        condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
      });
    }
    for (const [index, entityId] of reserveIds.entries()) {
      entities.push({
        ...warrior(
          entityId,
          factionId,
          (reed ? 6 : 0) + (index - 1.5),
          reed ? 3 : -5,
          facingRadians,
        ),
        equipment: { ...CONDITION_LOADOUTS[2 + (index % 2)] },
        condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
      });
    }
    groups.push(
      {
        groupId: `${factionId}-wall`,
        factionId,
        memberIds: lineIds,
        initialFormation: { filesPerRank: 8, facingRadians, stance: 'shieldwall' },
        initialOrder: { kind: reed ? 'hold' : 'engage' },
      },
      {
        groupId: `${factionId}-reserve`,
        factionId,
        memberIds: reserveIds,
        initialFormation: { filesPerRank: 4, facingRadians },
      },
    );
  }
  return {
    schemaVersion: 1,
    scenarioId: 'shieldwall-12v12',
    rulesetId: 'm2-shieldwall-v1',
    seed: 12_413,
    tickHz: TICK_HZ,
    arenaBoundsMeters: { minX: -16, maxX: 16, minZ: -14, maxZ: 14 },
    factionIds: ['reed', 'hill'],
    entities,
    groups,
    contactPolicy: 'all-visible-sandbox',
  };
}

/** A close engagement with character-owned leadership and a vulnerable warrior already routing. */
export function createMoraleScenario(): Scenario {
  const scenario = createShieldwallScenario();
  return {
    ...scenario,
    scenarioId: 'morale-12v12',
    rulesetId: 'm2-leadership-morale-v1',
    seed: 12_514,
    entities: scenario.entities.map((entity) => {
      const leader =
        entity.entityId === 'reed-wall-5' ||
        entity.entityId === 'hill-wall-5' ||
        entity.entityId === 'reed-reserve-2';
      const hersir = entity.entityId === 'reed-reserve-2';
      const router = entity.entityId === 'reed-wall-3';
      const shaken = entity.entityId === 'reed-wall-4';
      return {
        ...entity,
        leadershipExpertise: leader ? (hersir ? 0.9 : 0.8) : 0,
        ...(leader
          ? {
              leadershipRoleId: hersir
                ? ('norse-hersir' as const)
                : ('norse-retinue-leader' as const),
            }
          : {}),
        condition: { ...entity.condition!, morale: router ? 0.18 : shaken ? 0.28 : 0.8 },
      };
    }),
  };
}

/** Symmetric starting armies for a seeded player-versus-CPU battle. */
export function createSkirmishScenario(size: 12 | 40 = 12): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const layouts =
    size === 12
      ? [
          { label: 'wall', count: 8, x: 0, depth: 4 },
          { label: 'reserve', count: 4, x: 6, depth: 8 },
        ]
      : [
          { label: 'wall', count: 16, x: 0, depth: 5 },
          { label: 'reserve', count: 12, x: 13, depth: 9 },
          { label: 'wing', count: 12, x: -13, depth: 9 },
        ];
  for (const factionId of ['reed', 'hill']) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? Math.PI : 0;
    for (const { label, count, x, depth } of layouts) {
      const wall = label === 'wall';
      const memberIds = Array.from(
        { length: count },
        (_, index) => `${factionId}-${label}-${index + 1}`,
      );
      for (const [index, entityId] of memberIds.entries()) {
        const leader = index === Math.floor(count / 2);
        entities.push({
          ...warrior(
            entityId,
            factionId,
            x + (index - (count - 1) / 2) * (wall ? 0.75 : 1),
            depth * (reed ? 1 : -1),
            facingRadians,
          ),
          equipment: { ...CONDITION_LOADOUTS[wall ? 0 : 2 + (index % 2)] },
          condition: {
            stamina: 1,
            morale: 0.85,
            wounds: [],
            bloodLossFraction: 0,
            incapacitated: false,
          },
          leadershipExpertise: leader ? 0.8 : 0,
          ...(leader ? { leadershipRoleId: 'norse-retinue-leader' } : {}),
        });
      }
      groups.push({
        groupId: `${factionId}-${label}`,
        factionId,
        memberIds,
        initialFormation: {
          filesPerRank: count,
          facingRadians,
          ...(wall ? { stance: 'shieldwall' } : {}),
        },
      });
    }
  }
  return {
    schemaVersion: 1,
    scenarioId: `skirmish-${size}v${size}`,
    rulesetId: 'm2-ai-skirmish-v1',
    seed: size === 12 ? 12_616 : 12_615,
    tickHz: TICK_HZ,
    arenaBoundsMeters:
      size === 12
        ? { minX: -20, maxX: 20, minZ: -22, maxZ: 22 }
        : { minX: -32, maxX: 32, minZ: -32, maxZ: 32 },
    factionIds: ['reed', 'hill'],
    entities,
    groups,
    contactPolicy: 'all-visible-sandbox',
    skirmish: {
      aiFactionIds: ['hill'],
      timeLimitTicks: 7_200,
      breakGraceTicks: 450,
      breakSteadyFraction: 0.25,
    },
  };
}

export function createTargetedChargeSkirmishScenario(): Scenario {
  return {
    ...createSkirmishScenario(),
    scenarioId: 'targeted-charge-skirmish-12v12',
    rulesetId: TARGETED_CHARGE_SKIRMISH_RULESET_ID,
  };
}

/** The playable flat skirmish with targeted Charge and optional engagement modes. */
export function createFlatEngagementModeSkirmishScenario(size: 12 | 40 = 12): Scenario {
  const scenario =
    size === 12 ? createTargetedChargeSkirmishScenario() : createSkirmishScenario(size);
  return {
    ...scenario,
    rulesetId: FLAT_ENGAGEMENT_MODE_SKIRMISH_RULESET_ID,
  };
}

/** The same skirmish with a commander assigned to each faction. */
export function createCpuSkirmishScenario(size: 12 | 40 = 12): Scenario {
  const scenario = createSkirmishScenario(size);
  return {
    ...scenario,
    scenarioId: `cpu-skirmish-${size}v${size}`,
    skirmish: { ...scenario.skirmish!, aiFactionIds: [...scenario.factionIds] },
  };
}

const NORSE_BOW_LOADOUT: EquipmentLoadout = {
  weaponProfileId: 'norse-sword',
  shieldProfileId: 'norse-round-shield',
  ranged: {
    bowProfileId: 'norse-yew-bow',
    arrowProfileId: 'norse-iron-arrow',
    quiverProfileId: 'norse-quiver',
  },
};

/** Four bowmen with small authored quivers face a stationary shieldwall. */
export function createRangedScenario(): Scenario {
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  for (const factionId of ['reed', 'hill']) {
    const reed = factionId === 'reed';
    const count = reed ? 4 : 6;
    const facingRadians = reed ? Math.PI : 0;
    const memberIds = Array.from(
      { length: count },
      (_, index) => `${factionId}-${reed ? 'archer' : 'target'}-${index + 1}`,
    );
    for (const [index, entityId] of memberIds.entries()) {
      entities.push({
        ...warrior(
          entityId,
          factionId,
          (index - (count - 1) / 2) * (reed ? 1 : 0.75),
          reed ? 12 : -12,
          facingRadians,
        ),
        equipment: reed ? structuredClone(NORSE_BOW_LOADOUT) : { ...CONDITION_LOADOUTS[0] },
        ...(reed ? { ammunition: { arrowsRemaining: 3 } } : {}),
        condition: {
          stamina: 1,
          morale: 0.9,
          wounds: [],
          bloodLossFraction: 0,
          incapacitated: false,
        },
        leadershipExpertise: index === 1 ? 0.8 : 0,
        ...(index === 1 ? { leadershipRoleId: 'norse-retinue-leader' } : {}),
      });
    }
    groups.push({
      groupId: reed ? 'reed-archers' : 'hill-targets',
      factionId,
      memberIds,
      initialFormation: {
        filesPerRank: count,
        facingRadians,
        ...(!reed ? { stance: 'shieldwall' } : {}),
      },
    });
  }
  return {
    schemaVersion: 1,
    scenarioId: 'ranged-drill',
    rulesetId: 'm3-ranged-v1',
    seed: 13_016,
    tickHz: TICK_HZ,
    arenaBoundsMeters: { minX: -26, maxX: 26, minZ: -40, maxZ: 40 },
    factionIds: ['reed', 'hill'],
    entities,
    groups,
    contactPolicy: 'all-visible-sandbox',
    skirmish: {
      aiFactionIds: [],
      timeLimitTicks: 3_600,
      breakGraceTicks: 450,
      breakSteadyFraction: 0.25,
    },
  };
}

/** S16 mixed battle relocates the two reserve groups as bow-equipped troops. */
export function createRangedSkirmishScenario(): Scenario {
  const scenario = createSkirmishScenario();
  return {
    ...scenario,
    scenarioId: 'ranged-skirmish-12v12',
    rulesetId: 'm3-ranged-v1',
    seed: 13_116,
    arenaBoundsMeters: { minX: -30, maxX: 30, minZ: -44, maxZ: 44 },
    entities: scenario.entities.map((entity) => ({
      ...entity,
      positionMeters: {
        ...entity.positionMeters,
        z: entity.positionMeters.z + (entity.factionId === 'reed' ? 8 : -8),
      },
      ...(entity.entityId.includes('-reserve-')
        ? {
            equipment: structuredClone(NORSE_BOW_LOADOUT),
            ammunition: { arrowsRemaining: 24 },
          }
        : {}),
    })),
  };
}

/** A tall screen hides the enemy line until a scout reaches a clear sightline. */
export function createPerceptionScenario(): Scenario {
  const scenario = createRangedScenario();
  return {
    ...scenario,
    scenarioId: 'perception-drill',
    rulesetId: 'm3-perception-v1',
    seed: 13_017,
    contactPolicy: 'line-of-sight',
    obstacles: [
      {
        obstacleId: 'tall-screen',
        boundsMeters: { minX: -6, maxX: 6, minZ: -1, maxZ: 1 },
        heightMeters: 3,
      },
      {
        obstacleId: 'low-screen',
        boundsMeters: { minX: 10, maxX: 15, minZ: -7, maxZ: -6 },
        heightMeters: 0.9,
      },
    ],
  };
}

/** Mixed infantry and bowmen manoeuvre around sight-blocking terrain. */
export function createPerceptionSkirmishScenario(): Scenario {
  const scenario = createRangedSkirmishScenario();
  return {
    ...scenario,
    scenarioId: 'perception-skirmish',
    rulesetId: 'm3-perception-v1',
    seed: 13_117,
    contactPolicy: 'line-of-sight',
    obstacles: [
      {
        obstacleId: 'central-screen',
        boundsMeters: { minX: -6, maxX: 8, minZ: -2, maxZ: 2 },
        heightMeters: 2.8,
      },
      {
        obstacleId: 'western-low-wall',
        boundsMeters: { minX: -18, maxX: -9, minZ: -1, maxZ: 1 },
        heightMeters: 1,
      },
    ],
  };
}

/** The playable fog skirmish with optional persistent engagement modes. */
export function createEngagementModeSkirmishScenario(): Scenario {
  return { ...createPerceptionSkirmishScenario(), rulesetId: ENGAGEMENT_MODE_SKIRMISH_RULESET_ID };
}

/** The normal tactical sandbox using adaptive movement with unchanged geometry. */
export function createAdaptiveTacticalScenario(): Scenario {
  return {
    ...createTacticalScenario(),
    scenarioId: 'tactical-adaptive-12v12',
    rulesetId: 'm1-adaptive-movement-v1',
  };
}

/** A fresh 12v12 adaptive-movement fixture with a single-file chokepoint. */
export function createChokepointScenario(): Scenario {
  const scenario = createTacticalScenario();
  return {
    ...scenario,
    scenarioId: 'chokepoint-12v12',
    rulesetId: 'm1-adaptive-movement-v1',
    seed: 12_109,
    entities: scenario.entities.map((entity) => ({
      ...entity,
      positionMeters: {
        ...entity.positionMeters,
        z: entity.factionId === 'hill' ? -16 : entity.positionMeters.z,
      },
    })),
    groups: scenario.groups.map((group) => ({ ...group, memberIds: [...group.memberIds] })),
    obstacles: [
      {
        obstacleId: 'chokepoint-west-wall',
        boundsMeters: { minX: -40, maxX: -7.95, minZ: -3, maxZ: -1 },
        heightMeters: 1.8,
      },
      {
        obstacleId: 'chokepoint-east-wall',
        boundsMeters: { minX: -6.05, maxX: 40, minZ: -3, maxZ: -1 },
        heightMeters: 1.8,
      },
    ],
  };
}

/** A 12v12 drill with two friendly formations approaching the same gate from opposite sides. */
export function createTrafficScenario(): Scenario {
  const scenario = createChokepointScenario();
  const line = scenario.groups[0].memberIds;
  const reserve = scenario.groups[1].memberIds;
  return {
    ...scenario,
    scenarioId: 'traffic-12v12',
    rulesetId: 'm1-crowd-movement-v1',
    seed: 12_110,
    entities: scenario.entities.map((entity) => {
      const lineIndex = line.indexOf(entity.entityId);
      if (lineIndex >= 0) {
        return { ...entity, positionMeters: { x: -7 + (lineIndex - 3.5) * 0.85, y: 0, z: 8 } };
      }
      const reserveIndex = reserve.indexOf(entity.entityId);
      if (reserveIndex >= 0) {
        return {
          ...entity,
          positionMeters: { x: -7 + (reserveIndex - 1.5) * 0.85, y: 0, z: -9 },
          facingRadians: 0,
        };
      }
      return entity;
    }),
  };
}
