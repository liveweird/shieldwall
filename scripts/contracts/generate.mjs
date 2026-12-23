import { readFile, writeFile } from 'node:fs/promises';
import { compile } from 'json-schema-to-typescript';

const schemaPath = new URL(
  '../../packages/contracts/schema/battle-v1.schema.json',
  import.meta.url,
);
const outputPath = new URL('../../packages/contracts/src/generated.ts', import.meta.url);
const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
const generated = await compile(schema, 'BattleProtocol', {
  bannerComment:
    '// Generated from battle-v1.schema.json. Run pnpm contracts:generate. Do not edit.',
  unreachableDefinitions: true,
  ignoreMinAndMaxItems: true,
  style: { singleQuote: true, printWidth: 100 },
});

if (process.argv.includes('--check')) {
  const existing = await readFile(outputPath, 'utf8');
  if (existing !== generated) {
    throw new Error(
      'Generated contracts are out of date. Run pnpm contracts:generate in the tools container.',
    );
  }
} else {
  await writeFile(outputPath, generated);
}
