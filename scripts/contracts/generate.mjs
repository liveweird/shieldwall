import { readFile, writeFile } from 'node:fs/promises';
import { compile } from 'json-schema-to-typescript';

const contracts = [
  ['battle-v1.schema.json', 'generated.ts'],
  ['sandbox-v1.schema.json', 'sandboxGenerated.ts'],
];

for (const [schemaFile, typeFile] of contracts) {
  const schemaPath = new URL(`../../packages/contracts/schema/${schemaFile}`, import.meta.url);
  const outputPath = new URL(`../../packages/contracts/src/${typeFile}`, import.meta.url);
  const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
  const generated = await compile(schema, schema.title, {
    bannerComment: `// Generated from ${schemaFile}. Run pnpm contracts:generate. Do not edit.`,
    unreachableDefinitions: true,
    ignoreMinAndMaxItems: true,
    style: { singleQuote: true, printWidth: 100 },
  });

  if (process.argv.includes('--check')) {
    const existing = await readFile(outputPath, 'utf8');
    if (existing !== generated) {
      throw new Error(
        `${typeFile} is out of date. Run pnpm contracts:generate in the tools container.`,
      );
    }
  } else {
    await writeFile(outputPath, generated);
  }
}
