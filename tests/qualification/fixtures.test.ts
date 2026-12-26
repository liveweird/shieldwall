import { readFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { createSandboxScenario } from '../../packages/simulation/src/sandboxScenario.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  qualificationFixtures,
  qualificationSetup,
  qualificationSetupUrl,
} from '../../scripts/qualification/fixtures.js';

const setup: unknown = JSON.parse(await readFile(qualificationSetupUrl, 'utf8'));

beforeAll(async () => {
  await initializeRapier();
});

it.each(qualificationFixtures)('matches tick-zero contact expectations for $id', (fixture) => {
  const parsed = qualificationSetup(fixture, setup);
  const scenario = createSandboxScenario(parsed);
  const session = new BattleSession(
    `qualification-${fixture.id}-${parsed.seed}`,
    scenario,
    createRapierSpatialQueries,
  );
  try {
    const opening = session.observe('reed');
    expect(opening.tick).toBe(0);
    expect(opening.ownEntities).toHaveLength(100);
    expect(opening.enemyContacts.filter(({ visibility }) => visibility === 'visible')).toHaveLength(
      fixture.expectedVisibleEnemies,
    );
  } finally {
    session.dispose();
  }
});
