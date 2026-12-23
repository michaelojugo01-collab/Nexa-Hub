/**
 * Everything the API takes from elsewhere in the repository, never written by hand and never
 * committed: the contract's types and rules, its pages, and the database client.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const api = join(dirname(fileURLToPath(import.meta.url)), '..');
const contract = join(api, '../../packages/api-contract');
if (process.argv.includes('--if-missing') && upToDate()) process.exit(0);

const run = (command, args, cwd) =>
  execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, CI: 'true' } });

run('node', ['build-docs.mjs', '--json'], contract);
for (const [from, to] of [
  ['dist/openapi.json', 'contract/openapi.json'],
  ['dist/api-docs.html', 'contract/api-docs.html'],
  ['dist/redoc.standalone.js', 'contract/redoc.standalone.js'],
  ['src/generated/schema.ts', 'src/generated/contract.ts'],
]) {
  mkdirSync(dirname(join(api, to)), { recursive: true });
  copyFileSync(join(contract, from), join(api, to));
}
/** Made, and newer than what it is made from. */
function upToDate() {
  const age = (file) => (existsSync(file) ? statSync(file).mtimeMs : 0);
  const made = Math.min(
    age(join(api, 'contract/openapi.json')),
    age(join(api, 'src/generated/contract.ts')),
    age(join(api, 'src/generated/prisma/client.ts')),
  );
  const sources = [join(contract, 'openapi.yaml'), join(api, 'prisma/schema.prisma')];
  return made > Math.max(...sources.map(age));
}

run('prisma', ['generate', '--no-hints'], api);
