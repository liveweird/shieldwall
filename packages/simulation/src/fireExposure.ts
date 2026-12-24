import type {
  ArenaObstacle,
  GroundPointMeters,
  LivingEntity,
  PositionMeters,
} from '../../contracts/src/index.js';
import type { DamageProposal } from './combatDamage.js';
import { sampleFireHeat, type FireFrame } from './fire.js';
import { flameSmokeVolumeId, type FireSightSource } from './fireVision.js';
import type { VisualFrame } from './perception.js';

const HEAT_INJURY_THRESHOLD = 0.16;
const BURN_SEVERITY_PER_TICK = 0.008;
const FELT_DANGER_THRESHOLD = 0.03;
const SEEN_FIRE_FEAR_LEAD_METERS = 5;

export function evaluateFireExposure(
  frame: FireFrame,
  sources: readonly FireSightSource[],
  entities: readonly LivingEntity[],
  starts: ReadonlyMap<string, PositionMeters>,
  obstacles: readonly ArenaObstacle[],
  sight: VisualFrame,
): {
  burns: readonly DamageProposal[];
  pressure: ReadonlyMap<string, number>;
  threats: ReadonlyMap<string, GroundPointMeters>;
} {
  const burns: DamageProposal[] = [];
  const pressure = new Map<string, number>();
  const threats = new Map<string, GroundPointMeters>();
  const flames = sources.filter(({ kind }) => kind === 'flame');
  for (const entity of entities) {
    if (entity.condition?.incapacitated) continue;
    const { entityId, positionMeters: position } = entity;
    const heat = sampleFireHeat(frame, starts.get(entityId) ?? position, position, obstacles);
    if (heat.strengthFraction > HEAT_INJURY_THRESHOLD)
      burns.push({
        sourceKind: 'fire',
        sourceId: entityId,
        targetId: entityId,
        sequence: frame.tick,
        region: 'torso',
        kind: 'burn',
        severity: (heat.strengthFraction - HEAT_INJURY_THRESHOLD) * BURN_SEVERITY_PER_TICK,
      });
    let fear = heat.strengthFraction > FELT_DANGER_THRESHOLD ? heat.strengthFraction : 0;
    let source = fear > 0 ? heat.sourcePositionMeters : undefined;
    for (const flame of flames) {
      const center = flame.positionMeters;
      const distance = Math.hypot(position.x - center.x, position.z - center.z);
      const reach = flame.radiusMeters + SEEN_FIRE_FEAR_LEAD_METERS;
      const visibilityPressure = flame.strengthFraction * (1 - distance / reach);
      if (visibilityPressure <= fear) continue;
      const tip = { ...center, y: center.y + flame.heightMeters * 0.8 };
      if (sight.observerSeesPoint(entityId, tip, flameSmokeVolumeId(flame))) {
        fear = visibilityPressure;
        source = center;
      }
    }
    if (fear > 0 && source) {
      pressure.set(entityId, fear);
      threats.set(entityId, { x: source.x, z: source.z });
    }
  }
  return { burns, pressure, threats };
}
