/**
 * `pnpm api:reset`: empties the LOCAL database, makes the draft tables again and fills them with
 * sample data. It refuses any database that isn't on this machine.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

import pg from 'pg';

if (existsSync('.env')) process.loadEnvFile('.env');
else process.loadEnvFile('.env.example');

const address = new URL(process.env.DATABASE_URL);
const isHere = ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname);
if (process.env.APP_ENV !== 'local' || !isHere || address.search) {
  console.error('Refused: api:reset only empties a database on this machine (APP_ENV=local).');
  process.exit(1);
}

const run = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
};
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await db.connect();
} catch {
  console.error(`No database at ${address.host}. Start it with \`pnpm api:up\`.`);
  process.exit(1);
}
await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
run('prisma', ['db', 'push']);
await db.query(readFileSync('prisma/constraints.sql', 'utf8'));
await db.end();
run('jiti', ['seed/seed.ts']);
