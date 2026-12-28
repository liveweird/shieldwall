import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  type BattleRate,
  type CommandOrder,
} from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import {
  decideFerryContestedOrders,
  rescueDurationTicks,
} from '../../packages/simulation/src/ferryContestedAi.js';
import {
  createFerryContestedScenario,
  FERRY_CONTESTED_RELIEF_STAGE,
} from '../../packages/simulation/src/ferryContestedScenario.js';
import { FERRY_CARGO_ID } from '../../packages/simulation/src/ferryCargoScenario.js';
import { SHUTTLE_FERRY_PROFILE } from '../../packages/simulation/src/ferryProfiles.js';
import {
  FERRY_RELIEF_GROUP_ID,
  FERRY_RELIEF_ID,
} from '../../packages/simulation/src/ferryRescueScenario.js';
import {
  FERRY_CREW_ID,
  FERRY_ID,
  FERRY_NORTH_LANDING_ID,
  FERRY_STAGE,
} from '../../packages/simulation/src/ferryScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function send(battle: BattleSession, commandId: string, groupId: string, order: CommandOrder) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId: battle.battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  });
}

describe('contested ferry CPU crossing', () => {
  it('projects assigned transport groups only to their owning faction', () => {
    const scenario = createFerryContestedScenario();
    const battle = new BattleSession('contested-observation', scenario, createRapierSpatialQueries);
    try {
      const owner = battle.observe('reed');
      const opponent = battle.observe('hill');
      expect(parseFactionObservation(owner)).toEqual(owner);
      expect(parseFactionObservation(opponent)).toEqual(opponent);
      expect(owner.ferryContested).toEqual(scenario.ferryContested);
      expect(opponent.ferryContested).toBeUndefined();
      expect(owner.ferryRescue).not.toHaveProperty('lossTick');
      expect(opponent.ferryRescue).toBeUndefined();
      expect(owner).not.toHaveProperty('projectiles');
      expect(owner).not.toHaveProperty('rangedEvents');
    } finally {
      battle.dispose();
    }
  });

  it('launches at the exact rescue deadline and ignores a last-seen landing blocker', () => {
    const scenario = createFerryContestedScenario('disabled', true);
    const battle = new BattleSession(
      'contested-launch-gates',
      scenario,
      createRapierSpatialQueries,
    );
    try {
      battle.advanceTicks(210);
      const observation = structuredClone(battle.observe('reed'));
      const rescue = observation.ferryRescue!;
      const reliefLanding = observation.ferryLandings!.find(
        ({ landingId }) => landingId === rescue.reliefLandingId,
      )!;
      const route = [
        reliefLanding.berthPositionMeters,
        ...(rescue.approachWaypointsMeters ?? []),
        rescue.reliefPositionMeters,
      ];
      const duration = rescueDurationTicks(route, SHUTTLE_FERRY_PROFILE, observation.tickHz);
      const atDeadline = {
        ...observation,
        battleOutcome: {
          status: 'ongoing' as const,
          timeLimitTick: observation.tick + duration,
        },
      };
      const decide = (value: typeof atDeadline) =>
        decideFerryContestedOrders(value, undefined, []).commands.map(({ order }) => order.kind);
      expect(decide(atDeadline)).toContain('approach-ferry-rescue');
      expect(
        decide({
          ...atDeadline,
          battleOutcome: {
            ...atDeadline.battleOutcome,
            timeLimitTick: observation.tick + duration - 1,
          },
        }),
      ).not.toContain('approach-ferry-rescue');

      const overloaded = structuredClone(atDeadline);
      const relief = overloaded.ferryContacts!.find(
        ({ vesselId }) => vesselId === rescue.reliefVesselId,
      )!.ownState!;
      relief.manifest!.memberIds = ['operator', 'passenger-2', 'passenger-3', 'passenger-4'];
      expect(decide(overloaded)).not.toContain('approach-ferry-rescue');

      const operatorId = observation.ownGroups.find(
        ({ groupId }) => groupId === observation.ferryContested!.reliefGroupId,
      )!.memberIds[0];
      const unavailableOperator = (kind: 'incapacitated' | 'routing') => ({
        ...atDeadline,
        ownEntities: atDeadline.ownEntities.map((entity) =>
          entity.entityId !== operatorId
            ? entity
            : kind === 'incapacitated'
              ? { ...entity, condition: { ...entity.condition!, incapacitated: true } }
              : {
                  ...entity,
                  moraleState: {
                    status: 'routing' as const,
                    changedTick: observation.tick,
                    leaderInfluence: 0,
                    support: 0,
                  },
                },
        ),
      });
      expect(decide(unavailableOperator('incapacitated'))).not.toContain('approach-ferry-rescue');
      expect(decide(unavailableOperator('routing'))).not.toContain('approach-ferry-rescue');

      const blocker = {
        entityId: 'last-seen-blocker',
        observedTick: observation.tick,
        visibility: 'visible' as const,
        positionMeters: reliefLanding.shoreSlotsMeters[0],
      };
      expect(decide({ ...atDeadline, enemyContacts: [blocker] })).not.toContain(
        'approach-ferry-rescue',
      );
      expect(
        decide({
          ...atDeadline,
          enemyContacts: [{ ...blocker, visibility: 'last-seen' as const }],
        }),
      ).toContain('approach-ferry-rescue');
    } finally {
      battle.dispose();
    }
  });

  it('produces the same CPU trace at equal ticks under 1x and 4x scheduling', () => {
    const atRate = (rate: BattleRate) => {
      const battle = new BattleSession(
        'contested-equal-tick',
        createFerryContestedScenario('disabled', true),
        createRapierSpatialQueries,
      );
      const clock = new FixedTickScheduler(0, rate);
      let wallMilliseconds = 0;
      const checkpoints = [];
      try {
        for (const tick of [170, 210, 270, 400]) {
          while (battle.tick < tick) {
            const { steps } = clock.pulse((wallMilliseconds += 16));
            battle.advanceTicks(Math.min(steps, tick - battle.tick));
          }
          checkpoints.push(battle.exportTrace());
        }
        return checkpoints;
      } finally {
        battle.dispose();
      }
    };
    const normal = atRate(1);
    const accelerated = atRate(4);
    expect(accelerated).toEqual(normal);
    expect(
      accelerated[0].finalFerries!.find(({ vesselId }) => vesselId === FERRY_ID),
    ).toMatchObject({
      status: 'intact',
    });
    expect(
      accelerated[1].finalFerries!.find(({ vesselId }) => vesselId === FERRY_ID),
    ).toMatchObject({
      status: 'disabled',
      manifest: { phase: 'aboard' },
    });
    expect(
      accelerated[2].finalFerries!.find(({ vesselId }) => vesselId === FERRY_ID),
    ).toMatchObject({
      rescueTransfer: { reliefVesselId: FERRY_RELIEF_ID },
    });
    expect(
      accelerated[3].finalFerries!.find(({ vesselId }) => vesselId === FERRY_RELIEF_ID),
    ).not.toHaveProperty('rescuedManifest');
    for (const trace of accelerated) {
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    }
  });

  it.each(['disabled', 'intact'] as const)(
    'runs the %s CPU transport opening and replays it exactly',
    (layout) => {
      const scenario = createFerryContestedScenario(layout, true);
      const battle = new BattleSession(
        `contested-cpu-${layout}`,
        scenario,
        createRapierSpatialQueries,
      );
      try {
        battle.advanceTicks(2_000);
        const trace = battle.exportTrace();
        const transportOrders = trace.commands.filter(
          ({ origin, command }) =>
            origin === 'ai' && [FERRY_CREW_ID, FERRY_RELIEF_GROUP_ID].includes(command.groupId),
        );
        const transportKinds = transportOrders.map(({ command }) => command.order.kind);
        const opening: string[] = [
          'move',
          'move',
          'board-ferry',
          'board-ferry',
          'load-ferry-cargo',
          'cross-ferry',
        ];
        let lastIndex = -1;
        for (const kind of opening) {
          const nextIndex = transportKinds.findIndex(
            (candidate, index) => index > lastIndex && candidate === kind,
          );
          expect(nextIndex).toBeGreaterThan(lastIndex);
          lastIndex = nextIndex;
        }
        expect(
          transportOrders.find(({ command }) => command.order.kind === 'cross-ferry')?.outcome,
        ).toMatchObject({ status: layout === 'disabled' ? 'cancelled' : 'executed' });

        if (layout === 'disabled') {
          expect(transportKinds.filter((kind) => kind.includes('ferry'))).toEqual(
            expect.arrayContaining([
              'board-ferry',
              'cross-ferry',
              'approach-ferry-rescue',
              'transfer-ferry-rescue',
              'return-ferry-rescue',
              'disembark-ferry',
            ]),
          );
          const ferries = trace.finalFerries!;
          const wreck = ferries.find(({ vesselId }) => vesselId === FERRY_ID)!;
          const relief = ferries.find(({ vesselId }) => vesselId === FERRY_RELIEF_ID)!;
          expect(wreck).toMatchObject({ status: 'disabled' });
          expect(wreck).not.toHaveProperty('manifest');
          expect(relief).toMatchObject({ phase: 'docked' });
          expect(relief).not.toHaveProperty('rescuedManifest');
          const rescued = trace
            .finalObservations!.find(({ factionId }) => factionId === 'reed')!
            .ownEntities.filter(({ entityId }) => entityId.startsWith('reed-passenger-'));
          expect(rescued).toHaveLength(2);
          expect(rescued.every(({ condition }) => condition?.incapacitated === false)).toBe(true);
        } else {
          expect(transportKinds.some((kind) => kind.includes('ferry-rescue'))).toBe(false);
          const shuttle = trace.finalFerries!.find(({ vesselId }) => vesselId === FERRY_ID)!;
          expect(shuttle).toMatchObject({ phase: 'docked' });
          expect(shuttle).not.toHaveProperty('manifest');
        }

        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(replay.exportTrace()).toEqual(trace);
        } finally {
          replay.dispose();
        }
      } finally {
        battle.dispose();
      }
    },
  );

  it.each(['landing clears', 'battle ends'] as const)(
    'holds the rescued group at an occupied slot until the %s',
    (resolution) => {
      const scenario = createFerryContestedScenario('disabled');
      const timeLimitTicks = resolution === 'battle ends' ? 900 : scenario.skirmish!.timeLimitTicks;
      scenario.skirmish = { ...scenario.skirmish!, aiFactionIds: [], timeLimitTicks };
      const blockerId = 'hill-bank-guard-1';
      const blockerGroupId = 'hill-landing-blocker';
      const blockerStart = { x: 4, z: -12 };
      scenario.entities = scenario.entities.map((entity) =>
        entity.entityId === blockerId
          ? { ...entity, positionMeters: { ...blockerStart, y: 0.25 } }
          : entity,
      );
      scenario.groups = [
        ...scenario.groups.map((group) => ({
          ...group,
          memberIds: group.memberIds.filter((memberId) => memberId !== blockerId),
        })),
        { groupId: blockerGroupId, factionId: 'hill', memberIds: [blockerId] },
      ];
      const battle = new BattleSession(
        'contested-blocked-landing',
        scenario,
        createRapierSpatialQueries,
      );
      const issue = (commandId: string, groupId: string, order: CommandOrder) =>
        expect(send(battle, commandId, groupId, order)).toMatchObject({ status: 'accepted' });
      const moveBlocker = (commandId: string, destinationMeters: { x: number; z: number }) => {
        expect(
          battle.submit('hill', {
            schemaVersion: 1,
            battleId: battle.battleId,
            commandId,
            issuerFactionId: 'hill',
            groupId: blockerGroupId,
            groupRevision: 1,
            order: { kind: 'move', destinationMeters },
          }),
        ).toMatchObject({ status: 'accepted' });
        battle.advanceTicks(150);
        expect(
          battle.observe('hill').ownGroups.find(({ groupId }) => groupId === blockerGroupId)
            ?.movement,
        ).toMatchObject({ status: 'arrived' });
      };
      try {
        issue('stage-crew', FERRY_CREW_ID, { kind: 'move', destinationMeters: FERRY_STAGE });
        issue('stage-relief', FERRY_RELIEF_GROUP_ID, {
          kind: 'move',
          destinationMeters: FERRY_CONTESTED_RELIEF_STAGE,
        });
        battle.advanceTicks(140);
        issue('board-crew', FERRY_CREW_ID, { kind: 'board-ferry', vesselId: FERRY_ID });
        issue('board-relief', FERRY_RELIEF_GROUP_ID, {
          kind: 'board-ferry',
          vesselId: FERRY_RELIEF_ID,
        });
        battle.advanceTicks(60);
        issue('load-cargo', FERRY_CREW_ID, {
          kind: 'load-ferry-cargo',
          vesselId: FERRY_ID,
          cargoId: FERRY_CARGO_ID,
        });
        battle.advanceTicks(60);
        issue('cross', FERRY_CREW_ID, {
          kind: 'cross-ferry',
          vesselId: FERRY_ID,
          landingId: FERRY_NORTH_LANDING_ID,
        });
        battle.advanceTicks(120);
        issue('approach', FERRY_RELIEF_GROUP_ID, {
          kind: 'approach-ferry-rescue',
          vesselId: FERRY_RELIEF_ID,
        });
        battle.advanceTicks(120);
        issue('transfer', FERRY_CREW_ID, {
          kind: 'transfer-ferry-rescue',
          vesselId: FERRY_ID,
          reliefVesselId: FERRY_RELIEF_ID,
        });
        battle.advanceTicks(50);
        issue('return', FERRY_RELIEF_GROUP_ID, {
          kind: 'return-ferry-rescue',
          vesselId: FERRY_RELIEF_ID,
        });
        battle.advanceTicks(130);

        const state = () =>
          battle
            .observe('reed')
            .ferryContacts!.find(({ vesselId }) => vesselId === FERRY_RELIEF_ID)!.ownState!;
        expect(state()).toMatchObject({ phase: 'docked', rescuedManifest: { phase: 'aboard' } });
        const split = {
          kind: 'split',
          newGroupId: 'detachment-0-landed',
          memberIds: ['reed-passenger-1'],
        } satisfies CommandOrder;
        expect(send(battle, 'split-embarked', FERRY_CREW_ID, split)).toMatchObject({
          status: 'rejected',
          reason: 'ferry-unavailable',
        });
        moveBlocker('occupy-landing', { x: 4, z: -8 });
        issue('disembark', FERRY_CREW_ID, {
          kind: 'disembark-ferry',
          vesselId: FERRY_RELIEF_ID,
        });
        battle.advanceTicks(31);
        expect(state().rescuedManifest).toMatchObject({ phase: 'awaiting-landing' });

        const disembarkOutcome = () =>
          battle.commandOutcomes('reed').find(({ commandId }) => commandId === 'disembark');
        if (resolution === 'battle ends') {
          const crewPositions = () =>
            battle
              .observe('reed')
              .ownEntities.filter(({ entityId }) => entityId.startsWith('reed-passenger-'))
              .map(({ positionMeters }) => positionMeters);
          const aboard = crewPositions();
          battle.advanceTicks(timeLimitTicks - battle.tick);
          expect(battle.observe('reed').battleOutcome).toMatchObject({
            status: 'draw',
            resolvedTick: timeLimitTicks,
            reason: 'time-limit',
          });
          expect(state().rescuedManifest).toMatchObject({
            phase: 'aboard',
            groupId: FERRY_CREW_ID,
          });
          expect(state().rescuedManifest).not.toHaveProperty('completeTick');
          expect(disembarkOutcome()).toMatchObject({ status: 'cancelled', reason: 'battle-ended' });
          expect(crewPositions()).toEqual(aboard);
          return;
        }

        moveBlocker('clear-landing', blockerStart);
        expect(state()).not.toHaveProperty('rescuedManifest');
        expect(disembarkOutcome()).toMatchObject({ status: 'executed' });
        issue('split-landed', FERRY_CREW_ID, split);
        battle.advanceTicks(1);
        expect(battle.observe('reed').ownGroups.map(({ groupId }) => groupId)).toContain(
          split.newGroupId,
        );
      } finally {
        battle.dispose();
      }
    },
  );
});
