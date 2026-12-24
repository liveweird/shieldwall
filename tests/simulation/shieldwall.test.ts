import { describe, expect, it } from 'vitest';

import type {
  ArenaBoundsMeters,
  FormationSpec,
  LivingEntity,
} from '../../packages/contracts/src/index.js';
import { createFormationPlan } from '../../packages/simulation/src/formation.js';
import { MeleeCombat } from '../../packages/simulation/src/melee.js';
import { shieldContact } from '../../packages/simulation/src/meleeGeometry.js';
import {
  bracedShieldIds,
  SHIELDWALL_WITHDRAW_SPEED_FACTOR,
} from '../../packages/simulation/src/shieldwall.js';

type ShieldwallFormation = FormationSpec & { readonly stance: 'shieldwall' };
type BracedEntity = LivingEntity & { shieldBraced?: boolean };

const arena: ArenaBoundsMeters = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };
const shieldwall: ShieldwallFormation = {
  filesPerRank: 3,
  facingRadians: 0,
  stance: 'shieldwall',
};

function warrior(entityId: string, x: number, z: number, facingRadians = 0): BracedEntity {
  return {
    entityId,
    factionId: 'blue',
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
    equipment: {
      weaponProfileId: 'norse-spear',
      shieldProfileId: 'norse-round-shield',
    },
    condition: { stamina: 1, wounds: [], incapacitated: false },
  };
}

describe('S13 shieldwall domain rules', () => {
  it('uses 0.75 m files and 1 m ranks without changing legacy formation spacing', () => {
    const members = Array.from({ length: 4 }, (_, index) => ({
      entityId: `member-${index}`,
      position: { x: index * 1.5, z: 3 },
    }));
    const wall = createFormationPlan(members, { x: 0, z: 0 }, shieldwall, arena, []);
    const legacy = createFormationPlan(
      members,
      { x: 0, z: 0 },
      { filesPerRank: 3, facingRadians: 0 },
      arena,
      [],
    );

    expect(wall).toBeDefined();
    expect(
      [...wall!.offsets].sort((a, b) => a.z - b.z || a.x - b.x).map(({ x, z }) => [x, z]),
    ).toEqual([
      [0, -0.75],
      [-0.75, 0.25],
      [0, 0.25],
      [0.75, 0.25],
    ]);
    expect(
      [...legacy!.offsets].sort((a, b) => a.z - b.z || a.x - b.x).map(({ x, z }) => [x, z]),
    ).toEqual([
      [0, -0.75],
      [-1, 0.25],
      [0, 0.25],
      [1, 0.25],
    ]);
    expect(SHIELDWALL_WITHDRAW_SPEED_FACTOR).toBe(0.5);
  });

  it('braces only active shield bearers aligned within fifteen degrees, independent of order', () => {
    const aligned = warrior('aligned', 0, 0, Math.PI / 12);
    const wrapped = warrior('wrapped', 0, 0, Math.PI * 2 - Math.PI / 12);
    const flank = warrior('flank', 0, 0, Math.PI / 12 + 0.001);
    const fallen = warrior('fallen', 0, 0);
    fallen.condition!.incapacitated = true;
    const unshielded = warrior('unshielded', 0, 0);
    unshielded.equipment!.shieldProfileId = 'missing-shield';
    const members = [flank, fallen, aligned, unshielded, wrapped];

    expect([...bracedShieldIds(members, shieldwall)]).toEqual(['aligned', 'wrapped']);
    expect([...bracedShieldIds([...members].reverse(), shieldwall)]).toEqual([
      'aligned',
      'wrapped',
    ]);
    expect(bracedShieldIds(members, { filesPerRank: 3, facingRadians: 0 })).toEqual(new Set());
  });

  it('models a braced shield as a frontal physical disc with no flank or gap coverage', () => {
    const bearer = warrior('bearer', 0, 0);
    const legacy = shieldContact(
      { from: { x: 0, y: 1.15, z: 1 }, to: { x: 0, y: 1.15, z: 0 } },
      bearer,
      0.45,
    );
    bearer.shieldBraced = true;
    const front = shieldContact(
      { from: { x: -0.17, y: 1.16, z: 1 }, to: { x: -0.17, y: 1.16, z: 0 } },
      bearer,
      0.45,
    );
    const flank = shieldContact(
      { from: { x: -1, y: 1.16, z: 0.42 }, to: { x: 1, y: 1.16, z: 0.42 } },
      bearer,
      0.45,
    );
    const left = warrior('left', -0.75, 0);
    const right = warrior('right', 0.75, 0);
    left.shieldBraced = true;
    right.shieldBraced = true;
    const throughGap = {
      from: { x: 0, y: 1.16, z: 1 },
      to: { x: 0, y: 1.16, z: 0 },
    };

    expect(legacy?.position).toEqual({ x: 0, y: 1.15, z: expect.closeTo(0.36, 12) });
    expect(front?.position).toEqual({ x: -0.17, y: 1.16, z: expect.closeTo(0.42, 12) });
    expect(flank).toBeUndefined();
    expect(
      shieldContact(
        { from: { x: 0.29, y: 1.16, z: 1 }, to: { x: 0.29, y: 1.16, z: 0 } },
        bearer,
        10,
      ),
    ).toBeUndefined();
    expect(shieldContact(throughGap, left, 0.45)).toBeUndefined();
    expect(shieldContact(throughGap, right, 0.45)).toBeUndefined();
  });

  it('lets a neighboring braced disc physically cover an adjacent warrior', () => {
    const target = warrior('target', 0, 0);
    const neighbor = warrior('neighbor', 0.75, 0);
    neighbor.shieldBraced = true;
    const segment = {
      from: { x: 0.31, y: 1.15, z: 1 },
      to: { x: 0.31, y: 1.15, z: 0 },
    };

    expect(shieldContact(segment, target, 0)).toBeUndefined();
    expect(shieldContact(segment, neighbor, 0.45)).toBeDefined();
  });

  it('does not independently turn a braced warrior to acquire a flank target', () => {
    const attacker = warrior('attacker', 0, 0);
    attacker.shieldBraced = true;
    const target = warrior('target', 1, 0.84, Math.PI);
    target.factionId = 'red';
    const combat = new MeleeCombat(13);
    combat.initialize([attacker, target]);

    combat.advance(1, [attacker, target], new Set(['attacker']), 'all-visible-sandbox', []);

    expect(attacker.facingRadians).toBe(0);
    expect(attacker.meleeState).toEqual({ phase: 'ready', phaseStartedTick: 0 });
  });

  it('selects a reachable frontal target even when a nearer flank contact cannot be attacked while braced', () => {
    const attacker = warrior('attacker', 0, 0);
    attacker.shieldBraced = true;
    const flank = warrior('flank', 0.8, 0.65, Math.PI);
    flank.factionId = 'red';
    const frontal = warrior('frontal', 0, 1.4, Math.PI);
    frontal.factionId = 'red';
    const combat = new MeleeCombat(13);
    const entities = [attacker, flank, frontal];
    combat.initialize(entities);
    combat.advance(1, entities, new Set(['attacker']), 'all-visible-sandbox', []);
    expect(attacker.facingRadians).toBe(0);
    expect(attacker.meleeState?.phase).toBe('wind-up');
    for (let tick = 2; tick <= 15; tick++)
      combat.advance(tick, entities, new Set(['attacker']), 'all-visible-sandbox', []);
    expect(combat.recentEvents()[0]).toMatchObject({ attackerId: 'attacker', targetId: 'frontal' });
  });
});
