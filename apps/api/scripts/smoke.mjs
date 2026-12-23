/** `pnpm api:smoke`: is everything that `docker compose up` started really working together? */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';

import { Queue, QueueEvents } from 'bullmq';
import pg from 'pg';

process.loadEnvFile(existsSync('.env') ? '.env' : '.env.example');
const env = process.env;
const api = `http://localhost:${env.PORT}`;
const get = async (path) => (await fetch(api + path)).status;

const checks = {
  'the API is alive': async () => (await get('/health')) === 200,
  'it reaches its database and Redis': async () => (await get('/ready')) === 200,
  'it shows the contract’s pages': async () => (await get('/docs')) === 200,
  'what isn’t built says so': async () => (await get('/v1/product-types')) === 501,
  'the database has sample data and no money': async () => {
    const db = new pg.Client({ connectionString: env.DATABASE_URL });
    await db.connect();
    const { rows } = await db.query(
      `SELECT (SELECT count(*) FROM products)::int AS products,
              (SELECT count(*) FROM ledger_entries)::int AS entries,
              (SELECT count(*) FROM feature_flags WHERE enabled)::int AS flags`,
    );
    await db.end();
    return rows[0].products > 0 && rows[0].entries === 0 && rows[0].flags === 0;
  },
  'the worker does a job': async () => {
    const options = { connection: { url: env.REDIS_URL }, prefix: `nexa-${env.APP_ENV}` };
    const queue = new Queue('example', options);
    const events = new QueueEvents('example', options);
    try {
      await events.waitUntilReady();
      const job = await queue.add('noop', { note: 'smoke' }, { jobId: randomUUID() });
      return (await job.waitUntilFinished(events, 15_000)).done;
    } finally {
      await Promise.all([queue.close(), events.close()]);
    }
  },
  'files are private': async () => {
    const { status } = await fetch(`${env.S3_ENDPOINT}/${env.S3_BUCKET}/`);
    return status === 403;
  },
};

for (const [name, check] of Object.entries(checks)) {
  let ok = false;
  try {
    ok = await check();
  } catch (error) {
    console.error(`  ${error.message}`);
  }
  console.log(`${ok ? '✓' : '✗'} ${name}`);
  if (!ok) process.exitCode = 1;
}
process.exit();
