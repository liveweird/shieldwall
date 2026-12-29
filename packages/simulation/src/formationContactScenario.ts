import { TICK_HZ, type LivingEntity, type Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { FORMATION_CONTACT_RULESET_ID, MELEE_CLEARANCE_RULESET_ID } from './rulesets.js';
import { sampleTerrain } from './terrainScenario.js';

export const FORMATION_CONTACT_LAYOUTS = [
  'open',
  'posts',
  'dense',
  'relief',
  'relief-blocked',
] as const;
export type FormationContactLayout = (typeof FORMATION_CONTACT_LAYOUTS)[number];
export const FORMATION_CONTACT_GROUP_ID = 'reed-contact-line';
export const FORMATION_RELIEF_FRONT_ID = 'reed-contact-1-1';
export const FORMATION_RELIEF_RESERVE_ID = 'reed-contact-2-1';

const BOUNDS = { minX: -14, maxX: 14, minZ: -17, maxZ: 17 };

export function createFormationContactScenario(
  layout: FormationContactLayout,
  footwork = true,
): Scenario {
  const { entities: source, factionIds, skirmish } = createPerceptionScenario();
  const template = source.find(({ factionId }) => factionId === 'hill')!;
  const files = layout === 'dense' ? 10 : 6;
  const ranks = layout === 'dense' ? 10 : 2;
  const reliefDrill = layout === 'relief' || layout === 'relief-blocked';
  const entities: LivingEntity[] = [];
  const groups: Scenario['groups'] = [];
  for (const factionId of factionIds) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? 0 : Math.PI;
    const members: string[] = [];
    for (let rank = 0; rank < ranks; rank++) {
      for (let file = 0; file < files; file++) {
        const entityId = `${factionId}-contact-${rank + 1}-${file + 1}`;
        const x = (file - (files - 1) / 2) * 0.96 + (reed ? 0 : 0.18);
        const frontage = reed ? 0 : 1.12 + ((file * 5 + 2) % 4) * 0.14;
        const z = frontage + rank * (reed ? -1.02 : 1.02);
        const warrior = {
          ...structuredClone(template),
          entityId,
          factionId,
          positionMeters: { x, y: 0, z },
          facingRadians,
          equipment: {
            weaponProfileId: file % 3 === 1 ? 'norse-spear' : 'norse-sword',
            shieldProfileId: 'norse-round-shield',
          },
        };
        if (reliefDrill && entityId === FORMATION_RELIEF_FRONT_ID) {
          warrior.condition!.wounds = [
            { woundId: 'relief-left-leg', region: 'left-leg', kind: 'blunt', severity: 0.31 },
          ];
        }
        entities.push(warrior);
        members.push(entityId);
      }
    }
    groups.push({
      groupId: `${factionId}-contact-line`,
      factionId,
      memberIds: members,
      initialFormation: { filesPerRank: files, facingRadians, stance: 'shieldwall' },
      initialFormationSpacing: 'authored',
      ...(reed || reliefDrill ? {} : { initialOrder: { kind: 'engage' } }),
    });
  }
  return {
    schemaVersion: 1,
    scenarioId: `formation-contact-${layout}-${footwork ? 'local' : 'fixed'}`,
    rulesetId: footwork ? FORMATION_CONTACT_RULESET_ID : MELEE_CLEARANCE_RULESET_ID,
    seed: 136_711,
    tickHz: TICK_HZ,
    arenaBoundsMeters: BOUNDS,
    factionIds,
    entities,
    groups,
    obstacles:
      layout === 'posts'
        ? [
            {
              obstacleId: 'right-frontage-post',
              boundsMeters: { minX: 2.98, maxX: 3.28, minZ: -0.25, maxZ: 2.45 },
              heightMeters: 1.75,
            },
            {
              obstacleId: 'left-frontage-post',
              boundsMeters: { minX: -3.12, maxX: -2.82, minZ: -0.75, maxZ: 0.92 },
              heightMeters: 1.75,
            },
          ]
        : layout === 'relief-blocked'
          ? [
              {
                obstacleId: 'left-relief-post',
                boundsMeters: { minX: -3.35, maxX: -2.86, minZ: -1.32, maxZ: 0.4 },
                heightMeters: 1.75,
              },
            ]
          : [],
    contactPolicy: 'line-of-sight',
    terrain: sampleTerrain(
      BOUNDS,
      14,
      17,
      () => 0,
      () => ({ surface: 'grass' }),
    ),
    skirmish: { ...skirmish!, aiFactionIds: [], timeLimitTicks: 1_200 },
  };
}
